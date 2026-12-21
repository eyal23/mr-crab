// After `expo export --platform web`: make dist/ an installable home-screen web app for GitHub Pages.
// Usage: node scripts/web-postbuild.mjs dist /mr-crab
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [dist = 'dist', base = '/mr-crab'] = process.argv.slice(2);
const b = base.replace(/\/$/, '');
if (!existsSync(join(dist, '_expo'))) throw new Error('export looks wrong: no _expo folder');

copyFileSync('web/icon-512.png', join(dist, 'icon-512.png'));
copyFileSync('web/icon-180.png', join(dist, 'apple-touch-icon.png'));
writeFileSync(join(dist, '.nojekyll'), ''); // let Pages serve the _expo folder
writeFileSync(
  join(dist, 'manifest.webmanifest'),
  JSON.stringify(
    {
      name: 'Mr Crab',
      short_name: 'Mr Crab',
      start_url: `${b}/`,
      scope: `${b}/`,
      display: 'standalone',
      background_color: '#F7F5F2',
      theme_color: '#EF5B47',
      icons: [{ src: `${b}/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any maskable' }],
    },
    null,
    2,
  ),
);

// Opened from the iPhone home screen, the page fills the whole screen under the status bar
// (black-translucent), and the app pads by env(safe-area-inset-*) through react-native-safe-area-context.
// iOS can report a page height taller than the visible screen there, which pushed the tab bar below the
// bottom edge. Pinning the app to the screen's four edges lets the browser size it to what's visible.
// If a cached page points at a bundle that a newer deploy replaced, its script fails to load: reload
// once from the server instead of showing a broken app.
const staleGuard = `<script>
(function () {
  var key = 'mr-crab-reloaded';
  window.addEventListener('error', function (e) {
    var t = e.target;
    if (!t || t.tagName !== 'SCRIPT') return;
    try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch (_) { return; }
    location.replace(location.pathname + '?v=' + Date.now());
  }, true);
  window.addEventListener('load', function () { setTimeout(function () { try { sessionStorage.removeItem(key); } catch (_) {} }, 5000); });
})();
</script>`;

// On the iPhone home screen, iOS can give the page a window that stops about a status bar's height
// above the bottom edge, with an opaque strip below it. Content placed there is hidden, so the app
// keeps to the window, and the tab bar skips the home bar spacing (the strip already holds the home
// bar). The class short-window marks it (measured from the app's box, since window.innerHeight can
// still report the full screen); the page behind takes the tab bar colour.
const fullScreen = `<script>
(function () {
  var ua = window.navigator.userAgent;
  var ios = /iPhone|iPad|iPod/.test(ua) || (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
  var standalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  if (!ios || !standalone) return;
  var d = document.documentElement;
  d.classList.add('standalone');
  function fit() {
    var portrait = window.innerHeight >= window.innerWidth;
    var full = portrait ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
    var root = document.getElementById('root');
    var h = root ? root.getBoundingClientRect().height : window.innerHeight;
    d.classList.toggle('short-window', full - h > 20);
  }
  document.addEventListener('DOMContentLoaded', fit);
  window.addEventListener('load', fit);
  window.addEventListener('resize', fit);
  window.addEventListener('orientationchange', function () { setTimeout(fit, 300); });
})();
</script>`;

const head = [
  staleGuard,
  fullScreen,
  `<style>html, body { height: 100%; margin: 0; overflow: hidden; } #root { position: fixed; top: 0; right: 0; bottom: 0; left: 0; height: auto !important; } body { background-color: #F7F5F2; } @media (prefers-color-scheme: dark) { body { background-color: #111214; } } html.standalone, html.standalone body { background-color: #FFFFFF; } @media (prefers-color-scheme: dark) { html.standalone, html.standalone body { background-color: #1B1C1F; } }</style>`,
  `<link rel="manifest" href="${b}/manifest.webmanifest">`,
  `<link rel="apple-touch-icon" href="${b}/apple-touch-icon.png">`,
  `<meta name="apple-mobile-web-app-capable" content="yes">`,
  `<meta name="mobile-web-app-capable" content="yes">`,
  `<meta name="apple-mobile-web-app-title" content="Mr Crab">`,
  `<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">`,
  `<meta name="robots" content="noindex">`,
].join('\n    ');

const indexPath = join(dist, 'index.html');
let html = readFileSync(indexPath, 'utf8');
html = html.replace(/<meta name="viewport"[^>]*>/, '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no">');
html = html.replace('</head>', `    ${head}\n  </head>`);
writeFileSync(indexPath, html);
writeFileSync(join(dist, '404.html'), html); // deep links (e.g. /mr-crab/budget) load the app too
console.log('web app ready in', dist);
