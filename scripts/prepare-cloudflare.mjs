// Rewrites a root-base build for Cloudflare Pages: canonical/OG/sitemap
// URLs point at SITE_ORIGIN instead of the GitHub Pages subpath, and no
// top-level 404.html remains (it would disable Pages' SPA fallback).
import fs from 'fs';
import path from 'path';

const dist = path.resolve('dist');
const origin = (process.env.SITE_ORIGIN || 'https://mawqii.pages.dev').replace(/\/$/, '');
const OLD = 'https://amoal2030.github.io/METJAR';

if (!fs.existsSync(path.join(dist, 'index.html'))) {
  console.error('dist/index.html missing — run the Vite build first.');
  process.exit(1);
}
fs.rmSync(path.join(dist, '404.html'), {force: true});

let rewritten = 0;
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(html|xml|txt)$/.test(entry.name)) {
      const before = fs.readFileSync(full, 'utf8');
      let after = before.split(OLD).join(origin);
      if (entry.name === 'robots.txt') {
        after = after.replaceAll('/METJAR/', '/').replaceAll('Allow: /METJAR', 'Allow: /');
      }
      if (after !== before) {
        fs.writeFileSync(full, after);
        rewritten += 1;
      }
    }
  }
};
walk(dist);
console.log(`Cloudflare build ready: origin=${origin}, files rewritten=${rewritten}, 404.html removed.`);
