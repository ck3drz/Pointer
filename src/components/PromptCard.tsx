import { useState } from 'react';
import {
  buildFullCoursePrompt,
  buildSkeletonPrompt,
  type SkeletonPromptInput,
} from '../lib/prompt';
import { CopyButton } from './CopyButton';

type PromptTab = 'skeleton' | 'full';

export function PromptCard({
  input,
  showCopy = true,
}: {
  input?: SkeletonPromptInput;
  showCopy?: boolean;
}) {
  const [tab, setTab] = useState<PromptTab>('skeleton');
  const text =
    tab === 'skeleton'
      ? buildSkeletonPrompt(input ?? { topic: '' })
      : buildFullCoursePrompt(input ?? { topic: '' });

  return (
    <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl">Промпт для нейросети</h2>
          <p className="mt-1 text-sm text-muted">
            {tab === 'skeleton'
              ? 'Сначала каркас — так вы не тратите лимиты на весь курс сразу.'
              : 'Полный курс одним файлом: подходит, когда лимитов достаточно.'}
          </p>
        </div>
        {showCopy && <CopyButton text={text} label="Скопировать промпт" />}
      </div>

      <div className="mt-4 inline-flex rounded-full border border-line bg-paper/60 p-1">
        <button
          type="button"
          onClick={() => setTab('skeleton')}
          className={[
            'rounded-full px-3 py-1.5 text-xs font-medium transition',
            tab === 'skeleton' ? 'bg-accent text-on-accent' : 'text-muted hover:text-ink',
          ].join(' ')}
        >
          Каркас
        </button>
        <button
          type="button"
          onClick={() => setTab('full')}
          className={[
            'rounded-full px-3 py-1.5 text-xs font-medium transition',
            tab === 'full' ? 'bg-accent text-on-accent' : 'text-muted hover:text-ink',
          ].join(' ')}
        >
          Весь курс
        </button>
      </div>

      <pre className="mt-4 max-h-72 overflow-auto rounded-xl bg-[#111111] p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-[#f2f2f2]">
        {text}
      </pre>

      <p className="mt-3 text-xs leading-relaxed text-muted">
        {tab === 'skeleton'
          ? 'После импорта откройте урок и нажмите «Скопировать промпт урока» — материал соберётся по одному фрагменту.'
          : 'Модель вернёт JSON. Если она добавит пояснения или обернёт ответ в блок кода — поинтер уберёт обёртку сам.'}
      </p>
    </section>
  );
}
