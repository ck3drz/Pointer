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
  await page.goto('/#/import');

  await expect(page.getByRole('button', { name: 'Скопировать промпт' })).toBeVisible();
  await page.getByLabel('Тема').fill('Python для анализа');
  await expect(page.locator('pre').first()).toContainText('Python для анализа');

  await page.getByRole('radio', { name: 'AI-генерация' }).click();
  await expect(page.getByRole('button', { name: 'Сгенерировать каркас' })).toBeVisible();
  await expect(page.getByLabel('Тема')).toHaveValue('Python для анализа');

  await page.getByRole('radio', { name: 'Вручную' }).click();
  await expect(page.getByRole('button', { name: 'Скопировать промпт' })).toBeVisible();
  await expect(page.getByLabel('Тема')).toHaveValue('Python для анализа');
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
  let generation = 0;

  await page.route('https://openrouter.ai/**', async (route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }

    const body = route.request().postDataJSON() as {
      messages: Array<{ content: string }>;
    };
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
  await expect(page.getByRole('region', { name: 'Ресурсы генерации' })).toContainText('200');
  await expect(page.getByRole('region', { name: 'Ресурсы генерации' })).toContainText(
    'Время выполнения:',
  );

  await page.getByRole('button', { name: 'Исправить замечания' }).click();
  await expect(page.getByText(/Замечания учтены/)).toBeVisible();
  await expect(page.getByText(/Проверка качества/)).toHaveCount(0);
  expect(prompts[1]).toContain('повторяет название');
});
