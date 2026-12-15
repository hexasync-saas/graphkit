import { resolveWorkflowHierarchy, type WorkflowCanvasNode, type WorkflowHierarchyOptions } from '@beehexa/graphkit';

/** Match canvas hierarchy visibility independently of the current viewport. */
export function whiteboardVisibleNodes(nodes: readonly WorkflowCanvasNode[], bounds: (id: string) => { width: number; height: number } | undefined, options: WorkflowHierarchyOptions = {}): Set<string> {
  const measured = nodes.map(node => {
    const size = bounds(node.id);
    return { ...node, width: size?.width ?? node.width, height: size?.height ?? node.height, ...(node.hidden && node.group ? {group: {...node.group, expanded: false}} : {}) };
  });
  return new Set(resolveWorkflowHierarchy(measured, [], options).visibleNodes.filter(node => !node.hidden).map(node => node.id));
}
