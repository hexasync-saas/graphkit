import { createWorkflowCanvas } from '../src/canvas.js';
// Story 6.3 F37 (ledger L248): multi-handle and nested layered layout through the integrated dock "Auto layout"
// in a real browser. Source workflow-canvas 1374069 ELK layout has no ports (core/layout/layout.ts), so handle order
// is a vanilla extension (layout-layered.ts:384-388); the shared rules are hierarchy, containment and no overlap.
const host = document.querySelector<HTMLElement>('#host')!; host.style.cssText = 'width:1200px;height:800px;position:relative';
const outcomes: string[] = []; const errors: string[] = []; let proposals = 0;
// CONTROLLED=1 (?mode=controlled): the host owns nodes and applies every proposed update itself via graphState.sync.
const controlled = new URLSearchParams(location.search).get('mode') === 'controlled';
const nodes: any[] = [
  { id: 'a', label: 'A', position: { x: 600, y: 600 }, width: 120, height: 90, handles: [
    { id: 'west', kind: 'source', side: 'bottom', position: { x: 12, y: 90 } }, { id: 'mid', kind: 'source', side: 'bottom', position: { x: 60, y: 90 } }, { id: 'east', kind: 'source', side: 'bottom', position: { x: 108, y: 90 } }, { id: 'in', kind: 'target', side: 'left' }] },
  { id: 't1', label: 'T1', position: { x: 10, y: 10 }, width: 100, height: 50 },
  { id: 't2', label: 'T2', position: { x: 10, y: 400 }, width: 100, height: 50 },
  { id: 't3', label: 'T3', position: { x: 300, y: 200 }, width: 100, height: 50 },
  { id: 'g', label: 'Group', position: { x: 50, y: 50 }, width: 200, height: 150, group: { expanded: true } },
  { id: 'c1', label: 'C1', parentId: 'g', position: { x: 10, y: 40 }, width: 90, height: 40 },
  { id: 'c2', label: 'C2', parentId: 'g', position: { x: 10, y: 40 }, width: 90, height: 40 },
  { id: 'c3', label: 'C3', parentId: 'g', position: { x: 10, y: 40 }, width: 90, height: 40 },
  { id: 'g2', label: 'Inner', parentId: 'g', position: { x: 20, y: 60 }, width: 160, height: 120, group: { expanded: true } },
  { id: 'd1', label: 'D1', parentId: 'g2', position: { x: 5, y: 40 }, width: 70, height: 36 },
  { id: 'd2', label: 'D2', parentId: 'g2', position: { x: 5, y: 40 }, width: 70, height: 36 },
];
// Declared so that edge order disagrees with handle order: the east-most handle's edge comes first.
const edges: any[] = [
  { id: 'east-t1', source: 'a', sourceHandle: 'east', target: 't1' }, { id: 'mid-t3', source: 'a', sourceHandle: 'mid', target: 't3' }, { id: 'west-t2', source: 'a', sourceHandle: 'west', target: 't2' },
  { id: 'c1c2', source: 'c1', target: 'c2' }, { id: 'c2c3', source: 'c2', target: 'c3' }, { id: 'c1g2', source: 'c1', target: 'g2' }, { id: 'd1d2', source: 'd1', target: 'd2' },
  { id: 'gA', source: 'c3', target: 'a', targetHandle: 'in' },
];
const canvas = createWorkflowCanvas(host, { nodes, edges }, { ...(controlled ? { controlled: { nodes: true } } : {}), viewerActions: { onError: (e: unknown) => errors.push(String(e)), onLayoutOutcome: (o: string) => outcomes.push(o) }, jumps: false } as never);
if (controlled) canvas.graphState.subscribeProposals((event: any) => {
  if (event.collection !== 'nodes' || !event.changes.some((c: any) => c.type === 'update')) return; proposals++;
  const snap = canvas.graphState.getSnapshot(); for (const change of event.changes) if (change.type === 'update') Object.assign(snap.nodes.find((n: any) => n.id === change.id)!, change.patch);
  canvas.graphState.sync(snap);
});
const frames = () => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
Object.assign(window, { fixture: {
  frames,
  point() { const r = host.querySelector<HTMLElement>('button[title="Auto layout"]')!.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; },
  sample() {
    const zoom = canvas.getViewport().zoom; const rootRect = host.querySelector<HTMLElement>('.graphkit-canvas')!.getBoundingClientRect(); const vp = canvas.getViewport();
    const out: Record<string, any> = {};
    for (const n of nodes) {
      const b = canvas.getNodeAbsoluteBounds(n.id)!; const el = host.querySelector<HTMLElement>(`[data-node-id="${n.id}"]`)!; const r = el.getBoundingClientRect();
      const header = el.querySelector<HTMLElement>('[data-workflow-group-header]'); const headerBottom = header ? b.y + (header.getBoundingClientRect().bottom - r.top) / zoom : undefined;
      out[n.id] = { bounds: b, parent: canvas.graphState.getNode(n.id)?.parentId ?? null, dom: { x: (r.left - rootRect.left - vp.x) / zoom, y: (r.top - rootRect.top - vp.y) / zoom, width: r.width / zoom, height: r.height / zoom }, headerBottom };
    }
    const handleCenters: Record<string, { x: number; y: number }> = {};
    for (const h of host.querySelectorAll<HTMLElement>('[data-node-id="a"] [data-handle-id]')) { const r = h.getBoundingClientRect(); handleCenters[h.dataset.handleId!] = { x: (r.left + r.width / 2 - rootRect.left - vp.x) / zoom, y: (r.top + r.height / 2 - rootRect.top - vp.y) / zoom }; }
    const routes: Record<string, any> = {}; for (const e of edges) { const route = canvas.getEdgeRoute(e.id); routes[e.id] = route ? { source: route.source, target: route.target } : null; }
    return { controlled, proposals, errors: [...errors], outcomes: [...outcomes], nodes: out, handleCenters, routes };
  },
  destroy() { canvas.destroy(); } } });
document.querySelector('#result')!.textContent = 'ready';
