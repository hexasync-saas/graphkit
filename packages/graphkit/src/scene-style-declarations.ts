export type WorkflowStyleDeclaration = readonly [name: string, value: string, priority: string];

const declaration = (name: string, value: string, priority: string) => `${name}:${value}${priority ? ' !important' : ''};`;

/**
 * Applies `entries` to `style` with the result of calling `style.setProperty(name, value, priority)` for each entry in
 * order: an existing property keeps its position, a new one is appended, the last entry for a property wins, an empty
 * value removes the property and an invalid value leaves the previous one. The entries are written with one `cssText`
 * parse, because a DOM may re-serialize the whole inline block on every `setProperty` call, which makes copying
 * several hundred computed longhands quadratic. One difference is order only: a DOM that moves a re-set physical
 * property after its logical counterpart (or the reverse) keeps it in place here; values and priorities are the same.
 */
export function setWorkflowStyleDeclarations(style: CSSStyleDeclaration, entries: Iterable<WorkflowStyleDeclaration>): void {
  const next = new Map<string, readonly [value: string, priority: string]>();
  for (const [name, value, priority] of entries) next.set(name, [value, priority]);
  if (!next.size) return;
  let text = ''; const previous = new Map<string, readonly [value: string, priority: string]>();
  for (let index = 0; index < style.length; index++) {
    const name = style.item(index); const value = style.getPropertyValue(name); const priority = style.getPropertyPriority(name);
    const replacement = next.get(name);
    // A longhand set through a shorthand that contains var() has no value of its own. Replacing it gives the same
    // result either way; keeping it needs the shorthand, which only sequential writes preserve.
    if (!value && !replacement?.[0]) { for (const [entry, [entryValue, entryPriority]] of next) style.setProperty(entry, entryValue, entryPriority); return; }
    if (!replacement) { text += declaration(name, value, priority); continue; }
    if (value) previous.set(name, [value, priority]); else previous.set(name, ['', '']);
    if (replacement[0]) text += declaration(name, replacement[0], replacement[1]);
  }
  for (const [name, [value, priority]] of next) if (value && !previous.has(name)) text += declaration(name, value, priority);
  style.cssText = text;
  // An invalid replacement is dropped by the parse; setProperty would have kept the previous declaration.
  for (const [name, [value]] of next) {
    const before = previous.get(name);
    if (value && before?.[0] && !style.getPropertyValue(name)) style.setProperty(name, before[0], before[1]);
  }
}
