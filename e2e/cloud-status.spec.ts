import { expect, test } from '@playwright/test';
import { demoBlueprint } from '../src/data/demo';
import { createCourse, emptyProgress, STORAGE_KEY } from '../src/lib/store';

test('гостевой индикатор честно показывает локальное хранение и офлайн-режим', async ({
  page,
  context,
}) => {
  await page.goto('/#/');

  const cloud = page.getByRole('button', { name: /Статус синхронизации/ });
  await expect(cloud).toHaveAttribute('aria-expanded', 'false');
  await expect(cloud).toHaveAttribute('aria-label', /данные только на этом устройстве/);

  await cloud.click();
  const guestBox = await cloud.boundingBox();
  const panel = page.getByRole('dialog', { name: 'Статус синхронизации' });
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('Только на этом устройстве');
  await expect(panel).toContainText('Сейчас данные сохраняются только на этом устройстве');
  await expect(panel.getByRole('link', { name: 'Войти' })).toBeVisible();

  await page.getByRole('heading', { name: 'Как начнём?' }).click();
  await expect(panel).toHaveCount(0);

  await context.setOffline(true);
  await expect(cloud).toHaveAttribute('aria-label', /офлайн-режим/);
  await expect(cloud).toHaveAttribute('aria-label', /Изменения сохраняются локально/);
  const offlineBox = await cloud.boundingBox();
  // Ширина кнопки на desktop не меняется от смены состояния шапки.
  expect(offlineBox?.width).toBe(guestBox?.width);
  await cloud.click();
  await expect(panel).toContainText('Офлайн-режим');
  await expect(panel).toContainText('Сейчас нет подключения к сети');
  await expect(panel).toContainText('не потеряются');

  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(cloud).toBeFocused();

  await context.setOffline(false);
  await expect(cloud).toHaveAttribute('aria-label', /данные только на этом устройстве/);
});

test('меню «Добавить курс» открывает импорт, AI и демо с клавиатуры и на мобильном', async ({
  page,
}) => {
  await page.goto('/#/welcome');

  const add = page.getByRole('button', { name: 'Добавить курс' }).first();
  await expect(add).toHaveAttribute('aria-haspopup', 'menu');
  await add.focus();
  await page.keyboard.press('ArrowDown');

  const menu = page.getByRole('menu', { name: 'Добавить курс' });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem')).toHaveCount(3);
  const importItem = menu.getByRole('menuitem', { name: /Импортировать JSON/ });
  const aiItem = menu.getByRole('menuitem', { name: /Создать с помощью AI/ });
  const demoItem = menu.getByRole('menuitem', { name: /Открыть демо/ });
  await expect(importItem).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(aiItem).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(demoItem).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(add).toBeFocused();

  await add.click();
  await importItem.click();
  await expect(page).toHaveURL(/#\/import/);

  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/#/');
  await page.getByRole('button', { name: 'Добавить' }).click();
  const sheet = page.getByRole('dialog', { name: 'Добавить курс' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('link', { name: 'Импортировать JSON' })).toBeVisible();
  await expect(sheet.getByRole('link', { name: 'Создать с помощью AI' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Открыть демо' })).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);

  await page.getByRole('button', { name: 'Добавить' }).click();
  await sheet.getByRole('link', { name: 'Создать с помощью AI' }).click();
  await expect(page).toHaveURL(/#\/ai/);
});

test('вошедший пользователь видит синхронизацию, ошибку с повтором и офлайн с последним временем', async ({
  page,
  context,
}) => {
  const course = createCourse(demoBlueprint, 'import');
  const userId = '00000000-0000-4000-8000-000000000011';
  const now = new Date().toISOString();
  const session = {
    access_token: 'e2e-access-token',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: 4_102_444_800,
    refresh_token: 'e2e-refresh-token',
    user: {
      id: userId,
      aud: 'authenticated',
      role: 'authenticated',
      email: 'e2e@example.com',
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: {},
      created_at: now,
    },
  };
  const corsHeaders = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS',
  };
  let mode: 'ok' | 'fail' = 'ok';

  await page.addInitScript(
    ({ storageKey, state, authSession }) => {
      localStorage.setItem(storageKey, JSON.stringify(state));
      localStorage.setItem('sb-e2e-auth-token', JSON.stringify(authSession));
    },
    {
      storageKey: STORAGE_KEY,
      state: {
        courses: [course],
        progress: { [course.id]: emptyProgress() },
        schedule: {},
      },
      authSession: session,
    },
  );

  await page.route('**/auth/v1/**', async (route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }
    await route.fulfill({
      status: 200,
      headers: corsHeaders,
      contentType: 'application/json',
      body: JSON.stringify(session.user),
    });
  });

  const remoteTables = new Map<string, Record<string, unknown>[]>();

  await page.route('**/rest/v1/**', async (route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }
    if (mode === 'fail') {
      await route.fulfill({
        status: 503,
        headers: corsHeaders,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'network error' }),
      });
      return;
    }
    const table = new URL(route.request().url()).pathname.split('/').pop() ?? '';
    const rows = remoteTables.get(table) ?? [];
    remoteTables.set(table, rows);
    const method = route.request().method();
    if (method === 'GET') {
      await route.fulfill({
        status: 200,
        headers: corsHeaders,
        contentType: 'application/json',
        body: JSON.stringify(rows),
      });
      return;
    }
    if (method === 'POST') {
      const raw = route.request().postDataJSON() as Record<string, unknown> | Record<string, unknown>[];
      const incoming = Array.isArray(raw) ? raw : [raw];
      for (const row of incoming) {
        // Как настоящая таблица: строка остаётся в облаке для следующего GET.
        rows.push({ updated_at: new Date().toISOString(), ...row });
      }
      await route.fulfill({
        status: 201,
        headers: corsHeaders,
        contentType: 'application/json',
        body: JSON.stringify(incoming),
      });
      return;
    }
    await route.fulfill({
      status: 201,
      headers: corsHeaders,
      contentType: 'application/json',
      body: '[]',
    });
  });

  await page.goto(`/#/course/${course.id}`);
  await expect(page.getByRole('heading', { name: course.title })).toBeVisible();

  const cloud = page.getByRole('button', { name: /Статус синхронизации/ });
  await expect(cloud).toHaveAttribute('aria-label', /синхронизировано/i, { timeout: 10_000 });

  await cloud.click();
  const panel = page.getByRole('dialog', { name: 'Статус синхронизации' });
  await expect(panel).toContainText('Синхронизировано сегодня в');
  await expect(panel).toContainText('Все изменения сохранены в аккаунте');
  await expect(panel.getByRole('link', { name: 'Управление синхронизацией' })).toHaveAttribute(
    'href',
    '#/account',
  );

  mode = 'fail';
  await page.reload();
  await expect(page.getByRole('heading', { name: course.title })).toBeVisible();
  await expect(cloud).toHaveAttribute(
    'aria-label',
    /не удалось синхронизировать изменения/i,
    { timeout: 10_000 },
  );

  await cloud.click();
  await expect(panel).toContainText('Не удалось синхронизировать изменения');
  await expect(panel).toContainText('Изменения сохранены локально');
  await expect(panel).not.toContainText('Supabase');
  const retry = panel.getByRole('button', { name: 'Повторить' });
  await expect(retry).toBeVisible();

  const downloadPromise = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Скачать резервную копию' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^pointer-backup-\d{4}-\d{2}-\d{2}\.json$/);

  mode = 'ok';
  await retry.click();
  await expect(panel).toContainText('Все изменения сохранены в аккаунте', { timeout: 10_000 });

  await context.setOffline(true);
  await expect(cloud).toHaveAttribute('aria-label', /офлайн-режим/);
  await expect(panel).toContainText('Офлайн-режим');
  await expect(panel).toContainText('Последняя синхронизация:');
  await expect(panel).toContainText('сегодня в');

  await context.setOffline(false);
  await expect(cloud).toHaveAttribute('aria-label', /синхронизировано/i, { timeout: 10_000 });
});

test('на узком экране индикатор облака доступен с клавиатуры, а панель помещается в экран в обеих темах', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/#/');

  const cloud = page.getByRole('button', { name: /Статус синхронизации/ });
  await expect(cloud).toBeVisible();
  const box = await cloud.boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.height).toBeGreaterThanOrEqual(44);

  const panel = page.getByRole('dialog', { name: 'Статус синхронизации' });

  await cloud.focus();
  await page.keyboard.press('Enter');
  await expect(panel).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(cloud).toBeFocused();

  await page.keyboard.press('Space');
  await expect(panel).toBeVisible();
  let panelBox = await panel.boundingBox();
  expect(panelBox).not.toBeNull();
  expect(panelBox!.x).toBeGreaterThanOrEqual(0);
  expect(panelBox!.x + panelBox!.width).toBeLessThanOrEqual(320);

  await page.evaluate(() => localStorage.setItem('pointer/theme/v1', 'dark'));
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(cloud).toBeVisible();
  await cloud.click();
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('Только на этом устройстве');
  panelBox = await panel.boundingBox();
  expect(panelBox).not.toBeNull();
  expect(panelBox!.x).toBeGreaterThanOrEqual(0);
  expect(panelBox!.x + panelBox!.width).toBeLessThanOrEqual(320);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
});
