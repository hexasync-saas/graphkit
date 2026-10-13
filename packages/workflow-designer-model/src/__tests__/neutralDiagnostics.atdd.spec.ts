import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import * as publicApi from '../index.js';

type Row = Readonly<Record<string, unknown>>;
type NormalizeResult = Readonly<{
  ok: boolean;
  value?: Row;
  diagnostics: readonly Row[];
}>;
type WorkflowModelApi = Readonly<{
  normalizeWorkflowInput: (input: Row, options?: unknown) => NormalizeResult;
  diagnosticIdentity?: (diagnostic: Row) => string;
  projectSafeDiagnostic?: (diagnostic: Row) => Row;
}>;

const api = publicApi as unknown as WorkflowModelApi;
const packageRoot = resolve(process.cwd(), 'packages/workflow-designer-model');

const input = (overrides: Row = {}): Row => ({
  schemaVersion: 1,
  workflowRef: {
    namespace: 'host.example',
    projectScope: 'project-a',
    id: 'workflow-a',
  },
  revision: 'revision-1',
  nodes: [
    {
      id: 'node-a',
      kind: 'opaque-kind',
      ports: [{ id: 'node-a:out', direction: 'output' }],
    },
    {
      id: 'node-b',
      kind: 'another-opaque-kind',
      ports: [{ id: 'node-b:in', direction: 'input' }],
    },
  ],
  edges: [{
    id: 'edge-a',
    source: { nodeId: 'node-a', portId: 'node-a:out' },
    target: { nodeId: 'node-b', portId: 'node-b:in' },
  }],
  groups: [],
  aliases: {},
  diagnostics: [],
  ...overrides,
});

const requiredReference = (
  id: string,
  path = '$.nodes[0].presentation.component',
  kind = 'node-component',
): Row => ({
  kind,
  id,
  required: true,
  elementRef: { kind: 'node', id: 'node-a', path },
});

const requirePublicFunction = <T extends (...args: never[]) => unknown>(
  name: 'diagnosticIdentity' | 'projectSafeDiagnostic',
): T => {
  const candidate = api[name];
  expect(candidate, `public ${name} contract`).toBeTypeOf('function');
  if (typeof candidate !== 'function') throw new Error(`Missing public ${name}`);
  return candidate as unknown as T;
};

const rows = (value: unknown): readonly Row[] => value as readonly Row[];

const sourceFiles = (directory: string): readonly string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sourceFiles(path);
    return entry.isFile() && /\.(?:ts|tsx|js|mjs)$/.test(entry.name) ? [path] : [];
  });

const importSpecifiers = (source: string): readonly string[] => [
  ...source.matchAll(
    /(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)['"]([^'"]+)['"]/g,
  ),
].map(match => match[1]);

describe('Story 1.6 — validate neutral input and surface diagnostics', () => {
  it('validates explicit required generic registry references against only the caller snapshot (AC1)', () => {
    const references = Object.freeze([
      Object.freeze(requiredReference('registered-card')),
    ]);
    const registrySnapshot = Object.freeze([
      Object.freeze({ kind: 'node-component', id: 'registered-card' }),
    ]);
    const source = Object.freeze(input({ requiredRegistryReferences: references }));

    const known = api.normalizeWorkflowInput(
      source,
      Object.freeze({ registrySnapshot }),
    );
    expect(known.ok).toBe(true);
    expect(rows(known.value?.requiredRegistryReferences)).toEqual(references);
    expect(source.requiredRegistryReferences).toBe(references);

    const missing = api.normalizeWorkflowInput(
      Object.freeze(input({
        requiredRegistryReferences: Object.freeze([
          Object.freeze(requiredReference(
            'missing-card',
            '$.nodes[1].presentation.component',
          )),
        ]),
      })),
      Object.freeze({ registrySnapshot }),
    );
    expect(missing.ok).toBe(false);
    expect(missing.value).toBeUndefined();
    expect(missing.diagnostics).toContainEqual(expect.objectContaining({
      code: 'WORKFLOW_REGISTRY_REFERENCE_MISSING',
      phase: 'input',
      recoverable: false,
      elementRef: {
        kind: 'node',
        id: 'node-a',
        path: '$.nodes[1].presentation.component',
      },
      sourceRef: { path: '$.requiredRegistryReferences[0]' },
    }));
    expect(JSON.stringify(missing.diagnostics)).not.toContain('missing-card');
    const missingDiagnostic = missing.diagnostics.find(
      item => item.code === 'WORKFLOW_REGISTRY_REFERENCE_MISSING',
    );
    if (missingDiagnostic === undefined) throw new Error('Expected missing registry diagnostic');
    const missingSourceRef = missingDiagnostic.sourceRef as Row;
    expect(Object.isFrozen(missingSourceRef)).toBe(true);
    expect(Reflect.set(missingSourceRef as object, 'path', '$.changed')).toBe(false);
    const projectSafeDiagnostic = requirePublicFunction<(diagnostic: Row) => Row>(
      'projectSafeDiagnostic',
    );
    const projectedMissing = projectSafeDiagnostic(missingDiagnostic);
    expect(projectedMissing.sourceRef).toEqual(missingSourceRef);
    expect(projectedMissing.sourceRef).not.toBe(missingSourceRef);
    expect(Object.isFrozen(projectedMissing.sourceRef)).toBe(true);

    const twoMissing = api.normalizeWorkflowInput(input({
      requiredRegistryReferences: [
        requiredReference('missing-card-a'),
        requiredReference('missing-card-b'),
      ],
    }), { registrySnapshot: [] });
    expect(twoMissing.ok).toBe(false);
    const missingDiagnostics = twoMissing.diagnostics.filter(
      item => item.code === 'WORKFLOW_REGISTRY_REFERENCE_MISSING',
    );
    expect(missingDiagnostics.map(item => item.sourceRef)).toEqual([
      { path: '$.requiredRegistryReferences[0]' },
      { path: '$.requiredRegistryReferences[1]' },
    ]);
    const diagnosticIdentity = requirePublicFunction<(diagnostic: Row) => string>(
      'diagnosticIdentity',
    );
    expect(new Set(missingDiagnostics.map(diagnosticIdentity)).size).toBe(2);
  });

  it('surfaces stable safe structural metadata without deriving identity from prose or payloads (AC1, AC3)', () => {
    const diagnosticIdentity = requirePublicFunction<(diagnostic: Row) => string>(
      'diagnosticIdentity',
    );
    const first = api.normalizeWorkflowInput(input({
      nodes: [
        {
          id: 'duplicate',
          ports: [],
          data: { secret: 'must-never-appear' },
        },
        {
          id: 'duplicate',
          ports: [],
          data: { secret: 'a-different-secret' },
        },
      ],
      edges: [],
    }));
    expect(first.ok).toBe(false);
    const duplicate = first.diagnostics.find(
      item => item.code === 'WORKFLOW_NODE_ID_DUPLICATE',
    );
    expect(duplicate).toEqual(expect.objectContaining({
      code: 'WORKFLOW_NODE_ID_DUPLICATE',
      severity: 'error',
      phase: 'input',
      recoverable: false,
      elementRef: {
        kind: 'node',
        id: 'duplicate',
        path: '$.nodes[1]',
      },
    }));
    expect(duplicate?.safeMessage).toBe(duplicate?.message);
    const projectSafeDiagnostic = requirePublicFunction<(diagnostic: Row) => Row>(
      'projectSafeDiagnostic',
    );
    const projectedDuplicate = projectSafeDiagnostic(duplicate as Row);
    expect(projectedDuplicate).toEqual(expect.objectContaining({
      code: 'WORKFLOW_NODE_ID_DUPLICATE',
      safeMessage: duplicate?.message,
    }));
    expect(projectedDuplicate).not.toHaveProperty('message');
    expect(JSON.stringify(first.diagnostics)).not.toContain('must-never-appear');
    expect(JSON.stringify(first.diagnostics)).not.toContain('a-different-secret');

    const withDifferentProse = {
      ...duplicate,
      message: 'Completely different display prose',
      details: { secret: 'not-an-identity-coordinate' },
    } as Row;
    expect(diagnosticIdentity(duplicate as Row)).toBe(
      diagnosticIdentity(withDifferentProse),
    );
  });

  it('preserves every valid parent diagnostic contract field and opaque details by identity (AC2)', () => {
    const opaqueDetails: Record<string, unknown> = { host: 'opaque' };
    opaqueDetails.self = opaqueDetails;
    const safeDetails = { field: 'next', nested: { reason: 'unresolved' } };
    const sourceRef = { sourceId: 'yaml://profile-a', path: '$.steps[2].next' };
    const parentDiagnostic = {
      code: 'HOST_VALIDATION_NOTE',
      severity: 'warning',
      phase: 'transform',
      elementRef: { kind: 'node', id: 'node-a', path: '$.nodes[0]' },
      sourceRef,
      recoverable: true,
      causeCode: 'HOST_ROUTE_UNRESOLVED',
      message: 'Host-only verbose explanation',
      safeMessage: 'Route needs attention',
      safeDetails,
      details: opaqueDetails,
    };
    const result = api.normalizeWorkflowInput(input({
      diagnostics: [parentDiagnostic],
    }));

    expect(result.ok).toBe(true);
    const normalized = rows(result.value?.diagnostics)[0];
    expect(normalized).toEqual(expect.objectContaining({
      code: 'HOST_VALIDATION_NOTE',
      severity: 'warning',
      phase: 'transform',
      elementRef: { kind: 'node', id: 'node-a', path: '$.nodes[0]' },
      sourceRef: { sourceId: 'yaml://profile-a', path: '$.steps[2].next' },
      recoverable: true,
      causeCode: 'HOST_ROUTE_UNRESOLVED',
      message: 'Host-only verbose explanation',
      safeMessage: 'Route needs attention',
      safeDetails: { field: 'next', nested: { reason: 'unresolved' } },
    }));
    expect(normalized.details).toBe(opaqueDetails);
    expect(normalized.sourceRef).not.toBe(sourceRef);
    expect(Object.isFrozen(normalized.sourceRef)).toBe(true);
    expect(Reflect.set(normalized.sourceRef as object, 'path', '$.changed')).toBe(false);
    expect(sourceRef.path).toBe('$.steps[2].next');
    expect(normalized.safeDetails).not.toBe(safeDetails);
    expect(Object.isFrozen(normalized.safeDetails)).toBe(true);
    expect(Object.isFrozen((normalized.safeDetails as Row).nested)).toBe(true);
    expect(safeDetails.nested.reason).toBe('unresolved');
    expect(opaqueDetails.self).toBe(opaqueDetails);
  });

  it('rejects malformed diagnostic envelopes and registry-reference collections atomically (AC2)', () => {
    const malformedDiagnostic = api.normalizeWorkflowInput(input({
      diagnostics: [{
        code: 'HOST_NOTE',
        severity: 'warning',
        phase: 7,
        recoverable: 'yes',
      }],
    }));
    expect(malformedDiagnostic.ok).toBe(false);
    expect(malformedDiagnostic.value).toBeUndefined();
    expect(malformedDiagnostic.diagnostics).toContainEqual(expect.objectContaining({
      code: 'WORKFLOW_DIAGNOSTICS_INVALID',
      phase: 'input',
      elementRef: expect.objectContaining({
        kind: 'workflow',
        path: '$.diagnostics[0].phase',
      }),
      recoverable: false,
    }));

    const sparseReferences: unknown[] = [];
    sparseReferences.length = 1_000_000_000;
    const validAnchor = { kind: 'node', id: 'node-a', path: '$.nodes[0]' };
    const malformedReferences = [
      { value: {}, path: '$.requiredRegistryReferences' },
      { value: sparseReferences, path: '$.requiredRegistryReferences[0]' },
      {
        value: [{ kind: '', id: 'component-a', required: true, elementRef: validAnchor }],
        path: '$.requiredRegistryReferences[0].kind',
      },
      {
        value: [{ kind: 'node-component', id: '', required: true, elementRef: validAnchor }],
        path: '$.requiredRegistryReferences[0].id',
      },
      {
        value: [{ kind: 'node-component', id: 'component-a', required: false, elementRef: validAnchor }],
        path: '$.requiredRegistryReferences[0].required',
      },
      {
        value: [{
          kind: 'node-component',
          id: 'component-a',
          required: true,
          elementRef: { kind: 'node', id: 'node-a' },
        }],
        path: '$.requiredRegistryReferences[0].elementRef',
      },
    ];

    for (const malformedReference of malformedReferences) {
      const result = api.normalizeWorkflowInput(input({
        requiredRegistryReferences: malformedReference.value,
      }), { registrySnapshot: [] });
      expect(result.ok).toBe(false);
      expect(result.value).toBeUndefined();
      expect(result.diagnostics).toEqual([
        expect.objectContaining({
          code: 'WORKFLOW_REGISTRY_REFERENCES_INVALID',
          phase: 'input',
          recoverable: false,
          elementRef: expect.objectContaining({
            kind: 'workflow',
            path: malformedReference.path,
          }),
        }),
      ]);
    }
  });

  it('rejects each malformed enriched diagnostic field independently (AC2)', () => {
    const base = {
      code: 'HOST_NOTE',
      severity: 'warning',
      phase: 'transform',
      elementRef: { kind: 'node', id: 'node-a', path: '$.nodes[0]' },
      sourceRef: { sourceId: 'yaml://profile-a', path: '$.steps[2]' },
      recoverable: true,
      causeCode: 'HOST_CAUSE',
      safeMessage: 'Safe summary',
      safeDetails: { field: 'next' },
    };
    const circularSafeDetails: Record<string, unknown> = {};
    circularSafeDetails.self = circularSafeDetails;
    const malformed = [
      { diagnostic: { ...base, phase: 7 }, path: '$.diagnostics[0].phase' },
      {
        diagnostic: { ...base, elementRef: { kind: 'node', id: 'node-a' } },
        path: '$.diagnostics[0].elementRef',
      },
      {
        diagnostic: { ...base, sourceRef: { sourceId: 'yaml://profile-a' } },
        path: '$.diagnostics[0].sourceRef',
      },
      { diagnostic: { ...base, recoverable: 'yes' }, path: '$.diagnostics[0].recoverable' },
      { diagnostic: { ...base, causeCode: '' }, path: '$.diagnostics[0].causeCode' },
      { diagnostic: { ...base, safeMessage: 7 }, path: '$.diagnostics[0].safeMessage' },
      {
        diagnostic: { ...base, safeDetails: circularSafeDetails },
        path: '$.diagnostics[0].safeDetails',
      },
    ];

    for (const { diagnostic: malformedDiagnostic, path } of malformed) {
      const result = api.normalizeWorkflowInput(input({ diagnostics: [malformedDiagnostic] }));
      expect(result.ok).toBe(false);
      expect(result.value).toBeUndefined();
      expect(result.diagnostics).toEqual([
        expect.objectContaining({
          code: 'WORKFLOW_DIAGNOSTICS_INVALID',
          phase: 'input',
          recoverable: false,
          elementRef: expect.objectContaining({ path }),
        }),
      ]);
    }
  });

  it('treats a malformed registry snapshot as one invalid context without derivative missing claims (AC1)', () => {
    const sparseSnapshot: unknown[] = [];
    sparseSnapshot.length = 1_000_000_000;
    const throwingOptions = Object.create(null) as Record<string, unknown>;
    Object.defineProperty(throwingOptions, 'registrySnapshot', {
      enumerable: true,
      get: () => { throw new Error('registry snapshot accessor failed'); },
    });
    const malformedSnapshots: readonly Readonly<{ options: unknown; path: string }>[] = [
      { options: 7, path: '$.registrySnapshot' },
      { options: { registrySnapshot: {} }, path: '$.registrySnapshot' },
      { options: { registrySnapshot: sparseSnapshot }, path: '$.registrySnapshot[0]' },
      {
        options: { registrySnapshot: [{ kind: '', id: 'component-a' }] },
        path: '$.registrySnapshot[0].kind',
      },
      {
        options: { registrySnapshot: [{ kind: 'node-component', id: '' }] },
        path: '$.registrySnapshot[0].id',
      },
      { options: throwingOptions, path: '$.registrySnapshot' },
    ];

    for (const { options, path } of malformedSnapshots) {
      const result = api.normalizeWorkflowInput(input({
        requiredRegistryReferences: [requiredReference('missing-card')],
      }), options);
      expect(result.ok).toBe(false);
      expect(result.value).toBeUndefined();
      expect(result.diagnostics.filter(
        item => item.code === 'WORKFLOW_REGISTRY_SNAPSHOT_INVALID',
      )).toEqual([
        expect.objectContaining({
          recoverable: false,
          elementRef: expect.objectContaining({ path }),
        }),
      ]);
      expect(result.diagnostics.some(
        item => item.code === 'WORKFLOW_REGISTRY_REFERENCE_MISSING',
      )).toBe(false);
      expect(result.diagnostics.some(
        item => item.code === 'WORKFLOW_INPUT_ROOT_INVALID',
      )).toBe(false);
    }
  });

  it('matches registry kind and identity independently and validates structural anchors (AC1)', () => {
    const wrongKind = api.normalizeWorkflowInput(input({
      requiredRegistryReferences: [
        requiredReference('shared-id', '$.nodes[0].presentation.component', 'node-component'),
      ],
    }), {
      registrySnapshot: [{ kind: 'other-kind', id: 'shared-id' }],
    });
    expect(wrongKind.ok).toBe(false);
    expect(wrongKind.diagnostics).toContainEqual(expect.objectContaining({
      code: 'WORKFLOW_REGISTRY_REFERENCE_MISSING',
    }));

    const references = [
      requiredReference('shared-id', '$.nodes[0].presentation.component', 'node-component'),
      requiredReference('other-id', '$.nodes[0].presentation.component', 'node-component'),
    ];
    const mismatches = api.normalizeWorkflowInput(input({
      requiredRegistryReferences: references,
    }), {
      registrySnapshot: [
        { kind: 'other-kind', id: 'shared-id' },
        { kind: 'node-component', id: 'shared-id' },
      ],
    });
    expect(mismatches.ok).toBe(false);
    expect(mismatches.diagnostics.filter(
      item => item.code === 'WORKFLOW_REGISTRY_REFERENCE_MISSING',
    )).toHaveLength(1);

    const aliasAnchored = api.normalizeWorkflowInput(input({
      aliases: { legacyNode: 'node-a' },
      requiredRegistryReferences: [{
        ...requiredReference('component-a'),
        elementRef: { kind: 'node', id: 'legacyNode', path: '$.nodes[0]' },
      }, {
        ...requiredReference('workflow-shell'),
        elementRef: { kind: 'workflow', path: '$' },
      }],
    }), {
      registrySnapshot: [
        { kind: 'node-component', id: 'component-a' },
        { kind: 'node-component', id: 'workflow-shell' },
      ],
    });
    expect(aliasAnchored.ok).toBe(true);

    for (const elementRef of [
      { kind: 'node', id: 'missing-node', path: '$.nodes[0]' },
      { kind: 'group', id: 'node-a', path: '$.nodes[0]' },
      { kind: 'node', path: '$.nodes[0]' },
      { kind: 'workflow', id: 'node-a', path: '$' },
    ]) {
      const invalidAnchor = api.normalizeWorkflowInput(input({
        requiredRegistryReferences: [{ ...requiredReference('component-a'), elementRef }],
      }), { registrySnapshot: [{ kind: 'node-component', id: 'component-a' }] });
      expect(invalidAnchor.ok).toBe(false);
      expect(invalidAnchor.value).toBeUndefined();
      expect(invalidAnchor.diagnostics).toContainEqual(expect.objectContaining({
        code: 'WORKFLOW_REGISTRY_REFERENCES_INVALID',
        elementRef: expect.objectContaining({
          path: '$.requiredRegistryReferences[0].elementRef',
        }),
      }));
    }
  });

  it('derives a deterministic collision-safe diagnostic identity from stable coordinates only (AC3)', () => {
    const diagnosticIdentity = requirePublicFunction<(diagnostic: Row) => string>(
      'diagnosticIdentity',
    );
    const base = {
      code: 'HOST_NOTE',
      severity: 'warning',
      phase: 'transform',
      elementRef: { kind: 'node', id: 'node-a', path: '$.nodes[0]' },
      sourceRef: { sourceId: 'yaml://profile-a', path: '$.steps[2]' },
      recoverable: true,
      causeCode: 'HOST_CAUSE',
      message: 'first prose',
      safeMessage: 'first safe prose',
      safeDetails: { note: 'first' },
      details: { opaque: 'first' },
    };
    const presentationOnlyChange = {
      ...base,
      message: 'second prose',
      safeMessage: 'second safe prose',
      safeDetails: { note: 'second' },
      details: { opaque: 'second' },
    };
    expect(diagnosticIdentity(base)).toBe(diagnosticIdentity(presentationOnlyChange));
    expect(diagnosticIdentity(base)).toBe(diagnosticIdentity({
      ...base,
      severity: 'error',
      recoverable: false,
    }));
    expect(diagnosticIdentity(base)).toBe(diagnosticIdentity(base));
    for (const changed of [
      { ...base, code: 'HOST_NOTE_CHANGED' },
      { ...base, phase: 'input' },
      { ...base, elementRef: { ...base.elementRef, id: 'node-b' } },
      { ...base, elementRef: { ...base.elementRef, kind: 'group' } },
      { ...base, elementRef: { ...base.elementRef, path: '$.nodes[1]' } },
      { ...base, sourceRef: { ...base.sourceRef, sourceId: 'yaml://profile-b' } },
      { ...base, sourceRef: { ...base.sourceRef, path: '$.steps[3]' } },
      { ...base, causeCode: 'HOST_CAUSE_CHANGED' },
    ]) {
      expect(diagnosticIdentity(changed)).not.toBe(diagnosticIdentity(base));
    }

    expect(diagnosticIdentity({
      code: 'a|b',
      severity: 'error',
      phase: 'c',
    })).not.toBe(diagnosticIdentity({
      code: 'a',
      severity: 'error',
      phase: 'b|c',
    }));
  });

  it('projects diagnostics safely without traversing or exporting opaque details and prose (AC3)', () => {
    const projectSafeDiagnostic = requirePublicFunction<(diagnostic: Row) => Row>(
      'projectSafeDiagnostic',
    );
    const hostileDetails = new Proxy({}, {
      ownKeys: () => { throw new Error('opaque details were enumerated'); },
      get: () => { throw new Error('opaque details were read'); },
      getOwnPropertyDescriptor: () => { throw new Error('opaque details descriptor was read'); },
    });
    const safeDetails = { field: 'next', nested: { attempt: 1 } };
    const projected = projectSafeDiagnostic({
      code: 'HOST_NOTE',
      severity: 'info',
      phase: 'transform',
      elementRef: {
        kind: 'node',
        id: 'node-a',
        path: '$.nodes[0]',
        leakedElementField: 'must-not-project',
      },
      sourceRef: {
        sourceId: 'yaml://profile-a',
        path: '$.steps[2]',
        leakedSourceField: 'must-not-project',
      },
      recoverable: true,
      causeCode: 'HOST_CAUSE',
      message: 'free-form secret prose',
      safeMessage: 'Safe summary',
      safeDetails,
      details: hostileDetails,
    });

    expect(projected).toEqual({
      code: 'HOST_NOTE',
      severity: 'info',
      phase: 'transform',
      elementRef: { kind: 'node', id: 'node-a', path: '$.nodes[0]' },
      sourceRef: { sourceId: 'yaml://profile-a', path: '$.steps[2]' },
      recoverable: true,
      causeCode: 'HOST_CAUSE',
      safeMessage: 'Safe summary',
      safeDetails: { field: 'next', nested: { attempt: 1 } },
    });
    expect(projected).not.toHaveProperty('message');
    expect(projected).not.toHaveProperty('details');
    expect(JSON.stringify(projected)).not.toContain('free-form secret prose');
    expect(JSON.stringify(projected)).not.toContain('must-not-project');
    expect(projected.safeDetails).not.toBe(safeDetails);
    expect(Object.isFrozen(projected)).toBe(true);
    expect(Object.isFrozen(projected.elementRef)).toBe(true);
    expect(Object.isFrozen(projected.sourceRef)).toBe(true);
    expect(Object.isFrozen(projected.safeDetails)).toBe(true);
    expect(Object.isFrozen((projected.safeDetails as Row).nested)).toBe(true);
    safeDetails.nested.attempt = 2;
    expect(((projected.safeDetails as Row).nested as Row).attempt).toBe(1);

    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(projectSafeDiagnostic({
      code: 'HOST_NOTE',
      severity: 'info',
      safeDetails: circular,
    })).not.toHaveProperty('safeDetails');
  });

  it('preserves primitive and nested-array safe details as detached immutable JSON values (AC2, AC3)', () => {
    const projectSafeDiagnostic = requirePublicFunction<(diagnostic: Row) => Row>(
      'projectSafeDiagnostic',
    );
    const nestedArray = ['route', [{ retry: 2 }]];
    const result = api.normalizeWorkflowInput(input({
      diagnostics: [{
        code: 'HOST_PRIMITIVE_DETAILS',
        severity: 'info',
        safeDetails: 7,
      }, {
        code: 'HOST_ARRAY_DETAILS',
        severity: 'warning',
        safeDetails: nestedArray,
      }],
    }));
    expect(result.ok).toBe(true);
    const normalizedDiagnostics = rows(result.value?.diagnostics);
    expect(normalizedDiagnostics[0].safeDetails).toBe(7);
    expect(normalizedDiagnostics[1].safeDetails).toEqual(nestedArray);
    expect(normalizedDiagnostics[1].safeDetails).not.toBe(nestedArray);
    const normalizedArray = normalizedDiagnostics[1].safeDetails as readonly unknown[];
    expect(Object.isFrozen(normalizedArray)).toBe(true);
    expect(Object.isFrozen(normalizedArray[1])).toBe(true);
    expect(Object.isFrozen((normalizedArray[1] as readonly unknown[])[0])).toBe(true);
    expect(Reflect.set(normalizedArray as object, '0', 'changed')).toBe(false);
    expect(nestedArray[0]).toBe('route');

    const projectedPrimitive = projectSafeDiagnostic({
      code: 'HOST_PRIMITIVE_DETAILS',
      severity: 'info',
      safeDetails: true,
    });
    expect(projectedPrimitive.safeDetails).toBe(true);

    const projectedArray = projectSafeDiagnostic({
      code: 'HOST_ARRAY_DETAILS',
      severity: 'warning',
      safeDetails: nestedArray,
    });
    expect(projectedArray.safeDetails).toEqual(nestedArray);
    expect(projectedArray.safeDetails).not.toBe(nestedArray);
    const projectedNestedArray = projectedArray.safeDetails as readonly unknown[];
    expect(Object.isFrozen(projectedNestedArray)).toBe(true);
    expect(Object.isFrozen(projectedNestedArray[1])).toBe(true);
    expect(Object.isFrozen((projectedNestedArray[1] as readonly unknown[])[0])).toBe(true);
    expect(Reflect.set(projectedNestedArray as object, '0', 'changed')).toBe(false);

    let sharedDetails: Row = { leaf: true };
    for (let depth = 0; depth < 30; depth += 1) {
      sharedDetails = { left: sharedDetails, right: sharedDetails };
    }
    const projectedShared = projectSafeDiagnostic({
      code: 'HOST_SHARED_DETAILS',
      severity: 'info',
      safeDetails: sharedDetails,
    });
    const projectedSharedRoot = projectedShared.safeDetails as Row;
    expect(projectedSharedRoot.left).toBe(projectedSharedRoot.right);
    expect(Object.isFrozen(projectedSharedRoot)).toBe(true);
  });

  it('snapshots each safe diagnostic field once before validating and projecting it (AC3)', () => {
    const projectSafeDiagnostic = requirePublicFunction<(diagnostic: Row) => Row>(
      'projectSafeDiagnostic',
    );
    const reads = new Map<string, number>();
    const firstValues: Record<string, unknown> = {
      code: 'HOST_NOTE',
      severity: 'warning',
      phase: 'transform',
      elementRef: { kind: 'node', id: 'node-a', path: '$.nodes[0]' },
      sourceRef: { sourceId: 'yaml://profile-a', path: '$.steps[2]' },
      recoverable: true,
      causeCode: 'HOST_CAUSE',
      safeMessage: 'Safe summary',
      safeDetails: ['field', { retry: 1 }],
    };
    const changingDiagnostic = Object.create(null) as Record<string, unknown>;
    for (const [key, firstValue] of Object.entries(firstValues)) {
      Object.defineProperty(changingDiagnostic, key, {
        enumerable: true,
        get: () => {
          const count = (reads.get(key) ?? 0) + 1;
          reads.set(key, count);
          return count === 1 ? firstValue : undefined;
        },
      });
    }
    Object.defineProperties(changingDiagnostic, {
      message: {
        enumerable: true,
        get: () => { throw new Error('message must not be read'); },
      },
      details: {
        enumerable: true,
        get: () => { throw new Error('opaque details must not be read'); },
      },
    });

    expect(projectSafeDiagnostic(changingDiagnostic)).toEqual({
      code: 'HOST_NOTE',
      severity: 'warning',
      phase: 'transform',
      elementRef: { kind: 'node', id: 'node-a', path: '$.nodes[0]' },
      sourceRef: { sourceId: 'yaml://profile-a', path: '$.steps[2]' },
      recoverable: true,
      causeCode: 'HOST_CAUSE',
      safeMessage: 'Safe summary',
      safeDetails: ['field', { retry: 1 }],
    });
    expect(Object.fromEntries(reads)).toEqual({
      code: 1,
      severity: 1,
      phase: 1,
      elementRef: 1,
      sourceRef: 1,
      recoverable: 1,
      causeCode: 1,
      safeMessage: 1,
      safeDetails: 1,
    });
  });

  it('keeps registry validation generic, readonly, and dependency-free at the public boundary (AC1–AC3)', () => {
    const packageJson = JSON.parse(
      readFileSync(resolve(packageRoot, 'package.json'), 'utf8'),
    ) as { dependencies?: Record<string, string> };
    expect(Object.keys(packageJson.dependencies ?? {})).toEqual([]);

    const forbidden = [
      '@beehexa/hexasync-template-engine',
      'extensionRegistry',
      'workflow-designer-vue',
      'workflow-designer-react',
      'workflow-designer-vanilla',
      'core.api',
      'dashboard-v2',
      'control-center',
    ];
    const imports = sourceFiles(resolve(packageRoot, 'src')).flatMap(file =>
      importSpecifiers(readFileSync(file, 'utf8')).map(specifier => ({ file, specifier })));
    for (const token of forbidden) {
      expect(
        imports.filter(item => item.specifier.includes(token)),
        `neutral workflow model must not import ${token}`,
      ).toEqual([]);
    }

    const registrySnapshot = Object.freeze([
      Object.freeze({ kind: 'custom-form', id: 'host-form-a' }),
    ]);
    const references = Object.freeze([
      Object.freeze(requiredReference(
        'host-form-a',
        '$.nodes[0].presentation.component',
        'custom-form',
      )),
    ]);
    const source = Object.freeze(input({ requiredRegistryReferences: references }));
    const result = api.normalizeWorkflowInput(
      source,
      Object.freeze({ registrySnapshot }),
    );
    expect(result.ok).toBe(true);
    const normalizedReferences = rows(result.value?.requiredRegistryReferences);
    expect(normalizedReferences).toEqual(references);
    expect(normalizedReferences).not.toBe(references);
    expect(normalizedReferences[0]).not.toBe(references[0]);
    expect(normalizedReferences[0].elementRef).not.toBe(references[0].elementRef);
    expect(Object.isFrozen(normalizedReferences)).toBe(true);
    expect(Object.isFrozen(normalizedReferences[0])).toBe(true);
    expect(Object.isFrozen(normalizedReferences[0].elementRef)).toBe(true);
    expect(registrySnapshot).toEqual([{ kind: 'custom-form', id: 'host-form-a' }]);
    expect(source.requiredRegistryReferences).toBe(references);
  });
});
