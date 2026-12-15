import { createWorkflowCanvas, type WorkflowCanvas } from '../../../packages/graphkit/src/canvas.js';

function inspect(controlled: boolean) {
  const host = document.createElement('div'); host.style.cssText = 'width:800px;height:500px'; document.body.append(host);
  const canvas = createWorkflowCanvas(host, {
    nodes: [
      { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 },
      { id: 'b', label: 'B', position: { x: 300, y: 10 }, width: 100, height: 50 },
    ], edges: [{ id: 'ab', source: 'a', target: 'b' }],
  }, { controlled: { nodes: controlled, edges: controlled } });
  let during: ReturnType<WorkflowCanvas['getInternalNode']>;
  try {
    canvas.on('selectionChangeEdges', edges => {
      if (!edges.length) return;
      const current = canvas.getSnapshot();
      canvas.setGraph({ ...current, nodes: current.nodes.map(node => node.id === 'b' ? { ...node, position: { x: 900, y: 50 } } : node) });
      during = canvas.getInternalNode('b');
    });
    const initial = canvas.getSnapshot();
    canvas.setGraph({ ...initial, nodes: initial.nodes.map(node => ({ ...node, selected: node.id === 'a' })), edges: initial.edges.map(edge => ({ ...edge, selected: true })) });
    const after = canvas.getInternalNode('b')!;
    return { during: { node: during!.userNode.position, absolute: during!.internals.positionAbsolute }, after: { node: after.userNode.position, absolute: after.internals.positionAbsolute } };
  } finally { canvas.destroy(); host.remove(); }
}
try {
  document.body.textContent = JSON.stringify({ uncontrolled: inspect(false), controlled: inspect(true) });
} catch (error) { document.body.textContent = JSON.stringify({ error: String(error) }); }
