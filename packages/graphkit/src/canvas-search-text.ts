import { searchNodes } from './graph-query.js';
import { copyValue } from './graph-value.js';
import type { GraphState } from './graph-state.js';
import type { WorkflowCanvasNode } from './canvas.js';

/** Search and Find use the same visible card text. */
export const findCanvasNodeText = (node: WorkflowCanvasNode): string => [node.cardLook?.title || node.label, node.cardLook?.subtitle, node.cardLook?.caption].filter(Boolean).join(' · ');
export const findCanvasNodeDetail = (node: WorkflowCanvasNode): string | undefined => node.cardLook?.kindLabel || undefined;
export const canvasNodeSearchText = (node: WorkflowCanvasNode): string => [findCanvasNodeText(node), findCanvasNodeDetail(node)].filter(Boolean).join(' ');

/** Search a detached committed snapshot, preserving host-owned opaque values. */
export function searchCanvasGraphNodes(state: GraphState<WorkflowCanvasNode, { id: string; source: string; target: string }>, query: string): WorkflowCanvasNode[] {
  return copyValue(searchNodes(state.getNodes?.() ?? state.getSnapshot().nodes, query, { text: canvasNodeSearchText }), new WeakMap());
}
