/**
 * Plain objects, arrays, Date, Map and Set are copied recursively, including cycles. Functions
 * and other host objects (such as DOM nodes and class instances) remain opaque references.
 * Changes to those opaque objects are host-owned and cannot be rolled back by a transaction.
 */
export function isCopyable(value: object): boolean {
  const prototype = Object.getPrototypeOf(value);
  if (prototype === Object.prototype || Array.isArray(value) || prototype === null) return true;
  if (Object.getPrototypeOf(prototype) !== null) return false;
  const constructor = Object.getOwnPropertyDescriptor(prototype, 'constructor')?.value;
  return typeof constructor === 'function' && /^function\s+Object\s*\(\)\s*\{\s*\[native code\]\s*\}$/.test(Function.prototype.toString.call(constructor));
}

/** Whether a value and everything in it is plain data, so a copy of it holds all that can change. */
export function isPlainData(value: unknown): boolean {
  const pending = [value]; const seen = new Set<object>();
  while (pending.length) {
    const item = pending.pop();
    if (typeof item === 'function') return false;
    if (!item || typeof item !== 'object' || seen.has(item)) continue;
    const prototype = Object.getPrototypeOf(item); const list = Array.isArray(item);
    if (!isCopyable(item) || (list && prototype !== Array.prototype) || collectionKind(item)) return false;
    seen.add(item);
    for (const key of Reflect.ownKeys(item)) {
      if (list && key === 'length') continue;
      const property = Object.getOwnPropertyDescriptor(item, key)!;
      if (!property.enumerable || !('value' in property)) return false;
      pending.push(property.value);
    }
  }
  return true;
}


/** Recognize built-ins across realms via native brand checks, excluding subclass instances. */
export function collectionKind(value: object): 'date' | 'map' | 'set' | undefined {
  const prototype = Object.getPrototypeOf(value);
  if (!prototype) return undefined;
  const parent = Object.getPrototypeOf(prototype);
  if (!parent || Object.getPrototypeOf(parent) !== null) return undefined;
  if (Object.hasOwn(prototype, 'getTime')) {
    try { Date.prototype.getTime.call(value); return 'date'; } catch { /* not a Date */ }
  }
  if (Object.hasOwn(prototype, 'get') && Object.hasOwn(prototype, 'set')) {
    try { Map.prototype.has.call(value, value); return 'map'; } catch { /* not a Map */ }
  }
  if (Object.hasOwn(prototype, 'add') && Object.hasOwn(prototype, 'has')) {
    try { Set.prototype.has.call(value, value); return 'set'; } catch { /* not a Set */ }
  }
  return undefined;
}

export function copyValue<T>(value: T, seen: WeakMap<object, object>, onCopy?: (source: object, target: object) => void): T {
  const pending: { source: object; target: object }[] = [];
  const copy = (item: unknown): unknown => {
    if (!item || typeof item !== 'object') return item;
    const existing = seen.get(item);
    if (existing) return existing;
    const prototype = Object.getPrototypeOf(item);
    let target: object;
    const kind = collectionKind(item);
    if (kind === 'date') target = new Date(Date.prototype.getTime.call(item));
    else if (kind === 'map') target = new Map();
    else if (kind === 'set') target = new Set();
    else if (isCopyable(item)) target = Array.isArray(item) ? new Array(item.length) : Object.create(prototype);
    else return item;
    seen.set(item, target);
    onCopy?.(item, target);
    pending.push({ source: item, target });
    return target;
  };
  const result = copy(value) as T;
  while (pending.length) {
    const { source, target } = pending.pop()!;
    if (target instanceof Map) {
      for (const [key, item] of Map.prototype.entries.call(source) as MapIterator<[unknown, unknown]>) target.set(copy(key), copy(item));
    } else if (target instanceof Set) {
      for (const item of Set.prototype.values.call(source) as SetIterator<unknown>) target.add(copy(item));
    }
    for (const key of Reflect.ownKeys(source)) {
      if (!Object.prototype.propertyIsEnumerable.call(source, key)) continue;
      Object.defineProperty(target, key, { value: copy((source as Record<PropertyKey, unknown>)[key]), writable: true, enumerable: true, configurable: true });
    }
  }
  return result;
}


/** Freeze copied plain records; collections stay mutable, optionally traversing their contents. `frozen` values are skipped. */
export function freezeCopyable(value: unknown, traverseCollections = false, visit?: (value: object, kind: 'date' | 'map' | 'set' | undefined) => void, frozen?: WeakSet<object>): boolean {
  const seen = new WeakSet<object>(); const pending: unknown[] = [value]; let hasMutableCollections = false;
  while (pending.length) {
    const item = pending.pop(); if (!item || typeof item !== 'object' || seen.has(item) || frozen?.has(item)) continue;
    const kind = collectionKind(item);
    visit?.(item, kind);
    if (kind) {
      hasMutableCollections = true;
      if (!traverseCollections) continue;
      if (kind === 'map') for (const [key, entry] of Map.prototype.entries.call(item) as MapIterator<[unknown, unknown]>) pending.push(key, entry);
      if (kind === 'set') for (const entry of Set.prototype.values.call(item) as SetIterator<unknown>) pending.push(entry);
    } else if (!isCopyable(item)) continue;
    seen.add(item);
    for (const key of Reflect.ownKeys(item)) if (Object.prototype.propertyIsEnumerable.call(item, key)) pending.push((item as Record<PropertyKey, unknown>)[key]);
    if (!kind) Object.freeze(item);
  }
  return hasMutableCollections;
}

/** A detached event view: plain records are frozen; mutable collections are private copies. */
export function snapshotWorkflowEventData<T>(value: T): T {
  const result = copyValue(value, new WeakMap()); freezeCopyable(result, true); return result;
}
