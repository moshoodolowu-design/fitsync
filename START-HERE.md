# FitSync Elite: Start Here

This guide takes you from nothing to a working fitness app on your phone, with automatic step syncing. You don't need to know how to code. Everything is free except an optional $25 Google Play fee at the very end.

**Time:** about 40 minutes for the web app (Parts 1–5), then about 30 more for the Android app with automatic steps (Parts 6–7).
**You need:** a computer (Windows, Mac or Chromebook), your Android phone, an email address, and a web browser (Chrome or Edge works best).

> **Do Parts 1–5 first.** The web app is useful on its own, and the Android app depends on it.

---

## Before you start: pick two names

1. **Your GitHub username.** You'll create it in Part 1, e.g. `jsmith`. Use lowercase letters and numbers only.
2. **Your repository name.** Use `fitsync`.

Your app's web address will be:

`https://YOURUSERNAME.github.io/fitsync/`

Write it down with your real username. It must be exactly right in Part 2, including the slash at the end.

---

## Part 1: Create two free accounts (5 min)

1. Go to **github.com** and sign up. Verify your email. GitHub will store your files, host your web app, and build your Android app.
2. Go to **supabase.com**, click **Start your project**, and sign in with your GitHub account. Supabase is the database that stores your logs and handles sign-in.

No credit card is needed for either.

---

## Part 2: Set up the database (10 min)

**2a. Create the project**
1. In Supabase, click **New project**. Name it `fitsync`.
2. Set a database password (save it somewhere; the app doesn't need it). Pick the region closest to you. Click **Create new project** and wait about 2 minutes.

**2b. Create the tables**
1. Unzip the file I gave you (Windows: right-click → **Extract All**; Mac: double-click).
2. In Supabase, open **SQL Editor** (left menu) → **New query**.
3. Open `setup.sql` from the unzipped folder in Notepad (Windows) or TextEdit (Mac). Select all, copy, paste into Supabase, and click **Run**.
4. ✅ You should see **Success. No rows returned.**

**2c. Copy your two keys**
1. Open **Project Settings** (gear icon) → **API Keys** (or **API**; menus get renamed from time to time).
2. Copy the **Project URL** (looks like `https://abcdxyz.supabase.co`).
3. Copy the **anon public** key. If you only see a **Publishable key**, use that. Paste both into a note for the next part.
4. ⚠️ Never use the **service_role** or **secret** key. It would give anyone full access to your data.

**2d. Tell Supabase your web address**
1. Go to **Authentication → URL Configuration**.
2. **Site URL:** paste `https://YOURUSERNAME.github.io/fitsync/`
3. **Redirect URLs:** click **Add URL** and add both of these:
   - `https://YOURUSERNAME.github.io/fitsync/`
   - `com.fitsync.elite://auth` (this one lets the Android app finish signing in)
4. Click **Save**.

---

## Part 3: Put your settings into the app (5 min)

Edit three small text files in the unzipped folder. Use **Notepad** on Windows. On Mac use **TextEdit** and choose **Format → Make Plain Text** first. Keep the quotation marks straight.

**3a. `config.js`**: put your two values between the quotes:

```
SUPABASE_URL: "https://abcdxyz.supabase.co",
SUPABASE_ANON_KEY: "paste-your-anon-key-here",
```

Leave everything else as it is. Save.

**3b. `privacy.html`**: find `[YOUR CONTACT EMAIL]` and replace it with your email. Save.

**3c. `android-app/android/app/src/main/res/values/strings.xml`**: find this line and replace the web address with yours:

```
<string name="privacy_policy_url">https://YOURUSERNAME.github.io/fitsync/privacy.html</string>
```

Save all three.

---

## Part 4: Put it on GitHub and publish the web app (10 min)

1. On github.com click **+** (top right) → **New repository**. Name: `fitsync`. Choose **Public**. Click **Create repository**.
2. On the next page click the link **uploading an existing file**.
3. Open the unzipped `fitsync-elite-pwa` folder. Select **everything inside it** (all files and folders), not the folder itself. Drag it all into the GitHub page. Use Chrome or Edge, since Safari can be unreliable with folders.
4. Wait for the upload bar to finish. Scroll down and click **Commit changes**.
   - The project is about 80 files, which fits in one upload (GitHub's limit is 100). If GitHub still complains, upload the top-level files first, then the `android-app` folder.
5. Turn on hosting: in your repo click **Settings → Pages**. Under **Build and deployment**, set **Source** to **Deploy from a branch**. Choose branch **main** and folder **/ (root)**, then **Save**.
6. Wait 1–3 minutes and refresh the Pages screen until it says your site is live. Open `https://YOURUSERNAME.github.io/fitsync/`.
7. ✅ You should see FitSync Elite.

> The repository is public, and so is your `config.js`. That's fine. The Supabase anon key is designed to be public, and your data is protected by database rules. Just never put a secret key in it.

---

## Part 5: Try it on your phone (5 min)

1. On your Android phone, open your web address in **Chrome**.
2. Enter your email and tap **Email me a sign-in link**. Open the email on the same phone and tap the link. You should land back in FitSync, signed in.
   - The email can take a minute. Check spam.
3. Install it: Chrome menu **⋮ → Install app** (or **More → Install FitSync as an app** inside FitSync).
4. Take it for a spin: search a food on the **Food** tab, log a set on **Lifts**.

🎉 You now have a working app. Stop here if you only want the web version. Continue for automatic steps.

---

## Part 6: Build the Android app (15 min)

You don't need Android Studio. GitHub builds it for you in the cloud.

**6a. Add the build recipe**
*(If your repo already shows a `.github` folder, the recipe was uploaded with everything else: open `.github/workflows/android-apk.yml` to check it, then skip to 6b.)*
1. In your repo click **Add file → Create new file**.
2. In the name box, type exactly: `.github/workflows/android-apk.yml` (typing each `/` makes a folder).
3. Paste this into the big text area:

```yaml
name: Build Android APK
on:
  workflow_dispatch:
jobs:
  apk:
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: android-app
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
          cache-dependency-path: android-app/package-lock.json
      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: 21
      - uses: android-actions/setup-android@v3
      - run: npm ci
      - run: npm run sync
      - run: chmod +x android/gradlew
      - run: ./gradlew assembleDebug --no-daemon -Pvc=${{ github.run_number }}
        working-directory: android-app/android
      - uses: actions/upload-artifact@v4
        with:
          name: fitsync-elite-debug-apk
          path: android-app/android/app/build/outputs/apk/debug/app-debug.apk
```

4. Click **Commit changes** (twice if asked).

**6b. Run the build**
1. Click the **Actions** tab. On the left click **Build Android APK**, then **Run workflow** (the button on the right) → **Run workflow**.
2. Wait about 8–12 minutes. A yellow dot means running; a green ✅ means done.
3. ❌ If it turns red, jump to **When something goes wrong** below.

**6c. Download and install**
1. Click the finished run. Scroll to **Artifacts** and click **fitsync-elite-debug-apk** to download a zip.
2. Get it onto your phone: easiest is to download it in Chrome on the phone itself. Otherwise send it to yourself by email or Google Drive.
3. On the phone, open the **Files** app, tap the zip to extract it, then tap **app-debug.apk**.
4. Android asks permission to **install unknown apps** for the app you opened it from (Files or Chrome). Allow it once.
5. If Play Protect says the app is unverified, tap **Install anyway**. It's your own app.

**6d. Sign in inside the app**
1. Open **FitSync Elite** and tap **Email me a sign-in link**. Use the same email as before. Your data from the web app appears.
2. Open the email, tap the link, and when Android asks which app to open it with, choose **FitSync Elite**.

---

## Part 7: Turn on automatic steps, reminders and exports (5 min)

**7a. Steps**
1. Open the **More** tab → **Automatic Step Sync** → **Connect Health Connect**.
2. Android shows a permission screen. Allow **Steps**.
   - Android 14 or newer has Health Connect built in. On older versions the app will offer a Play Store link to install it. Do that, then tap Connect again.
3. Make sure your watch or fitness app writes to Health Connect. In **Samsung Health**: Settings → Health Connect → allow steps. In **Fitbit, Garmin, Google Fit** and others, look for a Health Connect or connected-apps setting in that app.
4. Back in FitSync tap **Sync now**. ✅ Today's steps appear at the top, marked ⌚ **Steps (synced)**.

If the numbers look doubled, set **Data source** to your tracker (for example Samsung Health) instead of All sources.

**7b. Reminders**
1. **More → Reminders**: switch on what you want and set the times. Tap **Enable notifications** when asked.
2. Tap **Send test**, then lock your phone. A notification should arrive in about 5 seconds.
3. If reminders don't ring later: Android **Settings → Apps → FitSync Elite → Battery → Unrestricted**.
4. Open the app at least once every week or two. It plans reminders ahead each time you use it.

**7c. Exports**
**More → Export your data** opens Android's share sheet. Pick Drive, Files or email to keep the file.

---

## When something goes wrong

| What you see | What to do |
|---|---|
| Your GitHub address shows a 404 page | Wait 3 minutes and refresh. Check Settings → Pages is set to **main** and **/ (root)**, and your address ends in `/fitsync/`. |
| Banner says **Cloud not configured** | `config.js` wasn't updated, or your browser kept the old copy. Edit `config.js` on GitHub (pencil icon), commit, then open the site twice, or clear site data in Chrome. |
| The sign-in email never arrives | Check spam. Supabase's built-in email is limited (a few per hour, and may only send to your own account email). Wait an hour or try again. For friends, see "Inviting friends" below. |
| The sign-in link says "invalid" or "redirect" | A web address in Part 2d is wrong or missing. It must match exactly, including the final `/`. |
| Build shows a red ❌ | Click the failed run → click the step with the red ✗ → copy the last 30 lines of text and send them to me. |
| "App not installed" | Remove any older FitSync app first (hold the icon → App info → Uninstall), then install again. |
| Steps show 0 | In **Manage in Health Connect**, check FitSync has Steps access, and that your watch app is writing to Health Connect. Try Data source = All sources. |
| No notifications | Allow notifications in Android Settings → Apps → FitSync Elite → Notifications, and set Battery to Unrestricted. |
| Sign-in link opens a browser tab instead of the app | In Android, choose **FitSync Elite** if asked, and make sure you requested the link from inside the Android app, not the web version. |

**Good to know**
- **Supabase free projects pause after about 7 days of no use.** If the app can't sync, open supabase.com → your project → **Restore**. Using the app regularly keeps it awake.
- **Updating the app later:** edit the files on GitHub, then run **Build Android APK** again and install the new APK over the old one. Your data stays. The web version updates by itself within minutes.
- **Backups:** being signed in backs your data up. You can also export a JSON backup from More.
- **Inviting friends:** they can use the web version or install the APK you built. Supabase's free email service is limited, so for more than a couple of people add a free email provider later (I can walk you through it).
- **Google sign-in** and **a Play Store listing** are optional extras. Skip them for now.

---

## If you get stuck

Tell me **which Part and step number** you're on and what you see on screen (a screenshot works well). For build errors, paste the last 30 lines of the red step.
