# FitSync Elite — Android app (Capacitor) v2.3.0

The same `index.html` runs here inside a native shell. In the Android app it also gets **automatic step sync from Health Connect**
(Samsung Health, Google Fit, Fitbit, Garmin and most watches write to it), plus sign-in that returns to the app.

> **Status:** this project was assembled and checked with `npm ci` + `cap sync`, and the step-sync logic was tested against a mocked
> plugin. It has **not been compiled into an APK or run on a phone yet** (no Android SDK in the environment where it was built).
> Expect to do one test pass on your own device.

## 1) Configure (5 minutes)
1. **Web config** — fill `../config.js` (Supabase URL + anon key). Keep `NATIVE_SCHEME` equal to the app ID (`com.fitsync.elite`).
2. **Supabase redirect** — Authentication → URL Configuration → add `com.fitsync.elite://auth` to *Redirect URLs*.
   Without this, the sign-in email / Google can’t return to the app.
3. **Privacy policy** — host `../privacy.html` with your web app, put your email in it, then set the real address in
   `android/app/src/main/res/values/strings.xml` → `privacy_policy_url` (Health Connect shows this screen to users).

*Changing the app ID (needed for the Play Store):* update `appId` in `capacitor.config.json`, `applicationId`/`namespace` in
`android/app/build.gradle`, `package_name` + `custom_url_scheme` in `strings.xml`, move `MainActivity.java` to the matching folder and
package line, set `NATIVE_SCHEME` in `../config.js`, and add the new `…://auth` redirect in Supabase.

## 2) Build — pick one
**A. No installs (GitHub Actions):** push this whole folder to a GitHub repo → *Actions* → **Build Android APK** → *Run workflow* →
download `fitsync-elite-debug-apk` → copy the APK to your phone → open it (allow “install unknown apps” once).

**B. Android Studio:** install Android Studio (JDK 21 is bundled) → in this folder run
`npm install`, then `npm run sync`, then `npm run open` → press ▶ with your phone connected (USB debugging on).
Command line alternative: `npm run build:debug` → APK at `android/app/build/outputs/apk/debug/app-debug.apk`.

After you change `index.html` (or anything in the web folder), run `npm run sync` again before rebuilding.

## 3) First run on the phone
1. Sign in (email link or Google).
2. **More → Automatic Step Sync → Connect Health Connect → allow Steps.**
   - Android 14+: Health Connect is built in. Android 9–13: install “Health Connect” from the Play Store (the app offers a shortcut).
   - Make sure your watch/fitness app is set to write to Health Connect (Samsung Health: Settings → Health Connect).
3. Steps refresh each time you open FitSync and every 15 min while it’s open. **Sync now** forces it.

## About the signing key
Debug/sideload builds are signed with the fixed key in `android/app/fitsync-debug.keystore` so every new build installs **as an update**
(your data stays). That key is public in this folder, which is fine for personal sideloading but **not** for Google Play — create your
own private release key for that. Each cloud build also gets a higher `versionCode` automatically (`-Pvc=<run number>`).

## Releasing on Google Play (later)
- Create a signing key and build a bundle: `npm run build:release` (configure signing in `android/app/build.gradle` first).
- Play Console needs: a unique app ID, the privacy-policy URL, the **Data safety** form, and the **Health Connect permissions declaration**
  (justification: reading steps — and optionally active calories — to display the user’s daily totals; read-only, no sharing).
  Only `READ_STEPS` and `READ_ACTIVE_CALORIES_BURNED` are requested; the plugin’s other permissions are stripped in `AndroidManifest.xml`.

## Known limitations (be aware before relying on it)
- **Steps sync on open + every 15 min while open.** There is no true background sync when the app is closed.
- **Exports** (CSV, JSON backup) open Android’s share sheet instead of downloading; pick Drive/Files/email to keep the file.
- **Barcode camera scanning** depends on the WebView supporting `BarcodeDetector` and may fall back to typing the digits.
- **Reminders are real Android alarms** (inexact, so up to a few minutes late). They are planned 1–2 weeks ahead and re-planned whenever you
  open or use the app, so open FitSync at least every week or two. Battery-saver modes can delay or block them.
- **Health Connect has no data on an emulator** unless you add some in the Health Connect app.
- Android only. iOS/HealthKit isn’t set up (the plugin supports it, but it needs a Mac and an Apple developer account).
