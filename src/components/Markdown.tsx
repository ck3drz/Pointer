import { useEffect, useMemo, useRef, type MouseEvent } from 'react';
import 'katex/dist/katex.min.css';
import { copyText } from '../lib/download';
import { renderMarkdown } from '../lib/markdown';

interface MarkdownProps {
  source: string;
  className?: string;
}

export function Markdown({ source, className = '' }: MarkdownProps) {
  const html = useMemo(() => renderMarkdown(source), [source]);
  const rootRef = useRef<HTMLDivElement>(null);
  const timersRef = useRef(new Map<HTMLButtonElement, number>());

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  async function handleClick(event: MouseEvent<HTMLDivElement>) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>('button[data-code-copy]');
    if (!button || !rootRef.current?.contains(button)) return;

    const code = button.closest('.code-block')?.querySelector('pre')?.textContent ?? '';
    if (!code) return;
    const copied = await copyText(code);
    const label = copied ? 'Скопировано' : 'Не удалось скопировать';
    button.dataset.state = copied ? 'copied' : 'failed';
    button.setAttribute('aria-label', label);
    button.title = label;

    const previous = timersRef.current.get(button);
    if (previous !== undefined) window.clearTimeout(previous);
    const timer = window.setTimeout(() => {
      delete button.dataset.state;
      button.setAttribute('aria-label', 'Скопировать код');
      button.title = 'Скопировать код';
      timersRef.current.delete(button);
    }, 2200);
    timersRef.current.set(button, timer);
  }

  return (
    <div
      ref={rootRef}
      className={`course-prose ${className}`}
      onClick={handleClick}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
