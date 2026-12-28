import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { execSync } from 'child_process'
import { createHash } from 'crypto'
import { readFileSync } from 'fs'
import initSqlJs from 'sql.js'

// Fingerprint of the pack list: the app prompts only when a build adds/changes packs,
// not on every nightly reseed (which rewrites the file even when only a promo or typo changed)
const dbHash = await (async () => {
  const db = new (await initSqlJs()).Database(readFileSync('../optcg.db'))
  const [res] = db.exec('SELECT id, language FROM packs ORDER BY id, language')
  return createHash('md5').update(JSON.stringify(res?.values ?? [])).digest('hex')
})()

const gitCommit = (() => {
  try {
    return execSync('git rev-parse --short HEAD', { encoding: 'utf-8' }).trim()
  } catch {
    return 'unknown'
  }
})()

const gitCommitDate = (() => {
  try {
    return execSync('git log -1 --format=%cI', { encoding: 'utf-8' }).trim()
  } catch {
    return ''
  }
})()

export default defineConfig({
  define: {
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
    __GIT_COMMIT__: JSON.stringify(gitCommit),
    __GIT_COMMIT_DATE__: JSON.stringify(gitCommitDate),
    __DB_HASH__: JSON.stringify(dbHash),
  },
  plugins: [
    react(),
    tailwindcss(),
    {
      // .txt is outside workbox globPatterns, so this is always fetched fresh
      name: 'db-version',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'db-version.txt', source: dbHash })
      },
    },
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.ico', 'favicon-16x16.png', 'favicon-32x32.png', 'apple-touch-icon.png', 'android-chrome-192x192.png', 'android-chrome-512x512.png', 'icons.svg', 'prices.json'],
      manifest: {
        name: 'OPTCG Lib',
        short_name: 'OPTCG Lib',
        description: 'offline first one piece card game library',
        id: '/',
        display: 'standalone',
        scope: '/',
        start_url: '/',
        icons: [
          { src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        screenshots: [
          { src: '/og-image.png', sizes: '1200x630', type: 'image/png', form_factor: 'wide', label: 'OPTCG Lib card browser' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,wasm,bin,woff2}'],
        clientsClaim: true, // or images saved on the first visit bypass the service worker and aren't kept
        maximumFileSizeToCacheInBytes: 32 * 1024 * 1024, // 32MB headroom for the wasm/DB
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/serveproxy\.com\/.*/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'card-images',
              cacheableResponse: {
                statuses: [0, 200],
              },
              expiration: {
                maxEntries: 10000, // above the number of card images (5,670 in Dec 2026), or saving all sets evicts the first ones
                maxAgeSeconds: 180 * 24 * 60 * 60, // 180 days (~6 months)
              },
            },
          },
        ],
      },
    }),
  ],
  optimizeDeps: {
    include: ['sql.js'],
  },
})
