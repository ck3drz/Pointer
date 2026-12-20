import { expect, test } from '@playwright/test';
import { demoBlueprint } from '../src/data/demo';
import { createCourse, emptyProgress, STORAGE_KEY } from '../src/lib/store';

test('лендинг открывается и ведёт в демо-курс', async ({ page }) => {
  await page.goto('/#/welcome');

  await expect(page.getByRole('heading', { name: /План из нейросети/ })).toBeVisible();

  await page.getByRole('button', { name: 'Посмотреть демо' }).click();

  await expect(page).toHaveURL(/#\/course\//);
  await expect(page.getByRole('heading', { name: 'Python за 4 недели' })).toBeVisible();
});

test('задание срока сохранённому курсу оставляет поля дат открытыми', async ({ page }) => {
  await page.goto('/#/demo');
  await expect(page.getByRole('heading', { name: 'Python за 4 недели' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Python за 4 недели' })).toBeVisible();

  await page.getByRole('button', { name: 'Задать срок' }).click();

  await expect(page.getByLabel('Начало')).toBeVisible();
  await expect(page.getByLabel('Срок сдачи')).toBeVisible();
  const deadline = new Date();
  deadline.setDate(deadline.getDate() + 56);
  const deadlineIso = [
    deadline.getFullYear(),
    String(deadline.getMonth() + 1).padStart(2, '0'),
    String(deadline.getDate()).padStart(2, '0'),
  ].join('-');
  await page.getByLabel('Срок сдачи').fill(deadlineIso);
  await expect(page.getByLabel('Срок сдачи')).toHaveValue(deadlineIso);

  await page.reload();
  await expect(page.getByRole('button', { name: 'Изменить даты' })).toBeVisible();
  await page.getByRole('button', { name: 'Изменить даты' }).click();
  await expect(page.getByLabel('Начало')).toBeVisible();
  await expect(page.getByLabel('Срок сдачи')).toHaveValue(deadlineIso);
});

test('заданное время не сбрасывается фоновой синхронизацией аккаунта', async ({ page }) => {
  const course = createCourse(demoBlueprint, 'import');
  const userId = '00000000-0000-4000-8000-000000000001';
  const cloudCourseId = '00000000-0000-4000-8000-000000000002';
  const syncBaseKey = `pointer/sync/base/${encodeURIComponent(userId)}`;
  const now = new Date().toISOString();
  const blueprint = {
    schema: course.schema,
    title: course.title,
    goal: course.goal,
    audience: course.audience,
    duration: course.duration,
    modules: course.modules,
  };
  const cloudCourse = {
    id: cloudCourseId,
    user_id: userId,
    client_id: course.id,
    blueprint,
    source: course.source,
    created_at: new Date(course.createdAt).toISOString(),
    updated_at: now,
    deleted_at: null,
  };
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
  let cloudNotes: Record<string, unknown>[] = [];

  await page.addInitScript(
    ({ storageKey, baseStorageKey, state, authSession }) => {
      localStorage.setItem(storageKey, JSON.stringify(state));
      localStorage.setItem(baseStorageKey, JSON.stringify(state));
      localStorage.setItem('sb-e2e-auth-token', JSON.stringify(authSession));
    },
    {
      storageKey: STORAGE_KEY,
      baseStorageKey: syncBaseKey,
      state: {
        courses: [course],
        progress: { [course.id]: emptyProgress() },
        schedule: {},
      },
      authSession: session,
    },
  );

  await page.route('**/auth/v1/**', async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') {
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

  await page.route('**/rest/v1/**', async (route) => {
    const request = route.request();
    const table = new URL(request.url()).pathname.split('/').pop();
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }
    if (request.method() === 'GET') {
      const rows = table === 'courses'
        ? [cloudCourse]
        : table === 'course_notes'
          ? cloudNotes
          : [];
      await route.fulfill({
        status: 200,
        headers: corsHeaders,
        contentType: 'application/json',
        body: JSON.stringify(rows),
      });
      return;
    }
    if (request.method() === 'POST' && table === 'course_notes') {
      const row = request.postDataJSON() as Record<string, unknown>;
      cloudNotes = [...cloudNotes, { ...row, updated_at: now, deleted_at: null }];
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
  await page.waitForFunction(
    ({ key, id }) => {
      const base = JSON.parse(localStorage.getItem(key) ?? 'null');
      // Метка открытия курса хранится только на устройстве, но снимок синхронизации
      // после первого прохода уже содержит прогресс этого курса.
      return typeof base?.progress?.[id]?.lastOpenedAt === 'number';
    },
    { key: syncBaseKey, id: course.id },
  );
  await expect(page.getByRole('dialog')).toBeHidden();

  await page.getByRole('button', { name: 'Задать срок' }).click();
  await expect(page.getByLabel('Срок сдачи')).toBeVisible();
  const term = {
    start: await page.getByLabel('Начало').inputValue(),
    deadline: await page.getByLabel('Срок сдачи').inputValue(),
  };
  await page.waitForFunction(
    ({ key, id, expectedTerm }) => {
      const base = JSON.parse(localStorage.getItem(key) ?? 'null');
      return (
        base?.progress?.[id]?.term?.start === expectedTerm.start &&
        base?.progress?.[id]?.term?.deadline === expectedTerm.deadline
      );
    },
    { key: syncBaseKey, id: course.id, expectedTerm: term },
    { timeout: 5_000 },
  );
  await expect(page.getByLabel('Срок сдачи')).toBeVisible();
  await expect.poll(() => cloudNotes[0]?.term).toEqual(term);

  await page.reload();
  await page.getByRole('button', { name: 'Изменить даты' }).click();
  await expect(page.getByLabel('Начало')).toHaveValue(term.start);
  await expect(page.getByLabel('Срок сдачи')).toHaveValue(term.deadline);
});

test('отметка урока переживает перезагрузку', async ({ page }) => {
  await page.goto('/#/demo');
  await expect(page.getByRole('heading', { name: 'Python за 4 недели' })).toBeVisible();

  await page.getByRole('link', { name: /Как работает Python/ }).first().click();
  const lessonUrl = page.url();
  await page.getByRole('button', { name: /Готово, дальше/ }).click();

  await expect(page.getByRole('heading', { name: 'Переменные и типы данных' })).toBeVisible();

  await page.goto(lessonUrl);
  await expect(page.getByRole('button', { name: /Дальше/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Вернуть в работу' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: /Дальше/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Вернуть в работу' })).toBeVisible();
});

test('иконка копирует код урока в буфер обмена', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/#/demo');
  await expect(page.getByRole('heading', { name: 'Python за 4 недели' })).toBeVisible();

  await page.getByRole('link', { name: /Как работает Python/ }).first().click();
  const copy = page.locator('button[data-code-copy]').first();
  await expect(copy).toHaveAttribute('aria-label', 'Скопировать код');
  await copy.click();
  await expect(copy).toHaveAttribute('data-state', 'copied');
  await expect(copy).toHaveAttribute('aria-label', 'Скопировано');

  const clipboard = await page.evaluate(() => navigator.clipboard.readText());
  expect(clipboard).toContain('python --version');
});

test('глубокая ссылка на урок открывается напрямую', async ({ page }) => {
  await page.goto('/#/demo');
  await expect(page.getByRole('heading', { name: 'Python за 4 недели' })).toBeVisible();

  await page.getByRole('link', { name: /Как работает Python/ }).first().click();
  const lessonUrl = page.url();

  await page.goto('/#/welcome');
  await page.goto(lessonUrl);

  await expect(page.getByRole('heading', { name: /Как работает Python/ })).toBeVisible();
});
