/**
 * Resolve a CSS custom property to its computed value for contexts that need
 * concrete color strings (canvas 2D drawing). Falls back if unset (e.g. SSR
 * or tests without a stylesheet).
 */
export function cssVar(name: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}
