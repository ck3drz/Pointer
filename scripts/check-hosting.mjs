import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Директивы, которые не работают в meta или сломали бы локальную раздачу dist.
const META_OMITTED = new Set(['frame-ancestors', 'upgrade-insecure-requests']);

function read(relativePath) {
  return readFileSync(resolve(root, relativePath), 'utf8');
}

function fail(message) {
  console.error(`[hosting] ${message}`);
  process.exit(1);
}

function parseCsp(value) {
  const directives = new Map();
  for (const part of value.split(';')) {
    const directive = part.trim();
    if (!directive) continue;
    const space = directive.indexOf(' ');
    const name = space === -1 ? directive : directive.slice(0, space);
    const source = space === -1 ? '' : directive.slice(space + 1).trim();
    directives.set(name.toLowerCase(), source);
  }
  return directives;
}

const headersFile = read('public/_headers');
const cspLine = headersFile
  .split(/\r?\n/)
  .find((line) => line.trim().startsWith('Content-Security-Policy:'));

if (!cspLine) fail('В public/_headers нет Content-Security-Policy.');

const csp = cspLine.slice(cspLine.indexOf(':') + 1).trim();

function assertConnectSources(value, where) {
  const sources = (parseCsp(value).get('connect-src') ?? '').split(/\s+/).filter(Boolean);
  if (!sources.includes('https:')) {
    fail(
      `${where}: connect-src должен разрешать https: — иначе запросы к OpenAI-совместимым ` +
        'провайдерам со своим ключом заблокируются.',
    );
  }
  for (const local of ['http://localhost:*', 'http://127.0.0.1:*']) {
    if (!sources.includes(local)) {
      fail(
        `${where}: connect-src должен разрешать ${local} — иначе локальный сервер моделей ` +
          '(Ollama, LM Studio) не заработает.',
      );
    }
  }
  if (!sources.includes('https://*.supabase.co')) {
    fail(`${where}: connect-src должен разрешать https://*.supabase.co — вход и синхронизация сломаются.`);
  }
}

assertConnectSources(csp, 'public/_headers');

const vercel = JSON.parse(read('vercel.json'));
const globalRule = vercel.headers?.find((rule) => rule.source === '/(.*)');
const vercelCsp = globalRule?.headers?.find(
  (header) => header.key === 'Content-Security-Policy',
)?.value;

if (!vercelCsp) fail('В vercel.json нет Content-Security-Policy для /(.*).');
if (vercelCsp !== csp) fail('CSP в public/_headers и vercel.json расходится.');
if (!/connect-src[^;]*https:\/\/\*\.supabase\.co/.test(csp)) {
  fail('CSP не разрешает connect-src https://*.supabase.co — вход и синхронизация сломаются.');
}
if (parseCsp(csp).get('worker-src') !== "'self'") {
  fail("CSP должен содержать worker-src 'self' — иначе service worker не зарегистрируется.");
}
if (parseCsp(csp).get('manifest-src') !== "'self'") {
  fail("CSP должен содержать manifest-src 'self' — иначе браузер не загрузит манифест.");
}

if (!/^\/sw\.js\s*\n\s+Cache-Control:\s*no-cache/m.test(headersFile)) {
  fail('В public/_headers нет no-cache для /sw.js: обновления service worker залипнут.');
}
if (!/^\/manifest\.webmanifest\s*\n\s+Cache-Control:\s*no-cache/m.test(headersFile)) {
  fail('В public/_headers нет no-cache для /manifest.webmanifest.');
}

function parseHeaderBlocks(source) {
  const blocks = [];
  let current = null;
  for (const line of source.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      current = { path: line.trim(), headers: new Map() };
      blocks.push(current);
      continue;
    }
    const colon = line.indexOf(':');
    if (current && colon !== -1) {
      current.headers.set(line.slice(0, colon).trim(), line.slice(colon + 1).trim());
    }
  }
  return blocks;
}

const REQUIRED_SECURITY_HEADERS = [
  ['Strict-Transport-Security', /max-age=\d{7,}/],
  ['X-Frame-Options', /^(DENY|SAMEORIGIN)$/i],
  ['X-Content-Type-Options', /^nosniff$/i],
  ['Referrer-Policy', /strict-origin-when-cross-origin/i],
  ['Permissions-Policy', /camera=\(\)/],
  ['Cross-Origin-Opener-Policy', /same-origin/i],
  ['Cross-Origin-Resource-Policy', /same-origin/i],
];

const headersBlocks = parseHeaderBlocks(headersFile);
const headersGlobal = headersBlocks.find((block) => block.path === '/*');
if (!headersGlobal) fail('В public/_headers нет глобального блока /*.');
const vercelHeadersMap = new Map(
  (globalRule?.headers ?? []).map((header) => [header.key.toLowerCase(), String(header.value)]),
);
for (const [name, pattern] of REQUIRED_SECURITY_HEADERS) {
  const headerValue = headersGlobal.headers.get(name);
  if (!headerValue || !pattern.test(headerValue)) {
    fail(`В public/_headers нет корректного заголовка ${name}.`);
  }
  const vercelValue = vercelHeadersMap.get(name.toLowerCase());
  if (!vercelValue || !pattern.test(vercelValue)) {
    fail(`В vercel.json нет корректного заголовка ${name}.`);
  }
}

const headersAssets = headersBlocks.find((block) => block.path === '/assets/*');
if (headersAssets?.headers.get('Cache-Control') !== 'public, max-age=31536000, immutable') {
  fail('В public/_headers нет годового immutable-кэша для /assets/*.');
}
const headersRoot = headersBlocks.find((block) => block.path === '/');
if (headersRoot?.headers.get('Cache-Control') !== 'no-cache') {
  fail('В public/_headers нет no-cache для корня /.');
}
const vercelRoot = vercel.headers?.find((rule) => rule.source === '/');
const vercelRootCache = vercelRoot?.headers?.find((header) => header.key === 'Cache-Control')?.value;
if (vercelRootCache !== 'no-cache') fail('В vercel.json нет no-cache для корня /.');

const swRule = vercel.headers?.find((rule) => rule.source === '/sw.js');
const swCache = swRule?.headers?.find((header) => header.key === 'Cache-Control')?.value;
if (swCache !== 'no-cache') fail('В vercel.json нет no-cache для /sw.js.');

const manifestRule = vercel.headers?.find((rule) => rule.source === '/manifest.webmanifest');
const manifestHeaders = new Map(
  (manifestRule?.headers ?? []).map((header) => [header.key, header.value]),
);
if (manifestHeaders.get('Cache-Control') !== 'no-cache') {
  fail('В vercel.json нет no-cache для /manifest.webmanifest.');
}
if (manifestHeaders.get('Content-Type') !== 'application/manifest+json') {
  fail('В vercel.json неверный Content-Type для /manifest.webmanifest.');
}

const sourceHtml = read('index.html');
if (sourceHtml.includes('Content-Security-Policy')) {
  fail(
    'В index.html не должно быть meta CSP: в dev-режиме Vite вставляет инлайновый ' +
      'preamble для Fast Refresh, и script-src его заблокирует. Политику добавляет ' +
      'плагин cspMetaPlugin в production-сборку.',
  );
}
if (!/<meta[^>]+name="referrer"[^>]+content="strict-origin-when-cross-origin"/i.test(sourceHtml)) {
  fail(
    'В index.html нет meta referrer со strict-origin-when-cross-origin: на GitHub Pages ' +
      'заголовок Referrer-Policy не отдаётся, и внешние ссылки получат лишний referrer.',
  );
}

const distIndex = resolve(root, 'dist/index.html');
if (!existsSync(distIndex)) {
  console.log('[hosting] CSP в заголовках согласован; dist не собран, meta CSP не проверен.');
  process.exit(0);
}

const builtHtml = readFileSync(distIndex, 'utf8');
if (!/<meta[^>]+name="referrer"[^>]+content="strict-origin-when-cross-origin"/i.test(builtHtml)) {
  fail('В dist/index.html потерян meta referrer — на GitHub Pages останется небезопасная политика.');
}
const metaMatch = builtHtml.match(
  /<meta[^>]+http-equiv="Content-Security-Policy"[^>]+content="([^"]+)"/,
);

if (!metaMatch) {
  fail('В dist/index.html нет meta Content-Security-Policy — на GitHub Pages CSP не применится.');
}

const metaCsp = metaMatch[1];
const metaDirectives = parseCsp(metaCsp);

const metaIndex = builtHtml.indexOf(metaMatch[0]);
const firstScript = builtHtml.indexOf('<script');
if (firstScript !== -1 && firstScript < metaIndex) {
  fail(
    'В dist/index.html meta CSP стоит после <script>: браузер не применит политику к ' +
      'уже запрошенным ресурсам. Тег должен идти сразу после <meta charset>.',
  );
}

assertConnectSources(metaCsp, 'dist/index.html meta CSP');

for (const omitted of META_OMITTED) {
  if (metaDirectives.has(omitted)) {
    fail(`meta CSP не должен содержать ${omitted}: директива в meta не работает или мешает локальной раздаче.`);
  }
}

const headerDirectives = parseCsp(csp);
for (const [name, source] of headerDirectives) {
  if (META_OMITTED.has(name)) continue;
  const metaSource = metaDirectives.get(name);
  if (metaSource === undefined) {
    fail(`В meta CSP нет директивы ${name}, хотя она есть в заголовках.`);
  }
  if (metaSource !== source) {
    fail(`Директива ${name} расходится: заголовки «${source}», meta «${metaSource}».`);
  }
}

for (const name of metaDirectives.keys()) {
  if (!headerDirectives.has(name)) {
    fail(`В meta CSP есть директива ${name}, которой нет в заголовках.`);
  }
}

const swPath = resolve(root, 'dist/sw.js');
const manifestPath = resolve(root, 'dist/manifest.webmanifest');
if (!existsSync(swPath)) {
  fail('В dist нет sw.js — service worker не собрался. Проверьте настройку vite-plugin-pwa.');
}
if (!existsSync(manifestPath)) {
  fail('В dist нет manifest.webmanifest — PWA-манифест не собрался.');
}
if (!/rel="manifest"/.test(builtHtml)) {
  fail('В dist/index.html нет ссылки на манифест — установка приложения не предложится.');
}

let manifest;
try {
  manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
} catch {
  fail('dist/manifest.webmanifest не разбирается как JSON.');
}

for (const field of ['start_url', 'scope']) {
  if (typeof manifest[field] !== 'string' || !manifest[field].startsWith('.')) {
    fail(`В манифесте ${field} должен быть относительным (./): при base "./" иначе ломается GitHub Pages.`);
  }
}
if (manifest.display !== 'standalone') {
  fail("В манифесте display должен быть 'standalone'.");
}

function pngSize(file) {
  const buffer = readFileSync(file);
  if (buffer.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

const icons = Array.isArray(manifest.icons) ? manifest.icons : [];
if (!icons.length) fail('В манифесте нет иконок.');
for (const icon of icons) {
  if (typeof icon.src !== 'string' || typeof icon.sizes !== 'string') {
    fail('В манифесте у иконки нет src или sizes.');
  }
  const iconPath = resolve(root, 'dist', icon.src);
  if (!existsSync(iconPath)) {
    fail(`Иконка ${icon.src} из манифеста не попала в dist.`);
  }
  const size = pngSize(iconPath);
  const [width, height] = icon.sizes.split('x').map(Number);
  if (!size || size.width !== width || size.height !== height) {
    fail(`Размер ${icon.src} не совпадает с заявленным ${icon.sizes}.`);
  }
}

const hasIcon = (size) => icons.some((icon) => icon.sizes === size);
if (!hasIcon('192x192') || !hasIcon('512x512')) {
  fail('В манифесте нужны иконки 192x192 и 512x512.');
}
if (!icons.some((icon) => icon.sizes === '512x512' && String(icon.purpose).includes('maskable'))) {
  fail('В манифесте нет maskable-иконки 512x512.');
}

const ogImage = builtHtml.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/);
if (!ogImage) {
  fail('В dist/index.html нет og:image — ссылки в соцсетях останутся без картинки.');
}
const ogUrl = ogImage[1];
if (ogUrl.includes('__SITE_URL__')) {
  fail('В dist/index.html остался плейсхолдер __SITE_URL__ — не сработал siteUrlPlugin.');
}
if (!/^https?:\/\//.test(ogUrl)) {
  fail('og:image должен быть абсолютным адресом: относительные пути соцсети не разрешают.');
}
const ogFile = resolve(root, 'dist', ogUrl.slice(ogUrl.lastIndexOf('/') + 1));
if (!existsSync(ogFile)) fail(`og:image указывает на ${ogUrl}, но этого файла нет в dist.`);
const ogSize = pngSize(ogFile);
if (!ogSize || ogSize.width !== 1200 || ogSize.height !== 630) {
  fail('og-image.png должен быть 1200x630 — иначе соцсети обрежут карточку.');
}

console.log('[hosting] CSP согласован, service worker, манифест и карточка для соцсетей на месте.');
