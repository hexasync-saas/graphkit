import { createWorkflowCanvas, type WorkflowCanvasNode } from '../src/canvas.js';
// F08: nested child resize that expands its parent group, then PNG export of the result.
const host = document.querySelector<HTMLElement>('#host')!; const controlled = location.search.includes('controlled');
const ids = ['G', 'I', 'L', 'O']; const handle = new URLSearchParams(location.search).get('handle') ?? 'se';
void document.fonts.ready.then(() => {
  const nodes: WorkflowCanvasNode[] = [
    { id: 'G', label: 'Outer', position: { x: 50, y: 50 }, width: 400, height: 260, group: { expanded: true } },
    { id: 'I', label: 'Inner', parentId: 'G', position: { x: 30, y: 60 }, width: 200, height: 120, ...(location.search.includes('plain') ? {} : { group: { expanded: true } }), expandParent: !location.search.includes('noexpand'), selected: true, resizable: true, resizeControls: { handles: [handle as 'se'], lines: [] } } as WorkflowCanvasNode,
    { id: 'L', label: 'Leaf', parentId: location.search.includes('plain') ? 'G' : 'I', position: { x: 20, y: 50 }, width: 100, height: 40 },
    { id: 'O', label: 'Outside', position: { x: 620, y: 60 }, width: 100, height: 50 },
  ];
  const canvas = createWorkflowCanvas(host, { nodes, edges: [] }, { jumps: false, controlled: { nodes: controlled } } as any);
  canvas.graphState.subscribeProposals(event => { if (!controlled || event.collection !== 'nodes') return; const graph = canvas.getSnapshot(); for (const change of event.changes) if (change.type === 'update') Object.assign(graph.nodes.find(node => node.id === change.id)!, (change as any).patch); canvas.graphState.sync(graph); });
  canvas.setViewport({ x: 10, y: 10, zoom: 1 });
  const bounds = () => Object.fromEntries(ids.map(id => { const b = canvas.getNodeAbsoluteBounds(id)!; return [id, { x: b.x, y: b.y, width: b.width, height: b.height }]; }));
  const live = () => { const v = canvas.getViewport(), h = host.getBoundingClientRect(); return Object.fromEntries(ids.map(id => { const r = host.querySelector<HTMLElement>(`[data-node-id="${id}"]`)!.getBoundingClientRect(); return [id, { x: (r.x - h.x - v.x) / v.zoom, y: (r.y - h.y - v.y) / v.zoom, width: r.width / v.zoom, height: r.height / v.zoom }]; })); };
  Object.assign(window, { fixture: {
    handle() { const r = host.querySelector<HTMLElement>(`[data-resize-handle=${handle}]`)!.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; },
    sample() { return { bounds: bounds(), live: live(), viewport: canvas.getViewport() }; },
    zoom(z: number) { canvas.setViewport({ x: 10, y: 10, zoom: z }); return true; },
    async exported() {
      (window as any).exportStage = 'svg'; let xml = ''; await canvas.exportPng({ rasterize: async svg => { xml = svg; return new Blob(['x'], { type: 'image/png' }); } } as any);
      const doc = new DOMParser().parseFromString(xml, 'image/svg+xml'); const viewBox = (doc.documentElement.getAttribute('viewBox') ?? '').split(/[ ,]+/).map(Number);
      const stage = document.createElement('div'); stage.style.cssText = 'position:fixed;left:0;top:0;'; document.body.append(stage);
      const svg = document.importNode(doc.documentElement, true) as unknown as SVGSVGElement; stage.append(svg);
      const root = svg.getBoundingClientRect(); const scale = viewBox[2]! / root.width;
      const boxes = Object.fromEntries(ids.map(id => { const e = svg.querySelector(`[data-node-id="${id}"]`); if (!e) return [id, null]; const r = e.getBoundingClientRect(); return [id, { x: viewBox[0]! + (r.x - root.x) * scale, y: viewBox[1]! + (r.y - root.y) * scale, width: r.width * scale, height: r.height * scale }]; }));
      stage.remove();
      (window as any).exportStage = 'png'; const blob = await canvas.exportPng(); (window as any).exportStage = 'bitmap'; const bitmap = await createImageBitmap(blob);
      return { viewBox, boxes, png: { type: blob.type, width: bitmap.width, height: bitmap.height }, svgSize: { width: Number(doc.documentElement.getAttribute('width')), height: Number(doc.documentElement.getAttribute('height')) } };
    },
  } });
  (document.querySelector('#result') as HTMLElement).textContent = 'ready';
});
