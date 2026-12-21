import { defineConfig } from 'vitest/config';
import { loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

// GitHub Pages не отдаёт HTTP-заголовки, поэтому для статики политика
// дублируется meta-тегом. Отличия от public/_headers:
// - frame-ancestors в meta игнорируется (заголовок остаётся для Netlify/Vercel);
// - upgrade-insecure-requests сломал бы локальную раздачу dist по http.
const BUILD_CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "style-src-elem 'self'",
  "style-src-attr 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "connect-src 'self' https: http://localhost:* http://127.0.0.1:* https://*.supabase.co",
  "form-action 'self'",
].join('; ');

const CSP_MARKER = 'http-equiv="Content-Security-Policy"';

// Соцсети читают og:image только по абсолютному адресу, а сборка живёт по
// относительному base. Адрес берём из VITE_SITE_URL, иначе считаем, что это
// GitHub Pages — там проект хостится по умолчанию.
const DEFAULT_SITE_URL = 'https://ck3drz.github.io/Pointer/';

function resolveSiteUrl(value?: string): string {
  const raw = (value ?? '').trim() || DEFAULT_SITE_URL;
  return raw.endsWith('/') ? raw : `${raw}/`;
}

function siteUrlPlugin(siteUrl: string): Plugin {
  return {
    name: 'pointer-site-url',
    transformIndexHtml(html) {
      return html.replaceAll('__SITE_URL__', siteUrl);
    },
  };
}

// Тег добавляется только в production-сборку: в dev Vite вставляет инлайновый
// preamble для Fast Refresh, и script-src 'self' заблокировал бы его.
function cspMetaPlugin(): Plugin {
  return {
    name: 'pointer-csp-meta',
    apply: 'build',
    transformIndexHtml(html) {
      if (html.includes(CSP_MARKER)) return html;
      const tag = `    <meta ${CSP_MARKER} content="${BUILD_CSP}" />`;
      // Вставляем сразу после charset: политика должна оказаться раньше, чем
      // Vite добавит ссылки на скрипты и стили, иначе теги их не покрывают.
      const anchor = '<meta charset="UTF-8" />';
      if (html.includes(anchor)) return html.replace(anchor, `${anchor}\n${tag}`);
      return html.replace(/<head[^>]*>\n?/, (head) => `${head}${tag}`);
    },
  };
}

export default defineConfig(({ mode }) => {
  const siteUrl = resolveSiteUrl(loadEnv(mode, '.', 'VITE_').VITE_SITE_URL);

  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      siteUrlPlugin(siteUrl),
      cspMetaPlugin(),
      VitePWA({
        // Регистрация только вручную: инлайновый скрипт запрещён CSP.
        injectRegister: null,
        registerType: 'prompt',
        devOptions: { enabled: false },
        includeAssets: ['apple-touch-icon-180x180.png'],
        manifest: {
          id: './',
          name: 'поинтер — трекер курсов',
          short_name: 'поинтер',
          description:
            'Личный трекер курсов: план, уроки, прогресс и заметки по формату Course Blueprint.',
          lang: 'ru',
          start_url: './',
          scope: './',
          display: 'standalone',
          background_color: '#fafaf8',
          theme_color: '#2a4d8f',
          icons: [
            { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
            { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
            { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
            {
              src: 'maskable-icon-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,ico,woff2}'],
          navigateFallback: 'index.html',
          cleanupOutdatedCaches: true,
        },
      }),
    ],
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts'],
    },
    build: {
      rollupOptions: {
        output: {
          // Основной чанк переваливал за 500 КБ: выносим React и Markdown
          // в отдельные файлы, они меняются реже кода приложения.
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('/react') || id.includes('/scheduler')) return 'react';
            if (
              id.includes('/marked') ||
              id.includes('/dompurify') ||
              id.includes('/katex')
            ) {
              return 'markdown';
            }
            return undefined;
          },
        },
      },
    },
  };
});
