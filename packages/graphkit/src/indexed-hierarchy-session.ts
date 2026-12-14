import { applyWorkflowChildRect, resolveWorkflowHierarchy, type WorkflowHierarchyNode, type WorkflowHierarchyRect, type WorkflowHierarchyOptions } from './hierarchy.js';
import { copyValue } from './graph-value.js';
import type { WorkflowResizeHandle } from './resize-session.js';
import { createIndexedHierarchyMove } from './indexed-hierarchy-move.js';

/** Detached hierarchy session. Resize uses the original solver; host sync rebuilds the index. */
export function createIndexedHierarchySession<N extends WorkflowHierarchyNode>(nodes: readonly N[], hierarchyOptions: WorkflowHierarchyOptions = {}) {
  let index = createIndexedHierarchyMove(nodes, hierarchyOptions);
  let invalidSnapshot: N[] | undefined;
  const snapshot = () => invalidSnapshot ? copyValue(invalidSnapshot, new WeakMap()) : index.snapshot();
  return {
    move(id: string, rect: WorkflowHierarchyRect) {
      if (invalidSnapshot) throw new Error('Cannot edit an invalid hierarchy.');
      index.move(id, rect);
    },
    resize(id: string, rect: WorkflowHierarchyRect, options: { handle: WorkflowResizeHandle; keepAspectRatio?: boolean }) {
      const next = applyWorkflowChildRect(snapshot(), id, rect, { ...hierarchyOptions, mode: 'resize', ...options });
      // The baseline may return a graph whose descendants only become invalid on
      // re-resolution. Preserve that result; later edits must fail like baseline.
      if (resolveWorkflowHierarchy(next, [], hierarchyOptions).invalidIds.length) { invalidSnapshot = copyValue(next, new WeakMap()); return; }
      const rebuilt = createIndexedHierarchyMove(next, hierarchyOptions);
      index = rebuilt; invalidSnapshot = undefined;
    },
    sync(next: readonly N[]) { const rebuilt = createIndexedHierarchyMove(next, hierarchyOptions); index = rebuilt; invalidSnapshot = undefined; },
    snapshot,
    bounds(id: string) { return invalidSnapshot ? resolveWorkflowHierarchy(invalidSnapshot, [], hierarchyOptions).rects.get(id) : index.bounds(id); },
  };
}
