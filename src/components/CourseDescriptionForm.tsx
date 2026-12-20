import type { ReactNode, Ref } from 'react';
import type { SkeletonPromptInput } from '../lib/prompt';

interface CourseDescriptionFormProps {
  value: SkeletonPromptInput;
  onChange: (value: SkeletonPromptInput) => void;
  action: ReactNode;
  topicRef?: Ref<HTMLTextAreaElement>;
  disabled?: boolean;
  className?: string;
}

export function CourseDescriptionForm({
  value,
  onChange,
  action,
  topicRef,
  disabled = false,
  className = '',
}: CourseDescriptionFormProps) {
  return (
    <section className={`rounded-xl border border-line bg-surface p-5 sm:p-6 ${className}`}>
      <h2 className="font-display text-xl">Что за курс</h2>
      <p className="mt-1 text-xs leading-relaxed text-muted">
        Чем конкретнее тема, тем лучше план. Остальные поля можно оставить по умолчанию.
      </p>

      <label className="mt-4 block">
        <span className="text-[11px] text-muted">Тема</span>
        <textarea
          ref={topicRef}
          value={value.topic}
          onChange={(event) => onChange({ ...value, topic: event.target.value })}
          rows={3}
          disabled={disabled}
          placeholder="Например: Python для анализа данных с нуля"
          className="mt-1.5 w-full resize-y rounded-xl border border-line bg-paper/60 px-3 py-2.5 text-sm leading-relaxed text-ink placeholder:text-muted/60 focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/15"
        />
      </label>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="text-[11px] text-muted">Аудитория</span>
          <input
            type="text"
            value={value.audience ?? ''}
            onChange={(event) => onChange({ ...value, audience: event.target.value })}
            disabled={disabled}
            className="mt-1.5 w-full rounded-xl border border-line bg-paper/60 px-3 py-2 text-sm text-ink focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/15"
          />
        </label>
        <label className="block">
          <span className="text-[11px] text-muted">Результат обучения</span>
          <input
            type="text"
            value={value.goal ?? ''}
            onChange={(event) => onChange({ ...value, goal: event.target.value })}
            disabled={disabled}
            placeholder="Например: писать скрипты для отчётов"
            className="mt-1.5 w-full rounded-xl border border-line bg-paper/60 px-3 py-2 text-sm text-ink placeholder:text-muted/60 focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/15"
          />
        </label>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="text-[11px] text-muted">Срок</span>
          <input
            type="text"
            value={value.duration ?? ''}
            onChange={(event) => onChange({ ...value, duration: event.target.value })}
            disabled={disabled}
            placeholder="Например: 4 недели"
            className="mt-1.5 w-full rounded-xl border border-line bg-paper/60 px-3 py-2 text-sm text-ink placeholder:text-muted/60 focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/15 disabled:opacity-60"
          />
        </label>
        <label className="block">
          <span className="text-[11px] text-muted">Сколько времени в неделю</span>
          <input
            type="text"
            value={value.hoursPerWeek ?? ''}
            onChange={(event) => onChange({ ...value, hoursPerWeek: event.target.value })}
            disabled={disabled}
            placeholder="Например: 2–3 часа"
            className="mt-1.5 w-full rounded-xl border border-line bg-paper/60 px-3 py-2 text-sm text-ink placeholder:text-muted/60 focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/15 disabled:opacity-60"
          />
        </label>
      </div>

      <div className="mt-4">{action}</div>
      {!value.topic.trim() && (
        <p className="mt-2 text-[11px] leading-relaxed text-muted">
          Сначала укажите тему — без неё основное действие недоступно.
        </p>
      )}
    </section>
  );
}
