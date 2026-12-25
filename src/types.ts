import type { TextAnnotation } from './lib/annotations';
import type { NoteItem } from './lib/notes';
export const SCHEMA_ID = 'course-blueprint/v1' as const;

export type LessonType =
  | 'reading'
  | 'video'
  | 'exercise'
  | 'quiz'
  | 'project'
  | 'resource';

export interface LessonResource {
  title: string;
  url: string;
}

export interface Lesson {
  title: string;
  type: LessonType;
  estimated_minutes: number;
  content: string;
  resources: LessonResource[];
  quiz?: Quiz;
  /** Короткие результаты обучения: что человек сможет после урока. */
  skills?: string[];
}

export interface QuizQuestion {
  prompt: string;
  options: string[];
  correct: number;
  explanation?: string;
}

export interface Quiz {
  pass_score: number;
  questions: QuizQuestion[];
}

export interface CourseModule {
  title: string;
  description?: string;
  lessons: Lesson[];
}

export interface CourseBlueprint {
  schema: typeof SCHEMA_ID;
  title: string;
  goal?: string;
  audience?: string;
  duration?: string;
  modules: CourseModule[];
}

export interface Course extends CourseBlueprint {
  id: string;
  createdAt: number;
  source: 'import' | 'demo';
}

export interface QuizResult {
  bestScore: number;
  lastScore: number;
  attempts: number;
  passed: boolean;
  updatedAt: number;
}

export interface CourseProgress {
  done: Record<string, true>;
  notes: Record<string, string>;
  lessonNoteItems?: Record<string, NoteItem[]>;
  courseNote?: string;
  courseNoteItems?: NoteItem[];
  blocks?: CustomBlock[];
  quiz?: Record<string, QuizResult>;
  doneAt?: Record<string, number>;
  lastOpenedAt?: number;
  /** Позиция чтения по ключу урока (`<moduleIndex>.<lessonIndex>`) в пикселях прокрутки. */
  readingPositions?: Record<string, number>;
  term?: CourseTerm;
  annotations?: TextAnnotation[];
}

/** Даты в формате YYYY-MM-DD: когда начали курс и когда должны закончить. */
export interface CourseTerm {
  start: string;
  deadline: string;
}

export interface CustomBlock {
  id: string;
  title: string;
  content: string;
  createdAt: number;
}

export type Schedule = Record<string, string>;

export interface AppState {
  courses: Course[];
  progress: Record<string, CourseProgress>;
  schedule: Schedule;
}

export type Route =
  | { name: 'library' }
  | { name: 'schedule' }
  | { name: 'welcome' }
  | { name: 'about' }
  | { name: 'import' }
  | { name: 'ai' }
  | { name: 'format' }
  | { name: 'help' }
  | { name: 'demo' }
  | { name: 'login' }
  | { name: 'account' }
  | { name: 'accountAi'; returnTo?: string; action?: string }
  | { name: 'settings'; section?: string }
  | { name: 'ready'; id: string }
  | { name: 'print'; courseId: string; moduleIndex?: number; lessonIndex?: number }
  | { name: 'course'; id: string }
  | {
      name: 'lesson';
      courseId: string;
      moduleIndex: number;
      lessonIndex: number;
      action?: string;
    }
  | { name: 'notFound' };
