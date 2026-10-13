import { describe, expect, expectTypeOf, it } from 'vitest';

import * as publicApi from '../index.js';
import {
  WorkflowDesignValidationError,
  defineWorkflowDesign,
  type WorkflowPath,
} from '../index.js';

const EXPECTED_PREFIX = '_hx:workflow-designer:' as const;
const MAX_PATH_SEGMENTS = 128;
const MAX_SEGMENT_LENGTH = 4_096;
// Prefix + brackets + commas + quotes + the worst-case six-character JSON escape per UTF-16 code unit.
const MAX_CANONICAL_KEY_LENGTH = 3_146_135;

type StorageIdentityErrorCode =
  | 'WORKFLOW_DESIGN_STORAGE_IDENTITY_INVALID_PATH'
  | 'WORKFLOW_DESIGN_STORAGE_IDENTITY_INVALID_KEY'
  | 'WORKFLOW_DESIGN_STORAGE_IDENTITY_LIMIT_EXCEEDED'
  | 'WORKFLOW_DESIGN_STORAGE_IDENTITY_NON_CANONICAL_KEY'
  | 'WORKFLOW_DESIGN_STORAGE_IDENTITY_REFLECTION_FAILED';

interface StorageIdentityError extends TypeError {
  readonly name: 'WorkflowDesignStorageIdentityError';
  readonly code: StorageIdentityErrorCode;
  readonly path: string;
  readonly cause: unknown;
}

type StorageIdentityErrorConstructor = new (...args: never[]) => StorageIdentityError;
type EncodeStorageKey = (workflowPath: unknown) => string;
type DecodeStorageKey = (key: unknown) => WorkflowPath;
type StorageIdentityApi = Readonly<{
  WORKFLOW_DESIGN_STORAGE_PREFIX?: typeof EXPECTED_PREFIX;
  WorkflowDesignStorageIdentityError?: StorageIdentityErrorConstructor;
  encodeWorkflowDesignStorageKey?: EncodeStorageKey;
  decodeWorkflowDesignStorageKey?: DecodeStorageKey;
}>;

const api = publicApi as unknown as StorageIdentityApi;

const requirePublicFunction = <T extends (...args: never[]) => unknown>(
  name: 'encodeWorkflowDesignStorageKey' | 'decodeWorkflowDesignStorageKey',
): T => {
  const candidate = api[name];
  expect(candidate, `public ${name} contract`).toBeTypeOf('function');
  if (typeof candidate !== 'function') throw new Error(`Missing public ${name}`);
  return candidate as unknown as T;
};

const requireErrorConstructor = (): StorageIdentityErrorConstructor => {
  const candidate = api.WorkflowDesignStorageIdentityError;
  expect(candidate, 'public WorkflowDesignStorageIdentityError contract').toBeTypeOf('function');
  if (typeof candidate !== 'function') {
    throw new Error('Missing public WorkflowDesignStorageIdentityError');
  }
  return candidate;
};

const captureStorageFailure = (operation: () => unknown): StorageIdentityError => {
  let caught: unknown;
  try {
    operation();
  } catch (error) {
    caught = error;
  }

  const ErrorConstructor = requireErrorConstructor();
  expect(caught).toBeInstanceOf(ErrorConstructor);
  if (!(caught instanceof ErrorConstructor)) {
    throw new Error('Expected WorkflowDesignStorageIdentityError');
  }
  return caught;
};

const expectStorageFailure = (
  operation: () => unknown,
  code: StorageIdentityErrorCode,
  path: string,
): StorageIdentityError => {
  const error = captureStorageFailure(operation);
  expect(error).toMatchObject({
    name: 'WorkflowDesignStorageIdentityError',
    code,
    path,
    message: expect.any(String),
  });
  return error;
};

const captureDesignFailure = (workflowPath: unknown): WorkflowDesignValidationError => {
  let caught: unknown;
  try {
    defineWorkflowDesign({ schemaVersion: 1, workflowPath, nodes: {}, edges: {} });
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(WorkflowDesignValidationError);
  if (!(caught instanceof WorkflowDesignValidationError)) {
    throw new Error('Expected WorkflowDesignValidationError');
  }
  return caught;
};

const canonicalKey = (path: readonly string[]): string => EXPECTED_PREFIX + JSON.stringify(path);

describe('Story 5.3 — workflow-path storage identity', () => {
  it('exports the exact prefix, pure encoder/decoder signatures, and structured public error (AC1)', () => {
    const encode = requirePublicFunction<EncodeStorageKey>('encodeWorkflowDesignStorageKey');
    const decode = requirePublicFunction<DecodeStorageKey>('decodeWorkflowDesignStorageKey');
    const ErrorConstructor = requireErrorConstructor();
  
    expect(api.WORKFLOW_DESIGN_STORAGE_PREFIX).toBe(EXPECTED_PREFIX);
    expectTypeOf(api.WORKFLOW_DESIGN_STORAGE_PREFIX).toEqualTypeOf<
      typeof EXPECTED_PREFIX | undefined
    >();
    expectTypeOf(encode).parameter(0).toEqualTypeOf<unknown>();
    expectTypeOf(encode).returns.toEqualTypeOf<string>();
    expectTypeOf(decode).parameter(0).toEqualTypeOf<unknown>();
    expectTypeOf(decode).returns.toEqualTypeOf<WorkflowPath>();
    expectTypeOf<StorageIdentityError['code']>().toEqualTypeOf<StorageIdentityErrorCode>();
    expect(Object.getPrototypeOf(ErrorConstructor.prototype)).toBe(TypeError.prototype);
  });

  it('uses the exact canonical JSON-array key and reverses hostile segments without normalization (AC1, AC2)', () => {
    const encode = requirePublicFunction<EncodeStorageKey>('encodeWorkflowDesignStorageKey');
    const decode = requirePublicFunction<DecodeStorageKey>('decodeWorkflowDesignStorageKey');
    const representative = ['root', 'child:key'] as const;
    const hostile = [
      '[]',
      '""',
      '007',
      'a:b/c|d,e',
      '100%',
      'quote"backslash\\',
      'nul\0line\nunit\u001f',
      'zero\u200bwidth',
      'emoji-😀',
      'e\u0301',
      '\ud800',
    ] as const;
  
    expect(encode(representative)).toBe('_hx:workflow-designer:["root","child:key"]');
    const key = encode(hostile);
    expect(key).toBe(canonicalKey(hostile));
    expect(key.startsWith(EXPECTED_PREFIX)).toBe(true);
    expect(decode(key)).toEqual(hostile);
    expect(decode(key)[9]).toBe('e\u0301');
    expect(decode(key)[10]).toBe('\ud800');
  });

  it('keeps every delimiter boundary, JSON-looking segment, and Unicode spelling collision-free (AC2)', () => {
    const encode = requirePublicFunction<EncodeStorageKey>('encodeWorkflowDesignStorageKey');
    const collisionPairs: readonly (readonly [readonly string[], readonly string[]])[] = [
      [['a:b', 'c'], ['a', 'b:c']],
      [['a/b', 'c'], ['a', 'b/c']],
      [['a,b', 'c'], ['a', 'b,c']],
      [['a|b', 'c'], ['a', 'b|c']],
      [['["a","b"]'], ['a', 'b']],
      [['null'], ['n', 'ull']],
      [['"quoted"'], ['quoted']],
      [['é'], ['e\u0301']],
      [['1', '23'], ['12', '3']],
    ];
  
    const allKeys = new Set<string>();
    for (const [left, right] of collisionPairs) {
      const leftKey = encode(left);
      const rightKey = encode(right);
      expect(leftKey, `${JSON.stringify(left)} versus ${JSON.stringify(right)}`).not.toBe(rightKey);
      allKeys.add(leftKey);
      allKeys.add(rightKey);
    }
    expect(allKeys.size).toBe(collisionPairs.length * 2);
  });

  it('is deterministic and returns a detached immutable decoded path without touching caller ownership (AC2, AC5)', () => {
    const encode = requirePublicFunction<EncodeStorageKey>('encodeWorkflowDesignStorageKey');
    const decode = requirePublicFunction<DecodeStorageKey>('decodeWorkflowDesignStorageKey');
    const source = ['root', 'child'];
    const before = [...source];
  
    const firstKey = encode(source);
    const secondKey = encode(source);
    const first = decode(firstKey);
    const second = decode(firstKey);
  
    expect(firstKey).toBe(secondKey);
    expect(first).toEqual(before);
    expect(second).toEqual(before);
    expect(first).not.toBe(source);
    expect(first).not.toBe(second);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(second)).toBe(true);
    expect(source).toEqual(before);
    expect(Object.isFrozen(source)).toBe(false);
  
    source[0] = 'mutated';
    source.push('later');
    expect(first).toEqual(before);
    expect(firstKey).toBe(canonicalKey(before));
    expect(() => (first as unknown as string[]).push('forbidden')).toThrow(TypeError);
  });

  it('rejects exactly the invalid paths rejected by WorkflowDesign without coercion or mutation (AC3)', () => {
    const encode = requirePublicFunction<EncodeStorageKey>('encodeWorkflowDesignStorageKey');
    const fixtures: readonly Readonly<{
      value: unknown;
      storageCode: StorageIdentityErrorCode;
      storagePath: string;
      designCode: string;
      designPath: string;
    }>[] = [
      {
        value: null,
        storageCode: 'WORKFLOW_DESIGN_STORAGE_IDENTITY_INVALID_PATH',
        storagePath: '$',
        designCode: 'WORKFLOW_DESIGN_INVALID_INPUT',
        designPath: '$["workflowPath"]',
      },
      {
        value: [],
        storageCode: 'WORKFLOW_DESIGN_STORAGE_IDENTITY_INVALID_PATH',
        storagePath: '$',
        designCode: 'WORKFLOW_DESIGN_INVALID_WORKFLOW_PATH',
        designPath: '$["workflowPath"]',
      },
      {
        value: [''],
        storageCode: 'WORKFLOW_DESIGN_STORAGE_IDENTITY_INVALID_PATH',
        storagePath: '$[0]',
        designCode: 'WORKFLOW_DESIGN_INVALID_WORKFLOW_PATH',
        designPath: '$["workflowPath"][0]',
      },
      {
        value: ['   '],
        storageCode: 'WORKFLOW_DESIGN_STORAGE_IDENTITY_INVALID_PATH',
        storagePath: '$[0]',
        designCode: 'WORKFLOW_DESIGN_INVALID_WORKFLOW_PATH',
        designPath: '$["workflowPath"][0]',
      },
      {
        value: ['root', 7],
        storageCode: 'WORKFLOW_DESIGN_STORAGE_IDENTITY_INVALID_PATH',
        storagePath: '$[1]',
        designCode: 'WORKFLOW_DESIGN_INVALID_WORKFLOW_PATH',
        designPath: '$["workflowPath"][1]',
      },
    ];
  
    for (const fixture of fixtures) {
      const before = Array.isArray(fixture.value) ? [...fixture.value] : fixture.value;
      expectStorageFailure(
        () => encode(fixture.value),
        fixture.storageCode,
        fixture.storagePath,
      );
      const designError = captureDesignFailure(fixture.value);
      expect(designError).toMatchObject({ code: fixture.designCode, path: fixture.designPath });
      expect(fixture.value).toEqual(before);
      if (fixture.value !== null && typeof fixture.value === 'object') {
        expect(Object.isFrozen(fixture.value)).toBe(false);
      }
    }
  
    let coercions = 0;
    const coercible = { toString: () => { coercions += 1; return 'coerced'; } };
    expectStorageFailure(
      () => encode(['root', coercible]),
      'WORKFLOW_DESIGN_STORAGE_IDENTITY_INVALID_PATH',
      '$[1]',
    );
    expect(coercions).toBe(0);
  });

  it('pins valid limits and rejects path, segment, and key excess before reading surplus input (AC3, AC5)', () => {
    const encode = requirePublicFunction<EncodeStorageKey>('encodeWorkflowDesignStorageKey');
    const decode = requirePublicFunction<DecodeStorageKey>('decodeWorkflowDesignStorageKey');
    const maxSegments = Array.from({ length: MAX_PATH_SEGMENTS }, (_, index) => `s${index}`);
    const maxSegment = ['x'.repeat(MAX_SEGMENT_LENGTH)];
  
    expect(decode(encode(maxSegments))).toEqual(maxSegments);
    expect(decode(encode(maxSegment))).toEqual(maxSegment);
  
    let surplusReads = 0;
    const tooMany = Array.from({ length: MAX_PATH_SEGMENTS + 1 }, (_, index) => `s${index}`);
    Object.defineProperty(tooMany, String(MAX_PATH_SEGMENTS), {
      enumerable: true,
      configurable: true,
      get: () => {
        surplusReads += 1;
        return 'must-not-read';
      },
    });
    expectStorageFailure(
      () => encode(tooMany),
      'WORKFLOW_DESIGN_STORAGE_IDENTITY_LIMIT_EXCEEDED',
      '$',
    );
    expect(surplusReads).toBe(0);
    expectStorageFailure(
      () => encode(['x'.repeat(MAX_SEGMENT_LENGTH + 1)]),
      'WORKFLOW_DESIGN_STORAGE_IDENTITY_LIMIT_EXCEEDED',
      '$[0]',
    );
    expectStorageFailure(
      () => decode(canonicalKey(Array.from({ length: MAX_PATH_SEGMENTS + 1 }, () => 'x'))),
      'WORKFLOW_DESIGN_STORAGE_IDENTITY_LIMIT_EXCEEDED',
      '$',
    );
    expectStorageFailure(
      () => decode(canonicalKey(['x'.repeat(MAX_SEGMENT_LENGTH + 1)])),
      'WORKFLOW_DESIGN_STORAGE_IDENTITY_LIMIT_EXCEEDED',
      '$[0]',
    );
    expectStorageFailure(
      () => decode(EXPECTED_PREFIX + 'x'.repeat(MAX_CANONICAL_KEY_LENGTH + 1)),
      'WORKFLOW_DESIGN_STORAGE_IDENTITY_LIMIT_EXCEEDED',
      '$',
    );
  });

  it('rejects sparse, accessor, exotic, and reflection-failing paths without invoking caller code (AC3, AC5)', () => {
    const encode = requirePublicFunction<EncodeStorageKey>('encodeWorkflowDesignStorageKey');
  
    const sparse = new Array<string>(1);
    expectStorageFailure(
      () => encode(sparse),
      'WORKFLOW_DESIGN_STORAGE_IDENTITY_INVALID_PATH',
      '$[0]',
    );
  
    let getterCalls = 0;
    const accessor: string[] = [];
    Object.defineProperty(accessor, '0', {
      enumerable: true,
      configurable: true,
      get: () => {
        getterCalls += 1;
        return 'must-not-run';
      },
    });
    accessor.length = 1;
    expectStorageFailure(
      () => encode(accessor),
      'WORKFLOW_DESIGN_STORAGE_IDENTITY_INVALID_PATH',
      '$[0]',
    );
    expect(getterCalls).toBe(0);
  
    const withExtra = ['root'];
    Object.defineProperty(withExtra, 'extra', { enumerable: true, value: 'not-a-segment' });
    expectStorageFailure(
      () => encode(withExtra),
      'WORKFLOW_DESIGN_STORAGE_IDENTITY_INVALID_PATH',
      '$',
    );
  
    class PathSubclass extends Array<string> {}
    expectStorageFailure(
      () => encode(new PathSubclass('root')),
      'WORKFLOW_DESIGN_STORAGE_IDENTITY_INVALID_PATH',
      '$',
    );
  
    const cause = new Error('getPrototypeOf trap');
    const reflected = new Proxy(['root'], {
      getPrototypeOf: () => { throw cause; },
    });
    const error = expectStorageFailure(
      () => encode(reflected),
      'WORKFLOW_DESIGN_STORAGE_IDENTITY_REFLECTION_FAILED',
      '$',
    );
    expect(error.cause).toBe(cause);
  });

  it('strictly rejects non-string, wrong-prefix, malformed, trailing, legacy, scoped, and non-array keys (AC4)', () => {
    const decode = requirePublicFunction<DecodeStorageKey>('decodeWorkflowDesignStorageKey');
    const invalidKeys: readonly unknown[] = [
      undefined,
      null,
      7,
      new String(canonicalKey(['root'])),
      '',
      EXPECTED_PREFIX.toUpperCase() + '["root"]',
      '_hx:workflow-design:["root"]',
      EXPECTED_PREFIX,
      EXPECTED_PREFIX + '[',
      EXPECTED_PREFIX + '["root",]',
      EXPECTED_PREFIX + '["root"]garbage',
      EXPECTED_PREFIX + 'null',
      EXPECTED_PREFIX + '"root"',
      EXPECTED_PREFIX + '{"0":"root"}',
      EXPECTED_PREFIX + 'root:child',
      'tenant-a:' + canonicalKey(['root']),
    ];
  
    for (const key of invalidKeys) {
      expectStorageFailure(
        () => decode(key),
        'WORKFLOW_DESIGN_STORAGE_IDENTITY_INVALID_KEY',
        '$',
      );
    }
  });

  it('rejects alternate but parseable JSON spellings as non-canonical with repeatable failures (AC4, AC5)', () => {
    const decode = requirePublicFunction<DecodeStorageKey>('decodeWorkflowDesignStorageKey');
    const nonCanonical = [
      EXPECTED_PREFIX + '[ "root" ]',
      EXPECTED_PREFIX + '["root"] ',
      EXPECTED_PREFIX + '["\\u0072oot"]',
      EXPECTED_PREFIX + '["root\\/child"]',
      EXPECTED_PREFIX + '["\\uD800"]',
    ];
  
    for (const key of nonCanonical) {
      const first = expectStorageFailure(
        () => decode(key),
        'WORKFLOW_DESIGN_STORAGE_IDENTITY_NON_CANONICAL_KEY',
        '$',
      );
      const second = expectStorageFailure(
        () => decode(key),
        'WORKFLOW_DESIGN_STORAGE_IDENTITY_NON_CANONICAL_KEY',
        '$',
      );
      expect({ code: second.code, path: second.path, message: second.message }).toEqual({
        code: first.code,
        path: first.path,
        message: first.message,
      });
    }
  });

  it('depends on no browser, storage, network, VS Code, renderer, facade, or host scope (AC6)', () => {
    const encode = requirePublicFunction<EncodeStorageKey>('encodeWorkflowDesignStorageKey');
    const decode = requirePublicFunction<DecodeStorageKey>('decodeWorkflowDesignStorageKey');
    const globalNames = [
      'indexedDB',
      'localStorage',
      'fetch',
      'document',
      'acquireVsCodeApi',
    ] as const;
    const originals = globalNames.map(name => [
      name,
      Object.getOwnPropertyDescriptor(globalThis, name),
    ] as const);
  
    try {
      for (const [name, descriptor] of originals) {
        if (descriptor?.configurable === false) continue;
        Object.defineProperty(globalThis, name, {
          configurable: true,
          get: () => { throw new Error(`Identity helper accessed ${name}`); },
        });
      }
  
      const path = ['root', 'child'];
      const key = encode(path);
      expect(key).toBe('_hx:workflow-designer:["root","child"]');
      expect(decode(key)).toEqual(path);
      expect(key).not.toContain('tenant');
      expect(key).not.toContain('workspace');
      expect(key).not.toContain('environment');
    } finally {
      for (const [name, descriptor] of originals) {
        if (descriptor?.configurable === false) continue;
        if (descriptor) Object.defineProperty(globalThis, name, descriptor);
        else Reflect.deleteProperty(globalThis, name);
      }
    }
  });
});
