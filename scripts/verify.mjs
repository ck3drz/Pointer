import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rawArgs = process.argv.slice(2);

function fail(message) {
  console.error(`\nОшибка: ${message}`);
  process.exit(1);
}

if (rawArgs.includes('--help') || rawArgs.includes('-h')) {
  console.log(`Проверяет поинтер локально: unit-тесты, типы, production-сборку и CSP/PWA.

Использование:
  pnpm verify            # unit-тесты, типы, сборка, check:hosting
  pnpm verify:full       # то же + браузерные тесты Playwright
  node scripts/verify.mjs [--e2e]

Флаги:
  --e2e    также запустить Playwright (перед первым запуском: pnpm exec playwright install chromium)
  --help   показать эту справку

Скрипт запускает локальные бинарники из node_modules напрямую, поэтому работает и без pnpm в PATH.`);
  process.exit(0);
}

for (const arg of rawArgs) {
  if (arg !== '--e2e') fail(`неизвестный флаг «${arg}». Запустите с --help, чтобы увидеть доступные флаги.`);
}
const withE2e = rawArgs.includes('--e2e');

const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));

function compareVersions(actual, required) {
  const current = actual.split('.').map((part) => Number.parseInt(part, 10));
  for (let index = 0; index < 3; index++) {
    const diff = (current[index] ?? 0) - required[index];
    if (diff !== 0) return diff;
  }
  return 0;
}

const engine = String(pkg.engines?.node ?? '>=22.12.0').trim();
const engineMatch = /^>=\s*(\d+)\.(\d+)\.(\d+)$/.exec(engine);
if (engineMatch && compareVersions(process.versions.node, engineMatch.slice(1, 4).map(Number)) < 0) {
  fail(`нужен Node.js ${engine}, запущен ${process.version}. Обновите Node.js.`);
}

const bins = {
  vitest: resolve(root, 'node_modules/vitest/vitest.mjs'),
  tsc: resolve(root, 'node_modules/typescript/bin/tsc'),
  vite: resolve(root, 'node_modules/vite/bin/vite.js'),
  playwright: resolve(root, 'node_modules/@playwright/test/cli.js'),
};

const requiredBins = [bins.vitest, bins.tsc, bins.vite];
if (withE2e) requiredBins.push(bins.playwright);

const missing = requiredBins.filter((file) => !existsSync(file));
if (missing.length > 0) {
  fail('зависимости не установлены. Выполните pnpm install и повторите проверку.');
}

const steps = [
  { title: 'Unit-тесты (Vitest)', file: bins.vitest, args: ['run'] },
  { title: 'Проверка типов (tsc)', file: bins.tsc, args: ['--noEmit'] },
  { title: 'Production-сборка (Vite)', file: bins.vite, args: ['build'] },
  { title: 'Проверка gzip-бюджета и PWA precache', file: resolve(root, 'scripts/check-bundle.mjs'), args: [] },
  { title: 'Проверка PWA и CSP хостинга', file: resolve(root, 'scripts/check-hosting.mjs'), args: [] },
];

if (withE2e) {
  steps.push({
    title: 'Браузерные тесты (Playwright)',
    hint: 'Если Chromium ещё не установлен: pnpm exec playwright install chromium',
    file: bins.playwright,
    args: ['test'],
  });
}

const started = Date.now();

for (const step of steps) {
  console.log(`\n==> ${step.title}`);
  if (step.hint) console.log(`    ${step.hint}`);

  const result = spawnSync(process.execPath, [step.file, ...step.args], {
    cwd: root,
    env: process.env,
    stdio: 'inherit',
  });

  if (result.error) {
    fail(`не удалось запустить шаг «${step.title}»: ${result.error.message}`);
  }
  if (result.status !== 0) {
    const details = result.status === null ? `сигнал ${result.signal}` : `код ${result.status}`;
    fail(`шаг «${step.title}» завершился с ошибкой (${details}).`);
  }
}

const seconds = ((Date.now() - started) / 1000).toFixed(1);
console.log(`\nВсе проверки пройдены за ${seconds} с.`);
