export function courseHref(courseId: string): string {
  return `#/course/${courseId}`;
}

export function lessonHref(courseId: string, moduleIndex: number, lessonIndex: number): string {
  return `#/course/${courseId}/lesson/${moduleIndex}/${lessonIndex}`;
}

export function coursePrintHref(courseId: string): string {
  return `#/course/${courseId}/print`;
}

export function lessonPrintHref(courseId: string, moduleIndex: number, lessonIndex: number): string {
  return `#/course/${courseId}/lesson/${moduleIndex}/${lessonIndex}/print`;
}

export function safeReturnTo(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const path = value.startsWith('#') ? value.slice(1) : value;
  if (!path.startsWith('/') || path.startsWith('//')) return undefined;
  if (path.includes('\\') || /[\r\n]/.test(path)) return undefined;
  if (!/^\/(?:$|ai(?:\?|$)|import(?:\?|$)|course\/[\w-]+(?:\/lesson\/\d+\/\d+)?(?:\?|$)|help(?:\?|$)|account(?:\/ai)?(?:\?|$))/.test(path)) {
    return undefined;
  }
  return path;
}

export function accountAiHref(returnTo?: string, action?: string): string {
  const params = new URLSearchParams();
  if (returnTo) params.set('returnTo', returnTo.startsWith('#') ? returnTo.slice(1) : returnTo);
  if (action) params.set('action', action);
  const query = params.toString();
  return `#/account/ai${query ? `?${query}` : ''}`;
}

/** Путь для присваивания в window.location.hash: без ведущего «#». */
export function hashPathWithAction(path: string, action?: string): string {
  const base = path.startsWith('#') ? path.slice(1) : path;
  const normalized = base.startsWith('/') ? base : `/${base}`;
  if (!action) return normalized;
  return `${normalized}${normalized.includes('?') ? '&' : '?'}action=${encodeURIComponent(action)}`;
}
