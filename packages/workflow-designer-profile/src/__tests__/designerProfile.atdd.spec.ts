import { describe, expect, it } from 'vitest';

import {
  DESIGNER_NODE_RULE_MATCH_FIELDS,
  DESIGNER_NODE_RULE_PRECEDENCE,
  DESIGNER_NODE_RULE_RESULT_FIELDS,
  DESIGNER_PROFILE_LIMITS,
  DESIGNER_SHAPE_DIMENSION_MAX,
  DESIGNER_SHAPE_DIMENSION_MIN,
  DESIGNER_SHAPE_GEOMETRY_KINDS,
  DesignerProfileValidationError,
  compileDesignerProfile,
  createDesignerProfileVersionUnsupportedDiagnostic,
  createDesignerProtocolVersionUnsupportedDiagnostic,
  validateDesignerShapeDeclarations,
} from '../index.js';

type MutableRow = Record<string, unknown>;

const profile = (overrides: MutableRow = {}): MutableRow => ({
  schemaVersion: 1,
  metadata: { id: 'standard', name: 'Standard profile' },
  activeThemeId: 'light',
  themes: {},
  tokens: {},
  shapes: {},
  nodeRules: [],
  connectivityRules: [],
  canvas: {},
  sampleWorkflows: [],
  ...overrides,
});

const captureError = (input: unknown): DesignerProfileValidationError => {
  let thrown: unknown;
  try {
    compileDesignerProfile(input);
  } catch (error) {
    thrown = error;
  }
  expect(thrown).toBeInstanceOf(DesignerProfileValidationError);
  return thrown as DesignerProfileValidationError;
};

const expectDeepFrozen = (value: unknown, seen = new WeakSet<object>()): void => {
  if (value === null || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  expect(Object.isFrozen(value)).toBe(true);
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor !== undefined && 'value' in descriptor) expectDeepFrozen(descriptor.value, seen);
  }
};

const nestedRecord = (depth: number): MutableRow => {
  const root: MutableRow = {};
  let cursor = root;
  for (let index = 1; index < depth; index += 1) {
    const child: MutableRow = {};
    cursor.next = child;
    cursor = child;
  }
  return root;
};

const shapeRecords = (count: number): MutableRow => Object.fromEntries(
  Array.from(
    { length: count },
    (_, index) => [`item-${index}`, {
      geometry: 'rectangle',
      sizing: { mode: 'fixed', width: 200, height: 100 },
    }],
  ),
);

const themeRecords = (count: number): MutableRow => Object.fromEntries(
  Array.from({ length: count }, (_, index) => [`theme-${index}`, { parentId: 'light' }]),
);
const fixedRectangle = {
  geometry: 'rectangle',
  sizing: { mode: 'fixed', width: 200, height: 100 },
} as const;

const nodeRule = (index: number): MutableRow => ({
  id: `rule-${index}`,
  enabled: true,
  priority: index,
  matcher: { id: `step-${index}` },
  result: { shapeId: 'unknown' },
  description: `Rule ${index}`,
});


describe('Story 1.1 — compiled DesignerProfile public contract', () => {
  it('returns a detached deeply frozen snapshot while leaving every caller value mutable', () => {
    const nodeStyle = { backgroundColor: '#2563eb' };
    const theme = { parentId: 'light', styles: { node: nodeStyle } };
    const rule = nodeRule(0);
    const source = profile({
      metadata: { id: 'standard', name: 'Standard profile', description: 'Portable policy' },
      themes: { base: theme },
      shapes: { default: fixedRectangle, unknown: fixedRectangle },
      nodeRules: [rule],
      canvas: { background: { color: '#ffffff' } },
    });
    const before = structuredClone(source);

    const compiled = compileDesignerProfile(source);

    expect(compiled).toEqual(before);
    expect(compiled).not.toBe(source);
    expect(compiled.themes.base).not.toBe(theme);
    expect(compiled.themes.base.styles?.node).not.toBe(nodeStyle);
    expect(compiled.nodeRules[0]).not.toBe(rule);
    expectDeepFrozen(compiled);
    expectDeepFrozen(compiled.metadata);

    nodeStyle.backgroundColor = '#dc2626';
    rule.id = 'changed';
    expect(compiled.themes.base).toEqual({
      parentId: 'light',
      styles: { node: { backgroundColor: '#2563eb' } },
    });
    expect(compiled.nodeRules[0]).toEqual((before.nodeRules as readonly MutableRow[])[0]);
    expect(Object.isFrozen(source)).toBe(false);
    expect(Object.isFrozen(theme)).toBe(false);
    expect(Object.isFrozen(rule)).toBe(false);
  });

  it('rejects accessors, present undefined optionals, non-JSON descriptors, and cycles with typed paths', () => {
    let accessorReads = 0;
    const accessorTokens: MutableRow = {};
    Object.defineProperty(accessorTokens, 'secret', {
      enumerable: true,
      get: () => {
        accessorReads += 1;
        return 'must-not-run';
      },
    });
    const symbolCanvas: MutableRow = {};
    Object.defineProperty(symbolCanvas, Symbol('not-json'), { enumerable: true, value: true });
    const cyclicCanvas: MutableRow = {};
    cyclicCanvas.self = cyclicCanvas;

    const undefinedDescription = captureError(profile({
      metadata: { id: 'standard', name: 'Standard profile', description: undefined },
    }));
    expect(undefinedDescription).toMatchObject({
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["metadata"]["description"]',
    });

    const accessor = captureError(profile({ tokens: accessorTokens }));
    expect(accessor).toMatchObject({
      code: 'DESIGNER_PROFILE_ACCESSOR_VALUE',
      path: '$["tokens"]["secret"]',
    });
    expect(accessorReads).toBe(0);

    expect(captureError(profile({ canvas: symbolCanvas }))).toMatchObject({
      code: 'DESIGNER_PROFILE_NON_JSON_VALUE',
      path: '$["canvas"]',
    });
    expect(captureError(profile({ canvas: cyclicCanvas }))).toMatchObject({
      code: 'DESIGNER_PROFILE_CYCLIC_VALUE',
      path: '$["canvas"]["self"]',
    });
    expect(captureError(profile({ canvas: { value: Number.NaN } }))).toMatchObject({
      code: 'DESIGNER_PROFILE_NON_JSON_VALUE',
      path: '$["canvas"]["value"]',
    });
  });

  it('accepts exact string, depth, collection, and decoded-item limits and rejects the next value', () => {
    const exactString = 'x'.repeat(DESIGNER_PROFILE_LIMITS.maxStringLength);
    expect(compileDesignerProfile(profile({ metadata: { id: exactString, name: 'Profile' } })).metadata.id)
      .toHaveLength(DESIGNER_PROFILE_LIMITS.maxStringLength);
    expect(captureError(profile({
      metadata: { id: `${exactString}x`, name: 'Profile' },
    })).code).toBe('DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED');

    expect(compileDesignerProfile(profile({
      canvas: nestedRecord(DESIGNER_PROFILE_LIMITS.maxDepth),
    })).canvas).toBeDefined();
    expect(captureError(profile({
      canvas: nestedRecord(DESIGNER_PROFILE_LIMITS.maxDepth + 1),
    })).code).toBe('DESIGNER_PROFILE_DEPTH_LIMIT_EXCEEDED');

    expect(Object.keys(compileDesignerProfile(profile({
      themes: themeRecords(DESIGNER_PROFILE_LIMITS.maxThemes),
    })).themes)).toHaveLength(DESIGNER_PROFILE_LIMITS.maxThemes);
    expect(captureError(profile({
      themes: themeRecords(DESIGNER_PROFILE_LIMITS.maxThemes + 1),
    })).code).toBe('DESIGNER_PROFILE_COLLECTION_LIMIT_EXCEEDED');

    expect(compileDesignerProfile(profile({
      shapes: { default: fixedRectangle, unknown: fixedRectangle },
      nodeRules: Array.from(
        { length: DESIGNER_PROFILE_LIMITS.maxNodeRules },
        (_, index) => nodeRule(index),
      ),
    })).nodeRules).toHaveLength(DESIGNER_PROFILE_LIMITS.maxNodeRules);
    expect(captureError(profile({
      nodeRules: Array.from(
        { length: DESIGNER_PROFILE_LIMITS.maxNodeRules + 1 },
        (_, index) => nodeRule(index),
      ),
    })).code).toBe('DESIGNER_PROFILE_COLLECTION_LIMIT_EXCEEDED');

    const exactDecodedItems = DESIGNER_PROFILE_LIMITS.maxItems - 8;
    expect(compileDesignerProfile(profile({
      canvas: { values: Array.from({ length: exactDecodedItems }, () => null) },
    })).canvas).toBeDefined();
    expect(captureError(profile({
      canvas: { values: Array.from({ length: exactDecodedItems + 1 }, () => null) },
    })).code).toBe('DESIGNER_PROFILE_ITEM_LIMIT_EXCEEDED');
  });

  it('admits the reachable sample-workflow item boundary and refuses dominated sample ceilings before indexed reads', () => {
    const reachableSamples = DESIGNER_PROFILE_LIMITS.maxItems - 7;
    const samples = Array.from({ length: reachableSamples }, () => ({}));
    expect(compileDesignerProfile(profile({ sampleWorkflows: samples })).sampleWorkflows)
      .toEqual(samples);
    for (const length of [
      reachableSamples + 1,
      DESIGNER_PROFILE_LIMITS.maxSampleWorkflows,
      DESIGNER_PROFILE_LIMITS.maxSampleWorkflows + 1,
    ]) {
      let indexedReads = 0;
      let keyEnumerations = 0;
      const sampleWorkflows = new Proxy(new Array<MutableRow>(length), {
        ownKeys(target) {
          keyEnumerations += 1;
          return Reflect.ownKeys(target);
        },
        getOwnPropertyDescriptor(target, key) {
          if (typeof key === 'string' && /^(?:0|[1-9]\d*)$/.test(key)) indexedReads += 1;
          return Reflect.getOwnPropertyDescriptor(target, key);
        },
      });
      expect(captureError(profile({ sampleWorkflows }))).toMatchObject({
        code: 'DESIGNER_PROFILE_ITEM_LIMIT_EXCEEDED',
        path: '$["sampleWorkflows"]',
      });
      expect(indexedReads).toBe(0);
      expect(keyEnumerations).toBe(0);
    }
  });

  it('refuses theme and connectivity collection overflow before inspecting any entry descriptors', () => {
    let themeReads = 0;
    const themes = new Proxy(themeRecords(DESIGNER_PROFILE_LIMITS.maxThemes + 1), {
      getOwnPropertyDescriptor(target, key) {
        themeReads += 1;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    expect(captureError(profile({ themes }))).toMatchObject({
      code: 'DESIGNER_PROFILE_COLLECTION_LIMIT_EXCEEDED',
      path: '$["themes"]',
    });
    expect(themeReads).toBe(0);
    let indexedReads = 0;
    let keyEnumerations = 0;
    const connectivityRules = new Proxy(
      new Array<MutableRow>(DESIGNER_PROFILE_LIMITS.maxConnectivityRules + 1),
      {
        ownKeys(target) {
          keyEnumerations += 1;
          return Reflect.ownKeys(target);
        },
        getOwnPropertyDescriptor(target, key) {
          if (typeof key === 'string' && /^(?:0|[1-9]\d*)$/.test(key)) indexedReads += 1;
          return Reflect.getOwnPropertyDescriptor(target, key);
        },
      },
    );
    expect(captureError(profile({ connectivityRules }))).toMatchObject({
      code: 'DESIGNER_PROFILE_COLLECTION_LIMIT_EXCEEDED',
      path: '$["connectivityRules"]',
    });
    expect(indexedReads).toBe(0);
    expect(keyEnumerations).toBe(0);
  });

  it('refuses excessive array items and depth before enumerating or reflecting child values', () => {
    let itemEnumerations = 0;
    const values = new Proxy(new Array(DESIGNER_PROFILE_LIMITS.maxItems), {
      ownKeys(target) {
        itemEnumerations += 1;
        return Reflect.ownKeys(target);
      },
    });
    expect(captureError(profile({ canvas: { values } }))).toMatchObject({
      code: 'DESIGNER_PROFILE_ITEM_LIMIT_EXCEEDED',
      path: '$["canvas"]["values"]',
    });
    expect(itemEnumerations).toBe(0);
    let depthReflections = 0;
    const tooDeep = new Proxy({}, {
      getPrototypeOf(target) {
        depthReflections += 1;
        return Reflect.getPrototypeOf(target);
      },
    });
    const canvas = nestedRecord(DESIGNER_PROFILE_LIMITS.maxDepth);
    let leaf = canvas;
    for (let depth = 1; depth < DESIGNER_PROFILE_LIMITS.maxDepth; depth += 1) {
      leaf = leaf.next as MutableRow;
    }
    leaf.next = tooDeep;
    expect(captureError(profile({ canvas }))).toMatchObject({
      code: 'DESIGNER_PROFILE_DEPTH_LIMIT_EXCEEDED',
      path: `$["canvas"]${'["next"]'.repeat(DESIGNER_PROFILE_LIMITS.maxDepth)}`,
    });
    expect(depthReflections).toBe(0);
  });

  it('canonicalizes nested key order and rejects fields outside the closed v1 schema', () => {
    const first = compileDesignerProfile(profile({
      themes: {
        zebra: { parentId: 'light', styles: { node: { borderWidth: 2, backgroundColor: '#ffffff' } } },
        alpha: { parentId: 'light', styles: { node: { fontWeight: 4, color: '#111111' } } },
      },
    }));
    const second = compileDesignerProfile(profile({
      themes: {
        alpha: { parentId: 'light', styles: { node: { color: '#111111', fontWeight: 4 } } },
        zebra: { parentId: 'light', styles: { node: { backgroundColor: '#ffffff', borderWidth: 2 } } },
      },
    }));

    expect(Object.keys(first.themes)).toEqual(['alpha', 'zebra']);
    expect(Object.keys(first.themes.alpha)).toEqual(['parentId', 'styles']);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    expect(captureError({ ...profile(), extra: true })).toMatchObject({
      code: 'DESIGNER_PROFILE_UNKNOWN_FIELD',
      path: '$["extra"]',
    });
    expect(captureError(profile({
      metadata: { id: 'standard', name: 'Standard profile', extra: true },
    }))).toMatchObject({
      code: 'DESIGNER_PROFILE_UNKNOWN_FIELD',
      path: '$["metadata"]["extra"]',
    });
  });

  it('publishes distinct missing-field and non-plain input error variants', () => {
    const missingCanvas = profile();
    delete missingCanvas.canvas;
    expect(captureError(missingCanvas)).toMatchObject({
      code: 'DESIGNER_PROFILE_MISSING_FIELD',
      path: '$["canvas"]',
    });

    const nonPlain = Object.assign(Object.create({ inherited: true }) as MutableRow, profile());
    expect(captureError(nonPlain)).toMatchObject({
      code: 'DESIGNER_PROFILE_NON_PLAIN_VALUE',
      path: '$',
    });
  });

  it('rejects over-budget record keys before sorting or copying their values', () => {
    const oversizedKey = 'k'.repeat(DESIGNER_PROFILE_LIMITS.maxStringLength + 1);
    expect(captureError(profile({ tokens: { [oversizedKey]: true } }))).toMatchObject({
      code: 'DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED',
      path: '$["tokens"]',
    });

    const tooManyKeys = Object.fromEntries(Array.from(
      { length: DESIGNER_PROFILE_LIMITS.maxItems + 1 },
      (_, index) => [`key-${index}`, null],
    ));
    expect(captureError(profile({ tokens: tooManyKeys }))).toMatchObject({
      code: 'DESIGNER_PROFILE_ITEM_LIMIT_EXCEEDED',
      path: '$["tokens"]',
    });
  });

  it('rejects required-field accessors without reading them', () => {
    let reads = 0;
    const source = profile();
    Object.defineProperty(source, 'activeThemeId', {
      enumerable: true,
      get: () => {
        reads += 1;
        return 'light';
      },
    });

    expect(captureError(source)).toMatchObject({
      code: 'DESIGNER_PROFILE_ACCESSOR_VALUE',
      path: '$["activeThemeId"]',
    });
    expect(reads).toBe(0);
  });

  it('accepts exactly 256 shapes and rejects the independent shape-catalog overflow', () => {
    expect(Object.keys(compileDesignerProfile(profile({
      shapes: shapeRecords(DESIGNER_PROFILE_LIMITS.maxShapes),
    })).shapes)).toHaveLength(DESIGNER_PROFILE_LIMITS.maxShapes);
    expect(captureError(profile({
      shapes: shapeRecords(DESIGNER_PROFILE_LIMITS.maxShapes + 1),
    }))).toMatchObject({
      code: 'DESIGNER_PROFILE_COLLECTION_LIMIT_EXCEEDED',
      path: '$["shapes"]',
    });
  });

  it('validates and freezes every closed version-1 shape declaration in deterministic key order', () => {
    const shapes = Object.fromEntries(
      [...DESIGNER_SHAPE_GEOMETRY_KINDS].reverse().map((geometry, index) => [
        geometry,
        {
          geometry,
          sizing: {
            mode: 'fixed',
            width: geometry === 'square' || geometry === 'circle' ? 100 : 200 + index,
            height: 100,
          },
        },
      ]),
    );

    const compiled = compileDesignerProfile(profile({ shapes }));

    expect(Object.keys(compiled.shapes)).toEqual([...DESIGNER_SHAPE_GEOMETRY_KINDS].sort());
    expect(compiled.shapes).toEqual(shapes);
    expectDeepFrozen(compiled.shapes);
    expect(compiled.shapes).not.toBe(shapes);
  });

  it('rejects non-positive dimensions and unequal square or circle dimensions', () => {
    for (const [geometry, sizing, path] of [
      ['rectangle', { mode: 'fixed', width: 0, height: 100 }, '$["shapes"]["default"]["sizing"]["width"]'],
      ['square', { mode: 'fixed', width: 100, height: 80 }, '$["shapes"]["default"]["sizing"]'],
      ['circle', {
        mode: 'resizable',
        initialWidth: 100,
        initialHeight: 100,
        minWidth: 40,
        minHeight: 50,
      }, '$["shapes"]["default"]["sizing"]'],
      ['square', {
        mode: 'resizable',
        initialWidth: 100,
        initialHeight: 101,
      }, '$["shapes"]["default"]["sizing"]'],
    ] as const) {
      expect(captureError(profile({
        shapes: { default: { geometry, sizing } },
      }))).toMatchObject({
        code: 'DESIGNER_PROFILE_INVALID_INPUT',
        path,
      });
    }
  });

  it('accepts the practical dimension endpoints and rejects values or initials outside them', () => {
    const accepted = compileDesignerProfile(profile({
      shapes: {
        default: {
          geometry: 'rectangle',
          sizing: {
            mode: 'fixed',
            width: DESIGNER_SHAPE_DIMENSION_MAX,
            height: DESIGNER_SHAPE_DIMENSION_MIN,
          },
        },
      },
    }));
    expect(accepted.shapes.default?.sizing).toEqual({
      mode: 'fixed',
      width: DESIGNER_SHAPE_DIMENSION_MAX,
      height: DESIGNER_SHAPE_DIMENSION_MIN,
    });

    for (const [sizing, path] of [
      [
        { mode: 'fixed', width: DESIGNER_SHAPE_DIMENSION_MAX + 1, height: 100 },
        '$["shapes"]["default"]["sizing"]["width"]',
      ],
      [
        { mode: 'fixed', width: DESIGNER_SHAPE_DIMENSION_MIN - 1, height: 100 },
        '$["shapes"]["default"]["sizing"]["width"]',
      ],
      [
        { mode: 'resizable', initialWidth: 40, initialHeight: 100, minWidth: 50 },
        '$["shapes"]["default"]["sizing"]',
      ],
      [
        { mode: 'resizable', initialWidth: 400, initialHeight: 100, maxWidth: 320 },
        '$["shapes"]["default"]["sizing"]',
      ],
      [
        { mode: 'resizable', initialWidth: 100, initialHeight: 40, minHeight: 50 },
        '$["shapes"]["default"]["sizing"]',
      ],
      [
        { mode: 'resizable', initialWidth: 100, initialHeight: 400, maxHeight: 320 },
        '$["shapes"]["default"]["sizing"]',
      ],
    ] as const) {
      expect(captureError(profile({
        shapes: { default: { geometry: 'rectangle', sizing } },
      }))).toMatchObject({
        code: 'DESIGNER_PROFILE_INVALID_INPUT',
        path,
      });
    }
  });

  it('requires symmetric square and circle bound pairs by both presence and value', () => {
    for (const sizing of [
      {
        mode: 'resizable',
        initialWidth: 100,
        initialHeight: 100,
        minWidth: 80,
      },
      {
        mode: 'resizable',
        initialWidth: 100,
        initialHeight: 100,
        maxWidth: 160,
        maxHeight: 150,
      },
      {
        mode: 'resizable',
        initialWidth: 100,
        initialHeight: 100,
        maxWidth: 160,
      },
    ] as const) {
      expect(captureError(profile({
        shapes: { default: { geometry: 'circle', sizing } },
      }))).toMatchObject({
        code: 'DESIGNER_PROFILE_INVALID_INPUT',
        path: '$["shapes"]["default"]["sizing"]',
      });
    }
  });

  it('preflights the direct public shape catalog before reading entry values', () => {
    let reads = 0;
    const shapes: MutableRow = {};
    for (let index = 0; index <= DESIGNER_PROFILE_LIMITS.maxShapes; index += 1) {
      Object.defineProperty(shapes, `shape-${index}`, {
        enumerable: true,
        get: () => {
          reads += 1;
          return { geometry: 'rectangle', sizing: { mode: 'fixed', width: 200, height: 100 } };
        },
      });
    }
    expect(() => validateDesignerShapeDeclarations(shapes)).toThrow(expect.objectContaining({
      code: 'DESIGNER_PROFILE_COLLECTION_LIMIT_EXCEEDED',
      path: '$["shapes"]',
    }));
    expect(reads).toBe(0);
  });

  it('rejects numeric named array properties that are not canonical indices below length', () => {
    const nodeRules: MutableRow[] = [];
    Object.defineProperty(nodeRules, '4294967295', {
      enumerable: true,
      value: {},
    });

    expect(captureError(profile({ nodeRules }))).toMatchObject({
      code: 'DESIGNER_PROFILE_NON_JSON_VALUE',
      path: '$["nodeRules"]["4294967295"]',
    });
  });

  it('accepts the connectivity-rule ceiling and rejects the first overflow entry', () => {
    expect(compileDesignerProfile(profile({
      shapes: { source: fixedRectangle },
      connectivityRules: Array.from(
        { length: DESIGNER_PROFILE_LIMITS.maxConnectivityRules },
        (_, index) => ({
          id: `connectivity-${index}`,
          enabled: true,
          priority: index,
          selector: { sourceShapeId: 'source' },
          appearance: {
            color: '#2563eb',
            edge: { path: 'orthogonal', stroke: 'solid' },
            marker: { form: 'closed-triangle', placement: 'end' },
            sourceHandle: { form: 'circle' },
            targetHandle: { form: 'circle' },
          },
        }),
      ),
    })).connectivityRules).toHaveLength(DESIGNER_PROFILE_LIMITS.maxConnectivityRules);
    expect(captureError(profile({
      shapes: { source: fixedRectangle },
      connectivityRules: Array.from(
        { length: DESIGNER_PROFILE_LIMITS.maxConnectivityRules + 1 },
        (_, index) => ({
          id: `connectivity-${index}`,
          enabled: true,
          priority: index,
          selector: { sourceShapeId: 'source' },
          appearance: {
            color: '#2563eb',
            edge: { path: 'orthogonal', stroke: 'solid' },
            marker: { form: 'closed-triangle', placement: 'end' },
            sourceHandle: { form: 'circle' },
            targetHandle: { form: 'circle' },
          },
        }),
      ),
    }))).toMatchObject({
      code: 'DESIGNER_PROFILE_COLLECTION_LIMIT_EXCEEDED',
      path: '$["connectivityRules"]',
    });
  });

  it('preserves the typed path and original cause for reflection failures', () => {
    const cause = new Error('reflection trap');
    const throwingCanvas = new Proxy({}, {
      getPrototypeOf(): never {
        throw cause;
      },
    });

    const error = captureError(profile({ canvas: throwingCanvas }));

    expect(error).toMatchObject({
      code: 'DESIGNER_PROFILE_REFLECTION_FAILED',
      path: '$["canvas"]',
    });
    expect(error.cause).toBe(cause);
  });

  it('bounds every public compatibility diagnostic field and completed text', () => {
    const oversized = 'x'.repeat(20_000);
    const profileDiagnostic = createDesignerProfileVersionUnsupportedDiagnostic(oversized);
    const protocolDiagnostic = createDesignerProtocolVersionUnsupportedDiagnostic({
      routeId: oversized,
      hostId: oversized,
      adapterId: oversized,
      registrationProtocolVersion: oversized,
      adapterProtocolVersion: oversized,
      inputIndex: 7,
    });

    for (const diagnostic of [profileDiagnostic, protocolDiagnostic]) {
      expect(diagnostic.id.length).toBeLessThanOrEqual(4_096);
      expect(diagnostic.safeMessage.length).toBeLessThanOrEqual(4_096);
      for (const value of Object.values(diagnostic.safeDetails)) {
        if (typeof value === 'string') expect(value.length).toBeLessThanOrEqual(4_096);
      }
      expectDeepFrozen(diagnostic);
    }
  });
});

describe('Story 1.6 — normalized simple node rule declarations', () => {
  it('publishes the closed grammar and retains frozen source-index and invalid-matcher provenance', () => {
    const sourceRule = {
      id: 'task-rule',
      enabled: true,
      priority: 10,
      matcher: {
        type: 'TASK',
        metadata: 'customer-a',
        provider: { regex: '^hexasync$' },
      },
      result: {
        shapeId: 'action',
        contentKey: 'task-card',
        styleKey: 'task-style',
        connectivityKey: 'task-flow',
        semanticRole: 'action',
      },
      description: 'Classify task steps',
    };
    const compiled = compileDesignerProfile(profile({
      shapes: {
        unknown: fixedRectangle,
        default: fixedRectangle,
        action: {
          geometry: 'hexagon',
          sizing: { mode: 'fixed', width: 240, height: 96 },
        },
      },
      nodeRules: [sourceRule],
    }));
    const declaration = compiled.nodeRules[0]!;

    expect(DESIGNER_NODE_RULE_MATCH_FIELDS).toEqual([
      'id', 'key', 'type', 'displayType', 'provider', 'next', 'rootStep',
    ]);
    expect(DESIGNER_NODE_RULE_RESULT_FIELDS).toEqual([
      'shapeId', 'contentKey', 'styleKey', 'connectivityKey', 'semanticRole',
    ]);
    expect(DESIGNER_NODE_RULE_PRECEDENCE).toEqual([
      'priority:desc', 'specificity:desc', 'declarationIndex:asc', 'ruleId:asc',
    ]);
    expect(declaration).toEqual(sourceRule);
    expect(declaration.exactMatcher).toEqual({ type: 'TASK' });
    expect(declaration).not.toBe(sourceRule);
    expect(declaration.declarationIndex).toBe(0);
    expect((declaration.matcher as MutableRow).provider).not.toBe(sourceRule.matcher.provider);
    expect(declaration.invalidMatchers).toEqual([
      {
        kind: 'field-unsupported',
        field: 'metadata',
        sourcePath: '$["nodeRules"][0]["matcher"]["metadata"]',
      },
      {
        kind: 'matcher-invalid',
        field: 'provider',
        actualValueKind: 'record',
        sourcePath: '$["nodeRules"][0]["matcher"]["provider"]',
      },
    ]);
    expect(Object.keys(declaration)).toEqual([
      'id', 'enabled', 'priority', 'matcher', 'result', 'description',
    ]);
    expectDeepFrozen(declaration);
    expect(Object.isFrozen(sourceRule)).toBe(false);
  });

  it('preserves hostile matcher keys in frozen null-prototype records', () => {
    const matcher = Object.create(null) as MutableRow;
    matcher.type = 'TASK';
    Object.defineProperty(matcher, '__proto__', {
      enumerable: true,
      configurable: true,
      writable: true,
      value: 'hostile-but-inert',
    });
    const compiled = compileDesignerProfile(profile({
      shapes: { default: fixedRectangle, unknown: fixedRectangle },
      nodeRules: [{ ...nodeRule(0), matcher }],
    }));
    const declaration = compiled.nodeRules[0]!;
    const compiledMatcher = declaration.matcher;
    expect(compiledMatcher).toBeDefined();
    if (compiledMatcher === undefined) throw new Error('Expected a compiled simple matcher');

    expect(Object.getPrototypeOf(compiledMatcher)).toBeNull();
    expect(Object.prototype.hasOwnProperty.call(compiledMatcher, '__proto__')).toBe(true);
    expect(compiledMatcher.__proto__).toBe('hostile-but-inert');
    expect(declaration.exactMatcher).toEqual({ type: 'TASK' });
    expect(declaration.invalidMatchers).toEqual([{
      kind: 'field-unsupported',
      field: '__proto__',
      sourcePath: '$["nodeRules"][0]["matcher"]["__proto__"]',
    }]);
  });

  it('rejects empty matchers and malformed declarations while requiring both fallback shapes', () => {
    expect(captureError(profile({
      shapes: { default: fixedRectangle, unknown: fixedRectangle },
      nodeRules: [{ ...nodeRule(0), enabled: false, matcher: {} }],
    }))).toMatchObject({
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["nodeRules"][0]["matcher"]',
    });

    expect(captureError(profile({
      shapes: { default: fixedRectangle, unknown: fixedRectangle },
      nodeRules: [{ ...nodeRule(0), priority: Number.MAX_SAFE_INTEGER + 1 }],
    }))).toMatchObject({
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["nodeRules"][0]["priority"]',
    });
    expect(captureError(profile({
      shapes: { default: fixedRectangle, unknown: fixedRectangle },
      nodeRules: [nodeRule(0), nodeRule(0)],
    }))).toMatchObject({
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["nodeRules"][1]["id"]',
    });
    expect(captureError(profile({
      shapes: { default: fixedRectangle, unknown: fixedRectangle },
      nodeRules: [{ ...nodeRule(0), result: { shapeId: 'missing' } }],
    }))).toMatchObject({
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["nodeRules"][0]["result"]["shapeId"]',
    });
    expect(captureError(profile({
      shapes: { default: fixedRectangle, unknown: fixedRectangle },
      nodeRules: [{
        ...nodeRule(0),
        result: { shapeId: 'default', contentKey: ' \t ' },
      }],
    }))).toMatchObject({
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["nodeRules"][0]["result"]["contentKey"]',
    });
    expect(captureError(profile({
      shapes: {
        default: fixedRectangle,
        unknown: {
          geometry: 'rectangle',
          sizing: { mode: 'resizable', initialWidth: 200, initialHeight: 100 },
        },
      },
      nodeRules: [nodeRule(0)],
    }))).toMatchObject({
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["shapes"]["unknown"]',
    });
    expect(captureError(profile({
      shapes: {
        default: fixedRectangle,
        unknown: {
          geometry: 'hexagon',
          sizing: { mode: 'fixed', width: 200, height: 100 },
        },
      },
      nodeRules: [nodeRule(0)],
    }))).toMatchObject({
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["shapes"]["unknown"]',
    });
    expect(captureError(profile({
      shapes: { default: fixedRectangle, unknown: fixedRectangle },
      nodeRules: [{ ...nodeRule(0), extra: true }],
    }))).toMatchObject({
      code: 'DESIGNER_PROFILE_UNKNOWN_FIELD',
      path: '$["nodeRules"][0]["extra"]',
    });
    expect(captureError(profile({
      shapes: { default: fixedRectangle, unknown: fixedRectangle },
      nodeRules: [{ ...nodeRule(0), result: { shapeId: 'unknown', extra: true } }],
    }))).toMatchObject({
      code: 'DESIGNER_PROFILE_UNKNOWN_FIELD',
      path: '$["nodeRules"][0]["result"]["extra"]',
    });
    expect(captureError(profile({
      shapes: { unknown: fixedRectangle },
      nodeRules: [nodeRule(0)],
    }))).toMatchObject({
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["shapes"]["default"]',
    });
  });

  it('rejects an over-limit rule collection before inspecting any entry', () => {
    let reads = 0;
    const nodeRules = new Array<MutableRow>(DESIGNER_PROFILE_LIMITS.maxNodeRules + 1);
    Object.defineProperty(nodeRules, '0', {
      enumerable: true,
      get: () => {
        reads += 1;
        return nodeRule(0);
      },
    });

    expect(captureError(profile({ nodeRules }))).toMatchObject({
      code: 'DESIGNER_PROFILE_COLLECTION_LIMIT_EXCEEDED',
      path: '$["nodeRules"]',
    });
    expect(reads).toBe(0);
  });
});

describe('Story 1.8 — normalized endpoint-aware connectivity rules', () => {
  const paths = ['straight', 'orthogonal', 'rounded-orthogonal', 'smooth-step', 'bezier'] as const;
  const strokes = ['solid', 'dashed', 'dotted', 'dash-dot'] as const;
  const markers = ['none', 'closed-triangle', 'open-chevron', 'diamond', 'circle', 'bar'] as const;
  const placements = ['start', 'end', 'both'] as const;
  const handles = ['circle', 'square', 'diamond', 'pill', 'triangle'] as const;

  const appearance = (index: number): MutableRow => ({
    color: index % 2 === 0 ? '#2563eb' : 'rgb(37 99 235 / 80%)',
    edge: {
      path: paths[index % paths.length],
      stroke: strokes[index % strokes.length],
    },
    marker: {
      form: markers[index % markers.length],
      placement: placements[index % placements.length],
    },
    sourceHandle: { form: handles[index % handles.length] },
    targetHandle: { form: handles[(index + 1) % handles.length] },
  });

  const connectivityRule = (
    id: string,
    selector: MutableRow,
    index = 0,
  ): MutableRow => ({
    id,
    enabled: true,
    priority: 20 - index,
    selector,
    appearance: appearance(index),
    description: `ATDD connectivity rule ${id}`,
  });

  const connectivityProfile = (connectivityRules: readonly MutableRow[]): MutableRow => profile({
    shapes: {
      default: fixedRectangle,
      unknown: fixedRectangle,
      source: fixedRectangle,
      target: fixedRectangle,
    },
    connectivityRules,
  });

  it('[P0] normalizes the complete closed vocabulary with source indices, detachment, and deep immutability', () => {
    const sourceRules = [
      connectivityRule('source-only', { sourceShapeId: 'source' }, 0),
      connectivityRule('target-only', { targetShapeId: 'target' }, 1),
      connectivityRule('pair-2', { sourceShapeId: 'source', targetShapeId: 'target' }, 2),
      connectivityRule('pair-3', { sourceShapeId: 'source', targetShapeId: 'target' }, 3),
      connectivityRule('pair-4', { sourceShapeId: 'source', targetShapeId: 'target' }, 4),
      connectivityRule('pair-5', { sourceShapeId: 'source', targetShapeId: 'target' }, 5),
    ];
    const source = connectivityProfile(sourceRules);
    const before = JSON.stringify(source);
    const compiled = compileDesignerProfile(source) as unknown as Readonly<{
      connectivityRules: readonly Readonly<MutableRow & { declarationIndex: number }>[];
    }>;

    expect(compiled.connectivityRules.map(rule => rule.declarationIndex)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(compiled.connectivityRules.map(rule => (rule.appearance as MutableRow).edge)).toEqual(
      sourceRules.map(rule => (rule.appearance as MutableRow).edge),
    );
    expect(compiled.connectivityRules.map(rule => (rule.appearance as MutableRow).marker)).toEqual(
      sourceRules.map(rule => (rule.appearance as MutableRow).marker),
    );
    expect(compiled.connectivityRules[0]).not.toBe(sourceRules[0]);
    expect(compiled.connectivityRules[0]?.selector).not.toBe(sourceRules[0]?.selector);
    expect(compiled.connectivityRules[0]?.appearance).not.toBe(sourceRules[0]?.appearance);
    expectDeepFrozen(compiled.connectivityRules);
    expect(JSON.stringify(source)).toBe(before);
    expect(Object.isFrozen(source)).toBe(false);
    expect(Object.isFrozen(sourceRules[0]!)).toBe(false);
    expect(Object.isFrozen(sourceRules[0]!.appearance)).toBe(false);
  });

  it('[P0] rejects ambiguous, duplicate, unknown, unsafe, accessor, and non-plain declarations at exact paths', () => {
    const accessorRule = connectivityRule('accessor', { sourceShapeId: 'source' });
    Object.defineProperty(accessorRule, 'selector', {
      enumerable: true,
      get: () => {
        throw new Error('Connectivity selector getters must not run.');
      },
    });
    const nonPlainAppearance = Object.assign(Object.create({ inherited: true }), appearance(0)) as MutableRow;
    const cases = [
      {
        rules: [connectivityRule('neither', {})],
        code: 'DESIGNER_PROFILE_INVALID_INPUT',
        path: '$["connectivityRules"][0]["selector"]',
      },
      {
        rules: [
          connectivityRule('duplicate', { sourceShapeId: 'source' }),
          connectivityRule('duplicate', { targetShapeId: 'target' }),
        ],
        code: 'DESIGNER_PROFILE_INVALID_INPUT',
        path: '$["connectivityRules"][1]["id"]',
      },
      {
        rules: [connectivityRule('dead-source', { sourceShapeId: 'missing-source' })],
        code: 'DESIGNER_PROFILE_INVALID_INPUT',
        path: '$["connectivityRules"][0]["selector"]["sourceShapeId"]',
      },
      {
        rules: [connectivityRule('dead-target', { targetShapeId: 'missing-target' })],
        code: 'DESIGNER_PROFILE_INVALID_INPUT',
        path: '$["connectivityRules"][0]["selector"]["targetShapeId"]',
      },
      {
        rules: [{ ...connectivityRule('unknown', { sourceShapeId: 'source' }), extra: true }],
        code: 'DESIGNER_PROFILE_UNKNOWN_FIELD',
        path: '$["connectivityRules"][0]["extra"]',
      },
      {
        rules: [{
          ...connectivityRule('bad-path', { sourceShapeId: 'source' }),
          appearance: { ...appearance(0), edge: { path: 'arc', stroke: 'solid' } },
        }],
        code: 'DESIGNER_PROFILE_INVALID_INPUT',
        path: '$["connectivityRules"][0]["appearance"]["edge"]["path"]',
      },
      {
        rules: [{
          ...connectivityRule('bad-paint', { sourceShapeId: 'source' }),
          appearance: { ...appearance(0), color: 'url(https://example.invalid/paint)' },
        }],
        code: 'DESIGNER_PROFILE_INVALID_INPUT',
        path: '$["connectivityRules"][0]["appearance"]["color"]',
      },
      {
        rules: [accessorRule],
        code: 'DESIGNER_PROFILE_ACCESSOR_VALUE',
        path: '$["connectivityRules"][0]["selector"]',
      },
      {
        rules: [{
          ...connectivityRule('non-plain', { sourceShapeId: 'source' }),
          appearance: nonPlainAppearance,
        }],
        code: 'DESIGNER_PROFILE_NON_PLAIN_VALUE',
        path: '$["connectivityRules"][0]["appearance"]',
      },
    ] as const;

    for (const scenario of cases) {
      expect(captureError(connectivityProfile(scenario.rules as unknown as MutableRow[]))).toMatchObject({
        code: scenario.code,
        path: scenario.path,
      });
    }
  });
});

describe('Story 1.9 — inert semantic content keys', () => {
  it('[P0] accepts only detached inert global and shape keys at their exact profile paths', () => {
    const exactKey = 'k'.repeat(DESIGNER_PROFILE_LIMITS.maxStringLength);
    const oversizedKey = `${exactKey}k`;
    const sourceShape: MutableRow = {
      ...fixedRectangle,
      contentKey: 'shape-card',
    };
    const source = profile({
      fallbackContentKey: 'global-card',
      shapes: {
        default: sourceShape,
        unknown: fixedRectangle,
      },
    });
    const before = JSON.stringify(source);
    const compiled = compileDesignerProfile(source) as unknown as Readonly<{
      readonly fallbackContentKey?: string;
      readonly shapes: Readonly<Record<string, Readonly<MutableRow>>>;
    }>;

    expect(compiled.fallbackContentKey).toBe('global-card');
    expect(compiled.shapes.default?.contentKey).toBe('shape-card');
    expect(compiled.shapes.default).not.toBe(sourceShape);
    expectDeepFrozen(compiled);
    expect(JSON.stringify(source)).toBe(before);
    expect(Object.isFrozen(source)).toBe(false);
    expect(Object.isFrozen(sourceShape)).toBe(false);

    const exactCompiled = compileDesignerProfile(profile({
      fallbackContentKey: exactKey,
      shapes: {
        default: { ...fixedRectangle, contentKey: exactKey },
        unknown: fixedRectangle,
      },
    }));
    expect(exactCompiled.fallbackContentKey).toHaveLength(DESIGNER_PROFILE_LIMITS.maxStringLength);
    expect(exactCompiled.shapes.default?.contentKey)
      .toHaveLength(DESIGNER_PROFILE_LIMITS.maxStringLength);

    const invalidCases = [
      {
        value: profile({ fallbackContentKey: () => 'host-renderer' }),
        code: 'DESIGNER_PROFILE_INVALID_INPUT',
        path: '$["fallbackContentKey"]',
      },
      {
        value: profile({
          shapes: {
            default: { ...fixedRectangle, contentKey: { module: '@host/card' } },
            unknown: fixedRectangle,
          },
        }),
        code: 'DESIGNER_PROFILE_INVALID_INPUT',
        path: '$["shapes"]["default"]["contentKey"]',
      },
      {
        value: profile({ fallbackContentKey: '   ' }),
        code: 'DESIGNER_PROFILE_INVALID_INPUT',
        path: '$["fallbackContentKey"]',
      },
      {
        value: profile({ fallbackContentKey: oversizedKey }),
        code: 'DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED',
        path: '$["fallbackContentKey"]',
      },
      {
        value: profile({
          shapes: {
            default: { ...fixedRectangle, contentKey: '\ud800' },
            unknown: fixedRectangle,
          },
        }),
        code: 'DESIGNER_PROFILE_INVALID_INPUT',
        path: '$["shapes"]["default"]["contentKey"]',
      },
      {
        value: profile({
          shapes: {
            default: { ...fixedRectangle, contentKey: oversizedKey },
            unknown: fixedRectangle,
          },
        }),
        code: 'DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED',
        path: '$["shapes"]["default"]["contentKey"]',
      },
      {
        value: profile({
          fallbackContentKey: 'global-card',
          contentRenderer: () => null,
        }),
        code: 'DESIGNER_PROFILE_UNKNOWN_FIELD',
        path: '$["contentRenderer"]',
      },
    ] as const;

    for (const scenario of invalidCases) {
      expect(captureError(scenario.value)).toMatchObject({
        code: scenario.code,
        path: scenario.path,
      });
    }
  });
});
