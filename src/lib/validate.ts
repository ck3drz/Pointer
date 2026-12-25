import {
  SCHEMA_ID,
  type CourseBlueprint,
  type CourseModule,
  type Lesson,
  type LessonResource,
  type LessonType,
  type Quiz,
  type QuizQuestion,
} from '../types';
import { LESSON_TYPES } from './lessonTypes';

export interface ValidationIssue {
  path: string;
  message: string;
}

export type ParseResult =
  | { ok: true; course: CourseBlueprint; warnings: string[] }
  | { ok: false; issues: ValidationIssue[] };

const LIMITS = {
  modules: 50,
  lessonsPerModule: 100,
  totalLessons: 300,
  resourceLinksPerLesson: 20,
  skillsPerLesson: 10,
  skill: 300,
  title: 160,
  lessonTitle: 200,
  content: 50_000,
  totalContent: 1_000_000,
  url: 2048,
  minutes: 600,
  rawInput: 2_000_000,
};

export const MAX_IMPORT_TEXT = LIMITS.rawInput;

class IssueList {
  readonly issues: ValidationIssue[] = [];

  add(path: string, message: string): void {
    if (this.issues.length >= 30) return;
    this.issues.push({ path, message });
  }

  get overflowed(): boolean {
    return this.issues.length >= 30;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function typeName(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'массив';
  switch (typeof value) {
    case 'string':
      return 'строка';
    case 'number':
      return 'число';
    case 'boolean':
      return 'логическое значение';
    case 'object':
      return 'объект';
    default:
      return 'значение';
  }
}

function readString(
  source: Record<string, unknown>,
  field: string,
  path: string,
  required: boolean,
  issues: IssueList,
  maxLength: number,
): string | undefined {
  const value = source[field];
  if (value === undefined || value === null) {
    if (required) issues.add(path, 'Обязательное поле не заполнено.');
    return undefined;
  }
  if (typeof value !== 'string') {
    issues.add(path, `Ожидается строка, получено ${typeName(value)}.`);
    return undefined;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    if (required) issues.add(path, 'Поле не может быть пустым.');
    return undefined;
  }
  if (trimmed.length > maxLength) {
    issues.add(
      path,
      `Слишком длинное значение: ${trimmed.length} символов при максимуме ${maxLength}.`,
    );
    return undefined;
  }
  return trimmed;
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function unwrapJson(raw: string): string {
  let text = raw.replace(/^\uFEFF/, '').trim();

  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text);
  if (fenced) text = fenced[1].trim();

  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start > 0 || (end !== -1 && end < text.length - 1)) {
    if (start !== -1 && end > start) text = text.slice(start, end + 1);
  }

  return text.trim();
}

function repairCommonJson(text: string): string {
  // Правим только разметку вне строк: запятая или умные кавычки внутри
  // content не должны менять текст урока.
  let result = '';
  let quote: '"' | '“' | null = null;
  let escaped = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];

    if (quote) {
      if (escaped) {
        result += char;
        escaped = false;
        continue;
      }
      if (char === '\\') {
        result += char;
        escaped = true;
        continue;
      }
      if (quote === '"' && char === '"') {
        result += char;
        quote = null;
        continue;
      }
      if (quote === '“' && char === '”') {
        result += '"';
        quote = null;
        continue;
      }
      result += char;
      continue;
    }

    if (char === '"') {
      result += char;
      quote = '"';
      continue;
    }
    if (char === '“') {
      result += '"';
      quote = '“';
      continue;
    }
    if (char === '”') {
      result += '"';
      continue;
    }
    if (char === '’') {
      result += "'";
      continue;
    }
    if (char === ',') {
      let next = index + 1;
      while (next < text.length && /\s/.test(text[next])) next += 1;
      if (text[next] === '}' || text[next] === ']') continue;
    }
    result += char;
  }

  return result;
}

function syntaxError(raw: string, message: string): ValidationIssue[] {
  const match = /position (\d+)/.exec(message);
  if (!match) {
    return [{ path: '', message: `Не удалось разобрать JSON: ${message}` }];
  }
  const position = Math.min(Number(match[1]), raw.length);
  const before = raw.slice(0, position);
  const line = before.split('\n').length;
  const column = position - before.lastIndexOf('\n');
  return [
    {
      path: '',
      message: `Синтаксическая ошибка JSON в строке ${line}, символ ${column}. Проверьте запятые, кавычки и закрывающие скобки.`,
    },
  ];
}

function tryParse(text: string): { ok: true; value: unknown } | { ok: false; message: string } {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}

export type LenientJsonResult =
  | { ok: true; value: unknown; repaired: boolean }
  | { ok: false; issues: ValidationIssue[] };

export function parseLenientJson(raw: string): LenientJsonResult {
  if (raw.length > LIMITS.rawInput) {
    return {
      ok: false,
      issues: [
        {
          path: '',
          message: `Слишком большой JSON: ${raw.length} символов при максимуме ${LIMITS.rawInput}.`,
        },
      ],
    };
  }
  const source = raw.trim();
  if (!source) {
    return { ok: false, issues: [{ path: '', message: 'Поле пустое — вставьте JSON.' }] };
  }

  const text = unwrapJson(source);
  const first = tryParse(text);
  if (first.ok) return { ok: true, value: first.value, repaired: false };

  const repairedText = repairCommonJson(text);
  const second = repairedText === text ? null : tryParse(repairedText);
  if (second?.ok) return { ok: true, value: second.value, repaired: true };

  const message = second && !second.ok ? second.message : first.message;
  return { ok: false, issues: syntaxError(text, message) };
}

export function parseBlueprintText(raw: string): ParseResult {
  if (raw.length > LIMITS.rawInput) {
    return {
      ok: false,
      issues: [
        {
          path: '',
          message: `Слишком большой JSON: ${raw.length} символов при максимуме ${LIMITS.rawInput}.`,
        },
      ],
    };
  }
  const source = raw.trim();
  if (!source) {
    return {
      ok: false,
      issues: [{ path: '', message: 'Поле пустое — вставьте JSON курса или загрузите файл.' }],
    };
  }

  const parsed = parseLenientJson(source);
  if (!parsed.ok) return parsed;

  return validateBlueprint(
    parsed.value,
    parsed.repaired
      ? ['JSON был немного сломан: мы поправили кавычки и лишние запятые автоматически.']
      : [],
  );
}

export function validateBlueprint(value: unknown, initialWarnings: string[] = []): ParseResult {
  const root = asRecord(value);
  if (!root) {
    return {
      ok: false,
      issues: [
        {
          path: '',
          message: 'Корень файла должен быть JSON-объектом курса, а не массивом или строкой.',
        },
      ],
    };
  }

  const issues = new IssueList();
  const warnings = [...initialWarnings];

  const schema = root.schema;
  if (schema === undefined) {
    issues.add('schema', `Нет поля schema. Добавьте "schema": "${SCHEMA_ID}".`);
  } else if (schema !== SCHEMA_ID) {
    issues.add(
      'schema',
      `Версия схемы «${String(schema)}» не поддерживается. Нужна ${SCHEMA_ID}.`,
    );
  }

  const title = readString(root, 'title', 'title', true, issues, LIMITS.title);
  const goal = readString(root, 'goal', 'goal', false, issues, 500);
  const audience = readString(root, 'audience', 'audience', false, issues, 300);
  const duration = readString(root, 'duration', 'duration', false, issues, 120);

  const modules: CourseModule[] = [];
  const modulesValue = root.modules;
  let totalContentLength = 0;
  let totalContentReported = false;

  if (modulesValue === undefined || modulesValue === null) {
    issues.add('modules', 'Нет поля modules: курс должен содержать хотя бы один модуль.');
  } else if (!Array.isArray(modulesValue)) {
    issues.add('modules', `Ожидается массив модулей, получено ${typeName(modulesValue)}.`);
  } else if (modulesValue.length === 0) {
    issues.add('modules', 'Курс должен содержать хотя бы один модуль.');
  } else if (modulesValue.length > LIMITS.modules) {
    issues.add('modules', `Слишком много модулей: ${modulesValue.length} при максимуме ${LIMITS.modules}.`);
  } else {
    let totalLessons = 0;

    modulesValue.forEach((rawModule, moduleIndex) => {
      if (issues.overflowed) return;
      const modulePath = `modules[${moduleIndex}]`;
      const moduleRecord = asRecord(rawModule);
      if (!moduleRecord) {
        issues.add(modulePath, `Модуль должен быть объектом, получено ${typeName(rawModule)}.`);
        return;
      }

      const moduleTitle = readString(
        moduleRecord,
        'title',
        `${modulePath}.title`,
        true,
        issues,
        LIMITS.title,
      );
      const moduleDescription = readString(
        moduleRecord,
        'description',
        `${modulePath}.description`,
        false,
        issues,
        1000,
      );

      const lessonsValue = moduleRecord.lessons;
      const lessons: Lesson[] = [];

      if (lessonsValue === undefined || lessonsValue === null) {
        issues.add(`${modulePath}.lessons`, 'В модуле нет уроков: добавьте хотя бы один.');
      } else if (!Array.isArray(lessonsValue)) {
        issues.add(
          `${modulePath}.lessons`,
          `Ожидается массив уроков, получено ${typeName(lessonsValue)}.`,
        );
      } else if (lessonsValue.length === 0) {
        issues.add(`${modulePath}.lessons`, 'В модуле нет уроков: добавьте хотя бы один.');
      } else if (lessonsValue.length > LIMITS.lessonsPerModule) {
        issues.add(
          `${modulePath}.lessons`,
          `Слишком много уроков в модуле: ${lessonsValue.length} при максимуме ${LIMITS.lessonsPerModule}.`,
        );
      } else {
        totalLessons += lessonsValue.length;
        if (totalLessons > LIMITS.totalLessons) {
          issues.add('modules', `Слишком много уроков в курсе: больше ${LIMITS.totalLessons}.`);
        }

        lessonsValue.forEach((rawLesson, lessonIndex) => {
          if (issues.overflowed) return;
          const lessonPath = `${modulePath}.lessons[${lessonIndex}]`;
          const lessonRecord = asRecord(rawLesson);
          if (!lessonRecord) {
            issues.add(
              lessonPath,
              `Урок должен быть объектом, получено ${typeName(rawLesson)}.`,
            );
            return;
          }

          const lessonTitle = readString(
            lessonRecord,
            'title',
            `${lessonPath}.title`,
            true,
            issues,
            LIMITS.lessonTitle,
          );

          let lessonType: LessonType | undefined;
          const typeValue = lessonRecord.type;
          if (typeValue === undefined || typeValue === null) {
            issues.add(
              `${lessonPath}.type`,
              `Не указан тип урока. Допустимые: ${LESSON_TYPES.join(', ')}.`,
            );
          } else if (
            typeof typeValue !== 'string' ||
            !LESSON_TYPES.includes(typeValue as LessonType)
          ) {
            issues.add(
              `${lessonPath}.type`,
              `Неизвестный тип «${String(typeValue)}». Допустимые: ${LESSON_TYPES.join(', ')}.`,
            );
          } else {
            lessonType = typeValue as LessonType;
          }

          const minutesValue = lessonRecord.estimated_minutes;
          let minutes: number | undefined;
          if (minutesValue === undefined || minutesValue === null) {
            issues.add(
              `${lessonPath}.estimated_minutes`,
              'Укажите длительность урока в минутах.',
            );
          } else if (
            typeof minutesValue !== 'number' ||
            !Number.isInteger(minutesValue) ||
            minutesValue < 1 ||
            minutesValue > LIMITS.minutes
          ) {
            issues.add(
              `${lessonPath}.estimated_minutes`,
              `Ожидается целое число минут от 1 до ${LIMITS.minutes}, получено ${String(minutesValue)}.`,
            );
          } else {
            minutes = minutesValue;
          }

          const skills: string[] = [];
          const skillsValue = lessonRecord.skills;
          if (skillsValue !== undefined && skillsValue !== null) {
            if (!Array.isArray(skillsValue)) {
              issues.add(
                `${lessonPath}.skills`,
                `Ожидается массив навыков, получено ${typeName(skillsValue)}.`,
              );
            } else if (skillsValue.length > LIMITS.skillsPerLesson) {
              issues.add(
                `${lessonPath}.skills`,
                `Слишком много навыков: ${skillsValue.length} при максимуме ${LIMITS.skillsPerLesson}.`,
              );
            } else {
              skillsValue.forEach((rawSkill, skillIndex) => {
                const skillPath = `${lessonPath}.skills[${skillIndex}]`;
                if (typeof rawSkill !== 'string' || !rawSkill.trim()) {
                  issues.add(skillPath, 'Навык должен быть непустой строкой.');
                  return;
                }
                const skill = rawSkill.trim();
                if (skill.length > LIMITS.skill) {
                  issues.add(
                    skillPath,
                    `Слишком длинный навык: ${skill.length} символов при максимуме ${LIMITS.skill}.`,
                  );
                  return;
                }
                if (!skills.includes(skill)) skills.push(skill);
              });
            }
          }

          const contentValue = lessonRecord.content;
          let content = '';
          if (contentValue !== undefined && contentValue !== null) {
            if (typeof contentValue !== 'string') {
              issues.add(
                `${lessonPath}.content`,
                `Содержание урока должно быть строкой в Markdown, получено ${typeName(contentValue)}.`,
              );
            } else if (contentValue.length > LIMITS.content) {
              issues.add(
                `${lessonPath}.content`,
                `Слишком длинное содержание: ${contentValue.length} символов при максимуме ${LIMITS.content}.`,
              );
            } else {
              content = contentValue;
              totalContentLength += contentValue.length;
              if (totalContentLength > LIMITS.totalContent && !totalContentReported) {
                totalContentReported = true;
                issues.add(
                  'modules',
                  `Слишком большой общий объём материалов: ${totalContentLength} символов при максимуме ${LIMITS.totalContent} на курс.`,
                );
              }
            }
          }

          const resources: LessonResource[] = [];
          const resourcesValue = lessonRecord.resources;
          if (resourcesValue !== undefined && resourcesValue !== null) {
            if (!Array.isArray(resourcesValue)) {
              issues.add(
                `${lessonPath}.resources`,
                `Ожидается массив ссылок, получено ${typeName(resourcesValue)}.`,
              );
            } else if (resourcesValue.length > LIMITS.resourceLinksPerLesson) {
              issues.add(
                `${lessonPath}.resources`,
                `Слишком много ссылок: ${resourcesValue.length} при максимуме ${LIMITS.resourceLinksPerLesson}.`,
              );
            } else {
              resourcesValue.forEach((rawResource, resourceIndex) => {
                const resourcePath = `${lessonPath}.resources[${resourceIndex}]`;
                const resourceRecord = asRecord(rawResource);
                if (!resourceRecord) {
                  issues.add(
                    resourcePath,
                    `Ссылка должна быть объектом с полями title и url.`,
                  );
                  return;
                }
                const resourceTitle = readString(
                  resourceRecord,
                  'title',
                  `${resourcePath}.title`,
                  true,
                  issues,
                  200,
                );
                const urlValue = resourceRecord.url;
                if (typeof urlValue !== 'string' || !urlValue.trim()) {
                  issues.add(`${resourcePath}.url`, 'У ссылки нет адреса.');
                  return;
                }
                const url = urlValue.trim();
                if (url.length > LIMITS.url) {
                  issues.add(
                    `${resourcePath}.url`,
                    `Слишком длинный адрес ссылки: ${url.length} символов при максимуме ${LIMITS.url}.`,
                  );
                  return;
                }
                if (!isHttpUrl(url)) {
                  issues.add(
                    `${resourcePath}.url`,
                    `Адрес «${url}» не похож на http(s)-ссылку.`,
                  );
                  return;
                }
                if (resourceTitle) resources.push({ title: resourceTitle, url });
              });
            }
          }

          let quiz: Quiz | undefined;
          const quizValue = lessonRecord.quiz;
          if (quizValue !== undefined && quizValue !== null) {
            const quizPath = `${lessonPath}.quiz`;
            const quizRecord = asRecord(quizValue);
            if (!quizRecord) {
              issues.add(quizPath, 'Поле quiz должно быть объектом с массивом questions.');
            } else {
              let passScore = 80;
              const passValue = quizRecord.pass_score;
              if (passValue !== undefined && passValue !== null) {
                if (
                  typeof passValue !== 'number' ||
                  !Number.isInteger(passValue) ||
                  passValue < 1 ||
                  passValue > 100
                ) {
                  issues.add(`${quizPath}.pass_score`, 'pass_score — целое число от 1 до 100.');
                } else {
                  passScore = passValue;
                }
              }

              const questionsValue = quizRecord.questions;
              const questions: QuizQuestion[] = [];

              if (questionsValue === undefined || questionsValue === null) {
                issues.add(`${quizPath}.questions`, 'В тесте нет вопросов: добавьте хотя бы один.');
              } else if (!Array.isArray(questionsValue)) {
                issues.add(
                  `${quizPath}.questions`,
                  `Ожидается массив вопросов, получено ${typeName(questionsValue)}.`,
                );
              } else if (questionsValue.length === 0) {
                issues.add(`${quizPath}.questions`, 'В тесте нет вопросов: добавьте хотя бы один.');
              } else if (questionsValue.length > 20) {
                issues.add(`${quizPath}.questions`, 'В тесте может быть не больше 20 вопросов.');
              } else {
                questionsValue.forEach((rawQuestion, questionIndex) => {
                  const questionPath = `${quizPath}.questions[${questionIndex}]`;
                  const questionRecord = asRecord(rawQuestion);
                  if (!questionRecord) {
                    issues.add(questionPath, 'Вопрос должен быть объектом.');
                    return;
                  }

                  const prompt = readString(
                    questionRecord,
                    'prompt',
                    `${questionPath}.prompt`,
                    true,
                    issues,
                    500,
                  );

                  const optionsValue = questionRecord.options;
                  const options: string[] = [];
                  if (!Array.isArray(optionsValue)) {
                    issues.add(`${questionPath}.options`, 'Нужен массив вариантов ответа.');
                  } else if (optionsValue.length < 2 || optionsValue.length > 6) {
                    issues.add(
                      `${questionPath}.options`,
                      'В вопросе должно быть от 2 до 6 вариантов ответа.',
                    );
                  } else {
                    optionsValue.forEach((rawOption, optionIndex) => {
                      if (typeof rawOption !== 'string' || !rawOption.trim()) {
                        issues.add(
                          `${questionPath}.options[${optionIndex}]`,
                          'Вариант ответа должен быть непустой строкой.',
                        );
                      } else if (rawOption.trim().length > 200) {
                        issues.add(
                          `${questionPath}.options[${optionIndex}]`,
                          'Слишком длинный вариант ответа (максимум 200 символов).',
                        );
                      } else {
                        options.push(rawOption.trim());
                      }
                    });
                  }

                  const correctValue = questionRecord.correct;
                  const optionCount = Array.isArray(optionsValue) ? optionsValue.length : 0;
                  let correct: number | undefined;
                  if (typeof correctValue !== 'number' || !Number.isInteger(correctValue)) {
                    issues.add(
                      `${questionPath}.correct`,
                      'Укажите номер правильного варианта в поле correct.',
                    );
                  } else if (correctValue < 0 || correctValue >= optionCount) {
                    issues.add(
                      `${questionPath}.correct`,
                      `correct должен быть от 0 до ${optionCount - 1}.`,
                    );
                  } else {
                    correct = correctValue;
                  }

                  const explanation = readString(
                    questionRecord,
                    'explanation',
                    `${questionPath}.explanation`,
                    false,
                    issues,
                    1000,
                  );

                  if (prompt && options.length >= 2 && correct !== undefined) {
                    questions.push({
                      prompt,
                      options,
                      correct,
                      ...(explanation ? { explanation } : {}),
                    });
                  }
                });
              }

              if (
                questions.length > 0 &&
                Array.isArray(questionsValue) &&
                questions.length === questionsValue.length
              ) {
                quiz = { pass_score: passScore, questions };
              }
            }
          }

          if (lessonTitle && lessonType && minutes !== undefined) {
            lessons.push({
              title: lessonTitle,
              type: lessonType,
              estimated_minutes: minutes,
              content,
              resources,
              ...(quiz ? { quiz } : {}),
              ...(skills.length > 0 ? { skills } : {}),
            });
          }
        });
      }

      if (moduleTitle) {
        modules.push({
          title: moduleTitle,
          ...(moduleDescription ? { description: moduleDescription } : {}),
          lessons,
        });
      }
    });
  }

  if (issues.issues.length > 0) return { ok: false, issues: issues.issues };

  const totalMinutes = modules.reduce(
    (sum, module) => sum + module.lessons.reduce((acc, lesson) => acc + lesson.estimated_minutes, 0),
    0,
  );
  const lessonsWithContent = modules.reduce(
    (sum, module) => sum + module.lessons.filter((lesson) => lesson.content.trim()).length,
    0,
  );

  if (lessonsWithContent === 0) {
    warnings.push('Ни в одном уроке нет содержания. Если это каркас — соберите материал по одному уроку на странице урока.');
  } else {
    const thinLessons = modules.flatMap((module) =>
      module.lessons
        .filter((lesson) => {
          const prose = lesson.content
            .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
            .replace(/https?:\/\/\S+/g, '')
            .replace(/[#>*_`~\\-]/g, ' ')
            .trim();
          return prose.length < 200;
        })
        .map((lesson) => lesson.title),
    );

    if (thinLessons.length > 0) {
      const preview = thinLessons.slice(0, 3).join('», «');
      warnings.push(
        thinLessons.length === 1
          ? `В уроке «${preview}» почти нет текста: похоже, модель отдала ссылки вместо материала.`
          : `В ${thinLessons.length} уроках почти нет текста (например, «${preview}») — модель отдала ссылки вместо материала.`,
      );
    }
  }
  if (totalMinutes > 60 * 40) {
    warnings.push('Курс длиннее 40 часов. Возможно, стоит разбить его на части.');
  }

  const quizWithoutQuestions = modules.flatMap((module) =>
    module.lessons
      .filter((lesson) => lesson.type === 'quiz' && !lesson.quiz)
      .map((lesson) => lesson.title),
  );
  if (quizWithoutQuestions.length > 0) {
    warnings.push(
      `В уроках-тестах нет вопросов: «${quizWithoutQuestions.slice(0, 3).join('», «')}». Добавьте поле quiz.`,
    );
  }

  const course: CourseBlueprint = {
    schema: SCHEMA_ID,
    title: title ?? '',
    ...(goal ? { goal } : {}),
    ...(audience ? { audience } : {}),
    ...(duration ? { duration } : {}),
    modules,
  };

  return { ok: true, course, warnings };
}
