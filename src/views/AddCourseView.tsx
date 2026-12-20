import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { CourseBlueprint } from '../types';
import { createDemoCourse } from '../data/demo';
import { courseToJson } from '../lib/export';
import { loadCourseDescription, saveCourseDescription } from '../lib/aiDraft';
import { buildFullCoursePrompt, buildSkeletonPrompt, type SkeletonPromptInput } from '../lib/prompt';
import { CourseDescriptionForm } from '../components/CourseDescriptionForm';
import { CopyButton } from '../components/CopyButton';
import { ImportPanel } from '../components/ImportPanel';
import { PromptCard, type PromptTab } from '../components/PromptCard';
import { AiGenerateView } from './AiGenerateView';
import { ArrowLeftIcon } from '../components/Icons';

export type AddCourseMode = 'manual' | 'ai';

const MODES: { value: AddCourseMode; label: string; hint: string }[] = [
  { value: 'manual', label: 'Вручную', hint: 'Скопируйте промпт в любой чат и вставьте ответ' },
  { value: 'ai', label: 'AI-генерация', hint: 'Курс собирает выбранный провайдер по вашему ключу' },
];

const DEFAULT_DESCRIPTION: SkeletonPromptInput = {
  topic: '',
  audience: 'Новичок без опыта',
  goal: '',
  duration: '4 недели',
  hoursPerWeek: '2–3 часа',
};

function modeHash(mode: AddCourseMode): string {
  return mode === 'ai' ? '#/ai' : '#/import';
}

/** Единый экран добавления курса: переключатель режима, поле вставки и промпт, либо AI-генерация. */
export function AddCourseView({
  initialMode = 'manual',
  onImport,
}: {
  initialMode?: AddCourseMode;
  onImport: (course: CourseBlueprint) => void;
}) {
  const [mode, setMode] = useState<AddCourseMode>(initialMode);
  const [promptTab, setPromptTab] = useState<PromptTab>('skeleton');
  const [courseDescription, setCourseDescription] = useState<SkeletonPromptInput>(
    () => loadCourseDescription() ?? DEFAULT_DESCRIPTION,
  );
  const modeRefs = useRef<Record<AddCourseMode, HTMLButtonElement | null>>({
    manual: null,
    ai: null,
  });
  const demoJson = useMemo(() => courseToJson(createDemoCourse()), []);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    saveCourseDescription(courseDescription);
  }, [courseDescription]);

  function selectMode(next: AddCourseMode, focus = false) {
    if (next !== mode) {
      setMode(next);
      const nextHash = modeHash(next);
      if (window.location.hash !== nextHash) window.location.hash = nextHash;
    }
    if (focus) modeRefs.current[next]?.focus();
  }

  function handleModeKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const order: AddCourseMode[] = ['manual', 'ai'];
    const currentIndex = order.indexOf(mode);
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (currentIndex + 1) % order.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (currentIndex - 1 + order.length) % order.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = order.length - 1;
    }
    if (nextIndex === null) return;
    event.preventDefault();
    selectMode(order[nextIndex], true);
  }

  const promptText =
    promptTab === 'skeleton'
      ? buildSkeletonPrompt(courseDescription)
      : buildFullCoursePrompt(courseDescription);

  return (
    <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
      <a
        href="#/"
        className="inline-flex items-center gap-1.5 text-xs text-muted transition hover:text-ink"
      >
        <ArrowLeftIcon className="h-3.5 w-3.5" />
        Все курсы
      </a>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl tracking-tight sm:text-5xl">Добавить курс</h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">
            {MODES.find((item) => item.value === mode)?.hint}. Файл проверяется по схеме и не
            отправляется никуда, кроме выбранного AI-провайдера в режиме генерации.
          </p>
        </div>

        <div
          role="radiogroup"
          aria-label="Режим добавления курса"
          onKeyDown={handleModeKeyDown}
          className="inline-flex rounded-full border border-line bg-surface p-1 text-sm"
        >
          {MODES.map((item) => {
            const active = item.value === mode;
            return (
              <button
                key={item.value}
                ref={(node) => {
                  modeRefs.current[item.value] = node;
                }}
                type="button"
                role="radio"
                aria-checked={active}
                tabIndex={active ? 0 : -1}
                onClick={() => selectMode(item.value)}
                className={`rounded-full px-4 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  active ? 'bg-accent text-on-accent' : 'text-muted hover:text-ink'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {mode === 'manual' ? (
        <div className="mt-8 grid items-start gap-6 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="space-y-5">
            <CourseDescriptionForm
              value={courseDescription}
              onChange={setCourseDescription}
              action={
                <CopyButton
                  text={promptText}
                  label="Скопировать промпт"
                  disabled={!courseDescription.topic.trim()}
                  variant="primary"
                  className="w-full justify-center"
                />
              }
            />
            <ImportPanel demoJson={demoJson} onImport={onImport} />
          </div>
          <div className="space-y-5">
            <PromptCard
              input={courseDescription}
              showCopy={false}
              tab={promptTab}
              onTabChange={setPromptTab}
            />
          </div>
        </div>
      ) : (
        <AiGenerateView
          onImport={onImport}
          embedded
          courseDescription={courseDescription}
          onCourseDescriptionChange={setCourseDescription}
        />
      )}
    </div>
  );
}
