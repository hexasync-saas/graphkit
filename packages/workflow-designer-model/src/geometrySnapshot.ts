type GeometrySnapshot<TInvalid extends symbol> =
  | null | boolean | number | string
  | GeometrySnapshotArray<TInvalid> | GeometrySnapshotRecord<TInvalid>;
type GeometrySnapshotArray<TInvalid extends symbol> = Array<GeometrySnapshot<TInvalid> | TInvalid>;
type GeometrySnapshotRecord<TInvalid extends symbol> = {
  [key: string]: GeometrySnapshot<TInvalid> | TInvalid;
};

interface SnapshotTraversalState<TDiagnostic> {
  readonly diagnostics: TDiagnostic[];
  readonly meter: { tick(count?: number): void };
  readonly active: WeakSet<object>;
  terminal: boolean;
}

interface SnapshotContainer<TInvalid extends symbol> {
  readonly target: GeometrySnapshotArray<TInvalid> | GeometrySnapshotRecord<TInvalid>;
  readonly keys: readonly string[];
  readonly ownedData?: boolean;
}

interface SnapshotFrame<TInvalid extends symbol> extends SnapshotContainer<TInvalid> {
  readonly source: object;
  readonly path: string;
  readonly depth: number;
  index: number;
}

const writeSnapshotValue = <TInvalid extends symbol>(
  target: GeometrySnapshotArray<TInvalid> | GeometrySnapshotRecord<TInvalid>,
  key: string,
  value: GeometrySnapshot<TInvalid> | TInvalid,
): void => {
  if (Array.isArray(target)) target[Number(key)] = value;
  else {
    // Record targets are fresh null-prototype dictionaries: assignment cannot invoke
    // an inherited setter, including for __proto__, and needs no descriptor object.
    target[key] = value;
  }
};

/** Shares traversal only; callers retain their admission rules, budgets and error policy. */
export const captureGeometrySnapshot = <TInvalid extends symbol, TDiagnostic, TCode extends string>(
  input: unknown,
  state: SnapshotTraversalState<TDiagnostic>,
  invalid: TInvalid,
  primitive: (value: unknown, path: string) => GeometrySnapshot<TInvalid> | TInvalid | undefined,
  makeContainer: (value: object, path: string, depth: number) => SnapshotContainer<TInvalid> | TInvalid,
  reject: (code: TCode, message: string, path: string) => TInvalid,
  accessorCode: TCode,
  reflectionCode?: TCode,
): { value: GeometrySnapshot<TInvalid> | TInvalid; diagnostics: TDiagnostic[]; terminal: boolean } => {
  const rootPrimitive = primitive(input, '$');
  if (rootPrimitive !== undefined) return { value: rootPrimitive, diagnostics: state.diagnostics, terminal: state.terminal };
  if (input === null || typeof input !== 'object') throw new TypeError('Snapshot policy did not admit a value.');
  const rootContainer = makeContainer(input, '$', 0);
  if (typeof rootContainer === 'symbol') return { value: invalid, diagnostics: state.diagnostics, terminal: state.terminal };
  state.active.add(input);
  const frames: SnapshotFrame<TInvalid>[] = [{
    source: input, target: rootContainer.target, path: '$', depth: 0, keys: rootContainer.keys, ownedData: rootContainer.ownedData, index: 0,
  }];
  // Repeated schema fields need one escape, not one JSON string allocation per row.
  // Bound only this traversal-local cache; admission and diagnostic paths are unchanged.
  const escapedNames = new Map<string, string>();
  while (frames.length > 0 && !state.terminal) {
    const frame = frames[frames.length - 1]!;
    if (frame.index >= frame.keys.length) {
      state.active.delete(frame.source);
      frames.pop();
      continue;
    }
    const key = frame.keys[frame.index++]!;
    let path: string;
    if (Array.isArray(frame.target)) path = `${frame.path}[${Number(key)}]`;
    else {
      let escaped = escapedNames.get(key);
      if (escaped === undefined) {
        escaped = JSON.stringify(key);
        if (escapedNames.size < 128 && key.length <= 64) escapedNames.set(key, escaped);
      }
      path = `${frame.path}[${escaped}]`;
    }
    let childValue: unknown;
    state.meter.tick();
    if (frame.ownedData) {
      childValue = (frame.source as Record<string, unknown>)[key];
    } else {
      let descriptor: PropertyDescriptor | undefined;
      try {
        descriptor = Object.getOwnPropertyDescriptor(frame.source, key);
      } catch (error) {
        if (reflectionCode === undefined) throw error;
        reject(reflectionCode, 'Layout values must expose ordinary data properties.', path);
        writeSnapshotValue(frame.target, key, invalid);
        continue;
      }
      if (!descriptor || !('value' in descriptor)) {
        reject(accessorCode, reflectionCode === undefined
          ? 'Accessors are not supported in routing values.'
          : 'Accessors are not supported in layout values.', path);
        writeSnapshotValue(frame.target, key, invalid);
        continue;
      }
      childValue = descriptor.value;
    }
    const childPrimitive = primitive(childValue, path);
    if (childPrimitive !== undefined) {
      writeSnapshotValue(frame.target, key, childPrimitive);
      continue;
    }
    if (childValue === null || typeof childValue !== 'object') throw new TypeError('Snapshot policy did not admit a value.');
    const child = makeContainer(childValue, path, frame.depth + 1);
    if (typeof child === 'symbol') {
      writeSnapshotValue(frame.target, key, invalid);
      continue;
    }
    writeSnapshotValue(frame.target, key, child.target);
    state.active.add(childValue);
    frames.push({ source: childValue, target: child.target, path, depth: frame.depth + 1, keys: child.keys, ownedData: child.ownedData, index: 0 });
  }
  return { value: rootContainer.target, diagnostics: state.diagnostics, terminal: state.terminal };
};

interface GeometryContainerPolicy<TInvalid extends symbol, TCode extends string> {
  readonly domain: 'Layout' | 'Routing';
  readonly codes: { readonly depth: TCode; readonly cycle: TCode; readonly plain: TCode; readonly collection: TCode; readonly properties: TCode; readonly text: TCode; readonly aggregate: TCode };
  readonly maxDepth: number;
  readonly maxCollection: number;
  readonly maxProperties: number;
  readonly maxText: number;
  readonly maxAggregate: number;
  readonly catchReflection?: boolean;
  readonly strictArrayKeys?: boolean;
  readonly selectedNames?: (path: string) => readonly string[] | undefined;
  readonly excludeRootKey?: string;
  readonly skipAggregate?: (path: string) => boolean;
  readonly admitArrayLength?: (length: number, path: string) => TInvalid | undefined;
  readonly arrayCreated?: (source: object, target: GeometrySnapshotArray<TInvalid>, names: readonly string[], path: string) => void;
  readonly ownedDataProperties?: WeakMap<object, readonly string[]>;
}

const CONTAINER_MESSAGES = {
  Layout: {
    depth: 'Layout values exceed the supported depth.', cycle: 'Layout values must not contain cycles.',
    reflection: 'Layout values must expose ordinary data properties.', plain: 'Layout values must use ordinary objects and arrays.',
    length: 'Layout arrays must have an ordinary length.', collection: 'A layout collection exceeds the supported length.',
    properties: 'A layout value has too many own properties.', symbol: 'Symbol properties are not supported in layout values.',
    text: 'A layout property name exceeds the supported length.', aggregate: 'Layout input exceeds the aggregate value limit.',
    dense: 'Layout arrays must be dense and have no extra properties.',
  },
  Routing: {
    depth: 'Routing values exceed the supported depth.', cycle: 'Routing values must not contain cycles.',
    reflection: 'Routing values must expose ordinary data properties.', plain: 'Routing values must use ordinary objects and arrays.',
    length: 'Routing arrays must have an ordinary length.', collection: 'A routing collection exceeds the supported length.',
    properties: 'A routing value has too many own properties.', symbol: 'Symbol properties are not supported in routing values.',
    text: 'A routing property name exceeds the supported length.', aggregate: 'Routing input exceeds the aggregate value limit.',
    dense: 'Routing arrays must be dense and have no extra properties.',
  },
} as const;

/** Shared bounded container admission; policies only describe differing views and charges. */
export const createGeometryContainer = <TInvalid extends symbol, TCode extends string>(
  state: { readonly meter: { tick(count?: number): void }; readonly active: WeakSet<object>; aggregate: number },
  invalid: TInvalid,
  reject: (code: TCode, message: string, path: string, terminal?: boolean) => TInvalid,
  policy: GeometryContainerPolicy<TInvalid, TCode>,
): ((value: object, path: string, depth: number) => SnapshotContainer<TInvalid> | TInvalid) => {
  const { domain, codes } = policy;
  const messages = CONTAINER_MESSAGES[domain];
  return (value, path, depth) => {
    state.meter.tick();
    if (depth > policy.maxDepth) return reject(codes.depth, messages.depth, path, true);
    if (state.active.has(value)) return reject(codes.cycle, messages.cycle, path);
    let isArray: boolean;
    let prototype: object | null;
    const ownedNames = policy.ownedDataProperties?.get(value);
    if (ownedNames !== undefined) {
      isArray = false;
      prototype = Object.prototype;
    } else {
      try {
        isArray = Array.isArray(value);
        prototype = Object.getPrototypeOf(value);
      } catch (error) {
        if (!policy.catchReflection) throw error;
        return reject(codes.plain, messages.reflection, path);
      }
    }
    if ((isArray && prototype !== Array.prototype) || (!isArray && prototype !== Object.prototype && prototype !== null)) {
      return reject(codes.plain, messages.plain, path);
    }
    let arrayLength: number | undefined;
    if (isArray) {
      const descriptor = Object.getOwnPropertyDescriptor(value, 'length');
      const length: unknown = descriptor?.value;
      if (!descriptor || typeof length !== 'number' || !Number.isSafeInteger(length) || length < 0) {
        return reject(codes.plain, messages.length, path);
      }
      if (length > policy.maxCollection) return reject(codes.collection, messages.collection, path, true);
      if (policy.admitArrayLength?.(length, path) === invalid) return invalid;
      arrayLength = length;
    }
    let ownKeys: readonly PropertyKey[];
    const selected = policy.selectedNames?.(path);
    try {
      ownKeys = ownedNames !== undefined
        ? selected === undefined ? [...ownedNames] : selected.filter(name => ownedNames.includes(name))
        : selected === undefined ? Reflect.ownKeys(value)
          : selected.filter(name => Reflect.getOwnPropertyDescriptor(value, name) !== undefined);
    } catch (error) {
      if (!policy.catchReflection) throw error;
      return reject(codes.plain, messages.reflection, path);
    }
    if (path === '$' && policy.excludeRootKey !== undefined) ownKeys = ownKeys.filter(key => key !== policy.excludeRootKey);
    state.meter.tick(ownKeys.length + 1);
    if (!isArray && ownKeys.length > policy.maxProperties) return reject(codes.properties, messages.properties, path, true);
    if (ownKeys.some(key => typeof key === 'symbol')) return reject(codes.plain, messages.symbol, path);
    // Symbols have been rejected above, so every own key is a string.
    const names = ownKeys as string[];
    for (const name of names) {
      state.meter.tick();
      if (name.length > policy.maxText) return reject(codes.text, messages.text, path, true);
    }
    if (!policy.skipAggregate?.(path)) {
      if (state.aggregate + names.length + 1 > policy.maxAggregate) return reject(codes.aggregate, messages.aggregate, path, true);
      state.aggregate += names.length + 1;
    }
    if (isArray) {
      const length = arrayLength!;
      if (policy.strictArrayKeys) state.meter.tick(length);
      const elementNames = names.filter(name => name !== 'length');
      if (elementNames.length !== length) return reject(codes.plain, messages.dense, path);
      for (let index = 0; index < length; index += 1) {
        if ((!policy.strictArrayKeys || elementNames[index] !== String(index)) && !Object.hasOwn(value, String(index))) {
          return reject(codes.plain, messages.dense, path);
        }
      }
      if (policy.strictArrayKeys) {
        for (const name of elementNames) {
          const numeric = Number(name);
          if (!Number.isSafeInteger(numeric) || numeric < 0 || numeric >= length || String(numeric) !== name) return reject(codes.plain, messages.dense, path);
        }
      }
      const target = new Array<GeometrySnapshot<TInvalid> | TInvalid>(length);
      policy.arrayCreated?.(value, target, names, path);
      return { target, keys: elementNames };
    }
    if (names.length > 1) state.meter.tick(names.length * Math.ceil(Math.log2(names.length)));
    // A freshly created null-prototype object is the owned snapshot's string-keyed record.
    const target = Object.create(null) as GeometrySnapshotRecord<TInvalid>;
    return { target, keys: names.sort(), ownedData: ownedNames !== undefined };
  };
};
