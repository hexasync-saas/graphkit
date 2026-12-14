import { createWorkflowCanvas, type WorkflowCanvasNode } from '../src/canvas.js';
// F25: a real canvas group flip (auto relayout, built-in layered adapter) whose
// expanded frame covers an outside pinned node. Modes: ?nested, ?controlled.
const host = document.querySelector<HTMLElement>('#host')!;
const nested = location.search.includes('nested'); const controlled = location.search.includes('controlled');
const errors: string[] = []; const outcomes: string[] = [];
const top: WorkflowCanvasNode[] = [
  { id: 'g', label: 'Group', position: { x: 40, y: 40 }, group: { expanded: false } },
  { id: 'a', label: 'A', parentId: 'g', position: { x: 20, y: 60 }, width: 120, height: 50 },
  { id: 'b', label: 'B', parentId: 'g', position: { x: 20, y: 150 }, width: 120, height: 50 },
  { id: 'c', label: 'C', parentId: 'g', position: { x: 200, y: 60 }, width: 120, height: 50 },
  { id: 'outside', label: 'Outside', position: { x: 150, y: 110 }, width: 100, height: 50 },
  { id: 'far', label: 'Far', position: { x: 40, y: 700 }, width: 100, height: 50 },
];
const deep: WorkflowCanvasNode[] = [
  { id: 'root', label: 'Root', position: { x: 40, y: 40 }, width: 300, height: 160, group: { expanded: true } },
  { id: 'inner', label: 'Inner', parentId: 'root', position: { x: 16, y: 56 }, group: { expanded: false } },
  { id: 'x', label: 'X', parentId: 'inner', position: { x: 20, y: 60 }, width: 120, height: 50 },
  { id: 'y', label: 'Y', parentId: 'inner', position: { x: 20, y: 150 }, width: 120, height: 50 },
  { id: 'z', label: 'Z', parentId: 'inner', position: { x: 200, y: 60 }, width: 120, height: 50 },
  { id: 'sib', label: 'Sibling', position: { x: 120, y: 230 }, width: 100, height: 50 },
  { id: 'far', label: 'Far', position: { x: 40, y: 900 }, width: 100, height: 50 },
];
void document.fonts.ready.then(() => {
  const canvas = createWorkflowCanvas(host, { nodes: nested ? deep : top, edges: [] }, { autoRelayout: true, jumps: false, controlled: { nodes: controlled }, viewerActions: { onLayoutOutcome: (x: string) => outcomes.push(x), onError: (e: unknown) => errors.push(String(e)) } } as any);
  canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  canvas.graphState.subscribeProposals(event => { if (!controlled || event.collection !== 'nodes') return; const graph = canvas.getSnapshot(); for (const change of event.changes) if (change.type === 'update') Object.assign(graph.nodes.find(node => node.id === change.id)!, (change as any).patch); canvas.graphState.sync(graph); });
  const bounds = (id: string) => { const b = canvas.getNodeAbsoluteBounds(id); return b ? { x: b.x, y: b.y, width: b.width, height: b.height } : null; };
  const dom = (id: string) => { const e = host.querySelector<HTMLElement>(`[data-node-id="${id}"]`); if (!e) return null; const r = e.getBoundingClientRect(), h = host.getBoundingClientRect(); const v = canvas.getViewport(); return { x: (r.x - h.x - v.x) / v.zoom, y: (r.y - h.y - v.y) / v.zoom, width: r.width / v.zoom, height: r.height / v.zoom }; };
  const ids = nested ? ['root', 'inner', 'sib', 'far'] : ['g', 'outside', 'far'];
  Object.assign(window, { fixture: {
    sample() { const snap = canvas.getSnapshot(); return { errors: [...errors], outcomes: [...outcomes], expanded: snap.nodes.find(n => n.id === (nested ? 'inner' : 'g'))!.group!.expanded, bounds: Object.fromEntries(ids.map(id => [id, bounds(id)])), dom: Object.fromEntries(ids.map(id => [id, dom(id)])), positions: Object.fromEntries(snap.nodes.map(n => [n.id, n.position])) }; },
    place(id: string, x: number, y: number) { canvas.graphState.updateNode(id, { position: { x, y } }); return true; },
    header() { const v = canvas.getViewport(), h = host.getBoundingClientRect(); const r = host.querySelector<HTMLElement>(`[data-node-id="${nested ? 'inner' : 'g'}"] [data-workflow-group-header]`)!.getBoundingClientRect(); return { x: (r.x - h.x - v.x) / v.zoom, y: (r.y - h.y - v.y) / v.zoom }; },
    flip() { const id = nested ? 'inner' : 'g'; const expanded = canvas.getSnapshot().nodes.find(n => n.id === id)!.group!.expanded; canvas.graphState.updateNode(id, { group: { expanded: !expanded } }); return true; },
  } });
  (document.querySelector('#result') as HTMLElement).textContent = 'ready';
});
