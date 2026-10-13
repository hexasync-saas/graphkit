import { describe, expect, it } from 'vitest';

import * as publicApi from '../index.js';

type Row = Readonly<Record<string, unknown>>;
type MutableRow = Record<string, unknown>;
type PresentationResolver = Readonly<{
  resolve: (input: Row) => Row;
}>;
type BootstrapPresentationResolver = (input: Row) => PresentationResolver;

const api = publicApi as unknown as Row;
const row = (value: unknown): Row => value as Row;
const rows = (value: unknown): readonly Row[] => value as readonly Row[];

const requireBootstrap = (): BootstrapPresentationResolver => {
  const candidate = api.bootstrapPresentationResolver;
  expect(candidate, 'public bootstrapPresentationResolver contract').toBeTypeOf('function');
  if (typeof candidate !== 'function') {
    throw new Error('Missing public bootstrapPresentationResolver');
  }
  return candidate as unknown as BootstrapPresentationResolver;
};

const defaultThemes = (): MutableRow[] => [{
  id: 'ocean',
  base: {
    'node.background': '#ffffff',
    'node.borderColor': '#94a3b8',
    'title.color': '#0f172a',
    'content.color': '#334155',
    'edge.stroke': '#64748b',
  },
  appearances: {
    dark: {
      'node.background': '#0f172a',
      'title.color': '#f8fafc',
    },
    contrast: {
      'node.borderColor': '#000000',
      'edge.stroke': '#000000',
    },
  },
}];

const defaultRules = (): MutableRow[] => [
  {
    id: 'workflow.root-child',
    level: 'workflow',
    workflowPath: ['root', 'child'],
    values: {
      'node.borderColor': '#2563eb',
      'content.color': '#1e3a8a',
    },
  },
  {
    id: 'step.http',
    level: 'step',
    workflowPath: ['root', 'child'],
    match: { discriminator: 'HTTP' },
    values: {
      'content.color': '#7c3aed',
      'edge.stroke': '#8b5cf6',
    },
  },
  {
    id: 'step.fetch-customer',
    level: 'step',
    workflowPath: ['root', 'child'],
    match: { identity: 'fetch-customer' },
    values: {
      'title.color': '#be123c',
    },
  },
];

const bootstrap = (overrides: Row = {}): PresentationResolver => requireBootstrap()({
  themes: defaultThemes(),
  rules: defaultRules(),
  ...overrides,
});

const resolvePresentation = (
  resolver: PresentationResolver,
  overrides: Row = {},
): Row => resolver.resolve({
  themeId: 'ocean',
  appearanceKey: 'dark',
  workflowPath: ['root', 'child'],
  stepIdentity: 'fetch-customer',
  discriminator: 'HTTP',
  instanceDesign: {
    values: {
      'node.background': '#fef3c7',
      'selection.outline': { color: '#f59e0b', width: 2 },
    },
  },
  ...overrides,
});

const presentationOf = (result: Row): Row => {
  expect(result.status).toBe('resolved');
  const presentation = row(result.presentation);
  expect(presentation).toBeTypeOf('object');
  return presentation;
};

const captureBootstrapFailure = (input: Row): readonly Row[] => {
  const bootstrapResolver = requireBootstrap();
  let thrown: unknown;
  try {
    bootstrapResolver(input);
  } catch (error) {
    thrown = error;
  }
  expect(thrown, 'invalid configuration must reject atomically').toBeInstanceOf(Error);
  expect(api.PresentationResolverBootstrapError).toBeTypeOf('function');
  expect(thrown).toBeInstanceOf(api.PresentationResolverBootstrapError as typeof Error);
  const diagnostics = rows(row(thrown).diagnostics);
  expect(diagnostics.length).toBeGreaterThan(0);
  return diagnostics;
};

const diagnosticProjection = (diagnostics: readonly Row[]): readonly Row[] =>
  diagnostics.map(diagnostic => ({
    code: diagnostic.code,
    path: diagnostic.path,
  }));

describe('Story 2.4 — apply themes and presentation rules', () => {
  it('applies theme, workflow, step, and instance levels in exact order while inheriting unrelated roles (AC1)', () => {
    const result = resolvePresentation(bootstrap());
    const presentation = presentationOf(result);

    expect(presentation).toEqual({
      'content.color': '#7c3aed',
      'edge.stroke': '#8b5cf6',
      'node.background': '#fef3c7',
      'node.borderColor': '#2563eb',
      'selection.outline': { color: '#f59e0b', width: 2 },
      'title.color': '#be123c',
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(presentation)).toBe(true);
    expect(Object.isFrozen(presentation['selection.outline'])).toBe(true);
  });

  it('matches only exact structured workflow paths, stable identities, and resolved discriminators (AC2)', () => {
    const resolver = bootstrap();

    const exact = presentationOf(resolvePresentation(resolver, {
      mutableLabel: 'A label must not participate',
      arrayPosition: 99,
      component: () => 'host renderer',
      businessObject: { profileId: 'profile-a' },
    }));
    const wrongPath = presentationOf(resolvePresentation(resolver, {
      workflowPath: ['root|child'],
      instanceDesign: { values: {} },
    }));
    const wrongIdentity = presentationOf(resolvePresentation(resolver, {
      stepIdentity: 'renamed-by-position',
      instanceDesign: { values: {} },
    }));
    const wrongDiscriminator = presentationOf(resolvePresentation(resolver, {
      discriminator: 'OTHER',
      instanceDesign: { values: {} },
    }));

    expect(exact['node.borderColor']).toBe('#2563eb');
    expect(exact['title.color']).toBe('#be123c');
    expect(exact['edge.stroke']).toBe('#8b5cf6');
    expect(wrongPath['node.borderColor']).toBe('#94a3b8');
    expect(wrongPath['title.color']).toBe('#f8fafc');
    expect(wrongPath['edge.stroke']).toBe('#64748b');
    expect(wrongIdentity['title.color']).toBe('#f8fafc');
    expect(wrongIdentity['edge.stroke']).toBe('#8b5cf6');
    expect(wrongDiscriminator['title.color']).toBe('#be123c');
    expect(wrongDiscriminator['edge.stroke']).toBe('#64748b');
  });

  it('rejects semantic roles, executable/non-JSON values, accessors, and prototype-backed maps without side effects (AC3, AC4)', () => {
    let accessorReads = 0;
    let callbackCalls = 0;
    const accessorValues = Object.create(null) as MutableRow;
    Object.defineProperty(accessorValues, 'node.background', {
      enumerable: true,
      get: () => {
        accessorReads += 1;
        throw new Error('presentation accessors must never run');
      },
    });
    const callback = () => {
      callbackCalls += 1;
      throw new Error('presentation callbacks must never run');
    };
    const inheritedValues = Object.create({ 'node.background': '#bad' }) as MutableRow;
    const cyclic: MutableRow = {};
    cyclic.self = cyclic;

    const diagnostics = captureBootstrapFailure({
      themes: [{
        id: 'unsafe',
        base: {
          next: 'other-step',
          'node.background': callback,
          'node.borderColor': cyclic,
        },
        appearances: {},
      }],
      rules: [
        {
          id: 'accessor-rule',
          level: 'workflow',
          workflowPath: ['root'],
          values: accessorValues,
        },
        {
          id: 'prototype-rule',
          level: 'workflow',
          workflowPath: ['root'],
          values: inheritedValues,
        },
      ],
    });

    expect(diagnosticProjection(diagnostics)).toEqual([
      { code: 'UNKNOWN_PRESENTATION_ROLE', path: 'themes[0].base.next' },
      { code: 'UNSUPPORTED_PRESENTATION_VALUE', path: 'themes[0].base.node.background' },
      { code: 'UNSUPPORTED_PRESENTATION_VALUE', path: 'themes[0].base.node.borderColor' },
      { code: 'ACCESSOR_PRESENTATION_VALUE', path: 'rules[0].values.node.background' },
      { code: 'NON_PLAIN_PRESENTATION_VALUES', path: 'rules[1].values' },
    ]);
    expect(accessorReads).toBe(0);
    expect(callbackCalls).toBe(0);
    expect(Object.isFrozen(diagnostics)).toBe(true);
    expect(diagnostics.every(Object.isFrozen)).toBe(true);
  });

  it('rejects a complete malformed registry atomically with ordered frozen diagnostics and no resolver (AC4)', () => {
    const diagnostics = captureBootstrapFailure({
      themes: [
        { id: 'duplicate', base: {}, appearances: {} },
        { id: 'duplicate', base: {}, appearances: {} },
      ],
      rules: [
        {
          id: 'same-rule',
          level: 'workflow',
          workflowPath: ['root'],
          values: { 'node.background': '#fff' },
        },
        {
          id: 'same-rule',
          level: 'step',
          workflowPath: ['root'],
          match: { identity: 'node-a' },
          values: { 'made.up.role': true },
        },
      ],
    });

    expect(diagnosticProjection(diagnostics)).toEqual([
      { code: 'DUPLICATE_PRESENTATION_THEME_ID', path: 'themes[1].id' },
      { code: 'DUPLICATE_PRESENTATION_RULE_ID', path: 'rules[1].id' },
      { code: 'UNKNOWN_PRESENTATION_ROLE', path: 'rules[1].values.made.up.role' },
    ]);
    for (const diagnostic of diagnostics) {
      expect(diagnostic.severity).toBe('error');
      expect(String(diagnostic.message).trim()).not.toBe('');
    }
  });

  it('rejects malformed top-level collections, rule selectors, and empty workflow paths atomically (AC2, AC4)', () => {
    const diagnostics = captureBootstrapFailure({
      themes: {},
      rules: [
        {
          id: 'workflow-with-selector',
          level: 'workflow',
          workflowPath: ['root'],
          match: { identity: 'node-a' },
          values: {},
        },
        {
          id: 'empty-path',
          level: 'step',
          workflowPath: [],
          match: { discriminator: 'TASK' },
          values: {},
        },
        {
          id: 'malformed-match',
          level: 'workflow',
          workflowPath: ['root'],
          match: {},
          values: {},
        },
      ],
    });

    expect(diagnosticProjection(diagnostics)).toEqual([
      { code: 'INVALID_PRESENTATION_THEME', path: 'themes' },
      { code: 'INVALID_PRESENTATION_RULE', path: 'rules[0].match' },
      { code: 'INVALID_PRESENTATION_RULE', path: 'rules[1].workflowPath' },
      { code: 'INVALID_PRESENTATION_RULE', path: 'rules[2].match' },
    ]);
  });

  it('resolves exact appearance variants, falls back to base, and diagnoses unknown themes explicitly (AC5)', () => {
    const resolver = bootstrap({ rules: [] });
    const dark = presentationOf(resolvePresentation(resolver, {
      appearanceKey: 'dark',
      instanceDesign: { values: {} },
    }));
    const contrast = presentationOf(resolvePresentation(resolver, {
      appearanceKey: 'contrast',
      instanceDesign: { values: {} },
    }));
    const missingVariant = presentationOf(resolvePresentation(resolver, {
      appearanceKey: 'sepia',
      instanceDesign: { values: {} },
    }));
    const unknownTheme = resolvePresentation(resolver, {
      themeId: 'not-registered',
      instanceDesign: { values: {} },
    });

    expect(dark['node.background']).toBe('#0f172a');
    expect(dark['title.color']).toBe('#f8fafc');
    expect(contrast['node.borderColor']).toBe('#000000');
    expect(contrast['edge.stroke']).toBe('#000000');
    expect(missingVariant).toEqual({
      'content.color': '#334155',
      'edge.stroke': '#64748b',
      'node.background': '#ffffff',
      'node.borderColor': '#94a3b8',
      'title.color': '#0f172a',
    });
    expect(unknownTheme.status).toBe('diagnostic');
    expect(row(unknownTheme.diagnostic)).toEqual(expect.objectContaining({
      severity: 'error',
      code: 'UNKNOWN_PRESENTATION_THEME',
    }));
    expect(String(row(unknownTheme.diagnostic).message).trim()).not.toBe('');
    expect(Object.isFrozen(unknownTheme)).toBe(true);
    expect(Object.isFrozen(row(unknownTheme.diagnostic))).toBe(true);
  });

  it('rejects invalid instance design without reading semantic/source data or mutating caller-owned values (AC3, AC4, AC6)', () => {
    const themes = defaultThemes();
    const rules = defaultRules();
    const resolver = bootstrap({ themes, rules });
    let sourceReads = 0;
    const sourceStep: MutableRow = {};
    Object.defineProperty(sourceStep, 'next', {
      enumerable: true,
      get: () => {
        sourceReads += 1;
        throw new Error('source step must remain opaque');
      },
    });
    const invalidDesign = {
      values: {
        'node.background': Symbol('not-json'),
        next: 'another-node',
      },
    };
    const themesBefore = structuredClone(themes);
    const rulesBefore = structuredClone(rules);
    const invalidDesignKeys = Reflect.ownKeys(invalidDesign.values);

    const result = resolvePresentation(resolver, {
      sourceStep,
      instanceDesign: invalidDesign,
    });

    expect(result.status).toBe('diagnostic');
    expect(rows(result.diagnostics).map(diagnostic => diagnostic.code)).toEqual([
      'UNSUPPORTED_PRESENTATION_VALUE',
      'UNKNOWN_PRESENTATION_ROLE',
    ]);
    expect(sourceReads).toBe(0);
    expect(themes).toEqual(themesBefore);
    expect(rules).toEqual(rulesBefore);
    expect(Reflect.ownKeys(invalidDesign.values)).toEqual(invalidDesignKeys);
    expect(Object.isFrozen(themes)).toBe(false);
    expect(Object.isFrozen(rules)).toBe(false);
    expect(Object.isFrozen(invalidDesign)).toBe(false);
  });

  it('does not invoke resolution accessors and requires structured own context fields (AC2, AC3)', () => {
    const resolver = bootstrap();
    let getterReads = 0;
    const request: MutableRow = {
      appearanceKey: 'dark',
      stepIdentity: 'fetch-customer',
      discriminator: 'HTTP',
      instanceDesign: { values: {} },
    };
    Object.defineProperty(request, 'themeId', {
      enumerable: true,
      get: () => {
        getterReads += 1;
        return 'ocean';
      },
    });
    Object.defineProperty(request, 'workflowPath', {
      enumerable: true,
      get: () => {
        getterReads += 1;
        return ['root', 'child'];
      },
    });

    const accessorResult = resolver.resolve(request);
    const stringPathResult = resolver.resolve({
      themeId: 'ocean',
      appearanceKey: 'dark',
      workflowPath: 'rootchild',
      stepIdentity: 'fetch-customer',
      discriminator: 'HTTP',
      instanceDesign: { values: {} },
    });

    expect(getterReads).toBe(0);
    expect(accessorResult.status).toBe('diagnostic');
    expect(rows(accessorResult.diagnostics).map(item => item.code)).toEqual([
      'INVALID_PRESENTATION_RESOLUTION',
      'INVALID_PRESENTATION_RESOLUTION',
    ]);
    expect(stringPathResult.status).toBe('diagnostic');
  });

  it('snapshots caller configuration and preserves nested arrays and __proto__ data immutably (AC3, AC6)', () => {
    const nested = JSON.parse('{"__proto__":{"polluted":true},"stops":[{"offset":0},1]}') as MutableRow;
    const theme = {
      id: 'snapshot',
      base: { 'selection.outline': nested },
      appearances: JSON.parse('{"__proto__":{"title.color":"#fff"}}') as MutableRow,
    };
    const path = ['root', 'child'];
    const match = { identity: 'node-a' };
    const values = { 'edge.stroke': '#123' };
    const rule = { id: 'snapshot-rule', level: 'step', workflowPath: path, match, values };
    const resolver = bootstrap({ themes: [theme], rules: [rule] });

    path[1] = 'changed';
    match.identity = 'changed';
    values['edge.stroke'] = '#bad';
    (nested.__proto__ as MutableRow).polluted = false;
    (row(nested).stops as MutableRow[])[0].offset = 99;

    const result = resolver.resolve({
      themeId: 'snapshot',
      appearanceKey: '__proto__',
      workflowPath: ['root', 'child'],
      stepIdentity: 'node-a',
      discriminator: 'TASK',
      instanceDesign: { values: {} },
    });
    const presentation = presentationOf(result);
    const outline = row(presentation['selection.outline']);
    const stops = outline.stops as readonly unknown[];

    expect(presentation['title.color']).toBe('#fff');
    expect(presentation['edge.stroke']).toBe('#123');
    expect(row(outline.__proto__).polluted).toBe(true);
    expect(row(stops[0]).offset).toBe(0);
    expect(Object.isFrozen(outline)).toBe(true);
    expect(Object.isFrozen(stops)).toBe(true);
    expect(Object.isFrozen(stops[0])).toBe(true);
  });

  it('uses stable rule-ID order for overlapping same-level rules regardless of registration order (AC1, AC6)', () => {
    const theme = [{ id: 'base', base: { 'node.background': '#fff' }, appearances: {} }];
    const rules = [
      { id: 'z-workflow', level: 'workflow', workflowPath: ['root'], values: { 'edge.stroke': '#z' } },
      { id: 'a-workflow', level: 'workflow', workflowPath: ['root'], values: { 'edge.stroke': '#a' } },
      { id: 'z-step', level: 'step', workflowPath: ['root'], match: { identity: 'node-a' }, values: { 'title.color': '#z' } },
      { id: 'a-step', level: 'step', workflowPath: ['root'], match: { identity: 'node-a' }, values: { 'title.color': '#a' } },
    ];
    const request = {
      themeId: 'base',
      workflowPath: ['root'],
      stepIdentity: 'node-a',
      discriminator: 'TASK',
      instanceDesign: { values: {} },
    };

    const forward = presentationOf(bootstrap({ themes: theme, rules }).resolve(request));
    const reverse = presentationOf(bootstrap({ themes: theme, rules: [...rules].reverse() }).resolve(request));

    expect(forward).toEqual(reverse);
    expect(forward['edge.stroke']).toBe('#z');
    expect(forward['title.color']).toBe('#z');
  });

  it('publishes a synchronous dependency-free immutable API with canonical repeatable output (AC1, AC6)', () => {
    expect(api.bootstrapPresentationResolver).toBeTypeOf('function');
    expect(api.PresentationResolverBootstrapError).toBeTypeOf('function');

    const first = bootstrap({
      themes: [{
        appearances: { dark: { 'title.color': '#fff' } },
        base: {
          'title.color': '#111',
          'node.background': '#eee',
        },
        id: 'canonical',
      }],
      rules: [{
        values: {
          'content.color': '#222',
          'edge.stroke': '#333',
        },
        workflowPath: ['root'],
        level: 'workflow',
        id: 'canonical-rule',
      }],
    });
    const second = bootstrap({
      rules: [{
        id: 'canonical-rule',
        level: 'workflow',
        workflowPath: ['root'],
        values: {
          'edge.stroke': '#333',
          'content.color': '#222',
        },
      }],
      themes: [{
        id: 'canonical',
        base: {
          'node.background': '#eee',
          'title.color': '#111',
        },
        appearances: {
          dark: { 'title.color': '#fff' },
        },
      }],
    });
    const request = {
      themeId: 'canonical',
      appearanceKey: 'dark',
      workflowPath: ['root'],
      stepIdentity: 'node-a',
      discriminator: 'TASK',
      instanceDesign: { values: {} },
    };
    const firstResult = first.resolve(request);
    const repeatedResult = first.resolve(request);
    const equivalentResult = second.resolve(request);

    expect(firstResult).toEqual(repeatedResult);
    expect(firstResult).toEqual(equivalentResult);
    expect(JSON.stringify(firstResult)).toBe(JSON.stringify(equivalentResult));
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(firstResult)).toBe(true);
    expect(Object.isFrozen(row(firstResult.presentation))).toBe(true);
  });
});
