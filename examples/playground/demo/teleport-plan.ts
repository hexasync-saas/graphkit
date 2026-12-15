import type { GraphStateSnapshot, WorkflowCanvasEdge, WorkflowCanvasGraph, WorkflowCanvasNode } from '@beehexa/graphkit';

type TeleportData = { destination?: 'panel' | null };
type Mask = { hasHidden: boolean; hidden: boolean };
type DemoEdge = WorkflowCanvasEdge & { demoTeleportMask?: Mask };
type Snapshot = GraphStateSnapshot<WorkflowCanvasNode, WorkflowCanvasEdge>;
const baseVisibility = (edge: DemoEdge): Mask => ({ hasHidden: edge.hidden !== undefined, hidden: edge.hidden === true });
const applyVisibility = (edge: DemoEdge, mask: Mask): WorkflowCanvasEdge => {
  const { demoTeleportMask: _mask, hidden: _hidden, ...rest } = edge;
  return mask.hasHidden ? { ...rest, hidden: mask.hidden } : rest;
};

/** Demo-owned graph metadata records the underlying edge visibility while either endpoint is in the panel. */
export function planDemoTeleport(graph: WorkflowCanvasGraph, nodeId: string, destination: 'panel' | null): Snapshot {
  const node = graph.nodes.find(item => item.id === nodeId);
  if (!node || !node.data || typeof node.data !== 'object') throw new Error('Teleport node is unavailable.');
  const data = node.data as TeleportData;
  if ((data.destination ?? null) === destination) return { nodes: [...graph.nodes], edges: [...graph.edges] };
  const nodes = graph.nodes.map(item => item.id === nodeId ? { ...item, data: { ...data, destination } } : item);
  const inPanel = new Set(nodes.filter(item => (item.data as TeleportData | undefined)?.destination === 'panel').map(item => item.id));
  const edges = graph.edges.map((input): WorkflowCanvasEdge => {
    const edge = input as DemoEdge;
    if (edge.source !== nodeId && edge.target !== nodeId) return edge;
    // A host change away from the mask is observable; capture it before applying the mask again.
    const base = edge.demoTeleportMask && edge.hidden === true ? edge.demoTeleportMask : baseVisibility(edge);
    if (inPanel.has(edge.source) || inPanel.has(edge.target)) return { ...edge, hidden: true, demoTeleportMask: base } as DemoEdge;
    return edge.demoTeleportMask ? applyVisibility(edge, base) : edge;
  });
  return { nodes, edges };
}

/** Hosts use this seam to change underlying visibility, including true while the mask is already true. */
export function setDemoEdgeVisibility(graph: WorkflowCanvasGraph, edgeId: string, hidden: boolean | undefined): Snapshot {
  let found = false;
  const edges = graph.edges.map((input): WorkflowCanvasEdge => {
    if (input.id !== edgeId) return input;
    found = true;
    const edge = input as DemoEdge;
    const value = { hasHidden: hidden !== undefined, hidden: hidden === true };
    return edge.demoTeleportMask ? { ...edge, hidden: true, demoTeleportMask: value } as DemoEdge : applyVisibility(edge, value);
  });
  if (!found) throw new Error('Edge is unavailable.');
  return { nodes: [...graph.nodes], edges };
}
