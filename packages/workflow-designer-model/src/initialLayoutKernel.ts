import { captureGeometrySnapshot, createGeometryContainer } from './geometrySnapshot.js';
import { retainOwnedLayoutBounds, retainOwnedLayoutNode } from './ownedLayoutGeometry.js';
import type { InitialLayoutDiagnosticCode } from './modelDiagnosticCodes.js';
import type { WorkflowPresentationState } from './presentationEditing.js';

export type InitialLayoutDirection = 'right' | 'down';

export interface InitialLayoutPoint {
  readonly x: number;
  readonly y: number;
}

export interface InitialLayoutSize {
  readonly width: number;
  readonly height: number;
}

export interface InitialLayoutBounds extends InitialLayoutPoint, InitialLayoutSize {}

export interface InitialLayoutEndpoint {
  readonly workflowPath: readonly string[];
  readonly id: string;
}

export interface InitialLayoutWorkflow {
  readonly workflowPath: readonly string[];
  readonly parentWorkflowPath?: readonly string[];
  readonly entryStepIdentity: string;
}

export interface InitialLayoutGroup {
  readonly id: string;
  readonly workflowPath: readonly string[];
  readonly parentGroupId?: string;
}

export interface InitialLayoutNode extends InitialLayoutGroup {
  readonly size: InitialLayoutSize;
}

export interface InitialLayoutRoute {
  readonly id: string;
  readonly workflowPath: readonly string[];
  readonly source: InitialLayoutEndpoint;
  readonly target: InitialLayoutEndpoint;
}

export interface InitialLayoutScene {
  readonly workflowPath: readonly string[];
  readonly workflows: readonly InitialLayoutWorkflow[];
  readonly groups: readonly InitialLayoutGroup[];
  readonly nodes: readonly InitialLayoutNode[];
  readonly routes: readonly InitialLayoutRoute[];
}

export interface InitialLayoutOptions {
  readonly direction: InitialLayoutDirection;
  readonly horizontalGap: number;
  readonly verticalGap: number;
  readonly workflowPadding: number;
  readonly groupPadding: number;
  readonly maxOperations: number;
}

export interface InitialLayoutRequest {
  readonly scene: InitialLayoutScene;
  readonly options: InitialLayoutOptions;
  readonly presentation?: WorkflowPresentationState;
  readonly relayout?: boolean;
}

export interface InitialLayoutDiagnostic {
  readonly code: InitialLayoutDiagnosticCode | (string & {});
  readonly severity: 'error' | 'warning';
  readonly message: string;
  readonly path: string;
}

export interface InitialLayoutItem<TIdentity> {
  readonly bounds: InitialLayoutBounds;
  readonly localBounds: InitialLayoutBounds;
  readonly workflowPath: readonly string[];
  readonly id: TIdentity;
}

export interface InitialLayoutWorkflowItem {
  readonly bounds: InitialLayoutBounds;
  readonly localBounds: InitialLayoutBounds;
  readonly workflowPath: readonly string[];
}

export interface InitialLayoutResult {
  readonly status: 'layout' | 'fallback';
  readonly workflows: readonly InitialLayoutWorkflowItem[];
  readonly groups: readonly InitialLayoutItem<string>[];
  readonly nodes: readonly InitialLayoutItem<string>[];
  readonly diagnostics: readonly InitialLayoutDiagnostic[];
  readonly operationCount: Readonly<{
    limit: number;
    used: number;
    exhausted: boolean;
    measurement: 'operation-count';
  }>;
}


const MAX_CYCLE_DIAGNOSTIC_MEMBERS = 8;
type Diagnostic = InitialLayoutDiagnostic;

export class Meter {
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

const BUDGET_EXCEEDED = Object.freeze({ budget: 'exceeded' });

export function diagnostic(code: InitialLayoutDiagnosticCode, message: string, path: string): Diagnostic;
export function diagnostic(code: InitialLayoutDiagnosticCode, severity: 'error' | 'warning', message: string, path: string): Diagnostic;
export function diagnostic(
  code: InitialLayoutDiagnosticCode,
  severityOrMessage: 'error' | 'warning' | string,
  messageOrPath: string,
  possiblePath?: string,
): Diagnostic {
  return possiblePath === undefined
    ? { code, severity: 'error', message: severityOrMessage, path: messageOrPath }
    : { code, severity: severityOrMessage as 'error' | 'warning', message: messageOrPath, path: possiblePath };
}

const freezeUnmetered = <T>(root: T): T => {
  const pending: object[] = [];
  if (root !== null && typeof root === 'object') pending.push(root as object);
  const seen = new WeakSet<object>();
  while (pending.length > 0) {
    const value = pending.pop()!;
    if (seen.has(value)) continue;
    seen.add(value);
    for (const child of Object.values(value)) {
      if (child !== null && typeof child === 'object') pending.push(child);
    }
    Object.freeze(value);
  }
  return root;
};

export class InitialLayoutError extends Error {
  readonly diagnostics: readonly InitialLayoutDiagnostic[];

  constructor(diagnostics: readonly InitialLayoutDiagnostic[]) {
    super('Initial layout input is invalid.');
    this.name = 'InitialLayoutError';
    this.diagnostics = freezeUnmetered([...diagnostics].map(item => ({ ...item })));
  }
}

export const compareText = (left: string, right: string): number => left < right ? -1 : left > right ? 1 : 0;
export const pathKey = (path: readonly string[]): string => JSON.stringify(path);
export const entityKey = (kind: 'node' | 'group', workflow: string, id: string): string => `${kind}:${workflow}:${JSON.stringify(id)}`;
export const nodeIdentityKey = (workflowPath: readonly string[], nodeId: string): string => (
  JSON.stringify([workflowPath, nodeId])
);

export interface ParsedWorkflow {
  path: string[];
  key: string;
  parent?: string;
  entryStepIdentity: string;
  index: number;
}
export interface ParsedGroup { id: string; workflowPath: string[]; workflow: string; parentGroupId?: string; key: string; index: number }
export interface ParsedGeometry {
  position?: InitialLayoutPoint;
  size?: InitialLayoutSize;
}
export interface ParsedPresentationNode extends ParsedGeometry {
  workflowPath: string[];
  nodeId: string;
  key: string;
  index: number;
}
export interface ParsedNode extends ParsedGroup {
  width: number;
  height: number;
  restored?: ParsedGeometry;
}
export interface ParsedRoute { id: string; workflow: string; source: string; target: string; index: number }
export interface ParsedInput {
  root: string;
  workflows: ParsedWorkflow[];
  groups: ParsedGroup[];
  nodes: ParsedNode[];
  routes: ParsedRoute[];
  presentationNodes: ParsedPresentationNode[];
  nodeTargetCounts: Map<string, number>;
  options: InitialLayoutOptions;
}


interface MutableBounds { x: number; y: number; width: number; height: number }
interface LayoutEntity {
  key: string;
  sortKey: string;
  kind: 'node' | 'group' | 'workflow';
  width: number;
  height: number;
  x: number;
  y: number;
  workflow: string;
  id?: string;
}

const additionRounding = new DataView(new ArrayBuffer(8));

const checkedAdd = (left: number, right: number, path: string): number => {
  let value = left + right;
  // Round a non-collapsed derived extent outward; never invent a swallowed increment.
  if (Number.isFinite(value) && right > 0 && value > left && value - left < right) {
    additionRounding.setFloat64(0, value, false);
    const low = additionRounding.getUint32(4, false);
    const high = additionRounding.getUint32(0, false);
    additionRounding.setUint32(4, value < 0 ? low - 1 : low + 1, false);
    additionRounding.setUint32(0, value < 0
      ? high - (low === 0 ? 1 : 0)
      : high + (low === 0xffff_ffff ? 1 : 0), false);
    value = additionRounding.getFloat64(0, false);
  }
  if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER || (right > 0 && value - left < right)) {
    throw new InitialLayoutError([diagnostic('INVALID_LAYOUT_GEOMETRY', 'Derived layout geometry is not safely representable.', path)]);
  }
  return value;
};

const checkedPosition = (left: number, right: number, path: string): number => {
  const value = left + right;
  // Consumers compose coordinates with ordinary addition; only extents round outward.
  if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER || (right > 0 && value <= left)) {
    throw new InitialLayoutError([diagnostic('INVALID_LAYOUT_GEOMETRY', 'Derived layout geometry is not safely representable.', path)]);
  }
  return value;
};

const sortMetered = <T>(values: T[], key: (value: T) => string, meter: Meter): T[] => {
  if (values.length > 1) meter.tick(values.length * Math.ceil(Math.log2(values.length)));
  return values.sort((left, right) => compareText(key(left), key(right)));
};

interface GraphResult { layers: Map<string, number>; cyclic: string[][] }

const graphLayers = (
  keys: readonly string[],
  edges: readonly (readonly [string, string])[],
  meter: Meter,
  entryKey?: string,
): GraphResult => {
  const ordered = sortMetered([...keys], value => value, meter);
  const adjacency = new Map<string, string[]>();
  const reverse = new Map<string, string[]>();
  for (const key of ordered) { meter.tick(); adjacency.set(key, []); reverse.set(key, []); }
  const edgeSet = new Set<string>();
  for (const [source, target] of edges) {
    meter.tick();
    if (source === target || !adjacency.has(source) || !adjacency.has(target)) continue;
    const key = `${source}\u0000${target}`;
    if (edgeSet.has(key)) continue;
    edgeSet.add(key);
    adjacency.get(source)!.push(target);
    reverse.get(target)!.push(source);
  }
  for (const values of adjacency.values()) sortMetered(values, value => value, meter);
  for (const values of reverse.values()) sortMetered(values, value => value, meter);

  const visited = new Set<string>();
  const finish: string[] = [];
  for (const start of ordered) {
    meter.tick();
    if (visited.has(start)) continue;
    visited.add(start);
    const stack: { key: string; next: number }[] = [{ key: start, next: 0 }];
    while (stack.length > 0) {
      meter.tick();
      const top = stack[stack.length - 1]!;
      const next = adjacency.get(top.key)![top.next];
      if (next !== undefined) {
        top.next += 1;
        if (!visited.has(next)) { visited.add(next); stack.push({ key: next, next: 0 }); }
      } else { finish.push(top.key); stack.pop(); }
    }
  }
  const assigned = new Set<string>();
  const components: string[][] = [];
  for (let index = finish.length - 1; index >= 0; index -= 1) {
    const start = finish[index]!;
    meter.tick();
    if (assigned.has(start)) continue;
    const component: string[] = [];
    const stack = [start];
    assigned.add(start);
    while (stack.length > 0) {
      meter.tick();
      const key = stack.pop()!;
      component.push(key);
      for (const next of reverse.get(key)!) if (!assigned.has(next)) { assigned.add(next); stack.push(next); }
    }
    sortMetered(component, value => value, meter);
    components.push(component);
  }
  sortMetered(components, value => value[0]!, meter);
  const componentOf = new Map<string, number>();
  components.forEach((component, index) => component.forEach(key => { meter.tick(); componentOf.set(key, index); }));
  const outgoing = components.map(() => new Set<number>());
  const indegree = components.map(() => 0);
  for (const [source, target] of edges) {
    meter.tick();
    const from = componentOf.get(source);
    const to = componentOf.get(target);
    if (from === undefined || to === undefined || from === to || outgoing[from]!.has(to)) continue;
    outgoing[from]!.add(to); indegree[to]! += 1;
  }
  meter.tick(components.length);
  const ready = components.map((_, index) => index).filter(index => indegree[index] === 0);
  sortMetered(ready, index => components[index]![0]!, meter);
  const componentLayers = components.map(() => 0);
  const topological: number[] = [];
  let cursor = 0;
  while (cursor < ready.length) {
    const from = ready[cursor++]!;
    topological.push(from);
    meter.tick();
    const targets = sortMetered([...outgoing[from]!], index => components[index]![0]!, meter);
    for (const to of targets) {
      componentLayers[to] = Math.max(componentLayers[to]!, componentLayers[from]! + 1);
      indegree[to]! -= 1;
      if (indegree[to] === 0) ready.push(to);
    }
  }
  let layers = new Map<string, number>();
  components.forEach((component, index) => component.forEach(key => layers.set(key, componentLayers[index]!)));
  const entryComponent = entryKey === undefined ? undefined : componentOf.get(entryKey);
  if (entryComponent !== undefined) {
    const reachableComponents = new Set<number>([entryComponent]);
    const pending = [entryComponent];
    for (let index = 0; index < pending.length; index += 1) {
      const from = pending[index]!;
      const targets = sortMetered([...outgoing[from]!], target => components[target]![0]!, meter);
      for (const target of targets) {
        meter.tick();
        if (reachableComponents.has(target)) continue;
        reachableComponents.add(target);
        pending.push(target);
      }
    }

    const anchoredComponentLayers = new Map<number, number>([[entryComponent, 0]]);
    let maxReachableLayer = 0;
    for (const from of topological) {
      if (!reachableComponents.has(from)) continue;
      const sourceLayer = anchoredComponentLayers.get(from);
      if (sourceLayer === undefined) continue;
      const targets = sortMetered([...outgoing[from]!], target => components[target]![0]!, meter);
      for (const target of targets) {
        meter.tick();
        if (!reachableComponents.has(target)) continue;
        const targetLayer = Math.max(
          anchoredComponentLayers.get(target) ?? 0,
          sourceLayer + 1,
        );
        anchoredComponentLayers.set(target, targetLayer);
        maxReachableLayer = Math.max(maxReachableLayer, targetLayer);
      }
    }

    const anchored = new Map<string, number>();
    components.forEach((component, index) => {
      const layer = reachableComponents.has(index)
        ? anchoredComponentLayers.get(index) ?? 0
        : maxReachableLayer + 1 + componentLayers[index]!;
      component.forEach(key => anchored.set(key, layer));
    });
    layers = anchored;
  }
  meter.tick(components.length);
  return { layers, cyclic: components.filter(component => component.length > 1) };
};

const place = (
  items: LayoutEntity[],
  edges: readonly (readonly [string, string])[],
  options: InitialLayoutOptions,
  meter: Meter,
  fallback: boolean,
  padding: number,
  entryKey?: string,
): { width: number; height: number } => {
  if (items.length === 0) {
    const extent = checkedAdd(padding, padding, 'layout');
    return { width: extent, height: extent };
  }
  const orderKey = (item: LayoutEntity): string =>
    `${item.key === entryKey ? '0' : '1'}:${item.sortKey}`;
  const layers = fallback
    ? new Map(sortMetered([...items], orderKey, meter).map((item, index) => [item.key, index]))
    : graphLayers(items.map(item => item.key), edges, meter, entryKey).layers;
  const buckets = new Map<number, LayoutEntity[]>();
  for (const item of items) { meter.tick(); const layer = layers.get(item.key) ?? 0; const bucket = buckets.get(layer) ?? []; bucket.push(item); buckets.set(layer, bucket); }
  const layerNumbers = [...buckets.keys()];
  if (layerNumbers.length > 1) meter.tick(layerNumbers.length * Math.ceil(Math.log2(layerNumbers.length)));
  layerNumbers.sort((a, b) => a - b);
  let major = padding;
  let maxMinor = 0;
  for (let layerIndex = 0; layerIndex < layerNumbers.length; layerIndex += 1) {
    const bucket = sortMetered(buckets.get(layerNumbers[layerIndex]!)!, orderKey, meter);
    let minor = padding;
    let majorSize = 0;
    for (let itemIndex = 0; itemIndex < bucket.length; itemIndex += 1) {
      meter.tick();
      const item = bucket[itemIndex]!;
      if (options.direction === 'right') { item.x = major; item.y = minor; majorSize = Math.max(majorSize, item.width); minor = checkedAdd(minor, item.height, 'layout'); }
      else { item.x = minor; item.y = major; majorSize = Math.max(majorSize, item.height); minor = checkedAdd(minor, item.width, 'layout'); }
      if (itemIndex + 1 < bucket.length) minor = checkedAdd(minor, options.direction === 'right' ? options.verticalGap : options.horizontalGap, 'layout');
    }
    maxMinor = Math.max(maxMinor, minor - padding);
    major = checkedAdd(major, majorSize, 'layout');
    if (layerIndex + 1 < layerNumbers.length) major = checkedAdd(major, options.direction === 'right' ? options.horizontalGap : options.verticalGap, 'layout');
  }
  const majorExtent = major - padding;
  const twicePadding = checkedAdd(padding, padding, 'layout');
  return options.direction === 'right'
    ? { width: checkedAdd(majorExtent, twicePadding, 'layout'), height: checkedAdd(maxMinor, twicePadding, 'layout') }
    : { width: checkedAdd(maxMinor, twicePadding, 'layout'), height: checkedAdd(majorExtent, twicePadding, 'layout') };
};

const computeWarningDiagnostics = (input: ParsedInput, meter: Meter): Diagnostic[] => {
  const warnings: Diagnostic[] = [];
  const cycleKeys = new Set<string>();
  const selfKeys = new Set<string>();
  const nodesByWorkflow = new Map<string, ParsedNode[]>();
  const routesByWorkflow = new Map<string, ParsedRoute[]>();
  const nodeByKey = new Map<string, ParsedNode>();
  for (const node of input.nodes) {
    meter.tick();
    nodeByKey.set(node.key, node);
    const bucket = nodesByWorkflow.get(node.workflow) ?? [];
    bucket.push(node);
    nodesByWorkflow.set(node.workflow, bucket);
  }
  for (const route of input.routes) {
    meter.tick();
    const bucket = routesByWorkflow.get(route.workflow) ?? [];
    bucket.push(route);
    routesByWorkflow.set(route.workflow, bucket);
  }
  const workflows = sortMetered([...input.workflows], item => item.key, meter);
  for (const workflow of workflows) {
    meter.tick();
    const nodes = nodesByWorkflow.get(workflow.key) ?? [];
    const keys = nodes.map(node => node.key);
    meter.tick(nodes.length);
    const byId = new Map(nodes.map(node => [node.id, node.key]));
    meter.tick(nodes.length);
    const routes = routesByWorkflow.get(workflow.key) ?? [];
    const edges: [string, string][] = [];
    for (const route of routes) {
      meter.tick();
      const source = byId.get(route.source)!;
      const target = byId.get(route.target)!;
      if (source === target) {
        if (!selfKeys.has(source)) {
          meter.tick(); selfKeys.add(source);
          const node = nodeByKey.get(source)!;
          warnings.push(diagnostic(
            'SELF_ROUTED_LAYOUT_NODE',
            'warning',
            'A self-routed node is placed by stable fallback order.',
            `$["scene"]["nodes"][workflowPath=${JSON.stringify(node.workflowPath)}][id=${JSON.stringify(node.id)}]`,
          ));
        }
      } else edges.push([source, target]);
    }
    const graph = graphLayers(keys, edges, meter);
    for (const component of graph.cyclic) {
      const key = component.join('\u0000');
      if (cycleKeys.has(key)) continue;
      meter.tick(); cycleKeys.add(key);
      meter.tick(component.length);
      const printable = component.slice(0, MAX_CYCLE_DIAGNOSTIC_MEMBERS).map(entity => nodeByKey.get(entity)!.id);
      const omitted = component.length - printable.length;
      warnings.push(diagnostic(
        'CYCLIC_LAYOUT_COMPONENT',
        'warning',
        `Cyclic nodes ${JSON.stringify(printable)}${omitted > 0 ? ` (+${omitted} omitted)` : ''} use stable component order.`,
        `$["scene"]["workflows"][workflowPath=${JSON.stringify(workflow.path)}]`,
      ));
    }
  }
  for (const restored of input.presentationNodes) {
    meter.tick();
    if ((input.nodeTargetCounts.get(restored.key) ?? 0) === 0) {
      warnings.push(diagnostic(
        'STALE_LAYOUT_PRESENTATION_NODE',
        'warning',
        'A restored node no longer has a matching layout target.',
        `$["presentation"]["nodes"][${restored.index}]`,
      ));
    }
  }
  return sortMetered(warnings, item => `${item.code === 'CYCLIC_LAYOUT_COMPONENT' ? '0' : '1'}:${item.path}`, meter);
};

interface LayoutEntities {
  workflows: Map<string, LayoutEntity>;
  groups: Map<string, LayoutEntity>;
  nodes: Map<string, LayoutEntity>;
}

const createLayout = (input: ParsedInput, meter: Meter, fallback: boolean): LayoutEntities => {
  meter.tick(input.workflows.length + input.groups.length + input.nodes.length);
  const workflowEntities = new Map(input.workflows.map(workflow => [workflow.key, {
    key: `workflow:${workflow.key}`, sortKey: workflow.key, kind: 'workflow' as const,
    width: 0, height: 0, x: 0, y: 0, workflow: workflow.key,
  }]));
  const groupEntities = new Map(input.groups.map(group => [group.key, {
    key: group.key, sortKey: `group:${JSON.stringify(group.id)}`, kind: 'group' as const,
    width: 0, height: 0, x: 0, y: 0, workflow: group.workflow, id: group.id,
  }]));
  const nodeEntities = new Map(input.nodes.map(node => [node.key, {
    key: node.key, sortKey: `node:${JSON.stringify(node.id)}`, kind: 'node' as const,
    width: !fallback && node.restored?.size !== undefined ? node.restored.size.width : node.width,
    height: !fallback && node.restored?.size !== undefined ? node.restored.size.height : node.height,
    x: 0, y: 0, workflow: node.workflow, id: node.id,
  }]));
  meter.tick(input.groups.length + input.nodes.length);
  const groupsByWorkflowId = new Map(input.groups.map(group => [`${group.workflow}:${JSON.stringify(group.id)}`, group]));
  const nodesByWorkflowId = new Map(input.nodes.map(node => [`${node.workflow}:${JSON.stringify(node.id)}`, node]));

  const containerKey = (workflow: string, groupId?: string): string => JSON.stringify([workflow, groupId ?? null]);
  const childGroups = new Map<string, ParsedGroup[]>();
  const childNodes = new Map<string, ParsedNode[]>();
  const childWorkflows = new Map<string, ParsedWorkflow[]>();
  const append = <T>(buckets: Map<string, T[]>, key: string, value: T): void => {
    const bucket = buckets.get(key) ?? [];
    bucket.push(value);
    buckets.set(key, bucket);
  };
  for (const group of input.groups) {
    meter.tick();
    append(childGroups, containerKey(group.workflow, group.parentGroupId), group);
  }
  for (const node of input.nodes) {
    meter.tick();
    append(childNodes, containerKey(node.workflow, node.parentGroupId), node);
  }
  for (const workflow of input.workflows) {
    meter.tick();
    if (workflow.parent) append(childWorkflows, workflow.parent, workflow);
  }

  const depths = new Map<string, number>();
  for (const group of input.groups) {
    meter.tick();
    if (depths.has(group.key)) continue;
    const lineage: ParsedGroup[] = [];
    let current: ParsedGroup | undefined = group;
    while (current && !depths.has(current.key)) {
      meter.tick();
      lineage.push(current);
      current = current.parentGroupId
        ? groupsByWorkflowId.get(`${current.workflow}:${JSON.stringify(current.parentGroupId)}`)
        : undefined;
    }
    let depth = current ? depths.get(current.key)! + 1 : 0;
    for (let index = lineage.length - 1; index >= 0; index -= 1) {
      meter.tick();
      depths.set(lineage[index]!.key, depth);
      depth += 1;
    }
  }
  const orderedGroups = [...input.groups];
  if (orderedGroups.length > 1) meter.tick(orderedGroups.length * Math.ceil(Math.log2(orderedGroups.length)));
  orderedGroups.sort((left, right) => depths.get(right.key)! - depths.get(left.key)! || compareText(left.key, right.key));

  const projections = new Map<string, Map<string, string>>();
  for (const node of input.nodes) {
    meter.tick();
    const nodeProjection = new Map<string, string>();
    if (!node.parentGroupId) {
      nodeProjection.set(containerKey(node.workflow), node.key);
    } else {
      nodeProjection.set(containerKey(node.workflow, node.parentGroupId), node.key);
      let current = groupsByWorkflowId.get(`${node.workflow}:${JSON.stringify(node.parentGroupId)}`);
      while (current) {
        meter.tick();
        nodeProjection.set(containerKey(node.workflow, current.parentGroupId), current.key);
        current = current.parentGroupId
          ? groupsByWorkflowId.get(`${node.workflow}:${JSON.stringify(current.parentGroupId)}`)
          : undefined;
      }
    }
    projections.set(node.key, nodeProjection);
  }
  const edgesByContainer = new Map<string, [string, string][]>();
  for (const route of input.routes) {
    meter.tick();
    const sourceNode = nodesByWorkflowId.get(`${route.workflow}:${JSON.stringify(route.source)}`)!;
    const targetNode = nodesByWorkflowId.get(`${route.workflow}:${JSON.stringify(route.target)}`)!;
    const sourceProjection = projections.get(sourceNode.key)!;
    const targetProjection = projections.get(targetNode.key)!;
    for (const [container, source] of sourceProjection) {
      meter.tick();
      const target = targetProjection.get(container);
      if (target && source !== target) append(edgesByContainer, container, [source, target]);
    }
  }
  const entryProjectionByContainer = new Map<string, string>();
  for (const workflow of input.workflows) {
    if (workflow.entryStepIdentity === undefined) continue;
    const entryNode = nodesByWorkflowId.get(
      `${workflow.key}:${JSON.stringify(workflow.entryStepIdentity)}`,
    )!;
    for (const [container, projection] of projections.get(entryNode.key)!) {
      entryProjectionByContainer.set(container, projection);
    }
  }


  for (const group of orderedGroups) {
    meter.tick();
    const key = containerKey(group.workflow, group.id);
    const groups = childGroups.get(key) ?? [];
    const nodes = childNodes.get(key) ?? [];
    meter.tick(groups.length + nodes.length);
    const items = [
      ...groups.map(child => groupEntities.get(child.key)!),
      ...nodes.map(child => nodeEntities.get(child.key)!),
    ];
    const size = place(
      items,
      edgesByContainer.get(key) ?? [],
      input.options,
      meter,
      fallback,
      input.options.groupPadding,
      entryProjectionByContainer.get(key),
    );
    const entity = groupEntities.get(group.key)!; entity.width = size.width; entity.height = size.height;
  }

  const orderedWorkflows = [...input.workflows];
  if (orderedWorkflows.length > 1) meter.tick(orderedWorkflows.length * Math.ceil(Math.log2(orderedWorkflows.length)));
  orderedWorkflows.sort((left, right) => right.path.length - left.path.length || compareText(left.key, right.key));
  for (const workflow of orderedWorkflows) {
    meter.tick();
    const key = containerKey(workflow.key);
    const groups = childGroups.get(key) ?? [];
    const nodes = childNodes.get(key) ?? [];
    const workflows = sortMetered([...(childWorkflows.get(workflow.key) ?? [])], child => child.key, meter);
    meter.tick(groups.length + nodes.length + workflows.length);
    const items = [
      ...groups.map(group => groupEntities.get(group.key)!),
      ...nodes.map(node => nodeEntities.get(node.key)!),
      ...workflows.map(child => workflowEntities.get(child.key)!),
    ];
    const edges = [...(edgesByContainer.get(key) ?? [])];
    meter.tick(edges.length);
    for (let index = 1; index < workflows.length; index += 1) {
      meter.tick();
      edges.push([
        workflowEntities.get(workflows[index - 1]!.key)!.key,
        workflowEntities.get(workflows[index]!.key)!.key,
      ]);
    }
    const padding = workflow.key === input.root && items.length === 0 ? 0 : input.options.workflowPadding;
    const size = place(
      items,
      edges,
      input.options,
      meter,
      fallback,
      padding,
      entryProjectionByContainer.get(key),
    );
    const entity = workflowEntities.get(workflow.key)!; entity.width = size.width; entity.height = size.height;
  }
  return { workflows: workflowEntities, groups: groupEntities, nodes: nodeEntities };
};

type PlacementWorkflow = Pick<ParsedWorkflow, 'key' | 'parent' | 'entryStepIdentity' | 'index'> & { depth: number };
type PlacementGroup = Pick<ParsedGroup, 'id' | 'workflow' | 'parentGroupId' | 'key' | 'index'>;
type PlacementNode = PlacementGroup & Pick<ParsedNode, 'width' | 'height'> & { restoredSize?: InitialLayoutSize };
type PlacementRoute = Pick<ParsedRoute, 'workflow' | 'source' | 'target' | 'index'>;
interface PlacementSnapshot {
  root: string;
  workflows: PlacementWorkflow[];
  groups: PlacementGroup[];
  nodes: PlacementNode[];
  routes: PlacementRoute[];
  options: InitialLayoutOptions;
  fallback: boolean;
  operations: number;
  layout: LayoutEntities;
}

// Cache eligibility, not admission limits: larger inputs still run the original
// kernel. Bound both scalar rows/map entries and retained UTF-16 text, since a
// small scene can otherwise contain very long escaped workflow/entity keys.
const MAX_RETAINED_PLACEMENT_ROWS = 8_192;
const MAX_RETAINED_PLACEMENT_TEXT = 2_097_152;
let latestPlacement: PlacementSnapshot | undefined;

const samePlacementGroup = (left: PlacementGroup, right: ParsedGroup): boolean =>
  left.id === right.id && left.workflow === right.workflow
  && left.parentGroupId === right.parentGroupId && left.key === right.key
  && Object.is(left.index, right.index);

const matchesPlacement = (snapshot: PlacementSnapshot, input: ParsedInput, fallback: boolean): boolean => {
  if (snapshot.fallback !== fallback || snapshot.root !== input.root
    || snapshot.workflows.length !== input.workflows.length || snapshot.groups.length !== input.groups.length
    || snapshot.nodes.length !== input.nodes.length || snapshot.routes.length !== input.routes.length) return false;
  const left = snapshot.options;
  const right = input.options;
  if (left.direction !== right.direction || !Object.is(left.horizontalGap, right.horizontalGap)
    || !Object.is(left.verticalGap, right.verticalGap) || !Object.is(left.workflowPadding, right.workflowPadding)
    || !Object.is(left.groupPadding, right.groupPadding) || !Object.is(left.maxOperations, right.maxOperations)) return false;
  for (let index = 0; index < input.workflows.length; index += 1) {
    const prior = snapshot.workflows[index]!;
    const current = input.workflows[index]!;
    if (prior.key !== current.key || prior.parent !== current.parent
      || prior.entryStepIdentity !== current.entryStepIdentity
      || !Object.is(prior.index, current.index) || !Object.is(prior.depth, current.path.length)) return false;
  }
  for (let index = 0; index < input.groups.length; index += 1) {
    if (!samePlacementGroup(snapshot.groups[index]!, input.groups[index]!)) return false;
  }
  for (let index = 0; index < input.nodes.length; index += 1) {
    const prior = snapshot.nodes[index]!;
    const current = input.nodes[index]!;
    if (!samePlacementGroup(prior, current) || !Object.is(prior.width, current.width)
      || !Object.is(prior.height, current.height)) return false;
    const priorSize = prior.restoredSize;
    const currentSize = current.restored?.size;
    if ((priorSize === undefined) !== (currentSize === undefined)) return false;
    if (priorSize !== undefined && currentSize !== undefined
      && (!Object.is(priorSize.width, currentSize.width) || !Object.is(priorSize.height, currentSize.height))) return false;
  }
  for (let index = 0; index < input.routes.length; index += 1) {
    const prior = snapshot.routes[index]!;
    const current = input.routes[index]!;
    if (prior.workflow !== current.workflow || prior.source !== current.source
      || prior.target !== current.target || !Object.is(prior.index, current.index)) return false;
  }
  return true;
};

const canRetainPlacement = (input: ParsedInput, layout: LayoutEntities): boolean => {
  if (input.workflows.length + input.groups.length + input.nodes.length + input.routes.length
    > MAX_RETAINED_PLACEMENT_ROWS) return false;
  let text = input.root.length + input.options.direction.length;
  for (const workflow of input.workflows) {
    text += workflow.key.length + (workflow.parent?.length ?? 0) + workflow.entryStepIdentity.length;
    if (text > MAX_RETAINED_PLACEMENT_TEXT) return false;
  }
  for (const rows of [input.groups, input.nodes]) {
    for (const row of rows) {
      text += row.id.length + row.workflow.length + (row.parentGroupId?.length ?? 0) + row.key.length;
      if (text > MAX_RETAINED_PLACEMENT_TEXT) return false;
    }
  }
  for (const route of input.routes) {
    text += route.workflow.length + route.source.length + route.target.length;
    if (text > MAX_RETAINED_PLACEMENT_TEXT) return false;
  }
  // Include the placement maps' derived keys/sort keys, conservatively counting
  // shared strings again rather than retaining a set solely to deduplicate them.
  for (const entities of [layout.workflows, layout.groups, layout.nodes]) {
    for (const [key, entity] of entities) {
      text += key.length + entity.key.length + entity.sortKey.length + entity.workflow.length + (entity.id?.length ?? 0);
      if (text > MAX_RETAINED_PLACEMENT_TEXT) return false;
    }
  }
  return text <= MAX_RETAINED_PLACEMENT_TEXT;
};

const placementGroup = (group: ParsedGroup): PlacementGroup => ({
  id: group.id, workflow: group.workflow, parentGroupId: group.parentGroupId, key: group.key, index: group.index,
});

const createBaselinePlacement = (input: ParsedInput, meter: Meter, fallback: boolean): LayoutEntities => {
  const prior = latestPlacement;
  if (prior !== undefined && matchesPlacement(prior, input, fallback)
    && (!meter.interrupt || meter.used + prior.operations <= meter.limit)) {
    // Normal hits cannot cross any tick: every stage charge is nonnegative.
    // Fallback is non-interrupting and never reads exhaustion within the stage.
    meter.tick(prior.operations);
    return prior.layout;
  }
  latestPlacement = undefined;
  const before = meter.used;
  const layout = createLayout(input, meter, fallback);
  const operations = meter.used - before;
  if (canRetainPlacement(input, layout)) {
    latestPlacement = {
      root: input.root,
      workflows: input.workflows.map(workflow => ({
        key: workflow.key, parent: workflow.parent, entryStepIdentity: workflow.entryStepIdentity,
        index: workflow.index, depth: workflow.path.length,
      })),
      groups: input.groups.map(placementGroup),
      nodes: input.nodes.map(node => ({
        ...placementGroup(node), width: node.width, height: node.height,
        restoredSize: node.restored?.size === undefined ? undefined : {
          width: node.restored.size.width, height: node.restored.size.height,
        },
      })),
      routes: input.routes.map(route => ({
        workflow: route.workflow, source: route.source, target: route.target, index: route.index,
      })),
      options: {
        direction: input.options.direction, horizontalGap: input.options.horizontalGap,
        verticalGap: input.options.verticalGap, workflowPadding: input.options.workflowPadding,
        groupPadding: input.options.groupPadding, maxOperations: input.options.maxOperations,
      },
      fallback, operations, layout,
    };
  }
  // createLayout owns these maps/entities outright. materialize only reads them
  // into fresh MutableBounds before restoring positions or expanding extents;
  // no parsed records, source arrays, restored positions, or output survive here.
  return layout;
};

const materializeLayoutItems = (
  items: readonly ParsedGroup[],
  localBounds: ReadonlyMap<string, MutableBounds>,
  workflowOffsets: ReadonlyMap<string, InitialLayoutPoint>,
  workflowOrigins: ReadonlyMap<string, InitialLayoutPoint>,
  kind: 'group' | 'node',
  meter: Meter,
  ownedNodeScopes?: Map<object, string>,
): InitialLayoutItem<string>[] => {
  // Admission already constructed kind:workflow:JSON(id). Every item in this
  // call has the same kind prefix, so that key has exactly the output sort order
  // without serializing identities again on each comparator invocation.
  const ordered = sortMetered([...items], item => item.key, meter);
  const result = new Array<InitialLayoutItem<string>>(ordered.length);
  for (let index = 0; index < ordered.length; index += 1) {
    const item = ordered[index]!;
    meter.tick(item.workflowPath.length + 1);
    const local = localBounds.get(item.key)!;
    const offset = workflowOffsets.get(item.workflow);
    const localX = checkedPosition(local.x, -(offset?.x ?? 0), kind);
    const localY = checkedPosition(local.y, -(offset?.y ?? 0), kind);
    const workflowOrigin = workflowOrigins.get(item.workflow)!;
    result[index] = {
      id: item.id,
      workflowPath: [...item.workflowPath],
      localBounds: { ...local, x: localX, y: localY },
      bounds: {
        ...local,
        x: checkedPosition(workflowOrigin.x, localX, kind),
        y: checkedPosition(workflowOrigin.y, localY, kind),
      },
    };
    if (ownedNodeScopes) { meter.tick(); ownedNodeScopes.set(result[index]!, item.workflow); }
  }
  return result;
};

const materialize = (
  input: ParsedInput,
  layout: LayoutEntities,
  diagnostics: Diagnostic[],
  status: 'layout' | 'fallback',
  meter: Meter,
): InitialLayoutResult => {
  const workflowLocal = new Map<string, MutableBounds>();
  for (const workflow of input.workflows) { meter.tick(workflow.path.length + 1); const entity = layout.workflows.get(workflow.key)!; workflowLocal.set(workflow.key, { x: entity.x, y: entity.y, width: entity.width, height: entity.height }); }
  const workflowAbsolute = new Map<string, MutableBounds>();
  const workflowOrigins = new Map<string, InitialLayoutPoint>();
  const orderedWorkflows = [...input.workflows];
  if (orderedWorkflows.length > 1) meter.tick(orderedWorkflows.length * Math.ceil(Math.log2(orderedWorkflows.length)));
  orderedWorkflows.sort((left, right) => left.path.length - right.path.length || compareText(left.key, right.key));

  const groupLocal = new Map<string, MutableBounds>();
  const nodeLocal = new Map<string, MutableBounds>();
  const groupByKey = new Map<string, ParsedGroup>();
  const topGroupsByWorkflow = new Map<string, ParsedGroup[]>();
  const topNodesByWorkflow = new Map<string, ParsedNode[]>();
  const childGroupsByKey = new Map<string, ParsedGroup[]>();
  const childNodesByKey = new Map<string, ParsedNode[]>();
  const add = <T>(buckets: Map<string, T[]>, key: string, value: T): void => {
    const bucket = buckets.get(key) ?? [];
    bucket.push(value);
    buckets.set(key, bucket);
  };
  for (const group of input.groups) {
    meter.tick();
    groupByKey.set(group.key, group);
    if (group.parentGroupId) add(childGroupsByKey, entityKey('group', group.workflow, group.parentGroupId), group);
    else add(topGroupsByWorkflow, group.workflow, group);
  }
  for (const node of input.nodes) {
    meter.tick();
    if (node.parentGroupId) add(childNodesByKey, entityKey('group', node.workflow, node.parentGroupId), node);
    else add(topNodesByWorkflow, node.workflow, node);
  }
  for (const workflow of input.workflows) {
    meter.tick();
    const topGroups = topGroupsByWorkflow.get(workflow.key) ?? [];
    const topNodes = topNodesByWorkflow.get(workflow.key) ?? [];
    const stack: { kind: 'group' | 'node'; key: string; offsetX: number; offsetY: number }[] = [];
    for (const group of topGroups) stack.push({ kind: 'group', key: group.key, offsetX: 0, offsetY: 0 });
    for (const node of topNodes) stack.push({ kind: 'node', key: node.key, offsetX: 0, offsetY: 0 });
    while (stack.length > 0) {
      meter.tick();
      const current = stack.pop()!;
      const entity = current.kind === 'group' ? layout.groups.get(current.key)! : layout.nodes.get(current.key)!;
      const x = checkedPosition(current.offsetX, entity.x, 'container');
      const y = checkedPosition(current.offsetY, entity.y, 'container');
      const bounds = { x, y, width: entity.width, height: entity.height };
      if (current.kind === 'node') { nodeLocal.set(current.key, bounds); continue; }
      groupLocal.set(current.key, bounds);
      const group = groupByKey.get(current.key)!;
      const groups = childGroupsByKey.get(group.key) ?? [];
      const nodes = childNodesByKey.get(group.key) ?? [];
      meter.tick(groups.length + nodes.length);
      for (const child of groups) stack.push({ kind: 'group', key: child.key, offsetX: x, offsetY: y });
      for (const child of nodes) stack.push({ kind: 'node', key: child.key, offsetX: x, offsetY: y });
    }
  }
  const includeBounds = (
    container: MutableBounds,
    content: MutableBounds,
    padding: number,
    path: string,
    padInsideLeadingEdge = true,
  ): void => {
    const left = content.x < container.x || padInsideLeadingEdge
      ? Math.min(container.x, checkedAdd(content.x, -padding, path))
      : container.x;
    const top = content.y < container.y || padInsideLeadingEdge
      ? Math.min(container.y, checkedAdd(content.y, -padding, path))
      : container.y;
    const right = Math.max(
      checkedAdd(container.x, container.width, path),
      checkedAdd(checkedAdd(content.x, content.width, path), padding, path),
    );
    const bottom = Math.max(
      checkedAdd(container.y, container.height, path),
      checkedAdd(checkedAdd(content.y, content.height, path), padding, path),
    );
    container.x = left;
    container.y = top;
    container.width = checkedAdd(right, -left, path);
    container.height = checkedAdd(bottom, -top, path);
  };


  const workflowOffsets = new Map<string, InitialLayoutPoint>();

  if (status === 'layout' && input.presentationNodes.length > 0) {
    for (const node of input.nodes) {
      meter.tick();
      const bounds = nodeLocal.get(node.key)!;
      const position = node.restored?.position;
      if (position !== undefined) {
        bounds.x = position.x;
        bounds.y = position.y;
      }
      checkedAdd(bounds.x, bounds.width, 'node');
      checkedAdd(bounds.y, bounds.height, 'node');
      if (position === undefined || node.parentGroupId === undefined) continue;
      let group = groupByKey.get(entityKey('group', node.workflow, node.parentGroupId));
      while (group !== undefined) {
        meter.tick();
        includeBounds(groupLocal.get(group.key)!, bounds, input.options.groupPadding, 'group');
        group = group.parentGroupId === undefined
          ? undefined
          : groupByKey.get(entityKey('group', group.workflow, group.parentGroupId));
      }
    }

    meter.tick(input.workflows.length);
    const workflowExtents = new Map(input.workflows.map(workflow => {
      const local = workflowLocal.get(workflow.key)!;
      return [workflow.key, { x: 0, y: 0, width: local.width, height: local.height }];
    }));
    for (const node of input.nodes) {
      meter.tick();
      includeBounds(
        workflowExtents.get(node.workflow)!,
        nodeLocal.get(node.key)!,
        input.options.workflowPadding,
        'workflow',
        false,
      );
    }
    for (const group of input.groups) {
      meter.tick();
      includeBounds(
        workflowExtents.get(group.workflow)!,
        groupLocal.get(group.key)!,
        input.options.workflowPadding,
        'workflow',
        false,
      );
    }
    for (let index = orderedWorkflows.length - 1; index >= 0; index -= 1) {
      meter.tick();
      const workflow = orderedWorkflows[index]!;
      if (workflow.parent === undefined) continue;
      const origin = workflowLocal.get(workflow.key)!;
      const extent = workflowExtents.get(workflow.key)!;
      includeBounds(
        workflowExtents.get(workflow.parent)!,
        {
          x: checkedPosition(origin.x, extent.x, 'workflow'),
          y: checkedPosition(origin.y, extent.y, 'workflow'),
          width: extent.width,
          height: extent.height,
        },
        input.options.workflowPadding,
        'workflow',
        false,
      );
    }
    for (const workflow of input.workflows) {
      meter.tick();
      const extent = workflowExtents.get(workflow.key)!;
      const local = workflowLocal.get(workflow.key)!;
      workflowOffsets.set(workflow.key, { x: extent.x, y: extent.y });
      local.x = checkedPosition(local.x, extent.x, 'workflow');
      local.y = checkedPosition(local.y, extent.y, 'workflow');
      local.width = extent.width;
      local.height = extent.height;
    }
  }
  for (const workflow of orderedWorkflows) {
    meter.tick();
    const local = workflowLocal.get(workflow.key)!;
    if (workflow.parent !== undefined) {
      const parentOffset = workflowOffsets.get(workflow.parent);
      if (parentOffset !== undefined) {
        local.x = checkedPosition(local.x, -parentOffset.x, 'workflow');
        local.y = checkedPosition(local.y, -parentOffset.y, 'workflow');
      }
    }
    const parent = workflow.parent ? workflowAbsolute.get(workflow.parent)! : undefined;
    const absolute = {
      x: parent ? checkedPosition(parent.x, local.x, 'workflow') : local.x,
      y: parent ? checkedPosition(parent.y, local.y, 'workflow') : local.y,
      width: local.width,
      height: local.height,
    };
    workflowAbsolute.set(workflow.key, absolute);
    workflowOrigins.set(workflow.key, { x: absolute.x, y: absolute.y });
  }



  const workflows = sortMetered([...input.workflows], item => item.key, meter).map(workflow => {
    meter.tick(workflow.path.length + 1);
    return { workflowPath: [...workflow.path], localBounds: { ...workflowLocal.get(workflow.key)! }, bounds: { ...workflowAbsolute.get(workflow.key)! } };
  });
  const groups = materializeLayoutItems(input.groups, groupLocal, workflowOffsets, workflowOrigins, 'group', meter);
  const ownedNodeScopes = new Map<object, string>();
  const nodes = materializeLayoutItems(input.nodes, nodeLocal, workflowOffsets, workflowOrigins, 'node', meter, ownedNodeScopes);
  meter.tick(diagnostics.length + 1);
  const operationCount = { limit: meter.limit, used: 0, exhausted: meter.exhausted, measurement: 'operation-count' as const };
  const result: InitialLayoutResult = { status, workflows, groups, nodes, diagnostics: diagnostics.map(item => ({ ...item })), operationCount };

  // Traverse and account the exact graph before freezing, so a discarded normal
  // attempt can cross its budget without freezing any of its temporary values.
  // All result records, arrays, paths and bounds above are fresh; their leaves
  // are scalars. This is an owned tree, not a borrowed graph, so no identity set
  // is needed. Keep the traversal/tick order unchanged for interrupted budgets.
  const pending: object[] = [result as object];
  const freezeOrder: object[] = [];
  while (pending.length > 0) {
    const value = pending.pop()!;
    meter.tick();
    freezeOrder.push(value);
    const children = Object.values(value);
    meter.tick(children.length);
    for (const child of children) if (child !== null && typeof child === 'object') pending.push(child);
  }
  meter.tick(2);
  // Four numeric fields and the record/extent proof for each produced bound.
  meter.tick((workflows.length + nodes.length) * 10);
  meter.tick(nodes.length * 2);
  operationCount.used = meter.used;
  operationCount.exhausted = meter.exhausted;
  for (let index = freezeOrder.length - 1; index >= 0; index -= 1) Object.freeze(freezeOrder[index]);
  for (const item of workflows) { retainOwnedLayoutBounds(item.bounds); retainOwnedLayoutBounds(item.localBounds); }
  for (const item of nodes) {
    retainOwnedLayoutBounds(item.bounds); retainOwnedLayoutBounds(item.localBounds);
    retainOwnedLayoutNode(item, ownedNodeScopes.get(item)!);
  }
  return result;
};

export const computeParsedInitialLayout = (input: ParsedInput, meter: Meter): InitialLayoutResult => {
  const warnings = computeWarningDiagnostics(input, meter);
  if (!meter.exhausted) {
    meter.interrupt = true;
    try {
      const layout = createBaselinePlacement(input, meter, false);
      return materialize(input, layout, warnings, 'layout', meter);
    } catch (error) {
      if (error !== BUDGET_EXCEEDED) throw error;
    }
    meter.interrupt = false;
  }
  const layout = createBaselinePlacement(input, meter, true);
  const diagnostics = [...warnings, diagnostic(
    'LAYOUT_OPERATION_BUDGET_EXHAUSTED',
    'warning',
    'The operation budget selected deterministic fallback placement.',
    '$["options"]["maxOperations"]',
  )];
  return materialize(input, layout, diagnostics, 'fallback', meter);
};

const MAX_COLLECTION_LENGTH = 20_000;
const MAX_OWN_PROPERTIES = 128;
const MAX_AGGREGATE_VALUES = 200_000;
const MAX_TEXT_LENGTH = 4_096;
const MAX_VALUE_DEPTH = 64;
const MAX_WORKFLOW_PATH_DEPTH = 128;
const MAX_CONTAINMENT_DEPTH = 512;
const PRESENTATION_ENTRY_INDEXING_OPERATIONS = 64;
const INVALID = Symbol('invalid-layout-value');

type Snapshot = null | boolean | number | string | SnapshotArray | SnapshotRecord;
type SnapshotArray = Array<Snapshot | typeof INVALID>;
type SnapshotRecord = { [key: string]: Snapshot | typeof INVALID };

const indexPath = (base: string, index: number): string => `${base}[${index}]`;

interface SnapshotState {
  readonly diagnostics: Diagnostic[];
  readonly meter: Meter;
  readonly active: WeakSet<object>;
  aggregate: number;
  terminal: boolean;
}

const PRESENTATION_NODE_PATH = /^\$\["presentation"\]\["nodes"\]\[\d+\]$/;
const PRESENTATION_POSITION_PATH = /^\$\["presentation"\]\["nodes"\]\[\d+\]\["position"\]$/;
const PRESENTATION_SIZE_PATH = /^\$\["presentation"\]\["nodes"\]\[\d+\]\["size"\]$/;
const WORKFLOW_ARRAY_PATH = /^\$(?:\["scene"\](?:\["workflowPath"\]|\["(?:nodes|workflows|routes)"\]\[\d+\](?:\["(?:source|target)"\])?\["(?:workflowPath|parentWorkflowPath)"\])|\["presentation"\]\["nodes"\]\[\d+\]\["workflowPath"\])$/;

const snapshotRequest = (input: unknown, meter: Meter, ownedDataProperties?: WeakMap<object, readonly string[]>): { value: Snapshot | typeof INVALID; diagnostics: Diagnostic[]; terminal: boolean } => {
  const state: SnapshotState = {
    diagnostics: [], meter, active: new WeakSet<object>(), aggregate: 0, terminal: false,
  };

  const reject = (code: InitialLayoutDiagnosticCode, message: string, path: string, terminal = false): typeof INVALID => {
    state.diagnostics.push(diagnostic(code, 'error', message, path));
    if (terminal) state.terminal = true;
    return INVALID;
  };
  // Reuse only fully admitted immutable string arrays. Aggregate admission still
  // measures the expanded request, not its number of distinct object identities.
  const immutablePaths = new WeakMap<object, SnapshotArray>();
  const pendingPaths = new Map<string, { source: object; target: SnapshotArray; remaining: number }>();

  const relayoutDescriptor = input !== null && typeof input === 'object'
    ? (() => {
        try {
          return Reflect.getOwnPropertyDescriptor(input, 'relayout');
        } catch {
          return undefined;
        }
      })()
    : undefined;
  const ignorePresentation = relayoutDescriptor !== undefined
    && Object.hasOwn(relayoutDescriptor, 'value')
    && relayoutDescriptor.value === true;

  const makeContainer = createGeometryContainer(state, INVALID, reject, {
    domain: 'Layout',
    codes: {
      depth: 'LAYOUT_VALUE_DEPTH_EXCEEDED', cycle: 'CYCLIC_LAYOUT_VALUE', plain: 'NON_PLAIN_LAYOUT_VALUE',
      collection: 'LAYOUT_COLLECTION_LIMIT_EXCEEDED', properties: 'LAYOUT_PROPERTY_LIMIT_EXCEEDED',
      text: 'LAYOUT_TEXT_LIMIT_EXCEEDED', aggregate: 'LAYOUT_VALUE_LIMIT_EXCEEDED',
    },
    maxDepth: MAX_VALUE_DEPTH, maxCollection: MAX_COLLECTION_LENGTH, maxProperties: MAX_OWN_PROPERTIES,
    maxText: MAX_TEXT_LENGTH, maxAggregate: MAX_AGGREGATE_VALUES,
    catchReflection: true, strictArrayKeys: true,
    ownedDataProperties,
    excludeRootKey: ignorePresentation ? 'presentation' : undefined,
    skipAggregate: path => path.startsWith('$["presentation"]'),
    selectedNames: path => path === '$["presentation"]'
      ? ['nodes']
      : PRESENTATION_NODE_PATH.test(path)
        ? ['workflowPath', 'nodeId', 'position', 'size']
        : PRESENTATION_POSITION_PATH.test(path)
          ? ['x', 'y']
          : PRESENTATION_SIZE_PATH.test(path) ? ['width', 'height'] : undefined,
    arrayCreated: (source, target, _names, path) => {
      if (target.length > 0 && WORKFLOW_ARRAY_PATH.test(path)) {
        pendingPaths.set(path, { source, target, remaining: target.length });
      }
    },
  });

  const primitive = (value: unknown, path: string): Snapshot | typeof INVALID | undefined => {
    state.meter.tick();
    if (value !== null && typeof value === 'object' && WORKFLOW_ARRAY_PATH.test(path)) {
      state.meter.tick();
      const retained = immutablePaths.get(value);
      if (retained !== undefined) {
        state.meter.tick();
        if (!path.startsWith('$["presentation"]')) {
          if (state.aggregate + retained.length + 2 > MAX_AGGREGATE_VALUES) {
            return reject('LAYOUT_VALUE_LIMIT_EXCEEDED', 'Layout input exceeds the aggregate value limit.', path, true);
          }
          state.aggregate += retained.length + 2;
        }
        return retained;
      }
    }
    if (value === null || typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      if (value.length > MAX_TEXT_LENGTH) return reject('LAYOUT_TEXT_LIMIT_EXCEEDED', 'Layout text exceeds the supported length.', path, true);
      const arrayPath = path.slice(0, path.lastIndexOf('['));
      state.meter.tick();
      const pending = pendingPaths.get(arrayPath);
      if (pending !== undefined && --pending.remaining === 0) {
        pendingPaths.delete(arrayPath);
        // Prove immutability and captured-value equality in one descriptor traversal.
        // A proxy may change and freeze its target during the extensibility probe.
        state.meter.tick(pending.target.length * 2 + 4);
        try {
          if (!Object.isExtensible(pending.source)) {
            const keys = Reflect.ownKeys(pending.source);
            const length = Reflect.getOwnPropertyDescriptor(pending.source, 'length');
            let unchanged = keys.length === pending.target.length + 1
              && length !== undefined && Object.hasOwn(length, 'value')
              && length.value === pending.target.length
              && length.writable === false && length.configurable === false
              && Object.getPrototypeOf(pending.source) === Array.prototype;
            for (let index = 0; unchanged && index < pending.target.length; index += 1) {
              const descriptor = Reflect.getOwnPropertyDescriptor(pending.source, String(index));
              // The last primitive is assigned to the target after this callback returns.
              const captured = index === pending.target.length - 1 ? value : pending.target[index];
              unchanged = descriptor !== undefined && Object.hasOwn(descriptor, 'value')
                && descriptor.writable === false && descriptor.configurable === false
                && descriptor.value === captured;
            }
            if (unchanged) immutablePaths.set(pending.source, pending.target);
          }
        } catch {
          return reject('NON_PLAIN_LAYOUT_VALUE', 'Layout values must expose ordinary data properties.', arrayPath);
        }
      }
      return value;
    }
    if (typeof value === 'number') return value;
    if (typeof value === 'function') return reject('EXECUTABLE_LAYOUT_VALUE', 'Executable values are not supported.', path);
    if (typeof value !== 'object') return reject('NON_PLAIN_LAYOUT_VALUE', 'Unsupported layout value.', path);
    return undefined;
  };

  return captureGeometrySnapshot(
    input, state, INVALID, primitive, makeContainer, reject,
    'ACCESSOR_LAYOUT_VALUE', 'NON_PLAIN_LAYOUT_VALUE',
  );
};


const asRecord = (value: Snapshot | typeof INVALID | undefined): SnapshotRecord | undefined => (
  value !== INVALID && value !== null && !Array.isArray(value) && typeof value === 'object' ? value : undefined
);
const asArray = (value: Snapshot | typeof INVALID | undefined): SnapshotArray | undefined => Array.isArray(value) ? value : undefined;

const parseInput = (snapshot: Snapshot | typeof INVALID, meter: Meter, snapshotDiagnostics: readonly Diagnostic[]): ParsedInput => {
  if (snapshot === INVALID) throw new InitialLayoutError(snapshotDiagnostics);
  const errors: Diagnostic[] = [...snapshotDiagnostics];
  const root = asRecord(snapshot);
  const sceneValue = root?.scene;
  const optionsValue = root?.options;
  const presentationValue = root?.presentation;
  if (sceneValue === INVALID || optionsValue === INVALID || presentationValue === INVALID) {
    throw new InitialLayoutError(snapshotDiagnostics);
  }
  const scene = asRecord(sceneValue);
  const rawOptions = asRecord(optionsValue);
  if (!root) errors.push(diagnostic('INVALID_LAYOUT_REQUEST', 'Layout request must be an object.', '$'));
  if (!scene) errors.push(diagnostic('INVALID_LAYOUT_SCENE', 'scene must be an object.', '$["scene"]'));
  if (!rawOptions) errors.push(diagnostic('INVALID_LAYOUT_OPTIONS', 'options must be an object.', '$["options"]'));

  const parsedPaths = new WeakMap<SnapshotArray, string[]>();
  const parsePath = (value: Snapshot | typeof INVALID | undefined, path: string): string[] | undefined => {
    if (value === INVALID) return undefined;
    const array = asArray(value);
    if (!array || array.length === 0 || array.length > MAX_WORKFLOW_PATH_DEPTH) {
      errors.push(diagnostic('INVALID_LAYOUT_WORKFLOW_PATH', 'Workflow paths must be non-empty arrays within the path limit.', path));
      return undefined;
    }
    meter.tick();
    const retained = parsedPaths.get(array);
    if (retained !== undefined) return retained;
    const result: string[] = [];
    for (let index = 0; index < array.length; index += 1) {
      meter.tick();
      const segment = array[index];
      if (typeof segment !== 'string' || segment.trim() === '') {
        errors.push(diagnostic('INVALID_LAYOUT_WORKFLOW_PATH', 'Workflow path segments must be non-empty strings.', indexPath(path, index)));
        return undefined;
      }
      result.push(segment);
    }
    meter.tick();
    parsedPaths.set(array, result);
    return result;
  };
  const parseId = (value: Snapshot | typeof INVALID | undefined, path: string, code: InitialLayoutDiagnosticCode): string | undefined => {
    meter.tick();
    if (value === INVALID) return undefined;
    if (typeof value !== 'string' || value.trim() === '') {
      errors.push(diagnostic(code, 'Layout identities must be non-empty strings.', path));
      return undefined;
    }
    return value;
  };
  const collection = (name: string): SnapshotArray => {
    const field = scene?.[name];
    if (field === INVALID) return [];
    const value = asArray(field);
    if (!value) errors.push(diagnostic('INVALID_LAYOUT_SCENE', `${name} must be an array.`, `$["scene"][${JSON.stringify(name)}]`));
    return value ?? [];
  };

  const workflows: ParsedWorkflow[] = [];
  const workflowKeys = new Set<string>();
  for (const [index, value] of collection('workflows').entries()) {
    meter.tick();
    const path = `$["scene"]["workflows"][${index}]`;
    const record = asRecord(value);
    if (!record) {
      if (value !== INVALID) errors.push(diagnostic('INVALID_LAYOUT_WORKFLOW', 'Workflow declarations must be objects.', path));
      continue;
    }
    const workflowPath = parsePath(record.workflowPath, `${path}["workflowPath"]`);
    if (!workflowPath) continue;
    const key = pathKey(workflowPath);
    if (workflowKeys.has(key)) errors.push(diagnostic('DUPLICATE_LAYOUT_WORKFLOW_ID', 'Workflow paths must be unique.', `${path}["workflowPath"]`));
    workflowKeys.add(key);
    let parent: string | undefined;
    if (record.parentWorkflowPath !== undefined) {
      const parentPath = parsePath(record.parentWorkflowPath, `${path}["parentWorkflowPath"]`);
      if (parentPath) parent = pathKey(parentPath);
    }
    const entryStepIdentity = parseId(
      record.entryStepIdentity,
      `${path}["entryStepIdentity"]`,
      'INVALID_LAYOUT_ENTRY_ID',
    );
    if (!entryStepIdentity) continue;
    workflows.push({
      path: workflowPath,
      key,
      ...(parent ? { parent } : {}),
      entryStepIdentity,
      index,
    });
  }

  const rootPath = parsePath(scene?.workflowPath, '$["scene"]["workflowPath"]');
  const rootKey = rootPath ? pathKey(rootPath) : '';
  if (rootPath && !workflowKeys.has(rootKey)) {
    errors.push(diagnostic('MISSING_LAYOUT_SCENE_ROOT', 'The scene root workflow must be declared.', '$["scene"]["workflowPath"]'));
  }
  const workflowByKey = new Map(workflows.map(item => [item.key, item]));
  for (const workflow of workflows) {
    meter.tick(workflow.path.length + 1);
    const itemPath = `$["scene"]["workflows"][${workflow.index}]`;
    const isRoot = workflow.key === rootKey;
    const rooted = rootPath !== undefined
      && workflow.path.length >= rootPath.length
      && rootPath.every((segment, index) => workflow.path[index] === segment);
    if (!rooted) errors.push(diagnostic('DISCONNECTED_LAYOUT_WORKFLOW', 'Every workflow must descend from the scene root.', `${itemPath}["workflowPath"]`));
    if (isRoot) {
      if (workflow.parent !== undefined) errors.push(diagnostic('INVALID_LAYOUT_WORKFLOW_PARENT', 'The scene root cannot declare a parent.', `${itemPath}["parentWorkflowPath"]`));
      continue;
    }
    const expected = pathKey(workflow.path.slice(0, -1));
    if (workflow.parent !== expected) errors.push(diagnostic('INVALID_LAYOUT_WORKFLOW_PARENT', 'A workflow parent must equal its structured path prefix.', `${itemPath}["parentWorkflowPath"]`));
    else if (!workflowByKey.has(expected)) errors.push(diagnostic('UNKNOWN_LAYOUT_PARENT', 'The parent workflow is not declared.', `${itemPath}["parentWorkflowPath"]`));
  }

  const groups: ParsedGroup[] = [];
  const groupKeys = new Set<string>();
  const groupByScopeId = new Map<string, ParsedGroup>();
  for (const [index, value] of collection('groups').entries()) {
    meter.tick();
    const path = `$["scene"]["groups"][${index}]`;
    const record = asRecord(value);
    if (!record) {
      if (value !== INVALID) errors.push(diagnostic('INVALID_LAYOUT_GROUP', 'Group declarations must be objects.', path));
      continue;
    }
    const id = parseId(record.id, `${path}["id"]`, 'INVALID_LAYOUT_GROUP_ID');
    const workflowPath = parsePath(record.workflowPath, `${path}["workflowPath"]`);
    if (!id || !workflowPath) continue;
    const workflow = pathKey(workflowPath);
    const key = entityKey('group', workflow, id);
    if (groupKeys.has(key)) errors.push(diagnostic('DUPLICATE_LAYOUT_GROUP_ID', 'Group identities must be unique within a workflow.', `${path}["id"]`));
    groupKeys.add(key);
    const parentGroupId = record.parentGroupId === undefined ? undefined : parseId(record.parentGroupId, `${path}["parentGroupId"]`, 'INVALID_LAYOUT_GROUP_ID');
    const group = { id, workflowPath, workflow, ...(parentGroupId ? { parentGroupId } : {}), key, index };
    groups.push(group);
    groupByScopeId.set(`${workflow}:${JSON.stringify(id)}`, group);
    if (!workflowByKey.has(workflow)) errors.push(diagnostic('UNKNOWN_LAYOUT_WORKFLOW', 'The group workflow is not declared.', `${path}["workflowPath"]`));
  }
  for (const group of groups) {
    if (group.parentGroupId && !groupByScopeId.has(`${group.workflow}:${JSON.stringify(group.parentGroupId)}`)) {
      errors.push(diagnostic('UNKNOWN_LAYOUT_PARENT', 'The parent group is not declared in this workflow.', `$["scene"]["groups"][${group.index}]["parentGroupId"]`));
    }
  }

  const nodes: ParsedNode[] = [];
  const nodeKeys = new Set<string>();
  const nodeByScopeId = new Map<string, ParsedNode>();
  const nodeTargetCounts = new Map<string, number>();
  for (const [index, value] of collection('nodes').entries()) {
    meter.tick();
    const path = `$["scene"]["nodes"][${index}]`;
    const record = asRecord(value);
    if (!record) {
      if (value !== INVALID) errors.push(diagnostic('INVALID_LAYOUT_NODE', 'Node declarations must be objects.', path));
      continue;
    }
    const id = parseId(record.id, `${path}["id"]`, 'INVALID_LAYOUT_NODE_ID');
    const workflowPath = parsePath(record.workflowPath, `${path}["workflowPath"]`);
    if (record.size === INVALID) continue;
    const size = asRecord(record.size);
    const width = size?.width;
    const height = size?.height;
    if (width === INVALID || height === INVALID) continue;
    const validSize = typeof width === 'number' && Number.isFinite(width) && width > 0 && width <= Number.MAX_SAFE_INTEGER
      && typeof height === 'number' && Number.isFinite(height) && height > 0 && height <= Number.MAX_SAFE_INTEGER;
    if (!validSize) errors.push(diagnostic('INVALID_LAYOUT_GEOMETRY', 'Node dimensions must be positive finite safe numbers.', `${path}["size"]`));
    if (!id || !workflowPath || !validSize) continue;
    const workflow = pathKey(workflowPath);
    const key = entityKey('node', workflow, id);
    if (nodeKeys.has(key)) errors.push(diagnostic('DUPLICATE_LAYOUT_NODE_ID', 'Node identities must be unique within a workflow.', `${path}["id"]`));
    nodeKeys.add(key);
    const parentGroupId = record.parentGroupId === undefined ? undefined : parseId(record.parentGroupId, `${path}["parentGroupId"]`, 'INVALID_LAYOUT_GROUP_ID');
    const parsed: ParsedNode = { id, workflowPath, workflow, ...(parentGroupId ? { parentGroupId } : {}), key, index, width, height };
    nodes.push(parsed);
    nodeByScopeId.set(`${workflow}:${JSON.stringify(id)}`, parsed);
    const targetKey = nodeIdentityKey(workflowPath, id);
    nodeTargetCounts.set(targetKey, (nodeTargetCounts.get(targetKey) ?? 0) + 1);
    if (!workflowByKey.has(workflow)) errors.push(diagnostic('UNKNOWN_LAYOUT_WORKFLOW', 'The node workflow is not declared.', `${path}["workflowPath"]`));
    if (parentGroupId && !groupByScopeId.has(`${workflow}:${JSON.stringify(parentGroupId)}`)) {
      errors.push(diagnostic('UNKNOWN_LAYOUT_PARENT', 'The parent group is not declared in this workflow.', `${path}["parentGroupId"]`));
    }
  }
  const rejectedNodeSnapshot = snapshotDiagnostics.some(
    item => item.path.startsWith('$["scene"]["nodes"]'),
  );
  if (!rejectedNodeSnapshot) {
    for (const workflow of workflows) {
      if (!nodeByScopeId.has(`${workflow.key}:${JSON.stringify(workflow.entryStepIdentity)}`)) {
        errors.push(diagnostic(
          'UNKNOWN_LAYOUT_ENTRY_NODE',
          'The resolved workflow entry must name a node in the same workflow.',
          `$["scene"]["workflows"][${workflow.index}]["entryStepIdentity"]`,
        ));
      }
    }
  }

  const relayout = root?.relayout;
  if (relayout !== undefined && relayout !== false && relayout !== true) {
    errors.push(diagnostic(
      'INVALID_LAYOUT_RELAYOUT',
      'relayout must be a boolean when provided.',
      '$["relayout"]',
    ));
  }
  const presentationNodes: ParsedPresentationNode[] = [];
  if (relayout !== true && presentationValue !== undefined) {
    const presentationRecord = asRecord(presentationValue);
    if (!presentationRecord) {
      errors.push(diagnostic(
        'INVALID_LAYOUT_PRESENTATION',
        'presentation must be an object.',
        '$["presentation"]',
      ));
    } else {
      const rawPresentationNodes = asArray(presentationRecord.nodes);
      if (!rawPresentationNodes) {
        errors.push(diagnostic(
          'INVALID_LAYOUT_PRESENTATION',
          'presentation.nodes must be an array.',
          '$["presentation"]["nodes"]',
        ));
      } else {
        meter.tick(rawPresentationNodes.length * PRESENTATION_ENTRY_INDEXING_OPERATIONS);
        const presentationKeys = new Set<string>();
        for (const [index, value] of rawPresentationNodes.entries()) {
          meter.tick();
          const path = `$["presentation"]["nodes"][${index}]`;
          const record = asRecord(value);
          if (!record) {
            if (value !== INVALID) {
              errors.push(diagnostic(
                'INVALID_LAYOUT_PRESENTATION_NODE',
                'Presentation node entries must be objects.',
                path,
              ));
            }
            continue;
          }
          const workflowPath = parsePath(record.workflowPath, `${path}["workflowPath"]`);
          const nodeId = parseId(
            record.nodeId,
            `${path}["nodeId"]`,
            'INVALID_LAYOUT_PRESENTATION_NODE_ID',
          );
          let position: InitialLayoutPoint | undefined;
          if (record.position !== undefined && record.position !== INVALID) {
            const valueRecord = asRecord(record.position);
            const x = valueRecord?.x;
            const y = valueRecord?.y;
            if (
              typeof x !== 'number'
              || !Number.isFinite(x)
              || Math.abs(x) > Number.MAX_SAFE_INTEGER
              || typeof y !== 'number'
              || !Number.isFinite(y)
              || Math.abs(y) > Number.MAX_SAFE_INTEGER
            ) {
              errors.push(diagnostic(
                'INVALID_LAYOUT_GEOMETRY',
                'Restored node positions must contain finite safe numbers.',
                `${path}["position"]`,
              ));
            } else {
              position = { x, y };
            }
          } else if (record.position === INVALID) {
            continue;
          }
          let size: InitialLayoutSize | undefined;
          if (record.size !== undefined && record.size !== INVALID) {
            const valueRecord = asRecord(record.size);
            const width = valueRecord?.width;
            const height = valueRecord?.height;
            if (
              typeof width !== 'number'
              || !Number.isFinite(width)
              || width <= 0
              || width > Number.MAX_SAFE_INTEGER
              || typeof height !== 'number'
              || !Number.isFinite(height)
              || height <= 0
              || height > Number.MAX_SAFE_INTEGER
            ) {
              errors.push(diagnostic(
                'INVALID_LAYOUT_GEOMETRY',
                'Restored node sizes must contain positive finite safe numbers.',
                `${path}["size"]`,
              ));
            } else {
              size = { width, height };
            }
          } else if (record.size === INVALID) {
            continue;
          }
          if (!workflowPath || !nodeId) continue;
          const key = nodeIdentityKey(workflowPath, nodeId);
          if (presentationKeys.has(key)) {
            errors.push(diagnostic(
              'DUPLICATE_LAYOUT_PRESENTATION_NODE_ID',
              'Presentation node identities must be unique.',
              path,
            ));
          }
          presentationKeys.add(key);
          if ((nodeTargetCounts.get(key) ?? 0) > 1) {
            errors.push(diagnostic(
              'AMBIGUOUS_LAYOUT_PRESENTATION_TARGET',
              'A restored node identity matches more than one layout node.',
              path,
            ));
          }
          presentationNodes.push({
            workflowPath,
            nodeId,
            key,
            index,
            ...(position === undefined ? {} : { position }),
            ...(size === undefined ? {} : { size }),
          });
        }
      }
    }
  }

  const presentationByKey = new Map(presentationNodes.map(item => [item.key, item]));
  if (presentationNodes.length > 0) {
    for (const node of nodes) {
      meter.tick();
      const restored = presentationByKey.get(nodeIdentityKey(node.workflowPath, node.id));
      if (restored !== undefined) {
        node.restored = {
          ...(restored.position === undefined ? {} : { position: restored.position }),
          ...(restored.size === undefined ? {} : { size: restored.size }),
        };
        const x = restored.position?.x ?? 0;
        const y = restored.position?.y ?? 0;
        const width = restored.size?.width ?? node.width;
        const height = restored.size?.height ?? node.height;
        if (
          !Number.isFinite(x + width)
          || !Number.isFinite(y + height)
          || Math.abs(x + width) > Number.MAX_SAFE_INTEGER
          || Math.abs(y + height) > Number.MAX_SAFE_INTEGER
        ) {
          errors.push(diagnostic(
            'INVALID_LAYOUT_GEOMETRY',
            'Restored node bounds are not safely representable.',
            `$["presentation"]["nodes"][${restored.index}]`,
          ));
        }
      }
    }
  }

  const routes: ParsedRoute[] = [];
  const routeKeys = new Set<string>();
  for (const [index, value] of collection('routes').entries()) {
    meter.tick();
    const path = `$["scene"]["routes"][${index}]`;
    const record = asRecord(value);
    if (!record) {
      if (value !== INVALID) errors.push(diagnostic('INVALID_LAYOUT_ROUTE', 'Route declarations must be objects.', path));
      continue;
    }
    const id = parseId(record.id, `${path}["id"]`, 'INVALID_LAYOUT_ROUTE_ID');
    const routePath = parsePath(record.workflowPath, `${path}["workflowPath"]`);
    if (record.source === INVALID || record.target === INVALID) continue;
    const source = asRecord(record.source);
    const target = asRecord(record.target);
    const sourcePath = parsePath(source?.workflowPath, `${path}["source"]["workflowPath"]`);
    const targetPath = parsePath(target?.workflowPath, `${path}["target"]["workflowPath"]`);
    const sourceId = parseId(source?.id, `${path}["source"]["id"]`, 'INVALID_LAYOUT_NODE_ID');
    const targetId = parseId(target?.id, `${path}["target"]["id"]`, 'INVALID_LAYOUT_NODE_ID');
    if (!id || !routePath || !sourcePath || !targetPath || !sourceId || !targetId) continue;
    const workflow = pathKey(routePath);
    const routeKey = `${workflow}:${JSON.stringify(id)}`;
    if (routeKeys.has(routeKey)) errors.push(diagnostic('DUPLICATE_LAYOUT_ROUTE_ID', 'Route identities must be unique within a workflow.', `${path}["id"]`));
    routeKeys.add(routeKey);
    if (!workflowByKey.has(workflow)) {
      errors.push(diagnostic('UNKNOWN_LAYOUT_WORKFLOW', 'The route workflow is not declared.', `${path}["workflowPath"]`));
    }
    const sourceWorkflow = pathKey(sourcePath);
    const targetWorkflow = pathKey(targetPath);
    if (sourceWorkflow !== workflow || targetWorkflow !== workflow) {
      errors.push(diagnostic('CROSS_WORKFLOW_LAYOUT_ROUTE', 'Routes must remain within their declared workflow.', path));
      continue;
    }
    if (!nodeByScopeId.has(`${workflow}:${JSON.stringify(sourceId)}`)) errors.push(diagnostic('UNKNOWN_LAYOUT_ROUTE_ENDPOINT', 'The source node is not declared.', `${path}["source"]`));
    if (!nodeByScopeId.has(`${workflow}:${JSON.stringify(targetId)}`)) errors.push(diagnostic('UNKNOWN_LAYOUT_ROUTE_ENDPOINT', 'The target node is not declared.', `${path}["target"]`));
    routes.push({ id, workflow, source: sourceId, target: targetId, index });
  }

  const numberOption = (name: keyof InitialLayoutOptions, integer: boolean): number => {
    const value = rawOptions?.[name];
    if (value === INVALID) return 0;
    const valid = typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER
      && (!integer || Number.isSafeInteger(value));
    if (!valid) errors.push(diagnostic('INVALID_LAYOUT_OPTIONS', `${name} must be a non-negative finite safe number.`, `$["options"][${JSON.stringify(name)}]`));
    return valid ? value : 0;
  };
  const direction = rawOptions?.direction;
  if (direction !== INVALID && direction !== 'right' && direction !== 'down') errors.push(diagnostic('INVALID_LAYOUT_OPTIONS', 'direction must be "right" or "down".', '$["options"]["direction"]'));
  const options: InitialLayoutOptions = {
    direction: direction === 'down' ? 'down' : 'right',
    horizontalGap: numberOption('horizontalGap', false),
    verticalGap: numberOption('verticalGap', false),
    workflowPadding: numberOption('workflowPadding', false),
    groupPadding: numberOption('groupPadding', false),
    maxOperations: numberOption('maxOperations', true),
  };

  // Iterative parent walking catches cycles and enforces a hard containment limit.
  for (const group of groups) {
    const seen = new Set<string>();
    let current: ParsedGroup | undefined = group;
    let depth = 0;
    while (current?.parentGroupId) {
      meter.tick();
      if (seen.has(current.key)) {
        errors.push(diagnostic('CONTAINMENT_CYCLE', 'Group containment must be acyclic.', `$["scene"]["groups"][${group.index}]["parentGroupId"]`));
        break;
      }
      seen.add(current.key);
      depth += 1;
      if (depth > MAX_CONTAINMENT_DEPTH) {
        errors.push(diagnostic('LAYOUT_CONTAINMENT_DEPTH_EXCEEDED', 'Group containment exceeds the supported depth.', `$["scene"]["groups"][${group.index}]`));
        break;
      }
      current = groupByScopeId.get(`${group.workflow}:${JSON.stringify(current.parentGroupId)}`);
    }
  }

  if (errors.length > 0) throw new InitialLayoutError(errors);
  return {
    root: rootKey,
    workflows,
    groups,
    nodes,
    routes,
    presentationNodes,
    nodeTargetCounts,
    options,
  };
};


export const admitInitialLayout = (request: InitialLayoutRequest, ownedDataProperties?: WeakMap<object, readonly string[]>): { input: ParsedInput; meter: Meter } => {
  // Snapshot work precedes trusted option parsing, so it is counted against a conservative zero limit first.
  const bootstrap = new Meter(0);
  const snapshotResult = snapshotRequest(request, bootstrap, ownedDataProperties);
  if (snapshotResult.terminal) throw new InitialLayoutError(snapshotResult.diagnostics);
  const snapshot = snapshotResult.value;
  const optionsRecord = asRecord(asRecord(snapshot)?.options);
  const declaredLimit = optionsRecord?.maxOperations;
  const limit = typeof declaredLimit === 'number' && Number.isSafeInteger(declaredLimit) && declaredLimit >= 0 ? declaredLimit : 0;
  const meter = new Meter(limit);
  meter.used = bootstrap.used;
  meter.exhausted = meter.used > limit;
  const input = parseInput(snapshot, meter, snapshotResult.diagnostics);
  return { input, meter };
};
