import { describe, expect, it } from 'vitest';

import * as publicApi from '../index.js';

type Row = Record<string, unknown>;
type NormalizeResult = Readonly<{
  ok: boolean;
  value?: Row;
  diagnostics: readonly Row[];
}>;
type WorkflowModelApi = Readonly<{
  normalizeWorkflowInput: (input: Row) => NormalizeResult;
  workflowIdentityKey?: (workflowRef: Row) => string;
  elementIdentityKey?: (address: Row) => string;
  resolveIdentityFromFields?: (record: object, fields: readonly string[]) => Readonly<Row>;
}>;

const api = publicApi as unknown as WorkflowModelApi;

const workflowRef = (overrides: Row = {}): Row => ({
  namespace: 'example.parent',
  projectScope: 'project-a',
  id: 'workflow-a',
  ...overrides,
});

const input = (overrides: Row = {}): Row => ({
  schemaVersion: 1,
  workflowRef: workflowRef(),
  revision: 'revision-1',
  nodes: [],
  edges: [],
  groups: [],
  aliases: {},
  ...overrides,
});

const requirePublicFunction = <T extends (...args: never[]) => unknown>(
  name: 'workflowIdentityKey' | 'elementIdentityKey' | 'resolveIdentityFromFields',
): T => {
  const candidate = api[name];
  expect(candidate, `public ${name} contract`).toBeTypeOf('function');
  if (typeof candidate !== 'function') throw new Error(`Missing public ${name}`);
  return candidate as unknown as T;
};

const requireResolvedIdentity = (result: Readonly<Row>, field: string): string => {
  expect(result).toMatchObject({ ok: true, field, id: expect.any(String) });
  return result.id as string;
};


describe('Story 1.7 — define caller-owned workflow and element identity', () => {
  it('requires all caller-owned workflow coordinates with precise safe paths (AC1)', () => {
    const cases: readonly [string, unknown][] = [
      ['namespace', undefined],
      ['namespace', ''],
      ['namespace', '   '],
      ['namespace', 7],
      ['projectScope', undefined],
      ['projectScope', ''],
      ['projectScope', '   '],
      ['projectScope', 7],
      ['id', undefined],
      ['id', ''],
      ['id', '   '],
      ['id', 7],
    ];

    for (const [coordinate, value] of cases) {
      const candidate = workflowRef();
      if (value === undefined) delete candidate[coordinate];
      else candidate[coordinate] = value;
      const result = api.normalizeWorkflowInput(input({ workflowRef: candidate }));

      expect(result.ok, `${coordinate}=${String(value)}`).toBe(false);
      expect(result.value, coordinate).toBeUndefined();
      expect(result.diagnostics, coordinate).toContainEqual(expect.objectContaining({
        code: 'WORKFLOW_REF_INVALID',
        severity: 'error',
        elementRef: expect.objectContaining({
          kind: 'workflow',
          path: `$.workflowRef.${coordinate}`,
        }),
      }));
      if (String(value).length > 0) {
        expect(JSON.stringify(result.diagnostics), coordinate).not.toContain(String(value));
      }
    }

    for (const coordinate of ['namespace', 'projectScope', 'id'] as const) {
      const explicitUndefined = workflowRef({ [coordinate]: undefined });
      const explicitResult = api.normalizeWorkflowInput(input({
        workflowRef: explicitUndefined,
      }));
      expect(explicitResult.ok, `explicit ${coordinate}=undefined`).toBe(false);
      expect(explicitResult.value).toBeUndefined();
      expect(explicitResult.diagnostics).toContainEqual(expect.objectContaining({
        code: 'WORKFLOW_REF_INVALID',
        elementRef: expect.objectContaining({
          path: `$.workflowRef.${coordinate}`,
        }),
      }));

      const throwing = workflowRef();
      Object.defineProperty(throwing, coordinate, {
        enumerable: true,
        get: () => { throw new Error('secret-coordinate-value'); },
      });
      const throwingResult = api.normalizeWorkflowInput(input({ workflowRef: throwing }));
      expect(throwingResult.ok, `throwing ${coordinate}`).toBe(false);
      expect(throwingResult.value).toBeUndefined();
      expect(throwingResult.diagnostics).toContainEqual(expect.objectContaining({
        code: 'WORKFLOW_REF_INVALID',
        elementRef: expect.objectContaining({
          path: `$.workflowRef.${coordinate}`,
        }),
      }));
      expect(JSON.stringify(throwingResult.diagnostics)).not.toContain('secret-coordinate-value');
    }
  });

  it('captures coordinates once before opaque workflow metadata and contains later reads (AC1)', () => {
    const coordinateReads = { namespace: 0, projectScope: 0, id: 0 };
    const reference: Row = {};
    for (const [coordinate, value] of [
      ['namespace', 'example.parent'],
      ['projectScope', 'project-a'],
      ['id', 'workflow-a'],
    ] as const) {
      Object.defineProperty(reference, coordinate, {
        enumerable: true,
        get: () => {
          coordinateReads[coordinate] += 1;
          return value;
        },
      });
    }
    Object.defineProperty(reference, 'metadata', {
      enumerable: true,
      value: { retained: true },
    });
    const accepted = api.normalizeWorkflowInput(input({ workflowRef: reference }));
    expect(accepted.ok).toBe(true);
    expect(accepted.value?.workflowRef).toEqual({
      namespace: 'example.parent',
      projectScope: 'project-a',
      id: 'workflow-a',
      metadata: { retained: true },
    });
    expect(coordinateReads).toEqual({ namespace: 1, projectScope: 1, id: 1 });

    let metadataReads = 0;
    const invalidBeforeMetadata = workflowRef({ namespace: '' });
    Object.defineProperty(invalidBeforeMetadata, 'hostileMetadata', {
      enumerable: true,
      get: () => {
        metadataReads += 1;
        throw new Error('metadata-must-not-run');
      },
    });
    const earlyFailure = api.normalizeWorkflowInput(input({
      workflowRef: invalidBeforeMetadata,
    }));
    expect(earlyFailure.diagnostics).toContainEqual(expect.objectContaining({
      code: 'WORKFLOW_REF_INVALID',
      elementRef: expect.objectContaining({ path: '$.workflowRef.namespace' }),
    }));
    expect(metadataReads).toBe(0);

    const hostileMetadata = workflowRef();
    Object.defineProperty(hostileMetadata, 'hostileMetadata', {
      enumerable: true,
      get: () => { throw new Error('opaque-metadata-secret'); },
    });
    const containedFailure = api.normalizeWorkflowInput(input({ workflowRef: hostileMetadata }));
    expect(containedFailure.ok).toBe(false);
    expect(containedFailure.value).toBeUndefined();
    expect(containedFailure.diagnostics).toContainEqual(expect.objectContaining({
      code: 'WORKFLOW_REF_INVALID',
      elementRef: expect.objectContaining({ path: '$.workflowRef' }),
    }));
    expect(JSON.stringify(containedFailure.diagnostics)).not.toContain('opaque-metadata-secret');
  });

  it('keys workflows from exactly the collision-safe scoped reference tuple (AC1)', () => {
    const workflowIdentityKey = requirePublicFunction<(reference: Row) => string>(
      'workflowIdentityKey',
    );
    const reference = workflowRef({
      namespace: 'tenant|west',
      projectScope: 'project]one',
      id: 'flow,alpha',
      metadata: { ignored: true },
    });

    expect(workflowIdentityKey(reference)).toBe(
      JSON.stringify(['tenant|west', 'project]one', 'flow,alpha']),
    );
    expect(workflowIdentityKey({ ...reference, metadata: { ignored: false } })).toBe(
      workflowIdentityKey(reference),
    );
    expect(workflowIdentityKey({ ...reference, namespace: 'tenant|east' })).not.toBe(
      workflowIdentityKey(reference),
    );
    expect(workflowIdentityKey({ ...reference, projectScope: 'project-two' })).not.toBe(
      workflowIdentityKey(reference),
    );
    expect(workflowIdentityKey({ ...reference, id: 'flow-beta' })).not.toBe(
      workflowIdentityKey(reference),
    );
    expect(workflowIdentityKey({ namespace: 'a|b', projectScope: 'c', id: 'd' })).not.toBe(
      workflowIdentityKey({ namespace: 'a', projectScope: 'b|c', id: 'd' }),
    );

    const first = api.normalizeWorkflowInput(input({ workflowRef: reference, revision: 'r1' }));
    const second = api.normalizeWorkflowInput(input({ workflowRef: reference, revision: 'r2' }));
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(workflowIdentityKey(first.value?.workflowRef as Row)).toBe(
      workflowIdentityKey(second.value?.workflowRef as Row),
    );

    const nonPlainReferences = [
      Object.assign([], reference),
      Object.assign(() => undefined, reference),
      Object.assign(new Date(0), reference),
      Object.assign(Object.create({ inherited: true }), reference),
    ];
    for (const nonPlain of nonPlainReferences) {
      expect(() => workflowIdentityKey(nonPlain as unknown as Row)).toThrow(TypeError);
    }
  });

  it('resolves only the first configured own non-empty string and reports its field (AC2)', () => {
    const resolveIdentityFromFields = requirePublicFunction<
      (record: object, fields: readonly string[]) => Readonly<Row>
    >('resolveIdentityFromFields');
    const reads: Record<string, number> = { empty: 0, invalid: 0, primary: 0, secondary: 0 };
    const record: Row = { untouched: { parentOwned: true } };
    for (const [field, value] of [
      ['empty', '   '],
      ['invalid', 42],
      ['primary', 'primary-id'],
      ['secondary', 'secondary-id'],
    ] as const) {
      Object.defineProperty(record, field, {
        enumerable: true,
        configurable: true,
        get: () => {
          reads[field] += 1;
          return value;
        },
      });
    }

    const selected = resolveIdentityFromFields(
      record,
      Object.freeze(['missing', 'empty', 'invalid', 'primary', 'secondary']),
    );
    expect(selected).toEqual({ ok: true, id: 'primary-id', field: 'primary' });
    expect(reads).toEqual({ empty: 1, invalid: 1, primary: 1, secondary: 0 });

    const reversed = resolveIdentityFromFields(record, ['secondary', 'primary']);
    expect(reversed).toEqual({ ok: true, id: 'secondary-id', field: 'secondary' });
    expect(reads).toEqual({ empty: 1, invalid: 1, primary: 1, secondary: 1 });
    expect(Object.isFrozen(record)).toBe(false);
    expect(record.untouched).toEqual({ parentOwned: true });
  });

  it('returns frozen safe neutral failures for invalid policies and unavailable fields (AC2)', () => {
    const resolveIdentityFromFields = requirePublicFunction<
      (record: object, fields: readonly string[]) => Readonly<Row>
    >('resolveIdentityFromFields');
    const inherited = Object.create({ inheritedId: 'must-not-be-read' }) as Row;
    const accessorReads = { count: 0 };
    const hostile: Row = { unrelated: 'customer-secret-payload' };
    Object.defineProperty(hostile, 'candidate', {
      enumerable: true,
      get: () => {
        accessorReads.count += 1;
        throw new Error('secret-accessor-message');
      },
    });

    const cases: readonly [Readonly<Row>, string][] = [
      [resolveIdentityFromFields({}, []), 'IDENTITY_FIELDS_INVALID'],
      [resolveIdentityFromFields({}, ['id', 'id']), 'IDENTITY_FIELDS_INVALID'],
      [resolveIdentityFromFields({}, ['']), 'IDENTITY_FIELDS_INVALID'],
      [resolveIdentityFromFields(inherited, ['inheritedId']), 'IDENTITY_NOT_FOUND'],
      [resolveIdentityFromFields({}, ['absent']), 'IDENTITY_NOT_FOUND'],
      [resolveIdentityFromFields(hostile, ['candidate']), 'IDENTITY_FIELD_READ_FAILED'],
    ];

    for (const [failure, code] of cases) {
      expect(failure).toMatchObject({ ok: false, code, fields: expect.any(Array) });
      expect(Object.isFrozen(failure), code).toBe(true);
      expect(Object.isFrozen(failure.fields), code).toBe(true);
      expect(JSON.stringify(failure), code).not.toMatch(
        /must-not-be-read|customer-secret-payload|secret-accessor-message/,
      );
    }
    expect(cases[3][0].fields).toEqual(['inheritedId']);
    expect(cases[4][0].fields).toEqual(['absent']);
    expect(cases[5][0]).toMatchObject({ field: 'candidate', fields: ['candidate'] });
    expect(accessorReads.count).toBe(1);

    const revoked = Proxy.revocable([] as string[], {});
    revoked.revoke();
    const revokedFailure = resolveIdentityFromFields(
      {},
      revoked.proxy as unknown as readonly string[],
    );
    expect(revokedFailure).toMatchObject({ ok: false, code: 'IDENTITY_FIELDS_INVALID' });

    let lengthReads = 0;
    const fixedLengthPolicy = new Proxy(['absent'], {
      get: (target, property, receiver) => {
        if (property === 'length') {
          lengthReads += 1;
          if (lengthReads > 1) throw new Error('length-read-twice');
        }
        return Reflect.get(target, property, receiver);
      },
    });
    expect(resolveIdentityFromFields({}, fixedLengthPolicy)).toMatchObject({
      ok: false,
      code: 'IDENTITY_NOT_FOUND',
      fields: ['absent'],
    });
    expect(lengthReads).toBe(1);

    let candidateReads = 0;
    const unboundedPolicy = new Proxy(['ignored'], {
      get: (target, property, receiver) => {
        if (property === 'length') return Number.MAX_SAFE_INTEGER;
        if (property === '0') candidateReads += 1;
        return Reflect.get(target, property, receiver);
      },
    });
    expect(resolveIdentityFromFields({}, unboundedPolicy)).toMatchObject({
      ok: false,
      code: 'IDENTITY_FIELDS_INVALID',
    });
    expect(candidateReads).toBe(0);
  });

  it('keeps ordered identity fallback opt-in during normalization (AC2)', () => {
    const resolveIdentityFromFields = requirePublicFunction<
      (record: object, fields: readonly string[]) => Readonly<Row>
    >('resolveIdentityFromFields');
    let keyReads = 0;
    const callerNode: Row = {
      ports: [],
      data: { id: 'opaque-payload-id' },
    };
    Object.defineProperty(callerNode, 'key', {
      enumerable: true,
      get: () => {
        keyReads += 1;
        return 'caller-selected-key';
      },
    });

    const selected = resolveIdentityFromFields(callerNode, ['key']);
    const selectedId = requireResolvedIdentity(selected, 'key');
    expect(keyReads).toBe(1);

    const raw = api.normalizeWorkflowInput(input({ nodes: [callerNode] }));
    expect(raw.ok).toBe(false);
    expect(raw.diagnostics).toContainEqual(expect.objectContaining({
      code: 'WORKFLOW_NODE_ID_REQUIRED',
      elementRef: expect.objectContaining({ path: '$.nodes[0].id' }),
    }));
    expect(keyReads).toBe(1);

    const explicitlyAdapted = api.normalizeWorkflowInput(input({
      nodes: [{ id: selectedId, ports: [], data: callerNode.data }],
    }));
    expect(explicitlyAdapted.ok).toBe(true);

  });

  it('scopes element addresses by workflow, instance, kind, and local identity (AC3)', () => {
    const elementIdentityKey = requirePublicFunction<(address: Row) => string>(
      'elementIdentityKey',
    );
    const base = {
      workflowRef: workflowRef(),
      instanceScope: 'designer-instance-a',
      kind: 'node',
      id: 'local|id',
    };
    const addresses = [
      elementIdentityKey(base),
      elementIdentityKey({ ...base, workflowRef: workflowRef({ id: 'workflow-b' }) }),
      elementIdentityKey({ ...base, workflowRef: workflowRef({ projectScope: 'project-b' }) }),
      elementIdentityKey({ ...base, instanceScope: 'designer-instance-b' }),
      elementIdentityKey({ ...base, kind: 'edge' }),
      elementIdentityKey({ ...base, kind: 'group' }),
      elementIdentityKey({ ...base, kind: 'port' }),
      elementIdentityKey({ ...base, kind: 'alias' }),
      elementIdentityKey({ ...base, kind: 'subflow' }),
    ];

    expect(addresses[0]).toBe(JSON.stringify([
      ['example.parent', 'project-a', 'workflow-a'],
      'designer-instance-a',
      'node',
      'local|id',
    ]));
    expect(new Set(addresses).size).toBe(addresses.length);
    expect(elementIdentityKey({
      ...base,
      workflowRef: { namespace: 'a|b', projectScope: 'c', id: 'd' },
      instanceScope: 'e|f',
    })).not.toBe(elementIdentityKey({
      ...base,
      workflowRef: { namespace: 'a', projectScope: 'b|c', id: 'd' },
      instanceScope: 'e',
      id: 'f|local|id',
    }));
    expect(() => elementIdentityKey({ ...base, instanceScope: '' })).toThrow();
    expect(() => elementIdentityKey({ ...base, instanceScope: '   ' })).toThrow();

    const nonPlainAddresses = [
      Object.assign([], base),
      Object.assign(() => undefined, base),
      Object.assign(new Date(0), base),
      Object.assign(Object.create({ inherited: true }), base),
    ];
    for (const nonPlain of nonPlainAddresses) {
      expect(() => elementIdentityKey(nonPlain as unknown as Row)).toThrow(TypeError);
    }

    let instanceReads = 0;
    const invalidWorkflowAddress: Row = {
      workflowRef: workflowRef({ namespace: '' }),
    };
    Object.defineProperty(invalidWorkflowAddress, 'instanceScope', {
      enumerable: true,
      get: () => {
        instanceReads += 1;
        throw new Error('instance-must-not-run');
      },
    });
    expect(() => elementIdentityKey(invalidWorkflowAddress)).toThrow(TypeError);
    expect(instanceReads).toBe(0);

    let kindReads = 0;
    let idReads = 0;
    const invalidInstanceAddress: Row = {
      workflowRef: workflowRef(),
      instanceScope: '',
    };
    Object.defineProperty(invalidInstanceAddress, 'kind', {
      enumerable: true,
      get: () => {
        kindReads += 1;
        throw new Error('kind-must-not-run');
      },
    });
    Object.defineProperty(invalidInstanceAddress, 'id', {
      enumerable: true,
      get: () => {
        idReads += 1;
        throw new Error('id-must-not-run');
      },
    });
    expect(() => elementIdentityKey(invalidInstanceAddress)).toThrow(TypeError);
    expect({ kindReads, idReads }).toEqual({ kindReads: 0, idReads: 0 });
  });

  it('keeps resolved collisions invalid and aliases explicit, ordered rename signals (AC2, AC3)', () => {
    const resolveIdentityFromFields = requirePublicFunction<
      (record: object, fields: readonly string[]) => Readonly<Row>
    >('resolveIdentityFromFields');
    const firstId = requireResolvedIdentity(
      resolveIdentityFromFields({ first: 'shared-id' }, ['first']),
      'first',
    );
    const secondId = requireResolvedIdentity(
      resolveIdentityFromFields({ second: 'shared-id' }, ['second']),
      'second',
    );
    const duplicate = api.normalizeWorkflowInput(input({
      nodes: [{ id: firstId, ports: [] }, { id: secondId, ports: [] }],
    }));
    expect(duplicate.ok).toBe(false);
    expect(duplicate.diagnostics).toContainEqual(expect.objectContaining({
      code: 'WORKFLOW_NODE_ID_DUPLICATE',
    }));

    const accepted = api.normalizeWorkflowInput(input({
      nodes: [{ id: 'node-a', ports: [] }, { id: 'node-b', ports: [] }],
      aliases: { 'legacy-b': 'node-b', 'legacy-a': 'node-a' },
    }));
    expect(accepted.ok).toBe(true);
    expect(Object.keys(accepted.value?.aliases as Row)).toEqual(['legacy-b', 'legacy-a']);

    const aliasCollision = api.normalizeWorkflowInput(input({
      nodes: [{ id: 'node-a', ports: [] }],
      aliases: { 'node-a': 'node-a' },
    }));
    expect(aliasCollision.diagnostics).toContainEqual(expect.objectContaining({
      code: 'WORKFLOW_ALIAS_AMBIGUOUS',
    }));
    const missingTarget = api.normalizeWorkflowInput(input({
      nodes: [{ id: 'node-a', ports: [] }],
      aliases: { legacy: 'missing' },
    }));
    expect(missingTarget.diagnostics).toContainEqual(expect.objectContaining({
      code: 'WORKFLOW_ALIAS_TARGET_MISSING',
    }));
  });

  it('freezes opaque workflow metadata while excluding all presentation inputs from identity (AC1–AC3)', () => {
    const workflowIdentityKey = requirePublicFunction<(reference: Row) => string>(
      'workflowIdentityKey',
    );
    const elementIdentityKey = requirePublicFunction<(address: Row) => string>(
      'elementIdentityKey',
    );
    const firstReference = workflowRef({
      opaque: { nested: ['first'] },
      label: 'display one',
      visualKind: 'card',
    });
    const secondReference = workflowRef({
      visualKind: 'diamond',
      label: 'display two',
      opaque: { nested: ['second'] },
    });
    const normalized = api.normalizeWorkflowInput(input({
      workflowRef: firstReference,
      revision: 'revision-a',
    }));
    expect(normalized.ok).toBe(true);
    const copiedReference = normalized.value?.workflowRef as Row;
    expect(copiedReference).toEqual(firstReference);
    expect(copiedReference).not.toBe(firstReference);
    expect(Object.isFrozen(copiedReference)).toBe(true);
    expect(Object.isFrozen(copiedReference.opaque)).toBe(true);
    expect(Object.isFrozen((copiedReference.opaque as Row).nested)).toBe(true);
    expect(workflowIdentityKey(firstReference)).toBe(workflowIdentityKey(secondReference));

    const canonical = elementIdentityKey({
      workflowRef: firstReference,
      instanceScope: 'instance-a',
      kind: 'node',
      id: 'node-a',
    });
    expect(elementIdentityKey({
      workflowRef: secondReference,
      instanceScope: 'instance-a',
      kind: 'node',
      id: 'node-a',
      revision: 'revision-b',
      label: 'different label',
      visualKind: 'different visual kind',
      payload: { parentOwned: true },
      arrayPosition: 999,
    })).toBe(canonical);
  });
});
