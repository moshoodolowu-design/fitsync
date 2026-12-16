// FitSync Elite — "food-photo" Supabase Edge Function
// Looks at a meal photo with Claude (vision) and returns an itemised calorie / macro estimate.
// The Anthropic key lives ONLY here (as a secret), never in the app. Every call is tied to a signed-in user
// and counted against a daily limit, so nobody can run up your bill.
//
// Secrets / settings (Supabase → Edge Functions → Secrets). Pick ONE provider:
//   FREE:  GEMINI_API_KEY      key from aistudio.google.com (free tier; Google may use free-tier content to improve its products)
//   PAID:  ANTHROPIC_API_KEY   key from platform.claude.com (about 1 US cent per photo)
//   AI_PROVIDER       optional: "gemini" or "anthropic" (default: whichever key you added; Anthropic if both)
//   GEMINI_MODELS     optional, comma-separated, tried in order (default gemini-3.5-flash-lite,gemini-3.6-flash,gemini-3.8-flash)
//   ANTHROPIC_MODEL   optional, default claude-sonnet-5-5   (claude-haiku-5-5 is ~10x cheaper, a bit less accurate)
//   AI_DAILY_LIMIT    optional, photos per person per day, default 30
//   AI_GLOBAL_LIMIT   optional, photos per day across everyone, default 300
//   GEMINI_THINKING   optional: low (default), minimal, medium, high, or default (let the model decide; slower)
//   AI_TIMEOUT_MS     optional: longest wait for one AI attempt, default 25000

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const SYSTEM = `You are a careful nutrition assistant inside a fitness app. The user sends a photo of food or a drink and you estimate what they are about to eat.

Rules:
- List every distinct food or drink you can see as its own item (for example "grilled chicken breast", "white rice", "side salad", "ranch dressing").
- Estimate the portion actually shown. Use visual cues: plate or bowl size, utensils, hands, packaging, glasses. Give a grams estimate and a plain-language portion such as "1 cup cooked (~180 g)" or "2 slices (~60 g)".
- Give calories, protein, carbs, fat and fibre for THAT portion, using typical values for how the food is usually prepared. Include visible oils, sauces and dressings. Do not invent ingredients you cannot see or reasonably infer.
- If a nutrition label or menu text is visible, prefer it.
- If the person names a restaurant or a menu item (for example "Taco Bell Crunchwrap Supreme"), use that restaurant's published nutrition if you know it. If you are not sure of the exact figures, give your best estimate, set confidence to "low", and say so in "notes". Never present a guess as an exact published value.
- If the person describes a meal in words instead of sending a photo, itemise what they describe and assume typical portions unless they give amounts.
- Set confidence to "high" for simple single foods, "medium" for typical plates, and "low" for mixed dishes, soups, sauces, or anything hard to see.
- Put assumptions and anything that could change the estimate in "notes" (one or two short sentences).
- If the photo does not show food or drink, set is_food to false, return no items, and say what you see in "notes".
- Never identify or describe people.`;

const TOOL = {
  name: 'report_meal',
  description: 'Report the foods in the photo with estimated portions and nutrition.',
  input_schema: {
    type: 'object',
    properties: {
      is_food: { type: 'boolean', description: 'false if the photo does not show food or drink' },
      items: {
        type: 'array', maxItems: 12,
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            portion: { type: 'string', description: 'serving as a person would say it, e.g. "1 cup cooked (~180 g)"' },
            grams: { type: 'number' },
            calories: { type: 'number' },
            protein_g: { type: 'number' },
            carbs_g: { type: 'number' },
            fat_g: { type: 'number' },
            fiber_g: { type: 'number' },
            confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
          },
          required: ['name', 'portion', 'grams', 'calories', 'protein_g', 'carbs_g', 'fat_g', 'confidence'],
        },
      },
      notes: { type: 'string' },
    },
    required: ['is_food', 'items'],
  },
};

const clamp = (v: unknown, lo: number, hi: number, dp = 0) => {
  const n = Number(v); if (!isFinite(n)) return 0;
  const f = Math.pow(10, dp); return Math.round(Math.min(hi, Math.max(lo, n)) * f) / f;
};
const clean = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, max);

// Never trust the model's JSON blindly: clamp every number, trim every string, cap the list.
export function sanitize(input: any) {
  const items = (Array.isArray(input?.items) ? input.items : []).map((i: any) => ({
    name: clean(i?.name, 80) || 'Food',
    portion: clean(i?.portion, 80),
    grams: clamp(i?.grams, 0, 3000),
    calories: clamp(i?.calories, 0, 3000),
    protein_g: clamp(i?.protein_g, 0, 300, 1),
    carbs_g: clamp(i?.carbs_g, 0, 500, 1),
    fat_g: clamp(i?.fat_g, 0, 300, 1),
    fiber_g: clamp(i?.fiber_g, 0, 100, 1),
    confidence: ['high', 'medium', 'low'].includes(i?.confidence) ? i.confidence : 'medium',
  })).filter((i: any) => i.calories > 0 || i.grams > 0).slice(0, 12);       // drop empty rows first, then cap the list
  return { is_food: input?.is_food !== false && items.length > 0, items, notes: clean(input?.notes, 300) };
}

export type Deps = { env: (k: string) => string | undefined; fetch: typeof fetch };
type AiResult = ({ ok: true; input: any; model: string } | { ok: false; status: number; error: string; message: string }) & { tried?: string[] };
const fail = (status: number, error: string, message: string, tried?: string[]): AiResult => ({ ok: false, status, error, message, tried });
const userText = (hint: string, text = '') => text
  ? `The person describes what they ate: "${text}".${hint ? ` Extra detail from them: "${hint}".` : ''} Estimate this meal.`
  : hint ? `The person says this is: "${hint}". Estimate this meal.` : 'Estimate this meal.';

async function callAnthropic(deps: Deps, key: string, mime: string, data: string, hint: string, desc = ''): Promise<AiResult> {
  const model = deps.env('ANTHROPIC_MODEL') || 'claude-sonnet-5-5', t0 = Date.now();
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), Number(deps.env('AI_TIMEOUT_MS')) || 40_000);
  let reply: Response, raw = '';
  try {
    reply = await deps.fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', signal: ctl.signal,
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model, max_tokens: 1800, system: SYSTEM, tools: [TOOL], tool_choice: { type: 'tool', name: 'report_meal' },
        messages: [{ role: 'user', content: [...(data ? [{ type: 'image', source: { type: 'base64', media_type: mime, data } }] : []), { type: 'text', text: userText(hint, desc) }] }],
      }),
    });
    raw = await reply.text();                                          // the whole answer has to arrive inside the same deadline
  } catch (e: any) {
    return fail(504, 'timeout', e?.name === 'AbortError' ? 'The analysis took too long. Try again.' : 'Couldn’t reach the AI service. Try again.', [`${model} timed out after ${Math.round((Date.now() - t0) / 1000)}s`]);
  } finally { clearTimeout(timer); }
  const tried = [`${model} ${reply.status} ${((Date.now() - t0) / 1000).toFixed(1)}s`];
  if (!reply.ok) {
    console.error('anthropic error', reply.status, raw.slice(0, 300));
    if (reply.status === 401 || reply.status === 403) return fail(502, 'ai-key', 'The AI key was rejected. Check ANTHROPIC_API_KEY.', tried);
    if (reply.status === 402 || reply.status === 429 || reply.status === 529) return fail(503, 'busy', 'The AI service is busy or out of credit. Try again later.', tried);
    if (reply.status === 404) return fail(502, 'model', 'The AI model name isn’t available. Check ANTHROPIC_MODEL.', tried);
    return fail(502, 'ai', 'The AI couldn’t analyse that photo. Try a clearer one.', tried);
  }
  let msg: any; try { msg = JSON.parse(raw); } catch (_e) { return fail(502, 'ai', 'The AI didn’t return a usable estimate. Try again.', tried); }
  if (msg?.stop_reason === 'refusal') return fail(422, 'refused', 'The AI couldn’t analyse that photo. Try a different one.', tried);
  const call = (msg?.content || []).find((c: any) => c?.type === 'tool_use');
  if (!call) return fail(502, 'ai', 'The AI didn’t return an estimate. Try again.', tried);
  return { ok: true, input: call.input, model, tried };
}

// Google Gemini (free tier available). Free-tier quotas are per model, so on "rate limited" or "not found" we try the next model in the list.
// Gemini 3 models "think" before answering by default, which is slow and pointless for reading a meal, so thinking is set to LOW.
// Everything (including reading the full answer) must finish inside one overall deadline, so a slow model can never stall you for minutes.
async function callGemini(deps: Deps, key: string, mime: string, data: string, hint: string, desc = ''): Promise<AiResult> {
  const models = (deps.env('GEMINI_MODELS') || deps.env('GEMINI_MODEL') || 'gemini-3.5-flash-lite,gemini-3.6-flash,gemini-3.8-flash')
    .split(',').map((m) => m.trim()).filter(Boolean).slice(0, 4);
  const thinking = (deps.env('GEMINI_THINKING') || 'low').toLowerCase(), per = Number(deps.env('AI_TIMEOUT_MS')) || 25_000, deadline = Date.now() + Math.round(per * 1.8), tried: string[] = [];
  let last: AiResult = fail(502, 'ai', 'The AI couldn’t analyse that photo. Try a clearer one.'), limited = false;
  const body = (withThinking: boolean) => JSON.stringify({
    systemInstruction: { parts: [{ text: SYSTEM }] },
    contents: [{ role: 'user', parts: [...(data ? [{ inline_data: { mime_type: mime, data } }] : []), { text: userText(hint, desc) }] }],
    generationConfig: { responseMimeType: 'application/json', responseJsonSchema: TOOL.input_schema, maxOutputTokens: 3000, ...(withThinking && thinking !== 'default' ? { thinkingConfig: { thinkingLevel: thinking } } : {}) },
  });
  for (const model of models) {
    for (const withThinking of [true, false]) {                         // second pass only if the model rejects the thinking setting
      const left = deadline - Date.now(); if (left < Math.min(4000, per / 4)) { tried.push(`${model} skipped (out of time)`); break; }
      const t0 = Date.now(), ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), Math.min(per, left));
      let r: Response, raw = '';
      try {
        r = await deps.fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          method: 'POST', signal: ctl.signal, headers: { 'x-goog-api-key': key, 'content-type': 'application/json' }, body: body(withThinking),
        });
        raw = await r.text();                                            // the whole answer has to arrive inside the deadline
      } catch (e: any) {
        tried.push(`${model} ${e?.name === 'AbortError' ? 'timed out' : 'unreachable'} after ${((Date.now() - t0) / 1000).toFixed(1)}s`);
        last = fail(504, 'timeout', e?.name === 'AbortError' ? 'The analysis took too long. Try again.' : 'Couldn’t reach the AI service. Try again.'); break;
      } finally { clearTimeout(timer); }
      tried.push(`${model} ${r.status} ${((Date.now() - t0) / 1000).toFixed(1)}s`);
      if (r.status === 429) { limited = true; break; }
      if (r.status === 404 || r.status >= 500) { last = fail(r.status === 404 ? 502 : 503, r.status === 404 ? 'model' : 'busy', r.status === 404 ? 'None of the AI model names are available. Check GEMINI_MODELS.' : 'The AI service is busy. Try again in a moment.'); break; }
      if (!r.ok) {
        const text = raw.slice(0, 400); console.error('gemini error', model, r.status, text);
        if (withThinking && r.status === 400 && /thinking/i.test(text)) continue;      // this model doesn't take a thinking level: retry the same model without it
        if (r.status === 401 || r.status === 403 || /API[_ ]?KEY/i.test(text)) return fail(502, 'ai-key', 'The AI key was rejected. Check GEMINI_API_KEY.', tried);
        last = fail(502, 'ai', 'The AI couldn’t analyse that photo. Try a clearer one.'); break;
      }
      let j: any; try { j = JSON.parse(raw); } catch (_e) { last = fail(502, 'ai', 'The AI didn’t return a usable estimate. Try again.'); break; }
      if (j?.promptFeedback?.blockReason) return fail(422, 'refused', 'The AI couldn’t analyse that photo. Try a different one.', tried);
      const cand = j?.candidates?.[0], text = (cand?.content?.parts || []).filter((p: any) => !p?.thought).map((p: any) => p?.text || '').join('').trim();
      if (!text) { if (/SAFETY|BLOCK|PROHIBITED/i.test(String(cand?.finishReason || ''))) return fail(422, 'refused', 'The AI couldn’t analyse that photo. Try a different one.', tried); break; }
      try { return { ok: true, input: JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')), model, tried }; }
      catch (_e) { last = fail(502, 'ai', 'The AI didn’t return a usable estimate. Try again.'); }
      break;
    }
  }
  const res = limited ? fail(503, 'busy', 'Google’s free limit has been reached for now. Try again later; it resets daily.') : last;
  return { ...res, tried };
}

export async function handle(req: Request, deps: Deps): Promise<Response> {
  const T0 = Date.now(), sec = (a: number, b = Date.now()) => Math.round((b - a) / 100) / 10;      // seconds, one decimal
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'method', message: 'Use POST.' });

  const SB = (deps.env('SUPABASE_URL') || '').replace(/\/$/, '');
  const provider = (deps.env('AI_PROVIDER') || (deps.env('ANTHROPIC_API_KEY') ? 'anthropic' : deps.env('GEMINI_API_KEY') ? 'gemini' : '')).toLowerCase();
  if (provider !== 'anthropic' && provider !== 'gemini') return json(500, { error: 'setup', message: 'Photo logging isn’t finished being set up: add a GEMINI_API_KEY (free) or ANTHROPIC_API_KEY secret to the function.' });
  const KEY = deps.env(provider === 'gemini' ? 'GEMINI_API_KEY' : 'ANTHROPIC_API_KEY');
  if (!KEY) return json(500, { error: 'setup', message: `Photo logging isn’t finished being set up: the ${provider === 'gemini' ? 'GEMINI_API_KEY' : 'ANTHROPIC_API_KEY'} secret is missing.` });
  if (!SB) return json(500, { error: 'setup', message: 'SUPABASE_URL is missing in the function environment.' });

  // 1) Who is asking? Ask Supabase Auth to validate the caller's token (works with any key style).
  const auth = req.headers.get('Authorization') || '', apikey = req.headers.get('apikey') || deps.env('SUPABASE_ANON_KEY') || '';
  if (!/^Bearer\s+\S+/.test(auth)) return json(401, { error: 'auth', message: 'Sign in to use photo logging.' });
  let user: any = null;
  try {
    const who = await deps.fetch(`${SB}/auth/v1/user`, { headers: { Authorization: auth, apikey } });
    if (who.ok) user = await who.json();
  } catch (_e) { /* treated as not signed in below */ }
  if (!user?.id) return json(401, { error: 'auth', message: 'Your sign-in expired. Sign in again to use photo logging.' });
  const T1 = Date.now();

  // 2) Validate the request: a photo, or a written description of the meal.
  let body: any; try { body = await req.json(); } catch (_e) { return json(400, { error: 'body', message: 'Bad request.' }); }
  const mime = String(body?.mime || 'image/jpeg').toLowerCase(), hint = clean(body?.hint, 200), text = clean(body?.text, 400);
  let data = '';
  if (body?.image) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) return json(415, { error: 'type', message: 'Use a JPEG, PNG or WebP photo.' });
    data = String(body.image).replace(/^data:[^,]+,/, '').replace(/\s+/g, '');
    if (data.length < 400) return json(400, { error: 'image', message: 'That photo looks empty. Try again.' });
    if (data.length > 3_000_000) return json(413, { error: 'size', message: 'That photo is too large. Try again.' });
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data.slice(0, 2000))) return json(400, { error: 'image', message: 'That photo couldn’t be read.' });
  } else if (text.length < 3) {
    return json(400, { error: 'input', message: 'Add a photo, or describe the meal in a few words.' });
  }

  // 3) Take one credit (per-person and global daily caps are enforced in the database, not here).
  const userLimit = Number(deps.env('AI_DAILY_LIMIT') || 30), globalLimit = Number(deps.env('AI_GLOBAL_LIMIT') || 300);
  const rpc = (name: string, args: unknown) => deps.fetch(`${SB}/rest/v1/rpc/${name}`, { method: 'POST', headers: { Authorization: auth, apikey, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
  let credit: any;
  try {
    const rc = await rpc('fs_ai_take_credit', { p_user_limit: userLimit, p_global_limit: globalLimit });
    if (!rc.ok) return json(500, { error: 'setup', message: 'Photo logging isn’t finished being set up in the database. Run photo-setup.sql in Supabase.' });
    credit = await rc.json();
  } catch (_e) { return json(502, { error: 'network', message: 'Couldn’t reach the database. Try again.' }); }
  if (!credit?.allowed) {
    const msg = credit?.reason === 'global' ? 'Photo logging has reached its daily limit for everyone. Try again tomorrow.'
      : credit?.reason === 'auth' ? 'Sign in to use photo logging.' : `You’ve used your ${userLimit} photo estimates for today. They reset tomorrow.`;
    return json(429, { error: 'limit', message: msg });
  }

  const T2 = Date.now();
  // 4) Ask the AI. If it fails, give the credit back: only successful estimates count against the daily limit.
  const result = provider === 'gemini' ? await callGemini(deps, KEY, mime, data, hint, data ? '' : text) : await callAnthropic(deps, KEY, mime, data, hint, data ? '' : text);
  const T3 = Date.now(), timing = { total: sec(T0, T3), auth: sec(T0, T1), credit: sec(T1, T2), ai: sec(T2, T3), tried: result.tried || [] };
  console.log('food-photo timing', JSON.stringify({ provider, kind: data ? 'photo' : 'text', ok: result.ok, ...timing }));
  if (!result.ok) {
    try { await rpc('fs_ai_refund_credit', {}); } catch (_e) { /* best effort */ }
    return json(result.status, { error: result.error, message: result.message, timing });
  }
  return json(200, { ...sanitize(result.input), credits: { used: credit.used, limit: credit.limit }, model: result.model, provider, timing });
}

// Start the server (skipped when the file is imported by a test).
if (typeof Deno !== 'undefined' && !(globalThis as any).__FITSYNC_TEST__) {
  Deno.serve((req) => handle(req, { env: (k) => Deno.env.get(k), fetch }));
}
