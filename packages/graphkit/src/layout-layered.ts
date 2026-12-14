import { placeFlatColumnInExtents } from './layout-flat-extent.js';
import { resolveWorkflowGroupHeaderAnchor } from './group-flip-layout.js';
import type { WorkflowCanvasEdge, WorkflowCanvasNode } from './canvas.js';
import type { WorkflowLayoutAdapter } from './layout-controller.js';
import { routeEdgesFromSnapshot, type RoutableEdge } from './routing/route-edges.js';
import { createLayoutFrameHierarchy } from './layout-frame-hierarchy.js';

export interface WorkflowLayeredLayoutOptions {
  parentPolicy?: import('./hierarchy.js').WorkflowHierarchyOptions['parentPolicy'];
  /** Fixed positions are relative to the node's parent, as in the input graph. */
  pinned?: ReadonlySet<string>;
  /** Header points relative to each group's parent, for a host-owned flip layout. */
  headerAnchors?: ReadonlyMap<string, Readonly<{ x: number; y: number }>>;
  /** Header point relative to node.position for the size that this layout produced. */
  headerOffset?: (node: Readonly<WorkflowCanvasNode>, size: Readonly<{ width: number; height: number }>) => Readonly<{ x: number; y: number }>;
  /** Defaults match the canvas fallback dimensions. */
  size?: (node: Readonly<WorkflowCanvasNode>) => { width: number; height: number };
  nodeGap?: number;
  layerGap?: number;
  groupPadding?: number;
  /** Measured lower header edge in parent coordinates; omitted parents retain existing placement. */
  headerBottom?: ReadonlyMap<string, number>;
  /** Nonnegative integer stages are fixed; unstaged nodes derive one from predecessors. */
  stage?: (node: Readonly<WorkflowCanvasNode>) => number | undefined;
  /** Together places all siblings on shared layers; cluster packs connected components. */
  components?: 'together' | 'cluster';
  /** Excluded edges still connect clusters and infer unspecified stages. */
  edgeParticipates?: (edge: Readonly<WorkflowCanvasEdge>) => boolean;
  /** Opt into source-style frame growth using fixed header measurements captured before layout. */
  frameGrowth?: { headers: ReadonlyMap<string, Readonly<{ width: number; height: number }>>; headerGap?: number; mode?: 'grow-only' | 'fit-content' };
}

type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box, gap: number) => a.x < b.x + b.width + gap && a.x + a.width + gap > b.x && a.y < b.y + b.height + gap && a.y + a.height + gap > b.y;

// AVL intervals index occupied boxes on the cross axis. maxEnd prunes intervals
// entirely before the candidate; start prunes those after it. Finite inserts
// have O(log N) worst-case height; an overlap query can still visit O(N) nodes.
// The tree plus replay history use O(N) memory and can cost more on small graphs.
type Interval = { start: number; end: number; maxEnd: number; height: number; ordinal: number; box: Box; left?: Interval; right?: Interval };
type LegacyInterval = { start: number; end: number; maxEnd: number; priority: number; box: Box; left?: LegacyInterval; right?: LegacyInterval };
function createCollisionIndex(direction: 'down' | 'right', gap: number) {
  let root: Interval | undefined; let legacy: LegacyInterval | undefined; let useLegacy = false;
  const history: { start: number; end: number; box: Box }[] = [];
  const height = (node?: Interval) => node?.height ?? 0;
  const update = (node: Interval) => { node.height = 1 + Math.max(height(node.left), height(node.right)); node.maxEnd = Math.max(node.end, node.left?.maxEnd ?? -Infinity, node.right?.maxEnd ?? -Infinity); };
  const rotateRight = (node: Interval): Interval => { const next = node.left!; node.left = next.right; next.right = node; update(node); update(next); return next; };
  const rotateLeft = (node: Interval): Interval => { const next = node.right!; node.right = next.left; next.left = node; update(node); update(next); return next; };
  const insert = (node: Interval | undefined, entry: Interval): Interval => {
    if (!node) return entry;
    if (entry.start < node.start || (entry.start === node.start && entry.ordinal < node.ordinal)) node.left = insert(node.left, entry);
    else node.right = insert(node.right, entry);
    update(node);
    const balance = height(node.left) - height(node.right);
    if (balance > 1) { if (height(node.left!.left) < height(node.left!.right)) node.left = rotateLeft(node.left!); return rotateRight(node); }
    if (balance < -1) { if (height(node.right!.right) < height(node.right!.left)) node.right = rotateRight(node.right!); return rotateLeft(node); }
    return node;
  };
  // Nonfinite intervals can make JavaScript comparisons unordered. Retain the
  // old treap for those exceptional passes so pruning and output stay identical.
  const updateLegacy = (node: LegacyInterval) => { node.maxEnd = Math.max(node.end, node.left?.maxEnd ?? -Infinity, node.right?.maxEnd ?? -Infinity); };
  const insertLegacy = (node: LegacyInterval | undefined, entry: LegacyInterval): LegacyInterval => {
    if (!node) return entry;
    if (entry.start < node.start) {
      node.left = insertLegacy(node.left, entry);
      if (node.left.priority < node.priority) { const next = node.left; node.left = next.right; next.right = node; updateLegacy(node); updateLegacy(next); return next; }
    } else {
      node.right = insertLegacy(node.right, entry);
      if (node.right.priority < node.priority) { const next = node.right; node.right = next.left; next.left = node; updateLegacy(node); updateLegacy(next); return next; }
    }
    updateLegacy(node); return node;
  };
  const addLegacy = (record: { start: number; end: number; box: Box }, sequence: number) => {
    let value = sequence; value = Math.imul(value ^ (value >>> 16), 0x45d9f3b); value = Math.imul(value ^ (value >>> 16), 0x45d9f3b); value ^= value >>> 16;
    legacy = insertLegacy(legacy, { ...record, maxEnd: record.end, priority: value >>> 0 });
  };
  const fallback = () => { if (useLegacy) return; useLegacy = true; for (let i = 0; i < history.length; i++) addLegacy(history[i]!, i + 1); root = undefined; };
  const bounds = (box: Box) => direction === 'down' ? [box.x, box.x + box.width] as const : [box.y, box.y + box.height] as const;
  return {
    add(box: Box) {
      const [start, end] = bounds(box);
      const record = { start, end, box };
      if (!Number.isFinite(start) || !Number.isFinite(end)) fallback();
      history.push(record);
      if (useLegacy) addLegacy(record, history.length);
      else root = insert(root, { ...record, maxEnd: end, height: 1, ordinal: history.length - 1 });
    },
    next(box: Box): number | undefined {
      const [start, end] = bounds(box); if (!Number.isFinite(start) || !Number.isFinite(end)) fallback();
      let next: number | undefined; const initial = useLegacy ? legacy : root; const stack: (Interval | LegacyInterval)[] = initial ? [initial] : [];
      while (stack.length) {
        const node = stack.pop()!;
        if (node.maxEnd + gap <= start) continue;
        if (node.left) stack.push(node.left);
        if (node.start < end + gap) {
          if (overlaps(box, node.box, gap)) next = Math.max(next ?? -Infinity, node.end + gap);
          if (node.right) stack.push(node.right);
        }
      }
      return next;
    },
  };
}

/** The smallest single-direction offset from `start` outside every open interval. */
function firstClear(start: number, intervals: [number, number][], forward: boolean): number {
  let at = start;
  if (forward) { intervals.sort((p, q) => p[0] - q[0]); for (const [lo, hi] of intervals) { if (lo >= at) break; if (hi > at) at = hi; } }
  else { intervals.sort((p, q) => q[1] - p[1]); for (const [lo, hi] of intervals) { if (hi <= at) break; if (lo < at) at = lo; } }
  return at;
}

/** Bucketed boxes so a conflict check reads only boxes sharing a cell; boxes
 * without a safe cell range are read by every check. */
function createBoxGrid(cell: number) {
  const cells = new Map<string, Box[]>(); const wide: Box[] = []; const all: Box[] = [];
  const keys = (box: Box): string[] | undefined => {
    const x0 = Math.floor(box.x / cell), x1 = Math.floor((box.x + box.width) / cell), y0 = Math.floor(box.y / cell), y1 = Math.floor((box.y + box.height) / cell);
    if (![x0, x1, y0, y1].every(Number.isSafeInteger) || (x1 - x0 + 1) * (y1 - y0 + 1) > 256) return undefined;
    const list: string[] = []; for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) list.push(`${i},${j}`); return list;
  };
  return {
    add(box: Box) { all.push(box); const list = keys(box); if (!list) { wide.push(box); return; } for (const key of list) { const bucket = cells.get(key); if (bucket) bucket.push(box); else cells.set(key, [box]); } },
    overlaps(box: Box) { const list = keys(box); for (const bucket of list ? [wide, ...list.map(key => cells.get(key) ?? [])] : [all]) for (const other of bucket) if (overlaps(box, other, 0)) return true; return false; },
  };
}

/** Source displacement for one container's fixed boxes: anchors stay; a held
 * box stays unless a fresh (changed) anchor or displaced box covers it, then it takes the
 * smallest single-direction push (ties down, right, left, up) clearing every
 * settled box by `gap`. Overlaps between held boxes are tolerated. */
function displaceHeld(items: readonly { id: string; box: Box; anchor: boolean; fresh: boolean }[], gap: number, axis?: 'x' | 'y'): Map<string, { x: number; y: number }> {
  let extent = 0; for (const item of items) extent += Math.max(item.box.width, item.box.height);
  const fresh = createBoxGrid(items.length && extent > 0 ? extent / items.length : 1);
  const settled: Box[] = []; const moved = new Map<string, { x: number; y: number }>(); const yielding: { id: string; box: Box }[] = [];
  for (const item of items) if (item.anchor) { settled.push(item.box); if (item.fresh) fresh.add(item.box); }
  for (const item of items) if (!item.anchor) { if (fresh.overlaps(item.box)) yielding.push(item); else settled.push(item.box); }
  for (const { id, box } of yielding) {
    const vertical: [number, number][] = []; const horizontal: [number, number][] = [];
    for (const s of settled) {
      if (box.x < s.x + s.width + gap && s.x < box.x + box.width + gap) vertical.push([s.y - gap - box.height, s.y + s.height + gap]);
      if (box.y < s.y + s.height + gap && s.y < box.y + box.height + gap) horizontal.push([s.x - gap - box.width, s.x + s.width + gap]);
    }
    const candidates: { x: number; y: number }[] = [];
    if (axis !== 'x') candidates.push({ x: box.x, y: firstClear(box.y, vertical, true) });
    if (axis !== 'y') { candidates.push({ x: firstClear(box.x, horizontal, true), y: box.y }); candidates.push({ x: firstClear(box.x, horizontal, false), y: box.y }); }
    if (axis !== 'x') candidates.push({ x: box.x, y: firstClear(box.y, vertical, false) });
    const distance = (p: { x: number; y: number }) => Math.abs(p.x - box.x) + Math.abs(p.y - box.y);
    let best = candidates[0]!; for (const candidate of candidates) if (distance(candidate) < distance(best)) best = candidate;
    const next = { ...box, ...best }; settled.push(next); fresh.add(next); moved.set(id, best);
  }
  return moved;
}

/** Deterministic sibling layouts. Pinned nodes keep their parent-relative positions;
 * expanded groups retain restored sizes unless fit-content is explicitly selected.
 * Edge handles remain unchanged; parallel edges impose one placement constraint.
 */
function createAdapter(strategy: 'tree' | 'layered', options: WorkflowLayeredLayoutOptions): WorkflowLayoutAdapter {
  if (options.parentPolicy !== undefined && options.parentPolicy !== 'workflow' && options.parentPolicy !== 'any-node') throw new TypeError('Invalid hierarchy parent policy.');
  const gap = options.nodeGap ?? 56; const layerGap = options.layerGap ?? 56; const padding = options.groupPadding ?? 16;
  if (![gap, layerGap, padding].every(value => Number.isFinite(value) && value >= 0)) throw new TypeError('Layout spacing must be finite and nonnegative.');
  const headerGap = options.frameGrowth?.headerGap ?? 12;
  if (!Number.isFinite(headerGap) || headerGap < 0) throw new TypeError('Invalid group header gap.');
  const frameMode = options.frameGrowth?.mode ?? 'grow-only';
  if (frameMode !== 'grow-only' && frameMode !== 'fit-content') throw new TypeError('Invalid group frame growth mode.');
  return async (graph, { direction, signal }) => {
    const check = () => { if (signal.aborted) throw new DOMException('Layout cancelled.', 'AbortError'); };
    let work = 0;
    const yieldIfNeeded = () => ++work % 256 === 0;
    const pause = async () => { await new Promise<void>(resolve => setTimeout(resolve, 0)); check(); };
    check();
    const pinnedSnapshot = options.pinned ? new Set(options.pinned) : undefined;
    const headerAnchorSnapshot = options.headerAnchors ? new Map([...options.headerAnchors].map(([id, anchor]) => [id, { ...anchor }])) : undefined;
    const frameHeaders = options.frameGrowth ? new Map([...options.frameGrowth.headers].map(([id, size]) => [id, { width: size.width, height: size.height }])) : undefined;
    const headerBottom = options.headerBottom ? new Map(options.headerBottom) : undefined;
    const nodes = new Map<string, WorkflowCanvasNode>(); const sizes = new Map<string, { width: number; height: number }>();
    const children = new Map<string | undefined, WorkflowCanvasNode[]>();
    for (const node of graph.nodes) {
      if (yieldIfNeeded()) await pause();
      if (!node.id || nodes.has(node.id)) throw new Error('Layout requires unique node IDs.');
      const size = options.size?.(node) ?? { width: node.width ?? 240, height: node.height ?? 48 };
      if (![size.width, size.height, node.position.x, node.position.y, ...(node.origin ?? [0, 0])].every(Number.isFinite) || size.width < 0 || size.height < 0) throw new TypeError('Invalid layout geometry.');
      nodes.set(node.id, node); sizes.set(node.id, { ...size });
      const siblings = children.get(node.parentId) ?? []; siblings.push(node); children.set(node.parentId, siblings);
    }
    const originalSizes = new Map([...sizes].map(([id, size]) => [id, { ...size }]));
    const hierarchy = new Map<string, { depth: number; hidden: boolean }>();
    for (const node of graph.nodes) {
      if (yieldIfNeeded()) await pause();
      const path: WorkflowCanvasNode[] = []; const visiting = new Set<string>(); let current: WorkflowCanvasNode | undefined = node;
      while (current && !hierarchy.has(current.id)) {
        if (yieldIfNeeded()) await pause();
        if (visiting.has(current.id)) throw new Error('Layout hierarchy contains a cycle.');
        visiting.add(current.id); path.push(current);
        if (current.parentId === undefined) break;
        const parent = nodes.get(current.parentId);
        if (!parent || (options.parentPolicy !== 'any-node' && !parent.group)) throw new Error('Layout hierarchy has a missing or non-group parent.');
        current = parent;
      }
      let parentInfo = current ? hierarchy.get(current.id) : undefined;
      for (let i = path.length - 1; i >= 0; i--) {
        const item = path[i]!; const parent = item.parentId === undefined ? undefined : nodes.get(item.parentId)!;
        const info = { depth: parentInfo ? parentInfo.depth + 1 : 0, hidden: !!item.hidden || (!!parentInfo && (parentInfo.hidden || (!!parent!.group && !parent!.group.expanded))) };
        hierarchy.set(item.id, info); parentInfo = info;
      }
    }
    // Assign each edge once to the lowest container shared by its endpoints.
    const containerEdges = new Map<string | undefined, { source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null; active: boolean; overlay: boolean }[]>();
    for (const edge of graph.edges) {
      if (yieldIfNeeded()) await pause();
      let source = nodes.get(edge.source); let target = nodes.get(edge.target);
      if (!source || !target || hierarchy.get(source.id)!.hidden || hierarchy.get(target.id)!.hidden) continue;
      const chain = new Map<string, string | undefined>();
      let child: string | undefined;
      while (source) { chain.set(source.id, child); child = source.id; source = source.parentId === undefined ? undefined : nodes.get(source.parentId); }
      const sourceRoot = child; child = undefined;
      while (target && !chain.has(target.id)) { child = target.id; target = target.parentId === undefined ? undefined : nodes.get(target.parentId); }
      const parentId = target?.id;
      const from = target ? chain.get(target.id) : sourceRoot;
      const to = child;
      if (from && to && from !== to) { const participates = options.edgeParticipates?.(edge) !== false; const edges = containerEdges.get(parentId) ?? []; edges.push({ source: from, target: to, sourceHandle: from === edge.source ? edge.sourceHandle : undefined, targetHandle: to === edge.target ? edge.targetHandle : undefined, active: edge.layout !== false && participates, overlay: edge.layout === false }); containerEdges.set(parentId, edges); }
    }
    const routedByContainer = new Map<string, RoutableEdge[]>();
    const headerSizes = new Map<string, { width: number; height: number }>();
    if (frameHeaders) {
      const parents = new Map<string, string>(); for (const node of graph.nodes) if (node.parentId !== undefined) parents.set(node.id, node.parentId);
      for (const [id, siblings] of children) {
        if (id === undefined || !siblings.some(node => !hierarchy.get(node.id)!.hidden) || hierarchy.get(id)!.hidden || (nodes.get(id)!.group && !nodes.get(id)!.group!.expanded)) continue;
        const header = frameHeaders.get(id);
        if (!header || !Number.isFinite(header.width) || !Number.isFinite(header.height) || header.width < 0 || header.height < 0) throw new TypeError(`Missing or invalid header snapshot for group '${id}'.`);
        headerSizes.set(id, { width: header.width, height: header.height });
      }
      const frameHierarchy = createLayoutFrameHierarchy(parents);
      for (const edge of graph.edges) {
        if (!nodes.has(edge.source) || !nodes.has(edge.target) || hierarchy.get(edge.source)!.hidden || hierarchy.get(edge.target)!.hidden) continue;
        const container = frameHierarchy.container(edge.source, edge.target);
        if (container === undefined || !headerSizes.has(container)) continue;
        if (edge.source !== edge.target && (!frameHierarchy.ancestor(edge.source, container) || !frameHierarchy.ancestor(edge.target, container))) continue;
        const routed = routedByContainer.get(container) ?? []; routed.push({ id: edge.id, source: edge.source, target: edge.target, sourcePort: edge.sourcePort, targetPort: edge.targetPort }); routedByContainer.set(container, routed);
      }
    }
    const result = new Map<string, { x: number; y: number }>();
    const frameShifts = new Map<string, { x: number; y: number }>();
    const boxAt = (node: WorkflowCanvasNode, position: { x: number; y: number }): Box => {
      const size = sizes.get(node.id)!; const origin = node.origin ?? [0, 0];
      return { x: position.x - origin[0] * size.width, y: position.y - origin[1] * size.height, ...size };
    };
    // Flipped groups and their ancestors are anchors in their containers.
    const anchoredFrames = new Set<string>();
    if (headerAnchorSnapshot) for (const id of headerAnchorSnapshot.keys()) {
      let at = nodes.get(id);
      while (at && !anchoredFrames.has(at.id)) { if (yieldIfNeeded()) await pause(); anchoredFrames.add(at.id); at = at.parentId === undefined ? undefined : nodes.get(at.parentId); }
    }
    const containers = [...children.entries()].sort((a, b) => (b[0] === undefined ? -1 : hierarchy.get(b[0])!.depth) - (a[0] === undefined ? -1 : hierarchy.get(a[0])!.depth));
    const resized = new Set<string>();
    for (const [parentId, allSiblings] of containers) {
      if (yieldIfNeeded()) await pause();
      check();
      // Collapsed groups keep their contents untouched.
      if (parentId !== undefined && (hierarchy.get(parentId)!.hidden || (nodes.get(parentId)!.group && !nodes.get(parentId)!.group!.expanded))) continue;
      const siblings = allSiblings.filter(node => !hierarchy.get(node.id)!.hidden);
      if (!siblings.length) continue;
      const outgoing = new Map(siblings.map(node => [node.id, new Set<string>()]));
      const undirected = new Map(siblings.map(node => [node.id, new Set<string>()]));
      const relations = containerEdges.get(parentId) ?? [];
      const incomingEdges = new Map<string, typeof relations>();
      // BigInt keeps inferred successors distinct even above Number.MAX_SAFE_INTEGER.
      const stages = new Map<string, bigint>();
      for (const node of siblings) { const stage = options.stage?.(node); if (stage !== undefined) { if (!Number.isInteger(stage) || stage < 0) throw new TypeError('Layout stage must be a nonnegative integer.'); stages.set(node.id, BigInt(stage)); } }
      const staged = stages.size > 0;
      for (const { source, target, active, overlay } of relations) {
        if (active || (staged && !overlay)) outgoing.get(source)!.add(target); undirected.get(source)!.add(target); undirected.get(target)!.add(source);
      }
      // Parallel edges using the same source handle contribute one placement
      // constraint; distinct source handles still carry distinct port order.
      const seenPorts = new Map<string, Map<string, Set<string | undefined>>>();
      for (const edge of relations) if (edge.active) {
        const sources = seenPorts.get(edge.target) ?? new Map<string, Set<string | undefined>>();
        const ports = sources.get(edge.source) ?? new Set<string | undefined>();
        const port = edge.sourceHandle ?? undefined;
        if (ports.has(port)) continue;
        ports.add(port); sources.set(edge.source, ports); seenPorts.set(edge.target, sources);
        const list = incomingEdges.get(edge.target) ?? []; list.push(edge); incomingEdges.set(edge.target, list);
      }
      // Keep distinct target ports for the optional, geometry-proven refinement.
      const targetAwareEdges = new Map<string, typeof relations>();
      const seenExactPorts = new Map<string, Map<string, Map<string | undefined, Set<string | undefined>>>>();
      for (const edge of relations) if (edge.active) {
        const sources = seenExactPorts.get(edge.target) ?? new Map<string, Map<string | undefined, Set<string | undefined>>>();
        const sourcePorts = sources.get(edge.source) ?? new Map<string | undefined, Set<string | undefined>>();
        const targets = sourcePorts.get(edge.sourceHandle ?? undefined) ?? new Set<string | undefined>();
        const targetPort = edge.targetHandle ?? undefined;
        if (targets.has(targetPort)) continue;
        targets.add(targetPort); sourcePorts.set(edge.sourceHandle ?? undefined, targets); sources.set(edge.source, sourcePorts); seenExactPorts.set(edge.target, sources);
        const list = targetAwareEdges.get(edge.target) ?? []; list.push(edge); targetAwareEdges.set(edge.target, list);
      }
      const order = new Map(siblings.map((node, index) => [node.id, index]));
      const components: string[][] = []; const seen = new Set<string>();
      for (const node of siblings) {
        if (seen.has(node.id)) continue;
        const queue = [node.id]; seen.add(node.id); const component: string[] = [];
        for (let i = 0; i < queue.length; i++) {
          if (yieldIfNeeded()) await pause();
          const id = queue[i]!; component.push(id);
          for (const next of undirected.get(id)!) { if (yieldIfNeeded()) await pause(); if (!seen.has(next)) { seen.add(next); queue.push(next); } }
        }
        component.sort((a, b) => order.get(a)! - order.get(b)!); components.push(component);
      }
      if ((options.components ?? 'together') === 'together' && components.length > 1) components.splice(0, components.length, siblings.map(node => node.id));
      const rank = new Map(siblings.map(node => [node.id, stages.get(node.id) ?? 0n]));
      const remaining = new Set(siblings.map(node => node.id)); const indegree = new Map(siblings.map(node => [node.id, 0]));
      for (const node of siblings) for (const target of outgoing.get(node.id)!) { if (yieldIfNeeded()) await pause(); indegree.set(target, indegree.get(target)! + 1); }
      const ids = siblings.map(node => node.id); const ready = ids.filter(id => indegree.get(id) === 0); let readyIndex = 0; let cycleIndex = 0;
      while (remaining.size) {
        if (yieldIfNeeded()) await pause();
        while (readyIndex < ready.length && !remaining.has(ready[readyIndex]!)) readyIndex++;
        while (cycleIndex < ids.length && !remaining.has(ids[cycleIndex]!)) cycleIndex++;
        const id = readyIndex < ready.length ? ready[readyIndex++]! : ids[cycleIndex]!; remaining.delete(id);
        for (const target of outgoing.get(id)!) if (remaining.has(target)) {
          if (yieldIfNeeded()) await pause();
          const candidate = rank.get(id)! + 1n;
          if (!stages.has(target) && (strategy === 'layered' || staged)) { if (candidate > rank.get(target)!) rank.set(target, candidate); }
          else if (!stages.has(target) && rank.get(target) === 0n) rank.set(target, candidate);
          indegree.set(target, indegree.get(target)! - 1); if (indegree.get(target) === 0) ready.push(target);
        }
      }
      const thickness = new Map<bigint, number>();
      for (const node of siblings) { const size = sizes.get(node.id)!; const level = rank.get(node.id)!; thickness.set(level, Math.max(thickness.get(level) ?? 0, direction === 'down' ? size.height : size.width)); }
      const columns = new Map<bigint, number>(); let column = parentId === undefined ? 0 : padding;
      for (const level of [...thickness.keys()].sort((a, b) => a < b ? -1 : a > b ? 1 : 0)) { columns.set(level, column); column += thickness.get(level)! + layerGap; }
      const fixed: Box[] = []; const fixedIds: string[] = []; let hasPinnedSetting = headerAnchorSnapshot !== undefined;
      for (const node of siblings) {
        const pinned = pinnedSnapshot; if (pinned !== undefined) hasPinnedSetting = true;
        const anchor = headerAnchorSnapshot?.get(node.id);
        if (pinned?.has(node.id) || anchor) {
          let position = node.position;
          if (anchor) {
            position = resolveWorkflowGroupHeaderAnchor(node, sizes.get(node.id)!, anchor, options.headerOffset);
          } else if (frameShifts.has(node.id)) {
            const old = originalSizes!.get(node.id)!; const size = sizes.get(node.id)!; const origin = node.origin ?? [0, 0]; const shift = frameShifts.get(node.id)!;
            position = { x: node.position.x - origin[0] * old.width - shift.x + origin[0] * size.width, y: node.position.y - origin[1] * old.height - shift.y + origin[1] * size.height };
          }
          const box = boxAt(node, position); fixed.push(box); result.set(node.id, { ...position });
          fixedIds.push(node.id);
        }
      }
      // Source flip rule: an anchored frame (a flipped group or an ancestor of
      // one) never moves; a held box it now covers takes the smallest push.
      if (anchoredFrames.size) {
        // Source displace.ts: every anchor is a new box (`settle(..., isNew)`),
        // whether or not it changed and whatever its expansion; overlaps are
        // tolerated only between held boxes.
        const items = fixedIds.map((id, index) => {
          const box = fixed[index]!; const anchor = anchoredFrames.has(id);
          return { id, box, anchor, fresh: anchor };
        });
        if (items.some(item => item.fresh)) {
          const moved = displaceHeld(items, gap, staged ? (direction === 'down' ? 'x' : 'y') : undefined);
          for (let index = 0; index < items.length; index++) {
            const next = moved.get(items[index]!.id); if (!next) continue;
            const node = nodes.get(items[index]!.id)!; const size = sizes.get(node.id)!; const origin = node.origin ?? [0, 0];
            const position = { x: next.x + origin[0] * size.width, y: next.y + origin[1] * size.height };
            if (!Number.isFinite(position.x) || !Number.isFinite(position.y)) throw new RangeError('Layout position is not finite.');
            fixed[index] = { ...fixed[index]!, x: next.x, y: next.y }; result.set(node.id, position);
          }
        }
      }
      const occupied = createCollisionIndex(direction, gap); for (const box of fixed) occupied.add(box);
      let componentOffset = parentId === undefined ? 0 : padding;
      for (const component of components) {
        if (yieldIfNeeded()) await pause();
        check();
        const layers = new Map<bigint, string[]>();
        for (const id of component) { const level = rank.get(id)!; const layer = layers.get(level) ?? []; layer.push(id); layers.set(level, layer); }
        // Order each layer by the preceding layer's positions, then by source
        // port position (or declared order when no geometry is available).
        const incoming = new Map<string, { source: string; port: number }[]>();
        for (const id of component) for (const edge of incomingEdges.get(id) ?? []) {
          if (!rank.has(edge.source) || !rank.has(edge.target) || rank.get(edge.source)! >= rank.get(edge.target)!) continue;
          const source = nodes.get(edge.source)!; const handles = source.handles ?? [];
          const index = handles.findIndex(handle => handle.id === edge.sourceHandle && handle.kind === 'source');
          const handle = handles[index]; const coordinate = direction === 'down' ? handle?.position?.x : handle?.position?.y;
          const size = sizes.get(source.id)!; const span = direction === 'down' ? size.width : size.height;
          const port = coordinate !== undefined && Number.isFinite(coordinate) && span > 0 ? Math.max(0, Math.min(1, coordinate / span)) : index < 0 ? 0.5 : (index + 1) / (handles.length + 1);
          const list = incoming.get(edge.target) ?? []; list.push({ source: edge.source, port }); incoming.set(edge.target, list);
        }
        // This component never adds or deletes layer keys after construction.
        const levels = [...layers.keys()].sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
        const slot = new Map<string, number>();
        for (const level of levels) {
          const layer = layers.get(level)!;
          const score = new Map<string, number>();
          for (const id of layer) {
            let total = 0; let count = 0;
            for (const link of incoming.get(id) ?? []) {
              const position = slot.get(link.source);
              if (position !== undefined) { total = total + position + link.port; count++; }
            }
            score.set(id, count ? total / count : order.get(id)!);
          }
          layer.sort((a, b) => score.get(a)! - score.get(b)! || order.get(a)! - order.get(b)!);
          layer.forEach((id, index) => slot.set(id, index));
        }
        // Try one reverse/forward refinement only where adjacent-layer topology
        // gives an unambiguous crossing metric. Pinned positions and long/back
        // edges retain the original ordering. This does not cap graph size.
        const levelIndex = new Map(levels.map((level, index) => [level, index]));
        const members = new Set(component);
        type Pair = { source: string; target: string; level: number; sourceOffset: number; targetOffset: number };
        let pairs: Pair[] = [];
        let refinable = !hasPinnedSetting;
        const targetPorts: Pair[] = []; let targetGeometryComplete = true; let sourceGeometryComplete = true;
        const sourcePortSets = new Map<string, Set<string | undefined>>();
        for (const id of component) {
          if (!refinable) break;
          for (const edge of targetAwareEdges.get(id) ?? []) {
            if (yieldIfNeeded()) await pause();
            if (!members.has(edge.source)) continue;
            const from = levelIndex.get(rank.get(edge.source)!)!; const to = levelIndex.get(rank.get(edge.target)!)!;
            if (to !== from + 1) { refinable = false; break; }
            const target = nodes.get(edge.target)!; const handle = target.handles?.find(item => item.kind === 'target' && item.id === edge.targetHandle);
            const coordinate = direction === 'down' ? handle?.position?.x : handle?.position?.y;
            const span = direction === 'down' ? sizes.get(target.id)!.width : sizes.get(target.id)!.height;
            const expectedSide = direction === 'down' ? 'top' : 'left';
            if (!handle || handle.side !== expectedSide || coordinate === undefined || !Number.isFinite(coordinate) || span <= 0 || coordinate < 0 || coordinate > span) targetGeometryComplete = false;
            const sourcePorts = sourcePortSets.get(edge.source) ?? new Set<string | undefined>(); sourcePorts.add(edge.sourceHandle ?? undefined); sourcePortSets.set(edge.source, sourcePorts);
            const source = nodes.get(edge.source)!; const sourceHandle = source.handles?.find(item => item.kind === 'source' && item.id === edge.sourceHandle);
            const sourceCoordinate = direction === 'down' ? sourceHandle?.position?.x : sourceHandle?.position?.y;
            const sourceSpan = direction === 'down' ? sizes.get(source.id)!.width : sizes.get(source.id)!.height;
            const sourceSide = direction === 'down' ? 'bottom' : 'right';
            if (!sourceHandle || sourceHandle.side !== sourceSide || sourceCoordinate === undefined || !Number.isFinite(sourceCoordinate) || sourceSpan <= 0 || sourceCoordinate < 0 || sourceCoordinate > sourceSpan) sourceGeometryComplete = false;
            targetPorts.push({ source: edge.source, target: edge.target, level: from, sourceOffset: sourceCoordinate !== undefined && Number.isFinite(sourceCoordinate) && sourceSpan > 0 ? sourceCoordinate / sourceSpan : 0, targetOffset: coordinate !== undefined && Number.isFinite(coordinate) && span > 0 ? coordinate / span : 0 });
          }
        }
        if (targetGeometryComplete && targetPorts.length && (sourceGeometryComplete || [...sourcePortSets.values()].every(ports => ports.size <= 1))) pairs = sourceGeometryComplete ? targetPorts : targetPorts.map(pair => ({ ...pair, sourceOffset: 0 }));
        else if (refinable) {
          // Retain the previous source-handle semantics when target geometry is incomplete.
          for (const id of component) for (const edge of incomingEdges.get(id) ?? []) {
            if (!members.has(edge.source)) continue;
            pairs.push({ source: edge.source, target: edge.target, level: levelIndex.get(rank.get(edge.source)!)!, sourceOffset: 0, targetOffset: 0 });
          }
        }
        if (refinable && pairs.length && levels.length > 1) {
          const baseline = new Map([...layers].map(([level, values]) => [level, [...values]]));
          const candidates = new Map([...layers].map(([level, values]) => [level, [...values]]));
          const outgoingTargets = new Map<string, Pair[]>();
          for (const pair of pairs) { const list = outgoingTargets.get(pair.source) ?? []; list.push(pair); outgoingTargets.set(pair.source, list); }
          const candidateSlot = new Map<string, number>();
          for (const level of levels) candidates.get(level)!.forEach((id, index) => candidateSlot.set(id, index));
          for (let index = levels.length - 2; index >= 0; index--) {
            if (yieldIfNeeded()) await pause();
            const layer = candidates.get(levels[index]!)!; const prior = new Map(layer.map((id, i) => [id, i]));
            const score = new Map<string, number>();
            for (const id of layer) { const targets = outgoingTargets.get(id) ?? []; score.set(id, targets.length ? targets.reduce((sum, target) => sum + candidateSlot.get(target.target)! + target.targetOffset / 2, 0) / targets.length : prior.get(id)!); }
            layer.sort((a, b) => score.get(a)! - score.get(b)! || prior.get(a)! - prior.get(b)!);
            layer.forEach((id, i) => candidateSlot.set(id, i));
          }
          for (const level of levels) {
            if (yieldIfNeeded()) await pause();
            const layer = candidates.get(level)!; const prior = new Map(layer.map((id, index) => [id, index])); const score = new Map<string, number>();
            for (const id of layer) {
              let total = 0; let count = 0;
              for (const link of incoming.get(id) ?? []) {
                const position = candidateSlot.get(link.source);
                if (position !== undefined) { total = total + position + link.port; count++; }
              }
              score.set(id, count ? total / count : prior.get(id)!);
            }
            layer.sort((a, b) => score.get(a)! - score.get(b)! || prior.get(a)! - prior.get(b)!);
            layer.forEach((id, index) => candidateSlot.set(id, index));
          }
          // Count crossings between distinct ordered endpoint coordinates in
          // adjacent layers. Equal source coordinates are queried together;
          // measured distinct handles on one source are compared separately.
          const crossingCount = async (layout: Map<bigint, string[]>): Promise<bigint> => {
            const positions = new Map<string, number>();
            for (const level of levels) layout.get(level)!.forEach((id, index) => positions.set(id, index));
            const groups = new Map<number, typeof pairs>();
            for (const pair of pairs) { const group = groups.get(pair.level) ?? []; group.push(pair); groups.set(pair.level, group); }
            let count = 0n;
            for (const group of groups.values()) {
              group.sort((a, b) => positions.get(a.source)! - positions.get(b.source)! || a.sourceOffset - b.sourceOffset || positions.get(a.target)! - positions.get(b.target)! || a.targetOffset - b.targetOffset);
              const targetKey = (pair: Pair) => positions.get(pair.target)! + pair.targetOffset / 2;
              const keys = [...new Set(group.map(targetKey))].sort((a, b) => a - b); const keyRank = new Map(keys.map((key, index) => [key, index + 1]));
              const tree = new Map<number, bigint>(); const size = keys.length; let inserted = 0n;
              const lowbit = (value: number) => (value & -value) >>> 0;
              const sum = (at: number) => { let result = 0n; for (let i = at; i > 0; i -= lowbit(i)) result += tree.get(i) ?? 0n; return result; };
              for (let start = 0; start < group.length;) {
                let end = start + 1; while (end < group.length && group[end]!.source === group[start]!.source && group[end]!.sourceOffset === group[start]!.sourceOffset) end++;
                for (let i = start; i < end; i++) { if (yieldIfNeeded()) await pause(); count += inserted - sum(keyRank.get(targetKey(group[i]!))!); }
                for (let i = start; i < end; i++) { const at = keyRank.get(targetKey(group[i]!))!; for (let j = at; j <= size; j += lowbit(j)) tree.set(j, (tree.get(j) ?? 0n) + 1n); inserted++; }
                start = end;
              }
            }
            return count;
          };
          const unchanged = levels.every(level => {
            const candidate = candidates.get(level)!; const original = baseline.get(level)!;
            return candidate.length === original.length && candidate.every((id, index) => id === original[index]);
          });
          if (unchanged) {
            // Each crossing count used one yield checkpoint per pair. Keep the
            // same checkpoints even when identical layouts need no counting.
            for (let pass = 0; pass < 2; pass++) for (const _pair of pairs) if (yieldIfNeeded()) await pause();
          } else if (await crossingCount(candidates) < await crossingCount(baseline)) for (const level of levels) layers.set(level, candidates.get(level)!);
        }
        let componentEnd = componentOffset;
        for (const level of levels) {
          const layer = layers.get(level)!; let cross = componentOffset; const main = columns.get(level)!;
          for (const id of layer) {
            if (yieldIfNeeded()) await pause();
            const node = nodes.get(id)!; const size = sizes.get(id)!;
            if (pinnedSnapshot?.has(id) || headerAnchorSnapshot?.has(id)) continue;
            let box: Box = direction === 'down' ? { x: cross, y: main, ...size } : { x: main, y: cross, ...size };
            // Moving along the cross axis guarantees progress past every finite obstacle.
            for (;;) {
              if (yieldIfNeeded()) await pause();
              const next = occupied.next(box);
              if (next === undefined) break;
              if (!Number.isFinite(next) || next <= cross) throw new RangeError('Cannot resolve layout collision with finite coordinates.');
              cross = next;
              box = direction === 'down' ? { x: cross, y: main, ...size } : { x: main, y: cross, ...size };
            }
            const origin = node.origin ?? [0, 0]; result.set(id, { x: box.x + origin[0] * size.width, y: box.y + origin[1] * size.height });
            occupied.add(box); cross += (direction === 'down' ? size.width : size.height) + gap;
          }
          componentEnd = Math.max(componentEnd, cross);
        }
        componentOffset = componentEnd + gap;
      }
      if (options.components === 'cluster' && components.length > 1) {
        // Pack whole disconnected components into shelves. Explicit stages share
        // their along-axis columns, so staged clusters only move across them.
        const shapes = components.map((ids, index) => {
          let x = Infinity; let y = Infinity; let right = -Infinity; let bottom = -Infinity;
          let held = false; const spans: [number, number][] = [];
          for (const id of ids) {
            const node = nodes.get(id)!; const box = boxAt(node, result.get(id) ?? node.position);
            x = Math.min(x, box.x); y = Math.min(y, box.y); right = Math.max(right, box.x + box.width); bottom = Math.max(bottom, box.y + box.height);
            spans.push(direction === 'down' ? [box.y, box.y + box.height] : [box.x, box.x + box.width]);
            held ||= !!pinnedSnapshot?.has(id) || !!headerAnchorSnapshot?.has(id);
          }
          spans.sort((a, b) => a[0] - b[0]);
          const row = spans.every((span, i) => i === 0 || span[0] >= spans[i - 1]![1]);
          return { ids, index, held, row, x, y, width: right - x, height: bottom - y };
        });
        const occupiedClusters = createCollisionIndex(direction, gap);
        for (const shape of shapes) if (shape.held) occupiedClusters.add(shape);
        const free = shapes.filter(shape => !shape.held).sort((a, b) => a.ids.length - b.ids.length || Number(!a.row) - Number(!b.row) || a.index - b.index);
        const bands: (typeof free)[] = [];
        for (const shape of free) { const last = bands.at(-1); if (last?.[0]?.row === shape.row) last.push(shape); else bands.push([shape]); }
        const start = parentId === undefined ? 0 : padding;
        const placements: { shape: typeof free[number]; along: number; across: number }[] = [];
        let bandTop = start;
        for (const band of bands) {
          let maxAlong = 0; let maxAcross = 0;
          for (const shape of band) { maxAlong = Math.max(maxAlong, direction === 'down' ? shape.height : shape.width); maxAcross = Math.max(maxAcross, direction === 'down' ? shape.width : shape.height); }
          if (staged || band[0]!.row) {
            const perShelf = staged ? 1 : Math.max(1, Math.ceil(Math.sqrt(band.length * 1.6)));
            for (let i = 0; i < band.length; i++) {
              const shape = band[i]!;
              placements.push({ shape, along: staged ? (direction === 'down' ? shape.y : shape.x) : start + (i % perShelf) * (maxAlong + 4 * gap), across: bandTop + Math.floor(i / perShelf) * (maxAcross + gap) });
            }
            bandTop += Math.ceil(band.length / perShelf) * (maxAcross + gap) + gap;
          } else {
            // Next-fit shelves of branching clusters, bounded by a roughly
            // landscape budget; a much thicker cluster starts a new shelf.
            const budget = (maxAlong + 4 * gap) * Math.max(1, Math.ceil(Math.sqrt(band.length * 1.6)));
            let along = start; let shelfDepth = 0; let firstDepth = 0;
            for (const shape of band) {
              const length = direction === 'down' ? shape.height : shape.width; const thick = direction === 'down' ? shape.width : shape.height;
              if (along > start && (along + length - start > budget || thick > firstDepth * 2)) { bandTop += shelfDepth + 2 * gap; along = start; shelfDepth = 0; }
              if (along === start) firstDepth = thick;
              placements.push({ shape, along, across: bandTop }); along += length + 4 * gap; shelfDepth = Math.max(shelfDepth, thick);
            }
            bandTop += shelfDepth + 2 * gap;
          }
        }
        for (const placement of placements) {
          if (yieldIfNeeded()) await pause();
          const { shape, along } = placement; let across = placement.across;
          let box: Box = direction === 'down' ? { x: across, y: along, width: shape.width, height: shape.height } : { x: along, y: across, width: shape.width, height: shape.height };
          for (;;) {
            if (yieldIfNeeded()) await pause();
            const next = occupiedClusters.next(box); if (next === undefined) break;
            if (!Number.isFinite(next) || next <= across) throw new RangeError('Cannot resolve cluster collision with finite coordinates.');
            across = next; box = direction === 'down' ? { ...box, x: across } : { ...box, y: across };
          }
          const dx = box.x - shape.x; const dy = box.y - shape.y;
          for (const id of shape.ids) { const position = result.get(id)!; result.set(id, { x: position.x + dx, y: position.y + dy }); }
          occupiedClusters.add(box);
        }
      }
      if (parentId !== undefined) {
        const size = sizes.get(parentId)!;
        const header = headerSizes.get(parentId);
        const bottom = headerBottom?.get(parentId);
        if (!header && bottom !== undefined && siblings.every(node => node.extent === undefined)) {
          if (!Number.isFinite(bottom) || bottom < 0) throw new TypeError('Invalid group header bottom.');
          const movable = siblings.filter(node => !pinnedSnapshot?.has(node.id) && !headerAnchorSnapshot?.has(node.id));
          let top = Infinity; let left = Infinity; let right = -Infinity; let lower = -Infinity;
          for (const node of movable) { const box = boxAt(node, result.get(node.id) ?? node.position); top = Math.min(top, box.y); left = Math.min(left, box.x); right = Math.max(right, box.x + box.width); lower = Math.max(lower, box.y + box.height); }
          if (!movable.length) top = bottom + padding;
          const shift = Math.max(0, bottom + padding - top);
          if (!Number.isFinite(shift)) throw new RangeError('Group header placement is not finite.');
          let shiftX = 0;
          if (shift && fixed.length) {
            let fixedLeft = Infinity; let fixedRight = -Infinity; let fixedTop = Infinity; let fixedBottom = -Infinity;
            for (const box of fixed) { fixedLeft = Math.min(fixedLeft, box.x); fixedRight = Math.max(fixedRight, box.x + box.width); fixedTop = Math.min(fixedTop, box.y); fixedBottom = Math.max(fixedBottom, box.y + box.height); }
            if (left < fixedRight + gap && right + gap > fixedLeft && top + shift < fixedBottom + gap && lower + shift + gap > fixedTop) shiftX = Math.max(0, fixedRight + gap - left);
            if (!Number.isFinite(shiftX)) throw new RangeError('Group header placement is not finite.');
          }
          if (shift || shiftX) for (const node of movable) { const position = result.get(node.id) ?? node.position; result.set(node.id, { x: position.x + shiftX, y: position.y + shift }); }
        }
        if (!header && bottom !== undefined && fixed.length && siblings.every(node => node.extent === 'parent' || Array.isArray(node.extent))) {
          if (!Number.isFinite(bottom) || bottom < 0) throw new TypeError('Invalid group header bottom.');
          const boxes = siblings.map(node => {
            const box = boxAt(node, result.get(node.id) ?? node.position);
            const extent = node.extent === 'parent' ? [[0, 0], [size.width, size.height]] as const : node.extent as readonly [readonly [number, number], readonly [number, number]];
            const limits = [[Math.max(0, extent[0][0]), Math.max(bottom + padding, extent[0][1])], [Math.min(size.width, extent[1][0]), Math.min(size.height, extent[1][1])]] as const;
            const held = !!pinnedSnapshot?.has(node.id) || !!headerAnchorSnapshot?.has(node.id);
            if (held && (box.x < limits[0][0] || box.y < limits[0][1] || box.x + box.width > limits[1][0] || box.y + box.height > limits[1][1])) return undefined;
            return { ...box, extent: held ? [[box.x, box.y], [box.x + box.width, box.y + box.height]] as const : limits };
          });
          if (boxes.every((box): box is NonNullable<typeof box> => box !== undefined)) {
            const placed = placeFlatColumnInExtents(boxes);
            if (placed) {
              const positions = siblings.map((node, index) => {
                const origin = node.origin ?? [0, 0]; const box = boxes[index]!; const point = placed[index]!;
                return { x: point.x + origin[0] * box.width, y: point.y + origin[1] * box.height };
              });
              const exact = positions.every((position, index) => {
                const node = siblings[index]!; const box = boxes[index]!; const origin = node.origin ?? [0, 0];
                return Number.isFinite(position.x) && Number.isFinite(position.y) && position.x - origin[0] * box.width === placed[index]!.x && position.y - origin[1] * box.height === placed[index]!.y;
              });
              if (exact) for (let index = 0; index < siblings.length; index++) {
                const node = siblings[index]!; if (!pinnedSnapshot?.has(node.id) && !headerAnchorSnapshot?.has(node.id)) result.set(node.id, positions[index]!);
              }
            }
          }
        }
        // F25: one rule for both growth paths. A frame shift moves its children unless it would move one out of its
        // own tuple extent (a Vue Flow node constraint the source has no notion of).
        const keepsExtent = (node: WorkflowCanvasNode, shift: { x: number; y: number }) => {
          if (!Array.isArray(node.extent)) return true;
          const position = result.get(node.id) ?? node.position; const box = boxAt(node, { x: position.x + shift.x, y: position.y + shift.y }); const [[x0, y0], [x1, y1]] = node.extent;
          return box.x >= x0 && box.y >= y0 && box.x + box.width <= x1 && box.y + box.height <= y1;
        };
        if (header) {
          let left = Infinity; let top = Infinity;
          for (const node of siblings) { const box = boxAt(node, result.get(node.id) ?? node.position); left = Math.min(left, box.x); top = Math.min(top, box.y); }
          const boxes: import('./routing/types.js').Rect[] = []; const locations = new Map<string, { x: number; y: number }>();
          const add = (node: WorkflowCanvasNode, x: number, y: number, parent?: string) => { const size = sizes.get(node.id)!; locations.set(node.id, { x, y }); boxes.push({ id: node.id, x, y, w: size.width, h: size.height, ...(parent === undefined ? {} : { parent }) }); };
          for (const node of siblings) { const box = boxAt(node, result.get(node.id) ?? node.position); add(node, box.x - left, box.y - top); }
          const chain = (id: string) => { const path: WorkflowCanvasNode[] = []; let at = id; while (!locations.has(at)) { const node = nodes.get(at)!; path.push(node); at = node.parentId!; } while (path.length) { const node = path.pop()!; const parent = locations.get(node.parentId!)!; const box = boxAt(node, result.get(node.id) ?? node.position); add(node, parent.x + box.x, parent.y + box.y, node.parentId); } };
          const routed = routedByContainer.get(parentId) ?? []; for (const edge of routed) { chain(edge.source); chain(edge.target); }
          let contentLeft = Infinity; let contentRight = -Infinity; for (let i = 0; i < siblings.length; i++) { contentLeft = Math.min(contentLeft, boxes[i]!.x); contentRight = Math.max(contentRight, boxes[i]!.x + boxes[i]!.w); }
          let laneLeft = 0; let laneRight = 0;
          for (const route of routeEdgesFromSnapshot(boxes, routed).values()) if (route.kind === 'lane' && route.laneX !== null) { if (route.sourceSide === 'right') laneRight = Math.max(laneRight, route.laneX - contentRight); else laneLeft = Math.max(laneLeft, contentLeft - route.laneX); }
          const contentWidth = contentRight - contentLeft + laneLeft + laneRight;
          const shift = { x: fixed.length ? Math.max(0, padding + laneLeft - left) : padding + (Math.max(header.width, contentWidth) - contentWidth) / 2 + laneLeft - left, y: fixed.length ? Math.max(0, padding + header.height + headerGap - top) : padding + header.height + headerGap - top };
          if (siblings.every(node => keepsExtent(node, shift))) {
            for (const node of siblings) { const position = result.get(node.id) ?? node.position; result.set(node.id, { x: position.x + shift.x, y: position.y + shift.y }); }
            frameShifts.set(parentId, shift);
          }
          size.width = Math.max(frameMode === 'grow-only' ? size.width : 0, header.width + 2 * padding); size.height = Math.max(frameMode === 'grow-only' ? size.height : 0, header.height + 2 * padding + headerGap);
          for (const node of siblings) { const box = boxAt(node, result.get(node.id)!); size.width = Math.max(size.width, box.x + box.width + laneRight + padding); size.height = Math.max(size.height, box.y + box.height + padding); }
          if (!Number.isFinite(size.width) || !Number.isFinite(size.height)) throw new RangeError('Group dimensions are not finite.');
          resized.add(parentId); continue;
        }
        // Source rule (layout.ts): a frame whose children reach left of or above
        // its padding grows that way; its children shift by the overflow and a
        // fixed frame shifts back by as much, so nothing escapes its box.
        // A shift is skipped only when it would move a child out of its own
        // tuple extent (a node constraint the source has no notion of).
        {
          let left = Infinity; let top = Infinity;
          for (const node of siblings) { const box = boxAt(node, result.get(node.id) ?? node.position); left = Math.min(left, box.x); top = Math.min(top, box.y); }
          const grow = { x: Math.max(0, padding - left), y: Math.max(0, padding - top) };
          if (!Number.isFinite(grow.x) || !Number.isFinite(grow.y)) throw new RangeError('Group dimensions are not finite.');
          if ((grow.x || grow.y) && siblings.every(node => keepsExtent(node, grow))) {
            for (const node of siblings) { const position = result.get(node.id) ?? node.position; result.set(node.id, { x: position.x + grow.x, y: position.y + grow.y }); }
            frameShifts.set(parentId, grow);
          }
        }
        for (const node of siblings) {
          const box = boxAt(node, result.get(node.id) ?? node.position);
          size.width = Math.max(size.width, box.x + box.width + padding);
          size.height = Math.max(size.height, box.y + box.height + padding);
        }
        if (!Number.isFinite(size.width) || !Number.isFinite(size.height)) throw new RangeError('Group dimensions are not finite.');
        resized.add(parentId);
      }
    }
    check(); return graph.nodes.filter(node => result.has(node.id)).map(node => {
      const position = result.get(node.id)!;
      if (!Number.isFinite(position.x) || !Number.isFinite(position.y)) throw new RangeError('Layout position is not finite.');
      if (!resized.has(node.id)) return { id: node.id, position };
      const size = sizes.get(node.id)!; const original = originalSizes.get(node.id)!;
      return { id: node.id, position,
        ...(size.width !== original.width || node.width === size.width ? { width: size.width } : {}),
        ...(size.height !== original.height || node.height === size.height ? { height: size.height } : {}) };
    });
  };
}

export const createWorkflowTreeLayout = (options: WorkflowLayeredLayoutOptions = {}): WorkflowLayoutAdapter => createAdapter('tree', options);
export const createWorkflowLayeredLayout = (options: WorkflowLayeredLayoutOptions = {}): WorkflowLayoutAdapter => createAdapter('layered', options);
