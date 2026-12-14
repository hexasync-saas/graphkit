export type WorkflowKeyPressFilter =
  | boolean
  | null
  | string
  | readonly string[]
  | ((event: KeyboardEvent) => boolean);
export interface WorkflowKeyPressOptions {
  /** Listener scope. Defaults to document in a browser. */
  target?: EventTarget;
  /** Browser realm for a generic target without an owner document, especially in SSR hosts. */
  window?: Window;
  /** Modifier chords inside editable controls are observed when true. Defaults to true. */
  actInsideInputWithModifier?: boolean;
  /** Opt in to cancelling matched keys, excluding browser chords and editable/native controls. */
  preventDefault?: boolean;
}
export interface WorkflowKeyPressEvent {
  readonly pressed: boolean;
  readonly nativeEvent: KeyboardEvent | null;
}

const normalize = (key: string) =>
  ({ ctrl: 'control', cmd: 'meta', spacebar: 'space', ' ': 'space' })[
    key.toLowerCase()
  ] ?? key.toLowerCase();
function chordParts(chord: string): string[] {
  if (chord === ' ') return ['space'];
  const trimmed = chord.trim();
  if (trimmed === '+') return ['+'];
  const literalPlus = trimmed.endsWith('++');
  const parts = (literalPlus ? trimmed.slice(0, -1) : trimmed)
    .split('+')
    .map((part) => normalize(part.trim()))
    .filter(Boolean);
  if (literalPlus) parts.push('+');
  return parts;
}
// A physical key may expose both a key and a code. Assign each chord part to
// a different held key, including reassignment when a key has two candidates.
function matchesDistinctKeys(parts: readonly string[], held: readonly ReadonlySet<string>[]): boolean {
  const owner = new Array<number>(held.length).fill(-1);
  const assigned = new Array<number>(parts.length).fill(-1);
  for (let start = 0; start < parts.length; start++) {
    const queue = [start];
    const seenParts = new Set<number>(queue);
    const parent = new Array<number>(held.length).fill(-1);
    let free = -1;
    for (let at = 0; at < queue.length && free < 0; at++) {
      const part = queue[at]!;
      for (let index = 0; index < held.length; index++) {
        if (parent[index] !== -1 || !held[index]!.has(parts[part]!)) continue;
        parent[index] = part;
        const previous = owner[index]!;
        if (previous === -1) { free = index; break; }
        if (!seenParts.has(previous)) { seenParts.add(previous); queue.push(previous); }
      }
    }
    if (free < 0) return false;
    while (free !== -1) {
      const part = parent[free]!;
      const previous = assigned[part]!;
      owner[free] = part; assigned[part] = free; free = previous;
    }
  }
  return true;
}
function validate(filter: WorkflowKeyPressFilter): void {
  if (
    filter === null ||
    typeof filter === 'boolean' ||
    typeof filter === 'function'
  )
    return;
  const chords =
    typeof filter === 'string'
      ? [filter]
      : Array.isArray(filter)
        ? filter
        : null;
  if (
    !chords ||
    !chords.length ||
    chords.some(
      (chord) =>
        typeof chord !== 'string' || (chord !== ' ' && !chord.trim()) || !chordParts(chord).length,
    )
  )
    throw new TypeError('Invalid key press filter.');
}

/** Observe scoped key state; browser shortcuts are never cancelled. */
export function createWorkflowKeyPress(
  initial: WorkflowKeyPressFilter,
  options: WorkflowKeyPressOptions = {},
) {
  validate(initial);
  const validateOptions = (value: WorkflowKeyPressOptions) => {
    if (!value || (value.actInsideInputWithModifier !== undefined && typeof value.actInsideInputWithModifier !== 'boolean')) throw new TypeError('Invalid editable key policy.');
    if (value.preventDefault !== undefined && typeof value.preventDefault !== 'boolean') throw new TypeError('Invalid key default policy.');
  };
  const snapshot = (value: WorkflowKeyPressFilter): WorkflowKeyPressFilter =>
    Array.isArray(value) ? Object.freeze([...value]) : value;
  const resolve = (value: WorkflowKeyPressOptions) => {
    validateOptions(value);
    const target = value.target ?? value.window?.document ?? (typeof document !== 'undefined' ? document : undefined);
    if (!target || typeof target.addEventListener !== 'function' || typeof target.removeEventListener !== 'function') throw new Error('A browser document or element target is required.');
    const isWindow = 'window' in target && target.window === target;
    const doc = (isWindow ? (target as Window).document : (target as Node).nodeType === 9 ? target as Document : (target as Node).ownerDocument) ?? value.window?.document ?? (typeof document !== 'undefined' ? document : undefined);
    const view = doc?.defaultView;
    if (!view) throw new Error('A browser window is required.');
    return { target, doc, view };
  };
  let { target, doc, view } = resolve(options);
  let filter = snapshot(initial);
  let pressed = initial === true;
  let version = 0;
  let inputRevision = 0;
  let optionsRevision = 0;
  let destroyed = false;
  const down = new Map<string, { key: string; code: string }>();
  const predicateKeys = new Set<string>();
  const listeners = new Set<(event: WorkflowKeyPressEvent) => void>();
  const publish = (next: boolean, nativeEvent: KeyboardEvent | null) => {
    if (next === pressed) return;
    pressed = next;
    const currentVersion = ++version;
    let failure: unknown;
    let failed = false;
    for (const listener of [...listeners])
      if (!destroyed && version === currentVersion && listeners.has(listener))
        try {
          listener({ pressed: next, nativeEvent });
        } catch (error) {
          if (!failed) {
            failure = error;
            failed = true;
          }
        }
    if (failed) throw failure;
  };
  const reset = () => {
    inputRevision++;
    down.clear();
    predicateKeys.clear();
    publish(filter === true, null);
  };
  const pathMatches = (event: KeyboardEvent, selector: string) => {
    const path = event.composedPath(); const element = path[0];
    return (element instanceof view.Element && !!element.closest(selector)) ||
      path.some(item => item instanceof view.Element && item.matches(selector));
  };
  const editable = (event: KeyboardEvent) => pathMatches(event,
    'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="combobox"]',
  );
  const match = (event: KeyboardEvent) => {
    if (typeof filter === 'boolean' || filter === null) return filter === true;
    if (typeof filter === 'function') return !!filter(event);
    const held = [...down.values()].map(
      (item) =>
        new Set([item.key, item.code].filter((key): key is string => typeof key === 'string' && key.length > 0).map(normalize)),
    );
    for (const [active, key] of [
      [event.ctrlKey, 'control'],
      [event.metaKey, 'meta'],
      [event.altKey, 'alt'],
      [event.shiftKey, 'shift'],
    ] as const) {
      if (active && !held.some((keys) => keys.has(key)))
        held.push(new Set([key]));
    }
    return (typeof filter === 'string' ? [filter] : filter).some((chord) => {
      const parts = chordParts(chord);
      // Vue Flow matches a single key even while other keys are held; exact
      // cardinality is only required for multi-key chords.
      return (
        (parts.length === 1 || parts.length === held.length) &&
        matchesDistinctKeys(parts, held)
      );
    });
  };
  const keydown = (raw: Event) => {
    const event = raw as KeyboardEvent;
    if (
      destroyed ||
      event.defaultPrevented ||
      event.isComposing ||
      (!event.key && !event.code)
    )
      return;
    if (
      editable(event) &&
      (!(event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) ||
        options.actInsideInputWithModifier === false)
    )
      return;
    const attempt = ++inputRevision;
    const id = event.code || event.key;
    down.set(id, { key: event.key, code: event.code });
    const matched =
      typeof filter === 'function' ? !!filter(event) : match(event);
    if (destroyed || inputRevision !== attempt) return;
    if (
      matched &&
      typeof filter !== 'boolean' &&
      filter !== null &&
      options.preventDefault &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      !editable(event)
    ) {
      const interactive = pathMatches(event, 'button,a[href],[role="button"]');
      const summary = pathMatches(event, 'summary');
      if (!summary && (!interactive || event.shiftKey)) event.preventDefault();
    }
    if (typeof filter === 'function') {
      if (matched) predicateKeys.add(id);
      publish(predicateKeys.size > 0, event);
    } else publish(matched, event);
  };
  const keyup = (raw: Event) => {
    const event = raw as KeyboardEvent;
    if (destroyed) return;
    inputRevision++;
    const released = typeof event.code === 'string' && event.code ? event.code : undefined;
    if (released !== undefined && down.has(released)) {
      down.delete(released);
      predicateKeys.delete(released);
    } else if (typeof event.key === 'string' && event.key) {
      // Some browsers omit code on release. Use the key only when it
      // identifies one tracked physical key; do not guess between duplicates.
      let match: string | undefined; let ambiguous = false;
      for (const [id, entry] of down) if (entry.key === event.key && (!released || !entry.code)) {
        if (match !== undefined) { ambiguous = true; break; }
        match = id;
      }
      if (!ambiguous && match !== undefined) { down.delete(match); predicateKeys.delete(match); }
    }
    if (event.key === 'Meta' || event.code === 'MetaLeft' || event.code === 'MetaRight') {
      down.clear();
      predicateKeys.clear();
    }
    if (typeof filter === 'function') publish(predicateKeys.size > 0, event);
    else {
      const matched = match(event);
      // Modifier flags on a release are not evidence that an ignored keydown
      // belonged to this observer. Tracked chords may still become active as
      // an unrelated held key is released.
      publish(matched && (pressed || down.size > 0 || filter === true), event);
    }
  };
  const focusout = (raw: Event) => {
    const event = raw as FocusEvent;
    if (
      target !== doc &&
      target instanceof view.Node &&
      (!(event.relatedTarget instanceof view.Node) ||
        !(target as Node).contains(event.relatedTarget))
    )
      reset();
  };
  type Binding = { target: EventTarget; view: Window; dispose(): void };
  let activeBinding: Binding | undefined;
  const attach = (nextTarget: EventTarget, nextView: Window): Binding => {
    const entries: Array<[EventTarget, string, EventListener]> = [];
    const binding: Binding = { target: nextTarget, view: nextView, dispose() {
      const failures: unknown[] = [];
      for (const [owner, name, listener] of entries) try { owner.removeEventListener(name, listener); } catch (error) { failures.push(error); }
      entries.length = 0;
      if (failures.length === 1) throw failures[0];
      if (failures.length) throw new AggregateError(failures, 'Key observer cleanup failed.');
    } };
    const add = (owner: EventTarget, name: string, callback: (event: Event) => void) => {
      const listener: EventListener = event => { if (!destroyed && activeBinding === binding) callback(event); };
      entries.push([owner, name, listener]); owner.addEventListener(name, listener);
    };
    try { add(nextTarget, 'keydown', keydown); add(nextTarget, 'keyup', keyup); add(nextTarget, 'focusout', focusout); add(nextView, 'blur', reset); add(nextView, 'contextmenu', reset); }
    catch (error) { try { binding.dispose(); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Key observer setup and cleanup failed.'); } throw error; }
    return binding;
  };
  activeBinding = attach(target, view);
  return {
    get: () => pressed,
    setFilter(next: WorkflowKeyPressFilter): void {
      if (destroyed) throw new Error('Key press observer is destroyed.');
      validate(next);
      filter = snapshot(next);
      reset();
    },
    /** Replace options while preserving subscribers; moving scope clears held keys. */
    setOptions(next: WorkflowKeyPressOptions): void {
      if (destroyed) throw new Error('Key press observer is destroyed.');
      const attempt = ++optionsRevision;
      const resolved = resolve(next);
      if (destroyed || attempt !== optionsRevision) return;
      if (resolved.target === target && resolved.view === view) { options = next; inputRevision++; return; }
      const replacement = attach(resolved.target, resolved.view);
      if (destroyed || attempt !== optionsRevision) { replacement.dispose(); return; }
      const previous = activeBinding;
      activeBinding = replacement; target = resolved.target; doc = resolved.doc; view = resolved.view; options = next;
      let cleanupError: unknown; let cleanupFailed = false;
      try { previous?.dispose(); } catch (error) { cleanupFailed = true; cleanupError = error; }
      try { if (!destroyed && attempt === optionsRevision) reset(); }
      catch (error) { if (cleanupFailed) throw new AggregateError([cleanupError, error], 'Key observer scope cleanup and reset failed.'); throw error; }
      if (cleanupFailed) throw cleanupError;
    },
    subscribe(listener: (event: WorkflowKeyPressEvent) => void): () => void {
      if (destroyed) throw new Error('Key press observer is destroyed.');
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    reset(): void {
      if (!destroyed) reset();
    },
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      optionsRevision++;
      inputRevision++;
      const previous = activeBinding; activeBinding = undefined;
      try { previous?.dispose(); } finally { down.clear(); predicateKeys.clear(); listeners.clear(); }
    },
  };
}
