import { changeWorkflowParent, createWorkflowCanvas, createWorkflowHistory } from '../src/index.js';
// F36 browser evidence: reparent variants (collapsed subtree, resize in the same transaction, controlled viewport), each with undo and redo.
const host = document.querySelector<HTMLElement>('#host')!;
const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
const rects = (ids: string[]) => Object.fromEntries(ids.map(id => { const r = host.querySelector<HTMLElement>(`[data-node-id="${id}"]`)?.getBoundingClientRect(); return [id, r ? [r.x, r.y, r.width, r.height].map(v => Math.round(v * 100) / 100) : null]; }));
const graph = (collapsed: boolean) => ({ nodes: [
  { id: 'outer', label: 'Outer', position: { x: 20, y: 20 }, width: 360, height: 300, group: { expanded: true } },
  { id: 'inner', label: 'Inner', parentId: 'outer', position: { x: 20, y: 50 }, width: 300, height: 220, group: { expanded: !collapsed } },
  { id: 'child', label: 'Child', parentId: 'inner', position: { x: 20, y: 50 }, width: 120, height: 50 },
  { id: 'target', label: 'Target', position: { x: 420, y: 10 }, width: 360, height: 400, group: { expanded: true } },
], edges: [] });
(window as any).done = (async () => {
  try {
    await document.fonts.ready;
    const mode = new URLSearchParams(location.search).get('mode')!;
    let accepted = 0, proposals = 0;
    const canvas = createWorkflowCanvas(host, graph(mode === 'collapse') as any, { jumps: false, ...(mode === 'controlled' ? { navigation: { controlled: true, request: (_v: any, ctx: any) => { proposals++; ((window as any).ctx ??= []).push(JSON.stringify(ctx)); return 'reject'; } } } : {}) } as any);
    await frame(); canvas.setViewport({ x: 7, y: 11, zoom: 0.9 }); await frame();
    const vp0 = JSON.stringify(canvas.getViewport()); const proposalsAtStart = proposals;
    const watched = mode === 'collapse' ? ['inner'] : ['inner', 'child'];
    const before = rects(watched); const targetBefore = rects(['target']); const authored = () => JSON.stringify({ ...canvas.getSnapshot(), nodes: canvas.getSnapshot().nodes.map(({ measured: _m, ...n }: any) => n) }); const snapBefore = authored();
    const childHiddenBefore = !host.querySelector('[data-node-id="child"]') || getComputedStyle(host.querySelector('[data-node-id="child"]')!).display === 'none';
    const history = createWorkflowHistory(canvas.graphState as any, { measurementSource: canvas.measurementSource });
    history.begin();
    if (mode === 'resize') canvas.graphState.updateNode('target', { width: 420, height: 460 } as any);
    const reparent = changeWorkflowParent(canvas.graphState as any, 'inner', 'target');
    const commit = history.commit(); await frame();
    const out: any = { mode, reparent, commit, before, after: rects(watched), parentAfter: canvas.getSnapshot().nodes.find(n => n.id === 'inner')!.parentId, vpAfter: JSON.stringify(canvas.getViewport()) === vp0, targetAfter: rects(['target']), childHiddenBefore };
    out.childHiddenAfter = !host.querySelector('[data-node-id="child"]') || getComputedStyle(host.querySelector('[data-node-id="child"]')!).display === 'none';
    out.expandedAfter = (canvas.getSnapshot().nodes.find(n => n.id === 'inner') as any).group?.expanded;
    out.undo = history.undo(() => 'accept'); await frame();
    out.afterUndo = rects(watched); out.snapshotAfterUndo = authored() === snapBefore; /* runtime `measured` excluded; authored graph must match exactly */ out.targetAfterUndo = rects(['target']); out.vpAfterUndo = JSON.stringify(canvas.getViewport()) === vp0;
    out.redo = history.redo(() => 'accept'); await frame();
    out.afterRedo = rects(watched); out.parentAfterRedo = canvas.getSnapshot().nodes.find(n => n.id === 'inner')!.parentId; out.targetAfterRedo = rects(['target']); out.vpAfterRedo = JSON.stringify(canvas.getViewport()) === vp0;
    out.proposals = proposals - proposalsAtStart; out.ctx = (window as any).ctx; out.accepted = accepted; out.targetBefore = targetBefore;
    history.dispose(); canvas.destroy();
    return JSON.stringify(out);
  } catch (error: any) { return JSON.stringify({ error: String(error?.stack ?? error) }); }
})();
