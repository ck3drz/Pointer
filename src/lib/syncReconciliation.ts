import type {
  AppState,
  Course,
  CourseProgress,
  CourseTerm,
  CustomBlock,
  QuizResult,
} from '../types';
import type { TextAnnotation } from './annotations';
import type { NoteItem } from './notes';
import { emptyProgress } from './store';

type SyncEntity =
  | { kind: 'course'; key: string; courseId: string; value: Course }
  | {
      kind: 'progress';
      key: string;
      courseId: string;
      lessonKey: string;
      value: ProgressEntry;
    }
  | {
      kind: 'courseNote';
      key: string;
      courseId: string;
      value: CourseNoteEntry;
    }
  | {
      kind: 'schedule';
      key: string;
      courseId: string;
      lessonKey: string;
      value: string;
    };

interface ProgressEntry {
  done: boolean;
  doneAt: number | null;
  note: string | null;
  noteItems: NoteItem[];
  quiz: QuizResult | null;
}

interface CourseNoteEntry {
  note: string | null;
  noteItems: NoteItem[];
  blocks: CustomBlock[];
  term: CourseTerm | null;
  annotations: TextAnnotation[];
}

export interface SyncConflict {
  key: string;
  kind: SyncEntity['kind'] | 'block';
  courseId: string;
  lessonKey?: string;
  field?: string;
  local: unknown;
  remote: unknown;
  localGuard?: unknown;
  remoteGuard?: unknown;
}

export interface ConflictResolution {
  side: 'local' | 'remote';
  local: unknown;
  remote: unknown;
  localGuard?: unknown;
  remoteGuard?: unknown;
}

export type ConflictResolutions = Record<string, ConflictResolution>;

export interface ReconciliationResult {
  state: AppState;
  conflicts: SyncConflict[];
}

function equal(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function courseContent(course: Course): unknown {
  return {
    schema: course.schema,
    title: course.title,
    goal: course.goal,
    audience: course.audience,
    duration: course.duration,
    modules: course.modules,
  };
}

function sameCourseContent(left: Course, right: Course): boolean {
  return equal(courseContent(left), courseContent(right));
}

function entityKey(kind: SyncEntity['kind'], courseId: string, lessonKey?: string): string {
  return JSON.stringify([kind, courseId, lessonKey ?? null]);
}

function toEntities(state: AppState): Map<string, SyncEntity> {
  const entities = new Map<string, SyncEntity>();
  const courseIds = new Set(state.courses.map((course) => course.id));

  for (const course of state.courses) {
    const key = entityKey('course', course.id);
    entities.set(key, { kind: 'course', key, courseId: course.id, value: course });
  }

  for (const [courseId, progress] of Object.entries(state.progress)) {
    if (!courseIds.has(courseId)) continue;
    const lessonKeys = new Set([
      ...Object.keys(progress.done),
      ...Object.keys(progress.doneAt ?? {}),
      ...Object.keys(progress.notes),
      ...Object.keys(progress.lessonNoteItems ?? {}),
      ...Object.keys(progress.quiz ?? {}),
    ]);

    for (const lessonKey of lessonKeys) {
      const value: ProgressEntry = {
        done: Boolean(progress.done[lessonKey]),
        doneAt: progress.doneAt?.[lessonKey] ?? null,
        note: progress.notes[lessonKey] ?? null,
        noteItems: progress.lessonNoteItems?.[lessonKey] ?? [],
        quiz: progress.quiz?.[lessonKey] ?? null,
      };
      const key = entityKey('progress', courseId, lessonKey);
      entities.set(key, { kind: 'progress', key, courseId, lessonKey, value });
    }

    const note = progress.courseNote?.trim() ? progress.courseNote : null;
    const noteItems = progress.courseNoteItems ?? [];
    const blocks = progress.blocks ?? [];
    const term = progress.term ?? null;
    const annotations = progress.annotations ?? [];
    if (
      note !== null ||
      noteItems.length > 0 ||
      blocks.length > 0 ||
      term !== null ||
      annotations.length > 0
    ) {
      const key = entityKey('courseNote', courseId);
      entities.set(key, {
        kind: 'courseNote',
        key,
        courseId,
        value: { note, noteItems, blocks, term, annotations },
      });
    }
  }

  for (const [key, dueDate] of Object.entries(state.schedule)) {
    const separator = key.indexOf('::');
    if (separator <= 0) continue;
    const courseId = key.slice(0, separator);
    const lessonKey = key.slice(separator + 2);
    if (!courseIds.has(courseId) || !lessonKey) continue;
    const entityId = entityKey('schedule', courseId, lessonKey);
    entities.set(entityId, {
      kind: 'schedule',
      key: entityId,
      courseId,
      lessonKey,
      value: dueDate,
    });
  }

  return entities;
}

function conflictKey(entity: SyncEntity, field?: string): string {
  return field ? `${entity.key}:${field}` : entity.key;
}

function mergeValue<T>(
  entity: SyncEntity,
  field: string | undefined,
  base: T | null,
  local: T | null,
  remote: T | null,
  resolutions: ConflictResolutions,
  conflicts: SyncConflict[],
  defaultSide: 'local' | 'remote',
): T | null {
  if (equal(local, remote)) return local;
  if (equal(local, base)) return remote;
  if (equal(remote, base)) return local;

  const key = conflictKey(entity, field);
  const resolution = resolutions[key];
  if (
    resolution &&
    equal(resolution.local, local) &&
    equal(resolution.remote, remote)
  ) {
    return resolution.side === 'local' ? local : remote;
  }

  conflicts.push({
    key,
    kind: entity.kind,
    courseId: entity.courseId,
    ...(entity.kind === 'progress' || entity.kind === 'schedule'
      ? { lessonKey: entity.lessonKey }
      : {}),
    ...(field ? { field } : {}),
    local,
    remote,
  });
  return defaultSide === 'remote' ? remote : local;
}

function mergeNoteItems(
  entity: SyncEntity,
  field: string,
  base: NoteItem[] | undefined,
  local: NoteItem[] | undefined,
  remote: NoteItem[] | undefined,
  resolutions: ConflictResolutions,
  conflicts: SyncConflict[],
  defaultSide: 'local' | 'remote',
): NoteItem[] {
  const baseById = new Map((base ?? []).map((item) => [item.id, item]));
  const localById = new Map((local ?? []).map((item) => [item.id, item]));
  const remoteById = new Map((remote ?? []).map((item) => [item.id, item]));
  const result: NoteItem[] = [];
  for (const id of new Set([
    ...baseById.keys(),
    ...localById.keys(),
    ...remoteById.keys(),
  ])) {
    const itemEntity = { ...entity, key: `${entity.key}:${field}:${id}` };
    const item = mergeValue(
      itemEntity,
      field,
      baseById.get(id) ?? null,
      localById.get(id) ?? null,
      remoteById.get(id) ?? null,
      resolutions,
      conflicts,
      defaultSide,
    );
    if (item) result.push(item);
  }
  return result;
}

function mergeProgress(
  entity: Extract<SyncEntity, { kind: 'progress' }>,
  base: ProgressEntry | null,
  local: ProgressEntry | null,
  remote: ProgressEntry | null,
  resolutions: ConflictResolutions,
  conflicts: SyncConflict[],
  defaultSide: 'local' | 'remote',
): ProgressEntry {
  const empty = { done: false, doneAt: null, note: null, noteItems: [], quiz: null };
  const b = base ?? empty;
  const l = local ?? empty;
  const r = remote ?? empty;

  const done = mergeValue(entity, 'done', b.done, l.done, r.done, resolutions, conflicts, defaultSide);
  const doneAt = mergeTimestamp(entity, b.doneAt, l.doneAt, r.doneAt, resolutions, conflicts, defaultSide);
  const note = mergeValue(entity, 'note', b.note, l.note, r.note, resolutions, conflicts, defaultSide);
  const noteItems = mergeNoteItems(
    entity,
    'noteItem',
    b.noteItems,
    l.noteItems,
    r.noteItems,
    resolutions,
    conflicts,
    defaultSide,
  );
  const quiz = mergeQuiz(entity, b.quiz, l.quiz, r.quiz, resolutions, conflicts, defaultSide);

  return {
    done: done ?? false,
    doneAt,
    note,
    noteItems,
    quiz,
  };
}

function mergeTimestamp(
  entity: SyncEntity,
  base: number | null,
  local: number | null,
  remote: number | null,
  resolutions: ConflictResolutions,
  conflicts: SyncConflict[],
  defaultSide: 'local' | 'remote',
): number | null {
  if (equal(local, remote)) return local;
  if (equal(local, base)) return remote;
  if (equal(remote, base)) return local;
  if (local !== null && remote !== null) return Math.max(local, remote);
  return mergeValue(entity, 'doneAt', base, local, remote, resolutions, conflicts, defaultSide);
}

function mergeQuiz(
  entity: SyncEntity,
  base: QuizResult | null,
  local: QuizResult | null,
  remote: QuizResult | null,
  resolutions: ConflictResolutions,
  conflicts: SyncConflict[],
  defaultSide: 'local' | 'remote',
): QuizResult | null {
  if (equal(local, remote)) return local;
  if (equal(local, base)) return remote;
  if (equal(remote, base)) return local;
  if (!local || !remote) {
    return mergeValue(entity, 'quiz', base, local, remote, resolutions, conflicts, defaultSide);
  }

  const baseAttempts = base?.attempts ?? 0;
  const lastScore = mergeValue(
    entity,
    'quiz.lastScore',
    base?.lastScore ?? null,
    local.lastScore,
    remote.lastScore,
    resolutions,
    conflicts,
    defaultSide,
  );
  return {
    bestScore: Math.max(local.bestScore, remote.bestScore),
    lastScore: lastScore ?? local.lastScore,
    attempts:
      baseAttempts +
      Math.max(0, local.attempts - baseAttempts) +
      Math.max(0, remote.attempts - baseAttempts),
    passed: local.passed || remote.passed,
    updatedAt: Math.max(local.updatedAt, remote.updatedAt),
  };
}

function mergeCourseNote(
  entity: Extract<SyncEntity, { kind: 'courseNote' }>,
  base: CourseNoteEntry | null,
  local: CourseNoteEntry | null,
  remote: CourseNoteEntry | null,
  resolutions: ConflictResolutions,
  conflicts: SyncConflict[],
  defaultSide: 'local' | 'remote',
): CourseNoteEntry {
  const note = mergeValue(
    entity,
    'note',
    base?.note ?? null,
    local?.note ?? null,
    remote?.note ?? null,
    resolutions,
    conflicts,
    defaultSide,
  );
  const term = mergeValue(
    entity,
    'term',
    base?.term ?? null,
    local?.term ?? null,
    remote?.term ?? null,
    resolutions,
    conflicts,
    defaultSide,
  );
  const noteItems = mergeNoteItems(
    entity,
    'courseNoteItem',
    base?.noteItems,
    local?.noteItems,
    remote?.noteItems,
    resolutions,
    conflicts,
    defaultSide,
  );

  const baseBlocks = new Map((base?.blocks ?? []).map((block) => [block.id, block]));
  const localBlocks = new Map((local?.blocks ?? []).map((block) => [block.id, block]));
  const remoteBlocks = new Map((remote?.blocks ?? []).map((block) => [block.id, block]));
  const blocks: CustomBlock[] = [];

  for (const id of new Set([...baseBlocks.keys(), ...localBlocks.keys(), ...remoteBlocks.keys()])) {
    const blockEntity = { ...entity, key: `${entity.key}:block:${id}` };
    const block = mergeValue(
      blockEntity,
      'block',
      baseBlocks.get(id) ?? null,
      localBlocks.get(id) ?? null,
      remoteBlocks.get(id) ?? null,
      resolutions,
      conflicts,
      defaultSide,
    );
    if (block) blocks.push(block);
  }

  const baseAnnotations = new Map((base?.annotations ?? []).map((item) => [item.id, item]));
  const localAnnotations = new Map((local?.annotations ?? []).map((item) => [item.id, item]));
  const remoteAnnotations = new Map((remote?.annotations ?? []).map((item) => [item.id, item]));
  const annotations: TextAnnotation[] = [];

  for (const id of new Set([
    ...baseAnnotations.keys(),
    ...localAnnotations.keys(),
    ...remoteAnnotations.keys(),
  ])) {
    const annotationEntity = { ...entity, key: `${entity.key}:annotation:${id}` };
    const annotation = mergeValue(
      annotationEntity,
      'annotation',
      baseAnnotations.get(id) ?? null,
      localAnnotations.get(id) ?? null,
      remoteAnnotations.get(id) ?? null,
      resolutions,
      conflicts,
      defaultSide,
    );
    if (annotation) annotations.push(annotation);
  }

  return { note, noteItems, blocks, term, annotations };
}

function courseBundleChanged(
  base: Map<string, SyncEntity>,
  side: Map<string, SyncEntity>,
  courseId: string,
): boolean {
  const courseKey = entityKey('course', courseId);
  const baseCourse = base.get(courseKey);
  const sideCourse = side.get(courseKey);
  if (
    baseCourse?.kind !== 'course' ||
    sideCourse?.kind !== 'course' ||
    !sameCourseContent(baseCourse.value, sideCourse.value)
  ) {
    return true;
  }

  return !equal(courseBundleSnapshot(base, courseId), courseBundleSnapshot(side, courseId));
}

function courseBundleSnapshot(
  entities: Map<string, SyncEntity>,
  courseId: string,
): unknown[] {
  return [...entities.values()]
      .filter((entity) => entity.kind !== 'course' && entity.courseId === courseId)
      .map((entity) => [entity.key, entity.value] as const)
      .sort(([left], [right]) => left.localeCompare(right));
}

export function reconcileAppState(
  baseState: AppState,
  localState: AppState,
  remoteState: AppState,
  resolutions: ConflictResolutions = {},
  defaultSide: 'local' | 'remote' = 'local',
): ReconciliationResult {
  const base = toEntities(baseState);
  const local = toEntities(localState);
  const remote = toEntities(remoteState);
  const conflicts: SyncConflict[] = [];
  const merged = new Map<string, SyncEntity>();
  const courseDecisions = new Map<string, 'local' | 'remote'>();

  const allKeys = new Set([...base.keys(), ...local.keys(), ...remote.keys()]);
  const courseKeys = [...allKeys].filter((key) =>
    [base, local, remote].some((entities) => entities.get(key)?.kind === 'course'),
  );

  for (const key of courseKeys) {
    const baseEntity = base.get(key) ?? null;
    const localEntity = local.get(key) ?? null;
    const remoteEntity = remote.get(key) ?? null;
    const entity = localEntity ?? remoteEntity ?? baseEntity;
    if (entity?.kind !== 'course') continue;

    const b = baseEntity?.kind === 'course' ? baseEntity.value : null;
    const l = localEntity?.kind === 'course' ? localEntity.value : null;
    const r = remoteEntity?.kind === 'course' ? remoteEntity.value : null;
    const localDeletedWithChanges = b !== null && l === null && r !== null &&
      courseBundleChanged(base, remote, entity.courseId);
    const remoteDeletedWithChanges = b !== null && r === null && l !== null &&
      courseBundleChanged(base, local, entity.courseId);
    let value: Course | null;

    if (localDeletedWithChanges || remoteDeletedWithChanges) {
      const resolution = resolutions[key];
      if (
        resolution &&
        equal(resolution.local, l) &&
        equal(resolution.remote, r) &&
        equal(resolution.localGuard, courseBundleSnapshot(local, entity.courseId)) &&
        equal(resolution.remoteGuard, courseBundleSnapshot(remote, entity.courseId))
      ) {
        courseDecisions.set(entity.courseId, resolution.side);
        value = resolution.side === 'local' ? l : r;
      } else {
        conflicts.push({
          key,
          kind: 'course',
          courseId: entity.courseId,
          local: l,
          remote: r,
          localGuard: courseBundleSnapshot(local, entity.courseId),
          remoteGuard: courseBundleSnapshot(remote, entity.courseId),
        });
        courseDecisions.set(entity.courseId, defaultSide);
        value = defaultSide === 'remote' ? r : l;
      }
    } else if (l && r && sameCourseContent(l, r)) {
      value = l;
    } else {
      value = mergeValue(entity, undefined, b, l, r, resolutions, conflicts, defaultSide);
    }
    if (value) merged.set(key, { ...entity, value });
  }

  for (const key of allKeys) {
    const baseEntity = base.get(key) ?? null;
    const localEntity = local.get(key) ?? null;
    const remoteEntity = remote.get(key) ?? null;
    const entity = localEntity ?? remoteEntity ?? baseEntity;
    if (!entity || entity.kind === 'course') continue;

    const courseDecision = courseDecisions.get(entity.courseId);
    if (courseDecision) {
      const chosenEntity = (courseDecision === 'local' ? local : remote).get(key);
      if (chosenEntity) merged.set(key, chosenEntity);
      continue;
    }

    if (entity.kind === 'progress') {
      const value = mergeProgress(
        entity,
        baseEntity?.kind === 'progress' ? baseEntity.value : null,
        localEntity?.kind === 'progress' ? localEntity.value : null,
        remoteEntity?.kind === 'progress' ? remoteEntity.value : null,
        resolutions,
        conflicts,
        defaultSide,
      );
      if (
        value.done ||
        value.doneAt !== null ||
        value.note !== null ||
        value.noteItems.length > 0 ||
        value.quiz !== null
      ) {
        merged.set(key, { ...entity, value });
      }
      continue;
    }

    if (entity.kind === 'courseNote') {
      const value = mergeCourseNote(
        entity,
        baseEntity?.kind === 'courseNote' ? baseEntity.value : null,
        localEntity?.kind === 'courseNote' ? localEntity.value : null,
        remoteEntity?.kind === 'courseNote' ? remoteEntity.value : null,
        resolutions,
        conflicts,
        defaultSide,
      );
      if (
        value.note !== null ||
        value.noteItems.length > 0 ||
        value.blocks.length > 0 ||
        value.term !== null ||
        value.annotations.length > 0
      ) {
        merged.set(key, { ...entity, value });
      }
      continue;
    }

    const value = mergeValue(
      entity,
      undefined,
      baseEntity?.kind === 'schedule' ? baseEntity.value : null,
      localEntity?.kind === 'schedule' ? localEntity.value : null,
      remoteEntity?.kind === 'schedule' ? remoteEntity.value : null,
      resolutions,
      conflicts,
      defaultSide,
    );
    if (value !== null) merged.set(key, { ...entity, value });
  }

  for (const [key, entity] of merged) {
    if (entity.kind !== 'course' && !merged.has(entityKey('course', entity.courseId))) {
      merged.delete(key);
    }
  }

  return { state: fromEntities(merged, localState), conflicts };
}

function fromEntities(entities: Map<string, SyncEntity>, localState: AppState): AppState {
  const courses: Course[] = [];
  const progress: Record<string, CourseProgress> = {};
  const schedule: Record<string, string> = {};

  for (const entity of entities.values()) {
    if (entity.kind === 'course') {
      courses.push(entity.value);
    } else if (entity.kind === 'progress') {
      const value = entity.value;
      const current = progress[entity.courseId] ?? emptyProgress();
      progress[entity.courseId] = {
        ...current,
        done: value.done ? { ...current.done, [entity.lessonKey]: true } : current.done,
        doneAt:
          value.doneAt === null
            ? current.doneAt
            : { ...(current.doneAt ?? {}), [entity.lessonKey]: value.doneAt },
        notes:
          value.note === null
            ? current.notes
            : { ...current.notes, [entity.lessonKey]: value.note },
        ...(value.noteItems.length > 0
          ? {
              lessonNoteItems: {
                ...(current.lessonNoteItems ?? {}),
                [entity.lessonKey]: value.noteItems,
              },
            }
          : {}),
        quiz:
          value.quiz === null
            ? current.quiz
            : { ...(current.quiz ?? {}), [entity.lessonKey]: value.quiz },
      };
    } else if (entity.kind === 'courseNote') {
      const current = progress[entity.courseId] ?? emptyProgress();
      progress[entity.courseId] = {
        ...current,
        courseNote: entity.value.note ?? '',
        ...(entity.value.noteItems.length > 0 ? { courseNoteItems: entity.value.noteItems } : {}),
        blocks: entity.value.blocks,
        ...(entity.value.term ? { term: entity.value.term } : {}),
        ...(entity.value.annotations.length > 0 ? { annotations: entity.value.annotations } : {}),
      };
    } else {
      schedule[`${entity.courseId}::${entity.lessonKey}`] = entity.value;
    }
  }

  // Поля, которые живут только на этом устройстве (не синхронизируются), возвращаем
  // из локального состояния: lastOpenedAt нужна сортировке курсов.
  for (const course of courses) {
    const localProgress = localState.progress[course.id];
    if (!localProgress) continue;
    const extras: Partial<CourseProgress> = {};
    if (typeof localProgress.lastOpenedAt === 'number') {
      extras.lastOpenedAt = localProgress.lastOpenedAt;
    }
    if (Object.keys(extras).length === 0) continue;
    progress[course.id] = {
      ...(progress[course.id] ?? emptyProgress()),
      ...extras,
    };
  }

  return { courses, progress, schedule };
}
