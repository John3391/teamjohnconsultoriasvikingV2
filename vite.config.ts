import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          name: 'Team John Consultorias',
          short_name: 'Team John',
          description:
            'Plataforma completa de consultoria de treino, periodização de força, gestão de alunos e acompanhamento.',
          theme_color: '#0a0505',
          background_color: '#080505',
          display: 'standalone',
          orientation: 'portrait-primary',
          scope: '/',
          start_url: '/',
          lang: 'pt-BR',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          screenshots: [
            {
              src: '/screenshot-mobile-1.png',
              sizes: '720x1280',
              type: 'image/png',
              form_factor: 'narrow',
              label: 'Planilha semanal de treinos, cargas em %1RM e registro de RPE',
            },
            {
              src: '/screenshot-mobile-2.png',
              sizes: '720x1280',
              type: 'image/png',
              form_factor: 'narrow',
              label: 'Chat direto com envio de vídeos de execução e feedback técnico',
            },
            {
              src: '/screenshot-desktop.png',
              sizes: '1280x720',
              type: 'image/png',
              form_factor: 'wide',
              label: 'Painel completo de periodização, evolução e gestão financeira',
            },
          ],
          shortcuts: [
            {
              name: 'Meus Treinos',
              short_name: 'Treinos',
              description: 'Abrir planilha semanal e registro de cargas',
              url: '/?view=per',
              icons: [
                {
                  src: '/pwa-192x192.png',
                  sizes: '192x192',
                  type: 'image/png',
                  purpose: 'any',
                },
              ],
            },
            {
              name: 'Chat com Treinador',
              short_name: 'Chat',
              description: 'Enviar vídeos de execução e mensagens',
              url: '/?view=chat',
              icons: [
                {
                  src: '/pwa-192x192.png',
                  sizes: '192x192',
                  type: 'image/png',
                  purpose: 'any',
                },
              ],
            },
            {
              name: 'Evolução & Recordes',
              short_name: 'Evolução',
              description: 'Acompanhar cargas, 1RM e gráficos de progresso',
              url: '/?view=evol',
              icons: [
                {
                  src: '/pwa-192x192.png',
                  sizes: '192x192',
                  type: 'image/png',
                  purpose: 'any',
                },
              ],
            },
            {
              name: 'Perfil & Metas',
              short_name: 'Perfil',
              description: 'Gerenciar metas, notificações e preferências',
              url: '/?view=perfil',
              icons: [
                {
                  src: '/pwa-192x192.png',
                  sizes: '192x192',
                  type: 'image/png',
                  purpose: 'any',
                },
              ],
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          // Precache critical app shell, stylesheets, core vendor chunks and fonts only;
          // icons are handled by includeAssets and heavy on-demand chunks are cached at runtime.
          globPatterns: [
            'index.html',
            'assets/index-*.{js,css}',
            'assets/vendor-react-*.js',
            'assets/vendor-firebase-*.js',
            'assets/vendor-ui-*.js',
            'assets/InicioView-*.js',
          ],
          globIgnores: [
            '**/vendor-charts-*.js',
            '**/vendor-export-*.js',
            '**/vendor-media-*.js',
            '**/vendor-heic-*.js',
          ],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [
            {
              urlPattern: ({ url }) =>
                url.origin === self.location.origin &&
                url.pathname.startsWith('/assets/') &&
                /\.(?:js|css)$/i.test(url.pathname),
              handler: 'CacheFirst',
              options: {
                cacheName: 'app-runtime-chunks-v1',
                expiration: {
                  maxEntries: 80,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: ({ url }) =>
                url.origin === self.location.origin && url.pathname.startsWith('/offline-cache/'),
              handler: 'CacheFirst',
              options: {
                cacheName: 'app-offline-workouts-v1',
                expiration: {
                  maxEntries: 40,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: ({ url }) =>
                url.origin === self.location.origin && url.pathname.startsWith('/api/chat/media/'),
              handler: 'CacheFirst',
              options: {
                cacheName: 'chat-media-cache-v1',
                expiration: {
                  maxEntries: 80,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: ({ url }) =>
                url.pathname.startsWith('/api/') && !url.pathname.startsWith('/api/chat/media/'),
              handler: 'NetworkOnly',
            },
            {
              urlPattern: ({ url, request }) =>
                url.origin === self.location.origin &&
                request.destination === 'image' &&
                /\.(?:png|jpg|jpeg|webp|svg|ico)$/i.test(url.pathname),
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'app-static-images-v1',
                expiration: {
                  maxEntries: 60,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'google-fonts-stylesheets',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-webfonts',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
    ],
    build: {
      cssCodeSplit: true,
      chunkSizeWarningLimit: 1400,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (
              id.includes('/node_modules/react/') ||
              id.includes('/node_modules/react-dom/') ||
              id.includes('/node_modules/scheduler/')
            ) {
              return 'vendor-react';
            }
            if (
              id.includes('/node_modules/firebase/') ||
              id.includes('/node_modules/@firebase/')
            ) {
              return 'vendor-firebase';
            }
            if (
              id.includes('/node_modules/lucide-react/') ||
              id.includes('/node_modules/motion/') ||
              id.includes('/node_modules/framer-motion/')
            ) {
              return 'vendor-ui';
            }
            if (
              id.includes('/node_modules/recharts/') ||
              id.includes('/node_modules/d3') ||
              id.includes('/node_modules/victory-vendor/')
            ) {
              return 'vendor-charts';
            }
            if (
              id.includes('/node_modules/jspdf/') ||
              id.includes('/node_modules/html2canvas/') ||
              id.includes('/node_modules/dompurify/') ||
              id.includes('/node_modules/canvg/') ||
              id.includes('/node_modules/fflate/') ||
              id.includes('/node_modules/rgbcolor/') ||
              id.includes('/node_modules/stackblur-canvas/') ||
              id.includes('/node_modules/svg-pathdata/')
            ) {
              return 'vendor-export';
            }
            if (id.includes('/node_modules/heic2any/')) {
              return 'vendor-heic';
            }
            if (id.includes('/node_modules/canvas-confetti/')) {
              return 'vendor-media';
            }
            return undefined;
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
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
