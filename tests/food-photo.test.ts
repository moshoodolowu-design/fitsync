(globalThis as any).__FITSYNC_TEST__ = true;
const { handle, sanitize } = await import('../supabase/functions/food-photo/index.ts');
const B64 = 'A'.repeat(1200);   // looks like a (tiny) base64 image
let pass = 0, fail = 0; const bad: string[] = [];
const ok = (cond: boolean, name: string) => { if (cond) pass++; else { fail++; bad.push(name); } };
const R = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const MEAL = { is_food: true, notes: 'Assumed 1 tbsp oil.', items: [
  { name: 'Grilled chicken breast', portion: '1 breast (~150 g)', grams: 150, calories: 248, protein_g: 46.2, carbs_g: 0, fat_g: 5.4, fiber_g: 0, confidence: 'high' },
  { name: 'White rice', portion: '1 cup cooked (~180 g)', grams: 180, calories: 234, protein_g: 4.4, carbs_g: 51, fat_g: 0.4, fiber_g: 0.6, confidence: 'medium' }] };
function world(o: any = {}) {
  const calls: any[] = [];
  const env: Record<string, string> = { SUPABASE_URL: 'https://x.supabase.co', ...(o.gemini ? { GEMINI_API_KEY: 'gem-test' } : { ANTHROPIC_API_KEY: 'sk-ant-test' }), ...(o.env || {}) }; if (o.noKey) { delete env.ANTHROPIC_API_KEY; delete env.GEMINI_API_KEY; }
  const f = async (url: any, init: any = {}) => {
    const u = String(url); calls.push({ url: u, init });
    if (u.endsWith('/auth/v1/user')) { if (o.authThrows) throw new Error('net'); return o.authBad ? R(401, {}) : R(200, { id: 'user-1', email: 'a@b.c' }); }
    if (u.includes('/rest/v1/rpc/fs_ai_take_credit')) { if (o.rpcThrows) throw new Error('net'); if (o.rpcStatus) return R(o.rpcStatus, { message: 'nope' }); return R(200, o.credit || { allowed: true, used: 3, limit: 30 }); }
    if (u.includes('/rest/v1/rpc/fs_ai_refund_credit')) { if (o.refundThrows) throw new Error('net'); return R(200, null); }
    if (u.includes('generativelanguage.googleapis.com')) {
      const model = decodeURIComponent(u.split('/models/')[1].split(':')[0]); const g = o.gem ? o.gem(model, init) : undefined;
      if (g instanceof Response || (g && typeof g.text === 'function')) return g; if (g === 'throw') { const e: any = new Error('x'); e.name = 'AbortError'; throw e; }
      return R(200, { candidates: [{ content: { parts: [{ text: JSON.stringify(o.meal || MEAL) }] }, finishReason: 'STOP' }] });
    }
    if (u === 'https://api.anthropic.com/v1/messages') {
      if (o.stallAnthropic) return { status: 200, ok: true, text: () => new Promise((_res, rej) => init.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })))) } as any;
      if (o.aiThrows) { const e: any = new Error('aborted'); e.name = o.aiThrows; throw e; }
      if (o.aiStatus) return R(o.aiStatus, { error: { message: 'x' } });
      return R(200, o.aiBody || { stop_reason: 'tool_use', content: [{ type: 'text', text: '...' }, { type: 'tool_use', name: 'report_meal', input: o.meal || MEAL }] });
    }
    return R(404, {});
  };
  return { calls, deps: { env: (k: string) => env[k], fetch: f as any } };
}
const req = (body: any, headers: Record<string, string> = { Authorization: 'Bearer jwt-1', apikey: 'pub-key' }, method = 'POST') =>
  new Request('https://x.supabase.co/functions/v1/food-photo', { method, headers: { 'content-type': 'application/json', ...headers }, body: method === 'POST' ? JSON.stringify(body) : undefined });
const good = { image: B64, mime: 'image/jpeg' };
const call = async (o: any, body: any = good, headers?: any, method = 'POST') => { const w = world(o); const r = await handle(req(body, headers, method), w.deps); let j: any = null; try { j = await r.clone().json(); } catch (_e) { /* not json */ } return { r, j, w }; };

// ---- happy path
{ const { r, j, w } = await call({});
  ok(r.status === 200, 'happy: 200'); ok(j.items.length === 2 && j.items[0].name === 'Grilled chicken breast' && j.items[1].calories === 234, 'happy: items returned');
  ok(j.is_food === true && j.credits.used === 3 && j.credits.limit === 30, 'happy: credits reported'); ok(j.model === 'claude-sonnet-5-5', 'happy: default model');
  ok(r.headers.get('Access-Control-Allow-Origin') === '*', 'happy: CORS header');
  const a = w.calls.find(c => c.url.includes('anthropic.com')); const body = JSON.parse(a.init.body);
  ok(a.init.headers['x-api-key'] === 'sk-ant-test' && a.init.headers['anthropic-version'] === '2023-06-01', 'anthropic: auth headers');
  ok(body.tool_choice.name === 'report_meal' && body.tools[0].name === 'report_meal', 'anthropic: forced tool'); ok(body.messages[0].content[0].type === 'image' && body.messages[0].content[0].source.type === 'base64' && body.messages[0].content[0].source.media_type === 'image/jpeg', 'anthropic: image block');
  ok(!JSON.stringify(body).includes('sk-ant'), 'anthropic: key never in the body');
  const order = w.calls.map(c => c.url.includes('/auth/v1/user') ? 'auth' : c.url.includes('rpc') ? 'credit' : 'ai').join(','); ok(order === 'auth,credit,ai', 'order: auth → credit → AI (' + order + ')');
  const rpc = w.calls.find(c => c.url.includes('rpc')); ok(JSON.parse(rpc.init.body).p_user_limit === 30 && JSON.parse(rpc.init.body).p_global_limit === 300 && rpc.init.headers.Authorization === 'Bearer jwt-1', 'rpc: limits + caller token forwarded'); }
// ---- settings
{ const { j, w } = await call({ env: { ANTHROPIC_MODEL: 'claude-haiku-5-5', AI_DAILY_LIMIT: '5', AI_GLOBAL_LIMIT: '50' } }); ok(j.model === 'claude-haiku-5-5', 'env: model override');
  ok(JSON.parse(w.calls.find(c => c.url.includes('rpc')).init.body).p_user_limit === 5, 'env: daily limit override'); }
{ const { w } = await call({}, { image: 'data:image/jpeg;base64,' + B64, mime: 'image/jpeg', hint: '  big <b>bowl</b> of oats\n' });
  const t = JSON.parse(w.calls.find(c => c.url.includes('anthropic')).init.body).messages[0].content; ok(t[0].source.data === B64, 'image: data-URL prefix removed'); ok(/big  b bowl \/b  of oats/.test(t[1].text) && !t[1].text.includes('<'), 'hint: cleaned and passed'); }
// ---- auth
{ const { r, j, w } = await call({}, good, { }); ok(r.status === 401 && /Sign in/.test(j.message), 'no token → 401'); ok(!w.calls.some(c => c.url.includes('anthropic')), 'no token → AI never called'); }
{ const { r, w } = await call({ authBad: true }); ok(r.status === 401, 'bad token → 401'); ok(!w.calls.some(c => c.url.includes('rpc') || c.url.includes('anthropic')), 'bad token → no credit, no AI'); }
{ const { r } = await call({ authThrows: true }); ok(r.status === 401, 'auth service down → 401 (fails closed)'); }
// ---- request validation
{ const { r } = await call({}, { image: B64, mime: 'image/gif' }); ok(r.status === 415, 'gif → 415'); }
{ const { r, w } = await call({}, { image: 'AAAA', mime: 'image/jpeg' }); ok(r.status === 400, 'tiny image → 400'); ok(!w.calls.some(c => c.url.includes('rpc')), 'tiny image → no credit used'); }
{ const { r } = await call({}, { image: 'A'.repeat(3_000_001), mime: 'image/jpeg' }); ok(r.status === 413, 'huge image → 413'); }
{ const { r } = await call({}, { image: '<script>alert(1)</script>'.repeat(40), mime: 'image/jpeg' }); ok(r.status === 400, 'not base64 → 400'); }
{ const w = world({}); const r = await handle(new Request('https://x/f', { method: 'POST', headers: { Authorization: 'Bearer j', apikey: 'k' }, body: '{nope' }), w.deps); ok(r.status === 400, 'broken JSON → 400'); }
{ const w = world({}); const r = await handle(req(null, undefined, 'GET'), w.deps); ok(r.status === 405, 'GET → 405'); const o = await handle(req(null, {}, 'OPTIONS' as any), w.deps); ok(o.status === 200 && !!o.headers.get('Access-Control-Allow-Headers'), 'OPTIONS → CORS preflight'); }
// ---- setup problems
{ const { r, j } = await call({ noKey: true }); ok(r.status === 500 && /ANTHROPIC_API_KEY/.test(j.message), 'missing secret → clear setup message'); }
{ const { r, j } = await call({ rpcStatus: 404 }); ok(r.status === 500 && /photo-setup\.sql/.test(j.message), 'missing SQL → clear setup message'); }
{ const { r } = await call({ rpcThrows: true }); ok(r.status === 502, 'database unreachable → 502'); }
// ---- limits
{ const { r, j, w } = await call({ credit: { allowed: false, reason: 'user', limit: 30 } }); ok(r.status === 429 && /30 photo/.test(j.message), 'per-user limit → 429'); ok(!w.calls.some(c => c.url.includes('anthropic')), 'limit hit → AI never called'); }
{ const { r, j } = await call({ credit: { allowed: false, reason: 'global' } }); ok(r.status === 429 && /everyone/.test(j.message), 'global limit → 429'); }
// ---- AI failures
for (const [status, want, name] of [[401, 502, 'AI key rejected'], [429, 503, 'AI rate limited'], [529, 503, 'AI overloaded'], [402, 503, 'AI out of credit'], [404, 502, 'unknown model'], [400, 502, 'AI bad request']] as any) { const { r } = await call({ aiStatus: status }); ok(r.status === want, `${name} → ${want}`); }
{ const { r } = await call({ aiThrows: 'AbortError' }); ok(r.status === 504, 'AI timeout → 504'); }
{ const { r } = await call({ aiThrows: 'TypeError' }); ok(r.status === 504, 'AI network error → 504'); }
{ const { r } = await call({ aiBody: { stop_reason: 'refusal', content: [] } }); ok(r.status === 422, 'refusal → 422'); }
{ const { r } = await call({ aiBody: { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Looks tasty!' }] } }); ok(r.status === 502, 'no tool call → 502'); }
// ---- never trust the model's output
{ const evil = { is_food: true, notes: '<img src=x onerror=alert(1)>' + 'n'.repeat(500), items: [
  { name: '<script>alert(1)</script>Rice', portion: 'x'.repeat(300), grams: 999999, calories: -50, protein_g: 'NaN', carbs_g: 1e9, fat_g: 3.14159, fiber_g: null, confidence: 'certain' },
  { name: 'Empty', portion: '', grams: 0, calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, confidence: 'low' },
  ...Array.from({ length: 20 }, (_, i) => ({ name: 'Item ' + i, portion: '1', grams: 10, calories: 50, protein_g: 1, carbs_g: 1, fat_g: 1, confidence: 'low' }))] };
  const { j } = await call({ meal: evil }); const i0 = j.items[0];
  ok(j.items.length === 12, 'sanitize: at most 12 items'); ok(!/[<>]/.test(i0.name) && i0.name.startsWith('script'), 'sanitize: angle brackets stripped from names'); ok(i0.grams === 3000 && i0.calories === 0 && i0.protein_g === 0 && i0.carbs_g === 500 && i0.fat_g === 3.1 && i0.fiber_g === 0, 'sanitize: numbers clamped');
  ok(i0.confidence === 'medium', 'sanitize: bad confidence replaced'); ok(i0.portion.length === 80 && j.notes.length === 300 && !/[<>]/.test(j.notes), 'sanitize: strings capped and cleaned'); ok(!j.items.some((x: any) => x.name === 'Empty'), 'sanitize: empty rows dropped'); }
{ const { j } = await call({ meal: { is_food: false, items: [], notes: 'This is a photo of a dog.' } }); ok(j.is_food === false && j.items.length === 0 && /dog/.test(j.notes), 'non-food photo → empty list + explanation'); }
{ const s = sanitize(undefined); ok(s.items.length === 0 && s.is_food === false, 'sanitize: undefined input is safe'); }

// ================= Google Gemini (free tier) =================
const refunds = (w: any) => w.calls.filter((c: any) => c.url.includes('fs_ai_refund_credit')).length;
{ const { r, j, w } = await call({ gemini: true });
  ok(r.status === 200 && j.provider === 'gemini' && j.items.length === 2, 'gemini: success');
  ok(j.model === 'gemini-3.5-flash-lite', 'gemini: fastest model used first by default');
  const g = w.calls.find((c: any) => c.url.includes('generativelanguage')); const b = JSON.parse(g.init.body);
  ok(g.init.headers['x-goog-api-key'] === 'gem-test' && !g.url.includes('gem-test'), 'gemini: key sent in a header, never in the URL');
  ok(b.contents[0].parts[0].inline_data.mime_type === 'image/jpeg' && b.contents[0].parts[0].inline_data.data.length === 1200, 'gemini: image part');
  ok(b.generationConfig.responseMimeType === 'application/json' && b.generationConfig.responseJsonSchema.required.includes('items'), 'gemini: structured JSON requested');
  ok(!w.calls.some((c: any) => c.url.includes('anthropic.com')), 'gemini: Anthropic never called'); ok(refunds(w) === 0, 'gemini: no refund on success');
  ok(w.calls.map((c: any) => c.url.includes('/auth/v1/user') ? 'auth' : c.url.includes('take_credit') ? 'credit' : 'ai').join(',') === 'auth,credit,ai', 'gemini: auth → credit → AI order'); }
{ const { j } = await call({ gemini: true, env: { AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'sk-ant-test' } }); ok(j.provider === 'anthropic', 'AI_PROVIDER forces the provider'); }
{ const { j } = await call({ env: { GEMINI_API_KEY: 'g', ANTHROPIC_API_KEY: 'a' } }); ok(j.provider === 'anthropic', 'both keys, no AI_PROVIDER → Anthropic'); }
{ const { j } = await call({ env: { AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'g', ANTHROPIC_API_KEY: 'a' } }); ok(j.provider === 'gemini', 'AI_PROVIDER=gemini with both keys'); }
{ const { r, j } = await call({ gemini: true, env: { AI_PROVIDER: 'gemini', GEMINI_API_KEY: '' } }); ok(r.status === 500 && /GEMINI_API_KEY/.test(j.message), 'gemini selected but key missing → clear message'); }
{ const { r, j } = await call({ noKey: true }); ok(r.status === 500 && /GEMINI_API_KEY/.test(j.message) && /ANTHROPIC_API_KEY/.test(j.message), 'no key at all → message offers both'); }
// model fallback: free quotas are per model
{ const tried: string[] = []; const { r, j, w } = await call({ gemini: true, gem: (m: string) => { tried.push(m); return m === 'gemini-3.5-flash-lite' ? R(429, { error: { status: 'RESOURCE_EXHAUSTED' } }) : undefined; } });
  ok(r.status === 200 && j.model === 'gemini-3.6-flash' && tried.join() === 'gemini-3.5-flash-lite,gemini-3.6-flash', 'gemini: 429 → next model, then success'); ok(refunds(w) === 0, 'gemini: fallback success is not refunded'); }
{ const { r, j } = await call({ gemini: true, gem: (m: string) => m === 'gemini-3.5-flash-lite' ? R(404, {}) : undefined }); ok(r.status === 200 && j.model === 'gemini-3.6-flash', 'gemini: unknown model name → next model'); }
{ const { r, j, w } = await call({ gemini: true, gem: () => R(429, {}) }); ok(r.status === 503 && /free limit/.test(j.message), 'gemini: every model rate-limited → friendly 503'); ok(refunds(w) === 1, 'gemini: credit refunded when AI fails'); }
{ const { r } = await call({ gemini: true, gem: () => R(404, {}) }); ok(r.status === 502, 'gemini: no model available → 502'); }
{ const { r, j } = await call({ gemini: true, gem: () => R(400, { error: { message: 'API key not valid. Please pass a valid API key.' } }) }); ok(r.status === 502 && /GEMINI_API_KEY/.test(j.message), 'gemini: bad key → clear message'); }
{ const { r } = await call({ gemini: true, gem: () => R(403, {}) }); ok(r.status === 502, 'gemini: 403 → key problem'); }
{ const { r, w } = await call({ gemini: true, gem: () => R(503, {}) }); ok(r.status === 503 && refunds(w) === 1, 'gemini: overloaded on every model → 503 + refund'); }
{ const { r, w } = await call({ gemini: true, gem: () => 'throw' }); ok(r.status === 504 && refunds(w) === 1, 'gemini: timeout → 504 + refund'); }
{ const { r } = await call({ gemini: true, gem: () => R(200, { promptFeedback: { blockReason: 'SAFETY' } }) }); ok(r.status === 422, 'gemini: blocked prompt → 422'); }
{ const { r } = await call({ gemini: true, gem: () => R(200, { candidates: [{ finishReason: 'SAFETY', content: { parts: [] } }] }) }); ok(r.status === 422, 'gemini: safety stop → 422'); }
{ const { r, j } = await call({ gemini: true, gem: () => R(200, { candidates: [{ content: { parts: [{ text: '```json\n' + JSON.stringify(MEAL) + '\n```' }] } }] }) }); ok(r.status === 200 && j.items.length === 2, 'gemini: JSON wrapped in code fences is accepted'); }
{ const { r } = await call({ gemini: true, gem: () => R(200, { candidates: [{ content: { parts: [{ text: 'Sure! Here is the meal...' }] } }] }) }); ok(r.status === 502, 'gemini: non-JSON answer on every model → 502'); }
{ const { j } = await call({ gemini: true, meal: { is_food: true, items: [{ name: '<b>Rice</b>', portion: 'x', grams: 1e9, calories: -5, protein_g: 1, carbs_g: 1, fat_g: 1, confidence: 'x' }, { name: 'Real', portion: '1', grams: 10, calories: 50, protein_g: 1, carbs_g: 1, fat_g: 1, confidence: 'low' }] } }); ok(!/[<>]/.test(j.items[0].name) || j.items.length === 1, 'gemini: output is sanitised the same way'); }
// refunds also happen for Anthropic failures, and a failed refund never breaks the answer
{ const { r, w } = await call({ aiStatus: 429 }); ok(r.status === 503 && refunds(w) === 1, 'anthropic: credit refunded when the AI fails'); }
{ const { r } = await call({ aiStatus: 429, refundThrows: true }); ok(r.status === 503, 'refund failure is ignored'); }
{ const { w } = await call({ credit: { allowed: false, reason: 'user', limit: 30 } }); ok(refunds(w) === 0, 'limit hit: nothing to refund'); }

// ================= describe a meal in words (text mode) =================
{ const { r, j, w } = await call({}, { text: 'Taco Bell crunchy taco supreme and a medium Baja Blast' });
  ok(r.status === 200 && j.items.length === 2 && j.provider === 'anthropic', 'text: Anthropic estimate works without a photo');
  const b = JSON.parse(w.calls.find((c: any) => c.url.includes('anthropic.com')).init.body); const content = b.messages[0].content;
  ok(content.length === 1 && content[0].type === 'text' && /Baja Blast/.test(content[0].text), 'text: request carries only the description (no image block)');
  ok(/published nutrition/.test(b.system) && /confidence to "low"/.test(b.system), 'text: prompt tells the AI to use published chain nutrition and flag guesses');
  ok(w.calls.map((c: any) => c.url.includes('/auth/v1/user') ? 'auth' : c.url.includes('take_credit') ? 'credit' : 'ai').join(',') === 'auth,credit,ai', 'text: same auth → credit → AI order'); }
{ const { r, j, w } = await call({ gemini: true }, { text: '2 eggs, toast with butter' });
  ok(r.status === 200 && j.provider === 'gemini', 'text: Gemini estimate works without a photo');
  const b = JSON.parse(w.calls.find((c: any) => c.url.includes('generativelanguage')).init.body); ok(b.contents[0].parts.length === 1 && !b.contents[0].parts[0].inline_data && /eggs/.test(b.contents[0].parts[0].text), 'text: Gemini request has no image part'); }
{ const { r, j, w } = await call({}, {}); ok(r.status === 400 && /describe the meal/.test(j.message), 'neither photo nor text → 400'); ok(!w.calls.some((c: any) => c.url.includes('take_credit')), 'neither → no credit used'); }
{ const { r } = await call({}, { text: 'ab' }); ok(r.status === 400, 'text too short → 400'); }
{ const { w } = await call({}, { text: '<b>big</b> burrito' + 'x'.repeat(600) }); const t = JSON.parse(w.calls.find((c: any) => c.url.includes('anthropic.com')).init.body).messages[0].content[0].text; ok(!/[<>]/.test(t) && t.length < 560, 'text: cleaned and capped'); }
{ const { w } = await call({}, { image: B64, mime: 'image/jpeg', text: 'ignored when a photo is sent' }); const c = JSON.parse(w.calls.find((x: any) => x.url.includes('anthropic.com')).init.body).messages[0].content; ok(c[0].type === 'image' && !/ignored when/.test(JSON.stringify(c)), 'photo wins when both are sent'); }
{ const { w } = await call({}, { text: 'chicken burrito', hint: 'no rice' }); const t = JSON.parse(w.calls.find((x: any) => x.url.includes('anthropic.com')).init.body).messages[0].content[0].text; ok(/chicken burrito/.test(t) && /no rice/.test(t), 'text: the "not quite right" hint is added'); }
{ const { r, w } = await call({ aiStatus: 429 }, { text: 'a salad' }); ok(r.status === 503 && refunds(w) === 1, 'text: failures give the credit back too'); }
{ const { r } = await call({}, { image: 'AAAA', mime: 'image/jpeg', text: 'a perfectly good description' }); ok(r.status === 400, 'a broken photo is still rejected even with text'); }

// ================= speed: low thinking, a hard deadline, timing =================
{ const { r, j, w } = await call({ gemini: true }); const b = JSON.parse(w.calls.find((c: any) => c.url.includes('generativelanguage')).init.body);
  ok(b.generationConfig.thinkingConfig?.thinkingLevel === 'low', 'gemini: thinking level LOW is requested'); ok(b.generationConfig.maxOutputTokens === 3000, 'gemini: output cap');
  ok(j.timing && typeof j.timing.total === 'number' && typeof j.timing.ai === 'number' && typeof j.timing.auth === 'number' && typeof j.timing.credit === 'number', 'timing breakdown returned on success');
  ok(Array.isArray(j.timing.tried) && /gemini-3\.5-flash-lite 200 /.test(j.timing.tried[0]), 'timing lists each model tried'); }
{ const { w } = await call({ gemini: true, env: { GEMINI_THINKING: 'minimal' } }); ok(JSON.parse(w.calls.find((c: any) => c.url.includes('generativelanguage')).init.body).generationConfig.thinkingConfig.thinkingLevel === 'minimal', 'GEMINI_THINKING=minimal is honoured'); }
{ const { w } = await call({ gemini: true, env: { GEMINI_THINKING: 'default' } }); ok(!('thinkingConfig' in JSON.parse(w.calls.find((c: any) => c.url.includes('generativelanguage')).init.body).generationConfig), 'GEMINI_THINKING=default leaves the model to decide'); }
// a model that doesn't accept a thinking level is retried, same model, without it
{ const seen: any[] = []; const { r, j } = await call({ gemini: true, gem: (m: string, init: any) => { const b = JSON.parse(init.body); seen.push([m, !!b.generationConfig.thinkingConfig]); return b.generationConfig.thinkingConfig ? R(400, { error: { message: 'Thinking level is not supported for this model.', status: 'INVALID_ARGUMENT' } }) : undefined; } });
  ok(r.status === 200 && seen.length === 2 && seen[0][1] === true && seen[1][1] === false && seen[0][0] === seen[1][0], 'unsupported thinking level → same model retried without it'); }
// thought summaries are never mistaken for the answer
{ const { r, j } = await call({ gemini: true, gem: () => R(200, { candidates: [{ content: { parts: [{ thought: true, text: 'Let me think about rice...' }, { text: JSON.stringify(MEAL) }] } }] }) }); ok(r.status === 200 && j.items.length === 2, 'thought parts are ignored'); }
// a stalled answer is cut off, even when the headers already arrived
const stall = (m: string, init: any) => ({ status: 200, ok: true, text: () => new Promise((_res, rej) => init.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })))) }) as any;
{ const t0 = Date.now(); const { r, j, w } = await call({ gemini: true, env: { AI_TIMEOUT_MS: '250' }, gem: stall as any }); const ms = Date.now() - t0;
  ok(r.status === 504 && /too long/.test(j.message), 'stalled answer body → 504 "too long"'); ok(ms < 1200, `stalled answers are cut off quickly (${ms} ms, not minutes)`); ok(refunds(w) === 1, 'stalled answer → credit refunded'); ok(j.timing && j.timing.ai < 2, 'timing reported even on failure'); }
{ const t0 = Date.now(); const { r, w } = await call({ gemini: true, env: { AI_TIMEOUT_MS: '300' }, gem: stall as any }); const ms = Date.now() - t0; const attempts = w.calls.filter((c: any) => c.url.includes('generativelanguage')).length; ok(attempts <= 2 && ms < 900, `overall deadline: at most 2 attempts, under 0.9 s (got ${attempts} in ${ms} ms)`); }
{ const t0 = Date.now(); const { r, j, w } = await call({ env: { AI_TIMEOUT_MS: '250' }, stallAnthropic: true }); const ms = Date.now() - t0; ok(r.status === 504 && ms < 1000, `Claude: a stalled answer is cut off too (${ms} ms)`); ok(refunds(w) === 1, 'Claude: stalled answer → credit refunded'); ok(j.timing && Array.isArray(j.timing.tried), 'Claude: timing reported'); }

console.log(JSON.stringify({ pass, fail, failures: bad }, null, 1));
Deno.exit(fail ? 1 : 0);
