import { useMemo } from 'react';
import { CopyButton } from '../components/CopyButton';
import { PromptCard } from '../components/PromptCard';
import { createDemoCourse } from '../data/demo';
import { courseToJson } from '../lib/export';
import { downloadText } from '../lib/download';
import { LESSON_TYPES, TYPE_HINT, TYPE_LABEL, TYPE_STYLE } from '../lib/lessonTypes';
import {
  ArrowLeftIcon,
  CheckIcon,
  DownloadIcon,
  CodeIcon,
} from '../components/Icons';

const SAMPLE = `{
  "schema": "course-blueprint/v1",
  "title": "Python за 4 недели",
  "goal": "Научиться писать простые скрипты",
  "audience": "Новичок без опыта",
  "duration": "4 недели · 2 часа в неделю",
  "modules": [
    {
      "title": "Неделя 1. Основы",
      "description": "Переменные, типы и первый запуск",
      "lessons": [
        {
          "title": "Переменные и типы",
          "type": "reading",
          "estimated_minutes": 30,
          "skills": ["Создавать переменные и выбирать типы данных"],
          "content": "## Что такое переменная\\n\\nПеременная — это имя...",
          "resources": [
            { "title": "Документация Python", "url": "https://docs.python.org/" }
          ]
        }
      ]
    }
  ]
}`;

const ROOT_FIELDS = [
  { name: 'schema', type: 'string', required: true, note: 'Всегда course-blueprint/v1 — по нему определяется версия формата.' },
  { name: 'title', type: 'string', required: true, note: 'Название курса, до 160 символов.' },
  { name: 'goal', type: 'string', required: false, note: 'Результат: что человек будет уметь после курса.' },
  { name: 'audience', type: 'string', required: false, note: 'Для кого курс: уровень, роль, контекст.' },
  { name: 'duration', type: 'string', required: false, note: 'Срок и нагрузка в свободной форме.' },
  { name: 'modules', type: 'array', required: true, note: 'От 1 до 50 модулей, у каждого — хотя бы один урок. Всего до 300 уроков и 1 000 000 символов содержания.' },
];

const LESSON_FIELDS = [
  { name: 'title', type: 'string', required: true, note: 'Название урока, до 200 символов.' },
  { name: 'type', type: 'enum', required: true, note: 'Одно из шести значений — см. ниже.' },
  { name: 'estimated_minutes', type: 'integer', required: true, note: 'Целое число минут, от 1 до 600.' },
  { name: 'skills', type: 'array', required: false, note: '1–3 коротких результата: что человек сможет после урока. До 10 строк, каждая до 300 символов; используются в уведомлениях и экспорте.' },
  { name: 'content', type: 'string', required: false, note: 'Самодостаточный Markdown-конспект на 1500–3500 символов: объяснение, примеры, ошибки. Формулы — в LaTeX: \\(...\\) или $...$, блочные \\[...\\] или $$...$$.' },
  { name: 'quiz', type: 'object', required: false, note: 'Тест: pass_score и questions[{ prompt, options, correct, explanation }].' },
  { name: 'resources', type: 'array', required: false, note: 'До 20 ссылок вида { title, url }. Только http(s), адрес до 2048 символов.' },
];

export function FormatView() {
  const demoJson = useMemo(() => courseToJson(createDemoCourse()), []);

  return (
    <div className="mx-auto max-w-4xl px-5 py-10 sm:px-8">
      <a
        href="#/"
        className="inline-flex items-center gap-1.5 text-xs text-muted transition hover:text-ink"
      >
        <ArrowLeftIcon className="h-3.5 w-3.5" />
        Все курсы
      </a>

      <p className="mt-6 flex items-center gap-2 text-[10px] text-muted">
        <span className="h-1.5 w-1.5 rounded-full bg-accent" />
        Открытый формат
      </p>
      <h1 className="mt-3 break-words font-display text-4xl leading-none tracking-tight sm:text-5xl">Course Blueprint</h1>
      <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted">
        Один JSON-файл описывает курс целиком: модули, уроки, материалы и длительность. Его может
        сгенерировать любая нейросеть, а прочитать — любая платформа. Никакого lock-in.
      </p>

      <div className="mt-6 flex flex-wrap gap-3">
        <a
          href="./schema/course-blueprint-v1.json"
          download
          className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium transition hover:border-accent/40 hover:bg-accent-soft/50"
        >
          <DownloadIcon className="h-4 w-4" />
          JSON Schema
        </a>
        <button
          type="button"
          onClick={() => downloadText('demo-python-4-weeks.course.json', demoJson, 'application/json')}
          className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium transition hover:border-accent/40 hover:bg-accent-soft/50"
        >
          <DownloadIcon className="h-4 w-4" />
          Пример курса
        </button>
        <CopyButton text={SAMPLE} label="Скопировать пример" className="px-4 py-2" />
      </div>

      <section className="mt-12">
        <h2 className="font-display text-2xl tracking-tight">Зачем ещё один формат</h2>
        <div className="mt-3 space-y-3 text-sm leading-relaxed text-muted">
          <p>
            Ответ нейросети — это текст в чате: его трудно проверить, невозможно обновить и легко
            потерять. PDF и Notion-страница выглядят аккуратно, но не дают структуры: по ним нельзя
            посчитать прогресс, открыть конкретный урок или пересобрать план.
          </p>
          <p>
            Course Blueprint — это контракт. Модель обязуется вернуть данные, платформа проверяет их и
            рендерит. Если завтра появится другая нейросеть или другой сервис, файл останется
            совместимым: поле <code className="rounded bg-paper px-1.5 py-0.5 font-mono text-[12px]">schema</code>{' '}
            фиксирует версию.
          </p>
        </div>
      </section>

      <section className="mt-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-2xl tracking-tight">Минимальный файл</h2>
          <CopyButton text={SAMPLE} />
        </div>
        <div className="mt-4 overflow-hidden rounded-xl bg-[#111111]">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-2 text-[10px] text-[#f2f2f2]/60">
            <span>course.json</span>
            <span>JSON</span>
          </div>
          <pre className="overflow-x-auto p-4 text-[12px] leading-relaxed text-[#f2f2f2]">
            <code>{SAMPLE}</code>
          </pre>
        </div>
      </section>

      <section className="mt-12">
        <h2 className="font-display text-2xl tracking-tight">Поля</h2>

        <h3 className="mt-5 text-[10px] text-muted">Корень</h3>
        <dl className="mt-2 divide-y divide-line rounded-xl border border-line bg-surface">
          {ROOT_FIELDS.map((field) => (
            <div key={field.name} className="grid gap-1 px-4 py-3 sm:grid-cols-[10rem_1fr] sm:gap-4">
              <dt className="font-mono text-[12px] text-ink">
                {field.name}
                {field.required && <span className="ml-1.5 text-danger">*</span>}
                <span className="mt-0.5 block font-sans text-[10px] text-muted">{field.type}</span>
              </dt>
              <dd className="text-xs leading-relaxed text-muted">{field.note}</dd>
            </div>
          ))}
        </dl>

        <h3 className="mt-6 text-[10px] text-muted">Урок</h3>
        <dl className="mt-2 divide-y divide-line rounded-xl border border-line bg-surface">
          {LESSON_FIELDS.map((field) => (
            <div key={field.name} className="grid gap-1 px-4 py-3 sm:grid-cols-[10rem_1fr] sm:gap-4">
              <dt className="font-mono text-[12px] text-ink">
                {field.name}
                {field.required && <span className="ml-1.5 text-danger">*</span>}
                <span className="mt-0.5 block font-sans text-[10px] text-muted">{field.type}</span>
              </dt>
              <dd className="text-xs leading-relaxed text-muted">{field.note}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="mt-12">
        <h2 className="font-display text-2xl tracking-tight">Типы уроков</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {LESSON_TYPES.map((type) => (
            <div key={type} className="rounded-xl border border-line bg-surface p-4">
              <div className="flex items-center gap-2">
                <span className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${TYPE_STYLE[type]}`}>
                  {TYPE_LABEL[type]}
                </span>
                <code className="font-mono text-[10px] text-muted">{type}</code>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-muted">{TYPE_HINT[type]}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-12 rounded-xl border border-line bg-surface p-6">
        <h2 className="font-display text-2xl tracking-tight">Правила импорта</h2>
        <ul className="mt-4 space-y-3">
          {[
            'Версия схемы обязательна: без неё платформа не знает, как читать файл.',
            'Мягкий разбор: снимаем BOM, markdown-обёртку и текст вокруг JSON, правим кавычки и лишние запятые.',
            'Ошибки показываются с путём до поля: modules[0].lessons[1].type — так проще починить файл.',
            'Материал живёт в курсе: content должен объяснять тему сам, а ссылки — только дополнять.',
            'Тест необязателен: pass_score по умолчанию 80, у вопроса от 2 до 6 вариантов и один correct.',
            'Неизвестные поля игнорируются, поэтому формат можно расширять без ломки старых файлов.',
            'Заметки и свои блоки — личные материалы: в JSON они не выгружаются, но попадают в Markdown.',
            'Экспорт возвращает только поля схемы — без внутренних идентификаторов и служебных данных.',
          ].map((rule) => (
            <li key={rule} className="flex gap-2.5 text-sm leading-relaxed text-muted">
              <CheckIcon className="mt-1 h-4 w-4 shrink-0 text-accent" />
              <span>{rule}</span>
            </li>
          ))}
        </ul>
      </section>

      <div className="mt-12">
        <PromptCard />
      </div>

      <section className="mt-10 rounded-xl border border-line bg-paper/60 p-5">
        <h2 className="flex items-center gap-2 font-display text-lg">
          <CodeIcon className="h-4 w-4 text-muted" />
          Для разработчиков
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-muted">
          Схема лежит в{' '}
          <a href="./schema/course-blueprint-v1.json" className="text-accent underline underline-offset-2">
            schema/course-blueprint-v1.json
          </a>{' '}
          и совместима с JSON Schema draft 2020-12. Валидатор приложения строже формата: он проверяет
          лимиты, типы уроков и http(s)-ссылки. Пример курса можно скачать выше — он проходит проверку
          и используется как демо.
        </p>
      </section>
    </div>
  );
}

