import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

const BUILD_ID = new Date().toISOString();

export default defineConfig(() => {
  return {
    define: { __METJAR_BUILD_ID__: JSON.stringify(BUILD_ID) },
    // GitHub Pages serves this repo under /METJAR/; the deploy workflow
    // sets VITE_BASE_PATH so built asset URLs resolve under that subpath.
    base: process.env.VITE_BASE_PATH || '/',
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      // Emits version.json so a stale cached bundle can detect a newer
      // deploy on boot and reload itself (see src/services/buildVersion.ts).
      {
        name: 'emit-version-json',
        apply: 'build',
        closeBundle(): void {
          const distDir = path.resolve(__dirname, 'dist');
          if (fs.existsSync(distDir)) {
            fs.writeFileSync(path.join(distDir, 'version.json'), JSON.stringify({ buildId: BUILD_ID }));
          }
        },
      },
      // GitHub Pages has no SPA rewrites: it serves 404.html for unknown
      // paths such as /METJAR/store/<slug>. Emitting the app shell as
      // 404.html lets direct loads, reloads, and shared storefront links
      // boot the SPA, which then resolves the slug from the pathname.
      // Asset URLs are base-prefixed, so they resolve from deep paths too.
      // Cloudflare Pages is the opposite: a top-level 404.html disables
      // its built-in SPA fallback, so root-base (Cloudflare) builds must
      // NOT emit one. Only subpath (GitHub Pages) builds do.
      {
        name: 'spa-fallback-404',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error || (process.env.VITE_BASE_PATH || '/') === '/') {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const indexHtml = path.join(distDir, 'index.html');
          if (fs.existsSync(indexHtml)) {
            fs.copyFileSync(indexHtml, path.join(distDir, '404.html'));
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
