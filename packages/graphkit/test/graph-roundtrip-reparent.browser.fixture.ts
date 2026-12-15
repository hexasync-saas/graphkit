import { changeWorkflowParent, createWorkflowCanvas, createWorkflowHistory, createWorkflowPersistence, deserializeWorkflowGraph, serializeWorkflowGraph } from '../src/index.js';
// F02/F07/F36 browser evidence: mixed opaque-data graph round trip through V2 persistence, and multi-level reparent with undo/redo screen continuity.
const host = document.querySelector<HTMLElement>('#host')!;
const mount = () => { const el = document.createElement('div'); el.style.cssText = 'width:800px;height:600px;position:absolute;left:0;top:0'; host.append(el); return el; };
const rects = (root: HTMLElement, ids: string[]) => Object.fromEntries(ids.map(id => { const r = root.querySelector<HTMLElement>(`[data-node-id="${id}"]`)?.getBoundingClientRect(); return [id, r ? [r.x, r.y, r.width, r.height].map(v => Math.round(v * 100) / 100) : null]; }));
const rendered = (root: HTMLElement, attr: string) => [...root.querySelectorAll(`[${attr}]`)].map(el => el.getAttribute(attr)).filter((v, i, a) => a.indexOf(v) === i).sort();
const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
const opaque = { text: 'Ünïcode ✓ "quoted" \\ line\nbreak', nested: { list: [1, [2, { deep: null }], {}], empty: [], flag: false, zero: 0, negative: -1.5 } };
const nodes = [
  { id: 'group', label: 'Group', position: { x: 40, y: 40 }, width: 320, height: 220, group: { expanded: true }, data: { kind: 'group' } },
  { id: 'inside', label: 'Inside', parentId: 'group', position: { x: 30, y: 60 }, width: 120, height: 50, data: opaque },
  { id: 'free', label: 'Free', position: { x: 460, y: 80 }, width: 120, height: 50, extent: [[-Infinity, -Infinity], [Infinity, Infinity]], data: { tags: ['a', 'b'] } },
  { id: 'bounded', label: 'Bounded', position: { x: 460, y: 260 }, width: 120, height: 50, extent: [[0, 0], [700, 500]] },
];
const edges = [{ id: 'e1', source: 'inside', target: 'free', label: 'Mixed', data: { weight: 2, meta: { route: ['x'] } } }, { id: 'e2', source: 'free', target: 'bounded' }];
void (async () => {
  await document.fonts.ready;
  const out: Record<string, unknown> = {};
  const a = mount(); const canvasA = createWorkflowCanvas(a, { nodes, edges } as any, { jumps: false } as any);
  await frame(); canvasA.setViewport({ x: 10, y: 20, zoom: 1 }); await frame();
  let stored: string | null = null;
  const persistence = createWorkflowPersistence({ load: async () => { await new Promise(r => setTimeout(r, 5)); return stored; }, save: async value => { await new Promise(r => setTimeout(r, 5)); stored = value; } });
  await persistence.saveGraph(canvasA.getSnapshot() as any, canvasA.getViewport());
  const wire = JSON.parse(stored!);
  out.version = wire.version; out.wireExtent = wire.graph.nodes.find((n: any) => n.id === 'free').extent; out.wireBounded = wire.graph.nodes.find((n: any) => n.id === 'bounded').extent;
  const restored = (await persistence.restoreGraph())!;
  const restoredFree = restored.graph.nodes.find(n => n.id === 'free') as any;
  out.restoredExtent = restoredFree.extent.map((row: number[]) => row.map(String));
  out.dataEqual = JSON.stringify(restored.graph.nodes.find(n => n.id === 'inside')!.data) === JSON.stringify(opaque) && (restored.graph.nodes.find(n => n.id === 'inside')!.data !== opaque);
  out.edgeDataEqual = JSON.stringify(restored.graph.edges[0]) === JSON.stringify(canvasA.getSnapshot().edges[0]);
  out.idempotent = serializeWorkflowGraph(restored.graph, restored.viewport) === stored;
  const b = mount(); const canvasB = createWorkflowCanvas(b, restored.graph as any, { jumps: false } as any);
  await frame(); canvasB.setViewport(restored.viewport); await frame();
  const ids = nodes.map(n => n.id);
  out.nodesA = rendered(a, 'data-node-id'); out.nodesB = rendered(b, 'data-node-id'); out.edgesA = rendered(a, 'data-edge-id'); out.edgesB = rendered(b, 'data-edge-id');
  out.sameRects = JSON.stringify(rects(a, ids)) === JSON.stringify(rects(b, ids)); out.rectsB = rects(b, ids);
  out.textB = b.querySelector('[data-node-id="inside"]')?.textContent?.includes('Inside');
  out.snapshotEqual = JSON.stringify(canvasB.getSnapshot()) === JSON.stringify(deserializeWorkflowGraph(stored!).graph) || JSON.stringify(canvasB.getSnapshot().nodes.map(n => [n.id, n.data, n.position, n.parentId])) === JSON.stringify(restored.graph.nodes.map((n: any) => [n.id, n.data, n.position, n.parentId]));
  canvasA.destroy(); canvasB.destroy(); a.remove(); b.remove();
  // F36 multi-level reparent with history and screen anchor continuity.
  const c = mount();
  const canvasC = createWorkflowCanvas(c, { nodes: [
    { id: 'outer', label: 'Outer', position: { x: 20, y: 20 }, width: 360, height: 300, group: { expanded: true } },
    { id: 'inner', label: 'Inner', parentId: 'outer', position: { x: 20, y: 50 }, width: 300, height: 220, group: { expanded: true } },
    { id: 'child', label: 'Child', parentId: 'inner', position: { x: 20, y: 50 }, width: 240, height: 150, group: { expanded: true } },
    { id: 'grandchild', label: 'Grand', parentId: 'child', position: { x: 20, y: 50 }, width: 120, height: 50 },
    { id: 'target', label: 'Target', position: { x: 420, y: 10 }, width: 360, height: 400, group: { expanded: true } },
  ], edges: [] } as any, { jumps: false } as any);
  await frame(); canvasC.setViewport({ x: 0, y: 0, zoom: 0.9 }); await frame();
  const moved = ['inner', 'child', 'grandchild']; const history = createWorkflowHistory(canvasC.graphState);
  const before = rects(c, moved); const snapBefore = JSON.stringify(canvasC.getSnapshot());
  history.begin(); out.reparent = changeWorkflowParent(canvasC.graphState as any, 'inner', 'target'); out.historyCommit = history.commit(); await frame();
  const after = rects(c, moved); out.parentAfter = canvasC.getSnapshot().nodes.find(n => n.id === 'inner')!.parentId;
  out.anchorAfterReparent = JSON.stringify(before) === JSON.stringify(after);
  out.undo = history.undo(() => 'accept'); await frame();
  out.anchorAfterUndo = JSON.stringify(rects(c, moved)) === JSON.stringify(before); out.snapshotAfterUndo = JSON.stringify(canvasC.getSnapshot()) === snapBefore;
  out.redo = history.redo(() => 'accept'); await frame();
  out.anchorAfterRedo = JSON.stringify(rects(c, moved)) === JSON.stringify(before); out.parentAfterRedo = canvasC.getSnapshot().nodes.find(n => n.id === 'inner')!.parentId;
  out.sample = { before, after };
  history.dispose(); canvasC.destroy();
  document.querySelector('#result')!.textContent = JSON.stringify(out);
})().catch(error => { document.querySelector('#result')!.textContent = JSON.stringify({ error: String(error?.stack ?? error) }); });
