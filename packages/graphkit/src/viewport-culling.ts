import type { RouteGeometry } from './routing/geometry.js';

export interface WorkflowCullingBounds { x: number; y: number; width: number; height: number }
export interface WorkflowCullingItem {
  id: string;
  kind: 'node' | 'edge';
  /** Caller certifies these bounds include every visible and interactive part. */
  bounds: WorkflowCullingBounds | null;
  /** An explicit host/renderer guarantee that temporary culling preserves its contract. */
  cullSafe: boolean;
}
export interface WorkflowCullingResult { nodeIds: string[]; edgeIds: string[] }
export interface WorkflowCullingIndex {
  /** Unknown, invalid and zero-sized viewport measurements retain the entire render set. */
  query(viewport: WorkflowCullingBounds | null, retain?: { nodeIds?: ReadonlySet<string>; edgeIds?: ReadonlySet<string> }): WorkflowCullingResult;
}
type Box = { left: number; top: number; right: number; bottom: number };
type Item = { ordinal: number; id: string; kind: 'node' | 'edge'; box: Box };
type Tree = { box: Box; item?: Item; left?: Tree; right?: Tree };
const boxOf = (bounds: WorkflowCullingBounds | null): Box | null => {
  if (!bounds || ![bounds.x, bounds.y, bounds.width, bounds.height, bounds.x + bounds.width, bounds.y + bounds.height].every(Number.isFinite) || bounds.width < 0 || bounds.height < 0) return null;
  return { left: bounds.x, top: bounds.y, right: bounds.x + bounds.width, bottom: bounds.y + bounds.height };
};
const union = (a: Box, b: Box): Box => ({ left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) });
const intersects = (a: Box, b: Box) => a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom;

/**
 * Build one immutable geometry revision. Unknown or unsafe items remain rendered.
 * Two axis sorts followed by stable partition give expected O(n log n) build assuming
 * O(n log n) sort and O(1) Set operations; JS engines do not guarantee these costs.
 * Tree/live working memory is O(n), with O(n log n) cumulative temporary allocation.
 * A query can visit all n entries; output ordering takes O(k log k) for k retained items.
 */
export function createWorkflowCullingIndex(input: readonly WorkflowCullingItem[]): WorkflowCullingIndex {
  const seen = { node: new Set<string>(), edge: new Set<string>() }; const ordinalsById = { node: new Map<string, number>(), edge: new Map<string, number>() }; const items: Item[] = []; const keep: number[] = [];
  const records = input.map((item, ordinal) => {
    if (!item || typeof item.id !== 'string' || !item.id || (item.kind !== 'node' && item.kind !== 'edge') || typeof item.cullSafe !== 'boolean' || seen[item.kind].has(item.id)) throw new TypeError('Invalid culling item.');
    seen[item.kind].add(item.id); ordinalsById[item.kind].set(item.id, ordinal); const box = boxOf(item.bounds);
    if (!item.cullSafe || !box) keep.push(ordinal); else items.push({ ordinal, id: item.id, kind: item.kind, box });
    return { id: item.id, kind: item.kind };
  });
  const x = (item: Item) => item.box.left / 2 + item.box.right / 2;
  const y = (item: Item) => item.box.top / 2 + item.box.bottom / 2;
  const sortBy = (axis: (item: Item) => number) => (a: Item, b: Item) => axis(a) - axis(b) || a.ordinal - b.ordinal;
  const xOrder = [...items].sort(sortBy(x)); const yOrder = [...items].sort(sortBy(y));
  const build = (horizontal: Item[], vertical: Item[]): Tree | undefined => {
    if (!horizontal.length) return undefined;
    if (horizontal.length === 1) return { box: horizontal[0]!.box, item: horizontal[0] };
    let bounds = horizontal[0]!.box; for (let i = 1; i < horizontal.length; i++) bounds = union(bounds, horizontal[i]!.box);
    const order = bounds.right - bounds.left >= bounds.bottom - bounds.top ? horizontal : vertical;
    const leftSet = new Set(order.slice(0, Math.floor(order.length / 2)));
    const lx: Item[] = []; const rx: Item[] = []; const ly: Item[] = []; const ry: Item[] = [];
    for (const item of horizontal) (leftSet.has(item) ? lx : rx).push(item);
    for (const item of vertical) (leftSet.has(item) ? ly : ry).push(item);
    return { box: bounds, left: build(lx, ly), right: build(rx, ry) };
  };
  const tree = build(xOrder, yOrder);
  return {
    query(viewport, retain = {}) {
      const box = boxOf(viewport); const all = !box || !viewport?.width || !viewport.height;
      const ordinals = new Set<number>(keep);
      if (all) for (let i = 0; i < records.length; i++) ordinals.add(i);
      else {
        const stack = tree ? [tree] : [];
        while (stack.length) { const branch = stack.pop()!; if (!intersects(branch.box, box)) continue; if (branch.item) ordinals.add(branch.item.ordinal); else { if (branch.left) stack.push(branch.left); if (branch.right) stack.push(branch.right); } }
        for (const id of retain.nodeIds ?? []) { const ordinal = ordinalsById.node.get(id); if (ordinal !== undefined) ordinals.add(ordinal); }
        for (const id of retain.edgeIds ?? []) { const ordinal = ordinalsById.edge.get(id); if (ordinal !== undefined) ordinals.add(ordinal); }
      }
      const result: WorkflowCullingResult = { nodeIds: [], edgeIds: [] };
      for (const i of [...ordinals].sort((a, b) => a - b)) { const item = records[i]!; (item.kind === 'node' ? result.nodeIds : result.edgeIds).push(item.id); }
      return result;
    },
  };
}

/** Conservative convex-hull bounds for a built-in line/quadratic/cubic route, without stroke, labels or markers. */
export function workflowCullingRouteBounds(route: RouteGeometry, padding = 0): WorkflowCullingBounds | null {
  if (!Number.isFinite(padding) || padding < 0 || !route || !Array.isArray(route.segments)) return null;
  let left = Infinity; let top = Infinity; let right = -Infinity; let bottom = -Infinity;
  const point = (p: { x: number; y: number } | undefined) => { if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return false; left = Math.min(left, p.x); top = Math.min(top, p.y); right = Math.max(right, p.x); bottom = Math.max(bottom, p.y); return true; };
  if (!point(route.start)) return null;
  for (const segment of route.segments) {
    if (!segment || !point(segment.to)) return null;
    if (segment.type === 'Q') { if (!point(segment.control)) return null; }
    else if (segment.type === 'C') { if (!point(segment.control1) || !point(segment.control2)) return null; }
    else if (segment.type !== 'L') return null;
  }
  const result = { x: left - padding, y: top - padding, width: right - left + 2 * padding, height: bottom - top + 2 * padding };
  return boxOf(result) ? result : null;
}

/** Host-owned proof that staged export can preserve the currently culled scene. */
export interface WorkflowCullingExportCapability {
  /** False if stylesheets, resources, custom content or invalidation coverage are not safely available. */
  canCapture(): boolean;
  /** Stable identity changes for every graph, geometry, style, resource or renderer change affecting export. */
  revision(): string | number | symbol;
}
export type WorkflowCullingExportResult<T> = { status: 'captured'; value: T } | { status: 'fallback' | 'stale' };
/**
 * Guard an isolated full-scene capture. Missing capability keeps the live-render
 * fallback; a changed token discards the staged result. The host must supply a
 * token that covers CSSOM and other state that MutationObserver cannot observe.
 */
export async function captureWorkflowCullingExport<T>(capability: WorkflowCullingExportCapability | undefined, capture: (signal?: AbortSignal) => Promise<T>, signal?: AbortSignal): Promise<WorkflowCullingExportResult<T>> {
  signal?.throwIfAborted();
  if (!capability) return { status: 'fallback' };
  const before = capability.revision();
  if (!capability.canCapture()) return { status: 'fallback' };
  if (!Object.is(before, capability.revision())) return { status: 'stale' };
  const value = await capture(signal); signal?.throwIfAborted();
  if (!capability.canCapture()) return { status: 'fallback' };
  if (!Object.is(before, capability.revision())) return { status: 'stale' };
  return { status: 'captured', value };
}
