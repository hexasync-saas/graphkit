import {
  WORKFLOW_INPUT_SCHEMA_VERSION,
  type JsonObject,
  type JsonValue,
  type NormalizedWorkflow,
  type SafeWorkflowDiagnostic,
  type WorkflowEdge,
  type WorkflowElementKind,
  type WorkflowElementRef,
  type WorkflowEndpoint,
  type WorkflowGroup,
  type WorkflowInput,
  type WorkflowInputDiagnostic,
  type WorkflowInputDiagnosticSeverity,
  type WorkflowNode,
  type WorkflowNormalizationDiagnostic,
  type WorkflowNormalizationDiagnosticCode,
  type WorkflowNormalizationOptions,
  type WorkflowNormalizationResult,
  type WorkflowPort,
  type WorkflowRef,
  type WorkflowRegistryRef,
  type WorkflowRequiredRegistryReference,
  type WorkflowRevision,
  type WorkflowSourceRef,
  type WorkflowSubflow,
} from './contracts.js';

type Row = Record<string, unknown>;
type EndpointRole = 'source' | 'target';
type IdentityKind = 'node' | 'edge' | 'group' | 'subflow' | 'port';

interface IdentityClaim {
  readonly kind: IdentityKind;
  readonly path: string;
}

interface EndpointOwner {
  readonly kind: 'node' | 'group' | 'subflow';
  readonly path: string;
  readonly ports: ReadonlyMap<string, readonly PortClaim[]>;
}

interface PortClaim {
  readonly direction: unknown;
  readonly path: string;
}

interface PortsResult {
  readonly normalized: readonly WorkflowPort[];
  readonly claims: ReadonlyMap<string, readonly PortClaim[]>;
}

interface ParentClaim {
  readonly childId: string;
  readonly parentId: string;
  readonly childKind: 'node' | 'group' | 'subflow';
  readonly path: string;
}

interface MembershipClaim {
  readonly childId: string;
  readonly parentId: string;
  readonly ownerId: string;
  readonly path: string;
}

interface NormalizationState {
  readonly diagnostics: WorkflowNormalizationDiagnostic[];
  readonly identities: Map<string, IdentityClaim>;
  readonly owners: Map<string, EndpointOwner[]>;
  readonly nodes: WorkflowNode[];
  readonly edges: WorkflowEdge[];
  readonly groups: WorkflowGroup[];
  readonly subflows: WorkflowSubflow[];
  readonly subflowIds: Set<string>;
  readonly declaredParents: ParentClaim[];
  readonly membershipParents: Map<string, MembershipClaim[]>;
}

const hasOwn = (row: Row, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(row, key);

const isRow = (value: unknown): value is Row => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};

const ownValue = (row: Row, key: string): unknown => hasOwn(row, key) ? row[key] : undefined;

const hasOwnIndex = (values: readonly unknown[], index: number): boolean =>
  Object.prototype.hasOwnProperty.call(values, index);

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

const diagnostic = (
  code: WorkflowNormalizationDiagnosticCode,
  message: string,
  kind: WorkflowElementKind,
  path: string,
  id?: string,
  sourceRef?: WorkflowSourceRef,
): WorkflowNormalizationDiagnostic => Object.freeze({
  code,
  severity: 'error',
  phase: 'input',
  recoverable: false,
  message,
  safeMessage: message,
  elementRef: Object.freeze({ kind, path, ...(id === undefined ? {} : { id }) }),
  ...(sourceRef === undefined ? {} : { sourceRef: Object.freeze(sourceRef) }),
});

const failure = (
  diagnostics: readonly WorkflowNormalizationDiagnostic[],
): WorkflowNormalizationResult => Object.freeze({
  ok: false,
  diagnostics: Object.freeze([...diagnostics]),
});

const fail = (
  code: WorkflowNormalizationDiagnosticCode,
  message: string,
  kind: WorkflowElementKind,
  path: string,
): WorkflowNormalizationResult => failure([diagnostic(code, message, kind, path)]);

const isDense = (values: readonly unknown[]): boolean => {
  for (let index = 0; index < values.length; index += 1) {
    if (!hasOwnIndex(values, index)) return false;
  }
  return true;
};

const isJsonIdentityRecord = (value: unknown): value is JsonObject => {
  if (!isRow(value)) return false;
  const pending: Array<{ readonly value: unknown; readonly exit: boolean }> = [
    { value, exit: false },
  ];
  const active = new Set<object>();
  const completed = new Set<object>();
  while (pending.length > 0) {
    const frame = pending.pop();
    if (frame === undefined) continue;
    const current = frame.value;
    if (current === null || typeof current === 'string' || typeof current === 'boolean') continue;
    if (typeof current === 'number') {
      if (!Number.isFinite(current)) return false;
      continue;
    }
    if (current === undefined) return false;
    if (typeof current !== 'object') return false;
    if (frame.exit) {
      active.delete(current);
      completed.add(current);
      continue;
    }
    if (completed.has(current)) continue;
    if (active.has(current)) return false;
    active.add(current);
    pending.push({ value: current, exit: true });
    if (Array.isArray(current)) {
      if (!isDense(current)) return false;
      for (let index = current.length - 1; index >= 0; index -= 1) {
        pending.push({ value: current[index], exit: false });
      }
      continue;
    }
    if (!isRow(current)) return false;
    const ownKeys = Reflect.ownKeys(current);
    if (ownKeys.some(key => typeof key !== 'string')) return false;
    const keys = ownKeys as string[];
    for (let index = keys.length - 1; index >= 0; index -= 1) {
      pending.push({ value: (current as Row)[keys[index]], exit: false });
    }
  }
  return true;
};

type MutableJsonContainer = JsonValue[] | Record<string, JsonValue>;

type WorkflowRefCoordinate = 'namespace' | 'projectScope' | 'id';

interface WorkflowRefSnapshot {
  readonly value?: WorkflowRef;
  readonly invalidCoordinate?: WorkflowRefCoordinate;
}

const copyAndFreezeWorkflowRef = (source: unknown): WorkflowRefSnapshot => {
  try {
    if (!isRow(source)) return {};
    const capturedCoordinates = new Map<string, JsonValue>();
    for (const coordinate of ['namespace', 'projectScope', 'id'] as const) {
      let coordinateValue: unknown;
      try {
        if (!hasOwn(source, coordinate)) return { invalidCoordinate: coordinate };
        coordinateValue = source[coordinate];
      } catch {
        return { invalidCoordinate: coordinate };
      }
      if (!isNonEmptyString(coordinateValue)) return { invalidCoordinate: coordinate };
      capturedCoordinates.set(coordinate, coordinateValue);
    }
    const snapshot = copyAndFreezeJsonValue(source, capturedCoordinates);
    return snapshot.valid ? { value: snapshot.value as WorkflowRef } : {};
  } catch {
    return {};
  }
};

type JsonSnapshotResult =
  | Readonly<{ readonly valid: true; readonly value: JsonValue }>
  | Readonly<{ readonly valid: false }>;

// Reference snapshots reuse their captured coordinates and retain non-enumerable identity
// fields; diagnostic details reject hidden fields. Both finish with the same JSON/cycle check.
const copyAndFreezeJsonValue = (
  source: unknown,
  capturedRootValues?: ReadonlyMap<string, JsonValue>,
): JsonSnapshotResult => {
  try {
    if (source === null || typeof source === 'string' || typeof source === 'boolean') {
      return { valid: true, value: source };
    }
    if (typeof source === 'number') {
      return Number.isFinite(source)
        ? { valid: true, value: source }
        : { valid: false };
    }
    if (typeof source !== 'object' || (!Array.isArray(source) && !isRow(source))) {
      return { valid: false };
    }

    const root: MutableJsonContainer = Array.isArray(source) ? [] : {};
    const copies = new WeakMap<object, MutableJsonContainer>([[source, root]]);
    const active = capturedRootValues === undefined ? new Set<object>() : undefined;
    const owned: MutableJsonContainer[] = [root];
    let valid = true;
    const pending: Array<
      | Readonly<{ readonly source: Row | readonly unknown[]; readonly target: MutableJsonContainer }>
      | Readonly<{ readonly exit: object }>
    > = [{ source, target: root }];

    const copyValue = (value: unknown): JsonValue => {
      if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
      if (typeof value === 'number' && Number.isFinite(value)) return value;
      if (typeof value !== 'object' || (!Array.isArray(value) && !isRow(value))) {
        valid = false;
        return null;
      }
      if (active?.has(value)) {
        valid = false;
        return null;
      }
      const previous = copies.get(value);
      if (previous !== undefined) return previous;
      const target: MutableJsonContainer = Array.isArray(value) ? [] : {};
      copies.set(value, target);
      owned.push(target);
      pending.push({ source: value, target });
      return target;
    };

    while (pending.length > 0 && valid) {
      const frame = pending.pop();
      if (frame === undefined) continue;
      if ('exit' in frame) {
        active?.delete(frame.exit);
        continue;
      }
      if (active?.has(frame.source)) {
        valid = false;
        break;
      }
      if (active !== undefined) {
        active.add(frame.source);
        pending.push({ exit: frame.source });
      }
      if (Array.isArray(frame.source)) {
        if (!isDense(frame.source)) {
          valid = false;
          break;
        }
        const target = frame.target as JsonValue[];
        target.length = frame.source.length;
        for (let index = 0; index < frame.source.length; index += 1) {
          target[index] = copyValue(frame.source[index]);
          if (!valid) break;
        }
        continue;
      }
      const keys = Reflect.ownKeys(frame.source);
      if (capturedRootValues === undefined && keys.some(key => typeof key !== 'string'
        || !Object.prototype.propertyIsEnumerable.call(frame.source, key))) {
        valid = false;
        break;
      }
      const target = frame.target as Record<string, JsonValue>;
      const sourceRow = frame.source as Row;
      for (const key of keys) {
        if (typeof key !== 'string') {
          valid = false;
          break;
        }
        const enumerable = capturedRootValues === undefined
          || Object.prototype.propertyIsEnumerable.call(sourceRow, key);
        const value = sourceRow === source && capturedRootValues?.has(key)
          ? capturedRootValues.get(key) as JsonValue
          : copyValue(sourceRow[key]);
        if (!valid) break;
        Object.defineProperty(target, key, {
          configurable: true,
          enumerable,
          value,
          writable: true,
        });
      }
    }

    if (!valid || !isJsonIdentityRecord(capturedRootValues === undefined ? { value: root } : root)) {
      return { valid: false };
    }
    for (let index = owned.length - 1; index >= 0; index -= 1) Object.freeze(owned[index]);
    return { valid: true, value: root };
  } catch {
    return { valid: false };
  }
};

const validateOptionalText = (
  row: Row,
  key: 'kind' | 'title' | 'label',
  elementKind: WorkflowElementKind,
  path: string,
  id: string | undefined,
  diagnostics: WorkflowNormalizationDiagnostic[],
): void => {
  const value = ownValue(row, key);
  validateOptionalTextValue(value, key, elementKind, path, id, diagnostics);
};

const validateOptionalTextValue = (
  value: unknown,
  key: 'kind' | 'title' | 'label',
  elementKind: WorkflowElementKind,
  path: string,
  id: string | undefined,
  diagnostics: WorkflowNormalizationDiagnostic[],
): void => {
  if (value !== undefined && typeof value !== 'string') {
    diagnostics.push(diagnostic(
      key === 'kind' ? 'WORKFLOW_KIND_INVALID' : 'WORKFLOW_TEXT_INVALID',
      `The optional ${key} field must be a string.`,
      elementKind,
      `${path}.${key}`,
      id,
    ));
  }
};

const registerIdentity = (
  state: NormalizationState,
  id: string,
  kind: IdentityKind,
  path: string,
): void => {
  const previous = state.identities.get(id);
  if (previous === undefined) {
    state.identities.set(id, { kind, path });
    return;
  }
  const sameKindCode: Partial<Record<IdentityKind, WorkflowNormalizationDiagnosticCode>> = {
    node: 'WORKFLOW_NODE_ID_DUPLICATE',
    edge: 'WORKFLOW_EDGE_ID_DUPLICATE',
    group: 'WORKFLOW_GROUP_ID_DUPLICATE',
    subflow: 'WORKFLOW_SUBFLOW_ID_DUPLICATE',
    port: 'WORKFLOW_PORT_ID_DUPLICATE',
  };
  state.diagnostics.push(diagnostic(
    previous.kind === kind ? sameKindCode[kind] ?? 'WORKFLOW_ELEMENT_ID_COLLISION' : 'WORKFLOW_ELEMENT_ID_COLLISION',
    previous.kind === kind
      ? `Each ${kind} identity must be unique.`
      : 'Element identities must be unique across nodes, edges, groups, subflows, and ports.',
    kind,
    path,
    id,
  ));
};

const normalizePorts = (
  owner: Row,
  ownerKind: 'node' | 'group' | 'subflow',
  ownerId: string | undefined,
  path: string,
  state: NormalizationState,
): PortsResult => {
  const rawPorts = ownValue(owner, 'ports');
  /**
   * ⛔ "WHEN SUPPLIED" NOW MEANS WHEN SUPPLIED.
   *
   * This branch had no `undefined` short-circuit, so an element with NO `ports` key — ordinary input,
   * and the overwhelming majority of real nodes — was reported as WORKFLOW_PORTS_INVALID carrying this
   * very message. Its three siblings (`normalizeGroups`, `normalizeSubflows`, the input-diagnostics
   * reader) all short-circuit on `undefined` with the identically worded message; only this one did
   * not. The contradiction was blessed by a fixture whose node is literally `{ id: 'node-a' }`, which is
   * also why every other fixture in that suite writes a redundant `ports: []` on every element.
   */
  if (rawPorts === undefined) return { normalized: [], claims: new Map() };
  if (!Array.isArray(rawPorts)) {
    state.diagnostics.push(diagnostic(
      'WORKFLOW_PORTS_INVALID',
      'Ports must be a dense array when supplied.',
      ownerKind,
      `${path}.ports`,
      ownerId,
    ));
    return { normalized: [], claims: new Map() };
  }
  const ports: WorkflowPort[] = [];
  const claims = new Map<string, PortClaim[]>();
  for (let index = 0; index < rawPorts.length; index += 1) {
    const portPath = `${path}.ports[${index}]`;
    if (!hasOwnIndex(rawPorts, index)) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_COLLECTION_SLOT_MISSING',
        'Structural arrays must not contain sparse slots.',
        'port',
        portPath,
      ));
      continue;
    }
    const rawPort = rawPorts[index];
    if (!isRow(rawPort)) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_PORT_INVALID',
        'Each port must be an object.',
        'port',
        portPath,
      ));
      continue;
    }
    const rawId = ownValue(rawPort, 'id');
    const id = isNonEmptyString(rawId) ? rawId : undefined;
    if (id === undefined) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_PORT_ID_REQUIRED',
        'Each port requires a non-empty string identity.',
        'port',
        `${portPath}.id`,
      ));
    } else {
      registerIdentity(state, id, 'port', portPath);
    }
    const direction = ownValue(rawPort, 'direction');
    if (id !== undefined) {
      const portClaims = claims.get(id) ?? [];
      portClaims.push({ direction, path: portPath });
      claims.set(id, portClaims);
    }
    if (direction !== 'input' && direction !== 'output') {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_PORT_DIRECTION_INVALID',
        'A port direction must be input or output.',
        'port',
        `${portPath}.direction`,
        id,
      ));
    }
    validateOptionalText(rawPort, 'kind', 'port', portPath, id, state.diagnostics);
    validateOptionalText(rawPort, 'label', 'port', portPath, id, state.diagnostics);
    if (id !== undefined && (direction === 'input' || direction === 'output')) {
      ports.push({
        id,
        direction,
        ...(typeof ownValue(rawPort, 'kind') === 'string' ? { kind: rawPort.kind as string } : {}),
        ...(typeof ownValue(rawPort, 'label') === 'string' ? { label: rawPort.label as string } : {}),
        ...(hasOwn(rawPort, 'data') ? { data: rawPort.data } : {}),
      });
    }
  }
  return { normalized: ports, claims };
};

const normalizeNodes = (rawNodes: unknown, state: NormalizationState): void => {
  if (!Array.isArray(rawNodes)) {
    state.diagnostics.push(diagnostic(
      'WORKFLOW_NODES_INVALID',
      'Nodes must be a dense array.',
      'workflow',
      '$.nodes',
    ));
    return;
  }
  for (let index = 0; index < rawNodes.length; index += 1) {
    const path = `$.nodes[${index}]`;
    if (!hasOwnIndex(rawNodes, index)) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_COLLECTION_SLOT_MISSING',
        'Structural arrays must not contain sparse slots.',
        'node',
        path,
      ));
      continue;
    }
    const rawNode = rawNodes[index];
    if (!isRow(rawNode)) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_NODE_INVALID',
        'Each node must be an object.',
        'node',
        path,
      ));
      continue;
    }
    const rawId = ownValue(rawNode, 'id');
    const id = isNonEmptyString(rawId) ? rawId : undefined;
    if (id === undefined) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_NODE_ID_REQUIRED',
        'Each node requires a non-empty string identity.',
        'node',
        `${path}.id`,
      ));
    } else {
      registerIdentity(state, id, 'node', path);
    }
    validateOptionalText(rawNode, 'kind', 'node', path, id, state.diagnostics);
    validateOptionalText(rawNode, 'title', 'node', path, id, state.diagnostics);
    validateOptionalText(rawNode, 'label', 'node', path, id, state.diagnostics);
    const parentId = ownValue(rawNode, 'parentId');
    if (parentId !== undefined && !isNonEmptyString(parentId)) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_PARENT_ID_INVALID',
        'A parent identity must be a non-empty string.',
        'node',
        `${path}.parentId`,
        id,
      ));
    }
    const ports = normalizePorts(rawNode, 'node', id, path, state);
    if (id !== undefined) {
      state.nodes.push({
        id,
        ...(typeof ownValue(rawNode, 'kind') === 'string' ? { kind: rawNode.kind as string } : {}),
        ...(typeof ownValue(rawNode, 'title') === 'string' ? { title: rawNode.title as string } : {}),
        ...(typeof ownValue(rawNode, 'label') === 'string' ? { label: rawNode.label as string } : {}),
        ...(isNonEmptyString(parentId) ? { parentId } : {}),
        ports: ports.normalized,
        ...(hasOwn(rawNode, 'data') ? { data: rawNode.data } : {}),
        ...(hasOwn(rawNode, 'presentation') ? { presentation: rawNode.presentation } : {}),
      });
      const owners = state.owners.get(id) ?? [];
      owners.push({ kind: 'node', path, ports: ports.claims });
      state.owners.set(id, owners);
      if (isNonEmptyString(parentId)) {
        state.declaredParents.push({
          childId: id,
          parentId,
          childKind: 'node',
          path: `${path}.parentId`,
        });
      }
    }
  }
};

const normalizeGroups = (rawGroups: unknown, state: NormalizationState): void => {
  if (rawGroups === undefined) return;
  if (!Array.isArray(rawGroups)) {
    state.diagnostics.push(diagnostic(
      'WORKFLOW_GROUPS_INVALID',
      'Groups must be a dense array when supplied.',
      'workflow',
      '$.groups',
    ));
    return;
  }
  for (let index = 0; index < rawGroups.length; index += 1) {
    const path = `$.groups[${index}]`;
    if (!hasOwnIndex(rawGroups, index)) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_COLLECTION_SLOT_MISSING',
        'Structural arrays must not contain sparse slots.',
        'group',
        path,
      ));
      continue;
    }
    const rawGroup = rawGroups[index];
    if (!isRow(rawGroup)) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_GROUP_INVALID',
        'Each group must be an object.',
        'group',
        path,
      ));
      continue;
    }
    const rawId = ownValue(rawGroup, 'id');
    const id = isNonEmptyString(rawId) ? rawId : undefined;
    if (id === undefined) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_GROUP_ID_REQUIRED',
        'Each group requires a non-empty string identity.',
        'group',
        `${path}.id`,
      ));
    } else {
      registerIdentity(state, id, 'group', path);
    }
    validateOptionalText(rawGroup, 'kind', 'group', path, id, state.diagnostics);
    validateOptionalText(rawGroup, 'title', 'group', path, id, state.diagnostics);
    validateOptionalText(rawGroup, 'label', 'group', path, id, state.diagnostics);
    const parentId = ownValue(rawGroup, 'parentId');
    if (parentId !== undefined && !isNonEmptyString(parentId)) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_PARENT_ID_INVALID',
        'A parent identity must be a non-empty string.',
        'group',
        `${path}.parentId`,
        id,
      ));
    }
    const rawMembers = ownValue(rawGroup, 'memberIds');
    const memberIds: string[] = [];
    const memberPaths = new Map<string, string>();
    if (!Array.isArray(rawMembers)) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_GROUP_MEMBERS_INVALID',
        'Group member identities must be a dense array.',
        'group',
        `${path}.memberIds`,
        id,
      ));
    } else if (Array.isArray(rawMembers)) {
      const seenMembers = new Set<string>();
      for (let memberIndex = 0; memberIndex < rawMembers.length; memberIndex += 1) {
        const memberPath = `${path}.memberIds[${memberIndex}]`;
        if (!hasOwnIndex(rawMembers, memberIndex)) {
          state.diagnostics.push(diagnostic(
            'WORKFLOW_COLLECTION_SLOT_MISSING',
            'Structural arrays must not contain sparse slots.',
            'group',
            memberPath,
            id,
          ));
          continue;
        }
        const memberId = rawMembers[memberIndex];
        if (!isNonEmptyString(memberId) || seenMembers.has(memberId)) {
          state.diagnostics.push(diagnostic(
            'WORKFLOW_GROUP_MEMBER_INVALID',
            'Each group member must be a unique non-empty identity.',
            'group',
            memberPath,
            id,
          ));
          continue;
        }
        seenMembers.add(memberId);
        memberIds.push(memberId);
        memberPaths.set(memberId, memberPath);
      }
    }
    let hasChildWorkflowRef = false;
    let childWorkflowRefReadFailed = false;
    let rawChildWorkflowRef: unknown;
    try {
      hasChildWorkflowRef = hasOwn(rawGroup, 'childWorkflowRef');
      if (hasChildWorkflowRef) rawChildWorkflowRef = rawGroup.childWorkflowRef;
    } catch {
      hasChildWorkflowRef = true;
      childWorkflowRefReadFailed = true;
    }
    const childWorkflowRefSnapshot = !hasChildWorkflowRef
      ? undefined
      : childWorkflowRefReadFailed
        ? {}
        : copyAndFreezeWorkflowRef(rawChildWorkflowRef);
    const childWorkflowRef = childWorkflowRefSnapshot?.value;
    if (childWorkflowRefSnapshot !== undefined && childWorkflowRef === undefined) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_REF_INVALID',
        'A child workflow reference must be JSON-safe and contain non-empty namespace, projectScope, and id coordinates.',
        'group',
        `${path}.childWorkflowRef${childWorkflowRefSnapshot.invalidCoordinate === undefined
          ? ''
          : `.${childWorkflowRefSnapshot.invalidCoordinate}`}`,
        id,
      ));
    }
    const ports = normalizePorts(rawGroup, 'group', id, path, state);
    if (id !== undefined) {
      state.groups.push({
        id,
        ...(typeof ownValue(rawGroup, 'kind') === 'string' ? { kind: rawGroup.kind as string } : {}),
        ...(typeof ownValue(rawGroup, 'title') === 'string' ? { title: rawGroup.title as string } : {}),
        ...(typeof ownValue(rawGroup, 'label') === 'string' ? { label: rawGroup.label as string } : {}),
        ...(isNonEmptyString(parentId) ? { parentId } : {}),
        memberIds,
        ports: ports.normalized,
        ...(childWorkflowRef === undefined ? {} : { childWorkflowRef }),
        ...(hasOwn(rawGroup, 'data') ? { data: rawGroup.data } : {}),
        ...(hasOwn(rawGroup, 'presentation') ? { presentation: rawGroup.presentation } : {}),
      });
      const owners = state.owners.get(id) ?? [];
      owners.push({ kind: 'group', path, ports: ports.claims });
      state.owners.set(id, owners);
      if (isNonEmptyString(parentId)) {
        state.declaredParents.push({
          childId: id,
          parentId,
          childKind: 'group',
          path: `${path}.parentId`,
        });
      }
      for (const memberId of memberIds) {
        const memberships = state.membershipParents.get(memberId) ?? [];
        memberships.push({
          childId: memberId,
          parentId: id,
          ownerId: id,
          path: memberPaths.get(memberId) ?? `${path}.memberIds`,
        });
        state.membershipParents.set(memberId, memberships);
      }
    }
  }
};

const normalizeSubflows = (rawSubflows: unknown, state: NormalizationState): void => {
  if (rawSubflows === undefined) return;
  if (!Array.isArray(rawSubflows)) {
    state.diagnostics.push(diagnostic(
      'WORKFLOW_SUBFLOWS_INVALID',
      'Subflows must be a dense array when supplied.',
      'workflow',
      '$.subflows',
    ));
    return;
  }
  for (let index = 0; index < rawSubflows.length; index += 1) {
    const path = `$.subflows[${index}]`;
    if (!hasOwnIndex(rawSubflows, index)) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_COLLECTION_SLOT_MISSING',
        'Structural arrays must not contain sparse slots.',
        'subflow',
        path,
      ));
      continue;
    }
    const rawSubflow = rawSubflows[index];
    if (!isRow(rawSubflow)) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_SUBFLOW_INVALID',
        'Each subflow must be an object.',
        'subflow',
        path,
      ));
      continue;
    }
    const rawId = ownValue(rawSubflow, 'id');
    const kind = ownValue(rawSubflow, 'kind');
    const title = ownValue(rawSubflow, 'title');
    const label = ownValue(rawSubflow, 'label');
    const parentId = ownValue(rawSubflow, 'parentId');
    const id = isNonEmptyString(rawId) ? rawId : undefined;
    if (id === undefined) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_SUBFLOW_ID_REQUIRED',
        'Each subflow requires a non-empty string identity.',
        'subflow',
        `${path}.id`,
      ));
    } else {
      registerIdentity(state, id, 'subflow', path);
      state.subflowIds.add(id);
    }
    validateOptionalTextValue(kind, 'kind', 'subflow', path, id, state.diagnostics);
    validateOptionalTextValue(title, 'title', 'subflow', path, id, state.diagnostics);
    validateOptionalTextValue(label, 'label', 'subflow', path, id, state.diagnostics);
    if (parentId !== undefined && !isNonEmptyString(parentId)) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_PARENT_ID_INVALID',
        'A parent identity must be a non-empty string.',
        'subflow',
        `${path}.parentId`,
        id,
      ));
    }
    let childWorkflowRefReadFailed = false;
    let rawChildWorkflowRef: unknown;
    try {
      rawChildWorkflowRef = ownValue(rawSubflow, 'childWorkflowRef');
    } catch {
      childWorkflowRefReadFailed = true;
    }
    const childWorkflowRefSnapshot = childWorkflowRefReadFailed
      ? {}
      : copyAndFreezeWorkflowRef(rawChildWorkflowRef);
    const childWorkflowRef = childWorkflowRefSnapshot.value;
    if (childWorkflowRef === undefined) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_REF_INVALID',
        'A subflow child workflow reference must be JSON-safe and contain non-empty namespace, projectScope, and id coordinates.',
        'subflow',
        `${path}.childWorkflowRef${childWorkflowRefSnapshot.invalidCoordinate === undefined
          ? ''
          : `.${childWorkflowRefSnapshot.invalidCoordinate}`}`,
        id,
      ));
    }
    const ports = normalizePorts(rawSubflow, 'subflow', id, path, state);
    if (id !== undefined) {
      const owners = state.owners.get(id) ?? [];
      owners.push({ kind: 'subflow', path, ports: ports.claims });
      state.owners.set(id, owners);
      if (isNonEmptyString(parentId)) {
        state.declaredParents.push({
          childId: id,
          parentId,
          childKind: 'subflow',
          path: `${path}.parentId`,
        });
      }
    }
    if (id !== undefined && childWorkflowRef !== undefined) {
      const hasData = hasOwn(rawSubflow, 'data');
      const data = hasData ? rawSubflow.data : undefined;
      const hasPresentation = hasOwn(rawSubflow, 'presentation');
      const presentation = hasPresentation ? rawSubflow.presentation : undefined;
      state.subflows.push({
        id,
        ...(typeof kind === 'string' ? { kind } : {}),
        ...(typeof title === 'string' ? { title } : {}),
        ...(typeof label === 'string' ? { label } : {}),
        ...(isNonEmptyString(parentId) ? { parentId } : {}),
        childWorkflowRef,
        ports: ports.normalized,
        ...(hasData ? { data } : {}),
        ...(hasPresentation ? { presentation } : {}),
      });
    }
  }
};

const endpointCode = (
  role: EndpointRole,
  suffix: 'INVALID' | 'MISSING' | 'PORT_MISSING' | 'PORT_INVALID',
): WorkflowNormalizationDiagnosticCode =>
  `WORKFLOW_EDGE_${role.toUpperCase()}_${suffix}` as WorkflowNormalizationDiagnosticCode;

const normalizeEndpoint = (
  value: unknown,
  role: EndpointRole,
  path: string,
  edgeId: string | undefined,
  state: NormalizationState,
): WorkflowEndpoint | undefined => {
  if (!isRow(value)) {
    state.diagnostics.push(diagnostic(
      endpointCode(role, 'INVALID'),
      'An edge endpoint must identify exactly one node, group, or subflow and one port.',
      'edge',
      path,
      edgeId,
    ));
    return undefined;
  }
  const hasNode = hasOwn(value, 'nodeId');
  const hasGroup = hasOwn(value, 'groupId');
  const hasSubflow = hasOwn(value, 'subflowId');
  if (Number(hasNode) + Number(hasGroup) + Number(hasSubflow) !== 1) {
    state.diagnostics.push(diagnostic(
      endpointCode(role, 'INVALID'),
      'An edge endpoint must identify exactly one node, group, or subflow.',
      'edge',
      path,
      edgeId,
    ));
    return undefined;
  }
  const ownerField = hasNode ? 'nodeId' : hasGroup ? 'groupId' : 'subflowId';
  const ownerId = value[ownerField];
  if (!isNonEmptyString(ownerId)) {
    state.diagnostics.push(diagnostic(
      endpointCode(role, 'INVALID'),
      'An edge endpoint owner identity must be a non-empty string.',
      'edge',
      `${path}.${ownerField}`,
      edgeId,
    ));
    return undefined;
  }
  const ownerClaims = state.owners.get(ownerId) ?? [];
  const expectedKind = hasNode ? 'node' : hasGroup ? 'group' : 'subflow';
  if (ownerClaims.length === 0
    || (ownerClaims.length === 1 && ownerClaims[0].kind !== expectedKind)) {
    state.diagnostics.push(diagnostic(
      endpointCode(role, 'MISSING'),
      'The edge endpoint refers to an unavailable node, group, or subflow.',
      'edge',
      `${path}.${ownerField}`,
      edgeId,
    ));
    return undefined;
  }
  if (ownerClaims.length !== 1 || ownerClaims[0].kind !== expectedKind) {
    state.diagnostics.push(diagnostic(
      endpointCode(role, 'INVALID'),
      'The edge endpoint owner identity is ambiguous.',
      'edge',
      `${path}.${ownerField}`,
      edgeId,
    ));
    return undefined;
  }
  const owner = ownerClaims[0];
  const portId = ownValue(value, 'portId');
  if (!isNonEmptyString(portId)) {
    state.diagnostics.push(diagnostic(
      endpointCode(role, 'PORT_MISSING'),
      'The edge endpoint requires a non-empty port identity.',
      'edge',
      `${path}.portId`,
      edgeId,
    ));
    return undefined;
  }
  const portClaims = owner.ports.get(portId);
  if (portClaims === undefined) {
    state.diagnostics.push(diagnostic(
      endpointCode(role, 'PORT_MISSING'),
      'The edge endpoint port does not belong to its node, group, or subflow.',
      'edge',
      `${path}.portId`,
      edgeId,
    ));
    return undefined;
  }
  if (portClaims.length !== 1) {
    state.diagnostics.push(diagnostic(
      endpointCode(role, 'PORT_INVALID'),
      'The edge endpoint port identity is ambiguous.',
      'edge',
      `${path}.portId`,
      edgeId,
    ));
    return undefined;
  }
  const requiredDirection = role === 'source' ? 'output' : 'input';
  if (portClaims[0].direction !== requiredDirection) {
    state.diagnostics.push(diagnostic(
      endpointCode(role, 'PORT_INVALID'),
      `An edge ${role} must use an ${requiredDirection} port.`,
      'edge',
      `${path}.portId`,
      edgeId,
    ));
    return undefined;
  }
  if (hasNode) return { nodeId: ownerId, portId };
  if (hasGroup) return { groupId: ownerId, portId };
  return { subflowId: ownerId, portId };
};

const normalizeEdges = (rawEdges: unknown, state: NormalizationState): void => {
  if (!Array.isArray(rawEdges)) {
    state.diagnostics.push(diagnostic(
      'WORKFLOW_EDGES_INVALID',
      'Edges must be a dense array.',
      'workflow',
      '$.edges',
    ));
    return;
  }
  for (let index = 0; index < rawEdges.length; index += 1) {
    const path = `$.edges[${index}]`;
    if (!hasOwnIndex(rawEdges, index)) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_COLLECTION_SLOT_MISSING',
        'Structural arrays must not contain sparse slots.',
        'edge',
        path,
      ));
      continue;
    }
    const rawEdge = rawEdges[index];
    if (!isRow(rawEdge)) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_EDGE_INVALID',
        'Each edge must be an object.',
        'edge',
        path,
      ));
      continue;
    }
    const rawId = ownValue(rawEdge, 'id');
    const id = isNonEmptyString(rawId) ? rawId : undefined;
    if (id === undefined) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_EDGE_ID_REQUIRED',
        'Each edge requires a non-empty string identity.',
        'edge',
        `${path}.id`,
      ));
    } else {
      registerIdentity(state, id, 'edge', path);
    }
    validateOptionalText(rawEdge, 'kind', 'edge', path, id, state.diagnostics);
    validateOptionalText(rawEdge, 'label', 'edge', path, id, state.diagnostics);
    const source = normalizeEndpoint(ownValue(rawEdge, 'source'), 'source', `${path}.source`, id, state);
    const target = normalizeEndpoint(ownValue(rawEdge, 'target'), 'target', `${path}.target`, id, state);
    if (id !== undefined && source !== undefined && target !== undefined) {
      state.edges.push({
        id,
        source,
        target,
        ...(typeof ownValue(rawEdge, 'kind') === 'string' ? { kind: rawEdge.kind as string } : {}),
        ...(typeof ownValue(rawEdge, 'label') === 'string' ? { label: rawEdge.label as string } : {}),
        ...(hasOwn(rawEdge, 'data') ? { data: rawEdge.data } : {}),
        ...(hasOwn(rawEdge, 'presentation') ? { presentation: rawEdge.presentation } : {}),
      });
    }
  }
};

const validateContainment = (state: NormalizationState): void => {
  const groupIds = new Set(state.groups.map(group => group.id));
  const containableIds = new Set([
    ...state.nodes.map(node => node.id),
    ...state.groups.map(group => group.id),
    ...state.subflowIds,
  ]);
  const declaredByChild = new Map<string, ParentClaim>();
  for (const claim of state.declaredParents) {
    if (!declaredByChild.has(claim.childId)) declaredByChild.set(claim.childId, claim);
    if (!groupIds.has(claim.parentId)) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_PARENT_MISSING',
        'A declared parent must identify a supplied group.',
        claim.childKind,
        claim.path,
        claim.childId,
      ));
    }
  }
  for (const [memberId, memberships] of state.membershipParents) {
    if (!containableIds.has(memberId)) {
      for (const claim of memberships) {
        state.diagnostics.push(diagnostic(
          'WORKFLOW_GROUP_MEMBER_MISSING',
          'A group member must identify a supplied node, group, or subflow.',
          'group',
          claim.path,
          claim.ownerId,
        ));
      }
      continue;
    }
    const distinctParents = [...new Set(memberships.map(claim => claim.parentId))];
    if (distinctParents.length > 1) {
      const conflictingClaim = memberships.find(claim => claim.parentId !== distinctParents[0])
        ?? memberships[0];
      state.diagnostics.push(diagnostic(
        'WORKFLOW_CONTAINMENT_MULTIPLE_PARENTS',
        'An element may belong to at most one group.',
        'group',
        conflictingClaim.path,
        conflictingClaim.ownerId,
      ));
    }
    const declared = declaredByChild.get(memberId);
    if (declared !== undefined && !distinctParents.includes(declared.parentId)) {
      const conflictingClaim = memberships[0];
      state.diagnostics.push(diagnostic(
        'WORKFLOW_CONTAINMENT_CONFLICT',
        'Declared and membership-based containment must identify the same parent.',
        'group',
        conflictingClaim.path,
        conflictingClaim.ownerId,
      ));
    }
  }

  const effectiveParent = new Map<string, {
    readonly parentId: string;
    readonly kind: 'node' | 'group' | 'subflow';
    readonly path: string;
    readonly id: string;
  }>();
  for (const childId of containableIds) {
    const declared = declaredByChild.get(childId);
    const memberships = state.membershipParents.get(childId);
    const distinctParents = memberships === undefined
      ? []
      : [...new Set(memberships.map(claim => claim.parentId))];
    const membership = distinctParents.length === 1 ? memberships?.[0] : undefined;
    if (declared !== undefined && groupIds.has(declared.parentId)) {
      effectiveParent.set(childId, {
        parentId: declared.parentId,
        kind: declared.childKind,
        path: declared.path,
        id: declared.childId,
      });
    } else if (membership !== undefined && groupIds.has(membership.parentId)) {
      effectiveParent.set(childId, {
        parentId: membership.parentId,
        kind: 'group',
        path: membership.path,
        id: membership.ownerId,
      });
    }
  }
  const completed = new Set<string>();
  for (const start of containableIds) {
    if (completed.has(start)) continue;
    const chain: string[] = [];
    const indexes = new Map<string, number>();
    let current: string | undefined = start;
    while (current !== undefined && !completed.has(current)) {
      const cycleIndex = indexes.get(current);
      if (cycleIndex !== undefined) {
        const cycleId = chain[cycleIndex];
        const cycleClaim = effectiveParent.get(cycleId);
        state.diagnostics.push(diagnostic(
          'WORKFLOW_CONTAINMENT_CYCLE',
          'Group containment must not contain a cycle.',
          cycleClaim?.kind ?? 'group',
          cycleClaim?.path ?? '$.groups',
          cycleClaim?.id ?? cycleId,
        ));
        break;
      }
      indexes.set(current, chain.length);
      chain.push(current);
      current = effectiveParent.get(current)?.parentId;
    }
    for (const id of chain) completed.add(id);
  }
};

const normalizeAliases = (
  rawAliases: unknown,
  state: NormalizationState,
): Readonly<Record<string, string>> => {
  if (rawAliases === undefined) return {};
  if (!isRow(rawAliases)) {
    state.diagnostics.push(diagnostic(
      'WORKFLOW_ALIASES_INVALID',
      'Aliases must be an object whose values are element identities.',
      'workflow',
      '$.aliases',
    ));
    return {};
  }
  const aliases: Array<readonly [string, string]> = [];
  for (const [alias, target] of Object.entries(rawAliases)) {
    const path = `$.aliases[${JSON.stringify(alias)}]`;
    if (!isNonEmptyString(alias) || !isNonEmptyString(target)) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_ALIAS_INVALID',
        'An alias and its target must be non-empty strings.',
        'alias',
        path,
        alias,
      ));
      continue;
    }
    if (state.identities.has(alias)) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_ALIAS_AMBIGUOUS',
        'An alias must not collide with a live element identity.',
        'alias',
        path,
        alias,
      ));
    }
    if (!state.identities.has(target)) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_ALIAS_TARGET_MISSING',
        'An alias target must identify one supplied element.',
        'alias',
        path,
        alias,
      ));
    }
    aliases.push([alias, target]);
  }
  return Object.fromEntries(aliases);
};

const normalizeElementRef = (value: unknown): WorkflowElementRef | undefined => {
  if (!isRow(value)) return undefined;
  const supportedKinds: readonly unknown[] = [
    'workflow', 'node', 'edge', 'group', 'subflow', 'port', 'alias',
  ];
  const kind = ownValue(value, 'kind');
  const path = ownValue(value, 'path');
  const id = ownValue(value, 'id');
  if (!hasOwn(value, 'kind')
    || !hasOwn(value, 'path')
    || !supportedKinds.includes(kind)
    || typeof path !== 'string'
    || (id !== undefined && typeof id !== 'string')) return undefined;
  return {
    kind: kind as WorkflowElementKind,
    path,
    ...(typeof id === 'string' ? { id } : {}),
  };
};

const normalizeSourceRef = (value: unknown): WorkflowSourceRef | undefined => {
  if (!isRow(value)) return undefined;
  const sourceId = ownValue(value, 'sourceId');
  const path = ownValue(value, 'path');
  if (!hasOwn(value, 'path')
    || typeof path !== 'string'
    || (sourceId !== undefined && typeof sourceId !== 'string')) return undefined;
  return {
    ...(typeof sourceId === 'string' ? { sourceId } : {}),
    path,
  };
};

const registryKey = (reference: WorkflowRegistryRef): string =>
  JSON.stringify([reference.kind, reference.id]);

interface RegistrySnapshotResult {
  readonly valid: boolean;
  readonly keys: ReadonlySet<string>;
}

const invalidRegistrySnapshot = (
  state: NormalizationState,
  path: string,
  message: string,
): RegistrySnapshotResult => {
  state.diagnostics.push(diagnostic(
    'WORKFLOW_REGISTRY_SNAPSHOT_INVALID',
    message,
    'workflow',
    path,
  ));
  return { valid: false, keys: new Set() };
};

const normalizeRegistrySnapshot = (
  value: unknown,
  state: NormalizationState,
): RegistrySnapshotResult => {
  try {
    if (value === undefined) return { valid: true, keys: new Set() };
    if (!Array.isArray(value)) {
      return invalidRegistrySnapshot(
        state,
        '$.registrySnapshot',
        'A registry snapshot must be a dense array of generic kind and identity pairs.',
      );
    }
    const keys = new Set<string>();
    let valid = true;
    for (let index = 0; index < value.length; index += 1) {
      const path = `$.registrySnapshot[${index}]`;
      if (!hasOwnIndex(value, index)) {
        valid = false;
        state.diagnostics.push(diagnostic(
          'WORKFLOW_REGISTRY_SNAPSHOT_INVALID',
          'A registry snapshot must not contain sparse slots.',
          'workflow',
          path,
        ));
        break;
      }
      const item = value[index];
      const kind = isRow(item) ? ownValue(item, 'kind') : undefined;
      const id = isRow(item) ? ownValue(item, 'id') : undefined;
      if (!isRow(item) || !isNonEmptyString(kind) || !isNonEmptyString(id)) {
        valid = false;
        state.diagnostics.push(diagnostic(
          'WORKFLOW_REGISTRY_SNAPSHOT_INVALID',
          'Each registry snapshot entry requires a non-empty kind and identity.',
          'workflow',
          !isNonEmptyString(kind) ? `${path}.kind` : `${path}.id`,
        ));
        continue;
      }
      keys.add(registryKey({ kind, id }));
    }
    return { valid, keys };
  } catch {
    return invalidRegistrySnapshot(
      state,
      '$.registrySnapshot',
      'The registry snapshot could not be read as a structural array.',
    );
  }
};

const normalizeRegistryOptions = (
  options: unknown,
  state: NormalizationState,
): RegistrySnapshotResult => {
  if (options === undefined) return { valid: true, keys: new Set() };
  try {
    if (!isRow(options)) {
      return invalidRegistrySnapshot(
        state,
        '$.registrySnapshot',
        'Normalization options must be an object containing a registry snapshot.',
      );
    }
    return normalizeRegistrySnapshot(ownValue(options, 'registrySnapshot'), state);
  } catch {
    return invalidRegistrySnapshot(
      state,
      '$.registrySnapshot',
      'The registry snapshot could not be read from normalization options.',
    );
  }
};

const anchorExists = (
  elementRef: WorkflowElementRef,
  aliases: Readonly<Record<string, string>>,
  state: NormalizationState,
): boolean => {
  if (elementRef.kind === 'workflow') return elementRef.id === undefined;
  if (elementRef.id === undefined) return false;
  if (elementRef.kind === 'alias') return hasOwn(aliases as Row, elementRef.id);
  const resolvedId = hasOwn(aliases as Row, elementRef.id)
    ? aliases[elementRef.id]
    : elementRef.id;
  return state.identities.get(resolvedId)?.kind === elementRef.kind;
};

const normalizeRequiredRegistryReferences = (
  value: unknown,
  snapshot: RegistrySnapshotResult,
  aliases: Readonly<Record<string, string>>,
  state: NormalizationState,
): readonly WorkflowRequiredRegistryReference[] => {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    state.diagnostics.push(diagnostic(
      'WORKFLOW_REGISTRY_REFERENCES_INVALID',
      'Required registry references must be a dense array.',
      'workflow',
      '$.requiredRegistryReferences',
    ));
    return [];
  }
  const result: WorkflowRequiredRegistryReference[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const path = `$.requiredRegistryReferences[${index}]`;
    if (!hasOwnIndex(value, index)) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_REGISTRY_REFERENCES_INVALID',
        'Required registry references must not contain sparse slots.',
        'workflow',
        path,
      ));
      break;
    }
    const item = value[index];
    const kind = isRow(item) ? ownValue(item, 'kind') : undefined;
    const id = isRow(item) ? ownValue(item, 'id') : undefined;
    const required = isRow(item) ? ownValue(item, 'required') : undefined;
    const rawElementRef = isRow(item) ? ownValue(item, 'elementRef') : undefined;
    const elementRef = normalizeElementRef(rawElementRef);
    if (!isRow(item)
      || !isNonEmptyString(kind)
      || !isNonEmptyString(id)
      || required !== true
      || elementRef === undefined) {
      const invalidPath = !isNonEmptyString(kind)
        ? `${path}.kind`
        : !isNonEmptyString(id)
          ? `${path}.id`
          : required !== true
            ? `${path}.required`
            : `${path}.elementRef`;
      state.diagnostics.push(diagnostic(
        'WORKFLOW_REGISTRY_REFERENCES_INVALID',
        'Each required registry reference needs a generic kind, identity, required marker, and structural anchor.',
        'workflow',
        invalidPath,
      ));
      continue;
    }
    if (!anchorExists(elementRef, aliases, state)) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_REGISTRY_REFERENCES_INVALID',
        'A required registry reference must anchor to an element of the declared structural kind.',
        'workflow',
        `${path}.elementRef`,
      ));
      continue;
    }
    const normalized: WorkflowRequiredRegistryReference = {
      kind,
      id,
      required: true,
      elementRef,
    };
    result.push(normalized);
    if (snapshot.valid && !snapshot.keys.has(registryKey(normalized))) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_REGISTRY_REFERENCE_MISSING',
        'A required generic registration is absent from the supplied snapshot.',
        elementRef.kind,
        elementRef.path,
        elementRef.id,
        { path },
      ));
    }
  }
  return result;
};

const normalizeInputDiagnostics = (
  value: unknown,
  state: NormalizationState,
): readonly WorkflowInputDiagnostic[] => {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    state.diagnostics.push(diagnostic(
      'WORKFLOW_DIAGNOSTICS_INVALID',
      'Input diagnostics must be a dense array when supplied.',
      'workflow',
      '$.diagnostics',
    ));
    return [];
  }
  const result: WorkflowInputDiagnostic[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const path = `$.diagnostics[${index}]`;
    if (!hasOwnIndex(value, index)) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_COLLECTION_SLOT_MISSING',
        'Structural arrays must not contain sparse slots.',
        'workflow',
        path,
      ));
      continue;
    }
    const item = value[index];
    const code = isRow(item) ? ownValue(item, 'code') : undefined;
    const severity = isRow(item) ? ownValue(item, 'severity') : undefined;
    const phase = isRow(item) ? ownValue(item, 'phase') : undefined;
    const message = isRow(item) ? ownValue(item, 'message') : undefined;
    const elementRef = isRow(item) ? ownValue(item, 'elementRef') : undefined;
    const sourceRef = isRow(item) ? ownValue(item, 'sourceRef') : undefined;
    const recoverable = isRow(item) ? ownValue(item, 'recoverable') : undefined;
    const causeCode = isRow(item) ? ownValue(item, 'causeCode') : undefined;
    const safeMessage = isRow(item) ? ownValue(item, 'safeMessage') : undefined;
    const hasSafeDetails = isRow(item) && hasOwn(item, 'safeDetails');
    const safeDetails = hasSafeDetails
      ? copyAndFreezeJsonValue(ownValue(item as Row, 'safeDetails'))
      : undefined;
    const normalizedElementRef = elementRef === undefined
      ? undefined
      : normalizeElementRef(elementRef);
    const normalizedSourceRef = sourceRef === undefined
      ? undefined
      : normalizeSourceRef(sourceRef);
    const invalidPath = !isRow(item)
      ? path
      : !hasOwn(item, 'code') || !isNonEmptyString(code)
        ? `${path}.code`
        : !hasOwn(item, 'severity')
          || (severity !== 'info' && severity !== 'warning' && severity !== 'error')
          ? `${path}.severity`
          : phase !== undefined && !isNonEmptyString(phase)
            ? `${path}.phase`
            : message !== undefined && typeof message !== 'string'
              ? `${path}.message`
              : elementRef !== undefined && normalizedElementRef === undefined
                ? `${path}.elementRef`
                : sourceRef !== undefined && normalizedSourceRef === undefined
                  ? `${path}.sourceRef`
                  : recoverable !== undefined && typeof recoverable !== 'boolean'
                    ? `${path}.recoverable`
                    : causeCode !== undefined && !isNonEmptyString(causeCode)
                      ? `${path}.causeCode`
                      : safeMessage !== undefined && typeof safeMessage !== 'string'
                        ? `${path}.safeMessage`
                        : safeDetails !== undefined && !safeDetails.valid
                          ? `${path}.safeDetails`
                          : undefined;
    if (invalidPath !== undefined) {
      state.diagnostics.push(diagnostic(
        'WORKFLOW_DIAGNOSTICS_INVALID',
        'Each input diagnostic must use the declared structural diagnostic fields.',
        'workflow',
        invalidPath,
      ));
      continue;
    }
    result.push({
      code: code as string,
      severity: severity as WorkflowInputDiagnosticSeverity,
      ...(typeof phase === 'string' ? { phase } : {}),
      ...(typeof message === 'string' ? { message } : {}),
      ...(normalizedElementRef === undefined ? {} : { elementRef: normalizedElementRef }),
      ...(normalizedSourceRef === undefined ? {} : { sourceRef: normalizedSourceRef }),
      ...(typeof recoverable === 'boolean' ? { recoverable } : {}),
      ...(typeof causeCode === 'string' ? { causeCode } : {}),
      ...(typeof safeMessage === 'string' ? { safeMessage } : {}),
      ...(safeDetails?.valid === true ? { safeDetails: safeDetails.value } : {}),
      ...(hasOwn(item, 'details') ? { details: item.details } : {}),
    });
  }
  return result;
};

const finalizePorts = (ports: readonly WorkflowPort[]): readonly WorkflowPort[] => {
  for (const port of ports) Object.freeze(port);
  return Object.freeze(ports);
};

const finalizeNodes = (nodes: readonly WorkflowNode[]): readonly WorkflowNode[] => {
  for (const node of nodes) {
    finalizePorts(node.ports);
    Object.freeze(node);
  }
  return Object.freeze(nodes);
};

const finalizeGroups = (groups: readonly WorkflowGroup[]): readonly WorkflowGroup[] => {
  for (const group of groups) {
    Object.freeze(group.memberIds);
    finalizePorts(group.ports);
    Object.freeze(group);
  }
  return Object.freeze(groups);
};

const finalizeSubflows = (
  subflows: readonly WorkflowSubflow[],
): readonly WorkflowSubflow[] => {
  for (const subflow of subflows) {
    finalizePorts(subflow.ports);
    Object.freeze(subflow);
  }
  return Object.freeze(subflows);
};

const finalizeEdges = (edges: readonly WorkflowEdge[]): readonly WorkflowEdge[] => {
  for (const edge of edges) {
    Object.freeze(edge.source);
    Object.freeze(edge.target);
    Object.freeze(edge);
  }
  return Object.freeze(edges);
};

const finalizeInputDiagnostics = (
  diagnostics: readonly WorkflowInputDiagnostic[],
): readonly WorkflowInputDiagnostic[] => {
  for (const item of diagnostics) {
    if (item.elementRef !== undefined) Object.freeze(item.elementRef);
    if (item.sourceRef !== undefined) Object.freeze(item.sourceRef);
    Object.freeze(item);
  }
  return Object.freeze(diagnostics);
};

const finalizeRegistryReferences = (
  references: readonly WorkflowRequiredRegistryReference[],
): readonly WorkflowRequiredRegistryReference[] => {
  for (const reference of references) {
    Object.freeze(reference.elementRef);
    Object.freeze(reference);
  }
  return Object.freeze(references);
};

const finalizeNormalizedWorkflow = (value: NormalizedWorkflow): NormalizedWorkflow => {
  finalizeNodes(value.nodes);
  finalizeEdges(value.edges);
  finalizeGroups(value.groups);
  finalizeSubflows(value.subflows);
  Object.freeze(value.aliases);
  finalizeInputDiagnostics(value.diagnostics);
  finalizeRegistryReferences(value.requiredRegistryReferences);
  return Object.freeze(value);
};

const normalize = (
  input: unknown,
  options: WorkflowNormalizationOptions | undefined,
): WorkflowNormalizationResult => {
  if (!isRow(input)) {
    return fail('WORKFLOW_INPUT_ROOT_INVALID', 'Workflow input must be an object.', 'workflow', '$');
  }
  const schemaVersion = ownValue(input, 'schemaVersion');
  if (schemaVersion !== WORKFLOW_INPUT_SCHEMA_VERSION) {
    return fail(
      'WORKFLOW_INPUT_SCHEMA_UNSUPPORTED',
      'Only workflow input schema version 1 is supported.',
      'workflow',
      '$.schemaVersion',
    );
  }
  let rawWorkflowRef: unknown;
  try {
    rawWorkflowRef = ownValue(input, 'workflowRef');
  } catch {
    return fail(
      'WORKFLOW_REF_INVALID',
      'The workflow reference could not be read.',
      'workflow',
      '$.workflowRef',
    );
  }
  const workflowRefSnapshot = copyAndFreezeWorkflowRef(rawWorkflowRef);
  const workflowRef = workflowRefSnapshot.value;
  if (workflowRef === undefined) {
    return fail(
      'WORKFLOW_REF_INVALID',
      'The workflow reference must be JSON-safe and contain non-empty namespace, projectScope, and id coordinates.',
      'workflow',
      `$.workflowRef${workflowRefSnapshot.invalidCoordinate === undefined
        ? ''
        : `.${workflowRefSnapshot.invalidCoordinate}`}`,
    );
  }
  const revision = ownValue(input, 'revision');
  if (!(typeof revision === 'string' || (typeof revision === 'number' && Number.isFinite(revision)))) {
    return fail(
      'WORKFLOW_REVISION_INVALID',
      'The workflow revision must be a string or finite number.',
      'workflow',
      '$.revision',
    );
  }

  const state: NormalizationState = {
    diagnostics: [],
    identities: new Map(),
    owners: new Map(),
    nodes: [],
    edges: [],
    groups: [],
    subflows: [],
    subflowIds: new Set(),
    declaredParents: [],
    membershipParents: new Map(),
  };
  normalizeNodes(ownValue(input, 'nodes'), state);
  normalizeGroups(ownValue(input, 'groups'), state);
  normalizeSubflows(ownValue(input, 'subflows'), state);
  normalizeEdges(ownValue(input, 'edges'), state);
  validateContainment(state);
  const aliases = normalizeAliases(ownValue(input, 'aliases'), state);
  const registrySnapshot = normalizeRegistryOptions(options, state);
  const requiredRegistryReferences = normalizeRequiredRegistryReferences(
    ownValue(input, 'requiredRegistryReferences'),
    registrySnapshot,
    aliases,
    state,
  );
  const inputDiagnostics = normalizeInputDiagnostics(ownValue(input, 'diagnostics'), state);
  if (state.diagnostics.length > 0) return failure(state.diagnostics);

  const value = finalizeNormalizedWorkflow({
    schemaVersion: WORKFLOW_INPUT_SCHEMA_VERSION,
    workflowRef,
    revision: revision as WorkflowRevision,
    nodes: state.nodes,
    edges: state.edges,
    groups: state.groups,
    subflows: state.subflows,
    aliases,
    diagnostics: inputDiagnostics,
    requiredRegistryReferences,
    ...(hasOwn(input, 'presentation') ? { presentation: input.presentation } : {}),
  });
  const diagnostics = Object.freeze([]) as readonly [];
  return Object.freeze({ ok: true, value, diagnostics });
};

export function normalizeWorkflowInput<
  TNodeData = unknown,
  TEdgeData = unknown,
  TGroupData = unknown,
  TPresentation = unknown,
  TDiagnosticDetails = unknown,
  TSubflowData = unknown,
>(input: WorkflowInput<
  TNodeData,
  TEdgeData,
  TGroupData,
  TPresentation,
  TDiagnosticDetails,
  TSubflowData
>, options?: WorkflowNormalizationOptions): WorkflowNormalizationResult<
  TNodeData,
  TEdgeData,
  TGroupData,
  TPresentation,
  TDiagnosticDetails,
  TSubflowData
>;
export function normalizeWorkflowInput(
  input: unknown,
  options?: WorkflowNormalizationOptions,
): WorkflowNormalizationResult;
export function normalizeWorkflowInput(
  input: unknown,
  options?: WorkflowNormalizationOptions,
): WorkflowNormalizationResult {
  try {
    return normalize(input, options);
  } catch {
    return fail(
      'WORKFLOW_INPUT_ROOT_INVALID',
      'Workflow input could not be read as a structural object.',
      'workflow',
      '$',
    );
  }
}

export const diagnosticIdentity = (
  diagnosticValue: WorkflowInputDiagnostic,
): string => {
  const elementRef = diagnosticValue.elementRef;
  const sourceRef = diagnosticValue.sourceRef;
  return JSON.stringify([
    diagnosticValue.code,
    diagnosticValue.phase ?? null,
    elementRef?.kind ?? null,
    elementRef?.id ?? null,
    elementRef?.path ?? null,
    sourceRef?.sourceId ?? null,
    sourceRef?.path ?? null,
    diagnosticValue.causeCode ?? null,
  ]);
};

export const projectSafeDiagnostic = (
  diagnosticValue: WorkflowInputDiagnostic,
): SafeWorkflowDiagnostic => {
  const code = diagnosticValue.code;
  const severity = diagnosticValue.severity;
  const phase = diagnosticValue.phase;
  const rawElementRef = diagnosticValue.elementRef;
  const rawSourceRef = diagnosticValue.sourceRef;
  const recoverable = diagnosticValue.recoverable;
  const causeCode = diagnosticValue.causeCode;
  const safeMessage = diagnosticValue.safeMessage;
  const elementRef = rawElementRef === undefined
    ? undefined
    : normalizeElementRef(rawElementRef);
  const sourceRef = rawSourceRef === undefined
    ? undefined
    : normalizeSourceRef(rawSourceRef);
  let safeDetails: JsonSnapshotResult | undefined;
  try {
    if (hasOwn(diagnosticValue as unknown as Row, 'safeDetails')) {
      const rawSafeDetails = diagnosticValue.safeDetails;
      safeDetails = copyAndFreezeJsonValue(rawSafeDetails);
    }
  } catch {
    safeDetails = { valid: false };
  }
  const projected: SafeWorkflowDiagnostic = {
    code,
    severity,
    ...(isNonEmptyString(phase) ? { phase } : {}),
    ...(elementRef === undefined ? {} : { elementRef: Object.freeze(elementRef) }),
    ...(sourceRef === undefined ? {} : { sourceRef: Object.freeze(sourceRef) }),
    ...(typeof recoverable === 'boolean'
      ? { recoverable }
      : {}),
    ...(isNonEmptyString(causeCode)
      ? { causeCode }
      : {}),
    ...(typeof safeMessage === 'string'
      ? { safeMessage }
      : {}),
    ...(safeDetails?.valid === true ? { safeDetails: safeDetails.value } : {}),
  };
  return Object.freeze(projected);
};
