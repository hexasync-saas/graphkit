import { copyValue } from './graph-value.js';
import { clampWorkflowCoordinateExtent, resolveWorkflowHierarchy, type WorkflowCoordinateExtent, type WorkflowHierarchyNode, type WorkflowHierarchyRect, type WorkflowHierarchyOptions } from './hierarchy.js';

/** Build an ordered move index from a detached hierarchy snapshot. */
export function createIndexedHierarchyMove<N extends WorkflowHierarchyNode>(input: readonly N[], options: WorkflowHierarchyOptions = {}) {
  input = copyValue(input, new WeakMap());
  const initial = resolveWorkflowHierarchy(input, [], options);
  if (initial.invalidIds.length) throw new Error('Cannot edit an invalid hierarchy.');
  const nodes = new Map(input.map(node => [node.id, { ...node, position: { ...node.position } }]));
  const rectangles = new Map([...initial.rects].map(([id, rect]) => [id, { ...rect }]));
  const invalid = new Set<string>();
  const children = new Map<string, string[]>();
  for (const node of input) if (node.parentId) { const list = children.get(node.parentId) ?? []; list.push(node.id); children.set(node.parentId, list); }
  const snapshot = () => copyValue(input.map(node => nodes.get(node.id)!), new WeakMap());
  const move = (id: string, requested: WorkflowHierarchyRect) => {
    if (invalid.size) throw new Error('Cannot edit an invalid hierarchy.');
    const node = nodes.get(id); if (!node) throw new Error(`Unknown node '${id}'.`);
    if (![requested.x, requested.y, requested.width, requested.height, requested.x + requested.width, requested.y + requested.height].every(Number.isFinite) || requested.width < 0 || requested.height < 0) throw new TypeError('Invalid child rectangle.');
    const adjusted = new Map<string, WorkflowHierarchyRect>(); const expanded = new Set<string>();
    let current = node; let proposed = { ...requested };
    while (true) {
      const parent = current.parentId === undefined ? undefined : nodes.get(current.parentId)!; const parentRect = parent ? adjusted.get(parent.id) ?? rectangles.get(parent.id)! : undefined;
      if (Array.isArray(current.extent)) {
        const limited = clampWorkflowCoordinateExtent(proposed, current.extent as WorkflowCoordinateExtent, parentRect);
        if (expanded.has(current.id) && (limited.x !== proposed.x || limited.y !== proposed.y)) throw new RangeError('Expanded parent cannot fit the ancestor extent.');
        proposed = limited;
      }
      if (!parent || !parentRect) break;
      if (current.expandParent) {
        const left = Math.min(parentRect.x, proposed.x); const top = Math.min(parentRect.y, proposed.y);
        const right = Math.max(parentRect.x + parentRect.width, proposed.x + proposed.width); const bottom = Math.max(parentRect.y + parentRect.height, proposed.y + proposed.height);
        const next = { x: left, y: top, width: right - left, height: bottom - top };
        if (![next.x, next.y, next.width, next.height].every(Number.isFinite)) throw new RangeError('Expanded parent geometry is not finite.');
        adjusted.set(current.id, proposed); adjusted.set(parent.id, next); expanded.add(parent.id); current = parent; proposed = next; continue;
      }
      if (current.extent === 'parent') {
        const limited = { ...proposed, x: Math.min(Math.max(proposed.x, parentRect.x), parentRect.x + parentRect.width - proposed.width), y: Math.min(Math.max(proposed.y, parentRect.y), parentRect.y + parentRect.height - proposed.height) };
        if (expanded.has(current.id) && (limited.x !== proposed.x || limited.y !== proposed.y)) throw new RangeError('Expanded parent cannot fit the ancestor extent.');
        proposed = limited;
      }
      break;
    }
    adjusted.set(current.id, proposed);
    const changed = new Set(adjusted.keys());
    for (const parent of expanded) for (const child of children.get(parent) ?? []) changed.add(child);
    const replacements = new Map<string, N>();
    for (const changedId of changed) {
      const item = nodes.get(changedId)!; const rect = adjusted.get(changedId) ?? rectangles.get(changedId)!;
      const parent = item.parentId ? adjusted.get(item.parentId) ?? rectangles.get(item.parentId)! : undefined; const origin = item.origin ?? [0, 0];
      const position = { x: rect.x - (parent?.x ?? 0) + origin[0] * rect.width, y: rect.y - (parent?.y ?? 0) + origin[1] * rect.height };
      if (![position.x, position.y].every(Number.isFinite)) throw new RangeError('Child position is not finite.');
      if (Array.isArray(item.extent)) { const limited = clampWorkflowCoordinateExtent(rect, item.extent as WorkflowCoordinateExtent, parent); if (limited.x !== rect.x || limited.y !== rect.y) throw new RangeError('Cannot preserve child position within its coordinate extent.'); }
      const old = rectangles.get(changedId)!;
      replacements.set(changedId, { ...item, position, ...(rect.width !== old.width ? { width: rect.width } : {}), ...(rect.height !== old.height ? { height: rect.height } : {}) });
    }
    for (const [changedId, replacement] of replacements) nodes.set(changedId, replacement);
    // Recompute entire affected subtrees in parent-first order: retaining floating-point
    // round trips matches resolveWorkflowHierarchy, unlike an absolute range delta.
    const roots: string[] = [];
    // Every node here is an internally created plain record. If a host has
    // installed an inherited parentId getter, retain the original read order.
    const hasInheritedParent = !!Object.getOwnPropertyDescriptor(Object.prototype, 'parentId');
    const ancestorMemo = new Map<string, boolean>();
    const hasChangedAncestor = (start: string | undefined): boolean => {
      if (hasInheritedParent) {
        let parent = start;
        while (parent !== undefined) { if (changed.has(parent)) return true; parent = nodes.get(parent)?.parentId; }
        return false;
      }
      const path: string[] = []; let parent = start;
      while (parent !== undefined && !changed.has(parent) && !ancestorMemo.has(parent)) { path.push(parent); parent = nodes.get(parent)?.parentId; }
      const nested = parent !== undefined && (changed.has(parent) || ancestorMemo.get(parent) === true);
      for (const ancestor of path) ancestorMemo.set(ancestor, nested);
      return nested;
    };
    for (const changedId of changed) if (!hasChangedAncestor(nodes.get(changedId)!.parentId)) roots.push(changedId);
    const stack = [...roots];
    while (stack.length) {
      const at = stack.pop()!; const item = nodes.get(at)!; const parent = item.parentId ? rectangles.get(item.parentId)! : undefined; const width = item.width ?? 0; const height = item.height ?? 0; const origin = item.origin ?? [0, 0];
      let x = (parent?.x ?? 0) + item.position.x - origin[0] * width; let y = (parent?.y ?? 0) + item.position.y - origin[1] * height;
      let extentInvalid = false;
      if (Array.isArray(item.extent)) { try { const limited = clampWorkflowCoordinateExtent({ x, y, width, height }, item.extent as WorkflowCoordinateExtent, parent); x = limited.x; y = limited.y; } catch { extentInvalid = true; } }
      rectangles.set(at, { x, y, width, height });
      if (extentInvalid || (item.parentId && invalid.has(item.parentId)) || ![x, y, width, height, origin[0], origin[1], x + width, y + height].every(Number.isFinite) || width < 0 || height < 0) invalid.add(at); else invalid.delete(at);
      for (const child of children.get(at) ?? []) stack.push(child);
    }
  };
  return { move, snapshot, bounds: (id: string) => { const rect = rectangles.get(id); return rect && !invalid.has(id) ? { ...rect } : undefined; } };
}
