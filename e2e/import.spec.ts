import { expect, test } from '@playwright/test';

test('невалидный JSON объясняет ошибку с путём', async ({ page }) => {
  await page.goto('/#/import');

  await page
    .getByRole('textbox', { name: 'JSON курса' })
    .fill('{"schema": "course-blueprint/v1", "title": "Курс без модулей"}');

  await expect(page.getByText('Не получилось прочитать файл')).toBeVisible();
  await expect(page.locator('code', { hasText: 'modules' }).first()).toBeVisible();
});

test('демо-план импортируется в библиотеку', async ({ page }) => {
  await page.goto('/#/import');

  await page.getByRole('button', { name: 'Подставить демо' }).click();
  await expect(page.getByText('Файл валиден по схеме course-blueprint/v1')).toBeVisible();

  await page.getByRole('button', { name: 'Импортировать курс' }).click();

  await expect(page).toHaveURL(/#\/course\//);
  await expect(page.getByRole('heading', { name: 'Python за 4 недели' })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Python за 4 недели' })).toBeVisible();
});

test('советы по качеству показываются, но не блокируют импорт', async ({ page }) => {
  await page.goto('/#/import');

  const lesson = {
    title: 'Первый урок',
    type: 'reading',
    estimated_minutes: 30,
    content: '## Текст\n\nTODO: дописать',
  };
  const course = {
    schema: 'course-blueprint/v1',
    title: 'Курс с замечаниями',
    modules: [{ title: 'Модуль', lessons: [lesson, { ...lesson, title: 'Второй урок' }] }],
  };

  await page.getByRole('textbox', { name: 'JSON курса' }).fill(JSON.stringify(course));

  await expect(page.getByText('Стоит поправить перед импортом')).toBeVisible();
  await expect(page.getByText(/осталась заглушка/).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Скопировать промпт исправлений' })).toBeVisible();

  await page.getByRole('button', { name: 'Импортировать курс' }).click();
  await expect(page).toHaveURL(/#\/course\//);
});
