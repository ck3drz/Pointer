import { expect, test } from '@playwright/test';

test('несколько заметок урока и сноска [1] у фрагмента сохраняются после перезагрузки', async ({ page }) => {
  await page.goto('/#/demo');
  await expect(page.getByRole('heading', { name: 'Python за 4 недели' })).toBeVisible();
  await page.getByRole('link', { name: /Как работает Python/ }).first().click();

  const prose = page.locator('.course-prose');
  await expect(prose).toBeVisible();

  await page.evaluate(() => {
    const root = document.querySelector('.course-prose');
    const block = root?.querySelector('p');
    const text = block?.firstChild;
    if (!block || !text || !(text instanceof Text)) throw new Error('Не найден абзац урока');
    const range = document.createRange();
    const value = text.data;
    const start = Math.min(4, Math.max(0, value.length - 8));
    range.setStart(text, start);
    range.setEnd(text, Math.min(value.length, start + 8));
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  });

  const toolbar = page.getByRole('toolbar', { name: 'Действия с выделенным текстом' });
  await expect(toolbar).toBeVisible();
  await toolbar.getByRole('button', { name: 'Добавить заметку к выделенному тексту' }).click();

  const noteDialog = page.getByRole('dialog', { name: 'Заметка к фрагменту' });
  await expect(noteDialog).toBeVisible();
  await noteDialog.getByLabel('Текст заметки').fill('Заметка к выделенному фрагменту');
  await noteDialog.getByRole('button', { name: 'Сохранить' }).click();

  const mark = page.locator('.course-prose mark.annotation-note').first();
  await expect(mark).toBeVisible();
  await expect(mark).toHaveAttribute('data-footnote', '[1]');
  await mark.click();

  const viewDialog = page.getByRole('dialog', { name: 'Аннотация' });
  await expect(viewDialog).toBeVisible();
  await expect(viewDialog).toContainText('Фрагмент урока');
  await expect(viewDialog).toContainText('Заметка к выделенному фрагменту');
  await viewDialog.getByRole('button', { name: 'Закрыть аннотацию' }).click();

  await page.getByRole('button', { name: 'Добавить ещё заметку' }).click();
  const extra = page.getByLabel(/Дополнительные заметки/);
  await extra.fill('Первая дополнительная заметка');
  await page.getByRole('button', { name: 'Добавить ещё заметку' }).click();
  await page.getByLabel(/Дополнительные заметки/).nth(1).fill('Вторая дополнительная заметка');

  await page.reload();
  await expect(page.getByLabel(/Дополнительные заметки/).nth(0)).toHaveValue(
    'Первая дополнительная заметка',
  );
  await expect(page.getByLabel(/Дополнительные заметки/).nth(1)).toHaveValue(
    'Вторая дополнительная заметка',
  );
  await expect(page.locator('.course-prose mark.annotation-note')).toHaveAttribute(
    'data-footnote',
    '[1]',
  );
});

test('на телефоне панель выделения появляется по selectionchange и открывает заметку', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await page.goto('/#/demo');
  await page.getByRole('link', { name: /Как работает Python/ }).first().click();

  const prose = page.locator('.course-prose');
  await expect(prose).toBeVisible();

  await page.evaluate(() => {
    const root = document.querySelector('.course-prose');
    const block = root?.querySelector('p');
    const text = block?.firstChild;
    if (!block || !text || !(text instanceof Text)) throw new Error('Не найден абзац урока');
    const range = document.createRange();
    const value = text.data;
    const start = Math.min(4, Math.max(0, value.length - 8));
    range.setStart(text, start);
    range.setEnd(text, Math.min(value.length, start + 8));
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
  });

  const toolbar = page.getByRole('toolbar', { name: 'Действия с выделенным текстом' });
  await expect(toolbar).toBeVisible();
  const box = await toolbar.boundingBox();
  expect(box?.y ?? 0).toBeGreaterThan(426);
  await toolbar.getByRole('button', { name: 'Добавить заметку к выделенному тексту' }).click();
  await expect(page.getByRole('dialog', { name: 'Заметка к фрагменту' })).toBeVisible();
});

test('на телефоне док скрывается при открытии AI-чата и возвращается после закрытия', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await page.goto('/#/demo');
  await page.getByRole('link', { name: /Как работает Python/ }).first().click();

  await expect(page.getByRole('heading', { name: 'Как работает Python' })).toBeVisible();
  const dock = page.getByRole('navigation', { name: 'Нижняя навигация' });
  await expect(dock).toBeVisible();
  await page.getByRole('button', { name: 'AI-ассистент урока' }).click();

  const assistant = page.getByRole('complementary', { name: 'AI-ассистент' });
  await expect(assistant).toBeVisible();
  await expect(dock).toHaveCount(0);

  await assistant.getByRole('button', { name: 'Свернуть панель AI-ассистента' }).click();
  await expect(assistant).toHaveCount(0);
  await expect(dock).toBeVisible();
});
