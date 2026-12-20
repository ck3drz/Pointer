// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderInlineMarkdown, renderMarkdown } from './markdown';

describe('renderMarkdown: формулы', () => {
  it('рендерит inline-формулу в $...$', () => {
    const html = renderMarkdown('Формула $a^2 + b^2 = c^2$ верна.');
    expect(html).toContain('class="katex"');
    expect(html).toContain('katex-mathml');
    expect(html).toContain('<semantics>');
    expect(html).toContain('<annotation encoding="application/x-tex">a^2 + b^2 = c^2</annotation>');
    expect(html).toContain('katex-html');
    expect(html).toContain('style="');
    expect(html).not.toContain('$a^2');
  });

  it('рендерит \\(...\\), \\[...\\] и блочный $$...$$', () => {
    const inline = renderMarkdown('Корень \\(\\sqrt{x}\\) и дробь.');
    expect(inline).toContain('class="katex"');
    expect(inline).not.toContain('katex-display');
    expect(inline).toContain('<path');

    const display = renderMarkdown('\\[\n\\frac{1}{2}\n\\]');
    expect(display).toContain('katex-display');

    const dollarBlock = renderMarkdown('$$\nx^2\n$$');
    expect(dollarBlock).toContain('katex-display');
  });

  it('не превращает цены вроде $5 и $10 в формулы', () => {
    const html = renderMarkdown('Цена $5 и $10 за штуку, итого $15.');
    expect(html).toContain('$5');
    expect(html).toContain('$10');
    expect(html).toContain('$15');
    expect(html).not.toContain('class="katex"');
  });

  it('оставляет цены текстом, даже если рядом есть формула', () => {
    const html = renderMarkdown(
      'Цена $5, а формула $x^2$ важна; от $10 до $20 — тоже.',
    );
    expect(html).toContain('$5');
    expect(html).toContain('$10');
    expect(html).toContain('$20');
    expect(html).toContain('class="katex"');
    expect(html).not.toContain('katex-error');
    expect(html).toContain('важна');
  });

  it('рендерит формулы в скобках, кавычках и перед точкой с запятой', () => {
    for (const markdown of [
      'Формула ($x^2$) важна.',
      'Формула «$x^2$» важна.',
      'Формула $x^2$; далее текст.',
    ]) {
      const html = renderMarkdown(markdown);
      expect(html).toContain('class="katex"');
      expect(html).not.toContain('$x^2$');
    }
  });

  it('рендерит инлайн-разметку теста без абзаца и санитизирует HTML', () => {
    const html = renderInlineMarkdown('Чему равно $x^2$? <img src=x onerror=alert(1)>');
    expect(html).toContain('class="katex"');
    expect(html).not.toContain('<p>');
    expect(html).not.toContain('onerror');
  });

  it('добавляет кнопку копирования к блокам кода, но не к inline-коду', () => {
    const block = renderMarkdown('```js\nconst answer = 42;\n```');
    expect(block).toContain('class="code-block"');
    expect(block).toContain('data-code-copy="true"');
    expect(block).toContain('aria-label="Скопировать код"');
    expect(block).toContain('code-copy-glyph');
    expect(block).toContain('code-copy-done');
    expect(block).toContain('const answer = 42;');

    const inline = renderMarkdown('Код `const answer = 42;` без блока.');
    expect(inline).not.toContain('code-block');
    expect(inline).not.toContain('data-code-copy');
  });

  it('не трогает формулы в inline-коде и блоках кода', () => {
    const inline = renderMarkdown('Код `$x^2$` и `\\(y\\)` без формул.');
    expect(inline).not.toContain('class="katex"');
    expect(inline).toContain('$x^2$');
    expect(inline).toContain('\\(y\\)');

    const block = renderMarkdown('```tex\n$E = mc^2$\n\\[x\\]\n```');
    expect(block).not.toContain('class="katex"');
    expect(block).toContain('$E = mc^2$');
  });

  it('не падает на синтаксической ошибке KaTeX', () => {
    const html = renderMarkdown('Сломанная формула $\\frac{1}$ и текст.');
    expect(html).toContain('katex');
    expect(html).toContain('и текст');
  });

  it('экранирует XSS и не доверяет \\href', () => {
    const html = renderMarkdown(
      '$\\href{javascript:alert(1)}{клик}$ <script>alert(2)</script> <img src=x onerror=alert(1)> [ссылка](https://example.com)',
    );
    expect(html).not.toContain('<script');
    expect(html).not.toContain('onerror');
    expect(html).not.toMatch(/<a\b[^>]*javascript:/i);
    const links = html.match(/<a\b[^>]*>/g) ?? [];
    expect(links).toHaveLength(1);
    expect(links[0]).toContain('href="https://example.com"');
    expect(links[0]).toContain('target="_blank"');
    expect(links[0]).toContain('rel="noopener noreferrer"');
  });

  it('оставляет внутренние hash-ссылки в приложении, а внешние открывает в новой вкладке', () => {
    const html = renderMarkdown('[урок](#/course/abc/lesson/0/0) и [сайт](https://example.com)');
    const links = html.match(/<a\b[^>]*>/g) ?? [];
    expect(links).toHaveLength(2);
    expect(links[0]).toContain('href="#/course/abc/lesson/0/0"');
    expect(links[0]).not.toContain('target="_blank"');
    expect(links[1]).toContain('href="https://example.com"');
    expect(links[1]).toContain('target="_blank"');
    expect(links[1]).toContain('rel="noopener noreferrer"');
  });

  it('не застревает на длинном тексте с множеством знаков $', () => {
    const prices = 'Цена $5, '.repeat(4_000);
    const dollars = '$'.repeat(10_000);
    const html = renderMarkdown(`${prices}\n\n${dollars}\n\nФормула $x^2$.`);
    expect(html).toContain('$5');
    expect(html).toContain('class="katex"');
    expect(html).not.toContain('katex-error');
  });
});
