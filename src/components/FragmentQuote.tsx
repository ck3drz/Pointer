import { CloseIcon } from './Icons';
import { quotePreview, type AssistantSelection } from '../lib/assistant';

/** Цитата фрагмента урока в том же стиле, что и цитирование в чате с AI. */
export function FragmentQuote({
  selection,
  lessonTitle,
  number,
  onJump,
  onClear,
  className = '',
}: {
  selection: AssistantSelection;
  lessonTitle: string;
  number?: number;
  onJump?: (selection: AssistantSelection) => void;
  onClear?: () => void;
  className?: string;
}) {
  const content = (
    <>
      <span className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium leading-tight text-accent">
        <span>Фрагмент урока · {lessonTitle}</span>
        {number !== undefined && (
          <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[10px] tabular-nums text-accent">
            [{number}]
          </span>
        )}
      </span>
      <span className="mt-0.5 block truncate text-[13px] leading-snug text-ink">
        {quotePreview(selection.selectedText)}
      </span>
    </>
  );

  return (
    <div
      className={`flex items-stretch gap-2 rounded-lg border-l-2 border-accent bg-paper py-1.5 pl-2.5 pr-1 ${className}`}
    >
      {onJump ? (
        <button
          type="button"
          onClick={() => onJump(selection)}
          title="Перейти к фрагменту в уроке"
          className="min-w-0 flex-1 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
        >
          {content}
        </button>
      ) : (
        <div className="min-w-0 flex-1">{content}</div>
      )}
      {onClear && (
        <button
          type="button"
          onClick={onClear}
          aria-label="Убрать выделение"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center self-center rounded-md text-muted transition hover:bg-accent-soft hover:text-ink"
        >
          <CloseIcon className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
