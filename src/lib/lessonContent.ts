export interface LessonTaskSections {
  task?: string;
  criteria: string[];
}

/**
 * Достаёт из Markdown урока секции «Задание» и «Критерии готовности».
 * Course Blueprint v1 не имеет отдельных полей для задания, поэтому читаем
 * заголовки, если они уже есть в content; ничего не меняем и не дублируем текст.
 */
export function extractLessonTaskSections(content: string): LessonTaskSections | null {
  if (!content.trim()) return null;
  const taskLines: string[] = [];
  const criteriaLines: string[] = [];
  let current: 'task' | 'criteria' | null = null;

  for (const line of content.split(/\r?\n/)) {
    const heading = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) {
      const title = heading[1].trim().toLowerCase();
      if (title === 'задание' || title === 'задачи') current = 'task';
      else if (title.startsWith('критерии готовности') || title === 'критерии') current = 'criteria';
      else current = null;
      continue;
    }
    if (current === 'task') taskLines.push(line);
    else if (current === 'criteria') {
      const cleaned = line
        .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '')
        .trim();
      if (cleaned) criteriaLines.push(cleaned);
    }
  }

  const task = taskLines.join('\n').trim();
  if (!task && criteriaLines.length === 0) return null;
  return {
    ...(task ? { task } : {}),
    criteria: criteriaLines,
  };
}
