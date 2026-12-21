import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TARGET_KB = 150;
const LIMIT_KB = 165;

function fail(message) {
  console.error(`[bundle] ${message}`);
  process.exit(1);
}

const indexPath = resolve(root, 'dist/index.html');
if (!existsSync(indexPath)) fail('Нет dist/index.html. Сначала выполните production-сборку.');

const html = readFileSync(indexPath, 'utf8');
const assetRefs = [...html.matchAll(/(?:src|href)="\.\/(assets\/[^"]+\.js)"/g)].map((match) => match[1]);
const initialJs = [...new Set(assetRefs)];

if (initialJs.length === 0) fail('В dist/index.html не найдены стартовые JS-чанки.');

let totalGzip = 0;
const rows = [];
for (const relative of initialJs) {
  const file = resolve(root, 'dist', relative);
  if (!existsSync(file)) fail(`Стартовый чанк ${relative} не найден в dist.`);
  const gzipBytes = gzipSync(readFileSync(file), { level: 9 }).length;
  totalGzip += gzipBytes;
  rows.push({ relative, gzipBytes });
}

const totalKb = totalGzip / 1024;
for (const row of rows.sort((a, b) => b.gzipBytes - a.gzipBytes)) {
  console.log(`[bundle] ${(row.gzipBytes / 1024).toFixed(2)} kB gzip — ${row.relative}`);
}
console.log(`[bundle] стартовый JS: ${totalKb.toFixed(2)} kB gzip`);

for (const row of rows) {
  if (row.relative.includes('markdown-')) {
    fail('Markdown/KaTeX попал в стартовые чанки: экран должен подгружать его лениво.');
  }
}

if (totalKb > LIMIT_KB) {
  fail(
    `Стартовый JS ${totalKb.toFixed(2)} kB gzip превышает потолок ${LIMIT_KB} kB. ` +
      'Вынесите тяжёлые экраны и библиотеки в динамические import().',
  );
}
if (totalKb > TARGET_KB) {
  console.warn(
    `[bundle] Внимание: ${totalKb.toFixed(2)} kB gzip выше целевого ориентира ${TARGET_KB} kB, но ниже потолка ${LIMIT_KB} kB.`,
  );
}

const swPath = resolve(root, 'dist/sw.js');
if (!existsSync(swPath)) fail('Нет dist/sw.js: PWA precache не собран.');
const sw = readFileSync(swPath, 'utf8');
if (!sw.includes('markdown-')) {
  fail('В precache service worker нет Markdown/KaTeX чанка — офлайн-урок останется без формул.');
}
const assetsDir = resolve(root, 'dist/assets');
const lessonChunks = readdirSync(assetsDir).filter(
  (name) => /^(LessonView|CourseView|AddCourseView)-.*\.js$/.test(name),
);
if (lessonChunks.length === 0) fail('В dist/assets нет отдельных чанков экранов урока/курса.');
for (const chunk of lessonChunks) {
  if (!sw.includes(chunk)) {
    fail(`Прекеш service worker не содержит ${chunk}: офлайн-сценарий потеряет экран.`);
  }
}

const largest = rows[0];
console.log(
  `[bundle] OK: стартовый JS ${totalKb.toFixed(2)} kB gzip (ориентир ${TARGET_KB}, потолок ${LIMIT_KB}); ` +
    `самый крупный стартовый чанк — ${largest.relative}.`,
);
