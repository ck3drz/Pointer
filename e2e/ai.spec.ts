import { expect, test } from '@playwright/test';
import { demoBlueprint } from '../src/data/demo';
import { AI_PREFERENCES_KEY, AI_SECRETS_KEY, seedAiProfile } from './ai-helpers';

test('AI-провайдер настраивается в аккаунте и переживает перезагрузку', async ({ page }) => {
  await page.goto('/#/account/ai');

  await expect(page.getByRole('heading', { name: 'AI-провайдеры' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'AI-провайдер не подключён' })).toBeVisible();

  await page.getByRole('button', { name: 'Добавить провайдера' }).click();
  const provider = page.getByLabel('Провайдер', { exact: true });
  await expect(provider).toHaveValue('openrouter');
  await expect(page.getByLabel('Модель')).toHaveValue('google/gemma-4-31b-it:free');

  await provider.selectOption('openai');
  const keyInput = page.getByLabel(/API-ключ OpenAI/);
  await expect(keyInput).toBeVisible();
  await expect(page.getByLabel('Модель')).toHaveValue('gpt-4.1-mini');
  await expect(keyInput).toHaveAttribute('type', 'password');

  await keyInput.fill('sk-openai-test');
  await page.getByRole('button', { name: 'Показать API-ключ' }).click();
  await expect(keyInput).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Скрыть API-ключ' }).click();
  await expect(keyInput).toHaveAttribute('type', 'password');
  await page.getByRole('checkbox', { name: /Запомнить ключ/ }).check();

  await page.getByRole('button', { name: 'Сохранить' }).click();

  await expect(page.getByText('Активный провайдер', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: /OpenAI · gpt-4\.1-mini/ })).toBeVisible();
  await expect(page.getByText(/Ключ: .+••••••••test/)).toBeVisible();
  await expect(page.getByText('Настройки сохранены.')).toBeVisible();
  expect(await page.locator('body').innerText()).not.toContain('sk-openai-test');

  const stored = await page.evaluate(() => ({
    prefs: localStorage.getItem('pointer/ai/v2/preferences') ?? '',
    secrets: localStorage.getItem('pointer/ai/v2/secrets') ?? '',
  }));
  expect(stored.prefs).not.toContain('sk-openai-test');
  expect(stored.secrets).toContain('sk-openai-test');

  await page.reload();
  await expect(page.getByRole('heading', { name: 'AI-провайдеры' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /OpenAI · gpt-4\.1-mini/ })).toBeVisible();
  await expect(page.getByText(/Ключ: .+••••••••test/)).toBeVisible();
});

test('проверка подключения, переключение активного и удаление ключа', async ({ page }) => {
  const cors = {
    'Access-Control-Allow-Origin': 'http://127.0.0.1:4173',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization,content-type,http-referer,x-title',
  };
  const requests: Array<{ messages: Array<{ content: string }>; model?: string }> = [];
  await page.route('https://openrouter.ai/**', async (route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    requests.push(route.request().postDataJSON() as { messages: Array<{ content: string }> });
    await route.fulfill({
      status: 200,
      headers: { ...cors, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'google/gemma-4-31b-it:free',
        choices: [{ message: { content: 'ок' } }],
      }),
    });
  });

  await page.goto('/#/account/ai');
  await page.getByRole('button', { name: 'Добавить провайдера' }).click();
  const keyInput = page.getByLabel(/API-ключ OpenRouter/);
  await keyInput.fill('sk-or-test');
  await expect(
    page.getByText(
      'При запоминании ключ шифруется в базе через Supabase Vault',
      { exact: false },
    ),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Проверить подключение' }).click();

  await expect(page.getByRole('status')).toContainText('Подключение проверено');
  await expect(page.getByRole('status')).toContainText(
    'Провайдер отвечает, конфигурация готова к использованию.',
  );
  expect(requests[0]?.model).toBe('google/gemma-4-31b-it:free');
  expect(requests[0]?.messages.map((message) => message.content).join('\n')).toContain(
    'Ответь одним словом: ок',
  );
  await expect(page.getByRole('heading', { name: 'Черновик' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByRole('heading', { name: /OpenRouter · google\/gemma-4-31b-it:free/ })).toBeVisible();
  await expect(page.getByText(/Подключено · проверено/)).toBeVisible();

  await page.getByRole('button', { name: 'Добавить провайдера' }).click();
  await page.getByLabel('Провайдер', { exact: true }).selectOption('openai');
  await page.getByLabel(/API-ключ OpenAI/).fill('sk-openai-test');
  await page.getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByRole('heading', { name: /OpenAI · gpt-4\.1-mini/ })).toBeVisible();

  await page.getByRole('button', { name: 'Сделать активным' }).first().click();
  await expect(page.getByRole('heading', { name: /OpenRouter · google\/gemma-4-31b-it:free/ })).toBeVisible();

  const list = page.getByRole('region', { name: 'Мои провайдеры' });
  const openAiRow = list.locator('div.rounded-xl').filter({ hasText: 'OpenAI' }).first();
  await openAiRow.getByRole('button', { name: 'Удалить' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Удалить ключ OpenAI?');
  await expect(dialog).toContainText('После удаления AI-функции перестанут работать');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  await openAiRow.getByRole('button', { name: 'Удалить' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить ключ' }).click();
  await expect(openAiRow).toHaveCount(0);
  const secrets = await page.evaluate(() => localStorage.getItem('pointer/ai/v2/secrets') ?? '');
  expect(secrets).not.toContain('sk-openai-test');
});

test('после настройки AI из урока пользователь возвращается к ассистенту', async ({ page }) => {
  await page.goto('/#/demo');
  await page.getByRole('link', { name: /Как работает Python/ }).first().click();
  await page.getByRole('button', { name: 'Спросить AI по текущему уроку' }).first().click();

  const panel = page.getByRole('complementary', { name: 'AI-ассистент' });
  await expect(panel).toBeVisible();
  await expect(panel.getByText('Подключите AI-провайдера')).toBeVisible();
  const configure = panel.getByRole('link', { name: 'Настроить AI' });
  const href = await configure.getAttribute('href');
  expect(href).toContain('#/account/ai?');
  expect(href).toContain('returnTo=');
  expect(href).toContain('action=ask-ai');

  await configure.click();
  await expect(page).toHaveURL(/#\/account\/ai\?/);
  await page.getByRole('button', { name: 'Добавить провайдера' }).click();
  await page.getByLabel(/API-ключ OpenRouter/).fill('sk-or-test');
  await page.getByRole('checkbox', { name: /Запомнить ключ/ }).check();
  await page.getByRole('button', { name: 'Сохранить' }).click();

  await expect(page).toHaveURL(/#\/course\/.+\/lesson\/0\/0/);
  const returned = page.getByRole('complementary', { name: 'AI-ассистент' });
  await expect(returned).toBeVisible();
  await expect(returned.getByText(/OpenRouter · google\/gemma-4-31b-it:free/)).toBeVisible();
  await expect(returned.getByText('AI видит:')).toBeVisible();
  await expect(returned.getByText('✓ текущий урок')).toBeVisible();
  await expect(returned.getByText('☐ весь курс')).toBeVisible();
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

  await seedAiProfile(page);
  await page.goto('/#/ai');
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

  await seedAiProfile(page);
  await page.goto('/#/ai');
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

test('без сохранённых провайдеров попап ведёт в настройки AI', async ({ page }) => {
  await page.goto('/#/ai');
  const picker = page.getByRole('button', { name: /Провайдер:/ });
  await expect(picker).toContainText('Не выбран');
  await picker.click();

  const dialog = page.getByRole('dialog', { name: 'Выбор AI-провайдера' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('На аккаунте пока нет сохранённых AI-провайдеров.');
  await expect(dialog.getByRole('link', { name: 'Открыть настройки AI' })).toHaveAttribute(
    'href',
    /#\/account\/ai\?returnTo=%2Fai/,
  );
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(picker).toBeFocused();
});

test('попап выбора провайдера переключает профиль и ведёт в настройки', async ({ page }) => {
  await page.addInitScript(
    ({ prefsKey, secretsKey }) => {
      localStorage.setItem(
        prefsKey,
        JSON.stringify({
          version: 2,
          activeProvider: 'openrouter',
          profiles: [
            {
              provider: 'openrouter',
              model: 'google/gemma-4-31b-it:free',
              updatedAt: '2026-12-20T10:00:00.000Z',
            },
            {
              provider: 'openai',
              model: 'gpt-4.1-mini',
              updatedAt: '2026-12-20T10:00:00.000Z',
            },
          ],
          migrationNotice: false,
        }),
      );
      localStorage.setItem(
        secretsKey,
        JSON.stringify({
          version: 2,
          secrets: [
            { provider: 'openrouter', apiKey: 'sk-or-test' },
            { provider: 'openai', apiKey: 'sk-openai-test' },
          ],
        }),
      );
    },
    { prefsKey: AI_PREFERENCES_KEY, secretsKey: AI_SECRETS_KEY },
  );
  await page.goto('/#/ai');

  const picker = page.getByRole('button', { name: /Провайдер:/ });
  await expect(picker).toContainText('OpenRouter · google/gemma-4-31b-it:free');
  await picker.click();

  const dialog = page.getByRole('dialog', { name: 'Выбор AI-провайдера' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: /OpenRouter/ })).toBeVisible();
  await dialog.getByRole('button', { name: /OpenAI/ }).click();

  await expect(dialog).toHaveCount(0);
  await expect(picker).toContainText('OpenAI · gpt-4.1-mini');
  const activeProvider = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? '{}').activeProvider,
    AI_PREFERENCES_KEY,
  );
  expect(activeProvider).toBe('openai');

  await picker.click();
  await expect(dialog.getByRole('link', { name: 'Настроить AI в аккаунте' })).toHaveAttribute(
    'href',
    /#\/account\/ai\?returnTo=%2Fai/,
  );
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(picker).toBeFocused();
});

test('на мобильном форма создания курса занимает основной поток, а выбор провайдера компактен', async ({ page }) => {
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

  await seedAiProfile(page);
  await page.goto('/#/ai');
  const picker = page.getByRole('button', { name: /Провайдер:/ });
  await expect(picker).toBeVisible();
  await expect(picker).toContainText('OpenRouter ·');
  const pickerBox = await picker.boundingBox();
  expect(pickerBox).not.toBeNull();
  expect(pickerBox!.height).toBeLessThan(56);

  await page.getByLabel('Тема').fill('Python');
  await page.getByRole('button', { name: 'Сгенерировать каркас' }).click();
  await expect(page.getByRole('heading', { name: 'Структура готова' })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));

  const pickerBoxTop = await picker.boundingBox();
  const formBox = await page.getByRole('heading', { name: 'Что за курс' }).boundingBox();
  const resultBox = await page.getByRole('heading', { name: 'Структура готова' }).boundingBox();
  expect(pickerBoxTop).not.toBeNull();
  expect(formBox).not.toBeNull();
  expect(resultBox).not.toBeNull();
  expect(pickerBoxTop!.y).toBeLessThan(formBox!.y);
  expect(formBox!.y).toBeLessThan(resultBox!.y);
});

test('ассистент предлагает исправление урока и применяет его после подтверждения', async ({ page }) => {
  const cors = {
    'Access-Control-Allow-Origin': 'http://127.0.0.1:4173',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization,content-type,http-referer,x-title',
  };
  const requests: string[] = [];

  await page.route('https://openrouter.ai/**', async (route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    const body = route.request().postDataJSON() as {
      messages: Array<{ role: string; content: string }>;
    };
    requests.push(body.messages.map((message) => message.content).join('\n'));
    await route.fulfill({
      status: 200,
      headers: { ...cors, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'google/gemma-4-31b-it:free',
        choices: [
          {
            message: {
              content: JSON.stringify({
                title: 'Как работает Python',
                type: 'reading',
                estimated_minutes: 20,
                content: '## Исправленный конспект\n\nНовый проверенный текст урока.',
                resources: [],
                skills: [],
              }),
            },
          },
        ],
      }),
    });
  });

  await seedAiProfile(page);
  await page.goto('/#/demo');
  await page.getByRole('link', { name: /Как работает Python/ }).first().click();
  await page.getByRole('button', { name: 'Спросить AI по текущему уроку' }).first().click();

  const panel = page.getByRole('complementary', { name: 'AI-ассистент' });
  await panel.getByLabel('Вопрос ассистенту').fill('поправь пример');
  await panel.getByRole('button', { name: 'Исправить урок' }).click();

  await expect(panel.getByText('Предложение исправления')).toBeVisible();
  expect(requests[0]).toContain('Пожелание пользователя: поправь пример');

  await panel.getByRole('button', { name: 'Применить исправление' }).click();
  await expect(panel.getByText('Исправление применено')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Исправленный конспект' })).toBeVisible();
});
