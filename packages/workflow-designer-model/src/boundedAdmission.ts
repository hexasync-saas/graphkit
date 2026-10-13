export type AdmissionValue = null | boolean | number | string | AdmissionValue[] | { [key: string]: AdmissionValue };
export type AdmittedArray = { readonly source: unknown[]; readonly length: number };
type ActiveAdmission = { readonly active: WeakSet<object>; readonly meter?: { reserve(count?: number): void } };

type AdmissionPolicy<C extends string> = {
  readonly fail: (code: C, message: string, path: string, cause?: unknown) => never;
  readonly reflection: C;
  readonly reflectionMessage: string;
  readonly record: C;
  readonly recordPrototype?: C;
  readonly styleRecord?: C;
  readonly recordMessage: string;
  readonly array: C;
  readonly arrayPrototype?: C;
  readonly lengthMessage: string;
  readonly limitMessage: string;
  readonly cycle?: C;
  readonly cycleMessage?: string;
  readonly dense?: C;
  readonly denseMessage?: string;
  readonly lengthAtContainer?: boolean;
  readonly ownDescriptorValue?: boolean;
  readonly maxArrayLength?: number;
};

/** Admission performs reflection and reservations before any proportional indexed work. */
export const createBoundedAdmission = <C extends string>(policy: AdmissionPolicy<C>) => {
  const fail = policy.fail;
  function inspect(kind: 'descriptor', value: object, path: string, key: PropertyKey): PropertyDescriptor | undefined;
  function inspect(kind: 'prototype', value: object, path: string): object | null;
  function inspect(kind: 'array', value: object, path: string): boolean;
  function inspect(kind: 'keys', value: object, path: string): readonly PropertyKey[];
  function inspect(kind: 'descriptor' | 'prototype' | 'array' | 'keys', value: object, path: string, key?: PropertyKey): PropertyDescriptor | object | null | boolean | readonly PropertyKey[] | undefined {
    try {
      switch (kind) {
        case 'descriptor': return Object.getOwnPropertyDescriptor(value, key!);
        case 'prototype': return Object.getPrototypeOf(value);
        case 'array': return Array.isArray(value);
        case 'keys': return Reflect.ownKeys(value);
      }
    } catch (cause) {
      return fail(policy.reflection, policy.reflectionMessage, path, cause);
    }
  }
  const descriptorOf = (value: object, key: PropertyKey, path: string): PropertyDescriptor | undefined =>
    inspect('descriptor', value, path, key);
  const prototypeOf = (value: object, path: string): object | null => inspect('prototype', value, path);
  const isArray = (value: object, path: string): boolean => inspect('array', value, path);
  const ownKeysOf = (value: object, path: string): readonly PropertyKey[] => inspect('keys', value, path);
  const hasValue = (descriptor: PropertyDescriptor): boolean => policy.ownDescriptorValue
    ? Object.hasOwn(descriptor, 'value') : 'value' in descriptor;
  const cycle = (value: object, path: string, state?: ActiveAdmission): void => {
    if (state?.active.has(value) && policy.cycle !== undefined) {
      fail(policy.cycle, policy.cycleMessage!, path);
    }
  };
  const record = (value: unknown, path: string, style = false, state?: ActiveAdmission): Record<string, unknown> => {
    state?.meter?.reserve();
    const code = style ? policy.styleRecord ?? policy.record : policy.record;
    if (value === null || typeof value !== 'object' || isArray(value, path)) {
      return fail(code, policy.recordMessage, path);
    }
    const prototype = prototypeOf(value, path);
    if (prototype !== Object.prototype && prototype !== null) {
      return fail(style ? code : policy.recordPrototype ?? code, policy.recordMessage, path);
    }
    cycle(value, path, state);
    state?.active.add(value);
    // The object guard above admits a record without reading any authored property.
    const admitted = value as Record<string, unknown>;
    return admitted;
  };
  const arrayLength = (value: unknown, path: string, limit: number, limitCode: C, state?: ActiveAdmission): number => {
    state?.meter?.reserve();
    if (value === null || typeof value !== 'object' || !isArray(value, path)) {
      return fail(policy.array, 'Expected an ordinary array.', path);
    }
    if (prototypeOf(value, path) !== Array.prototype) {
      return fail(policy.arrayPrototype ?? policy.array, 'Expected an ordinary array.', path);
    }
    const descriptor = descriptorOf(value, 'length', policy.lengthAtContainer ? path : `${path}["length"]`);
    const length: unknown = descriptor && hasValue(descriptor) ? descriptor.value : undefined;
    if (typeof length !== 'number' || !Number.isSafeInteger(length) || length < 0) {
      return fail(policy.array, policy.lengthMessage, path);
    }
    if (length > limit || (policy.maxArrayLength !== undefined && length > policy.maxArrayLength)) {
      return fail(limitCode, policy.limitMessage, path);
    }
    cycle(value, path, state);
    return length;
  };
  const array = (value: unknown, path: string, limit: number, limitCode: C, state?: ActiveAdmission): AdmittedArray => {
    const length = arrayLength(value, path, limit, limitCode, state);
    // arrayLength has checked Array.isArray, the ordinary prototype, and the own length.
    const source = value as unknown[];
    if (policy.dense !== undefined) {
      state?.meter?.reserve(length);
      for (let index = 0; index < length; index += 1) {
        const childPath = `${path}[${index}]`;
        const child = descriptorOf(source, String(index), childPath);
        if (!child || !hasValue(child)) return fail(policy.dense, policy.denseMessage!, childPath);
      }
    }
    state?.active.add(source);
    return { source, length };
  };
  return { descriptorOf, prototypeOf, isArray, ownKeysOf, record, array, arrayLength };
};

type TreeContainer =
  | { readonly source: object; readonly target: AdmissionValue[]; readonly length: number }
  | { readonly source: object; readonly target: { [key: string]: AdmissionValue }; readonly keys: readonly string[] };
export type AdmissionTreePolicy = {
  primitive(value: unknown, path: string, depth: number): AdmissionValue | undefined;
  container(value: object, path: string, depth: number, active: WeakSet<object>): TreeContainer;
  read(source: object, key: string, path: string, array: boolean): unknown;
  propertyPath(path: string, key: string): string;
  finish?(value: AdmissionValue[] | { [key: string]: AdmissionValue }): void;
};

type TreeFrame = TreeContainer & { path: string; depth: number; index: number };

/** One ordered depth-first copy loop; admission policies retain their exact precedence and budgets. */
export const captureAdmittedTree = (input: unknown, path: string, policy: AdmissionTreePolicy): AdmissionValue => {
  const active = new WeakSet<object>();
  const enter = (value: object, currentPath: string, depth: number): TreeFrame => {
    const container = policy.container(value, currentPath, depth, active);
    // Policies return owned descriptors; traversal initializes every frame field before use.
    const frame = container as TreeFrame;
    frame.path = currentPath;
    frame.depth = depth;
    frame.index = 0;
    active.add(value);
    return frame;
  };
  const primitive = policy.primitive(input, path, 0);
  if (primitive !== undefined) return primitive;
  if (input === null || typeof input !== 'object') throw new TypeError('Admission policy did not admit a value.');
  const root = enter(input, path, 0);
  const frames = [root];
  while (frames.length > 0) {
    const frame = frames[frames.length - 1]!;
    const array = 'length' in frame;
    if (frame.index >= (array ? frame.length : frame.keys.length)) {
      active.delete(frame.source);
      policy.finish?.(frame.target);
      frames.pop();
      continue;
    }
    const key = array ? String(frame.index++) : frame.keys[frame.index++]!;
    const childPath = array ? `${frame.path}[${Number(key)}]` : policy.propertyPath(frame.path, key);
    const child = policy.read(frame.source, key, childPath, array);
    let result = policy.primitive(child, childPath, frame.depth + 1);
    if (result === undefined) {
      if (child === null || typeof child !== 'object') throw new TypeError('Admission policy did not admit a value.');
      const next = enter(child, childPath, frame.depth + 1);
      result = next.target;
      frames.push(next);
    }
    if ('length' in frame) frame.target[Number(key)] = result;
    else Object.defineProperty(frame.target, key, { value: result, enumerable: true, configurable: true, writable: true });
  }
  return root.target;
};
