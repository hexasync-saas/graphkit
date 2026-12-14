import type { WorkflowCanvasEdge, WorkflowCanvasNode } from './canvas.js';
import { mainArrows } from './jump-links.js';

/** Select edges to omit from placement, while retaining them for routing. */
export type WorkflowLayoutHint = (nodes: readonly WorkflowCanvasNode[], edges: readonly WorkflowCanvasEdge[]) => ReadonlySet<string>;

/** The source canvas hint policy; small graphs still undergo a full layout. */
export const layoutHint: WorkflowLayoutHint = (nodes, edges) => {
  const hinted = new Set<string>();
  if (nodes.length <= 12) return hinted;
  const index = new Map(nodes.map((node, i) => [node.id, i]));
  const distance = (edge: WorkflowCanvasEdge) => Math.abs(index.get(edge.source)! - index.get(edge.target)!);
  const closest = (list: readonly WorkflowCanvasEdge[]) => list.reduce<WorkflowCanvasEdge | undefined>((best, edge) => !best || distance(edge) < distance(best) ? edge : best, undefined);
  const incoming = new Map<string, WorkflowCanvasEdge[]>();
  for (const edge of edges) {
    if (!index.has(edge.source) || !index.has(edge.target)) continue;
    const list = incoming.get(edge.target);
    if (list) list.push(edge); else incoming.set(edge.target, [edge]);
  }
  for (const list of incoming.values()) {
    const kept = list.length >= 4 ? closest(list.filter(edge => edge.variant !== 'failure')) : undefined;
    for (const edge of list) if (edge.variant === 'failure' || (list.length >= 4 && edge !== kept) || distance(edge) > 8) hinted.add(edge.id);
  }
  for (const list of incoming.values()) if (list.every(edge => hinted.has(edge.id))) hinted.delete(closest(list)!.id);
  return hinted;
};

/** Protect layout overlays, explicit non-jumps, main arrows and staged edges from hints. */
export function hintedEdges(nodes: readonly WorkflowCanvasNode[], edges: readonly WorkflowCanvasEdge[], hint: WorkflowLayoutHint): Set<string> {
  const laid = edges.filter(edge => edge.layout !== false);
  const hinted = new Set(hint(nodes, laid));
  if (!hinted.size) return hinted;
  for (const edge of laid) if (edge.jump === false) hinted.delete(edge.id);
  for (const id of mainArrows(nodes, laid)) hinted.delete(id);
  const staged = new Set(nodes.filter(node => Number.isInteger(node.layer) && node.layer! >= 0).map(node => node.id));
  for (const edge of laid) if (staged.has(edge.source) && staged.has(edge.target)) hinted.delete(edge.id);
  return hinted;
}
