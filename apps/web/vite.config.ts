import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const DEMO = process.env.VITE_DEMO === '1';

export default defineConfig({
  base: DEMO ? './' : '/',
  build: DEMO ? { outDir: 'dist-demo', target: 'es2022' } : { target: 'es2022' },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // Nella demo i service worker non sono consentiti: il plugin resta ma non genera nulla.
      disable: DEMO,
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Cargonova · Ufficio Spedizioni Digitale',
        short_name: 'Cargonova',
        description: 'Pratiche di spedizione dal preventivo alla chiusura contabile, con LLM.',
        lang: 'it',
        start_url: '/',
        display: 'standalone',
        background_color: '#F3F7FB',
        theme_color: '#0B2545',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Nuova richiesta', url: '/nuova', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
          { name: 'Inbox', url: '/inbox', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            // Lettura offline: l'ultima versione di dashboard, pratiche e impostazioni resta consultabile.
            urlPattern: ({ url, request }) => url.pathname.startsWith('/api/') && request.method === 'GET' && !url.pathname.includes('/file') && !url.pathname.startsWith('/api/auth') && !url.pathname.startsWith('/api/utenti') && !url.pathname.startsWith('/api/notifiche') && !url.pathname.startsWith('/api/public'),
            handler: 'NetworkFirst',
            options: { cacheName: 'api', networkTimeoutSeconds: 4, expiration: { maxEntries: 200, maxAgeSeconds: 7 * 86400 } },
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com',
            handler: 'CacheFirst',
            options: { cacheName: 'fonts', expiration: { maxEntries: 30, maxAgeSeconds: 365 * 86400 } },
          },
        ],
      },
    }),
  ],
  server: { port: 5173, proxy: { '/api': 'http://127.0.0.1:8787' } },
  preview: { port: 4173, proxy: { '/api': 'http://127.0.0.1:8787' } },
});
