/** A node's resolved stacking level and hierarchy relationship. */
export interface WorkflowControlHitNode { id: string; parentId?: string; zIndex: number }
export type WorkflowControlHitKind = 'group-toggle' | 'resize';
export type WorkflowControlHitDecision = { kind: 'control' } | { kind: 'node'; id: string };

/**
 * Build an ancestry index for actual node elements hit at a point. Supply their
 * resolved z levels, not their unadjusted graph zIndex.
 * `nodesAtPoint` must be the actual front-to-back browser hits, filtered to this
 * canvas. This function only plans a decision; callers must preserve the original
 * native input and must not synthesize an event to a different element.
 *
 * A group toggle stays reachable over its own descendants, including their resize
 * handles. A higher unrelated node still wins. Resize controls follow their owner's
 * level. A control wins equal-level ties, keeping selected peers operable. Rebuild after hierarchy or z
 * changes. No edges are scanned and lookup is linear in the number of hit nodes.
 */
export function createWorkflowControlHitPolicy(nodes: readonly WorkflowControlHitNode[]) {
  const byId = new Map<string, { node: WorkflowControlHitNode; order: number }>();
  const children = new Map<string, string[]>();
  for (const [order, node] of nodes.entries()) {
    if (!node.id || byId.has(node.id) || !Number.isFinite(node.zIndex)) throw new TypeError('Invalid control hit node.');
    byId.set(node.id, { node: { ...node }, order });
  }
  const roots: string[] = [];
  for (const { node } of byId.values()) {
    if (!node.parentId || !byId.has(node.parentId)) roots.push(node.id);
    else { const list = children.get(node.parentId) ?? []; list.push(node.id); children.set(node.parentId, list); }
  }
  const intervals = new Map<string, { enter: number; exit: number }>(); let time = 0;
  const stack: { id: string; exit: boolean }[] = roots.map(id => ({ id, exit: false }));
  while (stack.length) {
    const current = stack.pop()!;
    if (current.exit) { intervals.get(current.id)!.exit = time++; continue; }
    if (intervals.has(current.id)) throw new Error('Invalid control hit hierarchy.');
    intervals.set(current.id, { enter: time++, exit: 0 }); stack.push({ id: current.id, exit: true });
    for (const child of children.get(current.id) ?? []) stack.push({ id: child, exit: false });
  }
  if (intervals.size !== byId.size) throw new Error('Invalid control hit hierarchy.');
  const isDescendant = (ancestor: string, child: string) => {
    const a = intervals.get(ancestor)!; const b = intervals.get(child)!;
    return a.enter < b.enter && b.exit < a.exit;
  };
  return {
    decide(ownerId: string, kind: WorkflowControlHitKind, nodesAtPoint: readonly string[]): WorkflowControlHitDecision {
      const owner = byId.get(ownerId);
      if (!owner || (kind !== 'group-toggle' && kind !== 'resize')) throw new TypeError('Unknown control owner or kind.');
      for (const id of nodesAtPoint) {
        const candidate = byId.get(id); if (!candidate || id === ownerId) continue;
        if (kind === 'group-toggle' && isDescendant(ownerId, id)) continue;
        if (candidate.node.zIndex > owner.node.zIndex) return { kind: 'node', id };
      }
      return { kind: 'control' };
    },
  };
}
