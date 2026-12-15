import { createWorkflowCanvas, type WorkflowCanvasEdge, type WorkflowCanvasGraph, type WorkflowCanvasNode } from '../../../packages/graphkit/src/canvas.js';
import { createForceLayoutAdapter } from '../../../packages/graphkit/src/layout-force.js';
import { createWorkflowLayeredLayout } from '../../../packages/graphkit/src/layout-layered.js';

const assert = (condition: unknown, message: string) => { if (!condition) throw new Error(message); };
const node = (id: string, x = 0, extra: Partial<WorkflowCanvasNode> = {}): WorkflowCanvasNode => ({ id, label: id, position: { x, y: 0 }, width: 100, height: 50, ...extra });
const context = () => ({ signal: new AbortController().signal, direction: 'down' as const });
async function run() {
  const left = node('left', 0, { group: { expanded: true }, width: 150, height: 100 }); const right = node('right', 1000, { group: { expanded: true }, width: 150, height: 100 });
  const children = [node('a', 10, { parentId: 'left' }), node('b', 10, { parentId: 'right' })];
  const base: WorkflowCanvasGraph = { nodes: [left, right, ...children], edges: [{ id: 'ab', source: 'a', target: 'b' }] };
  const force = createForceLayoutAdapter({ iterations: 1, pinned: ['left', 'a', 'b'] });
  const positions = await force(base, context());
  assert(positions.find(item => item.id === 'right')!.position.x < 1000, 'cross-group edge must pull the sibling frame');
  assert(positions.find(item => item.id === 'left')!.position.x === 0, 'pinned frame must not move');
  const visibility: WorkflowCanvasGraph = { nodes: [node('visible'), node('hidden', 0, { hidden: true, group: { expanded: true } }), node('hidden-child', 0, { parentId: 'hidden' }), node('closed', 300, { group: { expanded: false } }), node('collapsed-child', 0, { parentId: 'closed' })], edges: [{ id: 'from-hidden', source: 'hidden-child', target: 'visible' }, { id: 'from-collapsed', source: 'collapsed-child', target: 'visible' }] };
  for (const adapter of [force, createWorkflowLayeredLayout()]) {
    const withEdges = await adapter(visibility, context()); const without = await adapter({ ...visibility, edges: [] }, context());
    assert(JSON.stringify(withEdges) === JSON.stringify(without), 'hidden descendant edge must not change layout');
    assert(!withEdges.some(item => ['hidden', 'hidden-child', 'collapsed-child'].includes(item.id)), 'hidden nodes must not receive layout positions');
  }
  const host = document.querySelector<HTMLElement>('#host')!; let resolveOutcome!: (outcome: string) => void;
  const canvas = createWorkflowCanvas(host, { nodes: [node('x'), node('y')], edges: [{ id: 'xy', source: 'x', target: 'y' } as WorkflowCanvasEdge] }, { jumps: false, defaultEdgeOptions: { layout: false }, viewerActions: { onLayoutOutcome: outcome => resolveOutcome(outcome) } });
  const relayout = async () => { const done = new Promise<string>(resolve => { resolveOutcome = resolve; }); host.querySelector<HTMLButtonElement>('button[title="Auto layout"]')!.click(); assert(await done === 'committed', 'relayout must commit'); return canvas.getSnapshot(); };
  try {
    assert(!!host.querySelector('[data-edge-id="xy"]')?.getAttribute('d'), 'overlay edge must remain drawn');
    const overlay = await relayout(); assert(overlay.nodes[0]!.position.y === overlay.nodes[1]!.position.y, 'default overlay must not determine rank');
    assert(!Object.hasOwn(overlay.edges[0]!, 'layout'), 'default must not change host edge');
    canvas.setDefaultEdgeOptions({ layout: true }); const ranked = await relayout();
    assert(ranked.nodes[1]!.position.y > ranked.nodes[0]!.position.y, 'changing default must affect next relayout');
    assert(!!host.querySelector('[data-edge-id="xy"]')?.getAttribute('d'), 'edge remains drawn after changing default');
  } finally { canvas.destroy(); }
  document.querySelector('#result')!.textContent = 'PASS: cross-group force, pinned frame, hidden/collapsed layout and overlay default relayout';
}
void run().catch(error => { document.querySelector('#result')!.textContent = `FAIL: ${error instanceof Error ? error.stack : String(error)}`; });
