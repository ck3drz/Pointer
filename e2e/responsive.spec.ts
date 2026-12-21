import { expect, test, type Page } from '@playwright/test';

const viewportWidths = [320, 375, 393];

async function expectNoHorizontalOverflow(page: Page) {
  const dimensions = await page.evaluate(() => {
    const viewportWidth = document.documentElement.clientWidth;
    const main = document.querySelector('main');
    const overflowingElements = Array.from(main?.querySelectorAll<HTMLElement>('*') ?? [])
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        if (
          rect.width === 0 ||
          getComputedStyle(element).visibility === 'hidden' ||
          rect.right <= viewportWidth + 1
        ) {
          return false;
        }

        for (let parent = element.parentElement; parent && parent !== main; parent = parent.parentElement) {
          const overflowX = getComputedStyle(parent).overflowX;
          if (overflowX === 'auto' || overflowX === 'scroll') return false;
        }
        return true;
      })
      .slice(0, 5)
      .map((element) => ({
        tag: element.tagName,
        className: element.className,
        text: element.textContent?.trim().slice(0, 60),
        right: Math.round(element.getBoundingClientRect().right),
      }));

    return {
      viewportWidth,
      documentWidth: document.documentElement.scrollWidth,
      bodyWidth: document.body.scrollWidth,
      mainWidth: main?.scrollWidth ?? 0,
      mainClientWidth: main?.clientWidth ?? 0,
      overflowingElements,
    };
  });

  expect(dimensions.documentWidth, JSON.stringify(dimensions)).toBeLessThanOrEqual(
    dimensions.viewportWidth,
  );
  expect(dimensions.bodyWidth, JSON.stringify(dimensions)).toBeLessThanOrEqual(
    dimensions.viewportWidth,
  );
  expect(dimensions.mainWidth, JSON.stringify(dimensions)).toBeLessThanOrEqual(
    dimensions.mainClientWidth,
  );
  expect(dimensions.overflowingElements, JSON.stringify(dimensions)).toEqual([]);
}

for (const width of viewportWidths) {
  test(`основные экраны не переполняют ширину ${width} CSS px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });

    const routes = [
      '/#/welcome',
      '/#/schedule',
      '/#/import',
      '/#/ai',
      '/#/format',
      '/#/about',
      '/#/login',
      '/#/account',
      '/#/account/ai',
      '/#/settings',
      '/#/settings?section=backup',
    ];

    for (const route of routes) {
      await page.goto(route);
      await expect(page.locator('main h1').first()).toBeVisible();
      await expectNoHorizontalOverflow(page);
    }

    await page.goto('/#/import');
    await page.getByRole('textbox', { name: 'JSON курса' }).fill(
      JSON.stringify({
        schema: 'course-blueprint/v1',
        title:
          'Железнодорожный транспорт: устройство инфраструктуры, организация перевозок и правила безопасности',
        goal:
          'Подробный курс о том, как устроена железная дорога и как безопасно организовать движение поездов.',
        modules: [
          {
            title: 'Этап 1. Железная дорога как транспортная система',
            description:
              'Студент сможет объяснить, из каких элементов состоит железная дорога, различать категории поездов и безопасно ориентироваться на схеме учебного полигона.',
            lessons: [
              {
                title: 'Устройство железнодорожного пути и раздельных пунктов',
                type: 'reading',
                estimated_minutes: 30,
                content: 'Материал урока.',
              },
            ],
          },
        ],
      }),
    );
    await page.getByRole('button', { name: 'Импортировать курс' }).click();
    await expect(page.getByRole('heading', { name: 'Курс готов' })).toBeVisible();
    await expect(
      page.getByRole('heading', {
        name: 'Железнодорожный транспорт: устройство инфраструктуры, организация перевозок и правила безопасности',
      }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await page.getByRole('button', { name: 'Посмотреть курс' }).click();
    await expect(
      page.getByRole('heading', { name: 'Этап 1. Железная дорога как транспортная система' }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: /Устройство железнодорожного пути и раздельных пунктов/ }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);

    const courseId = new URL(page.url()).hash.match(/^#\/course\/([^/]+)$/)?.[1];
    expect(courseId).toBeTruthy();

    const courseScreens = [
      `/#/course/${courseId}`,
      `/#/course/${courseId}/ready`,
      `/#/course/${courseId}/lesson/0/0`,
      '/#/schedule',
      '/#/',
    ];
    for (const route of courseScreens) {
      await page.goto(route);
      await expect(page.locator('main h1').first()).toBeVisible();
      await expectNoHorizontalOverflow(page);
    }
  });
}
