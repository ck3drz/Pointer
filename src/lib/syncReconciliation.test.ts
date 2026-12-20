import { describe, expect, it } from 'vitest';
import { demoBlueprint } from '../data/demo';
import { createCourse, emptyProgress } from './store';
import { reconcileAppState, type ConflictResolutions } from './syncReconciliation';
import type { AppState, Course } from '../types';

function state(course?: Course): AppState {
  return {
    courses: course ? [course] : [],
    progress: course ? { [course.id]: emptyProgress() } : {},
    schedule: {},
  };
}

describe('reconcileAppState', () => {
  it('keeps non-conflicting courses from both devices', () => {
    const localCourse = createCourse(demoBlueprint, 'import');
    const remoteCourse = createCourse(demoBlueprint, 'import');

    const result = reconcileAppState(state(), state(localCourse), state(remoteCourse));

    expect(result.conflicts).toEqual([]);
    expect(result.state.courses.map((course) => course.id).sort()).toEqual(
      [localCourse.id, remoteCourse.id].sort(),
    );
  });

  it('keeps a newly set course term through sync with an older cloud snapshot', () => {
    const course = createCourse(demoBlueprint, 'import');
    const base = state(course);
    const local = structuredClone(base);
    local.progress[course.id].term = { start: '2026-12-15', deadline: '2027-01-12' };
    const remote = structuredClone(base);

    const result = reconcileAppState(base, local, remote);

    expect(result.conflicts).toEqual([]);
    expect(result.state.progress[course.id].term).toEqual(local.progress[course.id].term);
  });

  it('сохраняет локальную метку открытия курса при синхронизации', () => {
    const course = createCourse(demoBlueprint, 'import');
    const base = state(course);
    const local = structuredClone(base);
    local.progress[course.id].lastOpenedAt = 12345;
    const remote = structuredClone(base);
    remote.progress[course.id].done['0.0'] = true;

    const result = reconcileAppState(base, local, remote);

    expect(result.conflicts).toEqual([]);
    expect(result.state.progress[course.id].lastOpenedAt).toBe(12345);
    expect(result.state.progress[course.id].done['0.0']).toBe(true);
  });

  it('объединяет аннотации с разных устройств и оставляет конфликт редактирования на выбор', () => {
    const course = createCourse(demoBlueprint, 'import');
    const base = state(course);
    const annotation = {
      id: 'a1',
      lessonKey: '0.0',
      blockIndex: 0,
      selectedText: 'цикл',
      startOffset: 0,
      endOffset: 4,
      type: 'highlight' as const,
      createdAt: 1,
      updatedAt: 1,
    };
    const local = structuredClone(base);
    local.progress[course.id].annotations = [annotation];
    const remote = structuredClone(base);
    remote.progress[course.id].annotations = [
      { ...annotation, id: 'a2', selectedText: 'условие', startOffset: 5, endOffset: 12 },
    ];

    const merged = reconcileAppState(base, local, remote);
    expect(merged.conflicts).toEqual([]);
    expect(merged.state.progress[course.id].annotations?.map((item) => item.id).sort()).toEqual([
      'a1',
      'a2',
    ]);

    const changedLocal = structuredClone(base);
    changedLocal.progress[course.id].annotations = [{ ...annotation, noteText: 'Моя заметка' }];
    const changedRemote = structuredClone(base);
    changedRemote.progress[course.id].annotations = [{ ...annotation, noteText: 'Чужая заметка' }];
    const conflicted = reconcileAppState(base, changedLocal, changedRemote);
    expect(conflicted.conflicts.map((conflict) => conflict.field)).toEqual(['annotation']);
  });

  it('сохраняет локальные выделения при синхронизации с облаком', () => {
    const course = createCourse(demoBlueprint, 'import');
    const base = state(course);
    const local = structuredClone(base);
    local.progress[course.id].annotations = [
      {
        id: 'a1',
        lessonKey: '0.0',
        blockIndex: 0,
        selectedText: 'цикл',
        startOffset: 0,
        endOffset: 4,
        type: 'highlight',
        createdAt: 1,
        updatedAt: 1,
      },
    ];
    const remote = structuredClone(base);
    remote.progress[course.id].done['0.0'] = true;

    const result = reconcileAppState(base, local, remote);

    expect(result.conflicts).toEqual([]);
    expect(result.state.progress[course.id].annotations).toEqual(local.progress[course.id].annotations);
    expect(result.state.progress[course.id].done['0.0']).toBe(true);
  });

  it('не возвращает выделения удалённого курса', () => {
    const course = createCourse(demoBlueprint, 'import');
    const base = state(course);
    const local = structuredClone(base);
    local.progress[course.id].annotations = [
      {
        id: 'a1',
        lessonKey: '0.0',
        blockIndex: 0,
        selectedText: 'цикл',
        startOffset: 0,
        endOffset: 4,
        type: 'highlight',
        createdAt: 1,
        updatedAt: 1,
      },
    ];
    local.progress[course.id].notes['0.0'] = 'Локальная правка';
    const remote = state();

    const unresolved = reconcileAppState(base, local, remote);
    const conflict = unresolved.conflicts[0];
    const resolutions: ConflictResolutions = {
      [conflict.key]: {
        side: 'remote',
        local: conflict.local,
        remote: conflict.remote,
        localGuard: conflict.localGuard,
        remoteGuard: conflict.remoteGuard,
      },
    };
    const result = reconcileAppState(base, local, remote, resolutions);

    expect(result.conflicts).toEqual([]);
    expect(result.state.courses).toEqual([]);
    expect(result.state.progress[course.id]).toBeUndefined();
  });

  it('не возвращает метку открытия удалённого курса', () => {
    const course = createCourse(demoBlueprint, 'import');
    const base = state(course);
    base.progress[course.id].notes['0.0'] = 'Исходная заметка';
    const local = structuredClone(base);
    local.progress[course.id].lastOpenedAt = 12345;
    local.progress[course.id].notes['0.0'] = 'Локальная правка';
    const remote = state();

    const unresolved = reconcileAppState(base, local, remote);
    const conflict = unresolved.conflicts[0];
    const resolutions: ConflictResolutions = {
      [conflict.key]: {
        side: 'remote',
        local: conflict.local,
        remote: conflict.remote,
        localGuard: conflict.localGuard,
        remoteGuard: conflict.remoteGuard,
      },
    };
    const result = reconcileAppState(base, local, remote, resolutions);

    expect(result.conflicts).toEqual([]);
    expect(result.state.courses).toEqual([]);
    expect(result.state.progress[course.id]).toBeUndefined();
  });

  it('requires an explicit choice when the same course ID has different content', () => {
    const localCourse = createCourse(demoBlueprint, 'import');
    const remoteCourse = structuredClone(localCourse);
    remoteCourse.title = 'Другая версия';
    const base = state();
    const local = state(localCourse);
    const remote = state(remoteCourse);

    const unresolved = reconcileAppState(base, local, remote);
    expect(unresolved.conflicts).toHaveLength(1);
    expect(unresolved.conflicts[0].kind).toBe('course');

    const resolutions: ConflictResolutions = {
      [unresolved.conflicts[0].key]: {
        side: 'remote',
        local: unresolved.conflicts[0].local,
        remote: unresolved.conflicts[0].remote,
      },
    };
    const resolved = reconcileAppState(base, local, remote, resolutions);

    expect(resolved.conflicts).toEqual([]);
    expect(resolved.state.courses[0].title).toBe(remoteCourse.title);
  });

  it('combines compatible lesson progress and keeps divergent notes and dates unresolved', () => {
    const course = createCourse(demoBlueprint, 'import');
    const base = state(course);
    base.progress[course.id].doneAt = { '0.0': 1 };
    base.progress[course.id].quiz!['0.0'] = {
      bestScore: 50,
      lastScore: 50,
      attempts: 1,
      passed: false,
      updatedAt: 1,
    };
    const local = structuredClone(base);
    local.progress[course.id].done['0.0'] = true;
    local.progress[course.id].doneAt!['0.0'] = 2;
    local.progress[course.id].notes['0.0'] = 'Локальная заметка';
    local.progress[course.id].quiz!['0.0'] = {
      bestScore: 70,
      lastScore: 70,
      attempts: 2,
      passed: false,
      updatedAt: 2,
    };
    local.schedule[`${course.id}::0.0`] = '2026-12-15';

    const remote = structuredClone(base);
    remote.progress[course.id].done['0.0'] = true;
    remote.progress[course.id].doneAt!['0.0'] = 3;
    remote.progress[course.id].notes['0.0'] = 'Облачная заметка';
    remote.progress[course.id].quiz!['0.0'] = {
      bestScore: 80,
      lastScore: 70,
      attempts: 2,
      passed: true,
      updatedAt: 3,
    };
    remote.schedule[`${course.id}::0.0`] = '2026-12-16';

    const result = reconcileAppState(base, local, remote);

    expect(result.state.progress[course.id].done['0.0']).toBe(true);
    expect(result.state.progress[course.id].doneAt!['0.0']).toBe(3);
    expect(result.state.progress[course.id].quiz!['0.0']).toMatchObject({
      bestScore: 80,
      lastScore: 70,
      attempts: 3,
      passed: true,
    });
    expect(result.conflicts.map((conflict) => conflict.kind)).toContain('progress');
    expect(result.conflicts.map((conflict) => conflict.kind)).toContain('schedule');
    expect(result.conflicts).toHaveLength(2);
  });

  it('does not apply a stale conflict choice after either side changes', () => {
    const localCourse = createCourse(demoBlueprint, 'import');
    const remoteCourse = structuredClone(localCourse);
    remoteCourse.title = 'Облако';
    const local = state(localCourse);
    const remote = state(remoteCourse);
    const conflict = reconcileAppState(state(), local, remote).conflicts[0];
    const resolutions: ConflictResolutions = {
      [conflict.key]: {
        side: 'remote',
        local: conflict.local,
        remote: conflict.remote,
      },
    };
    const changedRemote = structuredClone(remote);
    changedRemote.courses[0].title = 'Новое облачное изменение';

    const result = reconcileAppState(state(), local, changedRemote, resolutions);

    expect(result.conflicts).toHaveLength(1);
    expect(result.state.courses[0].title).toBe(localCourse.title);
  });

  it('requires a choice before deleting a course with changed data and detects stale choices', () => {
    const course = createCourse(demoBlueprint, 'import');
    const base = state(course);
    base.progress[course.id].notes['0.0'] = 'Исходная заметка';
    const local = structuredClone(base);
    local.progress[course.id].notes['0.0'] = 'Новое локальное изменение';
    const remote = state();

    const unresolved = reconcileAppState(base, local, remote);
    expect(unresolved.conflicts).toHaveLength(1);
    const conflict = unresolved.conflicts[0];
    expect(conflict.kind).toBe('course');

    const localChoice: ConflictResolutions = {
      [conflict.key]: {
        side: 'local',
        local: conflict.local,
        remote: conflict.remote,
        localGuard: conflict.localGuard,
        remoteGuard: conflict.remoteGuard,
      },
    };
    const keptLocal = reconcileAppState(base, local, remote, localChoice);
    expect(keptLocal.conflicts).toEqual([]);
    expect(keptLocal.state.courses).toHaveLength(1);
    expect(keptLocal.state.progress[course.id].notes['0.0']).toBe('Новое локальное изменение');

    const remoteChoice: ConflictResolutions = {
      [conflict.key]: { ...localChoice[conflict.key], side: 'remote' },
    };
    const keptRemote = reconcileAppState(base, local, remote, remoteChoice);
    expect(keptRemote.conflicts).toEqual([]);
    expect(keptRemote.state.courses).toEqual([]);
    expect(keptRemote.state.progress).toEqual({});

    const changedLocal = structuredClone(local);
    changedLocal.progress[course.id].notes['0.0'] = 'Изменилось после выбора';
    expect(reconcileAppState(base, changedLocal, remote, localChoice).conflicts).toHaveLength(1);
  });

  it('keeps local additions while taking the cloud side of conflicted fields', () => {
    const course = createCourse(demoBlueprint, 'import');
    const base = state(course);
    base.progress[course.id].notes['0.0'] = 'Исходная заметка';
    const local = structuredClone(base);
    local.progress[course.id].notes['0.0'] = 'Локальная правка';
    local.progress[course.id].notes['0.1'] = 'Новая локальная заметка';
    local.progress[course.id].done['0.2'] = true;
    local.schedule[`${course.id}::0.0`] = '2026-12-20';
    const remote = structuredClone(base);
    remote.progress[course.id].notes['0.0'] = 'Облачная правка';

    const localFirst = reconcileAppState(base, local, remote);
    const cloudSafe = reconcileAppState(base, local, remote, {}, 'remote');

    expect(localFirst.conflicts.map((conflict) => conflict.field)).toEqual(['note']);
    expect(localFirst.state.progress[course.id].notes['0.0']).toBe('Локальная правка');
    expect(cloudSafe.state.progress[course.id].notes['0.0']).toBe('Облачная правка');
    expect(cloudSafe.state.progress[course.id].notes['0.1']).toBe('Новая локальная заметка');
    expect(cloudSafe.state.progress[course.id].done['0.2']).toBe(true);
    expect(cloudSafe.state.schedule[`${course.id}::0.0`]).toBe('2026-12-20');
  });
});
