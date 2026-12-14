import { createWorkflowCanvas } from '../src/canvas.js';
// F26 browser evidence: a routed edge re-routes when an obstacle node moves, resizes, is added or is removed.
// Semantic check: the rendered path (SVG geometry in graph space) clears every current non-endpoint box,
// and when no box blocks the straight corridor, the route equals the unobstructed baseline.
const host = document.querySelector<HTMLElement>('#host')!;
const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
const controlled = new URLSearchParams(location.search).has('controlled');
const base = { nodes: [
  { id: 'a', label: 'A', position: { x: 20, y: 200 }, width: 80, height: 40 },
  { id: 'b', label: 'B', position: { x: 620, y: 200 }, width: 80, height: 40 },
  { id: 'o', label: 'O', position: { x: 320, y: 180 }, width: 60, height: 80 },
], edges: [{ id: 'e', source: 'a', target: 'b' }] };
(window as any).done = (async () => {
  try {
    await document.fonts.ready;
    const canvas = createWorkflowCanvas(host, base as any, { jumps: false, ...(controlled ? { controlled: { nodes: true } } : {}) } as any);
    if (controlled) canvas.graphState.subscribeProposals(() => {});
    canvas.setViewport({ x: 0, y: 0, zoom: 1 }); await frame(); await frame();
    const mutate = async (fn: (nodes: any[]) => any[]) => { const g = canvas.getSnapshot(); canvas.setGraph({ ...g, nodes: fn(g.nodes as any[]) } as any); await frame(); await frame(); };
    const rendered = () => { const el = [...host.querySelectorAll<SVGPathElement>('[data-edge-id="e"]')].find(p => p.tagName === 'path' && p.getAttribute('d')); return el; };
    const sample = () => { const p = rendered()!; const n = Math.ceil(p.getTotalLength()); const pts: [number, number][] = []; for (let i = 0; i <= n; i += 1) { const q = p.getPointAtLength(i); pts.push([q.x, q.y]); } return pts; };
    const blockers = () => (canvas.getSnapshot().nodes as any[]).filter(n => n.id !== 'a' && n.id !== 'b');
    const clears = () => { const pts = sample(); return blockers().every(n => pts.every(([x, y]) => !(x > n.position.x && x < n.position.x + n.width && y > n.position.y && y < n.position.y + n.height))); };
    const state = (tag: string) => ({ tag, route: canvas.getEdgeRoute('e')?.path, d: rendered()?.getAttribute('d'), clears: clears() });
    const out: any[] = [];
    out.push(state('initial-blocked'));
    await mutate(ns => ns.filter(n => n.id !== 'o')); out.push(state('removed'));
    const free = out[1].route;
    await mutate(ns => [...ns, { id: 'o', label: 'O', position: { x: 320, y: 180 }, width: 60, height: 80 }]); out.push(state('added'));
    await mutate(ns => ns.map(n => n.id === 'o' ? { ...n, position: { x: 320, y: 360 } } : n)); out.push(state('moved-away'));
    await mutate(ns => ns.map(n => n.id === 'o' ? { ...n, position: { x: 320, y: 190 } } : n)); out.push(state('moved-back'));
    await mutate(ns => ns.map(n => n.id === 'o' ? { ...n, position: { x: 320, y: 300 }, height: 20 } : n)); out.push(state('shrunk-clear'));
    await mutate(ns => ns.map(n => n.id === 'o' ? { ...n, position: { x: 320, y: 120 }, height: 200 } : n)); out.push(state('resized-blocking'));
    await mutate(ns => ns.map(n => n.id === 'o' ? { ...n, position: { x: 300, y: 20 }, width: 100, height: 300 } : n)); out.push(state('grown-over-detour'));
    canvas.destroy();
    return JSON.stringify({ free, states: out });
  } catch (error: any) { return JSON.stringify({ error: String(error?.stack ?? error) }); }
})();
