import type { GraphStateEdge, GraphStateNode, GraphStateSnapshot } from './graph-state.js';
import type { WorkflowViewport } from './persistence.js';

export interface SerializableWorkflowNode extends GraphStateNode { position: { x: number; y: number } }
export interface WorkflowGraphDocument<N extends SerializableWorkflowNode, E extends GraphStateEdge> {
  version: 1 | 2;
  graph: GraphStateSnapshot<N, E>;
  viewport: WorkflowViewport;
}

/** Reject values JSON would silently omit, coerce or transform. Hosts keep callbacks and DOM outside the document. */
function assertJsonValue(value: unknown, allowUnboundedExtents = false): boolean {
  let unbounded = false;
  const active = new WeakSet<object>();
  type Context = 'other' | 'root' | 'graph' | 'nodes' | 'node' | 'extent' | 'min' | 'max';
  const stack: { value: unknown; path: string; context: Context; exit?: boolean }[] = [{ value, path: '$', context: 'root' }];
  const childContext = (context: Context, key: string, array: boolean): Context => {
    if (context === 'root' && key === 'graph') return 'graph';
    if (context === 'graph' && key === 'nodes') return 'nodes';
    if (context === 'nodes' && array && /^(0|[1-9]\d*)$/.test(key)) return 'node';
    if (context === 'node' && key === 'extent') return 'extent';
    if (context === 'extent' && array && key === '0') return 'min';
    if (context === 'extent' && array && key === '1') return 'max';
    return 'other';
  };
  while (stack.length) {
    const item = stack.pop()!;
    const current = item.value;
    if (item.exit) { active.delete(current as object); continue; }
    if (current === null || typeof current === 'string' || typeof current === 'boolean') continue;
    if (typeof current === 'number' && Number.isFinite(current) && !Object.is(current, -0)) continue;
    if (allowUnboundedExtents && ((item.context === 'min' && current === -Infinity) || (item.context === 'max' && current === Infinity))) { unbounded = true; continue; }
    if (typeof current !== 'object') throw new TypeError(`Non-serializable value at ${item.path}.`);
    if (active.has(current)) throw new TypeError(`Circular value at ${item.path}.`);
    const array = Array.isArray(current);
    const prototype = Object.getPrototypeOf(current);
    if (!array && prototype !== null && Object.getPrototypeOf(prototype) !== null) throw new TypeError(`Non-JSON object at ${item.path}.`);
    if (typeof (current as { toJSON?: unknown }).toJSON === 'function') throw new TypeError(`Custom JSON conversion at ${item.path}.`);
    active.add(current);
    stack.push({ value: current, path: item.path, context: item.context, exit: true });
    if (array) {
      for (let i = 0; i < current.length; i++) if (!Object.hasOwn(current, i)) throw new TypeError(`Sparse array at ${item.path}[${i}].`);
    }
    for (const key of Reflect.ownKeys(current)) {
      if (array && key === 'length') continue;
      if (typeof key !== 'string') throw new TypeError(`Symbol key at ${item.path}.`);
      if (array && (!/^(0|[1-9]\d*)$/.test(key) || Number(key) >= current.length)) throw new TypeError(`Non-index array property at ${item.path}.`);
      const descriptor = Object.getOwnPropertyDescriptor(current, key)!;
      if (!descriptor.enumerable || !('value' in descriptor)) throw new TypeError(`Non-JSON property at ${item.path}.${key}.`);
      const cell = (item.context === 'min' || item.context === 'max') && array && (key === '0' || key === '1') ? item.context : childContext(item.context, key, array);
      stack.push({ value: descriptor.value, path: `${item.path}.${key}`, context: cell });
    }
  }
  return unbounded;
}

function validateDocument(value: unknown): asserts value is WorkflowGraphDocument<SerializableWorkflowNode, GraphStateEdge> {
  if (!value || typeof value !== 'object') throw new TypeError('Invalid workflow document.');
  const doc = value as Record<string, unknown>;
  if ((doc.version !== 1 && doc.version !== 2) || !doc.graph || typeof doc.graph !== 'object' || !doc.viewport || typeof doc.viewport !== 'object') throw new TypeError('Invalid workflow document version, graph or viewport.');
  const graph = doc.graph as Record<string, unknown>;
  if (!Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) throw new TypeError('Workflow graph requires nodes and edges arrays.');
  const ids = new Set<string>();
  for (const node of graph.nodes) {
    if (!node || typeof node !== 'object' || typeof node.id !== 'string' || !node.id || ids.has(node.id) || !node.position || typeof node.position !== 'object' || !Number.isFinite(node.position.x) || !Number.isFinite(node.position.y)) throw new TypeError('Invalid workflow node ID or position.');
    ids.add(node.id);
  }
  const edgeIds = new Set<string>();
  for (const edge of graph.edges) {
    if (!edge || typeof edge !== 'object' || typeof edge.id !== 'string' || !edge.id || edgeIds.has(edge.id) || typeof edge.source !== 'string' || !edge.source || typeof edge.target !== 'string' || !edge.target) throw new TypeError('Invalid workflow edge ID or endpoint.');
    edgeIds.add(edge.id);
  }
  const viewport = doc.viewport as Record<string, unknown>;
  if (typeof viewport.x !== 'number' || !Number.isFinite(viewport.x) || typeof viewport.y !== 'number' || !Number.isFinite(viewport.y) || typeof viewport.zoom !== 'number' || !Number.isFinite(viewport.zoom) || viewport.zoom <= 0) throw new TypeError('Invalid workflow viewport.');
}

/** Validate the special wire extent without converting arbitrary node data. */
function mapExtent(extent: unknown, direction: 'encode' | 'decode'): { value: unknown; hasSentinel: boolean } {
  if (!Array.isArray(extent)) return { value: extent, hasSentinel: false };
  if (extent.length !== 2 || extent.some(row => !Array.isArray(row) || row.length !== 2)) throw new TypeError('Invalid workflow coordinate extent.');
  let hasSentinel = false;
  const mapped = extent.map((row, index) => row.map((cell: unknown) => {
    if (direction === 'encode' && ((index === 0 && cell === -Infinity) || (index === 1 && cell === Infinity))) { hasSentinel = true; return null; }
    if (direction === 'decode' && cell === null) { hasSentinel = true; return index === 0 ? -Infinity : Infinity; }
    if (typeof cell !== 'number' || !Number.isFinite(cell) || Object.is(cell, -0)) throw new TypeError('Invalid workflow coordinate extent.');
    return cell;
  }));
  const numeric = direction === 'encode' ? extent : mapped;
  if (numeric[0]![0] > numeric[1]![0] || numeric[0]![1] > numeric[1]![1]) throw new TypeError('Invalid workflow coordinate extent.');
  return { value: mapped, hasSentinel };
}

/** Serialize graph and viewport. Version 2 represents unbounded node extents without losing Infinity. */
export function serializeWorkflowGraph<N extends SerializableWorkflowNode, E extends GraphStateEdge>(graph: { readonly nodes: readonly N[]; readonly edges: readonly E[] }, viewport: WorkflowViewport): string {
  const document = { version: 1 as const, graph, viewport };
  const unbounded = assertJsonValue(document, true);
  validateDocument(document);
  let encoded: unknown = document;
  if (unbounded) {
    let found = false;
    const nodes = graph.nodes.map(node => {
      const value = (node as N & { extent?: unknown }).extent;
      const mapped = mapExtent(value, 'encode'); found ||= mapped.hasSentinel;
      return mapped.hasSentinel ? { ...node, extent: mapped.value } : node;
    });
    if (!found) throw new TypeError('Invalid unbounded workflow extent.');
    encoded = { version: 2, graph: { ...graph, nodes }, viewport };
    assertJsonValue(encoded);
  }
  try { return JSON.stringify(encoded); } catch (cause) { throw new TypeError('Unable to serialize workflow document.', { cause }); }
}

/** Parse and validate an independent graph/viewport snapshot; no live canvas is changed. */
export function deserializeWorkflowGraph<N extends SerializableWorkflowNode = SerializableWorkflowNode, E extends GraphStateEdge = GraphStateEdge>(text: string): WorkflowGraphDocument<N, E> {
  let document: unknown;
  try { document = JSON.parse(text) as unknown; } catch (cause) { throw new TypeError('Invalid workflow document JSON.', { cause }); }
  assertJsonValue(document);
  validateDocument(document);
  if (document.version === 2) {
    let found = false;
    for (const node of document.graph.nodes) {
      const item = node as SerializableWorkflowNode & { extent?: unknown };
      const mapped = mapExtent(item.extent, 'decode'); found ||= mapped.hasSentinel;
      if (mapped.hasSentinel) item.extent = mapped.value;
    }
    if (!found) throw new TypeError('Invalid unbounded workflow extent.');
  }
  return document as WorkflowGraphDocument<N, E>;
}
