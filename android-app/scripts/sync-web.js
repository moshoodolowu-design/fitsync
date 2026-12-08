// Copies the web app (one folder up) plus Capacitor's browser runtime into www/ for bundling into the Android app.
const fs = require('fs'), path = require('path');
const src = path.resolve(__dirname, '..', '..'), dst = path.resolve(__dirname, '..', 'www');
const FILES = ['index.html', 'config.js', 'manifest.webmanifest', 'privacy.html', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];
fs.rmSync(dst, { recursive: true, force: true });
fs.mkdirSync(dst, { recursive: true });
for (const f of FILES) {
  const from = path.join(src, f);
  if (!fs.existsSync(from)) { console.error('Missing web file: ' + f); process.exit(1); }
  fs.copyFileSync(from, path.join(dst, f));
}
// The Health plugin's privacy-policy screen loads this file name from the app's bundled assets (works offline)
fs.copyFileSync(path.join(src, 'privacy.html'), path.join(dst, 'privacypolicy.html'));
// Capacitor's single-file runtime (index.html loads it only when running inside the Android app)
const rt = path.resolve(__dirname, '..', 'node_modules', '@capacitor', 'core', 'dist', 'capacitor.js');
if (!fs.existsSync(rt)) { console.error('Run "npm install" first (Capacitor runtime not found).'); process.exit(1); }
fs.copyFileSync(rt, path.join(dst, 'capacitor.js'));
console.log('Copied ' + FILES.length + ' web files + capacitor.js into www/');
