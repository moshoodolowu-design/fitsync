// FitSync Elite — configuration
// 1) Paste your Supabase Project URL and *anon public* key (Project Settings → API).
//    The anon key is safe to ship in a web app because row-level security protects the data.
//    NEVER paste the service_role key here.
// 2) Leave both blank to run in local-only mode (no accounts, no cloud).
window.FITSYNC_CONFIG = {
  SUPABASE_URL: "https://wxizpansgweaohpriatc.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_a2mNVQ4ucIakKnYmgfVD7Q_yhatre0Y",
  USDA_API_KEY: "pcgGkFcrLt88WbfwDGMBKFzLGTqQtKMkTNGbTqWd",     // optional: free key from fdc.nal.usda.gov/api-key-signup (blank = shared DEMO_KEY, low limits)
  YOUTUBE_API_KEY: "AIzaSyB7ShAf8lszLpzOxBjQ52oWe1P0rytbYKk",   // how-to videos in the exercise guide (restricted to YouTube Data API v3 + this site)
  NATIVE_SCHEME: "com.fitsync.elite",   // Android app only: must match android-app/capacitor.config.json appId
  ENABLE_GOOGLE: false   // set true after enabling the Google provider in Supabase Auth
};
