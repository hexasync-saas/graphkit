// F15: one ordered trace of every canvas event across pointer, wheel, keyboard and host origins, managed and controlled.
import { createWorkflowCanvas } from '../src/canvas.js';
type Canvas = ReturnType<typeof createWorkflowCanvas>;
const page = document.querySelector<HTMLElement>('#host')!;
let canvas: Canvas | undefined; let shell: HTMLElement | undefined; let trace: string[] = [];
const POINTER = ['nodeClick', 'nodeDoubleClick', 'nodeContextMenu', 'nodeMouseEnter', 'nodeMouseMove', 'nodeMouseLeave', 'edgeClick', 'edgeDoubleClick', 'edgeContextMenu', 'edgeMouseEnter', 'edgeMouseMove', 'edgeMouseLeave', 'paneClick', 'paneContextMenu', 'paneScroll', 'paneMouseEnter', 'paneMouseMove', 'paneMouseLeave'] as const;
const origin = (e: Event | null | undefined) => !e ? 'host' : e.type.startsWith('wheel') ? 'wheel' : e.type.startsWith('key') ? 'key' : 'pointer';
const init = (controlled: boolean) => {
  canvas?.destroy(); shell?.remove(); trace = [];
  shell = document.createElement('div'); shell.style.cssText = 'width:700px;height:450px'; page.append(shell);
  canvas = createWorkflowCanvas(shell, { nodes: [{ id: 'a', label: 'A', position: { x: 60, y: 60 }, width: 120, height: 60 }, { id: 'b', label: 'B', position: { x: 400, y: 260 }, width: 120, height: 60 }], edges: [{ id: 'ab', source: 'a', target: 'b' }] }, { jumps: false, controlled: { nodes: controlled }, minimap: { autoHide: true } });
  const c = canvas;
  if (controlled) c.graphState.subscribeProposals((event) => { trace.push(`proposal:${event.collection}:${event.changes.map(ch => ch.type).join('+')}`); if (event.collection !== 'nodes') return; const snap = c.graphState.getSnapshot(); const nodes = snap.nodes.map(n => ({ ...n })); for (const ch of event.changes) { const n = 'id' in ch ? nodes.find(m => m.id === ch.id) : undefined; if (!n) continue; if (ch.type === 'position') n.position = { ...ch.position }; else if (ch.type === 'select') n.selected = ch.selected; else if (ch.type === 'update') Object.assign(n, ch.patch); } c.graphState.sync({ ...snap, nodes }); });
  c.setViewport({ x: 0, y: 0, zoom: 1 });
  for (const type of POINTER) c.on(type, (e) => { if (!type.endsWith('Move')) trace.push(`${type}:${origin(e.nativeEvent)}`); });
  c.on('selectionChange', (id) => trace.push(`selectionChange:${id}`));
  c.on('viewport', (e) => trace.push(`viewport.${e.type}#${e.session}:${origin(e.nativeEvent)}`));
  c.on('viewportChange', () => trace.push('viewportChange'));
  c.on('move', (e) => trace.push(`move.${e.type}`));
  c.on('command', (e) => trace.push(`command:${e.action}`));
};
const root = () => shell!.querySelector<HTMLElement>('.graphkit-canvas')!;
Object.assign(window, { fixture: {
  init,
  point(id: string) { const el = id === 'pane' ? root() : shell!.querySelector<HTMLElement>(`[data-node-id="${id}"]`)!; const r = el.getBoundingClientRect(); return id === 'pane' ? { x: r.x + r.width - 60, y: r.y + 30 } : { x: r.x + r.width / 2, y: r.y + r.height / 2 }; },
  mark(label: string) { trace.push(`--${label}`); },
  focusRoot() { root().focus(); },
  hostViewport() { trace.push('--host'); canvas!.setViewport({ x: 30, y: 20, zoom: 1 }); },
  hostSelect() { const g = canvas!.getSnapshot(); canvas!.setGraph({ ...g, nodes: g.nodes.map(n => ({ ...n, selected: n.id === 'b' })) }); },
  read() { return [...trace]; },
} });
document.querySelector('#result')!.textContent = 'ready';
