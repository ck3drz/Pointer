import { expect, test } from '@playwright/test';
import { demoBlueprint } from '../src/data/demo';
import { seedAiProfile } from './ai-helpers';

test('пустая библиотека показывает «Как начнём?», а пропуск запоминается', async ({ page }) => {
  await page.goto('/#/');

  await expect(page.getByRole('heading', { name: 'Как начнём?' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Создать курс с помощью AI/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Импортировать готовый курс/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Попробовать демо/ })).toBeVisible();

  await page.getByRole('button', { name: 'Пропустить обучение' }).click();
  await expect(page.getByRole('status')).toContainText('Обучение пропущено');
  await expect(page.getByRole('button', { name: 'Открыть обучение' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Закрыть уведомление об обучении' })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Как начнём?' })).toHaveCount(0);

  await page.goto('/#/help');
  await expect(page.getByRole('heading', { name: 'Помощь' })).toBeVisible();
  await expect(page.getByText(/Пропущено · 0 из 5/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Вернуться к обучению' })).toBeVisible();
});

test('сценарий импорта проходит шаги обучения и запоминает завершение', async ({ page }) => {
  await page.goto('/#/');
  await page.getByRole('button', { name: /Импортировать готовый курс/ }).click();

  await expect(page).toHaveURL(/#\/import/);
  await expect(page.getByRole('radio', { name: 'Вручную' })).toBeChecked();
  await expect(page.getByRole('heading', { name: 'JSON курса' })).toBeVisible();

  await page.getByRole('button', { name: 'Подставить демо' }).click();
  await page.getByRole('button', { name: 'Импортировать курс' }).click();

  await expect(page).toHaveURL(/#\/course\/.+\/ready/);
  await expect(page.getByRole('heading', { name: 'Курс готов' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Python за 4 недели' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Открыть первый урок', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Посмотреть курс' })).toBeVisible();

  await page.getByRole('button', { name: 'Посмотреть курс' }).click();
  await expect(page).toHaveURL(/#\/course\/[^/]+$/);
  await expect(page.getByRole('heading', { name: 'Курс импортирован' })).toHaveCount(0);
  await expect(page.getByText(/Освоение поинтера · 1 из 5/)).toBeVisible();

  await page.getByRole('link', { name: 'Перейти к первому уроку' }).click();
  await expect(page.getByText(/Освоение поинтера · 2 из 5/)).toBeVisible();

  const lessonHint = page.getByRole('complementary', { name: 'Подсказка к уроку' });
  await expect(lessonHint).toBeVisible();
  await lessonHint.getByRole('button', { name: 'Понятно' }).click();
  await expect(lessonHint).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Готово, дальше/ })).toBeFocused();

  await page.getByRole('button', { name: /Готово, дальше/ }).click();
  await expect(page.getByRole('heading', { name: 'Переменные и типы данных' })).toBeVisible();
  await expect(page.getByText(/Освоение поинтера · 3 из 5/)).toBeVisible();

  const noteHint = page.getByRole('complementary', { name: 'Подсказка по заметкам' });
  await expect(noteHint).toBeVisible();
  await page.getByLabel('Заметка к уроку').fill('Моя первая заметка');

  await expect(page.getByRole('status').filter({ hasText: 'Заметка сохранена' })).toBeVisible();
  await expect(page.getByText(/Освоение поинтера · 4 из 5/)).toBeVisible();

  const cloudButton = page.getByRole('button', { name: /Статус синхронизации/ });
  await cloudButton.click();
  const cloudPanel = page.getByRole('dialog', { name: 'Статус синхронизации' });
  await expect(cloudPanel).toBeVisible();
  await expect(cloudPanel).toContainText('Подсказка обучения');
  await expect(cloudPanel).toContainText('Курс, прогресс и заметки сохраняются в этом браузере');

  await page.keyboard.press('Escape');
  await expect(cloudPanel).toHaveCount(0);
  await expect(cloudButton).toBeFocused();

  await expect(page.getByText(/Обучение завершено/)).toBeVisible();
  await expect(page.getByText(/Освоение поинтера/)).toHaveCount(0);

  await page.goto('/#/');
  await expect(page.getByRole('heading', { name: 'Мои курсы' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Как начнём?' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Как начнём?' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Мои курсы' })).toBeVisible();
});

test('демо-сценарий ведёт по четырём шагам и не смешивается с библиотекой', async ({ page }) => {
  await page.goto('/#/');
  await page.getByRole('button', { name: /Попробовать демо/ }).click();

  await expect(page).toHaveURL(/#\/course\//);
  await expect(page.getByText('Вы находитесь в демо-режиме')).toBeVisible();
  await expect(page.getByText('Изменения не повлияют на ваши реальные курсы.')).toBeVisible();
  await expect(page.getByText(/Освоение поинтера · 1 из 4/)).toBeVisible();
  await expect(page.getByText('Проверить синхронизацию')).toHaveCount(0);

  await page.getByRole('link', { name: /Как работает Python/ }).first().click();
  await expect(page.getByText(/Освоение поинтера · 2 из 4/)).toBeVisible();

  await page.getByRole('button', { name: /Готово, дальше/ }).click();
  await expect(page.getByText(/Освоение поинтера · 3 из 4/)).toBeVisible();

  await page.getByLabel('Заметка к уроку').fill('Заметка в демо');
  await expect(page.getByText(/Обучение завершено/)).toBeVisible();
  await expect(page.getByText(/Освоение поинтера/)).toHaveCount(0);

  await page.reload();
  await expect(page.getByLabel('Заметка к уроку')).toHaveValue('Заметка в демо');

  await page.goto('/#/');
  await expect(page.getByRole('heading', { name: 'Как начнём?' })).toHaveCount(0);
  const stored = await page.evaluate(() => ({
    library: JSON.parse(localStorage.getItem('pointer/state/v1') ?? 'null') as {
      courses?: unknown[];
    } | null,
    demo: JSON.parse(localStorage.getItem('pointer/demo/v1') ?? 'null') as {
      courses?: Array<{ id: string }>;
    } | null,
  }));
  expect(stored.library?.courses ?? []).toHaveLength(0);
  expect(stored.demo?.courses?.[0]?.id).toContain('demo');
});

test('на мобильном чеклист свёрнут, а подсказка урока не перекрывает кнопки', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/#/');
  await expect(page.getByRole('heading', { name: 'Как начнём?' })).toBeVisible();
  await page.getByRole('button', { name: /Попробовать демо/ }).click();

  const checklistToggle = page.getByRole('button', { name: /Освоение поинтера · 1 из 4/ });
  await expect(checklistToggle).toBeVisible();
  await expect(page.getByText('Отметить урок завершённым')).toHaveCount(0);

  await checklistToggle.click();
  await expect(page.getByText('Отметить урок завершённым')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Пропустить' })).toBeVisible();

  await page.getByRole('link', { name: /Как работает Python/ }).first().click();
  const lessonHint = page.getByRole('complementary', { name: 'Подсказка к уроку' });
  await expect(lessonHint).toBeVisible();
  await expect(lessonHint.getByRole('button', { name: 'Понятно' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Готово, дальше/ })).toBeVisible();
});

test('AI-сценарий показывает «Структура готова» и открывает первый урок', async ({ page }) => {
  const cors = {
    'Access-Control-Allow-Origin': 'http://127.0.0.1:4173',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization,content-type,http-referer,x-title',
  };
  await page.route('https://openrouter.ai/**', async (route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    await route.fulfill({
      status: 200,
      headers: { ...cors, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'google/gemma-4-31b-it:free',
        choices: [{ message: { content: JSON.stringify(demoBlueprint) } }],
      }),
    });
  });

  await seedAiProfile(page);
  await page.goto('/#/');
  await page.getByRole('button', { name: /Создать курс с помощью AI/ }).click();
  await expect(page).toHaveURL(/#\/ai/);

  await page.getByLabel('Тема').fill('Python для анализа данных');
  await page.getByLabel('Результат обучения').fill('Писать скрипты для отчётов');
  await page.getByRole('button', { name: 'Сгенерировать каркас' }).click();

  await expect(page.getByRole('heading', { name: 'Структура готова' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Открыть первый урок' })).toBeVisible();
  await page.getByRole('button', { name: 'Изменить план' }).click();
  await expect(page.getByRole('heading', { name: 'Структура готова' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Сгенерировать каркас' }).click();
  await expect(page.getByRole('heading', { name: 'Структура готова' })).toBeVisible();
  await page.getByRole('button', { name: 'Открыть первый урок' }).click();

  await expect(page).toHaveURL(/#\/course\/.+\/lesson\/0\/0/);
  await expect(page.getByRole('heading', { name: 'Как работает Python' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Курс импортирован' })).toHaveCount(0);
  await expect(page.getByText(/Освоение поинтера · 2 из 5/)).toBeVisible();
});

test('ошибка AI показывается рядом с действием и не засчитывает шаг', async ({ page }) => {
  const cors = {
    'Access-Control-Allow-Origin': 'http://127.0.0.1:4173',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization,content-type,http-referer,x-title',
  };
  await page.route('https://openrouter.ai/**', async (route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    await route.fulfill({
      status: 401,
      headers: { ...cors, 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: { message: 'Invalid API key' } }),
    });
  });

  await seedAiProfile(page, { apiKey: 'sk-or-bad' });
  await page.goto('/#/');
  await page.getByRole('button', { name: /Создать курс с помощью AI/ }).click();
  await page.getByLabel('Тема').fill('Python');
  await page.getByRole('button', { name: 'Сгенерировать каркас' }).click();

  await expect(page.getByRole('alert').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Структура готова' })).toHaveCount(0);

  const onboarding = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('pointer/onboarding/v1') ?? 'null'),
  );
  expect(onboarding.path).toBe('ai');
  expect(onboarding.steps['open-course']).toBe(false);
});
