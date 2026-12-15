// F11: the selection overlay of a canvas nested inside an outer canvas node, under forced colors, and its keys
// (arrows, Shift+arrows, ContextMenu) — the inner canvas owns them; the outer canvas's graph, selection and viewport
// are untouched. Light DOM and open shadow root; managed and controlled inner nodes.
import { createWorkflowCanvas } from '../src/canvas.js';
type Canvas = ReturnType<typeof createWorkflowCanvas>;
const page = document.querySelector<HTMLElement>('#host')!;
let outer: Canvas | undefined; let inner: Canvas | undefined; let shell: HTMLElement | undefined; let tree: Document | ShadowRoot = document;
let log: string[] = []; let mountEl: HTMLElement | undefined;
const acceptProposals = (canvas: Canvas) => canvas.graphState.subscribeProposals((event) => {
  if (event.collection !== 'nodes') return;
  const snap = canvas.graphState.getSnapshot(); const nodes = snap.nodes.map((n) => ({ ...n }));
  for (const change of event.changes) {
    const node = 'id' in change ? nodes.find((n) => n.id === change.id) : undefined; if (!node) continue;
    if (change.type === 'position') node.position = { ...change.position };
    else if (change.type === 'select') node.selected = change.selected;
    else if (change.type === 'update') Object.assign(node, change.patch);
  }
  canvas.graphState.sync({ ...snap, nodes });
});
const init = (mode: 'light' | 'open', controlled: boolean) => {
  inner?.destroy(); outer?.destroy(); shell?.remove(); log = [];
  shell = document.createElement('div'); shell.style.cssText = 'width:900px;height:600px'; page.append(shell);
  outer = createWorkflowCanvas(shell, { nodes: [{ id: 'frame', label: 'Frame', position: { x: 40, y: 40 }, width: 520, height: 360 }, { id: 'o2', label: 'O2', position: { x: 640, y: 40 }, width: 100, height: 60 }], edges: [] }, { jumps: false, controlled: { nodes: controlled } });
  if (controlled) acceptProposals(outer);
  outer.setViewport({ x: 0, y: 0, zoom: 1 });
  const frame = shell.querySelector<HTMLElement>('[data-node-id="frame"]')!;
  const holder = document.createElement('div'); holder.style.cssText = 'position:absolute;left:10px;top:10px;width:500px;height:340px'; frame.append(holder);
  tree = mode === 'light' ? document : holder.attachShadow({ mode: 'open' });
  const mount = document.createElement('div'); mountEl = mount; mount.style.cssText = 'width:500px;height:340px';
  (mode === 'light' ? holder : tree).append(mount);
  inner = createWorkflowCanvas(mount, { nodes: [{ id: 'a', label: 'A', position: { x: 40, y: 60 }, width: 100, height: 60 }, { id: 'b', label: 'B', position: { x: 220, y: 60 }, width: 100, height: 60 }], edges: [] }, { jumps: false, controlled: { nodes: controlled }, gesture: { selectionOnDrag: true, panOnDrag: false, selectionMode: 'partial' }, minimap: { autoHide: true } });
  if (controlled) acceptProposals(inner);
  inner.setViewport({ x: 0, y: 0, zoom: 1 });
  for (const [name, c] of [['outer', outer], ['inner', inner]] as const) {
    c.on('selectionChange', (id) => log.push(`${name}:selectionChange:${id}`));
    c.on('selectionContextMenu', () => log.push(`${name}:selectionContextMenu`));
    c.on('viewportChange', () => log.push(`${name}:viewportChange`));
  }
};
// Scoped to the inner mount: in light DOM a document query would find the outer canvas first.
const q = (sel: string) => sel === '.graphkit-canvas' ? mountEl!.querySelector<HTMLElement>(sel) : mountEl!.querySelector<HTMLElement>(sel);
const style = (el: Element | null) => { if (!el) return null; const s = getComputedStyle(el); return { outlineStyle: s.outlineStyle, outlineWidth: s.outlineWidth, outlineColor: s.outlineColor, borderStyle: s.borderTopStyle, borderWidth: s.borderTopWidth, borderColor: s.borderTopColor }; };
Object.assign(window, { fixture: {
  init,
  rect(which: 'inner' | 'outer', id: string) { const el = which === 'inner' ? q(`[data-node-id="${id}"]`) : shell!.querySelector<HTMLElement>(`[data-node-id="${id}"]`); const r = el!.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; },
  innerRoot() { const r = q('.graphkit-canvas')!.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; },
  read() {
    const overlay = q('[data-selection-overlay]');
    const active = tree === document ? document.activeElement : (tree as ShadowRoot).activeElement;
    return {
      inner: inner!.getSnapshot().nodes.map((n) => ({ id: n.id, selected: !!n.selected, x: n.position.x, y: n.position.y })),
      outer: outer!.getSnapshot().nodes.map((n) => ({ id: n.id, selected: !!n.selected, x: n.position.x, y: n.position.y })),
      outerViewport: outer!.getViewport(), innerViewport: inner!.getViewport(),
      overlay: !!overlay, overlayFocused: !!overlay && active === overlay,
      overlayStyle: style(overlay), a: style(q('[data-workflow-scene] > [data-node-id="a"]')), b: style(q('[data-workflow-scene] > [data-node-id="b"]')),
      frame: style(shell!.querySelector('[data-node-id="frame"]')), log: [...log],
    };
  },
  focusOverlay() { q('[data-selection-overlay]')?.focus(); },
  destroy() { inner?.destroy(); outer?.destroy(); shell?.remove(); },
} });
document.querySelector('#result')!.textContent = 'ready';
