import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { BookIcon, ChevronDownIcon, SparkIcon, UploadIcon } from './Icons';

interface AddCourseMenuProps {
  onOpenDemo: () => void;
  variant?: 'primary' | 'secondary' | 'link';
  className?: string;
}

function buttonClass(variant: NonNullable<AddCourseMenuProps['variant']>): string {
  if (variant === 'link') {
    return 'inline-flex min-h-11 items-center gap-1 rounded-lg text-sm font-medium text-accent transition hover:text-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40';
  }
  if (variant === 'secondary') {
    return 'inline-flex min-h-11 items-center gap-2 rounded-lg border border-line bg-surface px-4 py-2.5 text-sm font-medium text-ink transition hover:border-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40';
  }
  return 'inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-on-accent transition hover:bg-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2';
}

export function AddCourseMenu({ onOpenDemo, variant = 'primary', className = '' }: AddCourseMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const itemsRef = useRef<Array<HTMLElement | null>>([]);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  function close(returnFocus = false) {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  }

  function focusItem(index: number) {
    const count = itemsRef.current.length;
    if (count === 0) return;
    itemsRef.current[(index + count) % count]?.focus();
  }

  function onMenuKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const current = itemsRef.current.findIndex((item) => item === document.activeElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusItem(current + 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      focusItem(current - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusItem(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusItem(itemsRef.current.length - 1);
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  }

  function onButtonKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      window.requestAnimationFrame(() => focusItem(0));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      window.requestAnimationFrame(() => focusItem(itemsRef.current.length - 1));
    }
  }

  const itemClass =
    'flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-ink transition hover:bg-paper focus-visible:outline-none focus-visible:bg-paper focus-visible:ring-2 focus-visible:ring-accent/40';

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        onKeyDown={onButtonKeyDown}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        className={buttonClass(variant)}
      >
        {variant === 'link' ? '+ Добавить курс' : 'Добавить курс'}
        <ChevronDownIcon className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="Добавить курс"
          onKeyDown={onMenuKeyDown}
          className="absolute right-0 z-50 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-surface p-1.5 shadow-[0_12px_32px_-16px_rgba(17,17,17,0.35)]"
        >
          <a
            ref={(element) => {
              itemsRef.current[0] = element;
            }}
            role="menuitem"
            href="#/import"
            onClick={() => close()}
            className={itemClass}
          >
            <UploadIcon className="h-4 w-4 shrink-0 text-accent" />
            <span className="min-w-0">
              <span className="block font-medium">Импортировать JSON</span>
              <span className="block text-[11px] leading-snug text-muted">
                Вставить или загрузить курс по схеме
              </span>
            </span>
          </a>
          <a
            ref={(element) => {
              itemsRef.current[1] = element;
            }}
            role="menuitem"
            href="#/ai"
            onClick={() => close()}
            className={itemClass}
          >
            <SparkIcon className="h-4 w-4 shrink-0 text-accent" />
            <span className="min-w-0">
              <span className="block font-medium">Создать с помощью AI</span>
              <span className="block text-[11px] leading-snug text-muted">
                Собрать структуру курса по теме
              </span>
            </span>
          </a>
          <button
            ref={(element) => {
              itemsRef.current[2] = element;
            }}
            type="button"
            role="menuitem"
            onClick={() => {
              close();
              onOpenDemo();
            }}
            className={itemClass}
          >
            <BookIcon className="h-4 w-4 shrink-0 text-accent" />
            <span className="min-w-0">
              <span className="block font-medium">Открыть демо</span>
              <span className="block text-[11px] leading-snug text-muted">
                Посмотреть готовый курс «Python за 4 недели»
              </span>
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
