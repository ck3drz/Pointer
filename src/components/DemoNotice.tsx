export function DemoNotice({ onReset }: { onReset?: () => void }) {
  return (
    <aside
      role="note"
      aria-label="Демо-режим"
      className="rounded-xl border border-accent/25 bg-accent-soft/35 px-4 py-3 text-xs leading-relaxed text-ink"
    >
      <p className="font-medium">Вы находитесь в демо-режиме</p>
      <p className="mt-0.5 text-muted">Изменения не повлияют на ваши реальные курсы.</p>
      {onReset && (
        <button
          type="button"
          onClick={onReset}
          className="mt-2 inline-flex min-h-11 items-center rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink transition hover:border-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          Сбросить демо
        </button>
      )}
    </aside>
  );
}
