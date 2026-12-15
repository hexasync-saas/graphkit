import { createWorkflowCanvas } from '@beehexa/graphkit';
import '@beehexa/design-tokens/css';
import { planWorkflowHierarchyMovement } from '../../../packages/graphkit/src/node-position-planner.js';
import { createGraphState } from '../../../packages/graphkit/src/graph-state.js';

const host = document.querySelector<HTMLElement>('#canvas')!;
const initial = { nodes: [
  { id: 'outer', label: 'Outer', position: { x: 200, y: 100 }, width: 180, height: 140, group: { expanded: true } },
  { id: 'inner', label: 'Inner', parentId: 'outer', position: { x: 60, y: 60 }, origin: [0.5, 0.5] as const, width: 120, height: 100, expandParent: true, group: { expanded: true } },
  { id: 'a', label: 'A', parentId: 'inner', position: { x: 20, y: 25 }, width: 25, height: 20, expandParent: true, selected: true },
  { id: 'b', label: 'B', parentId: 'inner', position: { x: 55, y: 25 }, width: 25, height: 20, expandParent: true, selected: true },
  { id: 's', label: 'Sibling', parentId: 'inner', position: { x: 90, y: 50 }, width: 25, height: 20 },
], edges: [] };
function mount(controlled = false) {
  const canvas = createWorkflowCanvas(host, initial, { controlled: { nodes: controlled }, navigation: { minZoom: 0.1, maxZoom: 4 } });
  canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  const proposals: unknown[] = []; const outcomes: string[] = [];
  canvas.graphState.subscribeProposals(event => proposals.push(event));
  canvas.on('nodeDragStop', event => outcomes.push(event.outcome ?? ''));
  const planned = (delta: { x: number; y: number }) => {
    const snapshot = canvas.getSnapshot();
    const baseline = snapshot.nodes.map(node => { const element = host.querySelector<HTMLElement>(`[data-node-id="${node.id}"]`); return { ...node, width: element?.offsetWidth || node.width || 240, height: element?.offsetHeight || node.height || 48 }; });
    const plan = planWorkflowHierarchyMovement(baseline, ['a', 'b'], delta, { dragging: false });
    const state = createGraphState({ nodes: snapshot.nodes, edges: snapshot.edges });
    try { state.proposeChanges({ nodes: plan.changes }); return state.getSnapshot(); } finally { state.destroy(); }
  };
  return { canvas, proposals, outcomes, planned };
}
Object.assign(window, { nestedDrag: mount, nested: mount() });
function mountGeometry(controlled = false) {
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'bounded', label: 'Bounded', selected: true, position: { x: 1000, y: 20 }, width: 100, height: 50, style: { backgroundColor: 'red' } }], edges: [] }, { nodeExtent: [[0, 0], [300, 200]], minimap: { geometryMode: 'vue-flow' }, controlled: { nodes: controlled } });
  canvas.setViewport({ x: 0, y: 0, zoom: 1 }); const proposals: unknown[] = [];
  canvas.graphState.subscribeProposals(event => proposals.push(event));
  return { canvas, proposals };
}
Object.assign(window, { mountGeometry });
