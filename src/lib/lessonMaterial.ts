import {
  SCHEMA_ID,
  type CourseBlueprint,
  type LessonResource,
  type LessonType,
  type Quiz,
} from '../types';
import { parseLenientJson, validateBlueprint, type ValidationIssue } from './validate';

export interface LessonPatch {
  content: string;
  resources?: LessonResource[];
  quiz?: Quiz;
  skills?: string[];
}

export type LessonMaterialResult =
  | { ok: true; patch: LessonPatch; warnings: string[] }
  | { ok: false; issues: ValidationIssue[] };

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function stripFence(raw: string): string {
  const match = /^```(?:markdown|md|json)?\s*([\s\S]*?)\s*```$/i.exec(raw.trim());
  return match ? match[1].trim() : raw.trim();
}

export function parseLessonMaterial(raw: string): LessonMaterialResult {
  const source = raw.trim();
  if (!source) {
    return {
      ok: false,
      issues: [{ path: '', message: 'Вставьте ответ нейросети: JSON урока или Markdown.' }],
    };
  }

  const text = stripFence(source);
  const looksJson = text.startsWith('{') || (text.includes('{') && /"content"\s*:/.test(text));

  if (!looksJson) {
    return {
      ok: true,
      patch: { content: text },
      warnings:
        text.length < 300
          ? ['Текст короче 300 символов — проверьте, что материал получился полным.']
          : [],
    };
  }

  const parsed = parseLenientJson(text);
  if (!parsed.ok) return parsed;

  const record = asRecord(parsed.value);
  if (!record) {
    return {
      ok: false,
      issues: [{ path: '', message: 'Ответ должен быть JSON-объектом урока.' }],
    };
  }

  const sourceRecord = asRecord(record.lesson) ?? record;
  const wrapped = {
    schema: SCHEMA_ID,
    title: 'Материал урока',
    modules: [
      {
        title: 'Модуль',
        lessons: [
          {
            title:
              typeof sourceRecord.title === 'string' && sourceRecord.title.trim()
                ? sourceRecord.title
                : 'Урок',
            type: typeof sourceRecord.type === 'string' ? sourceRecord.type : 'reading',
            estimated_minutes:
              typeof sourceRecord.estimated_minutes === 'number'
                ? sourceRecord.estimated_minutes
                : 1,
            content: typeof sourceRecord.content === 'string' ? sourceRecord.content : '',
            ...(sourceRecord.resources !== undefined ? { resources: sourceRecord.resources } : {}),
            ...(sourceRecord.quiz !== undefined ? { quiz: sourceRecord.quiz } : {}),
            ...(sourceRecord.skills !== undefined ? { skills: sourceRecord.skills } : {}),
          },
        ],
      },
    ],
  };

  const result = validateBlueprint(wrapped);
  if (!result.ok) {
    return {
      ok: false,
      issues: result.issues.map((issue) => ({
        ...issue,
        path:
          issue.path.replace(/^modules\[0\]\.lessons\[0\]\.?/, '') || 'урок',
      })),
    };
  }

  const lesson = result.course.modules[0].lessons[0];
  return {
    ok: true,
    patch: {
      content: lesson.content,
      ...(lesson.resources.length > 0 ? { resources: lesson.resources } : {}),
      ...(lesson.quiz ? { quiz: lesson.quiz } : {}),
      ...(lesson.skills && lesson.skills.length > 0 ? { skills: lesson.skills } : {}),
    },
    warnings: result.warnings,
  };
}

/**
 * Сколько текста ждать от модели: при 25 минутах — 1500–2700 символов,
 * при 120 — 2800–4000. Слишком жёсткая планка ломает маленькие модели,
 * слишком мягкая — пропускает конспекты в два абзаца.
 */
export function lessonLengthRange(minutes: number): { min: number; max: number } {
  const min = Math.min(2800, Math.max(1200, Math.round((minutes * 60) / 100) * 100));
  return { min, max: min + 1200 };
}

/** Короткая выжимка урока: подзаголовки или первое содержательное предложение. */
export function summarizeLesson(content: string, maxLength = 180): string {
  const headings = Array.from(content.matchAll(/^#{2,4}\s+(.+)$/gm))
    .map((match) => match[1].trim())
    .filter(Boolean);

  if (headings.length > 0) {
    const text = headings.slice(0, 5).join('; ');
    return text.length > maxLength ? `${text.slice(0, maxLength - 1).trimEnd()}…` : text;
  }

  const prose = content
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const firstSentence = prose.split(/(?<=[.!?])\s+/)[0] ?? '';
  const text = (firstSentence.length >= 12 ? firstSentence : prose).trim();
  if (!text) return '';
  return text.length > maxLength ? `${text.slice(0, maxLength - 1).trimEnd()}…` : text;
}

/** Карта курса для промпта: текущий урок отмечен, далёкие модули сжаты. */
export function buildCourseMap(
  course: CourseBlueprint,
  moduleIndex: number,
  lessonIndex: number,
): string {
  const totalLessons = course.modules.reduce((sum, module) => sum + module.lessons.length, 0);
  const lines: string[] = [];

  course.modules.forEach((module, mi) => {
    lines.push(`${mi + 1}. ${module.title}`);
    const showLessons = totalLessons <= 40 || Math.abs(mi - moduleIndex) <= 1;

    if (!showLessons) {
      lines.push(`   · уроков: ${module.lessons.length}`);
      return;
    }

    module.lessons.forEach((lesson, li) => {
      const current = mi === moduleIndex && li === lessonIndex;
      lines.push(`   ${current ? '→' : '·'} ${lesson.title}${current ? ' (текущий)' : ''}`);
    });
  });

  const map = lines.join('\n');
  return map.length > 3000 ? `${map.slice(0, 2999).trimEnd()}…` : map;
}

function typeGuidance(type: LessonType, range: { min: number; max: number }): string {
  switch (type) {
    case 'exercise':
      return `— сформулируй задачу, входные данные и шаги решения; добавь критерии готовности и подсказку, а полное решение — в конце под заголовком «## Решение»; объём ${range.min}–${range.max} символов;`;
    case 'project':
      return `— опиши цель проекта, требования, план по шагам, критерии приёмки и что улучшить после базовой версии; объём ${range.min}–${range.max} символов;`;
    case 'quiz':
      return `— content — короткое вступление на 300–800 символов, основная нагрузка на вопросах quiz;`;
    case 'video':
      return `— материал самодостаточен без видео: объясни тему текстом, а в resources добавь 1–2 настоящих видео; объём ${range.min}–${range.max} символов;`;
    case 'resource':
      return `— content на 400–900 символов объясняет, зачем эти источники и в каком порядке их читать, а resources содержит 3–5 ссылок;`;
    default:
      return `— объясни тему с нуля, дай 2–3 примера и разбери типичную ошибку; закончи разделом «## Проверь себя» с 2–3 вопросами и короткими ответами; объём ${range.min}–${range.max} символов.`;
  }
}

export function buildLessonPrompt(
  course: CourseBlueprint,
  moduleIndex: number,
  lessonIndex: number,
): string {
  const module = course.modules[moduleIndex];
  const lesson = module?.lessons[lessonIndex];
  if (!module || !lesson) return '';

  const flat = course.modules.flatMap((item, mi) =>
    item.lessons.map((flatLesson, li) => ({ item, mi, flatLesson, li })),
  );
  const position = flat.findIndex((entry) => entry.mi === moduleIndex && entry.li === lessonIndex);
  const previous = position > 0 ? flat[position - 1] : null;
  const next = position >= 0 && position < flat.length - 1 ? flat[position + 1] : null;

  const neighbours = [
    previous ? `— Предыдущий урок: ${previous.flatLesson.title} (${previous.item.title})` : '',
    next ? `— Следующий урок: ${next.flatLesson.title} (${next.item.title})` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const covered = flat
    .slice(0, Math.max(position, 0))
    .filter((entry) => entry.flatLesson.content.trim())
    .slice(-8)
    .map((entry) => {
      const summary = summarizeLesson(entry.flatLesson.content);
      return summary
        ? `— «${entry.flatLesson.title}»: ${summary}`
        : `— «${entry.flatLesson.title}»`;
    })
    .join('\n');

  const coveredBlock = covered
    ? `\nУже разобрано в предыдущих уроках (не пересказывай это заново, опирайся как на известное):\n${covered}\n`
    : '';

  const range = lessonLengthRange(lesson.estimated_minutes);
  const isQuiz = lesson.type === 'quiz';
  const quizField = isQuiz
    ? `,
  "quiz": {
    "pass_score": 80,
    "questions": [
      {
        "prompt": "Проверочный вопрос",
        "options": ["Вариант A", "Вариант B", "Вариант C"],
        "correct": 1,
        "explanation": "Почему правильный ответ именно такой"
      }
    ]
  }`
    : '';
  const quizRule = isQuiz
    ? `\nЭтот урок — тест. content — короткое вступление, а основная нагрузка на quiz: 3–5 вопросов по 3–4 варианта. У каждого вопроса есть correct (индекс правильного, начиная с 0) и explanation. Не ставь правильный ответ всегда на одну и ту же позицию, не повторяй варианты.`
    : '';

  return `Ты — методист и автор учебного материала. Нужно написать ОДИН урок существующего курса, а не весь курс и не план.

Контекст курса:
— Курс: «${course.title}»
— Цель: ${course.goal ?? 'не указана'}
— Аудитория: ${course.audience ?? 'не указана'}
— Срок: ${course.duration ?? 'не указан'}
— Текущий модуль: ${module.title}${module.description ? ` — ${module.description}` : ''}
— Урок: «${lesson.title}»
— Тип урока: ${lesson.type}
— Ориентировочная длительность: ${lesson.estimated_minutes} мин
${neighbours}

Карта курса:
${buildCourseMap(course, moduleIndex, lessonIndex)}
${coveredBlock}
Правила:
— пиши только этот урок: не добавляй другие темы и не повторяй соседние уроки;
— опирайся на уже разобранное, но не пересказывай его;
— материал самостоятельный: человек проходит его на платформе, не открывая ссылки;
— свяжи результат обучения, объяснение, пример и самостоятельное применение: после урока ученик должен суметь сделать то, что обещает цель;
— добавь 1–3 коротких навыка в skills: что человек сможет после урока;
${typeGuidance(lesson.type, range)}
— Markdown: начинай с «##», не используй «#» — название урока уже есть на странице;
— формулы — в LaTeX: блочные \`$$...$$\` или \`\\[...\\]\`, строчные \`\\(...\\)\` или \`$...$\`; не заменяй формулы картинками и не вставляй HTML;
— блоки кода — с языком (например, \`\`\`python), без HTML и внешних картинок;
— не выдумывай версии, числа, имена и адреса; если не уверен, сформулируй общее правило;
— resources: 1–3 реальных источника (для урока-подборки — 3–5) с подписью, зачем он нужен; если не уверен в точном адресе, дай главную страницу сайта; не используй example.com, localhost и поисковые ссылки;
— не пиши «см. материалы», «изучите самостоятельно» или «подробнее по ссылке» вместо объяснения.

Верни ТОЛЬКО валидный JSON одного урока без пояснений и без markdown-обёртки:

{
  "title": ${JSON.stringify(lesson.title)},
  "type": "${lesson.type}",
  "estimated_minutes": ${lesson.estimated_minutes},
  "skills": ["Что человек сможет после урока"],
  "content": "Markdown-конспект урока",
  "resources": [
    { "title": "Название материала", "url": "https://..." }
  ]${quizField}
}
${quizRule}

Экранируй переводы строк в JSON как \\n.`;
}

