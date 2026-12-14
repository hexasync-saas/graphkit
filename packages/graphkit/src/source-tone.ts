/** Resolve a source-theme variable without overriding an explicit host palette. */
export function workflowSourceToneColor(
  tone: string | undefined,
  channel: 'bg' | 'fg',
  fallback: string,
  palette?: Readonly<Record<string, { background: string; color: string }>>,
): string {
  if (typeof tone !== 'string' || !/^[A-Za-z0-9_-]+$/.test(tone) || Object.hasOwn(palette ?? {}, tone)) return fallback;
  return `var(--graphkit-tone-${tone}-${channel}, ${fallback})`;
}
