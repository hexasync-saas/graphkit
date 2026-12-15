import { resolveWorkflowGroupHeaderAnchor } from './group-flip-layout.js';
import type { WorkflowLayoutAdapter, WorkflowLayoutPosition } from './layout-controller.js';
import type { WorkflowCanvasNode } from './canvas.js';
import type { WorkflowHierarchyOptions } from './hierarchy.js';

export interface WorkflowGridLayoutOptions {
  parentPolicy?: WorkflowHierarchyOptions['parentPolicy'];
  pinned?: ReadonlySet<string>;
  /** Header points relative to each group's parent. */
  headerAnchors?: ReadonlyMap<string, Readonly<{ x: number; y: number }>>;
  /** Measured header point relative to node.position for the resulting frame size. */
  headerOffset?: (node: Readonly<WorkflowCanvasNode>, size: Readonly<{ width: number; height: number }>) => Readonly<{ x: number; y: number }>;
  gap?: number;
  groupPadding?: number;
  groupHeaderHeight?: number;
  /** Measured per-frame header height, when the host has one. */
  headerHeight?: (node: WorkflowCanvasNode) => number | undefined;
  size?: (node: WorkflowCanvasNode) => { width: number; height: number };
}

/** Deterministic grid fallback. The host may retain fixed node positions with `pinned`. */
export function createWorkflowGridLayout(options: WorkflowGridLayoutOptions = {}): WorkflowLayoutAdapter {
  const gap = options.gap ?? 56; const padding = options.groupPadding ?? 16; const header = options.groupHeaderHeight ?? 48;
  if (![gap, padding, header].every(value => Number.isFinite(value) && value >= 0) || (options.parentPolicy !== undefined && options.parentPolicy !== 'workflow' && options.parentPolicy !== 'any-node')) throw new TypeError('Invalid grid layout options.');
  return async (graph, { signal }) => {
    const check = () => { if (signal.aborted) throw signal.reason ?? new DOMException('Layout cancelled.', 'AbortError'); };
    const nodes = new Map<string, WorkflowCanvasNode>(); const children = new Map<string | undefined, WorkflowCanvasNode[]>();
    const sizes = new Map<string, { width: number; height: number }>(); const originalSizes = new Map<string, { width: number; height: number }>(); const result = new Map<string, WorkflowLayoutPosition>();
    let work = 0; const pause = async () => { await new Promise<void>(resolve => setTimeout(resolve, 0)); check(); };
    check();
    const pinned = options.pinned ? new Set(options.pinned) : undefined;
    const headerAnchors = options.headerAnchors ? new Map([...options.headerAnchors].map(([id, anchor]) => [id, { ...anchor }])) : undefined;
    for (const node of graph.nodes) {
      if (++work % 256 === 0) await pause(); const size = options.size?.(node) ?? { width: node.width ?? 240, height: node.height ?? 48 };
      if (!node.id || nodes.has(node.id) || ![size.width, size.height, node.position.x, node.position.y, ...(node.origin ?? [0, 0])].every(Number.isFinite) || size.width < 0 || size.height < 0) throw new TypeError('Invalid grid node geometry or identity.');
      nodes.set(node.id, node); sizes.set(node.id, { ...size }); originalSizes.set(node.id, { ...size }); const list = children.get(node.parentId) ?? []; list.push(node); children.set(node.parentId, list);
    }
    for (const node of graph.nodes) if (node.parentId !== undefined) { const parent = nodes.get(node.parentId); if (!parent || (options.parentPolicy !== 'any-node' && !parent.group)) throw new Error('Grid hierarchy has a missing or non-group parent.'); }
    // Visit parents first and reverse the traversal for frame sizing; no recursive stack for nested groups.
    const order: WorkflowCanvasNode[] = []; const queue = [...(children.get(undefined) ?? [])]; const suppressed = new Set<string>();
    for (let i = 0; i < queue.length; i++) { if (++work % 256 === 0) await pause(); const node = queue[i]!; order.push(node); const parent = node.parentId === undefined ? undefined : nodes.get(node.parentId); if (node.hidden || (parent && (suppressed.has(parent.id) || (parent.group && !parent.group.expanded)))) suppressed.add(node.id); for (const child of children.get(node.id) ?? []) queue.push(child); }
    if (order.length !== nodes.size) throw new Error('Grid hierarchy contains a cycle.');
    const place = async (container: WorkflowCanvasNode | undefined) => {
      const siblings = (children.get(container?.id) ?? []).filter(node => !suppressed.has(node.id)); if (!siblings.length) return;
      const isFixed = (node: WorkflowCanvasNode) => !!pinned?.has(node.id) || !!headerAnchors?.has(node.id);
      const fixed = siblings.filter(isFixed); const free = siblings.filter(node => !isFixed(node));
      let left = Infinity; let bottom = -Infinity; let maxWidth = 0; let maxHeight = 0;
      for (const node of fixed) { if (++work % 256 === 0) await pause(); const size = sizes.get(node.id)!; const anchor = headerAnchors?.get(node.id); const position = anchor ? resolveWorkflowGroupHeaderAnchor(node, size, anchor, options.headerOffset) : node.position; const origin = node.origin ?? [0, 0]; const x = position.x - origin[0] * size.width; const y = position.y - origin[1] * size.height; if (![x, y, x + size.width, y + size.height].every(Number.isFinite)) throw new RangeError('Pinned grid bounds exceed numeric range.'); left = Math.min(left, x); bottom = Math.max(bottom, y + size.height); result.set(node.id, { id: node.id, position: { ...position } }); }
      for (const node of free) { if (++work % 256 === 0) await pause(); const size = sizes.get(node.id)!; maxWidth = Math.max(maxWidth, size.width); maxHeight = Math.max(maxHeight, size.height); }
      const cols = Math.ceil(Math.sqrt(free.length)); const measuredHeader = container ? options.headerHeight?.(container) : undefined;
      if (measuredHeader !== undefined && (!Number.isFinite(measuredHeader) || measuredHeader < 0)) throw new TypeError('Invalid grid header height.');
      const contentTop = container ? padding * 2 + (measuredHeader ?? header) : 0;
      const x0 = Number.isFinite(left) ? (container ? Math.max(padding, left) : left) : container ? padding : 0;
      const y0 = Number.isFinite(bottom) ? (container ? Math.max(contentTop, bottom + gap) : bottom + gap) : contentTop;
      for (let index = 0; index < free.length; index++) { if (++work % 256 === 0) await pause(); const node = free[index]!; const size = sizes.get(node.id)!; const origin = node.origin ?? [0, 0]; const x = x0 + index % cols * (maxWidth + gap); const y = y0 + Math.floor(index / cols) * (maxHeight + gap); const position = { x: x + origin[0] * size.width, y: y + origin[1] * size.height }; if (![position.x, position.y].every(Number.isFinite)) throw new RangeError('Grid position exceeds numeric range.'); result.set(node.id, { id: node.id, position }); }
      if (container) { const size = sizes.get(container.id)!; for (const node of siblings) { if (++work % 256 === 0) await pause(); const p = result.get(node.id)!.position; const child = sizes.get(node.id)!; const origin = node.origin ?? [0, 0]; size.width = Math.max(size.width, p.x + (1 - origin[0]) * child.width + padding); size.height = Math.max(size.height, p.y + (1 - origin[1]) * child.height + padding); } if (![size.width, size.height].every(Number.isFinite)) throw new RangeError('Grid frame exceeds numeric range.'); }
    };
    for (let index = order.length - 1; index >= 0; index--) { if (++work % 256 === 0) await pause(); const node = order[index]!; if (!suppressed.has(node.id) && children.has(node.id)) await place(node); }
    await place(undefined); check();
    return graph.nodes.flatMap(node => { const item = result.get(node.id); if (!item) return []; const size = sizes.get(node.id)!; const changed = (children.get(node.id)?.length ?? 0) > 0 && !suppressed.has(node.id) && (size.width !== originalSizes.get(node.id)!.width || size.height !== originalSizes.get(node.id)!.height); return [{ ...item, ...(changed ? size : {}) }]; });
  };
}
