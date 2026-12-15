import { createWorkflowCanvas, type WorkflowCanvasNode } from '../src/canvas.js';
// F25 remaining browser evidence: (1) a canvas group flip whose grown frame covers a pinned outside node where the
// source `displace.ts` push picks LEFT (not yet run in a browser: top/right/nested only); (2) collapsing the frame
// again does not move the pushed node back (source: displacement only applies to boxes covered by an expanded anchor).
const host = document.querySelector<HTMLElement>('#host')!;
const controlled = new URLSearchParams(location.search).has('controlled');
const nodes: WorkflowCanvasNode[] = [
  { id: 'g', label: 'Group', position: { x: 300, y: 40 }, group: { expanded: false } },
  { id: 'a', label: 'A', parentId: 'g', position: { x: 20, y: 60 }, width: 120, height: 50 },
  { id: 'b', label: 'B', parentId: 'g', position: { x: 20, y: 150 }, width: 120, height: 50 },
  { id: 'c', label: 'C', parentId: 'g', position: { x: 200, y: 60 }, width: 120, height: 50 },
  { id: 'outside', label: 'Outside', position: { x: 280, y: 160 }, width: 100, height: 50 },
  { id: 'far', label: 'Far', position: { x: 40, y: 700 }, width: 100, height: 50 },
];
let wake: (() => void) | undefined; const errors: string[] = []; const outcomes: string[] = [];
const next = () => new Promise<void>(r => { wake = r; });
const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
(window as any).done = (async () => {
  try {
    await document.fonts.ready;
    let pending = next();
    const canvas = createWorkflowCanvas(host, { nodes, edges: [] }, { autoRelayout: true, jumps: false, controlled: { nodes: controlled }, viewerActions: { onLayoutOutcome: (x: string) => { outcomes.push(x); wake?.(); }, onError: (e: unknown) => { errors.push(String(e)); wake?.(); } } } as any);
    canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    canvas.graphState.subscribeProposals(event => { if (!controlled || event.collection !== 'nodes') return; const graph = canvas.getSnapshot(); for (const change of event.changes) if (change.type === 'update') Object.assign(graph.nodes.find(n => n.id === change.id)!, (change as any).patch); canvas.graphState.sync(graph); });
    const bounds = (id: string) => { const b = canvas.getNodeAbsoluteBounds(id)!; return { x: b.x, y: b.y, width: b.width, height: b.height }; };
    const dom = (id: string) => { const r = host.querySelector<HTMLElement>(`[data-node-id="${id}"]`)!.getBoundingClientRect(), h = host.getBoundingClientRect(); return { x: r.x - h.x, y: r.y - h.y, width: r.width, height: r.height }; };
    await pending; await frame();
    const g0 = (canvas.getSnapshot().nodes.find(n => n.id === 'g') as any); const mounted = { gFields: { width: g0.width, height: g0.height, measured: g0.measured }, g: bounds('g'), domG: dom('g') };
    const flip = async (expanded: boolean) => { const p = next(); canvas.graphState.updateNode('g', { group: { expanded } }); await p; await frame(); await frame(); };
    const place = async (x: number, y: number) => { canvas.graphState.updateNode('outside', { position: { x, y } }); await frame(); await frame(); };
    await place(900, 600); // probe pass: learn the expanded frame with the probe node out of the way
    await flip(true); const probeFrame = bounds('g'); await flip(false); const collapsedAfterProbe = { g: bounds('g'), domG: dom('g') };
    const target = { x: probeFrame.x - 60, y: probeFrame.y + 10 }; await place(target.x, target.y);
    const before = { g: bounds('g'), outside: bounds('outside'), far: bounds('far') };
    await flip(true);
    const expanded = { g: bounds('g'), outside: bounds('outside'), far: bounds('far'), domOutside: dom('outside') };
    await flip(false);
    const gNode = (canvas.getSnapshot().nodes.find(n => n.id === 'g') as any); const collapsed = { gFields: { width: gNode.width, height: gNode.height, style: gNode.style, measured: gNode.measured }, g: bounds('g'), outside: bounds('outside'), far: bounds('far'), domG: dom('g') };
    const viewport = canvas.getViewport();
    canvas.destroy();
    return JSON.stringify({ errors, outcomes, mounted, probeFrame, collapsedAfterProbe, before, expanded, collapsed, viewport });
  } catch (error: any) { return JSON.stringify({ error: String(error?.stack ?? error) }); }
})();
