import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Short content hashes of public/media video/audio, keyed by "media/<scene>/<file>". */
function mediaVersions(): Record<string, string> {
  const out: Record<string, string> = {};
  const root = 'public/media';
  if (!existsSync(root)) return out;
  for (const scene of readdirSync(root)) {
    const dir = join(root, scene);
    for (const f of readdirSync(dir)) {
      if (!/\.(mp4|webm|m4a)$/.test(f)) continue;
      const hash = createHash('sha1')
        .update(readFileSync(join(dir, f)))
        .digest('hex');
      out[`media/${scene}/${f}`] = hash.slice(0, 10);
    }
  }
  return out;
}

// GitHub Pages serves the site from /<repo>/; CI sets BASE_PATH. Locally it is '/'.
const base = process.env.BASE_PATH ?? '/';

export default defineConfig({
  base,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __MEDIA_VERSIONS__: JSON.stringify(mediaVersions()),
  },
  build: {
    target: 'es2022',
    cssMinify: true,
    assetsInlineLimit: 0,
    reportCompressedSize: true,
  },
  server: { host: false },
  preview: { port: 4173, strictPort: true },
  plugins: [
    VitePWA({
      // Updates wait until the page is hidden (see main.ts), never reloading under the viewer.
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/*.png', 'icons/*.svg', 'media/*/poster.webp'],
      manifest: {
        id: base,
        name: 'Hearth',
        short_name: 'Hearth',
        description:
          'A calm living wallpaper: filmed places with their real sound, and a quiet clock.',
        lang: 'en',
        start_url: base,
        scope: base,
        display: 'fullscreen',
        display_override: ['fullscreen', 'standalone'],
        orientation: 'any',
        background_color: '#0d0a08',
        theme_color: '#0d0a08',
        categories: ['lifestyle', 'utilities'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: 'icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectManifest: {
        // App shell + posters up front; video/audio are cached by src/sw.ts on first play.
        globPatterns: ['**/*.{js,css,html,woff2,svg,png,webp,webmanifest}'],
      },
    }),
  ],
});
