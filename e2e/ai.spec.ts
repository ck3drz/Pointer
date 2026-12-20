import { expect, test } from '@playwright/test';
import { demoBlueprint } from '../src/data/demo';

test('провайдер AI выбирается и переживает перезагрузку', async ({ page }) => {
  await page.goto('/#/ai');

  const provider = page.getByLabel('Провайдер');
  await expect(provider).toHaveValue('openrouter');

  await provider.selectOption('openai');

  await expect(page.getByLabel('API-ключ OpenAI')).toBeVisible();
  await expect(page.getByLabel('Модель')).toHaveValue('gpt-4.1-mini');

  await page.reload();

  await expect(page.getByLabel('Провайдер')).toHaveValue('openai');
  await expect(page.getByLabel('API-ключ OpenAI')).toBeVisible();
});

test('проверка подключения, подсказка при смене провайдера и забывание ключа', async ({ page }) => {
  await page.goto('/#/ai');

  const keyInput = page.getByLabel('API-ключ OpenRouter');
  await keyInput.fill('sk-or-test');
  await expect(
    page.getByText('Ключ хранится только в памяти вкладки до перезагрузки.'),
  ).toBeVisible();

  await page.route('https://openrouter.ai/**', async (route) => {
    const cors = {
      'Access-Control-Allow-Origin': 'http://127.0.0.1:4173',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'authorization,content-type,http-referer,x-title',
    };
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    await route.fulfill({
      status: 200,
      headers: { ...cors, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'google/gemma-4-31b-it:free',
        choices: [{ message: { content: 'ок' } }],
      }),
    });
  });

  const checkButton = page.getByRole('button', { name: 'Проверить подключение' });
  await expect(checkButton).toBeEnabled();
  await checkButton.click();
  await expect(page.getByRole('status')).toContainText('Ключ принят');
  await expect(page.getByRole('heading', { name: 'Черновик' })).toHaveCount(0);

  await page.getByLabel('Провайдер').selectOption('openai');
  await expect(page.getByLabel('API-ключ OpenAI')).toHaveValue('');
  await expect(page.getByText(/Ключ OpenRouter очищен/)).toBeVisible();

  await page.getByLabel('API-ключ OpenAI').fill('sk-openai-test');
  await page.getByText('Расширенные настройки').click();
  await page.getByRole('checkbox', { name: /Запомнить ключ/ }).check();
  await expect(page.getByText('Ключ сохранён в этом браузере (localStorage).')).toBeVisible();

  await page.getByRole('button', { name: 'Забыть ключ' }).click();
  await expect(page.getByLabel('API-ключ OpenAI')).toHaveValue('');
  await expect(page.getByText('Ключ не задан.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Забыть ключ' })).toHaveCount(0);

  const stored = await page.evaluate(
    () => JSON.parse(localStorage.getItem('pointer/ai/v1') ?? '{}') as Record<string, unknown>,
  );
  expect(stored.apiKey).toBeUndefined();
  expect(stored.provider).toBe('openai');

  await page.reload();
  await expect(page.getByLabel('Провайдер')).toHaveValue('openai');
  await expect(page.getByLabel('API-ключ OpenAI')).toHaveValue('');
});

test('режимы используют одно описание курса и показывают основное действие', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/#/import');

  await expect(page.getByRole('button', { name: 'Скопировать промпт' })).toBeVisible();
  await page.getByLabel('Тема').fill('Python для анализа');
  await page.getByLabel('Срок').fill('6 недель');
  await expect(page.locator('pre').first()).toContainText('Python для анализа');
  await expect(page.locator('pre').first()).toContainText('Срок: 6 недель');

  await page.getByRole('button', { name: 'Весь курс' }).click();
  await expect(page.getByRole('button', { name: 'Весь курс' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Скопировать промпт' }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('ГЛАВНОЕ ПРАВИЛО');

  await page.getByRole('radio', { name: 'AI-генерация' }).click();
  await expect(page).toHaveURL(/#\/ai/);
  await expect(page.getByRole('button', { name: 'Сгенерировать каркас' })).toBeVisible();
  await expect(page.getByLabel('Тема')).toHaveValue('Python для анализа');

  await page.getByRole('radio', { name: 'AI-генерация' }).focus();
  await page.keyboard.press('ArrowLeft');
  const manualTab = page.getByRole('radio', { name: 'Вручную' });
  await expect(manualTab).toHaveAttribute('aria-checked', 'true');
  await expect(manualTab).toBeFocused();
  await expect(page).toHaveURL(/#\/import/);
  await expect(page.getByRole('button', { name: 'Скопировать промпт' })).toBeVisible();
  await expect(page.getByLabel('Тема')).toHaveValue('Python для анализа');

  await page.getByRole('radio', { name: 'AI-генерация' }).click();
  await page.reload();
  await expect(page.getByRole('radio', { name: 'AI-генерация' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(page.getByRole('button', { name: 'Сгенерировать каркас' })).toBeVisible();
  await expect(page.getByLabel('Тема')).toHaveValue('Python для анализа');
  await expect(page.getByLabel('Срок')).toHaveValue('6 недель');
});

test('AI учитывает замечания в повторном запросе и показывает метрики', async ({ page }) => {
  const cors = {
    'Access-Control-Allow-Origin': 'http://127.0.0.1:4173',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization,content-type,http-referer,x-title',
  };
  const lowQuality = JSON.parse(JSON.stringify(demoBlueprint)) as typeof demoBlueprint;
  lowQuality.modules[0].lessons[1].title = lowQuality.modules[0].lessons[0].title;
  const prompts: string[] = [];
  const openRouterBodies: Array<Record<string, unknown>> = [];
  let generation = 0;

  await page.route('https://openrouter.ai/**', async (route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }

    const body = route.request().postDataJSON() as {
      messages: Array<{ content: string }>;
    } & Record<string, unknown>;
    openRouterBodies.push(body);
    prompts.push(body.messages.map((message) => message.content).join('\n'));
    generation += 1;
    await route.fulfill({
      status: 200,
      headers: { ...cors, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'google/gemma-4-31b-it:free',
        usage: { prompt_tokens: 120, completion_tokens: 80, total_tokens: 200 },
        choices: [
          {
            message: {
              content: JSON.stringify(generation === 1 ? lowQuality : demoBlueprint),
            },
          },
        ],
      }),
    });
  });

  await page.goto('/#/ai');
  await page.getByLabel('API-ключ OpenRouter').fill('sk-or-test');
  await page.getByLabel('Тема').fill('Python');
  await page.getByRole('button', { name: 'Сгенерировать каркас' }).click();

  await expect(page.getByText(/Проверка качества — 1/)).toBeVisible();
  const resources = page.getByRole('region', { name: 'Ресурсы генерации' });
  await expect(resources).toContainText('200');
  await expect(resources).toContainText('Время выполнения:');

  page.once('dialog', async (dialog) => {
    await dialog.dismiss();
  });
  await page.getByRole('button', { name: 'Исправить замечания' }).click();
  expect(prompts).toHaveLength(1);
  await expect(page.getByText(/Проверка качества — 1/)).toBeVisible();

  let dialogMessage = '';
  page.once('dialog', async (dialog) => {
    dialogMessage = dialog.message();
    await dialog.accept();
  });
  await page.getByRole('button', { name: 'Исправить замечания' }).click();
  await expect(page.getByText(/Замечания учтены/)).toBeVisible();
  await expect(page.getByText(/Проверка качества/)).toHaveCount(0);
  expect(dialogMessage).toContain('Исправить 1 замечание');
  expect(dialogMessage).toContain('без текста готовых материалов');
  expect(prompts[1]).toContain('повторяет название');
  expect(prompts[1]).not.toContain(demoBlueprint.modules[0].lessons[0].content);
  await expect(resources).toContainText('Всего за сессию');
  await expect(resources).toContainText('400');
  expect(openRouterBodies).toHaveLength(2);
  expect(openRouterBodies[0].usage).toEqual({ include: true });

  await page.getByRole('button', { name: 'Вернуть прошлый вариант' }).click();
  await expect(page.getByText(/Проверка качества — 1/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Вернуть прошлый вариант' })).toHaveCount(0);
});

test('пакетная генерация просит подтверждение, суммирует расход и сохраняет черновик', async ({
  page,
}) => {
  const cors = {
    'Access-Control-Allow-Origin': 'http://127.0.0.1:4173',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization,content-type,http-referer,x-title',
  };
  const draft = JSON.parse(JSON.stringify(demoBlueprint)) as typeof demoBlueprint;
  draft.modules[0].lessons[0].content = '';
  const prompts: string[] = [];

  await page.route('https://openrouter.ai/**', async (route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    const body = route.request().postDataJSON() as {
      messages: Array<{ role: string; content: string }>;
    };
    const contents = body.messages.map((message) => message.content).join('\n');
    prompts.push(contents);
    const isLesson = contents.includes('Ты автор учебного материала');
    await route.fulfill({
      status: 200,
      headers: { ...cors, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'google/gemma-4-31b-it:free',
        usage: isLesson
          ? {
              prompt_tokens: 50,
              completion_tokens: 25,
              total_tokens: 75,
              cost: 0.0005,
            }
          : {
              prompt_tokens: 120,
              completion_tokens: 80,
              total_tokens: 200,
              cost: 0.001,
            },
        choices: [
          {
            message: {
              content: isLesson
                ? JSON.stringify({
                    content: '## Переменные\n\nТекст урока про переменные.',
                  })
                : JSON.stringify(draft),
            },
          },
        ],
      }),
    });
  });

  await page.goto('/#/ai');
  await page.getByLabel('API-ключ OpenRouter').fill('sk-or-test');
  await page.getByLabel('Тема').fill('Python');
  await page.getByRole('button', { name: 'Сгенерировать каркас' }).click();

  await expect(page.getByRole('heading', { name: 'Структура готова' })).toBeVisible();
  await expect(page.getByText('Без материалов: 1 урок')).toBeVisible();
  const resources = page.getByRole('region', { name: 'Ресурсы генерации' });
  await expect(resources).toContainText('200 токенов');

  let dialogMessage = '';
  page.once('dialog', async (dialog) => {
    dialogMessage = dialog.message();
    await dialog.dismiss();
  });
  await page.getByRole('button', { name: 'Заполнить пустые уроки' }).click();
  expect(dialogMessage).toContain('1 урока');
  expect(prompts).toHaveLength(1);

  page.once('dialog', async (dialog) => {
    await dialog.accept();
  });
  await page.getByRole('button', { name: 'Заполнить пустые уроки' }).click();
  await expect(
    page.getByText('Все материалы готовы. Проверьте курс и импортируйте его.'),
  ).toBeVisible();
  expect(prompts).toHaveLength(2);
  await expect(page.getByText(/Без материалов:/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Заполнить пустые уроки' })).toBeDisabled();
  await expect(resources).toContainText('Всего за сессию');
  await expect(resources).toContainText('275 токенов');
  await expect(resources).toContainText('стоимость $0,0015');

  await page.getByRole('radio', { name: 'Вручную' }).click();
  await page.getByRole('radio', { name: 'AI-генерация' }).click();
  await expect(page.getByRole('heading', { name: 'Структура готова' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Заполнить пустые уроки' })).toBeDisabled();
  const restoredResources = page.getByRole('region', { name: 'Ресурсы генерации' });
  await expect(restoredResources).toContainText('Всего за сессию');
  await expect(restoredResources).toContainText('275 токенов');
  await expect(restoredResources).toContainText('стоимость $0,0015');

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Структура готова' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Заполнить пустые уроки' })).toBeDisabled();
  await expect(page.getByRole('region', { name: 'Ресурсы генерации' })).toContainText(
    'Всего за сессию',
  );
});

test('на мобильном результат генерации показывается раньше настроек', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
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

  await page.goto('/#/ai');
  await page.getByLabel('API-ключ OpenRouter').fill('sk-or-test');
  await page.getByLabel('Тема').fill('Python');
  await page.getByRole('button', { name: 'Сгенерировать каркас' }).click();
  await expect(page.getByRole('heading', { name: 'Структура готова' })).toBeVisible();

  const formBox = await page.getByRole('heading', { name: 'Что за курс' }).boundingBox();
  const resultBox = await page.getByRole('heading', { name: 'Структура готова' }).boundingBox();
  const settingsBox = await page.getByRole('heading', { name: 'Подключите AI-провайдера' }).boundingBox();
  expect(formBox).not.toBeNull();
  expect(resultBox).not.toBeNull();
  expect(settingsBox).not.toBeNull();
  expect(formBox!.y).toBeLessThan(resultBox!.y);
  expect(resultBox!.y).toBeLessThan(settingsBox!.y);
});
