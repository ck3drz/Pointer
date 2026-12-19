import { ProgressRing } from '../components/Progress';
import { AddCourseMenu } from '../components/AddCourseMenu';
import { CheckIcon, ClockIcon, SparkIcon } from '../components/Icons';

const STEPS = [
  {
    title: 'Скопируйте промпт',
    text: 'Выберите каркас или весь курс: промпт просит нейросеть вернуть только JSON по открытой схеме.',
  },
  {
    title: 'Вставьте ответ',
    text: 'поинтер проверит структуру, покажет ошибки по полям и мягко поправит типичные поломки.',
  },
  {
    title: 'Учитесь по плану',
    text: 'Материал можно собирать по одному уроку, а прогресс, тесты и заметки хранятся в браузере.',
  },
];

function HeroPreview() {
  const lessons = [
    { title: 'Как работает Python', done: true, minutes: 25 },
    { title: 'Переменные и типы', done: true, minutes: 30 },
    { title: 'Циклы for и while', done: false, minutes: 35 },
  ];

  return (
    <div className="relative mx-auto hidden w-full min-w-0 max-w-md sm:block" aria-hidden="true">
      <div className="absolute -inset-8 rounded-[2.5rem] bg-accent-soft/70 blur-2xl" />
      <div className="relative -rotate-1 rounded-xl border border-line bg-surface p-5">
        <div className="flex items-center justify-between text-[10px] text-muted">
          <span>Пример курса</span>
          <span>4 недели</span>
        </div>
        <h3 className="mt-2 font-display text-[1.7rem] leading-tight tracking-tight">Python за 4 недели</h3>

        <div className="mt-4 flex items-center gap-4">
          <ProgressRing percent={38} size={72} stroke={6} />
          <div className="text-xs leading-relaxed text-muted">
            <p className="font-medium text-ink">Следующий шаг</p>
            <p>Циклы for и while</p>
            <p>35 мин · чтение</p>
          </div>
        </div>

        <div className="mt-5 space-y-2">
          {lessons.map((lesson) => (
            <div
              key={lesson.title}
              className="flex items-center gap-2.5 rounded-lg border border-line/70 bg-paper/50 px-2.5 py-2"
            >
              <span
                className={[
                  'flex items-center justify-center rounded-full border',
                  lesson.done ? 'border-accent bg-accent text-on-accent' : 'border-line text-transparent',
                ].join(' ')}
                style={{ width: 18, height: 18 }}
              >
                <CheckIcon className="h-3 w-3" />
              </span>
              <span className={`flex-1 text-xs ${lesson.done ? 'text-muted' : 'text-ink'}`}>
                {lesson.title}
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] text-muted">
                <ClockIcon className="h-3 w-3" />
                {lesson.minutes}
              </span>
            </div>
          ))}
        </div>

        <div className="mt-4 flex items-center justify-between">
          <span className="text-[10px] text-muted">5 из 14 уроков</span>
          <span className="rounded-full bg-accent-soft px-3 py-1.5 text-[10px] font-medium text-accent">
            демо
          </span>
        </div>
      </div>
    </div>
  );
}

export function LandingView({
  onOpenDemo,
  hasCourses,
}: {
  onOpenDemo: () => void;
  hasCourses: boolean;
}) {
  return (
    <>
      <section className="overflow-hidden border-b border-line/80">
        <div className="mx-auto grid max-w-6xl items-center gap-12 overflow-hidden px-5 py-12 sm:px-8 sm:py-14 lg:grid-cols-[1.08fr_0.92fr] lg:gap-14 lg:py-20">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-2 text-[10px] text-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" />
              Course Blueprint v1 · открытый формат
            </p>
            <h1 className="mt-5 font-display text-[2.2rem] leading-[1.05] tracking-[-0.025em] text-ink sm:text-[3.5rem] sm:leading-[1.03] lg:text-[3.9rem]">
              План из нейросети
              <br />
              становится <em className="not-italic text-accent">курсом</em>
            </h1>
            <p className="mt-5 max-w-xl text-[1.02rem] leading-relaxed text-muted">
              Скопируйте промпт, получите JSON и вставьте его сюда. поинтер соберёт страницу с
              модулями, прогрессом и заметками. Гостевой режим работает без регистрации и хранит
              данные в браузере; вход включает синхронизацию между устройствами.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <AddCourseMenu onOpenDemo={onOpenDemo} />
              <button
                type="button"
                onClick={onOpenDemo}
                className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-5 py-2.5 text-sm font-medium text-ink transition hover:border-accent/40 hover:bg-accent-soft/50"
              >
                <SparkIcon className="h-4 w-4 text-accent" />
                Посмотреть демо
              </button>
            </div>

            <p className="mt-4 text-xs text-muted">
              Работает с любой моделью · Каркас экономит лимиты · Экспорт без lock-in
            </p>
          </div>

          <HeroPreview />
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-12 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl tracking-tight">Как это работает</h2>
            <p className="mt-1 text-sm text-muted">
              Полный курс или каркас — решаете вы, в зависимости от лимитов модели.
            </p>
          </div>
          {hasCourses && (
            <a href="#/" className="text-sm font-medium text-accent hover:underline">
              Мои курсы →
            </a>
          )}
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          {STEPS.map((step, index) => (
            <div key={step.title} className="rounded-xl border border-line bg-surface/70 p-5">
              <span className="font-display text-2xl text-accent">0{index + 1}</span>
              <h3 className="mt-2 font-display text-lg leading-snug">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{step.text}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
