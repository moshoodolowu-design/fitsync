# Photo logging setup (about 10 minutes, one time)

> **Updating from an older version?** The server function now also understands written descriptions (“Taco Bell Crunchwrap Supreme and a Baja Blast”). To turn that on, open your `food-photo` function in Supabase (Edge Functions → food-photo), replace all of its code with the latest `supabase/functions/food-photo/index.ts` from GitHub, and tap **Deploy**. Your key, secrets and limits stay as they are.

"Snap a meal" lets you take a photo of your food and have an AI estimate the foods, portions and calories. It needs a small private server piece, because the AI key must **never** sit inside the app where anyone could copy it. You'll do three things in a browser: get an AI key, run one SQL block, and paste one function into Supabase.

## Free or paid? Pick one

| | **Free: Google Gemini** | **Paid: Anthropic Claude** |
|---|---|---|
| Cost | Free (Google's free tier) | Roughly 1 US cent per photo, from credit you add |
| Limits | Google sets daily limits on free keys and can change them. If one model runs out, the app tries the next | Only your credit and your spending cap |
| Privacy | **On Google's free tier, Google may use your photos to improve its products.** Switching your Google key to a paid plan turns that off | Photos are processed under Anthropic's API terms |
| Setup | Just a Google account | A separate Anthropic account with a card |

Both work the same in the app. You can start free and switch later by changing one secret. I haven't compared the two on accuracy, so try a few meals with each if you can.

**What a daily limit means here.** On top of whatever Google or Anthropic allow, the app gives each person 30 successful photos a day and everyone together 300. A photo that fails on the AI's side doesn't count.

---

## Part 1: Get an AI key

### Option A: Free (Google Gemini)

1. Go to **aistudio.google.com** and sign in with a Google account.
2. Tap **Get API key** (or **API keys**) → **Create API key**.
3. **Copy the key** and keep it handy for Part 4.

### Option B: Paid (Anthropic Claude)

1. Go to **platform.claude.com** (also reachable at console.anthropic.com) and create an account. This is separate from the Claude chat app.
2. Add a few dollars of credit under **Billing**.
3. Under **Limits**, set a **monthly spend limit** (for example $5) as a safety net.
4. **API keys** → **Create key** → name it `fitsync` → copy the key (it starts with `sk-ant-`). You can only see it once.

## Part 2: Add the daily-limit table in Supabase

1. Open your project at **supabase.com/dashboard**.
2. Left menu → **SQL Editor** → **New query**.
3. Open **`photo-setup.sql`** in your GitHub repo, copy **everything**, paste it in, and tap **Run**.
4. You should see "Success. No rows returned". Running it twice is fine.

## Part 3: Add the function

1. Left menu → **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Name it exactly: `food-photo`
3. Delete the sample code in the editor.
4. Open **`supabase/functions/food-photo/index.ts`** in your GitHub repo, copy **everything**, and paste it into the editor.
5. If you see a switch called **"Verify JWT with legacy secret"** (or similar), turn it **off**. The function checks who's signed in by itself, and this switch can wrongly block people on newer projects.
6. Tap **Deploy function** and wait for the success message (10 to 30 seconds).

## Part 4: Give the function your AI key

1. **Edge Functions** → **Secrets** (in some versions: **Project Settings → Edge Functions → Secrets**).
2. **Add new secret**:
   - Free option: name `GEMINI_API_KEY`, value = your Google key
   - Paid option: name `ANTHROPIC_API_KEY`, value = your Anthropic key
3. Save. (If you add both keys, Claude is used unless you also add `AI_PROVIDER` = `gemini`.)

## Part 5: Try it

You can also tap **✨ Describe it instead** under the food search bar and type what you ate. This is the way to log restaurant and chain items that no free database has. It uses the same key and daily limit as photos.


1. Update the app (v3.4.1) and sign in. Photo logging needs an account.
2. **Diary → + on a meal → the camera icon** next to the barcode icon.
3. Take a photo. In a few seconds you'll see the foods with calories. Fix anything that's off, tap **½× / 1½× / 2×** to adjust a portion, untick anything you didn't eat, then **Log**.

---

## Optional settings

Add these the same way as the key in Part 4 (all optional):

| Secret name | What it does | Default |
|---|---|---|
| `AI_PROVIDER` | `gemini` or `anthropic`. Only needed if you add both keys | whichever key you added (Claude if both) |
| `GEMINI_MODELS` | Gemini models to try, in order, separated by commas. The default puts the fastest first. | `gemini-3.5-flash-lite,gemini-3.6-flash,gemini-3.8-flash` |
| `GEMINI_THINKING` | How hard Gemini “thinks” before answering: `low` (default, fast), `minimal` (fastest), `medium`, `high`, or `default` (slowest) | `low` |
| `AI_TIMEOUT_MS` | Longest wait for one AI attempt, in milliseconds | `25000` |
| `ANTHROPIC_MODEL` | Claude model. `claude-haiku-5-5` is about 10× cheaper, a bit less accurate | `claude-sonnet-5-5` |
| `AI_DAILY_LIMIT` | Photos per person per day | 30 |
| `AI_GLOBAL_LIMIT` | Photos per day across everyone | 300 |

## If something goes wrong

| What you see | What to do |
|---|---|
| "Photo logging isn't set up on your server yet" | The function isn't deployed or isn't named `food-photo`. Redo Part 3. |
| "…a GEMINI_API_KEY (free) or ANTHROPIC_API_KEY secret" | Redo Part 4 and make sure the function was deployed first. |
| "…Run photo-setup.sql in Supabase" | Redo Part 2. |
| "Sign in to use photo logging" or "sign-in expired" | Sign in again. If it keeps happening, turn off the "Verify JWT" switch (Part 3 step 5). |
| "The AI key was rejected" | The key was copied wrong or deleted. Make a new one and update the secret. |
| "Google's free limit has been reached for now" | You've used Google's free allowance for now. Try later (it resets daily), or switch to the paid option. |
| "busy or out of credit" (Claude) | Add credit in your Anthropic account, or try again in a minute. |
| "None of the AI model names are available" | Google renamed its models. Set `GEMINI_MODELS` to current names from aistudio.google.com. |
| "used your 30 photo estimates for today" | The app's daily limit. It resets at midnight UTC, or raise `AI_DAILY_LIMIT`. |

## If an estimate is slow

- A normal estimate takes about **5 to 15 seconds**. The screen shows a live timer. After 50 seconds the app stops waiting and tells you.
- If one fails or is slow, the screen shows **how long it took and which AI models were tried**, for example `gemini-3.5-flash-lite 429 0.4s → gemini-3.6-flash 200 5.1s`. A `429` means Google's free limit was hit on that model and the next one was used.
- Make sure your server function is the **latest version** (copy `supabase/functions/food-photo/index.ts` from GitHub again and deploy). Older versions let Gemini think for a long time.
- Still slow? Try `GEMINI_THINKING` = `minimal`, or switch to a different provider.
- Supabase's **Edge Functions → food-photo → Logs** also records each request's timing.

## Good to know

- **Estimates, not measurements.** Portions from a photo can be off by 20 to 30 percent or more, especially with sauces, soups and mixed dishes. That's why you review before logging. The more of the plate is visible, the better.
- **The "Not quite right?" box** lets you tell the AI what it is (for example "cauliflower rice, not white rice") and re-check.
- **Privacy.** The photo goes from your phone to your own Supabase function, then to the AI provider you chose. FitSync doesn't store it. Nobody can use the feature without being signed in, and the limits protect your key.
- **Never put an AI key in `config.js` or anywhere in the app.** It belongs only in the Supabase secret.
