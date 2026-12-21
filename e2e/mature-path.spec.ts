// @ts-expect-error браузерный tsconfig не подключает типы Node, но e2e исполняется в Node
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { demoBlueprint } from '../src/data/demo';
import { createCourse, emptyProgress, STORAGE_KEY } from '../src/lib/store';

test('чистый запуск: импорт → «Курс готов» → план → первый урок → следующий', async ({ page }) => {
  await page.goto('/#/');
  await expect(page.getByRole('heading', { name: 'Как начнём?' })).toBeVisible();
  await page.getByRole('button', { name: /Импортировать готовый курс/ }).click();
  await expect(page).toHaveURL(/#\/import/);
  await page.getByRole('textbox', { name: 'JSON курса' }).fill(JSON.stringify(demoBlueprint));
  await page.getByRole('button', { name: 'Импортировать курс' }).click();

  await expect(page).toHaveURL(/#\/course\/.+\/ready/);
  await expect(page.getByRole('heading', { name: 'Курс готов' })).toBeVisible();
  await page.locator('label', { hasText: '30 мин' }).click();
  await expect(page.getByRole('radio', { name: '30 мин' })).toBeChecked();
  await page.getByRole('button', { name: 'Открыть первый урок', exact: true }).click();

  await expect(page).toHaveURL(/#\/course\/[^/]+\/lesson\/0\/0$/);
  await expect(page.getByRole('heading', { name: 'Как работает Python' })).toBeVisible();
  const courseId = new URL(page.url()).hash.match(/^#\/course\/([^/]+)\//)?.[1];
  expect(courseId).toBeTruthy();
  const planned = await page.evaluate((key) => {
    const state = JSON.parse(localStorage.getItem(key) ?? 'null') as {
      schedule?: Record<string, string>;
      progress?: Record<string, { term?: { start: string; deadline: string } }>;
    };
    return { state };
  }, STORAGE_KEY);
  expect(Object.keys(planned.state.schedule ?? {}).length).toBeGreaterThan(0);
  expect(planned.state.progress?.[courseId!]?.term).toBeTruthy();

  await page.getByRole('button', { name: /Готово, дальше/ }).click();
  await expect(page.getByRole('heading', { name: 'Переменные и типы данных' })).toBeVisible();
  const done = await page.evaluate(
    ({ key, id }) => {
      const state = JSON.parse(localStorage.getItem(key) ?? 'null') as {
        progress?: Record<string, { done?: Record<string, boolean> }>;
      };
      return state.progress?.[id]?.done?.['0.0'] === true;
    },
    { key: STORAGE_KEY, id: courseId! },
  );
  expect(done).toBe(true);
});

test('гостевой backup v2: скачивание, очистка, preview и восстановление', async ({ page }) => {
  await page.goto('/#/import');
  await page.getByRole('button', { name: 'Подставить демо' }).click();
  await page.getByRole('button', { name: 'Импортировать курс' }).click();
  await page.getByRole('button', { name: 'Посмотреть курс' }).click();

  await page.goto('/#/settings?section=backup');
  await expect(page.getByRole('heading', { name: 'Резервные копии и экспорт' })).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Скачать резервную копию' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^pointer-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const backupPath = await download.path();
  expect(backupPath).toBeTruthy();
  const backupText = readFileSync(backupPath!, 'utf8');
  const backupJson = JSON.parse(backupText) as { schema: string; version: number; courses: unknown[] };
  expect(backupJson.schema).toBe('pointer-backup/v2');
  expect(backupJson.version).toBe(2);
  expect(backupJson.courses).toHaveLength(1);
  expect(backupText).not.toContain('apiKey');

  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: 'Очистить библиотеку' }).click();
  await expect(page.getByText(/В библиотеке сейчас 0 курсов/)).toBeVisible();

  await page.getByLabel('JSON резервной копии').fill(backupText);
  await page.getByRole('button', { name: 'Проверить копию' }).click();
  await expect(page.getByText(/Копия проверена/)).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Резервные копии' }).getByText('Курсы', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Добавить из копии' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Копия добавлена' })).toBeVisible();

  await page.goto('/#/');
  await expect(page.getByRole('heading', { name: 'Мои курсы' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Python за 4 недели' })).toBeVisible();
});

test('битая резервная копия показывает ошибки с путями и не меняет библиотеку', async ({ page }) => {
  await page.goto('/#/settings?section=backup');
  await page.getByLabel('JSON резервной копии').fill(
    JSON.stringify({
      schema: 'pointer-backup/v2',
      version: 2,
      courses: [{ id: 'c1', title: '', modules: [] }],
      progress: {},
      schedule: {},
    }),
  );
  await page.getByRole('button', { name: 'Проверить копию' }).click();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Копию нельзя применить');
  await expect(alert.locator('code', { hasText: 'courses[0].title' })).toBeVisible();
  await expect(alert.locator('code', { hasText: 'courses[0].modules' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Добавить из копии' })).toHaveCount(0);
});

test('расписание: перенос урока с клавиатуры, отмена и перенос очереди на неделю', async ({ page }) => {
  const course = createCourse(demoBlueprint, 'import');
  await page.addInitScript(
    ({ storageKey, state }) => {
      localStorage.setItem(storageKey, JSON.stringify(state));
    },
    {
      storageKey: STORAGE_KEY,
      state: {
        courses: [course],
        progress: { [course.id]: emptyProgress() },
        schedule: {},
      },
    },
  );
  await page.setViewportSize({ width: 375, height: 844 });
  await page.goto(`/#/course/${course.id}`);
  await page.goto('/#/schedule');
  await expect(page.getByRole('heading', { name: 'Расписание' })).toBeVisible();
  await expect(page.getByText('Сегодня, завтра и позже')).toBeVisible();

  await page.setViewportSize({ width: 1180, height: 900 });
  const moveButton = page.getByRole('button', { name: /^Перенести урок/ }).first();
  await moveButton.focus();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('menu', { name: /Перенести урок/ });
  await expect(menu).toBeVisible();
  await menu.getByRole('menuitem', { name: /Завтра/ }).click();
  const tomorrowIso = await page.evaluate(() => {
    const date = new Date();
    date.setDate(date.getDate() + 1);
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  });
  await expect
    .poll(async () =>
      page.evaluate((key) => {
        const state = JSON.parse(localStorage.getItem(key) ?? 'null') as { schedule?: Record<string, string> };
        return Object.values(state.schedule ?? {});
      }, STORAGE_KEY),
    )
    .toContain(tomorrowIso);

  await page.getByRole('button', { name: 'Перенести очередь на неделю' }).click();
  await expect(page.getByRole('button', { name: 'Отменить перенос' })).toBeVisible();
  await expect
    .poll(async () =>
      page.evaluate(
        ({ key, tomorrow }) => {
          const state = JSON.parse(localStorage.getItem(key) ?? 'null') as { schedule?: Record<string, string> };
          return Object.values(state.schedule ?? {}).some((iso) => iso > tomorrow);
        },
        { key: STORAGE_KEY, tomorrow: tomorrowIso },
      ),
    )
    .toBe(true);
  await page.getByRole('button', { name: 'Отменить перенос' }).click();
  await expect(page.getByRole('button', { name: 'Отменить перенос' })).toHaveCount(0);
});

test('настройки доступны гостю и сохраняют обратную совместимость #/account', async ({ page }) => {
  await page.goto('/#/settings');
  await expect(page.getByRole('heading', { name: 'Настройки' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Аккаунт и синхронизация' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'AI-провайдеры' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Резервные копии' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Приложение и офлайн' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Безопасность' })).toBeVisible();

  await page.getByRole('link', { name: 'Безопасность' }).click();
  await expect(page.getByRole('heading', { name: 'Безопасность', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Приложение и офлайн' }).click();
  await expect(page.getByRole('heading', { name: 'Офлайн-режим и PWA' })).toBeVisible();

  await page.goto('/#/account');
  await expect(page.getByRole('heading', { name: 'Аккаунт' })).toBeVisible();
});
