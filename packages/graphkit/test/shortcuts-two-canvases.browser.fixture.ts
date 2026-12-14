// F16: two active canvases on one page. Source rule (workflow-canvas/src/vue/navigation.ts:266-274 `isActiveCanvas`,
// keys.ts:417-453): the focused canvas gets the keys; with focus in no canvas, the canvas under the pointer gets them.
import { createWorkflowCanvas } from '../src/canvas.js';
type Canvas = ReturnType<typeof createWorkflowCanvas>;
const page = document.querySelector<HTMLElement>('#host')!;
let canvases: Record<string, Canvas> = {}; let shells: HTMLElement[] = []; let log: string[] = [];
const outside = document.createElement('button'); outside.textContent = 'Outside'; document.body.prepend(outside);
const init = (controlled: boolean) => {
  for (const c of Object.values(canvases)) c.destroy(); for (const s of shells) s.remove(); canvases = {}; shells = []; log = [];
  page.style.cssText = 'display:flex;gap:40px;padding:20px';
  for (const name of ['A', 'B']) {
    const shell = document.createElement('div'); shell.style.cssText = 'width:500px;height:400px'; shell.dataset.canvas = name; page.append(shell); shells.push(shell);
    const canvas = createWorkflowCanvas(shell, { nodes: [{ id: `${name}1`, label: `${name}1`, position: { x: 40, y: 40 }, width: 100, height: 60 }, { id: `${name}2`, label: `${name}2`, position: { x: 240, y: 200 }, width: 100, height: 60 }], edges: [] }, { jumps: false, controlled: { nodes: controlled } });
    if (controlled) canvas.graphState.subscribeProposals((event) => { if (event.collection !== 'nodes') return; const snap = canvas.graphState.getSnapshot(); const nodes = snap.nodes.map(n => ({ ...n })); for (const ch of event.changes) { const n = 'id' in ch ? nodes.find(m => m.id === ch.id) : undefined; if (!n) continue; if (ch.type === 'position') n.position = { ...ch.position }; else if (ch.type === 'select') n.selected = ch.selected; else if (ch.type === 'update') Object.assign(n, ch.patch); } canvas.graphState.sync({ ...snap, nodes }); });
    canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    canvas.on('command', (cmd) => log.push(`${name}:command:${cmd.action}`));
    canvas.on('viewportChange', (v) => log.push(`${name}:zoom:${v.zoom.toFixed(3)}`));
    canvases[name] = canvas;
  }
};
const root = (name: string) => shells.find(s => s.dataset.canvas === name)!.querySelector<HTMLElement>('.graphkit-canvas')!;
Object.assign(window, { fixture: {
  init,
  focus(name: string | null) { if (name) root(name).focus(); else { outside.focus(); outside.blur(); } return document.activeElement === document.body || !!name; },
  focusNode(name: string) { root(name).querySelector<HTMLElement>(`[data-node-id="${name}1"]`)!.focus(); },
  rect(name: string) { const r = root(name).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; },
  read() { return { zoom: Object.fromEntries(Object.entries(canvases).map(([k, c]) => [k, +c.getViewport().zoom.toFixed(3)])), active: document.activeElement?.closest('[data-canvas]')?.getAttribute('data-canvas') ?? (document.activeElement === document.body ? 'body' : document.activeElement?.tagName), dialogs: Object.fromEntries(shells.map(s => [s.dataset.canvas, [...s.querySelectorAll<HTMLElement>('[role=dialog]')].some(d => d.checkVisibility())])), log: [...log] }; },
  clear() { log = []; },
} });
document.querySelector('#result')!.textContent = 'ready';
