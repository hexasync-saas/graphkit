import { captureGeometrySnapshot, createGeometryContainer } from './geometrySnapshot.js';
import { isOwnedLayoutBounds, ownedLayoutNodeScope } from './ownedLayoutGeometry.js';
import type { EdgeRoutingDiagnosticCode } from './modelDiagnosticCodes.js';
import type { InitialLayoutBounds, InitialLayoutEndpoint, InitialLayoutItem, InitialLayoutPoint } from './initialLayout.js';
import { createOwnedRendererPoint } from './ownedRendererPoint.js';

export type EdgeRoutingSide = 'top' | 'right' | 'bottom' | 'left';

export interface EdgeRoutingWorkflow {
  readonly workflowPath: readonly string[];
  readonly parentWorkflowPath?: readonly string[];
  readonly bounds: InitialLayoutBounds;
  readonly localBounds: InitialLayoutBounds;
}

export interface EdgeRoutingNode {
  readonly id: string;
  readonly workflowPath: readonly string[];
  readonly bounds: InitialLayoutBounds;
  readonly localBounds: InitialLayoutBounds;
}

export interface EdgeRoutingRoute {
  readonly id: string;
  readonly workflowPath: readonly string[];
  readonly source: InitialLayoutEndpoint;
  readonly target: InitialLayoutEndpoint;
}

export interface EdgeRoutingScene {
  readonly workflowPath: readonly string[];
  readonly workflows: readonly EdgeRoutingWorkflow[];
  readonly nodes: readonly EdgeRoutingNode[];
  readonly routes: readonly EdgeRoutingRoute[];
}

export interface EdgeRoutingOptions {
  readonly minimumPortSpacing: number;
  readonly obstacleClearance: number;
  readonly laneSpacing: number;
  readonly maxOperations: number;
  readonly allowOverlaps?: boolean;
}

export interface EdgeRoutingRequest {
  readonly scene: EdgeRoutingScene;
  readonly options: EdgeRoutingOptions;
}

/** Internal production IR: a workflow header owns its local nodes and route identities. */
export interface ScopedEdgeRoutingWorkflow extends EdgeRoutingWorkflow {
  readonly nodes: readonly Omit<EdgeRoutingNode, 'workflowPath'>[];
  readonly routes: readonly Readonly<{ id: string; source: string; target: string }>[];
}

export interface ScopedEdgeRoutingRequest {
  readonly scene: Readonly<{
    workflowPath: readonly string[];
    workflows: readonly ScopedEdgeRoutingWorkflow[];
  }>;
  readonly options: EdgeRoutingOptions;
}

const ownedScopedRoutes = new WeakSet<object>();
/** Model-owned flat records; raw callers and proxies still use full snapshot admission. */
export const createScopedRoutingRoute = (id: string, source: string, target: string): ScopedEdgeRoutingWorkflow['routes'][number] => {
  const route = Object.freeze({ id, source, target });
  if (typeof id === 'string' && typeof source === 'string' && typeof target === 'string') ownedScopedRoutes.add(route);
  return route;
};

export interface EdgeRoutingDiagnostic {
  readonly code: EdgeRoutingDiagnosticCode | (string & {});
  readonly severity: 'error' | 'warning';
  readonly message: string;
  readonly path: string;
}

export interface EdgeRoutingPort {
  readonly side: EdgeRoutingSide;
  readonly offset: number;
  readonly point: InitialLayoutPoint;
  readonly localPoint: InitialLayoutPoint;
}

export interface RoutedEdge {
  readonly id: string;
  readonly workflowPath: readonly string[];
  readonly source: InitialLayoutEndpoint;
  readonly target: InitialLayoutEndpoint;
  readonly sourcePort: EdgeRoutingPort;
  readonly targetPort: EdgeRoutingPort;
  readonly laneIndex: number;
  readonly points: readonly InitialLayoutPoint[];
  readonly localPoints: readonly InitialLayoutPoint[];
}

export interface EdgeRoutingResult {
  readonly status: 'routed' | 'fallback';
  readonly routes: readonly RoutedEdge[];
  readonly diagnostics: readonly EdgeRoutingDiagnostic[];
  readonly operationCount: Readonly<{
    limit: number;
    used: number;
    exhausted: boolean;
    measurement: 'operation-count';
  }>;
}

const MAX_COLLECTION_LENGTH = 20_000;
const MAX_OWN_PROPERTIES = 128;
const MAX_AGGREGATE_VALUES = 200_000;
const MAX_TEXT_LENGTH = 4_096;
const MAX_VALUE_DEPTH = 64;
const MAX_WORKFLOW_PATH_DEPTH = 128;
const MAX_SEARCH_COORDINATES = 2_048;
const MAX_SEARCH_GRID_POINTS = 16_384;
const MAX_SEARCH_GRAPH_EDGES = 262_144;
const MAX_SEARCH_STATES = 262_144;
const MAX_RETAINED_PATH_POINTS = 1_048_576;
const MAX_FALLBACK_OBSTACLES = 64;
const MAX_FALLBACK_ROUTES = 256;
const MAX_FALLBACK_ROUTE_OBSTACLE_PRODUCT = 4_096;
const MAX_FALLBACK_CANDIDATES = 4_096;
const MAX_FALLBACK_SEGMENT_CHECKS = 16_384;
const MAX_DIAGNOSTICS = 256;
const MAX_FREEZE_OBJECTS = 200_000;
const INVALID = Symbol('invalid-routing-value');
const BUDGET_EXCEEDED = Object.freeze({ budget: 'exceeded' });

type Snapshot = null | boolean | number | string | SnapshotArray | SnapshotRecord;
type SnapshotArray = Array<Snapshot | typeof INVALID>;
type SnapshotRecord = { [key: string]: Snapshot | typeof INVALID };
type Diagnostic = EdgeRoutingDiagnostic;
type Point = { x: number; y: number };
type Bounds = { x: number; y: number; width: number; height: number };

class Meter {
  used = 0;
  exhausted = false;
  interrupt = false;

  constructor(readonly limit: number) {}

  tick(count = 1): void {
    this.used += count;
    if (this.used > this.limit) this.exhausted = true;
    if (this.interrupt && this.exhausted) throw BUDGET_EXCEEDED;
  }
}

const diagnostic = (
  code: EdgeRoutingDiagnosticCode,
  message: string,
  path: string,
  severity: 'error' | 'warning' = 'error',
): Diagnostic => ({ code, severity, message, path });

const compareText = (left: string, right: string): number => left < right ? -1 : left > right ? 1 : 0;
const pathKey = (path: readonly string[]): string => JSON.stringify(path);
const scopedKey = (workflow: string, id: string): string => `${workflow}:${JSON.stringify(id)}`;
const indexPath = (base: string, index: number): string => `${base}[${index}]`;

const freezeUnmetered = <T>(root: T): T => {
  const pending: object[] = root !== null && typeof root === 'object' ? [root as object] : [];
  const seen = new WeakSet<object>();
  let objectCount = 0;
  while (pending.length > 0) {
    const value = pending.pop()!;
    if (seen.has(value)) continue;
    seen.add(value);
    objectCount += 1;
    if (objectCount > MAX_FREEZE_OBJECTS) {
      throw new EdgeRoutingError([diagnostic(
        'EDGE_ROUTING_FREEZE_LIMIT_EXCEEDED',
        'Routing output exceeds the fixed immutable-output limit.',
        '$',
      )]);
    }
    for (const child of Object.values(value)) if (child !== null && typeof child === 'object') pending.push(child);
    Object.freeze(value);
  }
  return root;
};

export class EdgeRoutingError extends Error {
  readonly diagnostics: readonly EdgeRoutingDiagnostic[];

  constructor(diagnostics: readonly EdgeRoutingDiagnostic[]) {
    super('Edge routing input is invalid.');
    this.name = 'EdgeRoutingError';
    this.diagnostics = freezeUnmetered(diagnostics.slice(0, MAX_DIAGNOSTICS).map(item => ({ ...item })));
  }
}

interface SnapshotState {
  readonly diagnostics: Diagnostic[];
  readonly meter: Meter;
  readonly active: WeakSet<object>;
  aggregate: number;
  terminal: boolean;
}

// Only schema-owned flat path locations qualify; arbitrary nested values still traverse every guard.
const SCOPED_LAYOUT_BOUNDS = /^\$\["scene"\]\["workflows"\]\[\d+\](?:\["nodes"\]\[\d+\])?\["(?:bounds|localBounds)"\]$/;
const SCOPED_LAYOUT_NODE = /^\$\["scene"\]\["workflows"\]\[\d+\]\["nodes"\]\[\d+\]$/;
const SCOPED_ROUTE = /^\$\["scene"\]\["workflows"\]\[\d+\]\["routes"\]\[\d+\]$/;
const FLAT_WORKFLOW_PATH = /^\$\["scene"\](?:\["workflowPath"\]|\["(?:workflows|nodes|routes)"\]\[\d+\]\["workflowPath"\]|\["workflows"\]\[\d+\]\["parentWorkflowPath"\]|\["routes"\]\[\d+\]\["(?:source|target)"\]\["workflowPath"\])$/;

interface RoutingSnapshotResult {
  value: Snapshot | typeof INVALID;
  diagnostics: Diagnostic[];
  terminal: boolean;
}

const ROUTING_CONTAINER_POLICY = {
  domain: 'Routing',
  codes: {
    depth: 'ROUTING_VALUE_DEPTH_EXCEEDED',
    cycle: 'CYCLIC_ROUTING_VALUE',
    plain: 'NON_PLAIN_ROUTING_VALUE',
    collection: 'ROUTING_COLLECTION_LIMIT_EXCEEDED',
    properties: 'ROUTING_PROPERTY_LIMIT_EXCEEDED',
    text: 'ROUTING_TEXT_LIMIT_EXCEEDED',
    aggregate: 'ROUTING_VALUE_LIMIT_EXCEEDED',
  },
  maxDepth: MAX_VALUE_DEPTH,
  maxCollection: MAX_COLLECTION_LENGTH,
  maxProperties: MAX_OWN_PROPERTIES,
  maxText: MAX_TEXT_LENGTH,
  maxAggregate: MAX_AGGREGATE_VALUES,
} as const;

const snapshotRequest = (input: unknown, meter: Meter, scoped = false): RoutingSnapshotResult => {
  const state: SnapshotState = {
    diagnostics: [], meter, active: new WeakSet<object>(), aggregate: 0, terminal: false,
  };
  const immutablePaths = new WeakMap<object, { value: SnapshotArray; admitted: boolean }>();
  const scopedTotals = { nodes: 0, routes: 0 };
  const reject = (code: EdgeRoutingDiagnosticCode, message: string, path: string, terminal = false): typeof INVALID => {
    if (state.diagnostics.length < MAX_DIAGNOSTICS) state.diagnostics.push(diagnostic(code, message, path));
    if (terminal || state.diagnostics.length >= MAX_DIAGNOSTICS) state.terminal = true;
    return INVALID;
  };
  const primitive = (value: unknown, path: string): Snapshot | typeof INVALID | undefined => {
    state.meter.tick();
    if (value === null || typeof value === 'boolean') return value;
    if (typeof value === 'number') return value;
    if (typeof value === 'string') {
      return value.length <= MAX_TEXT_LENGTH
        ? value
        : reject('ROUTING_TEXT_LIMIT_EXCEEDED', 'Routing text exceeds the supported length.', path, true);
    }
    if (typeof value === 'function') return reject('EXECUTABLE_ROUTING_VALUE', 'Executable values are not supported.', path);
    if (typeof value !== 'object') return reject('NON_PLAIN_ROUTING_VALUE', 'Unsupported routing value.', path);
    if (scoped && value !== null && SCOPED_ROUTE.test(path) && ownedScopedRoutes.has(value)) {
      // Charge construction, freeze, registration, type admission and identity lookup,
      // including the producer's work. Logical fields and text remain globally bounded.
      state.meter.tick(7);
      const route = value as ScopedEdgeRoutingWorkflow['routes'][number];
      for (const text of [route.id, route.source, route.target]) {
        state.meter.tick();
        if (text.length > MAX_TEXT_LENGTH) {
          return reject('ROUTING_TEXT_LIMIT_EXCEEDED', 'Routing text exceeds the supported length.', path, true);
        }
      }
      if (state.aggregate + 4 > MAX_AGGREGATE_VALUES) {
        return reject('ROUTING_VALUE_LIMIT_EXCEEDED', 'Routing input exceeds the aggregate value limit.', path, true);
      }
      state.aggregate += 4;
      return value as SnapshotRecord;
    }
    if (scoped && value !== null && SCOPED_LAYOUT_NODE.test(path)) {
      state.meter.tick();
      if (ownedLayoutNodeScope(value) !== undefined) {
        const node = value as InitialLayoutItem<string>;
        const items = 17 + node.workflowPath.length;
        if (state.aggregate + items > MAX_AGGREGATE_VALUES) {
          return reject('ROUTING_VALUE_LIMIT_EXCEEDED', 'Routing input exceeds the aggregate value limit.', path, true);
        }
        state.aggregate += items;
        return value as SnapshotRecord;
      }
    }
    if (scoped && value !== null && isOwnedLayoutBounds(value)
      && SCOPED_LAYOUT_BOUNDS.test(path)) {
      // Producer-owned frozen geometry needs neither another copy nor reflection.
      // Domain geometry validation below and logical aggregate admission remain intact.
      if (state.aggregate + 5 > MAX_AGGREGATE_VALUES) {
        return reject('ROUTING_VALUE_LIMIT_EXCEEDED', 'Routing input exceeds the aggregate value limit.', path, true);
      }
      state.aggregate += 5;
      return value as unknown as SnapshotRecord;
    }
    if (Array.isArray(value) && FLAT_WORKFLOW_PATH.test(path)) {
      state.meter.tick();
      const cached = immutablePaths.get(value);
      if (cached && !state.active.has(value)) {
        if (!cached.admitted) {
          state.meter.tick(cached.value.length);
          cached.admitted = cached.value.every(segment => typeof segment === 'string' && segment.trim() !== '');
        }
        if (cached.admitted) {
          // Reuse saves reflection/copying, not logical aggregate admission.
          const items = cached.value.length + 2;
          if (state.aggregate + items > MAX_AGGREGATE_VALUES) {
            return reject('ROUTING_VALUE_LIMIT_EXCEEDED', 'Routing input exceeds the aggregate value limit.', path, true);
          }
          state.aggregate += items;
          return cached.value;
        }
      }
    }
    return undefined;
  };
  const makeContainer = createGeometryContainer(state, INVALID, reject, {
    ...ROUTING_CONTAINER_POLICY,
    admitArrayLength: scoped ? (length, path) => {
      const name = /^\$\["scene"\]\["workflows"\]\[\d+\]\["(nodes|routes)"\]$/.exec(path)?.[1];
      if (name === 'nodes' || name === 'routes') {
        scopedTotals[name] += length;
        if (scopedTotals[name] > MAX_COLLECTION_LENGTH) {
          return reject('ROUTING_COLLECTION_LIMIT_EXCEEDED', 'Global routing collections exceed the supported length.', path, true);
        }
      }
      return undefined;
    } : undefined,
    arrayCreated: (value, target, names, path) => {
      if (target.length > 0 && target.length <= MAX_WORKFLOW_PATH_DEPTH && FLAT_WORKFLOW_PATH.test(path)) {
        state.meter.tick(names.length + 1);
        // Frozen flat primitive arrays cannot change after their descriptors have been admitted.
        if (Object.isFrozen(value)) immutablePaths.set(value, { value: target, admitted: false });
      }
    },
  });

  return captureGeometrySnapshot(
    input, state, INVALID, primitive, makeContainer, reject, 'ACCESSOR_ROUTING_VALUE',
  );
};

// Admit whole-scene collection totals before traversing any node or route payload.
// This is not a trust bypass: snapshotRequest still checks every original data value.
const admitScopedCollections = (request: unknown, meter: Meter): void => {
  const reject = (path: string, collection = false): never => {
    throw new EdgeRoutingError([diagnostic(
      collection ? 'ROUTING_COLLECTION_LIMIT_EXCEEDED' : 'NON_PLAIN_ROUTING_VALUE',
      collection ? 'Global routing collections exceed the supported length.' : 'Scoped routing requires ordinary own data properties.',
      path,
    )]);
  };
  const record = (value: unknown, path: string): object => {
    meter.tick();
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return reject(path);
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return reject(path);
    return value;
  };
  const field = (value: object, name: string, path: string): unknown => {
    meter.tick();
    const descriptor = Object.getOwnPropertyDescriptor(value, name);
    if (!descriptor || !('value' in descriptor)) return reject(path);
    return descriptor.value;
  };
  const array = (value: unknown, path: string): { value: object; length: number } => {
    meter.tick();
    if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) return reject(path);
    const length = field(value, 'length', path);
    if (typeof length !== 'number' || !Number.isSafeInteger(length) || length < 0) return reject(path);
    if (length > MAX_COLLECTION_LENGTH) return reject(path, true);
    return { value, length };
  };
  try {
    const root = record(request, '$');
    const scene = record(field(root, 'scene', '$["scene"]'), '$["scene"]');
    const workflows = array(field(scene, 'workflows', '$["scene"]["workflows"]'), '$["scene"]["workflows"]');
    let nodes = 0;
    let routes = 0;
    for (let index = 0; index < workflows.length; index += 1) {
      const path = `$["scene"]["workflows"][${index}]`;
      const workflow = record(field(workflows.value, String(index), path), path);
      nodes += array(field(workflow, 'nodes', `${path}["nodes"]`), `${path}["nodes"]`).length;
      routes += array(field(workflow, 'routes', `${path}["routes"]`), `${path}["routes"]`).length;
      if (nodes > MAX_COLLECTION_LENGTH) reject(`${path}["nodes"]`, true);
      if (routes > MAX_COLLECTION_LENGTH) reject(`${path}["routes"]`, true);
    }
  } catch (error) {
    if (error instanceof EdgeRoutingError) throw error;
    reject('$');
  }
};

const asRecord = (value: Snapshot | typeof INVALID | undefined): SnapshotRecord | undefined => (
  value !== INVALID && value !== null && !Array.isArray(value) && typeof value === 'object' ? value : undefined
);
const asArray = (value: Snapshot | typeof INVALID | undefined): SnapshotArray | undefined => Array.isArray(value) ? value : undefined;

interface ParsedWorkflow {
  path: string[];
  key: string;
  parent?: string;
  bounds: Bounds;
  localBounds: Bounds;
  index: number;
}

interface ParsedNode {
  id: string;
  workflowPath: string[];
  workflow: string;
  bounds: Bounds;
  localBounds: Bounds;
  index: number;
}

interface ParsedRoute {
  id: string;
  key: string;
  workflowPath: string[];
  workflow: string;
  source: string;
  target: string;
  index: number;
  bundleKey?: string;
  bundleOrdinal?: number;
  bundleSize?: number;
  bundleMembers?: ParsedRoute[];
}

interface ParsedInput {
  root: string;
  workflows: ParsedWorkflow[];
  nodes: ParsedNode[];
  routes: ParsedRoute[];
  options: EdgeRoutingOptions;
  nodeByScopeId: ReadonlyMap<string, ParsedNode>;
  workflowByKey: ReadonlyMap<string, ParsedWorkflow>;
  nodesByWorkflow: ReadonlyMap<string, ParsedNode[]>;
  routesByWorkflow: ReadonlyMap<string, ParsedRoute[]>;
  bundles: Map<string, ParsedRoute>;
  multiBundles: ParsedRoute[];
}

// One successful preferred-path set per scope, never a scene/input history. Admission,
// obstacle construction and port allocation still run before consulting these entries.
// The tape owns only scalars; paths are published only after materialize freezes them.
const MAX_PREFERRED_REUSE_SCOPES = 32;
const MAX_PREFERRED_REUSE_SCALARS = 131_072;
const MAX_PREFERRED_REUSE_POINTS = 32_768;
const MAX_PREFERRED_REUSE_TEXT = 2_097_152;
type RoutingDependency = string | number | boolean | undefined;
interface PreferredScopeEntry {
  readonly dependencies: readonly RoutingDependency[];
  readonly paths: readonly (readonly Point[])[];
  readonly charges: readonly number[];
  readonly operationDelta: number;
  readonly points: number;
  readonly textUnits: number;
}
interface PreferredScopePass {
  readonly dependencies: readonly RoutingDependency[];
  readonly textUnits: number;
  readonly previous?: PreferredScopeEntry;
  readonly drafts: RoutedDraft[];
  readonly charges: number[];
  reuse: boolean;
  operationDelta: number;
}
const preferredScopes = new Map<string, PreferredScopeEntry>();
let preferredScalars = 0;
let preferredPoints = 0;
let preferredText = 0;

const removePreferredScope = (key: string): void => {
  const entry = preferredScopes.get(key);
  if (entry === undefined) return;
  preferredScalars -= entry.dependencies.length;
  preferredPoints -= entry.points;
  preferredText -= entry.textUnits;
  preferredScopes.delete(key);
};

class RoutingDependencyTape {
  private index = 0;
  private valid = true;
  readonly values: RoutingDependency[] | undefined;
  textUnits = 0;

  constructor(private readonly expected?: readonly RoutingDependency[]) {
    this.values = expected === undefined ? [] : undefined;
  }

  private scalar(value: RoutingDependency): void {
    if (!this.valid) return;
    if (this.expected !== undefined) {
      this.valid = this.index < this.expected.length && Object.is(value, this.expected[this.index]);
    } else {
      if (typeof value === 'string') this.textUnits += value.length;
      this.valid = this.index < MAX_PREFERRED_REUSE_SCALARS && this.textUnits <= MAX_PREFERRED_REUSE_TEXT;
      if (this.valid) this.values!.push(value);
    }
    this.index += 1;
  }

  private bounds(value: Bounds): void {
    this.scalar(value.x); this.scalar(value.y);
    this.scalar(value.width); this.scalar(value.height);
  }

  private allocation(value: EndpointAllocation): void {
    this.scalar(value.side); this.scalar(value.offset);
    this.scalar(value.point?.x); this.scalar(value.point?.y);
    this.scalar(value.exitClearance); this.scalar(value.sideStripClear);
  }

  scan(input: ParsedInput, workflow: string, allocations: Map<string, EndpointAllocation>): boolean {
    this.scalar(workflow);
    const owner = input.workflowByKey.get(workflow)!;
    this.bounds(owner.bounds); this.bounds(owner.localBounds);
    const nodes = input.nodesByWorkflow.get(workflow)!;
    this.scalar(nodes.length);
    // Every obstacle participates, including nodes that are not route endpoints.
    // Preserve input order as well as binary64 values (Object.is retains signed zero).
    for (const node of nodes) {
      this.scalar(node.id); this.bounds(node.bounds); this.bounds(node.localBounds);
    }
    const routes = input.routesByWorkflow.get(workflow)!;
    this.scalar(routes.length);
    for (const route of routes) {
      this.scalar(route.id); this.scalar(route.source); this.scalar(route.target);
      this.scalar(route.bundleOrdinal); this.scalar(route.bundleSize);
      this.allocation(allocations.get(`${route.key}:source`)!);
      this.allocation(allocations.get(`${route.key}:target`)!);
    }
    this.scalar(input.options.minimumPortSpacing);
    this.scalar(input.options.obstacleClearance);
    this.scalar(input.options.laneSpacing);
    this.scalar(input.options.maxOperations);
    this.scalar(input.options.allowOverlaps);
    return this.valid && (this.expected === undefined || this.index === this.expected.length);
  }
}

const preferredScopePasses = (
  input: ParsedInput, allocations: Map<string, EndpointAllocation>,
): Map<string, PreferredScopePass> => {
  const passes = new Map<string, PreferredScopePass>();
  const bundled = new Set(input.multiBundles.map(bundle => bundle.workflow));
  for (const workflow of input.routesByWorkflow.keys()) {
    // Bundled stubs are reserved before route order. Keep that entire path ordinary;
    // a preferred singleton scope has no lane state shared with another scope.
    if (bundled.has(workflow)) continue;
    const previous = preferredScopes.get(workflow);
    if (previous !== undefined && new RoutingDependencyTape(previous.dependencies).scan(input, workflow, allocations)) {
      passes.set(workflow, {
        dependencies: previous.dependencies, textUnits: previous.textUnits, previous,
        drafts: [], charges: [], reuse: false, operationDelta: 0,
      });
      continue;
    }
    const tape = new RoutingDependencyTape();
    if (tape.scan(input, workflow, allocations)) passes.set(workflow, {
      dependencies: tape.values!, textUnits: tape.textUnits,
      drafts: [], charges: [], reuse: false, operationDelta: 0,
    });
  }
  return passes;
};

const retainPreferredScopes = (passes: Map<string, PreferredScopePass> | undefined): void => {
  if (passes === undefined) return;
  for (const [key, pass] of passes) {
    if (pass.reuse || pass.drafts.length === 0) continue;
    const points = pass.drafts.reduce((count, draft) => count + draft.points.length, 0);
    if (points > MAX_PREFERRED_REUSE_POINTS) continue;
    removePreferredScope(key);
    while (preferredScopes.size >= MAX_PREFERRED_REUSE_SCOPES
      || preferredScalars + pass.dependencies.length > MAX_PREFERRED_REUSE_SCALARS
      || preferredPoints + points > MAX_PREFERRED_REUSE_POINTS
      || preferredText + pass.textUnits > MAX_PREFERRED_REUSE_TEXT) {
      const oldest = preferredScopes.keys().next().value;
      if (oldest === undefined) break;
      removePreferredScope(oldest);
    }
    preferredScopes.set(key, {
      dependencies: pass.dependencies,
      paths: pass.drafts.map(draft => draft.points),
      charges: pass.charges, operationDelta: pass.operationDelta, points, textUnits: pass.textUnits,
    });
    preferredScalars += pass.dependencies.length;
    preferredPoints += points;
    preferredText += pass.textUnits;
  }
};

const parseInput = (
  snapshot: Snapshot | typeof INVALID,
  meter: Meter,
  snapshotDiagnostics: readonly Diagnostic[],
  scoped = false,
): ParsedInput => {
  if (snapshot === INVALID) throw new EdgeRoutingError(snapshotDiagnostics);
  const errors = [...snapshotDiagnostics];
  const root = asRecord(snapshot);
  const scene = asRecord(root?.scene);
  const rawOptions = asRecord(root?.options);
  if (!root) errors.push(diagnostic('INVALID_EDGE_ROUTING_REQUEST', 'Routing request must be an object.', '$'));
  if (!scene) errors.push(diagnostic('INVALID_EDGE_ROUTING_SCENE', 'scene must be an object.', '$["scene"]'));
  if (!rawOptions) errors.push(diagnostic('INVALID_EDGE_ROUTING_OPTIONS', 'options must be an object.', '$["options"]'));

  const parsedPaths = new WeakMap<SnapshotArray, string[]>();
  const canonicalPaths = new Map<string, string[]>();
  const workflowKeysByPath = new WeakMap<string[], string>();
  const parsePath = (value: Snapshot | typeof INVALID | undefined, path: string): string[] | undefined => {
    const array = asArray(value);
    if (!array || array.length === 0 || array.length > MAX_WORKFLOW_PATH_DEPTH) {
      errors.push(diagnostic('INVALID_ROUTING_WORKFLOW_PATH', 'Workflow paths must be non-empty arrays within the path limit.', path));
      return undefined;
    }
    meter.tick();
    const cached = parsedPaths.get(array);
    if (cached) return cached;
    const result: string[] = [];
    for (let index = 0; index < array.length; index += 1) {
      meter.tick();
      const segment = array[index];
      if (typeof segment !== 'string' || segment.trim() === '') {
        errors.push(diagnostic('INVALID_ROUTING_WORKFLOW_PATH', 'Workflow path segments must be non-empty strings.', indexPath(path, index)));
        return undefined;
      }
      result.push(segment);
    }
    meter.tick(result.length + 1);
    const key = pathKey(result);
    const canonical = canonicalPaths.get(key) ?? result;
    if (canonical === result) {
      Object.freeze(result);
      canonicalPaths.set(key, result);
    }
    parsedPaths.set(array, canonical);
    return canonical;
  };
  const parseId = (value: Snapshot | typeof INVALID | undefined, path: string, code: EdgeRoutingDiagnosticCode): string | undefined => {
    meter.tick();
    if (typeof value !== 'string' || value.trim() === '') {
      errors.push(diagnostic(code, 'Routing identities must be non-empty strings.', path));
      return undefined;
    }
    return value;
  };
  const parseBounds = (value: Snapshot | typeof INVALID | undefined, path: string): Bounds | undefined => {
    const record = asRecord(value);
    if (scoped && record && isOwnedLayoutBounds(record)) {
      meter.tick();
      return record;
    }
    meter.tick(record ? 5 : 1);
    const x = record?.x; const y = record?.y;
    const width = record?.width; const height = record?.height;
    const valid = typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= Number.MAX_SAFE_INTEGER
      && typeof y === 'number' && Number.isFinite(y) && Math.abs(y) <= Number.MAX_SAFE_INTEGER
      && typeof width === 'number' && Number.isFinite(width) && width > 0 && width <= Number.MAX_SAFE_INTEGER
      && typeof height === 'number' && Number.isFinite(height) && height > 0 && height <= Number.MAX_SAFE_INTEGER;
    if (!valid) {
      errors.push(diagnostic('INVALID_ROUTING_GEOMETRY', 'Bounds must have finite safe coordinates and positive dimensions.', path));
      return undefined;
    }
    const right = (x as number) + (width as number);
    const bottom = (y as number) + (height as number);
    if (!Number.isFinite(right) || !Number.isFinite(bottom) || Math.abs(right) > Number.MAX_SAFE_INTEGER
      || Math.abs(bottom) > Number.MAX_SAFE_INTEGER) {
      errors.push(diagnostic('INVALID_ROUTING_GEOMETRY', 'Bounds extents must be safely representable.', path));
      return undefined;
    }
    return record && isOwnedLayoutBounds(record)
      ? record
      : { x: x as number, y: y as number, width: width as number, height: height as number };
  };
  const collection = (name: string): SnapshotArray => {
    const value = asArray(scene?.[name]);
    if (!value) errors.push(diagnostic('INVALID_EDGE_ROUTING_SCENE', `${name} must be an array.`, `$["scene"][${JSON.stringify(name)}]`));
    return value ?? [];
  };
  function* declarations(name: 'nodes' | 'routes'): Generator<{
    index: number; value: Snapshot | typeof INVALID; ownerPath?: string[]; path: string;
  }> {
    if (!scoped) {
      for (const [index, value] of collection(name).entries()) {
        yield { index, value, path: `$["scene"][${JSON.stringify(name)}][${index}]` };
      }
      return;
    }
    let index = 0;
    for (const [workflowIndex, value] of collection('workflows').entries()) {
      const owner = asRecord(value);
      const values = asArray(owner?.[name]);
      if (!values) {
        errors.push(diagnostic('INVALID_EDGE_ROUTING_SCENE', `${name} must be an array.`, `$["scene"]["workflows"][${workflowIndex}][${JSON.stringify(name)}]`));
        continue;
      }
      meter.tick();
      const headerPath = asArray(owner?.workflowPath);
      const ownerPath = headerPath ? parsedPaths.get(headerPath) : undefined;
      for (const [localIndex, entry] of values.entries()) {
        yield { index: index++, value: entry, ownerPath, path: `$["scene"]["workflows"][${workflowIndex}][${JSON.stringify(name)}][${localIndex}]` };
      }
    }
  }

  const workflows: ParsedWorkflow[] = [];
  const workflowKeys = new Set<string>();
  for (const [index, value] of collection('workflows').entries()) {
    if (errors.length >= MAX_DIAGNOSTICS) break;
    meter.tick();
    const itemPath = `$["scene"]["workflows"][${index}]`;
    const record = asRecord(value);
    if (!record) { if (value !== INVALID) errors.push(diagnostic('INVALID_ROUTING_WORKFLOW', 'Workflow declarations must be objects.', itemPath)); continue; }
    const workflowPath = parsePath(record.workflowPath, `${itemPath}["workflowPath"]`);
    const bounds = parseBounds(record.bounds, `${itemPath}["bounds"]`);
    const localBounds = parseBounds(record.localBounds, `${itemPath}["localBounds"]`);
    if (!workflowPath || !bounds || !localBounds) continue;
    const key = pathKey(workflowPath);
    workflowKeysByPath.set(workflowPath, key);
    if (workflowKeys.has(key)) errors.push(diagnostic('DUPLICATE_ROUTING_WORKFLOW_ID', 'Workflow paths must be unique.', `${itemPath}["workflowPath"]`));
    workflowKeys.add(key);
    let parent: string | undefined;
    if (record.parentWorkflowPath !== undefined) {
      const parentPath = parsePath(record.parentWorkflowPath, `${itemPath}["parentWorkflowPath"]`);
      if (parentPath) parent = pathKey(parentPath);
    }
    workflows.push({ path: workflowPath, key, ...(parent ? { parent } : {}), bounds, localBounds, index });
  }

  const rootPath = parsePath(scene?.workflowPath, '$["scene"]["workflowPath"]');
  const rootKey = rootPath ? pathKey(rootPath) : '';
  if (rootPath && !workflowKeys.has(rootKey)) errors.push(diagnostic('MISSING_ROUTING_SCENE_ROOT', 'The scene root workflow must be declared.', '$["scene"]["workflowPath"]'));
  const workflowByKey = new Map(workflows.map(item => [item.key, item]));
  meter.tick(workflows.length);
  for (const workflow of workflows) {
    if (errors.length >= MAX_DIAGNOSTICS) break;
    const itemPath = `$["scene"]["workflows"][${workflow.index}]`;
    const rooted = rootPath !== undefined && workflow.path.length >= rootPath.length
      && rootPath.every((segment, index) => workflow.path[index] === segment);
    if (!rooted) errors.push(diagnostic('DISCONNECTED_ROUTING_WORKFLOW', 'Every workflow must descend from the scene root.', `${itemPath}["workflowPath"]`));
    if (workflow.key === rootKey) {
      if (workflow.parent !== undefined) errors.push(diagnostic('INVALID_ROUTING_WORKFLOW_PARENT', 'The scene root cannot declare a parent.', `${itemPath}["parentWorkflowPath"]`));
      if (!sameBounds(workflow.bounds, workflow.localBounds)) {
        errors.push(diagnostic('MISMATCHED_ROUTING_GEOMETRY', 'Root workflow local and absolute bounds must be identical.', itemPath));
      }
      continue;
    }
    const expected = pathKey(workflow.path.slice(0, -1));
    if (workflow.parent !== expected) {
      errors.push(diagnostic('INVALID_ROUTING_WORKFLOW_PARENT', 'A workflow parent must equal its immediate structured path prefix.', `${itemPath}["parentWorkflowPath"]`));
      continue;
    }
    const parent = workflowByKey.get(expected);
    if (!parent) errors.push(diagnostic('UNKNOWN_ROUTING_WORKFLOW_PARENT', 'The parent workflow is not declared.', `${itemPath}["parentWorkflowPath"]`));
    else if (workflow.bounds.x !== parent.bounds.x + workflow.localBounds.x
      || workflow.bounds.y !== parent.bounds.y + workflow.localBounds.y
      || workflow.bounds.width !== workflow.localBounds.width
      || workflow.bounds.height !== workflow.localBounds.height) {
      errors.push(diagnostic('MISMATCHED_ROUTING_GEOMETRY', 'Workflow local and absolute bounds must compose through the parent origin.', itemPath));
    } else if (workflow.localBounds.x < 0 || workflow.localBounds.y < 0
      || workflow.localBounds.x + workflow.localBounds.width > parent.bounds.width
      || workflow.localBounds.y + workflow.localBounds.height > parent.bounds.height) {
      errors.push(diagnostic('ROUTING_WORKFLOW_OUTSIDE_PARENT', 'Child workflows must remain inside their parent workflow frame.', itemPath));
    }
  }

  const nodes: ParsedNode[] = [];
  const nodesByWorkflow = new Map<string, ParsedNode[]>();
  const nodeKeys = new Set<string>();
  const nodeByScopeId = new Map<string, ParsedNode>();
  for (const { index, value, ownerPath, path: itemPath } of declarations('nodes')) {
    if (errors.length >= MAX_DIAGNOSTICS) break;
    meter.tick();
    const record = asRecord(value);
    if (!record) { if (value !== INVALID) errors.push(diagnostic('INVALID_ROUTING_NODE', 'Node declarations must be objects.', itemPath)); continue; }
    let ownedWorkflow: string | undefined;
    if (scoped) { meter.tick(); ownedWorkflow = ownedLayoutNodeScope(record); }
    if (scoped && Object.hasOwn(record, 'workflowPath') && ownedWorkflow === undefined) {
      errors.push(diagnostic('MISMATCHED_ROUTING_WORKFLOW_PATH', 'Owned nodes inherit their workflow path from the header.', `${itemPath}["workflowPath"]`));
    }
    const id = parseId(record.id, `${itemPath}["id"]`, 'INVALID_ROUTING_NODE_ID');
    const workflowPath = scoped ? ownerPath : parsePath(record.workflowPath, `${itemPath}["workflowPath"]`);
    const bounds = parseBounds(record.bounds, `${itemPath}["bounds"]`);
    const localBounds = parseBounds(record.localBounds, `${itemPath}["localBounds"]`);
    if (!id || !workflowPath || !bounds || !localBounds) continue;
    const workflow = (scoped ? workflowKeysByPath.get(workflowPath) : undefined) ?? pathKey(workflowPath);
    if (ownedWorkflow !== undefined && ownedWorkflow !== workflow) {
      errors.push(diagnostic('MISMATCHED_ROUTING_WORKFLOW_PATH', 'A layout-owned node must remain in its producing workflow.', `${itemPath}["workflowPath"]`));
    }
    const key = scopedKey(workflow, id);
    if (nodeKeys.has(key)) errors.push(diagnostic('DUPLICATE_ROUTING_NODE_ID', 'Node identities must be unique within a workflow.', `${itemPath}["id"]`));
    nodeKeys.add(key);
    const parsed = { id, workflowPath, workflow, bounds, localBounds, index };
    nodes.push(parsed);
    nodeByScopeId.set(key, parsed);
    const scopeNodes = nodesByWorkflow.get(workflow) ?? [];
    scopeNodes.push(parsed);
    nodesByWorkflow.set(workflow, scopeNodes);
    const owner = workflowByKey.get(workflow);
    if (!owner) errors.push(diagnostic('UNKNOWN_ROUTING_WORKFLOW', 'The node workflow is not declared.', `${itemPath}["workflowPath"]`));
    else {
      if (bounds.x !== owner.bounds.x + localBounds.x || bounds.y !== owner.bounds.y + localBounds.y
        || bounds.width !== localBounds.width || bounds.height !== localBounds.height) {
        errors.push(diagnostic('MISMATCHED_ROUTING_GEOMETRY', 'Node local and absolute bounds must compose through the workflow origin.', itemPath));
      }
      if (localBounds.x < 0 || localBounds.y < 0
        || localBounds.x + localBounds.width > owner.bounds.width
        || localBounds.y + localBounds.height > owner.bounds.height) {
        errors.push(diagnostic('ROUTING_NODE_OUTSIDE_WORKFLOW', 'Nodes must remain inside their owning workflow frame.', itemPath));
      }
    }
  }
  for (const scoped of nodesByWorkflow.values()) {
    if (rawOptions?.allowOverlaps === true) continue;
    type SweepEvent = { coordinate: number; ending: boolean; node: ParsedNode };
    const events: SweepEvent[] = scoped.flatMap(node => [
      { coordinate: node.localBounds.x, ending: false, node },
      { coordinate: right(node.localBounds), ending: true, node },
    ]);
    if (events.length > 1) meter.tick(events.length * Math.ceil(Math.log2(events.length)));
    events.sort((leftEvent, rightEvent) => leftEvent.coordinate - rightEvent.coordinate
      || Number(rightEvent.ending) - Number(leftEvent.ending)
      || compareText(leftEvent.node.id, rightEvent.node.id));
    const active: ParsedNode[] = [];
    for (const event of events) {
      if (errors.length >= MAX_DIAGNOSTICS) break;
      meter.tick(Math.max(1, Math.ceil(Math.log2(active.length + 1))));
      let low = 0;
      let high = active.length;
      while (low < high) {
        const middle = Math.floor((low + high) / 2);
        const candidate = active[middle]!;
        if (candidate.localBounds.y < event.node.localBounds.y
          || (candidate.localBounds.y === event.node.localBounds.y && compareText(candidate.id, event.node.id) < 0)) low = middle + 1;
        else high = middle;
      }
      if (event.ending) {
        const index = active[low] === event.node ? low : (active[low - 1] === event.node ? low - 1 : -1);
        if (index >= 0) active.splice(index, 1);
        continue;
      }
      const neighbours = [active[low - 1], active[low]];
      const overlap = neighbours.find(candidate => candidate
        && candidate.localBounds.y < bottom(event.node.localBounds)
        && bottom(candidate.localBounds) > event.node.localBounds.y);
      if (overlap) {
        errors.push(diagnostic(
          'OVERLAPPING_ROUTING_NODES',
          'Node interiors must not overlap within one workflow scope.',
          `$["scene"]["nodes"][${event.node.index}]`,
        ));
        continue;
      }
      active.splice(low, 0, event.node);
    }
  }

  const routes: ParsedRoute[] = [];
  const routesByWorkflow = new Map<string, ParsedRoute[]>();
  const routeKeys = new Set<string>();
  for (const { index, value, ownerPath, path: itemPath } of declarations('routes')) {
    if (errors.length >= MAX_DIAGNOSTICS) break;
    meter.tick();
    const record = asRecord(value);
    if (!record) { if (value !== INVALID) errors.push(diagnostic('INVALID_ROUTING_ROUTE', 'Route declarations must be objects.', itemPath)); continue; }
    if (scoped && Object.hasOwn(record, 'workflowPath')) {
      errors.push(diagnostic('MISMATCHED_ROUTING_WORKFLOW_PATH', 'Owned routes inherit their workflow path from the header.', `${itemPath}["workflowPath"]`));
    }
    const id = parseId(record.id, `${itemPath}["id"]`, 'INVALID_ROUTING_ROUTE_ID');
    const workflowPath = scoped ? ownerPath : parsePath(record.workflowPath, `${itemPath}["workflowPath"]`);
    const source = asRecord(record.source);
    const target = asRecord(record.target);
    const sourcePath = scoped ? workflowPath : parsePath(source?.workflowPath, `${itemPath}["source"]["workflowPath"]`);
    const targetPath = scoped ? workflowPath : parsePath(target?.workflowPath, `${itemPath}["target"]["workflowPath"]`);
    const sourceId = parseId(scoped ? record.source : source?.id, scoped ? `${itemPath}["source"]` : `${itemPath}["source"]["id"]`, 'INVALID_ROUTING_NODE_ID');
    const targetId = parseId(scoped ? record.target : target?.id, scoped ? `${itemPath}["target"]` : `${itemPath}["target"]["id"]`, 'INVALID_ROUTING_NODE_ID');
    if (!id || !workflowPath || !sourcePath || !targetPath || !sourceId || !targetId) continue;
    const workflow = (scoped ? workflowKeysByPath.get(workflowPath) : undefined) ?? pathKey(workflowPath);
    const key = scopedKey(workflow, id);
    if (routeKeys.has(key)) errors.push(diagnostic('DUPLICATE_ROUTING_ROUTE_ID', 'Route identities must be unique within a workflow.', `${itemPath}["id"]`));
    routeKeys.add(key);
    if (!workflowByKey.has(workflow)) errors.push(diagnostic('UNKNOWN_ROUTING_WORKFLOW', 'The route workflow is not declared.', `${itemPath}["workflowPath"]`));
    if (!scoped && (pathKey(sourcePath) !== workflow || pathKey(targetPath) !== workflow)) {
      errors.push(diagnostic('MISMATCHED_ROUTING_WORKFLOW_PATH', 'Route endpoints must belong to the route workflow.', itemPath));
    }
    if (!nodeByScopeId.has(scopedKey(workflow, sourceId))) errors.push(diagnostic('UNKNOWN_ROUTING_ENDPOINT', 'The source node is not declared.', `${itemPath}["source"]`));
    if (!nodeByScopeId.has(scopedKey(workflow, targetId))) errors.push(diagnostic('UNKNOWN_ROUTING_ENDPOINT', 'The target node is not declared.', `${itemPath}["target"]`));
    const parsed = { id, key, workflowPath, workflow, source: sourceId, target: targetId, index };
    routes.push(parsed);
    if (scoped) {
      const scopeRoutes = routesByWorkflow.get(workflow) ?? [];
      scopeRoutes.push(parsed);
      routesByWorkflow.set(workflow, scopeRoutes);
    }
  }

  const option = (name: keyof EdgeRoutingOptions, strictlyPositive: boolean, integer = false): number => {
    const value = rawOptions?.[name];
    const valid = typeof value === 'number' && Number.isFinite(value) && value <= Number.MAX_SAFE_INTEGER
      && (strictlyPositive ? value > 0 : value >= 0) && (!integer || Number.isSafeInteger(value));
    if (!valid) errors.push(diagnostic('INVALID_EDGE_ROUTING_OPTIONS', `${name} has an invalid value.`, `$["options"][${JSON.stringify(name)}]`));
    return valid ? value : 0;
  };
  const options: EdgeRoutingOptions = {
    minimumPortSpacing: option('minimumPortSpacing', true),
    obstacleClearance: option('obstacleClearance', false),
    laneSpacing: option('laneSpacing', true),
    maxOperations: option('maxOperations', false, true),
  };
  for (const node of nodes) {
    meter.tick();
    const expandedValues = [
      node.localBounds.x - options.obstacleClearance,
      node.localBounds.y - options.obstacleClearance,
      node.localBounds.width + options.obstacleClearance * 2,
      node.localBounds.height + options.obstacleClearance * 2,
      node.localBounds.x + node.localBounds.width + options.obstacleClearance,
      node.localBounds.y + node.localBounds.height + options.obstacleClearance,
    ];
    if (expandedValues.some(value => !Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER)) {
      errors.push(diagnostic(
        'INVALID_ROUTING_GEOMETRY',
        'Derived obstacle geometry must remain finite and safely representable.',
        `$["scene"]["nodes"][${node.index}]`,
      ));
    }
  }
  if (errors.length > 0) throw new EdgeRoutingError(errors);
  return { root: rootKey, workflows, nodes, routes, options, nodeByScopeId, workflowByKey, nodesByWorkflow, routesByWorkflow, bundles: new Map(), multiBundles: [] };
};

function sameBounds(left: Bounds, right: Bounds): boolean {
  return left.x === right.x && left.y === right.y && left.width === right.width && left.height === right.height;
}

interface EndpointAllocation {
  route: ParsedRoute;
  role: 'source' | 'target';
  node: ParsedNode;
  side: EdgeRoutingSide;
  sideChoices: readonly EdgeRoutingSide[];
  sideChoiceIndex: number;
  offset?: number;
  point?: Point;
  exitClearance?: number;
  sideStripClear?: boolean;
}

const center = (bounds: Bounds): Point => ({ x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 });

const preferredSides = (source: ParsedNode, target: ParsedNode): readonly [EdgeRoutingSide, EdgeRoutingSide] => {
  if (source === target) return ['right', 'bottom'];
  const from = center(source.localBounds);
  const to = center(target.localBounds);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? ['right', 'left'] : ['left', 'right'];
  return dy >= 0 ? ['bottom', 'top'] : ['top', 'bottom'];
};

const portPoint = (bounds: Bounds, side: EdgeRoutingSide, offset: number): Point => {
  if (side === 'top') return { x: bounds.x + offset, y: bounds.y };
  if (side === 'right') return { x: bounds.x + bounds.width, y: bounds.y + offset };
  if (side === 'bottom') return { x: bounds.x + offset, y: bounds.y + bounds.height };
  return { x: bounds.x, y: bounds.y + offset };
};

const outwardPoint = (point: Point, side: EdgeRoutingSide, distance: number): Point => {
  if (side === 'top') return { x: point.x, y: point.y - distance };
  if (side === 'right') return { x: point.x + distance, y: point.y };
  if (side === 'bottom') return { x: point.x, y: point.y + distance };
  return { x: point.x - distance, y: point.y };
};

const alternateSides = (preferred: EdgeRoutingSide): readonly EdgeRoutingSide[] => {
  const clockwise: readonly EdgeRoutingSide[] = ['top', 'right', 'bottom', 'left'];
  const start = clockwise.indexOf(preferred);
  return [0, 1, 2, 3].map(offset => clockwise[(start + offset) % clockwise.length]!);
};

const allocationKey = (allocation: EndpointAllocation): string => (
  `${allocation.route.key}:${allocation.role}`
);

const perimeterOffset = (allocation: EndpointAllocation): number => {
  const bounds = allocation.node.localBounds;
  const offset = allocation.offset!;
  if (allocation.side === 'top') return offset;
  if (allocation.side === 'right') return bounds.width + offset;
  if (allocation.side === 'bottom') return bounds.width + bounds.height + (bounds.width - offset);
  return bounds.width * 2 + bounds.height + (bounds.height - offset);
};

interface ObstacleTree {
  readonly bounds: Bounds;
  readonly node?: ParsedNode;
  readonly first?: ObstacleTree;
  readonly second?: ObstacleTree;
  row?: readonly ParsedNode[];
  rowClearance?: number;
  rowStride?: number;
  rowPositions?: ReadonlyMap<ParsedNode, number>;
}

const intersectsSegment = (start: Point, end: Point, bounds: Bounds): boolean => (
  start.x === end.x
    ? start.x > bounds.x && start.x < right(bounds)
      && Math.max(start.y, end.y) > bounds.y && Math.min(start.y, end.y) < bottom(bounds)
    : start.y === end.y && start.y > bounds.y && start.y < bottom(bounds)
      && Math.max(start.x, end.x) > bounds.x && Math.min(start.x, end.x) < right(bounds)
);

const obstacleRange = (
  nodes: readonly ParsedNode[], start: number, end: number, clearance: number, meter: Meter,
): ObstacleTree => {
  meter.tick();
  if (end - start === 1) return { bounds: expand(nodes[start]!.localBounds, clearance), node: nodes[start]! };
  const middle = start + Math.floor((end - start) / 2);
  const first = obstacleRange(nodes, start, middle, clearance, meter);
  const second = obstacleRange(nodes, middle, end, clearance, meter);
  const left = Math.min(first.bounds.x, second.bounds.x);
  const top = Math.min(first.bounds.y, second.bounds.y);
  return {
    bounds: {
      x: left, y: top,
      width: Math.max(right(first.bounds), right(second.bounds)) - left,
      height: Math.max(bottom(first.bounds), bottom(second.bounds)) - top,
    },
    first, second,
  };
};

const obstacleTree = (nodes: readonly ParsedNode[], clearance: number, meter: Meter): ObstacleTree | undefined => {
  if (nodes.length === 0) return undefined;
  meter.tick(nodes.length);
  let left = nodes[0]!.localBounds.x;
  let top = nodes[0]!.localBounds.y;
  let rightEdge = right(nodes[0]!.localBounds);
  let bottomEdge = bottom(nodes[0]!.localBounds);
  const rowY = nodes[0]!.localBounds.y;
  const rowHeight = nodes[0]!.localBounds.height;
  let uniformRow = true;
  for (let index = 1; index < nodes.length; index += 1) {
    const bounds = nodes[index]!.localBounds;
    uniformRow &&= bounds.y === rowY && bounds.height === rowHeight;
    left = Math.min(left, bounds.x); top = Math.min(top, bounds.y);
    rightEdge = Math.max(rightEdge, right(bounds)); bottomEdge = Math.max(bottomEdge, bottom(bounds));
  }
  const horizontal = rightEdge - left >= bottomEdge - top;
  const spatialOrder = (first: ParsedNode, second: ParsedNode): number => (
    (horizontal ? first.localBounds.x - second.localBounds.x : first.localBounds.y - second.localBounds.y)
      || (horizontal ? first.localBounds.y - second.localBounds.y : first.localBounds.x - second.localBounds.x)
      || compareText(first.id, second.id)
  );
  let alreadyOrdered = true;
  for (let index = 1; index < nodes.length; index += 1) {
    meter.tick();
    if (spatialOrder(nodes[index - 1]!, nodes[index]!) > 0) { alreadyOrdered = false; break; }
  }
  let ordered = nodes;
  if (!alreadyOrdered) {
    meter.tick(nodes.length * (1 + Math.ceil(Math.log2(nodes.length))));
    ordered = [...nodes].sort(spatialOrder);
  }
  let rowPositions: Map<ParsedNode, number> | undefined;
  if (uniformRow) {
    rowPositions = new Map();
    meter.tick(ordered.length);
    rowPositions.set(ordered[0]!, 0);
    for (let index = 1; index < ordered.length; index += 1) {
      rowPositions.set(ordered[index]!, index);
      if (ordered[index]!.localBounds.x < right(ordered[index - 1]!.localBounds)) { uniformRow = false; break; }
    }
  }
  // One spatial sort, then index ranges: no recursive sorting or copied subarrays.
  const tree: ObstacleTree = uniformRow
    ? { bounds: { x: left - clearance, y: top - clearance, width: rightEdge - left + 2 * clearance, height: bottomEdge - top + 2 * clearance } }
    : obstacleRange(ordered, 0, ordered.length, clearance, meter);
  if (uniformRow) { tree.row = ordered; tree.rowClearance = clearance; tree.rowPositions = rowPositions; }
  if (uniformRow && ordered.length > 1) {
    const stride = ordered[1]!.localBounds.x - ordered[0]!.localBounds.x;
    const width = ordered[0]!.localBounds.width;
    let uniformCells = stride > 0;
    for (let index = 1; index < ordered.length; index += 1) {
      meter.tick();
      const bounds = ordered[index]!.localBounds;
      if (bounds.width !== width || bounds.x !== ordered[0]!.localBounds.x + index * stride) {
        uniformCells = false;
        break;
      }
    }
    if (uniformCells) tree.rowStride = stride;
  }
  return tree;
};

interface RoutingCheckBudget {
  candidates: number;
  segmentChecks: number;
}

const reserveSegmentCheck = (meter: Meter, budget?: RoutingCheckBudget): boolean => {
  if (budget) {
    if (budget.segmentChecks >= MAX_FALLBACK_SEGMENT_CHECKS) return false;
    budget.segmentChecks += 1;
  }
  meter.tick();
  return true;
};

/** First strict rectangle intersection; corrected arithmetic keeps floating boundaries exact. */
const firstRowIntersection = (tree: ObstacleTree, coordinate: number, meter: Meter, budget?: RoutingCheckBudget): number => {
  const row = tree.row!;
  const clearance = tree.rowClearance!;
  let first = 0; let last = row.length;
  if (tree.rowStride !== undefined) {
    if (!reserveSegmentCheck(meter, budget)) return -1;
    first = Math.max(0, Math.min(row.length, Math.floor(
      (coordinate - right(row[0]!.localBounds) - clearance) / tree.rowStride,
    ) + 1));
    // Correct representational rounding instead of assuming division is exact.
    while (first > 0 && right(row[first - 1]!.localBounds) + clearance > coordinate) {
      if (!reserveSegmentCheck(meter, budget)) return -1;
      first -= 1;
    }
    while (first < row.length && right(row[first]!.localBounds) + clearance <= coordinate) {
      if (!reserveSegmentCheck(meter, budget)) return -1;
      first += 1;
    }
    return first;
  }
  while (first < last) {
    if (!reserveSegmentCheck(meter, budget)) return -1;
    const middle = first + Math.floor((last - first) / 2);
    if (right(row[middle]!.localBounds) + clearance <= coordinate) first = middle + 1;
    else last = middle;
  }
  return first;
};
const rowSegmentBlocked = (
  tree: ObstacleTree, start: Point, end: Point, meter: Meter,
  source?: ParsedNode, target?: ParsedNode, excluded?: ParsedNode, budget?: RoutingCheckBudget,
): boolean => {
  const row = tree.row!;
  const clearance = tree.rowClearance!;
  const low = Math.min(start.x, end.x);
  const high = Math.max(start.x, end.x);
  const first = firstRowIntersection(tree, low, meter, budget);
  if (first < 0) return true;
  for (let index = first; index < row.length; index += 1) {
    if (!reserveSegmentCheck(meter, budget)) return true;
    const node = row[index]!;
    if (node.localBounds.x - clearance >= high) return false;
    if (node === excluded) continue;
    if (node === source || node === target) {
      if (intersectsSegment(start, end, node.localBounds)) return true;
    } else return true;
  }
  return false;
};

const indexedSegmentBlocked = (
  tree: ObstacleTree | undefined,
  start: Point,
  end: Point,
  meter: Meter,
  source?: ParsedNode,
  target?: ParsedNode,
  excluded?: ParsedNode,
  budget?: RoutingCheckBudget,
): boolean => {
  if (!tree) return false;
  if (!reserveSegmentCheck(meter, budget)) return true;
  if (!intersectsSegment(start, end, tree.bounds)) return false;
  if (tree.row) return rowSegmentBlocked(tree, start, end, meter, source, target, excluded, budget);
  if (tree.node) {
    if (tree.node === excluded) return false;
    return intersectsSegment(start, end, tree.node === source || tree.node === target ? tree.node.localBounds : tree.bounds);
  }
  return indexedSegmentBlocked(tree.first, start, end, meter, source, target, excluded, budget)
    || indexedSegmentBlocked(tree.second, start, end, meter, source, target, excluded, budget);
};

const indexedRectangleBlocked = (
  tree: ObstacleTree | undefined, area: Bounds, excluded: ParsedNode, meter: Meter,
): boolean => {
  if (!tree) return false;
  meter.tick();
  if (area.x >= right(tree.bounds) || right(area) <= tree.bounds.x
    || area.y >= bottom(tree.bounds) || bottom(area) <= tree.bounds.y) return false;
  if (tree.node) return tree.node !== excluded;
  if (tree.row) {
    const row = tree.row;
    const clearance = tree.rowClearance!;
    const first = firstRowIntersection(tree, area.x, meter);
    for (let index = first; index < row.length; index += 1) {
      meter.tick();
      const node = row[index]!;
      if (node.localBounds.x - clearance >= right(area)) return false;
      if (node !== excluded) return true;
    }
    return false;
  }
  return indexedRectangleBlocked(tree.first, area, excluded, meter)
    || indexedRectangleBlocked(tree.second, area, excluded, meter);
};

const outwardStrip = (bounds: Bounds, side: EdgeRoutingSide, distance: number): Bounds => {
  switch (side) {
    case 'left': return { x: bounds.x - distance, y: bounds.y, width: distance, height: bounds.height };
    case 'right': return { x: right(bounds), y: bounds.y, width: distance, height: bounds.height };
    case 'top': return { x: bounds.x, y: bounds.y - distance, width: bounds.width, height: distance };
    case 'bottom': return { x: bounds.x, y: bottom(bounds), width: bounds.width, height: distance };
  }
};

interface RoutingScope {
  readonly nodes: ParsedNode[];
  readonly obstacles: ObstacleTree | undefined;
  nodesOrdered?: boolean;
}

const routingScopes = (input: ParsedInput, meter: Meter): Map<string, RoutingScope> => {
  const nodesByWorkflow = input.nodesByWorkflow;
  const scopes = new Map<string, RoutingScope>();
  for (const [workflow, nodes] of nodesByWorkflow) {
    scopes.set(workflow, { nodes, obstacles: obstacleTree(nodes, input.options.obstacleClearance, meter) });
  }
  return scopes;
};

const allocatePorts = (input: ParsedInput, scopes: Map<string, RoutingScope>, meter: Meter): Map<string, EndpointAllocation> => {
  const nodes = input.nodeByScopeId;
  const clearSides = new Map<ParsedNode, Partial<Record<EdgeRoutingSide, boolean>>>();
  const allocations: EndpointAllocation[] = [];
  const byNode = new Map<ParsedNode, EndpointAllocation[]>();
  type SideRange = { low: number; high: number; spaced: boolean };
  const perimeterRanges = new Map<ParsedNode, Partial<Record<EdgeRoutingSide, SideRange>>>();
  for (const route of input.routes) {
    meter.tick();
    const source = nodes.get(scopedKey(route.workflow, route.source))!;
    const target = nodes.get(scopedKey(route.workflow, route.target))!;
    const [sourceSide, targetSide] = preferredSides(source, target);
    const endpointPair = compareText(route.source, route.target) <= 0
      ? [route.source, route.target] : [route.target, route.source];
    const bundleKey = `${route.workflow}:${JSON.stringify(endpointPair)}`;
    const first = input.bundles.get(bundleKey);
    const ordinal = first?.bundleSize ?? 0;
    route.bundleKey = bundleKey;
    route.bundleOrdinal = ordinal;
    if (first) {
      first.bundleSize = ordinal + 1;
      if (ordinal === 1) {
        first.bundleMembers = [first, route];
        input.multiBundles.push(first);
      } else first.bundleMembers!.push(route);
    } else {
      route.bundleSize = 1;
      input.bundles.set(bundleKey, route);
    }
    allocations.push({
      route, role: 'source', node: source, side: sourceSide,
      sideChoices: alternateSides(sourceSide), sideChoiceIndex: 0,
    });
    allocations.push({
      route, role: 'target', node: target, side: targetSide,
      sideChoices: alternateSides(targetSide), sideChoiceIndex: 0,
    });
  }
  for (const allocation of allocations) {
    meter.tick();
    const nodeAllocations = byNode.get(allocation.node) ?? [];
    nodeAllocations.push(allocation);
    byNode.set(allocation.node, nodeAllocations);
  }
  let dirtyNodes = new Set(byNode.keys());
  const spacedNodes = new Set<ParsedNode>();
  const advanceSide = (allocation: EndpointAllocation): boolean => {
    meter.tick();
    if (allocation.sideChoiceIndex + 1 >= allocation.sideChoices.length) return false;
    dirtyNodes.add(allocation.node);
    spacedNodes.delete(allocation.node);
    allocation.sideChoiceIndex += 1;
    allocation.side = allocation.sideChoices[allocation.sideChoiceIndex]!;
    allocation.offset = undefined;
    allocation.point = undefined;
    allocation.exitClearance = undefined;
    allocation.sideStripClear = undefined;
    return true;
  };
  const maxPasses = allocations.length * 4 + 1;
  let allocated = false;
  for (let pass = 0; pass < maxPasses; pass += 1) {
    meter.tick();
    const buckets = new Map<string, EndpointAllocation[]>();
    const passNodes = dirtyNodes;
    dirtyNodes = new Set();
    for (const node of passNodes) {
      perimeterRanges.set(node, {});
      for (const allocation of byNode.get(node)!) {
        meter.tick();
        const key = `${scopedKey(node.workflow, node.id)}:${allocation.side}`;
        const bucket = buckets.get(key) ?? [];
        bucket.push(allocation);
        buckets.set(key, bucket);
      }
    }
    let retry = false;
    let capacityFailure: { key: string; node: ParsedNode } | undefined;
    for (const [key, bucket] of buckets) {
      meter.tick();
      // Buckets are stable subsequences of the one canonical route/role order.
      const side = bucket[0]!.side;
      const bounds = bucket[0]!.node.localBounds;
      const length = side === 'top' || side === 'bottom' ? bounds.width : bounds.height;
      const span = (bucket.length - 1) * input.options.minimumPortSpacing;
      if (span > length) {
        const capacity = Math.floor(length / input.options.minimumPortSpacing) + 1;
        let remaining = bucket.length - capacity;
        for (let index = bucket.length - 1; index >= 0; index -= 1) {
          const candidate = bucket[index]!;
          if (remaining > 0 && advanceSide(candidate)) remaining -= 1;
        }
        if (remaining > 0) {
          const movable = bucket.at(-1)!;
          if (!capacityFailure || compareText(key, capacityFailure.key) < 0) {
            capacityFailure = { key, node: movable.node };
          }
        }
        retry = true;
        continue;
      }
      const first = (length - span) / 2;
      const range: SideRange = { low: Infinity, high: -Infinity, spaced: true };
      let previous: number | undefined;
      bucket.forEach((allocation, index) => {
        meter.tick();
        allocation.offset = first + index * input.options.minimumPortSpacing;
        allocation.point = portPoint(allocation.node.localBounds, side, allocation.offset);
        allocation.exitClearance = undefined;
        allocation.sideStripClear = undefined;
        const position = perimeterOffset(allocation);
        if (previous !== undefined && Math.abs(position - previous) < input.options.minimumPortSpacing) range.spaced = false;
        previous = position;
        range.low = Math.min(range.low, position);
        range.high = Math.max(range.high, position);
      });
      perimeterRanges.get(bucket[0]!.node)![side] = range;
    }
    if (capacityFailure) throw new EdgeRoutingError([diagnostic(
      'INSUFFICIENT_ROUTING_PORT_CAPACITY',
      'A node side cannot fit its route ports at the configured minimum spacing.',
      `$["scene"]["nodes"][${capacityFailure.node.index}]`,
    )]);
    if (retry) continue;
    // Only a side move invalidates a node's local port order and spacing proof.
    for (const node of byNode.keys()) {
      if (spacedNodes.has(node)) continue;
      meter.tick();
      // Each side is already monotone. Only its extreme ports can be nearest
      // across a side boundary; inspect four ranges instead of sorting ports.
      const ranges = perimeterRanges.get(node)!;
      let firstRange: SideRange | undefined;
      let lastRange: SideRange | undefined;
      let perimeterProven = true;
      for (const side of ['top', 'right', 'bottom', 'left'] as const) {
        const range = ranges[side];
        if (!range) continue;
        meter.tick();
        if (!range.spaced || lastRange && range.low - lastRange.high < input.options.minimumPortSpacing) {
          perimeterProven = false;
          break;
        }
        firstRange ??= range;
        lastRange = range;
      }
      if (perimeterProven && firstRange && lastRange
        && node.localBounds.width * 2 + node.localBounds.height * 2 - lastRange.high + firstRange.low
          >= input.options.minimumPortSpacing) {
        spacedNodes.add(node);
        continue;
      }
      const nodeAllocations = [...byNode.get(node)!];
      if (nodeAllocations.length < 2) { spacedNodes.add(node); continue; }
      if (nodeAllocations.length > 1) meter.tick(nodeAllocations.length * Math.ceil(Math.log2(nodeAllocations.length)));
      nodeAllocations.sort((left, rightAllocation) => perimeterOffset(left) - perimeterOffset(rightAllocation)
        || compareText(allocationKey(left), allocationKey(rightAllocation)));
      const perimeter = nodeAllocations[0]!.node.localBounds.width * 2 + nodeAllocations[0]!.node.localBounds.height * 2;
      for (let index = 0; index < nodeAllocations.length; index += 1) {
        meter.tick();
        const current = nodeAllocations[index]!;
        const next = nodeAllocations[(index + 1) % nodeAllocations.length]!;
        const distance = index + 1 < nodeAllocations.length
          ? perimeterOffset(next) - perimeterOffset(current)
          : perimeter - perimeterOffset(current) + perimeterOffset(next);
        if (distance >= input.options.minimumPortSpacing) continue;
        const movable = compareText(allocationKey(current), allocationKey(next)) <= 0 ? next : current;
        if (!advanceSide(movable)) throw new EdgeRoutingError([diagnostic(
          'INSUFFICIENT_ROUTING_PORT_CAPACITY',
          'Adjacent-side ports cannot satisfy minimum spacing around the node perimeter.',
          `$["scene"]["nodes"][${movable.node.index}]`,
        )]);
        retry = true;
        break;
      }
      if (retry) break;
      spacedNodes.add(node);
    }
    if (retry) continue;
    const occupied = new Map<string, EndpointAllocation>();
    for (const allocation of allocations) {
      meter.tick();
      const key = `${allocation.node.workflow}:${pointKey(allocation.point!)}`;
      const prior = occupied.get(key);
      if (!prior) { occupied.set(key, allocation); continue; }
      if (!advanceSide(allocation) && !advanceSide(prior)) {
        throw new EdgeRoutingError([diagnostic(
          'INSUFFICIENT_ROUTING_PORT_CAPACITY',
          'Workflow-scoped endpoint anchors cannot be made unique at the configured spacing.',
          `$["scene"]["nodes"][${allocation.node.index}]`,
        )]);
      }
      retry = true;
      break;
    }
    if (!retry) {
      for (const allocation of allocations) {
        if (allocation.exitClearance !== undefined) continue;
        meter.tick();
        const scope = scopes.get(allocation.node.workflow)!;
        let sides = clearSides.get(allocation.node);
        if (!sides) { sides = {}; clearSides.set(allocation.node, sides); }
        let clear = sides[allocation.side];
        if (clear === undefined) {
          meter.tick();
          const tree = scope.obstacles;
          if (tree?.row) {
            meter.tick();
            const index = tree.rowPositions!.get(allocation.node)!;
            const previous = tree.row[index - 1];
            const next = tree.row[index + 1];
            const previousEdge = previous ? right(previous.localBounds) + tree.rowClearance! : -Infinity;
            const nextEdge = next ? next.localBounds.x - tree.rowClearance! : Infinity;
            const bounds = allocation.node.localBounds;
            const distance = input.options.laneSpacing;
            if (allocation.side === 'right') clear = previousEdge <= right(bounds) && nextEdge >= right(bounds) + distance;
            else if (allocation.side === 'left') clear = previousEdge <= bounds.x - distance && nextEdge >= bounds.x;
            else clear = tree.rowClearance === 0 || previousEdge <= bounds.x && nextEdge >= right(bounds);
          } else {
            clear = !indexedRectangleBlocked(
              tree, outwardStrip(allocation.node.localBounds, allocation.side, input.options.laneSpacing),
              allocation.node, meter,
            );
          }
          sides[allocation.side] = clear;
        }
        // A clear complete side strip proves every port on that side can leave.
        // An obstructed strip still uses the exact individual segment test.
        if (clear) {
          allocation.exitClearance = input.options.laneSpacing;
          allocation.sideStripClear = true;
          continue;
        }
        const stub = outwardPoint(allocation.point!, allocation.side, input.options.laneSpacing);
        if (!indexedSegmentBlocked(scope.obstacles, allocation.point!, stub, meter, undefined, undefined, allocation.node)) {
          allocation.exitClearance = input.options.laneSpacing;
          continue;
        }
        if (!advanceSide(allocation)) throw new EdgeRoutingError([diagnostic(
          'INSUFFICIENT_ROUTING_PORT_CAPACITY',
          'A port cannot leave its node outward without entering another node clearance envelope.',
          `$["scene"]["nodes"][${allocation.node.index}]`,
        )]);
        retry = true;
      }
    }
    if (!retry) { allocated = true; break; }
  }
  if (!allocated) throw new EdgeRoutingError([diagnostic(
    'INSUFFICIENT_ROUTING_PORT_CAPACITY',
    'Endpoint allocation exceeded its deterministic alternate-anchor limit.',
    '$["scene"]["routes"]',
  )]);
  const result = new Map<string, EndpointAllocation>();
  for (const allocation of allocations) {
    meter.tick();
    result.set(`${scopedKey(allocation.route.workflow, allocation.route.id)}:${allocation.role}`, allocation);
  }
  return result;
};

const expand = (bounds: Bounds, clearance: number): Bounds => ({
  x: bounds.x - clearance,
  y: bounds.y - clearance,
  width: bounds.width + clearance * 2,
  height: bounds.height + clearance * 2,
});
const right = (bounds: Bounds): number => bounds.x + bounds.width;
const bottom = (bounds: Bounds): number => bounds.y + bounds.height;
const pointInside = (point: Point, obstacle: Bounds): boolean => (
  point.x > obstacle.x && point.x < right(obstacle) && point.y > obstacle.y && point.y < bottom(obstacle)
);
const segmentBlocked = (start: Point, end: Point, obstacles: readonly Bounds[], meter?: Meter): boolean => {
  for (const obstacle of obstacles) {
    meter?.tick();
    if (start.x === end.x) {
      if (start.x > obstacle.x && start.x < right(obstacle)
        && Math.max(start.y, end.y) > obstacle.y && Math.min(start.y, end.y) < bottom(obstacle)) return true;
    } else if (start.y === end.y
      && start.y > obstacle.y && start.y < bottom(obstacle)
      && Math.max(start.x, end.x) > obstacle.x && Math.min(start.x, end.x) < right(obstacle)) return true;
  }
  return false;
};

type Direction = 'h' | 'v' | 'start';
interface SearchState {
  point: Point;
  direction: Direction;
  distance: number;
  bends: number;
  points: Point[];
  key: string;
  sequence: string;
}

const pointKey = (point: Point): string => `${point.x},${point.y}`;
const sequenceKey = (points: readonly Point[]): string => JSON.stringify(points.map(point => [point.x, point.y]));
const compareState = (left: SearchState, rightState: SearchState): number => (
  left.distance - rightState.distance || left.bends - rightState.bends || compareText(left.sequence, rightState.sequence)
);

class StateHeap {
  private readonly values: SearchState[] = [];
  private compare(left: SearchState, rightState: SearchState): number {
    return compareState(left, rightState);
  }
  get length(): number { return this.values.length; }
  push(value: SearchState): void {
    this.values.push(value);
    let index = this.values.length - 1;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (this.compare(this.values[parent]!, value) <= 0) break;
      this.values[index] = this.values[parent]!;
      index = parent;
    }
    this.values[index] = value;
  }
  pop(): SearchState {
    const first = this.values[0]!;
    const last = this.values.pop()!;
    if (this.values.length === 0) return first;
    let index = 0;
    while (true) {
      const left = index * 2 + 1;
      const rightIndex = left + 1;
      if (left >= this.values.length) break;
      const child = rightIndex < this.values.length && this.compare(this.values[rightIndex]!, this.values[left]!) < 0 ? rightIndex : left;
      if (this.compare(last, this.values[child]!) <= 0) break;
      this.values[index] = this.values[child]!;
      index = child;
    }
    this.values[index] = last;
    return first;
  }
}

const simplify = (points: readonly Point[]): Point[] => {
  const result: Point[] = [];
  for (const point of points) {
    const previous = result[result.length - 1];
    if (previous && previous.x === point.x && previous.y === point.y) continue;
    const before = result[result.length - 2];
    if (before && previous && ((before.x === previous.x && previous.x === point.x)
      || (before.y === previous.y && previous.y === point.y))) result[result.length - 1] = point;
    else result.push(point);
  }
  return result;
};

const insideFrame = (point: Point, frame: Bounds): boolean => (
  point.x >= frame.x && point.x <= right(frame) && point.y >= frame.y && point.y <= bottom(frame)
);

const pathIsValid = (
  points: readonly Point[],
  start: Point,
  end: Point,
  obstacles: readonly Bounds[],
  frame: Bounds | undefined,
  meter: Meter,
): boolean => {
  meter.tick(points.length + 1);
  if (points.length < 2 || pointKey(points[0]!) !== pointKey(start) || pointKey(points.at(-1)!) !== pointKey(end)) return false;
  for (const point of points) {
    meter.tick();
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || (frame && !insideFrame(point, frame))) return false;
  }
  for (let index = 1; index < points.length; index += 1) {
    meter.tick();
    const previous = points[index - 1]!;
    const point = points[index]!;
    if (previous.x !== point.x && previous.y !== point.y) return false;
    if (segmentBlocked(previous, point, obstacles, meter)) return false;
  }
  return true;
};

const splitLongestSegment = (points: readonly Point[]): Point[] => {
  if (points.length >= 4) return [...points];
  let selected = 1;
  let length = -1;
  for (let index = 1; index < points.length; index += 1) {
    const current = Math.abs(points[index]!.x - points[index - 1]!.x) + Math.abs(points[index]!.y - points[index - 1]!.y);
    if (current > length) { length = current; selected = index; }
  }
  const before = points[selected - 1]!;
  const after = points[selected]!;
  const middle = before.x === after.x
    ? { x: before.x, y: (before.y + after.y) / 2 }
    : { x: (before.x + after.x) / 2, y: before.y };
  const result = [...points.slice(0, selected), middle, ...points.slice(selected)];
  return result.length >= 4 ? result : splitLongestSegment(result);
};

const findPath = (
  start: Point,
  end: Point,
  obstacles: readonly Bounds[],
  frame: Bounds | undefined,
  meter?: Meter,
  limitState?: { exhausted: boolean },
): Point[] | undefined => {
  const xs = new Set<number>([start.x, end.x]);
  const ys = new Set<number>([start.y, end.y]);
  if (frame) { xs.add(frame.x); xs.add(right(frame)); ys.add(frame.y); ys.add(bottom(frame)); }
  for (const obstacle of obstacles) {
    meter?.tick();
    xs.add(obstacle.x); xs.add(right(obstacle)); ys.add(obstacle.y); ys.add(bottom(obstacle));
  }
  if (xs.size > MAX_SEARCH_COORDINATES || ys.size > MAX_SEARCH_COORDINATES) {
    if (limitState) limitState.exhausted = true;
    return undefined;
  }
  meter?.tick(xs.size + ys.size);
  const xValues = [...xs].filter(value => !frame || (value >= frame.x && value <= right(frame)));
  const yValues = [...ys].filter(value => !frame || (value >= frame.y && value <= bottom(frame)));
  if (xValues.length > 1) meter?.tick(xValues.length * Math.ceil(Math.log2(xValues.length)));
  if (yValues.length > 1) meter?.tick(yValues.length * Math.ceil(Math.log2(yValues.length)));
  xValues.sort((a, b) => a - b);
  yValues.sort((a, b) => a - b);
  if (xValues.length * yValues.length > MAX_SEARCH_GRID_POINTS) {
    if (limitState) limitState.exhausted = true;
    return undefined;
  }
  const pointsByKey = new Map<string, Point>();
  const byX = new Map<number, Point[]>();
  const byY = new Map<number, Point[]>();
  for (const x of xValues) for (const y of yValues) {
    meter?.tick();
    const point = { x, y };
    if (obstacles.some(obstacle => { meter?.tick(); return pointInside(point, obstacle); })) continue;
    pointsByKey.set(pointKey(point), point);
    const column = byX.get(x) ?? []; column.push(point); byX.set(x, column);
    const row = byY.get(y) ?? []; row.push(point); byY.set(y, row);
  }
  if (!pointsByKey.has(pointKey(start)) || !pointsByKey.has(pointKey(end))) return undefined;
  for (const column of byX.values()) {
    if (column.length > 1) meter?.tick(column.length * Math.ceil(Math.log2(column.length)));
    column.sort((a, b) => a.y - b.y);
  }
  for (const row of byY.values()) {
    if (row.length > 1) meter?.tick(row.length * Math.ceil(Math.log2(row.length)));
    row.sort((a, b) => a.x - b.x);
  }
  const neighbours = new Map<string, Point[]>();
  let graphEdges = 0;
  const linkAdjacent = (line: readonly Point[]): void => {
    for (let index = 1; index < line.length; index += 1) {
      meter?.tick();
      const first = line[index - 1]!;
      const second = line[index]!;
      if (segmentBlocked(first, second, obstacles, meter)) continue;
      graphEdges += 2;
      if (graphEdges > MAX_SEARCH_GRAPH_EDGES) return;
      const firstList = neighbours.get(pointKey(first)) ?? []; firstList.push(second); neighbours.set(pointKey(first), firstList);
      const secondList = neighbours.get(pointKey(second)) ?? []; secondList.push(first); neighbours.set(pointKey(second), secondList);
    }
  };
  for (const column of byX.values()) linkAdjacent(column);
  for (const row of byY.values()) linkAdjacent(row);
  if (graphEdges > MAX_SEARCH_GRAPH_EDGES) {
    if (limitState) limitState.exhausted = true;
    return undefined;
  }
  for (const list of neighbours.values()) {
    if (list.length > 1) meter?.tick(list.length * Math.ceil(Math.log2(list.length)));
    list.sort((left, rightState) => compareText(pointKey(left), pointKey(rightState)));
  }

  const heap = new StateHeap();
  heap.push({
    point: start, direction: 'start', distance: 0, bends: 0, points: [start],
    key: `${pointKey(start)}:start`, sequence: pointKey(start),
  });
  const best = new Map<string, readonly [number, number, string]>();
  let stateCount = 1;
  let retainedPathPoints = 1;
  while (heap.length > 0) {
    meter?.tick();
    const current = heap.pop();
    meter?.tick(current.points.length);
    const currentSequence = current.sequence;
    const known = best.get(current.key);
    if (known && (known[0] < current.distance || (known[0] === current.distance && known[1] < current.bends)
      || (known[0] === current.distance && known[1] === current.bends && known[2] <= currentSequence))) continue;
    best.set(current.key, [current.distance, current.bends, currentSequence]);
    if (current.point.x === end.x && current.point.y === end.y) return simplify(current.points);
    for (const next of neighbours.get(pointKey(current.point)) ?? []) {
      meter?.tick();
      const direction: Direction = current.point.x === next.x ? 'v' : 'h';
      const distance = current.distance + Math.abs(next.x - current.point.x) + Math.abs(next.y - current.point.y);
      const bends = current.bends + (current.direction !== 'start' && current.direction !== direction ? 1 : 0);
      meter?.tick(current.points.length + 1);
      const points = [...current.points, next];
      stateCount += 1;
      retainedPathPoints += points.length;
      if (stateCount > MAX_SEARCH_STATES || retainedPathPoints > MAX_RETAINED_PATH_POINTS) {
        if (limitState) limitState.exhausted = true;
        return undefined;
      }
      heap.push({
        point: next, direction, distance, bends, points,
        key: `${pointKey(next)}:${direction}`, sequence: `${current.sequence}|${pointKey(next)}`,
      });
    }
  }
  return undefined;
};

const pathDistance = (points: readonly Point[]): number => points.slice(1).reduce((total, point, index) => (
  total + Math.abs(point.x - points[index]!.x) + Math.abs(point.y - points[index]!.y)
), 0);
const pathBends = (points: readonly Point[]): number => points.slice(2).reduce((total, point, index) => {
  const first = points[index]!;
  const second = points[index + 1]!;
  return total + ((first.x === second.x) !== (second.x === point.x) ? 1 : 0);
}, 0);

const boundedExteriorPath = (
  start: Point,
  end: Point,
  obstacles: readonly Bounds[],
  frame: Bounds,
  margin: number,
  meter: Meter,
  budget: { candidates: number; segmentChecks: number },
  wrapCandidate: (path: readonly Point[]) => readonly Point[] | undefined,
): Point[] | undefined => {
  if (obstacles.length > MAX_FALLBACK_OBSTACLES) return undefined;
  let left = frame.x;
  let top = frame.y;
  let rightEdge = right(frame);
  let bottomEdge = bottom(frame);
  for (const obstacle of obstacles) {
    meter.tick();
    left = Math.min(left, obstacle.x);
    top = Math.min(top, obstacle.y);
    rightEdge = Math.max(rightEdge, right(obstacle));
    bottomEdge = Math.max(bottomEdge, bottom(obstacle));
  }
  left -= margin; top -= margin; rightEdge += margin; bottomEdge += margin;
  if ([left, top, rightEdge, bottomEdge].some(value => !Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER)) {
    throw new EdgeRoutingError([diagnostic(
      'INVALID_ROUTING_GEOMETRY',
      'Derived fallback coordinates must remain finite and safely representable.',
      '$["options"]',
    )]);
  }
  type ExteriorSide = 'top' | 'right' | 'bottom' | 'left';
  const connectors = (point: Point, side: ExteriorSide): readonly Point[][] => {
    if (side === 'top') return [
      [point, { x: point.x, y: top }],
      [point, { x: left, y: point.y }, { x: left, y: top }],
      [point, { x: rightEdge, y: point.y }, { x: rightEdge, y: top }],
    ];
    if (side === 'right') return [
      [point, { x: rightEdge, y: point.y }],
      [point, { x: point.x, y: top }, { x: rightEdge, y: top }],
      [point, { x: point.x, y: bottomEdge }, { x: rightEdge, y: bottomEdge }],
    ];
    if (side === 'bottom') return [
      [point, { x: point.x, y: bottomEdge }],
      [point, { x: left, y: point.y }, { x: left, y: bottomEdge }],
      [point, { x: rightEdge, y: point.y }, { x: rightEdge, y: bottomEdge }],
    ];
    return [
      [point, { x: left, y: point.y }],
      [point, { x: point.x, y: top }, { x: left, y: top }],
      [point, { x: point.x, y: bottomEdge }, { x: left, y: bottomEdge }],
    ];
  };
  const candidates: Point[][] = [];
  const appendCandidate = (candidate: Point[]): void => {
    meter.tick();
    if (budget.candidates >= MAX_FALLBACK_CANDIDATES) return;
    candidates.push(simplify(candidate));
    budget.candidates += 1;
  };
  const sides: readonly ExteriorSide[] = ['top', 'right', 'bottom', 'left'];
  for (const side of sides) for (const startConnector of connectors(start, side)) {
    for (const endConnector of connectors(end, side)) {
      if (budget.candidates >= MAX_FALLBACK_CANDIDATES) break;
      const reversedEnd = [...endConnector].reverse();
      appendCandidate([...startConnector, reversedEnd[0]!, ...reversedEnd.slice(1)]);
    }
  }
  for (const delta of [-margin, margin]) {
    appendCandidate([start, { x: start.x + delta, y: start.y }, { x: start.x + delta, y: end.y }, end]);
    appendCandidate([start, { x: start.x, y: start.y + delta }, { x: end.x, y: start.y + delta }, end]);
  }
  // A port can face an obstacle even though a collision-free escape exists along
  // that obstacle's boundary. These capped doglegs add that case without rebuilding
  // the Cartesian visibility grid used by preferred routing.
  for (const obstacle of obstacles) {
    for (const y of [obstacle.y, bottom(obstacle)]) {
      appendCandidate([start, { x: left, y: start.y }, { x: left, y }, { x: end.x, y }, end]);
      appendCandidate([start, { x: rightEdge, y: start.y }, { x: rightEdge, y }, { x: end.x, y }, end]);
      appendCandidate([start, { x: start.x, y }, { x: left, y }, { x: left, y: end.y }, end]);
      appendCandidate([start, { x: start.x, y }, { x: rightEdge, y }, { x: rightEdge, y: end.y }, end]);
    }
    for (const x of [obstacle.x, right(obstacle)]) {
      appendCandidate([start, { x: start.x, y: top }, { x, y: top }, { x, y: end.y }, end]);
      appendCandidate([start, { x: start.x, y: bottomEdge }, { x, y: bottomEdge }, { x, y: end.y }, end]);
      appendCandidate([start, { x, y: start.y }, { x, y: top }, { x: end.x, y: top }, end]);
      appendCandidate([start, { x, y: start.y }, { x, y: bottomEdge }, { x: end.x, y: bottomEdge }, end]);
    }
  }
  meter.tick(candidates.length * 16);
  const orderedCandidates = candidates.map(points => ({
    points, distance: pathDistance(points), bends: pathBends(points), sequence: sequenceKey(points),
  }));
  if (orderedCandidates.length > 1) meter.tick(orderedCandidates.length * Math.ceil(Math.log2(orderedCandidates.length)) * 4);
  orderedCandidates.sort((first, second) => (
    first.distance - second.distance || first.bends - second.bends || compareText(first.sequence, second.sequence)
  ));
  for (const { points: candidate } of orderedCandidates) {
    const wrapped = wrapCandidate(candidate);
    if (!wrapped) continue;
    const possibleChecks = Math.max(0, wrapped.length - 1) * obstacles.length;
    if (budget.segmentChecks + possibleChecks > MAX_FALLBACK_SEGMENT_CHECKS) break;
    budget.segmentChecks += possibleChecks;
    meter.tick(possibleChecks + 1);
    if (pathIsValid(wrapped, wrapped[0]!, wrapped.at(-1)!, obstacles, undefined, meter)) return candidate;
  }
  return undefined;
};

interface RoutedDraft {
  route: ParsedRoute;
  source: EndpointAllocation;
  target: EndpointAllocation;
  laneIndex: number;
  points: readonly Point[];
  freshPoints: boolean;
}

const pathsConflict = (
  leftPath: readonly Point[],
  rightPath: readonly Point[],
  spacing: number,
  meter?: Meter,
): boolean => {
  for (let leftIndex = 1; leftIndex < leftPath.length; leftIndex += 1) {
    const leftStart = leftPath[leftIndex - 1]!;
    const leftEnd = leftPath[leftIndex]!;
    for (let rightIndex = 1; rightIndex < rightPath.length; rightIndex += 1) {
      meter?.tick();
      const rightStart = rightPath[rightIndex - 1]!;
      const rightEnd = rightPath[rightIndex]!;
      const horizontalOverlap = Math.min(Math.max(leftStart.x, leftEnd.x), Math.max(rightStart.x, rightEnd.x))
        > Math.max(Math.min(leftStart.x, leftEnd.x), Math.min(rightStart.x, rightEnd.x));
      if (leftStart.y === leftEnd.y && rightStart.y === rightEnd.y && horizontalOverlap
        && Math.abs(leftStart.y - rightStart.y) < spacing) return true;
      const verticalOverlap = Math.min(Math.max(leftStart.y, leftEnd.y), Math.max(rightStart.y, rightEnd.y))
        > Math.max(Math.min(leftStart.y, leftEnd.y), Math.min(rightStart.y, rightEnd.y));
      if (leftStart.x === leftEnd.x && rightStart.x === rightEnd.x && verticalOverlap
        && Math.abs(leftStart.x - rightStart.x) < spacing) return true;
    }
  }
  return false;
};

interface LaneSegment {
  readonly low: number;
  readonly high: number;
}

const laneOverlap = (
  segments: readonly LaneSegment[], low: number, high: number, meter: Meter, hint?: { first: number },
): boolean => {
  if (high <= low) return false;
  let first = 0; let last = segments.length;
  while (first < last) {
    meter.tick();
    const middle = first + Math.floor((last - first) / 2);
    if (segments[middle]!.high <= low) first = middle + 1;
    else last = middle;
  }
  if (hint) hint.first = first > 0 && segments[first - 1]!.high === low ? first - 1 : first;
  meter.tick();
  return first < segments.length && segments[first]!.low < high;
};

const retainLaneInterval = (
  segments: LaneSegment[], low: number, high: number, meter: Meter, admittedFirst?: number,
): void => {
  if (high <= low) return;
  let first = admittedFirst ?? 0;
  if (admittedFirst === undefined) {
    let last = segments.length;
    while (first < last) {
      meter.tick();
      const middle = first + Math.floor((last - first) / 2);
      if (segments[middle]!.high < low) first = middle + 1;
      else last = middle;
    }
  }
  let end = first;
  while (end < segments.length && segments[end]!.low <= high) {
    meter.tick();
    low = Math.min(low, segments[end]!.low); high = Math.max(high, segments[end]!.high);
    end += 1;
  }
  // Account the actual shifted suffix before the proportional array operation.
  meter.tick(segments.length - end + 1);
  segments.splice(first, end - first, { low, high });
};

class RoutingLanes {
  private readonly horizontal = new Map<number, LaneSegment[]>();
  private readonly vertical = new Map<number, LaneSegment[]>();
  private readonly bundles = new Map<string, Point[][]>();
  private readonly insertionHints = new WeakMap<LaneSegment[], { low: number; high: number; first: number }>();
  private readonly futureStubs = new Map<ParsedRoute, readonly [readonly Point[], readonly Point[]]>();

  reserveStub(route: ParsedRoute, allocations: ReadonlyMap<string, EndpointAllocation>, spacing: number, meter: Meter): void {
    meter.tick(6);
    const key = scopedKey(route.workflow, route.id);
    const source = allocations.get(`${key}:source`)!;
    const target = allocations.get(`${key}:target`)!;
    const distance = spacing * (route.bundleOrdinal! + 1);
    this.futureStubs.set(route, [
      [source.point!, outwardPoint(source.point!, source.side, distance)],
      [target.point!, outwardPoint(target.point!, target.side, distance)],
    ]);
  }

  beginRoute(route: ParsedRoute, meter: Meter): void {
    if (this.futureStubs.size === 0) return;
    meter.tick();
    this.futureStubs.delete(route);
  }

  conflicts(points: readonly Point[], bundle: string, spacing: number, meter: Meter): boolean {
    for (let index = 1; index < points.length; index += 1) {
      meter.tick();
      const start = points[index - 1]!;
      const end = points[index]!;
      const horizontal = start.y === end.y;
      const coordinate = horizontal ? start.y : start.x;
      const low = Math.min(horizontal ? start.x : start.y, horizontal ? end.x : end.y);
      const high = Math.max(horizontal ? start.x : start.y, horizontal ? end.x : end.y);
      const lanes = horizontal ? this.horizontal : this.vertical;
      const existing = lanes.get(coordinate);
      if (existing) {
        const hint = { low, high, first: 0 };
        if (laneOverlap(existing, low, high, meter, hint)) return true;
        this.insertionHints.set(existing, hint);
      }
      // Below one, distinct representable coordinates can be closer than EPSILON.
      if (Math.abs(coordinate) <= 1) {
        for (const [other, segments] of lanes) {
          meter.tick();
          if (other !== coordinate && Math.abs(other - coordinate) < Number.EPSILON
            && laneOverlap(segments, low, high, meter)) return true;
        }
      }
    }
    for (const [sourceStub, targetStub] of this.futureStubs.values()) {
      meter.tick();
      if (pathsConflict(points, sourceStub, Number.EPSILON, meter)
        || pathsConflict(points, targetStub, Number.EPSILON, meter)) return true;
    }
    const bundlePaths = this.bundles.get(bundle);
    if (!bundlePaths) return false;
    meter.tick(points.length);
    const interior = points.slice(1, -1);
    return bundlePaths.some(path => pathsConflict(interior, path, spacing, meter));
  }

  add(points: readonly Point[], bundle: string, meter: Meter, retainBundle: boolean): void {
    meter.tick(points.length);
    for (let index = 1; index < points.length; index += 1) {
      const start = points[index - 1]!;
      const end = points[index]!;
      const horizontal = start.y === end.y;
      const coordinate = horizontal ? start.y : start.x;
      const lanes = horizontal ? this.horizontal : this.vertical;
      const segments = lanes.get(coordinate) ?? [];
      const low = Math.min(horizontal ? start.x : start.y, horizontal ? end.x : end.y);
      const high = Math.max(horizontal ? start.x : start.y, horizontal ? end.x : end.y);
      const hint = this.insertionHints.get(segments);
      retainLaneInterval(
        segments, low, high, meter, hint?.low === low && hint.high === high ? hint.first : undefined,
      );
      this.insertionHints.delete(segments);
      lanes.set(coordinate, segments);
    }
    // A singleton has no later same-bundle consumer. Do not copy its interior
    // solely to populate a lookup that cannot be read.
    if (retainBundle) {
      meter.tick(points.length);
      const bundlePaths = this.bundles.get(bundle) ?? [];
      bundlePaths.push(points.slice(1, -1));
      this.bundles.set(bundle, bundlePaths);
    }
  }
}

const corridorFraction = (ordinal: number, meter: Meter): number => {
  let fraction = 0;
  let scale = 0.5;
  for (let value = ordinal + 1; value > 0; value = Math.floor(value / 2)) {
    meter.tick();
    fraction += (value % 2) * scale;
    scale /= 2;
  }
  return fraction;
};

const retainsOutwardStub = (anchor: Point, turn: Point, side: EdgeRoutingSide, distance: number): boolean => {
  if (Math.abs(turn.x - anchor.x) + Math.abs(turn.y - anchor.y) < distance) return false;
  if (side === 'top') return turn.x === anchor.x && turn.y < anchor.y;
  if (side === 'right') return turn.y === anchor.y && turn.x > anchor.x;
  if (side === 'bottom') return turn.x === anchor.x && turn.y > anchor.y;
  return turn.y === anchor.y && turn.x < anchor.x;
};

/** A fixed set of orthogonal corridors, checked against the same obstacles and lane policy as search. */
const preferredCorridor = (
  source: EndpointAllocation,
  target: EndpointAllocation,
  stubDistance: number,
  scope: RoutingScope,
  frame: Bounds,
  lanes: RoutingLanes,
  bundle: string,
  ordinal: number,
  spacing: number,
  clearance: number,
  meter: Meter,
  budget?: RoutingCheckBudget,
): Point[] | undefined => {
  const anchorStart = source.point!;
  const anchorEnd = target.point!;
  const accept = (candidate: readonly Point[], obstaclesProven = false): Point[] | undefined => {
    if (budget) {
      if (budget.candidates >= MAX_FALLBACK_CANDIDATES || budget.segmentChecks >= MAX_FALLBACK_SEGMENT_CHECKS) return undefined;
      budget.candidates += 1;
    }
    meter.tick(candidate.length + 2);
    const points = simplify([anchorStart, ...candidate, anchorEnd]);
    if (points.length < 2 || !retainsOutwardStub(anchorStart, points[1]!, source.side, stubDistance)
      || !retainsOutwardStub(anchorEnd, points.at(-2)!, target.side, stubDistance)) return undefined;
    // Anchors are admitted ports; every other coordinate below is constructed
    // from in-frame stubs or a convex combination of admitted frame edges.
    for (let index = 1; !obstaclesProven && index < points.length; index += 1) {
      const start = points[index - 1]!;
      const end = points[index]!;
      meter.tick();
      const endpoint = index === 1 ? source : index === points.length - 1 ? target : undefined;
      const provenExit = endpoint !== undefined
        && Math.abs(end.x - start.x) + Math.abs(end.y - start.y) <= (endpoint.exitClearance ?? 0);
      if (!provenExit
        && indexedSegmentBlocked(scope.obstacles, start, end, meter, source.node, target.node, undefined, budget)) return undefined;
    }
    return lanes.conflicts(points, bundle, spacing, meter) ? undefined : points;
  };
  let exteriorCoordinates: { xs: number[]; ys: number[] } | undefined;
  const exterior = (): { xs: number[]; ys: number[] } => {
    if (exteriorCoordinates) return exteriorCoordinates;
    const fraction = corridorFraction(ordinal, meter);
    const envelope = scope.obstacles!.bounds;
    const xs: number[] = [];
    const ys: number[] = [];
    if (frame.x < envelope.x) xs.push(frame.x + (envelope.x - frame.x) * fraction);
    if (right(envelope) < right(frame)) xs.push(right(envelope) + (right(frame) - right(envelope)) * fraction);
    if (frame.y < envelope.y) ys.push(frame.y + (envelope.y - frame.y) * fraction);
    if (bottom(envelope) < bottom(frame)) ys.push(bottom(envelope) + (bottom(frame) - bottom(envelope)) * fraction);
    exteriorCoordinates = { xs, ys };
    return exteriorCoordinates;
  };
  // Stagger turns for distinct ports on a shared side without shortening a bundle's required stub.
  for (let stagger = 0; stagger < 3; stagger += 1) {
    const distance = stubDistance + stagger * spacing / 2;
    const start = outwardPoint(anchorStart, source.side, distance);
    const end = outwardPoint(anchorEnd, target.side, distance);
    if (!insideFrame(start, frame) || !insideFrame(end, frame)) continue;
    // In a disjoint uniform row, both direct doglegs must cross a complete
    // intervening clearance envelope. Prove that before allocating either path.
    let directBlocked = false;
    let directProven = false;
    const rowTree = scope.obstacles;
    const rowExitsClear = rowTree?.row !== undefined && source.sideStripClear === true && target.sideStripClear === true
      && distance <= source.exitClearance! && distance <= target.exitClearance!
      && (source.side === 'right' && target.side === 'left' || source.side === 'left' && target.side === 'right');
    meter.tick();
    if (rowTree?.row && (source.side === 'right' && target.side === 'left'
      || source.side === 'left' && target.side === 'right')
      && start.y > rowTree.bounds.y && start.y < bottom(rowTree.bounds)
      && end.y > rowTree.bounds.y && end.y < bottom(rowTree.bounds)) {
      meter.tick();
      const low = Math.min(start.x, end.x);
      const high = Math.max(start.x, end.x);
      const first = firstRowIntersection(rowTree, low, meter, budget);
      if (first < 0) return undefined;
      for (let index = first; index < rowTree.row.length; index += 1) {
        if (!reserveSegmentCheck(meter, budget)) return undefined;
        const node = rowTree.row[index]!;
        if (node.localBounds.x - rowTree.rowClearance! >= high) break;
        if (node !== source.node && node !== target.node) { directBlocked = true; break; }
      }
      directProven = !directBlocked;
    }
    if (!directBlocked && (start.x === end.x || start.y === end.y)) {
      const straight = accept([start, end], rowExitsClear && directProven);
      if (straight) return straight;
    } else if (!directBlocked) {
      const verticalFirst = accept([start, { x: start.x, y: end.y }, end], rowExitsClear && directProven);
      if (verticalFirst) return verticalFirst;
      const horizontalFirst = accept([start, { x: end.x, y: start.y }, end], rowExitsClear && directProven);
      if (horizontalFirst) return horizontalFirst;
    }
    const { xs, ys } = exterior();
    for (const x of xs) {
      meter.tick();
      // An exterior x cannot retain both outward horizontal stubs unless it
      // is outward of both anchors. Reject the turn without materializing it.
      if ((source.side === 'right' && x < start.x) || (source.side === 'left' && x > start.x)
        || (target.side === 'right' && x < end.x) || (target.side === 'left' && x > end.x)) continue;
      const path = accept([start, { x, y: start.y }, { x, y: end.y }, end]);
      if (path) return path;
    }
    for (const y of ys) {
      meter.tick();
      if ((source.side === 'bottom' && y < start.y) || (source.side === 'top' && y > start.y)
        || (target.side === 'bottom' && y < end.y) || (target.side === 'top' && y > end.y)) continue;
      const path = accept([start, { x: start.x, y }, { x: end.x, y }, end], rowExitsClear);
      if (path) return path;
    }
  }
  // Fixed paired staggers can skip a narrow but usable exit interval at one
  // endpoint. Construct each turn independently inside its actual free ray,
  // then apply the same obstacle and lane checks as every preceding corridor.
  const freeTurn = (allocation: EndpointAllocation): Point | undefined => {
    const anchor = allocation.point!;
    const vertical = allocation.side === 'top' || allocation.side === 'bottom';
    const positive = allocation.side === 'right' || allocation.side === 'bottom';
    const coordinate = vertical ? anchor.y : anchor.x;
    const perpendicular = vertical ? anchor.x : anchor.y;
    const frameEdge = vertical
      ? positive ? bottom(frame) : frame.y
      : positive ? right(frame) : frame.x;
    let available = positive ? frameEdge - coordinate : coordinate - frameEdge;
    for (const node of scope.nodes) {
      if (!reserveSegmentCheck(meter, budget)) return undefined;
      if (node === allocation.node) continue;
      const bounds = node.localBounds;
      const padding = node === source.node || node === target.node ? 0 : clearance;
      const low = (vertical ? bounds.x : bounds.y) - padding;
      const high = (vertical ? right(bounds) : bottom(bounds)) + padding;
      if (perpendicular <= low || perpendicular >= high) continue;
      const near = (vertical ? bounds.y : bounds.x) - padding;
      const far = (vertical ? bottom(bounds) : right(bounds)) + padding;
      if (positive && far > coordinate) available = Math.min(available, Math.max(0, near - coordinate));
      if (!positive && near < coordinate) available = Math.min(available, Math.max(0, coordinate - far));
    }
    const limit = Math.min(available, stubDistance + spacing);
    if (limit <= stubDistance) return undefined;
    meter.tick();
    return outwardPoint(anchor, allocation.side, stubDistance + (limit - stubDistance) / 2);
  };
  const start = freeTurn(source);
  if (!start) return undefined;
  const end = freeTurn(target);
  if (!end) return undefined;
  const verticalFirst = accept([start, { x: start.x, y: end.y }, end]);
  if (verticalFirst) return verticalFirst;
  const horizontalFirst = accept([start, { x: end.x, y: start.y }, end]);
  if (horizontalFirst) return horizontalFirst;
  const { xs, ys } = exterior();
  for (const x of xs) {
    meter.tick();
    if ((source.side === 'right' && x < start.x) || (source.side === 'left' && x > start.x)
      || (target.side === 'right' && x < end.x) || (target.side === 'left' && x > end.x)) continue;
    const path = accept([start, { x, y: start.y }, { x, y: end.y }, end]);
    if (path) return path;
  }
  for (const y of ys) {
    meter.tick();
    if ((source.side === 'bottom' && y < start.y) || (source.side === 'top' && y > start.y)
      || (target.side === 'bottom' && y < end.y) || (target.side === 'top' && y > end.y)) continue;
    const path = accept([start, { x: start.x, y }, { x: end.x, y }, end]);
    if (path) return path;
  }
  return undefined;
};

const routeAll = (
  input: ParsedInput,
  scopes: Map<string, RoutingScope>,
  allocations: Map<string, EndpointAllocation>,
  meter: Meter,
  fallback: boolean,
  reusePreferredScopes = false,
): { routes: RoutedDraft[]; usedExterior: boolean; usedSearchLimit: boolean; preferredPasses?: Map<string, PreferredScopePass> } => {
  const nodes = input.nodeByScopeId;
  const workflows = input.workflowByKey;
  const ordered = input.routes;
  const routes: RoutedDraft[] = [];
  const routesByWorkflow = new Map<string, RoutedDraft[]>();
  const lanesByWorkflow = new Map<string, RoutingLanes>();
  let usedExterior = false;
  let usedSearchLimit = false;
  const fallbackByWorkflow = new Map<string, {
    routes: number;
    routeObstacleWork: number;
    budget: { candidates: number; segmentChecks: number };
  }>();
  const preferredPasses = reusePreferredScopes && !fallback ? preferredScopePasses(input, allocations) : undefined;
  // A longer bundled stub is mandatory, not a corridor preference. Reserve
  // future bundled endpoints before earlier paths can consume their only exit.
  // Singleton bundles require neither stub storage nor another route traversal.
  for (const bundle of input.multiBundles) {
    meter.tick();
    const lanes = lanesByWorkflow.get(bundle.workflow) ?? new RoutingLanes();
    lanesByWorkflow.set(bundle.workflow, lanes);
    for (const route of bundle.bundleMembers!) lanes.reserveStub(route, allocations, input.options.laneSpacing, meter);
  }
  for (const route of ordered) {
    const pass = preferredPasses?.get(route.workflow);
    if (pass !== undefined && pass.drafts.length === 0) {
      // If the whole contiguous scope cannot finish, leave the allowance untouched
      // and run the ordinary ordered kernel so its first refusal/fallback stays exact.
      pass.reuse = pass.previous !== undefined && pass.previous.operationDelta <= meter.limit - meter.used;
    }
    const routeStarted = meter.used;
    meter.tick();
    const routeKey = scopedKey(route.workflow, route.id);
    const source = allocations.get(`${routeKey}:source`)!;
    const target = allocations.get(`${routeKey}:target`)!;
    const sourceNode = nodes.get(scopedKey(route.workflow, route.source))!;
    const targetNode = nodes.get(scopedKey(route.workflow, route.target))!;
    if (pass?.reuse) {
      const index = pass.drafts.length;
      meter.tick(pass.previous!.charges[index]! - 1); // the route tick above is already charged
      const draft: RoutedDraft = {
        route, source, target, laneIndex: route.bundleOrdinal!,
        points: pass.previous!.paths[index]!, freshPoints: true,
      };
      routes.push(draft);
      pass.drafts.push(draft);
      continue;
    }
    const scope = scopes.get(route.workflow)!;
    const scopeRoutes = routesByWorkflow.get(route.workflow) ?? [];
    const lanes = lanesByWorkflow.get(route.workflow) ?? new RoutingLanes();
    lanes.beginRoute(route, meter);
    routesByWorkflow.set(route.workflow, scopeRoutes);
    lanesByWorkflow.set(route.workflow, lanes);
    let obstacles: Bounds[] | undefined;
    const routeObstacles = (): Bounds[] => {
      if (obstacles) return obstacles;
      if (!scope.nodesOrdered) {
        meter.tick(scope.nodes.length * Math.ceil(Math.log2(scope.nodes.length)));
        scope.nodes.sort((first, second) => compareText(first.id, second.id));
        scope.nodesOrdered = true;
      }
      meter.tick(scope.nodes.length);
      // Ports lie on exact endpoint bounds; unrelated nodes retain their clearance envelope.
      obstacles = scope.nodes.map(node => node === sourceNode || node === targetNode
        ? node.localBounds : expand(node.localBounds, input.options.obstacleClearance));
      return obstacles;
    };
    const owner = workflows.get(route.workflow)!;
    const frame = { x: 0, y: 0, width: owner.bounds.width, height: owner.bounds.height };
    const isSelf = sourceNode === targetNode;
    const anchorStart = source.point!;
    const anchorEnd = target.point!;
    const bundleLaneIndex = route.bundleOrdinal!;
    const bundleKey = route.bundleKey!;
    const stubDistance = input.options.laneSpacing * (bundleLaneIndex + 1);
    const stubStart = outwardPoint(anchorStart, source.side, stubDistance);
    const stubEnd = outwardPoint(anchorEnd, target.side, stubDistance);
    const stubsCollisionFree = (stubDistance <= (source.exitClearance ?? 0)
      || !indexedSegmentBlocked(scope.obstacles, anchorStart, stubStart, meter, sourceNode, targetNode))
      && (stubDistance <= (target.exitClearance ?? 0)
        || !indexedSegmentBlocked(scope.obstacles, stubEnd, anchorEnd, meter, sourceNode, targetNode));
    const start = stubStart;
    const end = stubEnd;
    let fallbackRegistered = false;
    let lanesProven = false;
    const boundedFallback = (): Point[] | undefined => {
      usedExterior = true;
      const scopeFallback = fallbackByWorkflow.get(route.workflow) ?? {
        routes: 0, routeObstacleWork: 0, budget: { candidates: 0, segmentChecks: 0 },
      };
      if (!fallbackRegistered) {
        if (scope.nodes.length > MAX_FALLBACK_OBSTACLES
          || scopeFallback.routes >= MAX_FALLBACK_ROUTES
          || scopeFallback.routeObstacleWork + Math.max(1, scope.nodes.length) > MAX_FALLBACK_ROUTE_OBSTACLE_PRODUCT) return undefined;
        scopeFallback.routes += 1;
        scopeFallback.routeObstacleWork += Math.max(1, scope.nodes.length);
        fallbackRegistered = true;
      }
      fallbackByWorkflow.set(route.workflow, scopeFallback);
      if (scopeFallback.routes > MAX_FALLBACK_ROUTES
        || scopeFallback.routeObstacleWork > MAX_FALLBACK_ROUTE_OBSTACLE_PRODUCT) return undefined;
      const corridor = preferredCorridor(
        source, target, stubDistance, scope, frame, lanes, bundleKey, scopeRoutes.length,
        input.options.laneSpacing, input.options.obstacleClearance, meter, scopeFallback.budget,
      );
      if (corridor) { lanesProven = true; return corridor; }
      const margin = input.options.obstacleClearance + input.options.laneSpacing * (1 + bundleLaneIndex);
      if (!Number.isFinite(margin) || Math.abs(margin) > Number.MAX_SAFE_INTEGER) throw new EdgeRoutingError([diagnostic(
        'INVALID_ROUTING_GEOMETRY',
        'Derived lane geometry must remain finite and safely representable.',
        `$["scene"]["routes"][${route.index}]`,
      )]);
      const exterior = boundedExteriorPath(
        start, end, routeObstacles(), frame, margin, meter, scopeFallback.budget,
        candidate => {
          meter.tick(candidate.length + 4);
          const wrapped = simplify([anchorStart, ...candidate, anchorEnd]);
          return wrapped.length >= 2
            && retainsOutwardStub(anchorStart, wrapped[1]!, source.side, stubDistance)
            && retainsOutwardStub(anchorEnd, wrapped.at(-2)!, target.side, stubDistance)
            && !lanes.conflicts(wrapped, bundleKey, input.options.laneSpacing, meter)
            ? wrapped : undefined;
        },
      );
      lanesProven = exterior !== undefined;
      return exterior ? simplify([anchorStart, ...exterior, anchorEnd]) : undefined;
    };
    let points: Point[] | undefined;
    const searchLimit = { exhausted: false };
    if (!fallback && stubsCollisionFree && insideFrame(stubStart, frame) && insideFrame(stubEnd, frame)) {
      points = preferredCorridor(
        source, target, stubDistance, scope, frame, lanes, bundleKey, scopeRoutes.length,
        input.options.laneSpacing, input.options.obstacleClearance, meter,
      );
      lanesProven = points !== undefined;
      if (!points) {
        const searched = findPath(start, end, routeObstacles(), frame, meter, searchLimit);
        if (searched) {
          const candidate = simplify([anchorStart, ...searched, anchorEnd]);
          if (pathIsValid(candidate, anchorStart, anchorEnd, routeObstacles(), frame, meter)) points = candidate;
        }
      }
    }
    usedSearchLimit ||= searchLimit.exhausted;
    if (!points) {
      points = boundedFallback();
    }
    if (!points) {
      throw new EdgeRoutingError([diagnostic(
        'EDGE_ROUTING_FALLBACK_LIMIT_EXCEEDED',
        'The hard-bounded fallback cannot represent a collision-free path for this scene.',
        `$["scene"]["routes"][${route.index}]`,
      )]);
    }
    if (isSelf) points = splitLongestSegment(points);
    if (!lanesProven && lanes.conflicts(points, bundleKey, input.options.laneSpacing, meter)) {
      lanesProven = false;
      points = boundedFallback();
      if (!points || (!lanesProven && lanes.conflicts(points, bundleKey, input.options.laneSpacing, meter))) {
        throw new EdgeRoutingError([diagnostic(
          'EDGE_ROUTING_LANE_LIMIT_EXCEEDED',
          'Bundle lanes cannot be separated geometrically at the configured lane spacing.',
          `$["scene"]["routes"][${route.index}]`,
        )]);
      }
      if (isSelf) points = splitLongestSegment(points);
    }
    // Accepted corridors construct new turns and stubs around this route's
    // unique allocated anchors; no selected point identity belongs to another draft.
    const draft = { route, source, target, laneIndex: bundleLaneIndex, points, freshPoints: lanesProven };
    routes.push(draft);
    scopeRoutes.push(draft);
    lanes.add(points, bundleKey, meter, input.bundles.get(bundleKey)!.bundleSize! > 1);
    if (pass !== undefined) {
      if (!lanesProven || searchLimit.exhausted || fallbackRegistered) {
        // No fallback/search state or failure can enter the preferred cache.
        preferredPasses!.delete(route.workflow);
      } else {
        const charge = meter.used - routeStarted;
        pass.drafts.push(draft);
        pass.charges.push(charge);
        pass.operationDelta += charge;
      }
    }
  }
  return { routes, usedExterior, usedSearchLimit, preferredPasses };
};

const materialize = (
  input: ParsedInput,
  drafts: readonly RoutedDraft[],
  diagnostics: readonly Diagnostic[],
  status: 'routed' | 'fallback',
  meter: Meter,
  allowBudgetThrow: boolean,
): EdgeRoutingResult => {
  const previousInterrupt = meter.interrupt;
  meter.interrupt = allowBudgetThrow;
  try {
    const seen = new WeakSet<object>();
    let retainedObjects = 0;
    const reserveObjects = (count: number): void => {
      if (retainedObjects + count > MAX_FREEZE_OBJECTS) {
        if (allowBudgetThrow) throw BUDGET_EXCEEDED;
        throw new EdgeRoutingError([diagnostic(
          'EDGE_ROUTING_FREEZE_LIMIT_EXCEEDED',
          'Routing output exceeds the fixed immutable-output limit.',
          '$',
        )]);
      }
      retainedObjects += count;
    };
    // Shared path/point identities are counted once. All newly constructed records
    // and translated coordinates are reserved before allocation, then frozen directly.
    const freezeFresh = <T extends object>(value: T): T => {
      meter.tick();
      return Object.freeze(value);
    };
    const sharedPaths = new Set<string[]>();
    reserveObjects(3); // route array, operation count and result
    meter.tick(input.workflows.length);
    const workflows = new Map(input.workflows.map(workflow => [workflow.key, workflow]));
    for (const workflow of input.workflows) {
      if (!sharedPaths.has(workflow.path)) {
        meter.tick();
        reserveObjects(1);
        sharedPaths.add(workflow.path);
      }
    }
    const endpoints = new Map<string, InitialLayoutEndpoint>();
    const endpoint = (workflow: string, workflowPath: string[], id: string): InitialLayoutEndpoint => {
      meter.tick();
      const key = scopedKey(workflow, id);
      const prior = endpoints.get(key);
      if (prior) return prior;
      reserveObjects(1);
      const value = freezeFresh({ workflowPath, id });
      endpoints.set(key, value);
      return value;
    };
    const routes = drafts.map(draft => {
      meter.tick();
      const origin = workflows.get(draft.route.workflow)!.bounds;
      if (draft.freshPoints) {
        for (const point of draft.points) {
          reserveObjects(1);
          freezeFresh(point);
        }
      } else {
        for (const point of draft.points) {
          meter.tick();
          if (!seen.has(point)) {
            reserveObjects(1);
            seen.add(point);
            freezeFresh(point);
          }
        }
      }
      const translated = origin.x !== 0 || origin.y !== 0;
      reserveObjects(4 + (translated ? draft.points.length + 1 : 0));
      const localPoints = freezeFresh(draft.points);
      let points = localPoints;
      if (translated) {
        points = freezeFresh(localPoints.map(point => {
          const x = point.x + origin.x;
          const y = point.y + origin.y;
          meter.tick();
          return createOwnedRendererPoint(x, y);
        }));
      }
      const sourcePort = freezeFresh({
        side: draft.source.side,
        offset: draft.source.offset!,
        localPoint: localPoints[0]!,
        point: points[0]!,
      });
      const targetPort = freezeFresh({
        side: draft.target.side,
        offset: draft.target.offset!,
        localPoint: localPoints.at(-1)!,
        point: points.at(-1)!,
      });
      return freezeFresh({
        id: draft.route.id,
        workflowPath: draft.route.workflowPath,
        source: endpoint(draft.route.workflow, draft.route.workflowPath, draft.route.source),
        target: endpoint(draft.route.workflow, draft.route.workflowPath, draft.route.target),
        sourcePort,
        targetPort,
        laneIndex: draft.laneIndex,
        localPoints,
        points,
      });
    });
    freezeFresh(routes);
    reserveObjects(diagnostics.length + 1);
    const ownedDiagnostics = freezeFresh(diagnostics.map(item => freezeFresh({ ...item })));
    meter.tick(2);
    const operationCount = Object.freeze({
      limit: meter.limit, used: meter.used, exhausted: meter.exhausted, measurement: 'operation-count' as const,
    });
    return Object.freeze({ status, routes, diagnostics: ownedDiagnostics, operationCount });
  } finally {
    meter.interrupt = previousInterrupt;
  }
};

const computeRouting = (request: EdgeRoutingRequest | ScopedEdgeRoutingRequest, scoped: boolean): EdgeRoutingResult => {
  const bootstrap = new Meter(0);
  if (scoped) admitScopedCollections(request, bootstrap);
  let snapshotResult: RoutingSnapshotResult;
  try {
    snapshotResult = snapshotRequest(request, bootstrap, scoped);
  } catch (error) {
    if (!scoped || error instanceof EdgeRoutingError) throw error;
    throw new EdgeRoutingError([diagnostic('NON_PLAIN_ROUTING_VALUE', 'Scoped routing reflection must expose ordinary data values.', '$')]);
  }
  if (snapshotResult.terminal) throw new EdgeRoutingError(snapshotResult.diagnostics);
  const optionsRecord = asRecord(asRecord(snapshotResult.value)?.options);
  const declaredLimit = optionsRecord?.maxOperations;
  const limit = typeof declaredLimit === 'number' && Number.isSafeInteger(declaredLimit) && declaredLimit >= 0 ? declaredLimit : 0;
  const meter = new Meter(limit);
  meter.used = bootstrap.used;
  meter.exhausted = meter.used > limit;
  const input = parseInput(snapshotResult.value, meter, snapshotResult.diagnostics, scoped);
  return computeParsedRouting(input, meter, scoped);
};

const computeParsedRouting = (input: ParsedInput, meter: Meter, scoped: boolean, reusePreferredScopes = false): EdgeRoutingResult => {
  // The parsed routes are owned; allocation, preferred routing and fallback share one order.
  if (scoped) {
    const groups = [...input.routesByWorkflow.entries()];
    meter.tick(groups.length * (1 + Math.ceil(Math.log2(Math.max(1, groups.length)))));
    // Complete JSON array keys cannot prefix each other. Sorting the scope plus
    // separator, then local full keys, is identical to one global full-key sort.
    groups.sort(([left], [right]) => compareText(`${left}:`, `${right}:`));
    input.routes.length = 0;
    for (const [, routes] of groups) {
      if (routes.length > 1) {
        meter.tick(routes.length * Math.ceil(Math.log2(routes.length)));
        routes.sort((left, right) => compareText(left.key, right.key));
      }
      meter.tick(routes.length);
      for (const route of routes) input.routes.push(route);
    }
  } else if (input.routes.length > 1) {
    meter.tick(input.routes.length * Math.ceil(Math.log2(input.routes.length)));
    input.routes.sort((left, right) => compareText(left.key, right.key));
  }
  const scopes = routingScopes(input, meter);
  const allocations = allocatePorts(input, scopes, meter);
  if (!meter.exhausted) {
    meter.interrupt = true;
    try {
      const normal = routeAll(input, scopes, allocations, meter, false, reusePreferredScopes);
      if (normal.usedExterior) {
        return materialize(input, normal.routes, [diagnostic(
          normal.usedSearchLimit ? 'EDGE_ROUTING_SEARCH_LIMIT_EXCEEDED' : 'EDGE_ROUTING_NO_PREFERRED_CORRIDOR',
          normal.usedSearchLimit
            ? 'The fixed preferred-search ceiling selected deterministic bounded fallback routing.'
            : 'No in-frame preferred corridor fit; a deterministic exterior corridor was selected.',
          '$["scene"]["routes"]',
          'warning',
        )], 'fallback', meter, true);
      }
      const result = materialize(input, normal.routes, [], 'routed', meter, true);
      retainPreferredScopes(normal.preferredPasses);
      return result;
    } catch (error) {
      if (error !== BUDGET_EXCEEDED) throw error;
    }
  }
  meter.interrupt = false;
  const fallback = routeAll(input, scopes, allocations, meter, true);
  return materialize(input, fallback.routes, [diagnostic(
    'EDGE_ROUTING_BUDGET_EXHAUSTED',
    'The operation budget selected deterministic bounded fallback routing.',
    '$["options"]["maxOperations"]',
    'warning',
  )], 'fallback', meter, false);
};

export const computeEdgeRouting = (request: EdgeRoutingRequest): EdgeRoutingResult => computeRouting(request, false);

/** Package-internal admission only; intentionally absent from the public model root. */
export const computeScopedEdgeRouting = (request: ScopedEdgeRoutingRequest): EdgeRoutingResult => computeRouting(request, true);

/**
 * Compiler-only admission over its synthetic records. Public entrypoints retain
 * descriptor/prototype/cycle admission; no raw record can acquire an ownership marker here.
 * Legacy logical snapshot reservations remain ordered, although no copy/reflection is needed.
 */
class OwnedScopedRoutingAdmission {
  private aggregate = 0;
  private readonly paths = new WeakMap<readonly string[], boolean>();

  constructor(readonly meter: Meter) {}

  private values(count: number, path: string, index?: number): void {
    if (this.aggregate + count > MAX_AGGREGATE_VALUES) {
      throw new EdgeRoutingError([diagnostic(
        'ROUTING_VALUE_LIMIT_EXCEEDED', 'Routing input exceeds the aggregate value limit.', index === undefined ? path : indexPath(path, index),
      )]);
    }
    this.aggregate += count;
  }

  record(keys: number, sortWork: number, path: string): void {
    this.meter.tick(2 * keys + 3);
    this.values(keys + 1, path);
    this.meter.tick(sortWork);
  }

  array(length: number, path: string): void {
    this.meter.tick(2);
    if (length > MAX_COLLECTION_LENGTH) {
      throw new EdgeRoutingError([diagnostic(
        'ROUTING_COLLECTION_LIMIT_EXCEEDED', 'A routing collection exceeds the supported length.', path,
      )]);
    }
    this.meter.tick(2 * length + 3);
    this.values(length + 2, path);
  }

  workflowPath(value: readonly string[], path: string): void {
    const length = value.length;
    this.meter.tick(2);
    const admitted = this.paths.get(value);
    if (admitted !== undefined) {
      if (!admitted) {
        // Upstream layout admitted these frozen canonical primitive paths.
        this.meter.tick(length);
        this.paths.set(value, true);
      }
      this.values(length + 2, path);
      return;
    }
    // One extra primitive reservation above accounts for the flat-path lookup.
    this.meter.tick();
    if (length > MAX_COLLECTION_LENGTH) {
      throw new EdgeRoutingError([diagnostic(
        'ROUTING_COLLECTION_LIMIT_EXCEEDED', 'A routing collection exceeds the supported length.', path,
      )]);
    }
    this.meter.tick(2 * length + 3);
    this.values(length + 2, path);
    if (length > 0 && length <= MAX_WORKFLOW_PATH_DEPTH) {
      this.meter.tick(length + 2);
      if (Object.isFrozen(value)) this.paths.set(value, false);
    }
    for (let index = 0; index < length; index += 1) {
      this.meter.tick(2);
      if (value[index]!.length > MAX_TEXT_LENGTH) {
        throw new EdgeRoutingError([diagnostic(
          'ROUTING_TEXT_LIMIT_EXCEEDED', 'Routing text exceeds the supported length.', indexPath(path, index),
        )]);
      }
    }
  }

  bounds(value: InitialLayoutBounds, path: string): void {
    this.meter.tick();
    if (!isOwnedLayoutBounds(value)) this.missingProducer(path);
    this.values(5, path);
  }

  node(value: ScopedEdgeRoutingWorkflow['nodes'][number], path: string, index: number): void {
    this.meter.tick(2);
    if (ownedLayoutNodeScope(value) === undefined) this.missingProducer(path, index);
    // The nominal layout receipt proves the full frozen producer item, not merely its structural subset.
    const node = value as InitialLayoutItem<string>;
    this.values(17 + node.workflowPath.length, path, index);
  }

  private text(value: string, path: string, index: number): void {
    this.meter.tick();
    if (value.length > MAX_TEXT_LENGTH) {
      throw new EdgeRoutingError([diagnostic(
        'ROUTING_TEXT_LIMIT_EXCEEDED', 'Routing text exceeds the supported length.', indexPath(path, index),
      )]);
    }
  }

  route(value: ScopedEdgeRoutingWorkflow['routes'][number], path: string, index: number): void {
    this.meter.tick(8);
    if (!ownedScopedRoutes.has(value)) this.missingProducer(path, index);
    this.text(value.id, path, index);
    this.text(value.source, path, index);
    this.text(value.target, path, index);
    this.values(4, path, index);
  }

  private missingProducer(path: string, index?: number): never {
    throw new EdgeRoutingError([diagnostic(
      'NON_PLAIN_ROUTING_VALUE', 'Compiler routing requires producer-owned geometry and route records.', index === undefined ? path : indexPath(path, index),
    )]);
  }
}

const collectionFailure = (path: string): never => {
  throw new EdgeRoutingError([diagnostic(
    'ROUTING_COLLECTION_LIMIT_EXCEEDED', 'Global routing collections exceed the supported length.', path,
  )]);
};

/** Package-private compiler path; deliberately absent from the public model root. */
export const computeOwnedScopedEdgeRouting = (request: ScopedEdgeRoutingRequest): EdgeRoutingResult => {
  const bootstrap = new Meter(0);
  const workflows = request.scene.workflows;
  bootstrap.tick(6);
  if (workflows.length > MAX_COLLECTION_LENGTH) collectionFailure('$["scene"]["workflows"]');
  let nodes = 0;
  let routes = 0;
  for (let index = 0; index < workflows.length; index += 1) {
    const workflow = workflows[index]!;
    const path = `$["scene"]["workflows"][${index}]`;
    bootstrap.tick(5);
    nodes += workflow.nodes.length;
    if (workflow.nodes.length > MAX_COLLECTION_LENGTH) collectionFailure(`${path}["nodes"]`);
    bootstrap.tick(3);
    routes += workflow.routes.length;
    if (workflow.routes.length > MAX_COLLECTION_LENGTH) collectionFailure(`${path}["routes"]`);
    if (nodes > MAX_COLLECTION_LENGTH) collectionFailure(`${path}["nodes"]`);
    if (routes > MAX_COLLECTION_LENGTH) collectionFailure(`${path}["routes"]`);
  }
  const admission = new OwnedScopedRoutingAdmission(bootstrap);
  admission.record(2, 2, '$');
  bootstrap.tick();
  admission.record(5, 15, '$["options"]');
  bootstrap.tick(10);
  bootstrap.tick();
  admission.record(2, 2, '$["scene"]');
  bootstrap.tick();
  admission.workflowPath(request.scene.workflowPath, '$["scene"]["workflowPath"]');
  bootstrap.tick();
  admission.array(workflows.length, '$["scene"]["workflows"]');
  for (let index = 0; index < workflows.length; index += 1) {
    const workflow = workflows[index]!;
    const path = `$["scene"]["workflows"][${index}]`;
    bootstrap.tick();
    const parent = workflow.parentWorkflowPath !== undefined;
    admission.record(parent ? 6 : 5, parent ? 18 : 15, path);
    bootstrap.tick();
    admission.bounds(workflow.bounds, `${path}["bounds"]`);
    bootstrap.tick();
    admission.bounds(workflow.localBounds, `${path}["localBounds"]`);
    bootstrap.tick();
    const nodesPath = `${path}["nodes"]`;
    admission.array(workflow.nodes.length, nodesPath);
    for (let nodeIndex = 0; nodeIndex < workflow.nodes.length; nodeIndex += 1) {
      bootstrap.tick();
      admission.node(workflow.nodes[nodeIndex]!, nodesPath, nodeIndex);
    }
    if (parent) {
      bootstrap.tick();
      admission.workflowPath(workflow.parentWorkflowPath!, `${path}["parentWorkflowPath"]`);
    }
    bootstrap.tick();
    const routesPath = `${path}["routes"]`;
    admission.array(workflow.routes.length, routesPath);
    for (let routeIndex = 0; routeIndex < workflow.routes.length; routeIndex += 1) {
      bootstrap.tick();
      admission.route(workflow.routes[routeIndex]!, routesPath, routeIndex);
    }
    bootstrap.tick();
    admission.workflowPath(workflow.workflowPath, `${path}["workflowPath"]`);
  }
  const declaredLimit = request.options.maxOperations;
  const limit = Number.isSafeInteger(declaredLimit) && declaredLimit >= 0 ? declaredLimit : 0;
  const meter = new Meter(limit);
  meter.used = bootstrap.used;
  meter.exhausted = meter.used > limit;
  // The compiler constructed this fixed data shape; scalar/semantic normalization remains shared.
  const ownedSnapshot = request as unknown as Snapshot;
  return computeParsedRouting(parseInput(ownedSnapshot, meter, [], true), meter, true, true);
};
