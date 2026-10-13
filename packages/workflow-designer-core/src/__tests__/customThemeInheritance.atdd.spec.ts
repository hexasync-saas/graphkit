import { describe, expect, it } from 'vitest';

import * as publicApi from '../index.js';

type Row = Readonly<Record<string, unknown>>;
type Theme = Readonly<{
  readonly id: string;
  readonly tokens: Readonly<Record<string, string | number>>;
}>;
type CompileResult = Readonly<{
  readonly ok: boolean;
  readonly scene?: Readonly<{ readonly theme?: Theme }>;
  readonly diagnostics: readonly Row[];
}>;
type Compile = (input: Readonly<{
  readonly profile: Row;
  readonly workflow: Row;
  readonly design: Row;
  readonly registrations: readonly Row[];
}>) => Promise<CompileResult>;
type Api = Readonly<{ readonly compile?: Compile }>;

const api = publicApi as unknown as Api;

const profile = (activeThemeId: string, themes: Row): Row => ({
  schemaVersion: 1,
  metadata: { id: `inheritance-${activeThemeId}`, name: `Inheritance ${activeThemeId}` },
  activeThemeId,
  themes,
  tokens: {},
  shapes: {},
  nodeRules: [],
  connectivityRules: [],
  canvas: {},
  sampleWorkflows: [],
});

const compilerInput = (designerProfile: Row) => ({
  profile: designerProfile,
  workflow: {
    id: 'custom-theme-preview',
    name: 'Custom theme preview',
    steps: [{ id: 'start', rootStep: true, name: 'Start' }],
  },
  design: {
    schemaVersion: 1,
    workflowPath: ['custom-theme-preview'],
    nodes: {},
    edges: {},
  },
  registrations: [{
    hostId: 'custom-theme-atdd',
    routeId: 'custom-theme-preview',
    protocolVersion: 1,
    adapter: { id: 'custom-theme-adapter', protocolVersion: 1, capabilities: [] },
  }],
});

const compile = async (designerProfile: Row): Promise<CompileResult> => {
  expect(api.compile, 'public profile-to-scene compiler').toBeTypeOf('function');
  if (typeof api.compile !== 'function') throw new Error('Missing public compiler');
  return api.compile(compilerInput(designerProfile));
};

const captureError = async (designerProfile: Row): Promise<Row> => {
  let workflowReads = 0;
  const input = compilerInput(designerProfile);
  Object.defineProperty(input.workflow, 'steps', {
    enumerable: true,
    get: () => {
      workflowReads += 1;
      throw new Error('workflow must not be read for an invalid theme catalog');
    },
  });
  let thrown: unknown;
  try {
    if (typeof api.compile !== 'function') throw new Error('Missing public compiler');
    await api.compile(input);
  } catch (error) {
    thrown = error;
  }
  expect(workflowReads).toBe(0);
  expect(thrown).toBeInstanceOf(Error);
  return thrown as Row;
};

describe('Story 1.4 — safe custom theme inheritance', () => {
  it('[P0] resolves one-parent chains parent-first into a detached deterministic scene theme', async () => { const declarations = {
    midnight: {
      parentId: 'dark',
      tokens: {
        'canvas.background': '#10172a',
        'node.radius': 16,
      },
    },
    brand: {
      parentId: 'midnight',
      tokens: {
        'node.radius': 0,
        'node.title.text': '#f8fafc',
        'selection.outline': '#a78bfa',
      },
    },
  };
  const source = profile('brand', declarations);
  const before = JSON.stringify(source);
  const first = await compile(source);
  const second = await compile(profile('brand', declarations));
  
  expect(first.ok).toBe(true);
  expect(first.diagnostics).toEqual([]);
  expect(first.scene?.theme).toEqual(expect.objectContaining({
    id: 'brand',
    tokens: expect.objectContaining({
      'canvas.background': '#10172a',
      'canvas.grid.dot': '#25304a',
      'node.background': '#1b2333',
      'node.radius': 0,
      'node.title.text': '#f8fafc',
      'selection.outline': '#a78bfa',
    }),
  }));
  expect(Object.keys(first.scene?.theme?.tokens ?? {})).toHaveLength(44);
  expect(Object.keys(first.scene?.theme?.tokens ?? {}))
    .toEqual([...publicApi.DESIGNER_SEMANTIC_TOKEN_KEYS]);
  expect(JSON.stringify(second.scene?.theme)).toBe(JSON.stringify(first.scene?.theme));
  expect(first.scene?.theme).not.toBe(second.scene?.theme);
  expect(first.scene?.theme?.tokens).not.toBe(second.scene?.theme?.tokens);
  expect(Object.isFrozen(first.scene?.theme)).toBe(true);
  expect(Object.isFrozen(first.scene?.theme?.tokens)).toBe(true);
  expect(JSON.stringify(source)).toBe(before);
  declarations.midnight.tokens['canvas.background'] = '#ffffff';
  expect(first.scene?.theme?.tokens['canvas.background']).toBe('#10172a'); });

  it('accepts astral custom, parent, and active theme IDs', async () => { const baseId = 'base-\u{1fa90}';
  const childId = 'brand-\u{1f600}';
  const declarations = {
    [baseId]: { parentId: 'dark', tokens: { 'canvas.background': '#123456' } },
    [childId]: { parentId: baseId, tokens: { 'node.radius': 0 } },
  };
  
  const compiled = await compile(profile(childId, declarations));
  expect(compiled.ok).toBe(true);
  expect(compiled.scene?.theme).toEqual(expect.objectContaining({
    id: childId,
    tokens: expect.objectContaining({
      'canvas.background': '#123456',
      'node.radius': 0,
    }),
  }));
  expect(publicApi.resolveDesignerTheme(
    childId,
    declarations as unknown as publicApi.DesignerThemeDeclarations,
  ).id).toBe(childId); });

  it('distinguishes absent optional maps from own undefined values at the direct boundary', async () => { expect(publicApi.resolveDesignerTheme('brand', {
    brand: { parentId: 'light' },
  }).id).toBe('brand');
  
  for (const field of ['tokens', 'styles'] as const) {
    const declarations = {
      brand: { parentId: 'light', [field]: undefined },
    };
    const expected = {
      code: 'DESIGNER_PROFILE_NON_JSON_VALUE',
      path: `$["themes"]["brand"][${JSON.stringify(field)}]`,
    };
    expect(await captureError(profile('brand', declarations))).toMatchObject(expected);
    expect(() => publicApi.resolveDesignerTheme(
      'brand',
      declarations as unknown as publicApi.DesignerThemeDeclarations,
    )).toThrow(expect.objectContaining(expected));
  } });

  it('[P0] rejects a missing parent before workflow access with involved theme identities', async () => { const error = await captureError(profile('brand', {
    brand: { parentId: 'missing-base', tokens: { 'node.radius': 18 } },
  }));
  
  expect(error).toBeInstanceOf(publicApi.DesignerThemeInheritanceError);
  expect(error).toEqual(expect.objectContaining({
    code: 'DESIGNER_PROFILE_THEME_PARENT_MISSING',
    path: '$["themes"]["brand"]["parentId"]',
    involvedThemeIds: ['brand', 'missing-base'],
    inheritancePath: ['brand', 'missing-base'],
  }));
  expect(Object.isFrozen(error.involvedThemeIds)).toBe(true);
  expect(Object.isFrozen(error.inheritancePath)).toBe(true); });

  it('[P0] rejects multiple parents with the complete deterministic parent set', async () => { const error = await captureError(profile('brand', {
    brand: { parentId: ['light', 'dark'], tokens: { 'node.radius': 18 } },
  }));
  
  expect(error).toBeInstanceOf(publicApi.DesignerThemeInheritanceError);
  expect(error).toEqual(expect.objectContaining({
    code: 'DESIGNER_PROFILE_THEME_PARENT_MULTIPLE',
    path: '$["themes"]["brand"]["parentId"]',
    involvedThemeIds: ['brand', 'light', 'dark'],
    inheritancePath: ['brand', 'light', 'dark'],
  }));
  expect(Object.isFrozen(error.involvedThemeIds)).toBe(true);
  expect(Object.isFrozen(error.inheritancePath)).toBe(true); });

  it('[P0] rejects inheritance cycles with a stable closed cycle path', async () => { const error = await captureError(profile('alpha', {
    alpha: { parentId: 'beta', tokens: { 'node.radius': 14 } },
    beta: { parentId: 'gamma', tokens: { 'node.radius': 15 } },
    gamma: { parentId: 'alpha', tokens: { 'node.radius': 16 } },
  }));
  
  expect(error).toBeInstanceOf(publicApi.DesignerThemeInheritanceError);
  expect(error).toEqual(expect.objectContaining({
    code: 'DESIGNER_PROFILE_THEME_INHERITANCE_CYCLE',
    path: '$["themes"]["gamma"]["parentId"]',
    involvedThemeIds: ['alpha', 'beta', 'gamma'],
    inheritancePath: ['alpha', 'beta', 'gamma', 'alpha'],
  }));
  expect(Object.isFrozen(error.involvedThemeIds)).toBe(true);
  expect(Object.isFrozen(error.inheritancePath)).toBe(true); });

  it('reports a self-cycle as a one-theme closed inheritance path', async () => { const error = await captureError(profile('solo', {
    solo: { parentId: 'solo' },
  }));
  
  expect(error).toBeInstanceOf(publicApi.DesignerThemeInheritanceError);
  expect(error).toMatchObject({
    code: 'DESIGNER_PROFILE_THEME_INHERITANCE_CYCLE',
    path: '$["themes"]["solo"]["parentId"]',
    involvedThemeIds: ['solo'],
    inheritancePath: ['solo', 'solo'],
  }); });

  it('reports full missing chains and cycle-only identities after a non-cyclic prefix', async () => { const missing = await captureError(profile('light', {
    alpha: { parentId: 'beta' },
    beta: { parentId: 'missing-base' },
  }));
  expect(missing).toMatchObject({
    code: 'DESIGNER_PROFILE_THEME_PARENT_MISSING',
    path: '$["themes"]["beta"]["parentId"]',
    involvedThemeIds: ['alpha', 'beta', 'missing-base'],
    inheritancePath: ['alpha', 'beta', 'missing-base'],
  });
  
  const cycle = await captureError(profile('light', {
    alpha: { parentId: 'beta' },
    beta: { parentId: 'gamma' },
    gamma: { parentId: 'beta' },
  }));
  expect(cycle).toMatchObject({
    code: 'DESIGNER_PROFILE_THEME_INHERITANCE_CYCLE',
    path: '$["themes"]["gamma"]["parentId"]',
    involvedThemeIds: ['beta', 'gamma'],
    inheritancePath: ['beta', 'gamma', 'beta'],
  }); });

  it('resolves a one-level custom theme through the public resolver without sharing snapshots', async () => { const compiled = publicApi.compileDesignerProfile(profile('accent', {
    accent: {
      parentId: 'light',
      tokens: { 'node.radius': 20 },
    },
  }));
  
  const first = publicApi.resolveDesignerTheme(compiled.activeThemeId, compiled.themes);
  const second = publicApi.resolveDesignerTheme(compiled.activeThemeId, compiled.themes);
  
  expect(first).toEqual(expect.objectContaining({
    id: 'accent',
    tokens: expect.objectContaining({
      'canvas.background': '#f7f8fb',
      'node.radius': 20,
    }),
  }));
  expect(Object.keys(first.tokens)).toEqual([...publicApi.DESIGNER_SEMANTIC_TOKEN_KEYS]);
  expect(first).not.toBe(second);
  expect(first.tokens).not.toBe(second.tokens);
  expect(Object.isFrozen(first)).toBe(true);
  expect(Object.isFrozen(first.tokens)).toBe(true); });

  it('rejects invalid disconnected catalog entries and built-in shadowing before workflow access', async () => { const disconnected = await captureError(profile('light', {
    valid: { parentId: 'light' },
    orphan: { parentId: 'not-declared' },
  }));
  expect(disconnected).toMatchObject({
    code: 'DESIGNER_PROFILE_THEME_PARENT_MISSING',
    path: '$["themes"]["orphan"]["parentId"]',
    inheritancePath: ['orphan', 'not-declared'],
  });
  
  const shadow = await captureError(profile('light', {
    light: { parentId: 'dark' },
  }));
  expect(shadow).toMatchObject({
    code: 'DESIGNER_PROFILE_THEME_UNSUPPORTED',
    path: '$["themes"]["light"]',
  }); });

  it('accepts a 64-theme chain and chooses the same first graph failure regardless of declaration order', async () => { const themes: Record<string, Row> = {};
  for (let index = 0; index < 64; index += 1) {
    const themeId = `theme-${String(index).padStart(2, '0')}`;
    themes[themeId] = {
      parentId: index === 0 ? 'dark' : `theme-${String(index - 1).padStart(2, '0')}`,
      ...(index === 0 ? { tokens: { 'canvas.background': '#123456' } } : {}),
    };
  }
  const accepted = await compile(profile('theme-63', themes));
  expect(accepted.ok).toBe(true);
  expect(accepted.scene?.theme?.id).toBe('theme-63');
  expect(accepted.scene?.theme?.tokens['canvas.background']).toBe('#123456');
  
  for (const declarations of [
    {
      zeta: { parentId: 'missing-zeta' },
      alpha: { parentId: 'missing-alpha' },
    },
    {
      alpha: { parentId: 'missing-alpha' },
      zeta: { parentId: 'missing-zeta' },
    },
  ]) {
    expect(await captureError(profile('light', declarations))).toMatchObject({
      code: 'DESIGNER_PROFILE_THEME_PARENT_MISSING',
      path: '$["themes"]["alpha"]["parentId"]',
      inheritancePath: ['alpha', 'missing-alpha'],
    });
  } });

  it('rejects unknown direct resolver IDs and detaches multiple-parent diagnostics from mutable input', async () => { expect(() => publicApi.resolveDesignerTheme('unknown', {})).toThrow(expect.objectContaining({
    code: 'DESIGNER_PROFILE_THEME_UNSUPPORTED',
    path: '$["activeThemeId"]',
  }));
  
  const parents = ['light', 'dark'];
  const declarations = { brand: { parentId: parents } };
  let thrown: unknown;
  try {
    publicApi.resolveDesignerTheme(
      'brand',
      declarations as unknown as publicApi.DesignerThemeDeclarations,
    );
  } catch (error) {
    thrown = error;
  }
  expect(thrown).toBeInstanceOf(publicApi.DesignerThemeInheritanceError);
  const inheritanceError = thrown as publicApi.DesignerThemeInheritanceError;
  expect(Object.isFrozen(parents)).toBe(false);
  expect(Object.isFrozen(declarations)).toBe(false);
  expect(inheritanceError.involvedThemeIds).toEqual(['brand', 'light', 'dark']);
  expect(inheritanceError.inheritancePath).toEqual(['brand', 'light', 'dark']);
  expect(inheritanceError.involvedThemeIds).not.toBe(parents);
  expect(inheritanceError.inheritancePath).not.toBe(parents);
  expect(Object.isFrozen(inheritanceError.involvedThemeIds)).toBe(true);
  expect(Object.isFrozen(inheritanceError.inheritancePath)).toBe(true);
  parents[0] = 'changed';
  expect(inheritanceError.involvedThemeIds).toEqual(['brand', 'light', 'dark']);
  expect(inheritanceError.inheritancePath).toEqual(['brand', 'light', 'dark']); });

  it('captures direct resolver catalogs through own enumerable data descriptors exactly once', async () => { let parentDescriptorReads = 0;
  const changingDeclaration = new Proxy({ parentId: 'light' }, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'parentId') {
        parentDescriptorReads += 1;
        return {
          configurable: true,
          enumerable: true,
          writable: true,
          value: parentDescriptorReads === 1 ? 'light' : 'missing-base',
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    get() {
      throw new Error('ordinary declaration property reads are forbidden');
    },
  });
  
  const resolved = publicApi.resolveDesignerTheme(
    'stable',
    { stable: changingDeclaration } as publicApi.DesignerThemeDeclarations,
  );
  expect(resolved.id).toBe('stable');
  expect(parentDescriptorReads).toBe(1);
  
  let changingCatalogOwnKeyReads = 0;
  const changingCatalog = new Proxy({}, {
    ownKeys: () => {
      changingCatalogOwnKeyReads += 1;
      return changingCatalogOwnKeyReads === 1
        ? ['stable']
        : Array.from(
          { length: publicApi.DESIGNER_PROFILE_LIMITS.maxThemes + 1 },
          (_, index) => `theme-${index}`,
        );
    },
    getOwnPropertyDescriptor: (_target, key) => ({
      configurable: true,
      enumerable: true,
      writable: true,
      value: key === 'stable' ? { parentId: 'light' } : { parentId: 'dark' },
    }),
  });
  const compiledFromSingleView = await compile(profile('stable', changingCatalog as Row));
  expect(compiledFromSingleView.ok).toBe(true);
  expect(compiledFromSingleView.scene?.theme?.id).toBe('stable');
  expect(changingCatalogOwnKeyReads).toBe(1);
  
  let oversizedCatalogDescriptorReads = 0;
  const oversizedCatalog = new Proxy({}, {
    ownKeys: () => Array.from(
      { length: publicApi.DESIGNER_PROFILE_LIMITS.maxThemes + 1 },
      (_, index) => `theme-${index}`,
    ),
    getOwnPropertyDescriptor: () => {
      oversizedCatalogDescriptorReads += 1;
      return {
        configurable: true,
        enumerable: true,
        writable: true,
        value: { parentId: 'light' },
      };
    },
  });
  expect(() => publicApi.resolveDesignerTheme(
    'light',
    oversizedCatalog as publicApi.DesignerThemeDeclarations,
  )).toThrow(expect.objectContaining({
    code: 'DESIGNER_PROFILE_COLLECTION_LIMIT_EXCEEDED',
    path: '$["themes"]',
  }));
  expect(await captureError(profile('light', oversizedCatalog as Row))).toMatchObject({
    code: 'DESIGNER_PROFILE_COLLECTION_LIMIT_EXCEEDED',
    path: '$["themes"]',
  });
  expect(oversizedCatalogDescriptorReads).toBe(0);
  
  let nestedDescriptorReads = 0;
  const tooManyTokenKeys = new Proxy({}, {
    ownKeys: () => Array.from(
      { length: publicApi.DESIGNER_PROFILE_LIMITS.maxItems + 1 },
      (_, index) => `token-${index}`,
    ),
    getOwnPropertyDescriptor: () => {
      nestedDescriptorReads += 1;
      return {
        configurable: true,
        enumerable: true,
        writable: true,
        value: '#ffffff',
      };
    },
  });
  expect(() => publicApi.resolveDesignerTheme(
    'bounded',
    {
      bounded: { parentId: 'light', tokens: tooManyTokenKeys },
    } as unknown as publicApi.DesignerThemeDeclarations,
  )).toThrow(expect.objectContaining({
    code: 'DESIGNER_PROFILE_ITEM_LIMIT_EXCEEDED',
    path: '$["themes"]["bounded"]["tokens"]',
  }));
  expect(nestedDescriptorReads).toBe(0);
  
  const overlongKey = 'x'.repeat(publicApi.DESIGNER_PROFILE_LIMITS.maxStringLength + 1);
  const overlongTokenKey = new Proxy({}, {
    ownKeys: () => [overlongKey],
    getOwnPropertyDescriptor: () => {
      nestedDescriptorReads += 1;
      return {
        configurable: true,
        enumerable: true,
        writable: true,
        value: '#ffffff',
      };
    },
  });
  expect(() => publicApi.resolveDesignerTheme(
    'bounded',
    {
      bounded: { parentId: 'light', tokens: overlongTokenKey },
    } as unknown as publicApi.DesignerThemeDeclarations,
  )).toThrow(expect.objectContaining({
    code: 'DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED',
    path: '$["themes"]["bounded"]["tokens"]',
  }));
  expect(nestedDescriptorReads).toBe(0);
  
  let accessorReads = 0;
  const accessorCatalog: Record<string, unknown> = {};
  Object.defineProperty(accessorCatalog, 'brand', {
    enumerable: true,
    get: () => {
      accessorReads += 1;
      return { parentId: 'light' };
    },
  });
  expect(() => publicApi.resolveDesignerTheme(
    'brand',
    accessorCatalog as unknown as publicApi.DesignerThemeDeclarations,
  )).toThrow(expect.objectContaining({
    code: 'DESIGNER_PROFILE_ACCESSOR_VALUE',
    path: '$["themes"]["brand"]',
  }));
  expect(accessorReads).toBe(0);
  
  const hiddenParent = {};
  let tokenAccessorReads = 0;
  const accessorTokens: Record<string, unknown> = {};
  Object.defineProperty(accessorTokens, 'node.radius', {
    enumerable: true,
    get: () => {
      tokenAccessorReads += 1;
      return 12;
    },
  });
  expect(() => publicApi.resolveDesignerTheme(
    'token-accessor',
    {
      'token-accessor': { parentId: 'light', tokens: accessorTokens },
    } as unknown as publicApi.DesignerThemeDeclarations,
  )).toThrow(expect.objectContaining({
    code: 'DESIGNER_PROFILE_ACCESSOR_VALUE',
    path: '$["themes"]["token-accessor"]["tokens"]["node.radius"]',
  }));
  expect(tokenAccessorReads).toBe(0);
  
  Object.defineProperty(hiddenParent, 'parentId', {
    enumerable: false,
    value: 'light',
  });
  expect(() => publicApi.resolveDesignerTheme(
    'hidden',
    { hidden: hiddenParent } as unknown as publicApi.DesignerThemeDeclarations,
  )).toThrow(expect.objectContaining({
    code: 'DESIGNER_PROFILE_NON_JSON_VALUE',
    path: '$["themes"]["hidden"]["parentId"]',
  }));
  expect(() => publicApi.resolveDesignerTheme(
    'light',
    [] as unknown as publicApi.DesignerThemeDeclarations,
  )).toThrow(expect.objectContaining({
    code: 'DESIGNER_PROFILE_INVALID_INPUT',
    path: '$["themes"]',
  }));
  
  const revokedParent = Proxy.revocable([], {});
  revokedParent.revoke();
  expect(() => publicApi.resolveDesignerTheme(
    'revoked',
    {
      revoked: { parentId: revokedParent.proxy },
    } as unknown as publicApi.DesignerThemeDeclarations,
  )).toThrow(expect.objectContaining({
    code: 'DESIGNER_PROFILE_INVALID_INPUT',
    path: '$["themes"]["revoked"]["parentId"]',
  })); });

  it('normalizes caller-thrown validation errors from every parent-array reflection trap', async () => { const validationError = () => new publicApi.DesignerProfileValidationError(
    'DESIGNER_PROFILE_THEME_UNSUPPORTED',
    '$["caller"]',
    'caller-controlled validation error',
  );
  const inheritanceError = () => new publicApi.DesignerThemeInheritanceError(
    'DESIGNER_PROFILE_THEME_INHERITANCE_CYCLE',
    '$["caller"]',
    'caller-controlled inheritance error',
    ['caller'],
    ['caller', 'caller'],
  );
  const hostileParents = [
    new Proxy(['light'], {
      getPrototypeOf: () => {
        throw validationError();
      },
    }),
    new Proxy(['light'], {
      ownKeys: () => {
        throw inheritanceError();
      },
    }),
    new Proxy(['light'], {
      getOwnPropertyDescriptor: (target, key) => {
        if (key === '0') throw validationError();
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    }),
  ];
  
  for (const parentId of hostileParents) {
    expect(() => publicApi.resolveDesignerTheme(
      'hostile',
      { hostile: { parentId } } as unknown as publicApi.DesignerThemeDeclarations,
    )).toThrow(expect.objectContaining({
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["hostile"]["parentId"]',
    }));
  } });


  it('validates every runtime multiple-parent candidate before exposing diagnostic identities', async () => { for (const [candidate, code] of [
    [7, 'DESIGNER_PROFILE_INVALID_INPUT'],
    ['', 'DESIGNER_PROFILE_INVALID_INPUT'],
    ['bad\ud800', 'DESIGNER_PROFILE_INVALID_INPUT'],
    [
      'x'.repeat(publicApi.DESIGNER_PROFILE_LIMITS.maxStringLength + 1),
      'DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED',
    ],
  ] as const) {
    expect(() => publicApi.resolveDesignerTheme(
      'brand',
      {
        brand: { parentId: ['light', candidate] },
      } as unknown as publicApi.DesignerThemeDeclarations,
    )).toThrow(expect.objectContaining({
      code,
      path: '$["themes"]["brand"]["parentId"][1]',
    }));
  } });
  it('rejects lone UTF-16 surrogates in custom, parent, and active theme IDs', async () => { expect(await captureError(profile('light', {
    ['bad\ud800']: { parentId: 'light' },
  }))).toMatchObject({
    code: 'DESIGNER_PROFILE_INVALID_INPUT',
    path: '$["themes"]["bad\\ud800"]',
  });
  expect(await captureError(profile('brand', {
    brand: { parentId: 'bad\udc00' },
  }))).toMatchObject({
    code: 'DESIGNER_PROFILE_INVALID_INPUT',
    path: '$["themes"]["brand"]["parentId"]',
  });
  expect(await captureError(profile('bad\ud800', {}))).toMatchObject({
    code: 'DESIGNER_PROFILE_INVALID_INPUT',
    path: '$["activeThemeId"]',
  });
  expect(() => publicApi.resolveDesignerTheme(
    'bad\ud800',
    {},
  )).toThrow(expect.objectContaining({
    code: 'DESIGNER_PROFILE_INVALID_INPUT',
    path: '$["activeThemeId"]',
  })); });
  it('reports string limits before Unicode validity for overlong malformed IDs', async () => { const overlongMalformed = `${'x'.repeat(
    publicApi.DESIGNER_PROFILE_LIMITS.maxStringLength + 1,
  )}\ud800`;
  
  expect(await captureError(profile('light', {
    [overlongMalformed]: { parentId: 'light' },
  }))).toMatchObject({
    code: 'DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED',
    path: '$["themes"]',
  });
  expect(() => publicApi.resolveDesignerTheme(
    'light',
    {
      [overlongMalformed]: { parentId: 'light' },
    } as unknown as publicApi.DesignerThemeDeclarations,
  )).toThrow(expect.objectContaining({
    code: 'DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED',
    path: '$["themes"]',
  }));
  
  expect(await captureError(profile('brand', {
    brand: { parentId: overlongMalformed },
  }))).toMatchObject({
    code: 'DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED',
    path: '$["themes"]["brand"]["parentId"]',
  });
  expect(() => publicApi.resolveDesignerTheme(
    'brand',
    {
      brand: { parentId: overlongMalformed },
    } as unknown as publicApi.DesignerThemeDeclarations,
  )).toThrow(expect.objectContaining({
    code: 'DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED',
    path: '$["themes"]["brand"]["parentId"]',
  }));
  
  expect(await captureError({
    ...profile('light', {}),
    activeThemeId: overlongMalformed,
  })).toMatchObject({
    code: 'DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED',
    path: '$["activeThemeId"]',
  });
  expect(() => publicApi.resolveDesignerTheme(
    overlongMalformed,
    {},
  )).toThrow(expect.objectContaining({
    code: 'DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED',
    path: '$["activeThemeId"]',
  })); });

});
