const MAX_OWNED_VALUE_DEPTH = 64;
export const MAX_OWNED_VALUE_COUNT = 50_000;

export const defineOwnedData = (
  target: Record<string, unknown>,
  key: string,
  value: unknown,
): void => {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  });
};

export const isObject = (value: unknown): value is object =>
  value !== null && typeof value === 'object';

export const cloneOwned = <T>(root: T): T => {
  const active = new WeakSet<object>();
  let valueCount = 0;

  const clone = (value: unknown, depth: number): unknown => {
    valueCount += 1;
    if (valueCount > MAX_OWNED_VALUE_COUNT) {
      throw new TypeError('Playground input exceeds the owned-value limit.');
    }
    if (value === null || typeof value !== 'object') {
      if (typeof value === 'function' || typeof value === 'symbol' || typeof value === 'bigint') {
        throw new TypeError('Playground input must contain inert data values only.');
      }
      return value;
    }
    if (depth > MAX_OWNED_VALUE_DEPTH) {
      throw new TypeError('Playground input exceeds the owned-value depth limit.');
    }
    if (active.has(value)) throw new TypeError('Playground input must not be cyclic.');
    active.add(value);
    try {
      if (Array.isArray(value)) {
        if (Object.getPrototypeOf(value) !== Array.prototype) {
          throw new TypeError('Playground input must contain ordinary arrays only.');
        }
        const lengthDescriptor = Object.getOwnPropertyDescriptor(value, 'length');
        const length = lengthDescriptor !== undefined && 'value' in lengthDescriptor
          ? lengthDescriptor.value
          : -1;
        if (!Number.isSafeInteger(length) || length < 0 || length > MAX_OWNED_VALUE_COUNT) {
          throw new TypeError('Playground array length is invalid.');
        }
        const result: unknown[] = [];
        for (let index = 0; index < length; index += 1) {
          const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
          if (descriptor === undefined || !('value' in descriptor)) {
            throw new TypeError('Playground input must not contain sparse or accessor arrays.');
          }
          result.push(clone(descriptor.value, depth + 1));
        }
        const unexpectedKey = Reflect.ownKeys(value).find(key =>
          key !== 'length'
          && (typeof key !== 'string'
            || !Number.isSafeInteger(Number(key))
            || String(Number(key)) !== key
            || Number(key) < 0
            || Number(key) >= length));
        if (unexpectedKey !== undefined) {
          throw new TypeError('Playground arrays must not contain extra properties.');
        }
        return Object.freeze(result);
      }
      const prototype = Object.getPrototypeOf(value);
      if (prototype !== Object.prototype && prototype !== null) {
        throw new TypeError('Playground input must contain plain data records only.');
      }
      const result: Record<string, unknown> = {};
      for (const key of Reflect.ownKeys(value)) {
        if (typeof key !== 'string') {
          throw new TypeError('Playground input must not contain symbol keys.');
        }
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (descriptor === undefined || !descriptor.enumerable) continue;
        if (!('value' in descriptor)) {
          throw new TypeError('Playground input must not contain accessors.');
        }
        defineOwnedData(result, key, clone(descriptor.value, depth + 1));
      }
      return Object.freeze(result);
    } finally {
      active.delete(value);
    }
  };

  return clone(root, 0) as T;
};
