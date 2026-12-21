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

// Copied from Gym Pal, which lays out correctly as a home-screen app on his iPhone.
// The page behind the app takes the app's background, or iOS shows strips under the status bar
// and the home bar. Opened from the iPhone home screen, iOS can report a page height that leaves
// out the status bar, so the app ends short of the bottom edge and a blank strip shows under the
// tab bar. When the page is shorter than the screen, stretch it to the full screen height.
// iOS only: on Android the screen height also counts the status and navigation bars.
const pageStyle = `<style>
      html, body { background-color: #F7F5F2; }
      @media (prefers-color-scheme: dark) { html, body { background-color: #111214; } }
      html, body, #root { height: var(--app-height, 100%) !important; }
    </style>`;

const fullScreenFix = `<script>
(function () {
  var ua = window.navigator.userAgent;
  var ios = /iPhone|iPad|iPod/.test(ua) || (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
  if (!ios || /Android/.test(ua)) return;
  var standalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  if (!standalone) return;
  var fit = function () {
    var portrait = window.innerHeight >= window.innerWidth;
    var full = portrait ? Math.max(screen.height, screen.width) : Math.min(screen.height, screen.width);
    document.documentElement.style.setProperty('--app-height', Math.max(window.innerHeight, full) + 'px');
  };
  fit();
  window.addEventListener('resize', fit);
  window.addEventListener('orientationchange', function () { setTimeout(fit, 300); });
})();
</script>`;

const head = [
  pageStyle,
  fullScreenFix,
  staleGuard,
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
