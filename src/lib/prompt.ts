import { plural } from './text';
import type { CourseBlueprint } from '../types';

export interface PromptFeedback {
  path: string;
  message: string;
}

export interface SkeletonPromptInput {
  topic: string;
  audience?: string;
  goal?: string;
  duration?: string;
  hoursPerWeek?: string;
}

export interface CourseVolume {
  weeks: number | null;
  hours: number | null;
  lessons: number | null;
}

function numbersIn(text: string): number[] {
  const matches = text.replace(/,/g, '.').match(/\d+(?:\.\d+)?/g);
  return matches ? matches.map(Number) : [];
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Грубая оценка объёма курса по свободному тексту «4 недели» и «2–3 часа».
 * Нужна, чтобы каркас следовал сроку, а не шаблону «3–6 модулей по 2–5 уроков».
 */
export function estimateCourseVolume(duration?: string, hoursPerWeek?: string): CourseVolume {
  const durationText = duration?.trim() ?? '';
  const hoursText = hoursPerWeek?.trim() ?? '';

  const durationNumbers = numbersIn(durationText);
  const weekValues = durationNumbers.length > 0 ? average(durationNumbers) : null;

  let weeks: number | null = null;
  if (weekValues !== null) {
    let weeksPerUnit = 1;
    if (/дн|день|дня|дней/i.test(durationText)) weeksPerUnit = 1 / 7;
    else if (/мес/i.test(durationText)) weeksPerUnit = 4;
    else if (/год|лет/i.test(durationText)) weeksPerUnit = 52;
    weeks = round(weekValues * weeksPerUnit);
  }

  const hoursNumbers = numbersIn(hoursText);
  const hourValues = hoursNumbers.length > 0 ? average(hoursNumbers) : null;

  let hours: number | null = null;
  if (hourValues !== null) {
    const perWeek = /мин/i.test(hoursText) ? hourValues / 60 : hourValues;
    if (weeks !== null) hours = round(weeks * perWeek);
  }

  // Для курса короче получаса ориентир бессмысленен — пусть модель посчитает сама.
  if (hours !== null && hours < 0.5) hours = null;

  const lessons =
    hours === null ? null : Math.min(30, Math.max(4, Math.round((hours * 60) / 40)));

  return { weeks, hours, lessons };
}

function ruNumber(value: number): string {
  return String(round(value)).replace('.', ',');
}

function volumeLine(duration: string, hoursPerWeek: string): string {
  const volume = estimateCourseVolume(duration, hoursPerWeek);
  if (volume.hours === null || volume.lessons === null) {
    return 'Объём: посчитай его сам — срок × время в неделю.';
  }

  const lessonsWord = plural(volume.lessons, ['урок', 'урока', 'уроков']);
  return `Объём: около ${ruNumber(volume.hours)} ч (${duration} × ${hoursPerWeek} в неделю). При уроках по 25–45 минут это примерно ${volume.lessons} ${lessonsWord}. Не выходи за объём больше чем на 20%.`;
}

function fillCoursePrompt(template: string, input: SkeletonPromptInput): string {
  const topic = input.topic.trim();
  const audience = input.audience?.trim() || 'не указана';
  const goal = input.goal?.trim();
  const duration = input.duration?.trim() || 'не указан';
  const hours = input.hoursPerWeek?.trim() || 'не указано';
  const goalLine = goal ? `\nЦель обучения: ${goal}.` : '';

  return template.replace('«ТЕМА КУРСА»', `«${topic}»`)
    .replace(
      'Кому: АУДИТОРИЯ. Срок: СРОК. Сколько времени в неделю: ЧАСЫ.',
      `Кому: ${audience}. Срок: ${duration}. Сколько времени в неделю: ${hours}.${goalLine}`,
    );
}

export function buildSkeletonPrompt(
  input: SkeletonPromptInput,
  feedback: readonly PromptFeedback[] = [],
): string {
  const prompt = fillCoursePrompt(SKELETON_PROMPT_TEXT, input).replace(
    'Объём: посчитай его сам — срок × время в неделю.',
    volumeLine(input.duration?.trim() || 'не указан', input.hoursPerWeek?.trim() || 'не указано'),
  );
  if (feedback.length === 0) return prompt;

  return `${prompt}

Замечания к предыдущему плану — обязательно учти их при создании каркаса:
${feedback.map((item) => `— ${item.path ? `${item.path}: ` : ''}${item.message}`).join('\n')}`;
}

export function buildFullCoursePrompt(input: SkeletonPromptInput): string {
  return fillCoursePrompt(PROMPT_TEXT, input);
}

export function buildCourseRepairPrompt(
  course: CourseBlueprint,
  feedback: readonly PromptFeedback[],
): string {
  return `Ты — методист и редактор учебных курсов. Исправь курс по замечаниям ниже.

Замечания:
${feedback.map((item) => `— ${item.path ? `${item.path}: ` : ''}${item.message}`).join('\n')}

Сохрани тему, цель и полезное содержание курса. Внеси необходимые изменения, чтобы устранить замечания. Верни ПОЛНЫЙ исправленный курс только в валидном JSON по схеме course-blueprint/v1, без пояснений и markdown-обёртки.

Текущий курс:
${JSON.stringify(course, null, 2)}`;
}

/**
 * Безопасное исправление замечаний: модель получает только структуру курса без
 * текста уроков, поэтому готовые материалы не отправляются и не переписываются.
 */
export function buildStructureRepairPrompt(
  course: CourseBlueprint,
  feedback: readonly PromptFeedback[],
): string {
  const structure = {
    schema: course.schema,
    title: course.title,
    ...(course.goal ? { goal: course.goal } : {}),
    ...(course.audience ? { audience: course.audience } : {}),
    ...(course.duration ? { duration: course.duration } : {}),
    modules: course.modules.map((module) => ({
      title: module.title,
      ...(module.description ? { description: module.description } : {}),
      lessons: module.lessons.map((lesson) => ({
        title: lesson.title,
        type: lesson.type,
        estimated_minutes: lesson.estimated_minutes,
        ...(lesson.skills ? { skills: lesson.skills } : {}),
        content: '',
      })),
    })),
  };

  return `Ты — методист и проектировщик учебных программ. Исправь только структуру курса по замечаниям ниже.

Замечания к структуре:
${feedback.map((item) => `— ${item.path ? `${item.path}: ` : ''}${item.message}`).join('\n')}

Материалы уроков хранятся локально и не передаются тебе. Не придумывай текст уроков: у каждого урока в ответе оставь "content": "". Сохрани все уроки с готовыми материалами (не удаляй их и не меняй им тип без необходимости). Меняй названия, типы и длительности, при необходимости добавляй уроки практики или тестов.
Верни полный JSON курса только по схеме course-blueprint/v1, без пояснений и markdown-обёртки.

Текущая структура курса (без материалов уроков):
${JSON.stringify(structure, null, 2)}`;
}

export const SKELETON_PROMPT_TEXT = `Ты — методист и проектировщик учебных программ. Составь каркас курса по теме: «ТЕМА КУРСА».

Кому: АУДИТОРИЯ. Срок: СРОК. Сколько времени в неделю: ЧАСЫ.

Объём: посчитай его сам — срок × время в неделю.

Верни ТОЛЬКО валидный JSON без пояснений и без markdown-обёртки:

{
  "schema": "course-blueprint/v1",
  "title": "Короткое название курса",
  "goal": "Какой результат получит человек",
  "audience": "Для кого этот курс",
  "duration": "Например: 4 недели · 2–3 часа в неделю",
  "modules": [
    {
      "title": "Неделя 1. Название модуля",
      "description": "Что человек сможет сделать после модуля",
      "lessons": [
        {
          "title": "Название урока",
          "type": "reading | video | exercise | quiz | project | resource",
          "estimated_minutes": 30,
          "skills": ["Что человек сможет после урока"],
          "content": ""
        }
      ]
    }
  ]
}

Правила структуры:
— 3–6 модулей, в каждом 2–5 уроков; число уроков должно следовать из объёма, а не из шаблона;
— если срок задан в неделях, один модуль — одна неделя и название начинается с «Неделя N.»; иначе — «Этап N.»;
— description формулируй как результат: что человек сможет сделать после модуля, а не перечень тем;
— skills — 1–3 коротких результата обучения: что человек сможет после урока; формулируй как действие («понимать…», «уметь…»), не пересказывай название;
— уроки идут от простого к сложному: каждый опирается на предыдущие, без тем, для которых нет основы;
— названия конкретные: не «Введение», «Основы» и «Итоги», а «Переменные и типы данных», «Разбор ошибок в JSON»;
— типы: reading — теория, exercise — практика после теории, quiz — проверка в конце модуля (1–2 на курс), project — финальный проект;
— последний модуль или последний урок — небольшой проект, который собирает навыки курса;
— не повторяй названия уроков.

Правила экономии:
— content оставь пустым: материал каждого урока сгенерируем отдельно, чтобы не тратить лимиты;
— не добавляй resources и quiz на этом этапе.

Верни только каркас: структуру, названия, типы и оценки времени.`;

export const PROMPT_TEXT = `Ты — методист и автор учебного курса. Составь учебный план по теме: «ТЕМА КУРСА».

Кому: АУДИТОРИЯ. Срок: СРОК. Сколько времени в неделю: ЧАСЫ.

Сначала посчитай объём: срок × время в неделю. Уроки по 25–45 минут должны суммарно уложиться в этот объём — не раздувай курс и не сокращай темы.

ГЛАВНОЕ ПРАВИЛО: каждый урок — это самостоятельный материал, который человек проходит прямо на платформе, не открывая ссылки. Ссылки только дополняют объяснение и никогда его не заменяют.

Требования к содержанию урока:
— полноценный конспект: объяснение с нуля, 2–4 примера, типичные ошибки и что проверить после урока;
— объём 1500–3000 символов (примерно 250–500 слов); для уроков-тестов хватит 300–800 символов;
— Markdown: начинай с «##», не используй «#» — название урока уже показывается на странице;
— формулы — в LaTeX: блочные \`$$...$$\` или \`\\[...\\]\`, строчные \`\\(...\\)\` или \`$...$\`; не заменяй формулы картинками и не вставляй HTML;
— блоки кода — с языком (например, \`\`\`python), без HTML и внешних картинок;
— запрещено писать «см. материалы», «изучите самостоятельно», «подробнее по ссылке» вместо объяснения;
— запрещено оставлять content пустым или коротким.

Если тема слишком большая для одного урока — раздели её на несколько модулей и уроков, но не сокращай материал и не отдавай ссылку вместо текста. Лучше больше модулей, чем пустые уроки.

Факты и ссылки:
— не выдумывай версии, числа, имена и адреса; если не уверен — сформулируй общее правило без конкретики;
— resources — 1–3 реальных источника для углубления (официальная документация, известные курсы); подписывай, зачем ссылка нужна;
— не используй example.com, localhost и поисковые ссылки вместо источника;
— если не уверен в точном адресе, дай главную страницу сайта, а не выдуманный глубокий путь.

Для уроков с типом "quiz" добавь объект quiz:
"quiz": {
  "pass_score": 80,
  "questions": [
    {
      "prompt": "Проверочный вопрос",
      "options": ["Вариант A", "Вариант B", "Вариант C"],
      "correct": 0,
      "explanation": "Почему правильный ответ именно такой"
    }
  ]
}

Требования к тесту:
— 3–5 вопросов на урок, у каждого 3–4 варианта и ровно один правильный;
— correct — индекс правильного варианта, начиная с 0; не ставь правильный ответ всегда на одну и ту же позицию;
— explanation обязателен: коротко объясняет ответ;
— варианты не повторяются и не отличаются только формулировкой;
— вопросы проверяют понимание и типичные ошибки, а не угадывание;
— в курсе сделай 1–2 урока-теста, если тема это позволяет.

Требования к практике:
— exercise — задача с условием, шагами и критериями готовности;
— project — цель, требования, план и критерии приёмки;
— в конце курса — проект, который собирает навыки всех модулей.

Верни ТОЛЬКО валидный JSON без пояснений и без markdown-обёртки, строго по схеме course-blueprint/v1:

{
  "schema": "course-blueprint/v1",
  "title": "Короткое название курса",
  "goal": "Какой результат получит человек",
  "audience": "Для кого этот курс",
  "duration": "Например: 4 недели · 2–3 часа в неделю",
  "modules": [
    {
      "title": "Неделя 1. Название модуля",
      "description": "Что человек сможет сделать после модуля",
      "lessons": [
        {
          "title": "Название урока",
          "type": "reading | video | exercise | quiz | project | resource",
          "estimated_minutes": 30,
          "skills": ["Что человек сможет после урока"],
          "content": "## Подзаголовок\\n\\nОбъяснение с нуля и примеры.\\n\\n## Проверь себя\\n\\nВопрос и короткий ответ.",
          "resources": [
            { "title": "Название материала", "url": "https://..." }
          ]
        }
      ]
    }
  ]
}

Требования к структуре:
— 3–6 модулей, в каждом 2–5 уроков; число уроков следует из объёма, а не из шаблона;
— название модуля начинается с «Неделя N.», если срок задан в неделях; иначе — «Этап N.»;
— description — результат модуля, а не список тем;
— названия уроков конкретные: не «Введение», «Основы» и «Итоги»;
— уроки идут от простого к сложному и не повторяют друг друга;
— у каждого урока есть тип, длительность в минутах и содержательный Markdown;
— skills — 1–3 коротких результата обучения: что человек сможет после урока;
— практика и проекты — с пошаговыми критериями готовности;
— не выдумывай факты: если не уверен, опусти деталь.`;
