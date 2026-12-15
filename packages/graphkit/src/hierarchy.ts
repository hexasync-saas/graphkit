import { resizeWorkflowRect, type WorkflowResizeHandle } from './resize-session.js';

export type WorkflowCoordinateExtent = readonly [readonly [number, number], readonly [number, number]];
export interface WorkflowHierarchyNode {
  id: string; position: { x: number; y: number }; width?: number; height?: number;
  parentId?: string; origin?: readonly [number, number]; group?: { expanded: boolean; collapsible?: boolean };
  extent?: 'parent' | WorkflowCoordinateExtent | null; expandParent?: boolean;
}
export interface WorkflowHierarchyEdge { id: string; source: string; target: string }
export interface WorkflowHierarchyRect { x: number; y: number; width: number; height: number }
export interface WorkflowHierarchyDiagnostic { id: string; reason: 'missing-parent' | 'non-group-parent' | 'cycle' | 'invalid-geometry' }
/** Workflow requires group parents; plain parents opt into Vue Flow subflow semantics. */
export interface WorkflowHierarchyOptions { parentPolicy?: 'workflow' | 'any-node' }
export interface WorkflowHierarchyResult<N, E> {
  rects: Map<string, WorkflowHierarchyRect>; visibleNodes: N[]; visibleEdges: E[];
  invalidIds: string[]; danglingEdgeIds: string[]; diagnostics: WorkflowHierarchyDiagnostic[];
}

function validCoordinateExtent(value: unknown): value is WorkflowCoordinateExtent {
  if (!Array.isArray(value) || value.length !== 2 || value.some(point => !Array.isArray(point) || point.length !== 2 || point.some(number => typeof number !== 'number' || Number.isNaN(number)))) return false;
  return value[0][0] <= value[1][0] && value[0][1] <= value[1][1] && value[0].every((number: number) => number !== Infinity) && value[1].every((number: number) => number !== -Infinity);
}

/** Clamp a node's top-left to its coordinate extent, relative to its parent when present. */
export function clampWorkflowCoordinateExtent(rect: WorkflowHierarchyRect, extent: WorkflowCoordinateExtent, parent?: WorkflowHierarchyRect): WorkflowHierarchyRect {
  if (!validCoordinateExtent(extent)) throw new TypeError('Invalid node coordinate extent.');
  const x = parent?.x ?? 0; const y = parent?.y ?? 0;
  const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);
  const next = { ...rect, x: clamp(rect.x, extent[0][0] + x, extent[1][0] + x - rect.width), y: clamp(rect.y, extent[0][1] + y, extent[1][1] + y - rect.height) };
  if (![next.x, next.y, next.x + next.width, next.y + next.height].every(Number.isFinite)) throw new RangeError('Node coordinate extent produces non-finite geometry.');
  return next;
}

function coordinateLimits(extent: WorkflowCoordinateExtent, parent?: WorkflowHierarchyRect) {
  if (!validCoordinateExtent(extent)) throw new TypeError('Invalid node coordinate extent.');
  const x = parent?.x ?? 0; const y = parent?.y ?? 0;
  return { left: extent[0][0] + x, top: extent[0][1] + y, right: extent[1][0] + x, bottom: extent[1][1] + y };
}

/** Resolve each parent chain once; collapsed descendants are hidden, not invalid. */
export function resolveWorkflowHierarchy<N extends WorkflowHierarchyNode, E extends WorkflowHierarchyEdge = WorkflowHierarchyEdge>(nodes: readonly N[], edges: readonly E[] = [], options: WorkflowHierarchyOptions = {}): WorkflowHierarchyResult<N, E> {
  if (options.parentPolicy !== undefined && options.parentPolicy !== 'workflow' && options.parentPolicy !== 'any-node') throw new TypeError('Invalid hierarchy parent policy.');
  const byId = new Map<string, N>();
  for (const node of nodes) {
    if (!node.id || byId.has(node.id)) throw new Error(`Duplicate or empty node id '${node.id}'.`);
    byId.set(node.id, node);
  }
  type Entry = { rect: WorkflowHierarchyRect; depth: number; hidden: boolean } | { reason: WorkflowHierarchyDiagnostic['reason'] };
  const entries = new Map<string, Entry>();
  for (const node of nodes) {
    if (entries.has(node.id)) continue;
    const chain: N[] = []; const visiting = new Set<string>(); let current = node; let parent: Entry | undefined;
    while (true) {
      const known = entries.get(current.id);
      if (known) { parent = known; break; }
      if (visiting.has(current.id)) { parent = { reason: 'cycle' }; break; }
      visiting.add(current.id); chain.push(current);
      if (current.parentId === undefined) break;
      const found = byId.get(current.parentId);
      if (!found) { parent = { reason: 'missing-parent' }; break; }
      if (!found.group && options.parentPolicy !== 'any-node') { parent = { reason: 'non-group-parent' }; break; }
      current = found;
    }
    for (let i = chain.length - 1; i >= 0; i--) {
      const item = chain[i]!;
      if (parent && 'reason' in parent) { entries.set(item.id, parent); continue; }
      const width = item.width ?? 0; const height = item.height ?? 0; const origin = item.origin ?? [0, 0];
      let x = (parent?.rect.x ?? 0) + item.position.x - origin[0] * width;
      let y = (parent?.rect.y ?? 0) + item.position.y - origin[1] * height;
      if (![x, y, width, height, origin[0], origin[1], x + width, y + height].every(Number.isFinite) || width < 0 || height < 0) {
        parent = { reason: 'invalid-geometry' }; entries.set(item.id, parent); continue;
      }
      if (item.extent != null && item.extent !== 'parent') {
        try { const clamped = clampWorkflowCoordinateExtent({ x, y, width, height }, item.extent, parent?.rect); x = clamped.x; y = clamped.y; }
        catch { parent = { reason: 'invalid-geometry' }; entries.set(item.id, parent); continue; }
      }
      const parentNode = item.parentId === undefined ? undefined : byId.get(item.parentId);
      let hidden = !!parent?.hidden;
      if (parent && !hidden) { const group = parentNode!.group; hidden = group ? !group.expanded : false; }
      const entry: Entry = { rect: { x, y, width, height }, depth: (parent?.depth ?? -1) + 1, hidden };
      entries.set(item.id, entry); parent = entry;
    }
  }
  const rects = new Map<string, WorkflowHierarchyRect>(); const invalidIds: string[] = []; const diagnostics: WorkflowHierarchyDiagnostic[] = [];
  const levels: N[][] = [];
  for (const node of nodes) {
    const entry = entries.get(node.id)!;
    if ('reason' in entry) { invalidIds.push(node.id); diagnostics.push({ id: node.id, reason: entry.reason }); continue; }
    rects.set(node.id, { ...entry.rect });
    if (!entry.hidden) (levels[entry.depth] ??= []).push(node);
  }
  const visibleNodes = levels.flat(); const visibleEdges: E[] = []; const danglingEdgeIds: string[] = [];
  for (const edge of edges) {
    const source = entries.get(edge.source); const target = entries.get(edge.target);
    if (!source || !target || 'reason' in source || 'reason' in target) danglingEdgeIds.push(edge.id);
    else if (!source.hidden && !target.hidden) visibleEdges.push(edge);
  }
  return { rects, visibleNodes, visibleEdges, invalidIds, danglingEdgeIds, diagnostics };
}

/** Return new records; no input mutation occurs even when validation fails. */
export function reparentWorkflowNodes<N extends WorkflowHierarchyNode>(nodes: readonly N[], ids: readonly string[], parentId?: string, options: WorkflowHierarchyOptions = {}): N[] {
  const hierarchy = resolveWorkflowHierarchy(nodes, [], options);
  if (hierarchy.invalidIds.length) throw new Error('Cannot edit an invalid hierarchy.');
  const byId = new Map(nodes.map((node) => [node.id, node])); const requested = new Set(ids);
  const parent = parentId === undefined ? undefined : byId.get(parentId);
  if (parentId !== undefined && (!parent || (options.parentPolicy !== 'any-node' && !parent.group))) throw new Error(options.parentPolicy === 'any-node' ? 'Target parent must be an existing node.' : 'Target parent must be an existing group.');
  for (const id of requested) if (!byId.has(id)) throw new Error(`Unknown node '${id}'.`);
  for (let ancestor = parent; ancestor; ancestor = ancestor.parentId === undefined ? undefined : byId.get(ancestor.parentId)) if (requested.has(ancestor.id)) throw new Error('Reparent would create a cycle.');
  // Cache whether each ancestor chain contains a selected node. Shared chains are walked once.
  const selectedInChain = new Map<string, boolean>();
  const containsSelected = (id: string | undefined): boolean => {
    const path: string[] = []; let at = id;
    while (at !== undefined && !selectedInChain.has(at)) { path.push(at); at = byId.get(at)?.parentId; }
    let found = at === undefined ? false : selectedInChain.get(at)!;
    for (let i = path.length - 1; i >= 0; i--) { found ||= requested.has(path[i]!); selectedInChain.set(path[i]!, found); }
    return found;
  };
  const roots = new Set([...requested].filter((id) => !containsSelected(byId.get(id)?.parentId)));
  const parentRect = parentId === undefined ? undefined : hierarchy.rects.get(parentId)!;
  return nodes.map((node) => {
    if (!roots.has(node.id)) return node;
    const rect = hierarchy.rects.get(node.id)!; const origin = node.origin ?? [0, 0];
    const position = { x: rect.x - (parentRect?.x ?? 0) + origin[0] * rect.width, y: rect.y - (parentRect?.y ?? 0) + origin[1] * rect.height };
    if (![position.x, position.y].every(Number.isFinite)) throw new RangeError('Reparent position is not finite.');
    if (Array.isArray(node.extent)) { const clamped = clampWorkflowCoordinateExtent(rect, node.extent as WorkflowCoordinateExtent, parentRect); if (clamped.x !== rect.x || clamped.y !== rect.y) throw new RangeError('Reparent cannot preserve position within the node extent.'); }
    if (node.extent === 'parent' && node.parentId !== parentId && parent && parentRect && parent.width !== undefined && parent.height !== undefined && node.width !== undefined && node.height !== undefined &&
      (rect.x < parentRect.x || rect.y < parentRect.y || rect.x + rect.width > parentRect.x + parentRect.width || rect.y + rect.height > parentRect.y + parentRect.height)) {
      throw new RangeError('Reparent cannot preserve position within the parent extent.');
    }
    const copy = { ...node, position }; if (parentId === undefined) delete copy.parentId; else copy.parentId = parentId;
    return copy;
  });
}

export function createWorkflowGroup<N extends WorkflowHierarchyNode>(nodes: readonly N[], group: N, ids: readonly string[], options: WorkflowHierarchyOptions = {}): N[] {
  if (!group.group) throw new Error('New group must have group state.');
  if (nodes.some((node) => node.id === group.id)) throw new Error(`Duplicate node id '${group.id}'.`);
  return reparentWorkflowNodes([...nodes, { ...group, position: { ...group.position } }], ids, group.id, options);
}

export function ungroupWorkflowNode<N extends WorkflowHierarchyNode>(nodes: readonly N[], id: string, options: WorkflowHierarchyOptions = {}): N[] {
  const group = nodes.find((node) => node.id === id);
  if (!group?.group) throw new Error('Node must be an existing group.');
  const children = nodes.filter((node) => node.parentId === id).map((node) => node.id);
  return reparentWorkflowNodes(nodes, children, group.parentId, options).filter((node) => node.id !== id);
}

/** Apply an absolute child rectangle atomically, adjusting parents and siblings without mutating the input. */
export function applyWorkflowChildRect<N extends WorkflowHierarchyNode>(nodes: readonly N[], id: string, rect: WorkflowHierarchyRect, options: WorkflowHierarchyOptions & { mode?: 'move' | 'resize'; handle?: WorkflowResizeHandle; keepAspectRatio?: boolean; aspectRatioAnchor?: 'legacy' | 'vue-flow'; axisPlan?: { childOffset: { x: number; y: number } } } = {}): N[] {
  const hierarchy = resolveWorkflowHierarchy(nodes, [], options);
  if (hierarchy.invalidIds.length) throw new Error('Cannot edit an invalid hierarchy.');
  const byId = new Map(nodes.map((node) => [node.id, node])); const node = byId.get(id);
  if (!node) throw new Error(`Unknown node '${id}'.`);
  const isParent = !!node.group || (options.parentPolicy === 'any-node' && nodes.some(child => child.parentId === id));
  if (![rect.x, rect.y, rect.width, rect.height, rect.x + rect.width, rect.y + rect.height].every(Number.isFinite) || rect.width < 0 || rect.height < 0) throw new TypeError('Invalid child rectangle.');
  const rectangles = hierarchy.rects; const adjusted = new Map<string, WorkflowHierarchyRect>();
  if (options.mode === 'resize' && !options.handle) throw new TypeError('A resize handle is required.');
  // Limit a resize before expanding ancestors, keeping the opposite edge anchored.
  let barrierNode = node;
  const tupleLimits: Array<{ left: number; top: number; right: number; bottom: number }> = [];
  while (true) {
    if (Array.isArray(barrierNode.extent)) tupleLimits.push(coordinateLimits(barrierNode.extent as WorkflowCoordinateExtent, barrierNode.parentId ? rectangles.get(barrierNode.parentId) : undefined));
    if (!barrierNode.parentId || !barrierNode.expandParent) break;
    barrierNode = byId.get(barrierNode.parentId)!;
  }
  const barrierParent = barrierNode.parentId ? rectangles.get(barrierNode.parentId) : undefined;
  const barrier = barrierParent && barrierNode.extent === 'parent' ? barrierParent : undefined;
  let target = { ...rect };
  if (options.mode === 'resize' && !options.axisPlan && (barrier || tupleLimits.length || isParent)) {
    const initial = rectangles.get(id)!; const handle = options.handle!;
    const delta = { x: handle.includes('w') ? rect.x - initial.x : handle.includes('e') ? rect.x + rect.width - initial.x - initial.width : 0,
      y: handle.includes('n') ? rect.y - initial.y : handle.includes('s') ? rect.y + rect.height - initial.y - initial.height : 0 };
    let minWidth = 0; let minHeight = 0;
    const sourceAspectAnchor = options.keepAspectRatio && options.aspectRatioAnchor === 'vue-flow';
    const westAnchor = handle.includes('w') || !!(sourceAspectAnchor && !handle.includes('w') && !handle.includes('e') && handle.includes('n'));
    const northAnchor = handle.includes('n') || !!(sourceAspectAnchor && !handle.includes('n') && !handle.includes('s') && handle.includes('w'));
    if (isParent) for (const child of nodes) if (child.parentId === id && (child.extent === 'parent' || child.expandParent)) {
      const box = rectangles.get(child.id)!;
      minWidth = Math.max(minWidth, westAnchor ? initial.x + initial.width - box.x : box.x + box.width - initial.x);
      minHeight = Math.max(minHeight, northAnchor ? initial.y + initial.height - box.y : box.y + box.height - initial.y);
    }
    const limits = [...tupleLimits, ...(barrier ? [{ left: barrier.x, top: barrier.y, right: barrier.x + barrier.width, bottom: barrier.y + barrier.height }] : [])];
    let resizeExtent: WorkflowHierarchyRect | undefined;
    if (limits.length) {
      const unrestricted = resizeWorkflowRect(initial, handle, delta, { keepAspectRatio: options.keepAspectRatio, aspectRatioAnchor: options.aspectRatioAnchor, minWidth, minHeight });
      let left = -Infinity; let top = -Infinity; let right = Infinity; let bottom = Infinity;
      for (const limit of limits) { left = Math.max(left, limit.left); top = Math.max(top, limit.top); right = Math.min(right, limit.right); bottom = Math.min(bottom, limit.bottom); }
      if (left === -Infinity) left = Math.min(initial.x, unrestricted.x); if (top === -Infinity) top = Math.min(initial.y, unrestricted.y);
      if (right === Infinity) right = Math.max(initial.x + initial.width, unrestricted.x + unrestricted.width); if (bottom === Infinity) bottom = Math.max(initial.y + initial.height, unrestricted.y + unrestricted.height);
      resizeExtent = { x: left, y: top, width: right - left, height: bottom - top };
    }
    target = resizeWorkflowRect(initial, handle, delta, { extent: resizeExtent, keepAspectRatio: options.keepAspectRatio, aspectRatioAnchor: options.aspectRatioAnchor, minWidth, minHeight });
  }
  const expanded = new Set<string>();
  // Resizing a group moves its boundary, not its contents; a group move moves its contents.
  if (options.mode === 'resize' && isParent) expanded.add(node.id);
  let current = node; let proposed = target;
  while (true) {
    const parent = current.parentId === undefined ? undefined : byId.get(current.parentId)!;
    const parentRect = parent ? adjusted.get(parent.id) ?? rectangles.get(parent.id)! : undefined;
    if (Array.isArray(current.extent)) {
      const limited = clampWorkflowCoordinateExtent(proposed, current.extent as WorkflowCoordinateExtent, parentRect);
      if (expanded.has(current.id) && (limited.x !== proposed.x || limited.y !== proposed.y)) throw new RangeError('Expanded parent cannot fit the ancestor extent.');
      proposed = limited;
    }
    if (!parent || !parentRect) break;
    if (current.expandParent) {
      const left = Math.min(parentRect.x, proposed.x); const top = Math.min(parentRect.y, proposed.y);
      const right = Math.max(parentRect.x + parentRect.width, proposed.x + proposed.width);
      const bottom = Math.max(parentRect.y + parentRect.height, proposed.y + proposed.height);
      const next = { x: left, y: top, width: right - left, height: bottom - top };
      if (![next.x, next.y, next.width, next.height].every(Number.isFinite)) throw new RangeError('Expanded parent geometry is not finite.');
      adjusted.set(current.id, proposed); adjusted.set(parent.id, next); expanded.add(parent.id);
      current = parent; proposed = next; continue;
    }
    if (current.extent === 'parent') {
      const limited = { ...proposed, x: Math.min(Math.max(proposed.x, parentRect.x), parentRect.x + parentRect.width - proposed.width), y: Math.min(Math.max(proposed.y, parentRect.y), parentRect.y + parentRect.height - proposed.height) };
      if (expanded.has(current.id) && (limited.x !== proposed.x || limited.y !== proposed.y)) throw new RangeError('Expanded parent cannot fit the ancestor extent.');
      proposed = limited;
    }
    break;
  }
  adjusted.set(current.id, proposed);
  // A shifted parent must not displace its unmodified direct children or their subtrees.
  const changed = new Set(adjusted.keys());
  for (const item of nodes) if (item.parentId && expanded.has(item.parentId)) changed.add(item.id);
  return nodes.map((item) => {
    if (!changed.has(item.id)) return item;
    const itemRect = adjusted.get(item.id) ?? rectangles.get(item.id)!;
    const parentRect = item.parentId ? adjusted.get(item.parentId) ?? rectangles.get(item.parentId)! : undefined;
    const origin = item.origin ?? [0, 0];
    const position = options.axisPlan && item.parentId === id ? { x: item.position.x + options.axisPlan.childOffset.x, y: item.position.y + options.axisPlan.childOffset.y } : { x: itemRect.x - (parentRect?.x ?? 0) + origin[0] * itemRect.width, y: itemRect.y - (parentRect?.y ?? 0) + origin[1] * itemRect.height };
    if (![position.x, position.y].every(Number.isFinite)) throw new RangeError('Child position is not finite.');
    if (Array.isArray(item.extent)) { const limited = clampWorkflowCoordinateExtent(itemRect, item.extent as WorkflowCoordinateExtent, parentRect); if (limited.x !== itemRect.x || limited.y !== itemRect.y) throw new RangeError('Cannot preserve child position within its coordinate extent.'); }
    const oldRect = rectangles.get(item.id)!;
    return { ...item, position, ...(itemRect.width !== oldRect.width ? { width: itemRect.width } : {}), ...(itemRect.height !== oldRect.height ? { height: itemRect.height } : {}) };
  });
}
