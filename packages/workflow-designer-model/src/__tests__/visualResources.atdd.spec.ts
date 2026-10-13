import { describe, expect, it } from 'vitest';

import * as publicApi from '../index.js';

type Row = Readonly<Record<string, unknown>>;
type VisualResourceRegistry = Readonly<{
  resolve: (candidate: unknown) => Row;
  listRegistrations: () => readonly Row[];
}>;
type BootstrapVisualResourceRegistry = (input: Row) => VisualResourceRegistry;

const api = publicApi as unknown as Row;

const iconContribution = Object.assign(() => 'trusted-icon', { hostOwned: true });
const componentContribution = Object.assign(() => 'trusted-component', { hostOwned: true });
const resourceContribution = Object.assign(() => 'trusted-resource', { hostOwned: true });
const fallbackContribution = Object.assign(() => 'accessible-fallback', { hostOwned: true });

const row = (value: unknown): Row => value as Row;
const rows = (value: unknown): readonly Row[] => value as readonly Row[];

const requireBootstrap = (): BootstrapVisualResourceRegistry => {
  const candidate = api.bootstrapVisualResourceRegistry;
  expect(candidate, 'public bootstrapVisualResourceRegistry contract').toBeTypeOf('function');
  if (typeof candidate !== 'function') {
    throw new Error('Missing public bootstrapVisualResourceRegistry');
  }
  return candidate as unknown as BootstrapVisualResourceRegistry;
};

const bootstrap = (overrides: Row = {}): VisualResourceRegistry => requireBootstrap()({
  registrations: [
    {
      id: 'host.icon.success',
      kind: 'icon',
      contribution: iconContribution,
      accessibleLabel: 'Success',
    },
    {
      id: 'host.component.badge',
      kind: 'component',
      contribution: componentContribution,
      accessibleLabel: 'Status badge',
    },
    {
      id: 'host.resource.logo',
      kind: 'resource',
      contribution: resourceContribution,
      accessibleLabel: 'Organization logo',
    },
  ],
  fallback: {
    id: 'host.fallback.unavailable',
    kind: 'icon',
    contribution: fallbackContribution,
    accessibleLabel: 'Visual unavailable',
  },
  ...overrides,
});

const resolveVisual = (registry: VisualResourceRegistry, candidate: unknown): Row => {
  expect(registry.resolve, 'registry.resolve').toBeTypeOf('function');
  return registry.resolve(candidate);
};

const captureFailure = (input: Row): readonly Row[] => {
  const bootstrapRegistry = requireBootstrap();
  let thrown: unknown;
  try {
    bootstrapRegistry(input);
  } catch (error) {
    thrown = error;
  }
  expect(thrown, 'bootstrap must reject atomically').toBeInstanceOf(Error);
  expect(api.VisualResourceRegistryBootstrapError).toBeTypeOf('function');
  expect(thrown).toBeInstanceOf(api.VisualResourceRegistryBootstrapError as typeof Error);
  const diagnostics = rows(row(thrown).diagnostics);
  expect(diagnostics.length, 'bootstrap diagnostics').toBeGreaterThan(0);
  return diagnostics;
};

const diagnosticProjection = (diagnostics: readonly Row[]): readonly Row[] =>
  diagnostics.map(diagnostic => ({
    code: diagnostic.code,
    path: diagnostic.path,
    value: diagnostic.value,
  }));

const expectAccessibleFallback = (result: Row): void => {
  expect(result).toEqual(expect.objectContaining({
    status: 'fallback',
    id: 'host.fallback.unavailable',
    kind: 'icon',
    contribution: fallbackContribution,
    accessibleLabel: 'Visual unavailable',
  }));
  expect(String(result.accessibleLabel).trim()).not.toBe('');
  expect(Object.isFrozen(result)).toBe(true);
  const denial = row(result.diagnostic);
  expect(denial.code).toEqual(expect.any(String));
  expect(String(denial.code)).not.toBe('');
  expect(denial.reason).toEqual(expect.any(String));
  expect(String(denial.reason).trim()).not.toBe('');
  expect(Object.isFrozen(denial)).toBe(true);
};

describe('Story 2.3 — register icons and safe visual resources', () => {
  it('publishes deterministic frozen metadata while retaining exact trusted contributions (AC1, AC5)', () => {
    const registry = bootstrap({
      registrations: [
        {
          id: 'z.resource',
          kind: 'resource',
          contribution: resourceContribution,
          accessibleLabel: 'Resource Z',
        },
        {
          id: 'a.icon',
          kind: 'icon',
          contribution: iconContribution,
          accessibleLabel: 'Icon A',
        },
        {
          id: 'm.component',
          kind: 'component',
          contribution: componentContribution,
          accessibleLabel: 'Component M',
        },
      ],
    });

    const first = registry.listRegistrations();
    const second = registry.listRegistrations();

    expect(first.map(registration => registration.id)).toEqual([
      'a.icon',
      'm.component',
      'z.resource',
    ]);
    expect(first).toEqual(second);
    expect(first.map(registration => registration.kind)).toEqual([
      'icon',
      'component',
      'resource',
    ]);
    expect(first.map(registration => registration.contribution)).toEqual([
      iconContribution,
      componentContribution,
      resourceContribution,
    ]);
    expect(Object.isFrozen(registry)).toBe(true);
    expect(Object.isFrozen(first)).toBe(true);
    expect(first.every(Object.isFrozen)).toBe(true);
    expect(Object.isFrozen(iconContribution)).toBe(false);
    expect(Object.isFrozen(componentContribution)).toBe(false);
    expect(Object.isFrozen(resourceContribution)).toBe(false);
    expect(Object.isFrozen(fallbackContribution)).toBe(false);
    expect(registry).not.toHaveProperty('register');
  });

  it('resolves only exact stable strings and own data-property refs (AC2)', () => {
    const registry = bootstrap();
    const direct = resolveVisual(registry, 'host.icon.success');
    const objectCandidate = { ref: 'host.resource.logo', unrelated: 'must stay inert' };
    const byOwnRef = resolveVisual(registry, objectCandidate);

    expect(direct).toEqual({
      status: 'resolved',
      id: 'host.icon.success',
      kind: 'icon',
      contribution: iconContribution,
      accessibleLabel: 'Success',
    });
    expect(byOwnRef).toEqual({
      status: 'resolved',
      id: 'host.resource.logo',
      kind: 'resource',
      contribution: resourceContribution,
      accessibleLabel: 'Organization logo',
    });
    expect(direct.contribution).toBe(iconContribution);
    expect(byOwnRef.contribution).toBe(resourceContribution);
    expect(Object.isFrozen(direct)).toBe(true);
    expect(Object.isFrozen(byOwnRef)).toBe(true);
    expect(Object.isFrozen(objectCandidate)).toBe(false);
  });

  it('never reads inherited, accessor-backed, or unrelated workflow fields (AC2, AC3)', () => {
    let inheritedReads = 0;
    let accessorReads = 0;
    let unrelatedReads = 0;
    const prototype = Object.create(null) as Record<string, unknown>;
    Object.defineProperty(prototype, 'ref', {
      enumerable: true,
      get: () => {
        inheritedReads += 1;
        throw new Error('inherited ref must not be read');
      },
    });
    const inherited = Object.create(prototype) as Record<string, unknown>;
    Object.defineProperty(inherited, 'template', {
      enumerable: true,
      get: () => {
        unrelatedReads += 1;
        throw new Error('unrelated workflow fields must not be read');
      },
    });
    const accessor = Object.create(null) as Record<string, unknown>;
    Object.defineProperty(accessor, 'ref', {
      enumerable: true,
      get: () => {
        accessorReads += 1;
        throw new Error('accessor ref must not be read');
      },
    });
    const registry = bootstrap();
    let workflowCallbackCalls = 0;
    const workflowCallback = () => {
      workflowCallbackCalls += 1;
      throw new Error('workflow callback must never run');
    };
    const functionWithRef = Object.assign(workflowCallback, { ref: 'host.icon.success' });

    expectAccessibleFallback(resolveVisual(registry, inherited));
    expectAccessibleFallback(resolveVisual(registry, accessor));
    expectAccessibleFallback(resolveVisual(registry, null));
    expectAccessibleFallback(resolveVisual(registry, 42));
    expectAccessibleFallback(resolveVisual(registry, {}));
    expectAccessibleFallback(resolveVisual(registry, { ref: 42 }));
    expectAccessibleFallback(resolveVisual(registry, { ref: '   ' }));
    const executableCandidateResult = resolveVisual(registry, functionWithRef);
    expectAccessibleFallback(executableCandidateResult);
    expect(row(executableCandidateResult.diagnostic)).toEqual({
      code: 'INVALID_VISUAL_RESOURCE_CANDIDATE',
      reason: 'The visual candidate is not a stable reference string or own data-property ref.',
    });
    expectAccessibleFallback(resolveVisual(registry, {
      ref: 'unknown.visual',
      renderer: workflowCallback,
      template: workflowCallback,
      module: workflowCallback,
    }));
    expect(inheritedReads).toBe(0);
    expect(accessorReads).toBe(0);
    expect(unrelatedReads).toBe(0);
    expect(workflowCallbackCalls).toBe(0);
  });

  it('denies markup, schemes, CSS, handlers, paths, and module-like candidate text (AC3)', () => {
    const registry = bootstrap();
    const denied = [
      '',
      '   ',
      '<img src=x onerror=alert(1)>',
      '<svg><script>alert(1)</script></svg>',
      'https://untrusted.example/icon.svg',
      'data:image/svg+xml,<svg/>',
      'file:///etc/passwd',
      'command:workbench.action.openSettings',
      'vscode://publisher.extension/path',
      'url(https://untrusted.example/icon.png)',
      '@import "https://untrusted.example/theme.css"',
      'onload=alert(1)',
      '../../host-module',
      'node:fs',
      'import("host-module")',
    ] as const;

    const results = denied.map(candidate => resolveVisual(registry, candidate));
    const repeatedResults = denied.map(candidate => resolveVisual(registry, candidate));
    results.forEach(expectAccessibleFallback);
    expect(repeatedResults).toEqual(results);
    expect(results.every(result => result.contribution === fallbackContribution)).toBe(true);
    expect(results.every(result => !('markup' in result))).toBe(true);
    expect(results.every(result => !('url' in result))).toBe(true);
    expect(results.every(result => !('module' in result))).toBe(true);
    expect(results.every(result => Object.isFrozen(row(result.diagnostic)))).toBe(true);
    expect(results.map(result => row(result.diagnostic))).toEqual(
      denied.map(() => ({
        code: 'INVALID_VISUAL_RESOURCE_CANDIDATE',
        reason: 'The visual candidate is not a stable reference string or own data-property ref.',
      })),
    );
  });

  it('returns the exact accessible fallback with deterministic frozen denial provenance (AC3)', () => {
    const registry = bootstrap();
    const first = resolveVisual(registry, { ref: 'unknown.visual' });
    const second = resolveVisual(registry, { ref: 'unknown.visual' });

    expectAccessibleFallback(first);
    expectAccessibleFallback(second);
    expect(first).toEqual(second);
    expect(first.contribution).toBe(fallbackContribution);
    expect(row(first.diagnostic)).toEqual(row(second.diagnostic));
    expect(row(first.diagnostic)).toEqual({
      code: 'UNKNOWN_VISUAL_REFERENCE_ID',
      reason: "Visual reference 'unknown.visual' is not registered.",
    });
  });

  it('reads registration arrays by own index and diagnoses sparse or inherited entries (AC4)', () => {
    let inheritedReads = 0;
    const registrations = new Array<unknown>(2);
    registrations[0] = {
      id: 'host.icon.safe',
      kind: 'icon',
      contribution: iconContribution,
      accessibleLabel: 'Safe icon',
    };
    const prototype = Object.create(Array.prototype) as Record<PropertyKey, unknown>;
    Object.defineProperty(prototype, 'forEach', {
      get: () => {
        inheritedReads += 1;
        throw new Error('caller array iteration must not be read');
      },
    });
    Object.defineProperty(prototype, '1', {
      get: () => {
        inheritedReads += 1;
        throw new Error('inherited sparse entry must not be read');
      },
    });
    Object.setPrototypeOf(registrations, prototype);

    const diagnostics = captureFailure({
      registrations,
      fallback: {
        id: 'host.fallback.unavailable',
        kind: 'icon',
        contribution: fallbackContribution,
        accessibleLabel: 'Visual unavailable',
      },
    });

    expect(inheritedReads).toBe(0);
    expect(diagnosticProjection(diagnostics)).toEqual([
      { code: 'INVALID_VISUAL_REFERENCE_ID', path: 'registrations[1].id', value: undefined },
      { code: 'UNSUPPORTED_VISUAL_RESOURCE_KIND', path: 'registrations[1].kind', value: undefined },
      { code: 'MISSING_VISUAL_CONTRIBUTION', path: 'registrations[1].contribution', value: undefined },
      { code: 'INVALID_ACCESSIBLE_LABEL', path: 'registrations[1].accessibleLabel', value: undefined },
    ]);
  });

  it('rejects labels containing only zero-width, control, or formatting characters (AC4)', () => {
    const diagnostics = captureFailure({
      registrations: [
        {
          id: 'zero.width',
          kind: 'icon',
          contribution: iconContribution,
          accessibleLabel: '\u200B\u200D',
        },
        {
          id: 'control.only',
          kind: 'component',
          contribution: componentContribution,
          accessibleLabel: '\u0000\u001F',
        },
      ],
      fallback: {
        id: 'format.only',
        kind: 'resource',
        contribution: fallbackContribution,
        accessibleLabel: '\u2060',
      },
    });

    expect(diagnosticProjection(diagnostics)).toEqual([
      { code: 'INVALID_ACCESSIBLE_LABEL', path: 'registrations[0].accessibleLabel', value: '\u200B\u200D' },
      { code: 'INVALID_ACCESSIBLE_LABEL', path: 'registrations[1].accessibleLabel', value: '\u0000\u001F' },
      { code: 'INVALID_ACCESSIBLE_LABEL', path: 'fallback.accessibleLabel', value: '\u2060' },
    ]);
  });

  it('rejects invalid registrations and fallback atomically with ordered frozen diagnostics (AC4)', () => {
    const invalidInput = {
      registrations: [
        { id: ' ', kind: 'icon', contribution: iconContribution, accessibleLabel: 'Blank ID' },
        { id: 'duplicate', kind: 'icon', contribution: iconContribution, accessibleLabel: 'First' },
        { id: 'duplicate', kind: 'resource', contribution: resourceContribution, accessibleLabel: 'Second' },
        { id: 'bad.kind', kind: 'html', contribution: resourceContribution, accessibleLabel: 'Bad kind' },
        { id: 'missing.contribution', kind: 'icon', accessibleLabel: 'Missing contribution' },
        { id: 'blank.label', kind: 'component', contribution: componentContribution, accessibleLabel: '  ' },
        {
          id: 'https://untrusted.example/icon.svg',
          kind: 'resource',
          contribution: resourceContribution,
          accessibleLabel: 'Unsafe ID',
        },
      ],
      fallback: {
        id: ' ',
        kind: 'html',
        accessibleLabel: '',
      },
    };

    const first = captureFailure(invalidInput);
    const second = captureFailure(invalidInput);

    expect(second).toEqual(first);
    expect(diagnosticProjection(first)).toEqual([
      { code: 'INVALID_VISUAL_REFERENCE_ID', path: 'registrations[0].id', value: ' ' },
      { code: 'DUPLICATE_VISUAL_REFERENCE_ID', path: 'registrations[2].id', value: 'duplicate' },
      { code: 'UNSUPPORTED_VISUAL_RESOURCE_KIND', path: 'registrations[3].kind', value: 'html' },
      { code: 'MISSING_VISUAL_CONTRIBUTION', path: 'registrations[4].contribution', value: undefined },
      { code: 'INVALID_ACCESSIBLE_LABEL', path: 'registrations[5].accessibleLabel', value: '  ' },
      {
        code: 'INVALID_VISUAL_REFERENCE_ID',
        path: 'registrations[6].id',
        value: 'https://untrusted.example/icon.svg',
      },
      { code: 'INVALID_VISUAL_REFERENCE_ID', path: 'fallback.id', value: ' ' },
      { code: 'UNSUPPORTED_VISUAL_RESOURCE_KIND', path: 'fallback.kind', value: 'html' },
      { code: 'MISSING_VISUAL_CONTRIBUTION', path: 'fallback.contribution', value: undefined },
      { code: 'INVALID_ACCESSIBLE_LABEL', path: 'fallback.accessibleLabel', value: '' },
    ]);
    expect(Object.isFrozen(first)).toBe(true);
    expect(first.every(Object.isFrozen)).toBe(true);
    expect(() => bootstrap()).not.toThrow();
  });

  it('keeps trusted contributions opaque without traversal, invocation, cloning, or freezing (AC1, AC4, AC5)', () => {
    let calls = 0;
    let propertyReads = 0;
    const trustedContribution = Object.assign(
      () => {
        calls += 1;
        return 'host-only';
      },
      { nested: { mutable: true } },
    );
    Object.defineProperty(trustedContribution, 'hostSecret', {
      enumerable: true,
      get: () => {
        propertyReads += 1;
        throw new Error('trusted contribution must remain opaque');
      },
    });

    const registry = bootstrap({
      registrations: [{
        id: 'host.component.opaque',
        kind: 'component',
        contribution: trustedContribution,
        accessibleLabel: 'Opaque host component',
      }],
    });
    const resolved = resolveVisual(registry, 'host.component.opaque');

    expect(resolved.contribution).toBe(trustedContribution);
    expect(calls).toBe(0);
    expect(propertyReads).toBe(0);
    expect(Object.isFrozen(trustedContribution)).toBe(false);
    expect(Object.isFrozen(trustedContribution.nested)).toBe(false);
    trustedContribution.nested.mutable = false;
    expect(trustedContribution.nested.mutable).toBe(false);
  });

  it('stays synchronous, deterministic, renderer-neutral, and dependency-free at the public seam (AC5)', () => {
    const registry = bootstrap();
    const candidate = { ref: 'host.component.badge' };
    const first = resolveVisual(registry, candidate);
    const second = resolveVisual(registry, candidate);

    expect(first).not.toBeInstanceOf(Promise);
    expect(second).toEqual(first);
    expect(first).toEqual(expect.objectContaining({
      status: 'resolved',
      id: 'host.component.badge',
      kind: 'component',
      contribution: componentContribution,
      accessibleLabel: 'Status badge',
    }));
    expect(first).not.toHaveProperty('element');
    expect(first).not.toHaveProperty('url');
    expect(first).not.toHaveProperty('markup');
    expect(first).not.toHaveProperty('module');
    expect(first).not.toHaveProperty('workflow');
    expect(first).not.toHaveProperty('puller');
    expect(first).not.toHaveProperty('pusher');
    expect(first).not.toHaveProperty('profile');
    expect(first).not.toHaveProperty('taskFlow');
  });
});
