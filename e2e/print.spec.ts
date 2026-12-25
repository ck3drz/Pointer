import { expect, test } from '@playwright/test';
import { demoBlueprint } from '../src/data/demo';
import { createCourse, STORAGE_KEY } from '../src/lib/store';

test('печать курса и урока: материалы, страницы и опциональные заметки', async ({ page }) => {
  const course = createCourse(demoBlueprint, 'import');
  await page.addInitScript(
    ({ storageKey, state }) => {
      localStorage.setItem(storageKey, JSON.stringify(state));
    },
    {
      storageKey: STORAGE_KEY,
      state: {
        courses: [course],
        progress: {
          [course.id]: {
            done: {},
            notes: { '0.0': 'Личная заметка урока' },
            courseNote: 'Заметка курса',
            blocks: [
              {
                id: 'block-1',
                title: 'Мой блок',
                content: 'Текст моего блока',
                createdAt: 1,
              },
            ],
          },
        },
        schedule: {},
      },
    },
  );

  await page.goto(`/#/course/${course.id}`);
  await page.getByRole('link', { name: 'Печать материалов' }).click();
  await expect(page).toHaveURL(new RegExp(`#/course/${course.id}/print$`));
  await expect(page.getByRole('heading', { name: course.title, level: 1 })).toBeVisible();
  await expect(page.getByText('Личная заметка урока')).toHaveCount(0);
  await expect(page.getByText('Мой блок')).toHaveCount(0);

  const courseExtras = page.getByRole('checkbox', { name: 'Добавить заметки и мои блоки' });
  await courseExtras.check();
  await expect(page.getByText('Личная заметка урока')).toBeVisible();
  await expect(page.getByText('Заметка курса')).toBeVisible();
  await expect(page.getByText('Мой блок')).toBeVisible();
  await expect(page.getByText('Текст моего блока')).toBeVisible();

  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.print-toolbar')).toBeHidden();
  await page.emulateMedia({ media: 'screen' });

  await page.goto(`/#/course/${course.id}/lesson/0/0/print`);
  await expect(page.getByRole('heading', { name: 'Как работает Python', level: 1 })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Добавить заметки к уроку' })).toBeVisible();
  await expect(page.getByText('Личная заметка урока')).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Добавить заметки к уроку' }).check();
  await expect(page.getByText('Личная заметка урока')).toBeVisible();

  await page.evaluate(() => {
    window.print = () => {
      document.documentElement.dataset.printCalled = '1';
    };
  });
  await page.getByRole('button', { name: 'Печать' }).click();
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.printCalled)).toBe('1');
});
