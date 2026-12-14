// F01 host visibility transitions: a canvas mounted inside a hidden host, and a visible canvas whose host is hidden and
// revealed, for `display:none`, the `hidden` attribute and `content-visibility:hidden`. Source rule
// (workflow-canvas/src/vue/navigation.ts:107-124, 410-416): a pending fit waits while `checkVisibility()` is false or
// the viewport has no size and runs once the canvas is shown; nothing else moves the viewport on hide or reveal.
import { createWorkflowCanvas } from '../src/canvas.js';
type Canvas = ReturnType<typeof createWorkflowCanvas>;
type Method = 'display' | 'hidden' | 'content-visibility';
const page = document.querySelector<HTMLElement>('#host')!;
const graph = () => ({
  nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 120, height: 60 },
    { id: 'b', label: 'B', position: { x: 600, y: 300 }, width: 120, height: 60 },
  ],
  edges: [{ id: 'ab', source: 'a', target: 'b' }],
});
let canvases: Canvas[] = []; let wraps: HTMLElement[] = [];
let log: string[] = []; let errors: string[] = [];
const hide = (wrap: HTMLElement, method: Method) => {
  if (method === 'display') wrap.style.display = 'none';
  else if (method === 'hidden') wrap.hidden = true;
  else wrap.style.contentVisibility = 'hidden';
};
const show = (wrap: HTMLElement, method: Method) => {
  if (method === 'display') wrap.style.display = '';
  else if (method === 'hidden') wrap.hidden = false;
  else wrap.style.contentVisibility = '';
};
const mount = (controlled: boolean, label: string) => {
  // The wrap keeps a definite size so content-visibility:hidden (size containment of contents only) keeps a box.
  const wrap = document.createElement('div'); wrap.style.cssText = 'width:640px;height:400px;position:relative';
  const host = document.createElement('div'); host.style.cssText = 'width:640px;height:400px';
  wrap.append(host); page.append(wrap); wraps.push(wrap);
  return { wrap, host, create: () => {
    const canvas = createWorkflowCanvas(host, graph(), { controlled: { nodes: controlled }, jumps: false, minimap: { autoHide: true }, diagnostics: { visibleZeroViewport: true } });
    if (controlled) canvas.graphState.subscribeProposals((event) => {
      if (event.collection !== 'nodes') return;
      const snap = canvas.graphState.getSnapshot();
      const nodes = snap.nodes.map((node) => ({ ...node }));
      for (const change of event.changes) {
        const node = 'id' in change ? nodes.find((n) => n.id === change.id) : undefined; if (!node) continue;
        if (change.type === 'position') node.position = { ...change.position };
        else if (change.type === 'select') node.selected = change.selected;
        else if (change.type === 'update') Object.assign(node, change.patch);
      }
      canvas.graphState.sync({ ...snap, nodes });
    });
    canvas.on('viewportChange', (v) => log.push(`${label}:viewportChange:${v.x.toFixed(2)},${v.y.toFixed(2)},${v.zoom.toFixed(4)}`));
    canvas.on('error', (e) => errors.push(`${label}:${e.diagnostic.code}`));
    canvas.on('nodesInitialized', () => log.push(`${label}:nodesInitialized`));
    canvases.push(canvas); return canvas;
  } };
};
const frames = (n = 3) => new Promise<void>((resolve) => { const step = (left: number) => left ? requestAnimationFrame(() => step(left - 1)) : resolve(); step(n); });
const read = (canvas: Canvas, host: HTMLElement) => {
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  const box = root.getBoundingClientRect();
  const rect = (id: string) => { const r = host.querySelector<HTMLElement>(`[data-node-id="${id}"]`)!.getBoundingClientRect(); return { x: +(r.x - box.x).toFixed(2), y: +(r.y - box.y).toFixed(2), w: +r.width.toFixed(2), h: +r.height.toFixed(2) }; };
  const path = host.querySelector<SVGPathElement>('path[data-edge-id="ab"]');
  let edge: { x: number; y: number; w: number; h: number } | null = null;
  if (path) { const r = path.getBoundingClientRect(); edge = { x: +(r.x - box.x).toFixed(2), y: +(r.y - box.y).toFixed(2), w: +r.width.toFixed(2), h: +r.height.toFixed(2) }; }
  const v = canvas.getViewport();
  return { viewport: { x: +v.x.toFixed(3), y: +v.y.toFixed(3), zoom: +v.zoom.toFixed(5) }, a: rect('a'), b: rect('b'), edge, pane: { w: root.clientWidth, h: root.clientHeight }, visible: root.checkVisibility() };
};
Object.assign(window, { fixture: {
  reset() { for (const c of canvases) c.destroy(); for (const w of wraps) w.remove(); canvases = []; wraps = []; log = []; errors = []; },
  async reference(controlled: boolean, width = 640) {
    const m = mount(controlled, 'ref'); m.wrap.style.width = m.host.style.width = `${width}px`; const canvas = m.create(); await frames(4); return read(canvas, m.host);
  },
  // Mount while hidden, resize the host while still hidden, then reveal: the pending fit must use the size at reveal.
  async mountHiddenResize(method: Method, controlled: boolean) {
    const m = mount(controlled, 'hid'); hide(m.wrap, method); const canvas = m.create(); await frames(3);
    m.wrap.style.width = '500px'; m.host.style.width = '500px'; await frames(3);
    show(m.wrap, method); await frames(6);
    return { shown: read(canvas, m.host), log: [...log], errors: [...errors] };
  },
  // Mount while hidden, then reveal: the initial fit must wait and apply after reveal.
  async mountHidden(method: Method, controlled: boolean) {
    const m = mount(controlled, 'hid'); hide(m.wrap, method); const canvas = m.create(); await frames(4);
    const hidden = { viewport: canvas.getViewport(), log: [...log] };
    show(m.wrap, method); await frames(6);
    return { hidden, shown: read(canvas, m.host), log: [...log], errors: [...errors] };
  },
  // Visible, fitted, then the host moves the viewport; hide, resize the host while hidden, reveal.
  async toggle(method: Method, controlled: boolean, resize: boolean) {
    const m = mount(controlled, 'tog'); const canvas = m.create(); await frames(4);
    canvas.setViewport({ x: 13, y: 17, zoom: 0.75 }); await frames(2);
    const before = read(canvas, m.host); log = [];
    hide(m.wrap, method); await frames(3);
    const whileHidden = { viewport: canvas.getViewport(), visible: m.host.querySelector<HTMLElement>('.graphkit-canvas')!.checkVisibility() };
    if (resize) { m.wrap.style.width = '500px'; m.host.style.width = '500px'; await frames(2); }
    show(m.wrap, method); await frames(6);
    return { before, whileHidden, after: read(canvas, m.host), log: [...log], errors: [...errors] };
  },
} });
document.querySelector('#result')!.textContent = 'ready';
