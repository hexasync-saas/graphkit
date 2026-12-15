// D9 extra (Story 6.3 F14): three gestures the base D9 fixture does not cover, each under no transform
// (reference), rotate(15deg), scale(1.5) and a nested scale x rotate.
//   (a) connection auto-pan near the pane edge; (b) group header/toggle offset from the group frame;
//   (c) node drag, pane pan, connection and wheel inside an `overflow:auto` card marked `nowheel`
//       (Vue Flow source: an element with the noWheel class keeps the wheel; the pane does not zoom).
// Ground truth is the browser's own composition: 0x0 probes appended to the pane (test-only).
// Every `old*` value recomputes the same quantity through the pre-D9 `client - rect` / `÷ zoom` path,
// so the runner can prove each assertion would catch a broken mapping.
import { createWorkflowCanvas } from '../src/canvas.js';

type P = { x: number; y: number };
const scenarios: Record<string, [string, string, number]> = {
  none: ['', '', 1], rotate: ['transform:rotate(15deg)', '', 1], scale: ['transform:scale(1.5)', '', 1.5],
  nested: ['transform:scale(1.2)', 'transform:rotate(15deg)', 1.2],
};
const frame = () => new Promise<void>(r => requestAnimationFrame(() => r()));
const frames = async (n: number) => { for (let i = 0; i < n; i++) await frame(); };
const centre = (e: Element): P => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
const err = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);
const viewport = { x: 20, y: 10, zoom: 1.5 };

async function runScenario(name: string) {
  const [outerCss, innerCss, scale] = scenarios[name]!;
  const stage = document.querySelector<HTMLElement>('#stage')!; stage.replaceChildren();
  const outer = document.createElement('div'); outer.style.cssText = 'display:inline-block;margin:160px;border:3px solid;' + outerCss; stage.append(outer);
  const inner = document.createElement('div'); inner.style.cssText = 'padding:13px;border:2px solid;transform-origin:20% 30%;' + innerCss; outer.append(inner);
  const host = document.createElement('div'); host.style.cssText = 'width:600px;height:400px'; inner.append(host);
  const pe = (target: EventTarget, type: string, p: P) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: p.x, clientY: p.y }));
  const paneToClient = (root: HTMLElement, p: P): P => { const e = document.createElement('div'); e.style.cssText = `position:absolute;left:${p.x}px;top:${p.y}px;width:0;height:0;pointer-events:none`; root.append(e); const r = e.getBoundingClientRect(); e.remove(); return { x: r.left, y: r.top }; };
  // Browser-composed pane affine and its inverse (client -> pane).
  const affine = (root: HTMLElement) => {
    const o = paneToClient(root, { x: 0, y: 0 }); const ex = paneToClient(root, { x: 100, y: 0 }); const ey = paneToClient(root, { x: 0, y: 100 });
    const a = (ex.x - o.x) / 100, b = (ex.y - o.y) / 100, c = (ey.x - o.x) / 100, d = (ey.y - o.y) / 100; const det = a * d - b * c;
    return { linear: (v: P): P => ({ x: a * v.x + c * v.y, y: b * v.x + d * v.y }),
      toPane: (p: P): P => { const x = p.x - o.x, y = p.y - o.y; return { x: (d * x - c * y) / det, y: (-b * x + a * y) / det }; } };
  };
  const lineEndFlow = (): P | null => { const line = host.querySelector<SVGGeometryElement>('[data-workflow-connection-layer] path'); return line ? line.getPointAtLength(line.getTotalLength()) : null; };
  const out: Record<string, unknown> = { scale };
  const twoNodes = (extra: object = {}) => createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 100, y: 100 }, width: 120, height: 90, handles: [{ id: 'out', kind: 'source', side: 'right' }] },
    { id: 'b', label: 'B', position: { x: 330, y: 100 }, width: 120, height: 60, handles: [{ id: 'in', kind: 'target', side: 'left' }] },
  ], edges: [] }, { jumps: false, ...extra } as never);

  // (a) Connection auto-pan near the pane's right edge (pane-local), pointer held still.
  let canvas = twoNodes(); canvas.setViewport(viewport); await frames(2);
  try {
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const m = affine(root);
    const src = host.querySelector('[data-node-id="a"] [data-handle-kind="source"]')!; const s = centre(src);
    const paneP = { x: root.clientWidth - 12, y: root.clientHeight / 2 }; const p = paneToClient(root, paneP);
    pe(src, 'pointerdown', s); pe(root, 'pointermove', { x: (s.x + p.x) / 2, y: (s.y + p.y) / 2 }); pe(root, 'pointermove', p);
    await frames(6);
    const v = canvas.getViewport(); const delta = { x: v.x - viewport.x, y: v.y - viewport.y }; const len = Math.hypot(delta.x, delta.y);
    const end = lineEndFlow(); const expected = { x: (paneP.x - v.x) / v.zoom, y: (paneP.y - v.y) / v.zoom };
    const rect = root.getBoundingClientRect(); const old = { x: (p.x - rect.left - v.x) / v.zoom, y: (p.y - rect.top - v.y) / v.zoom };
    // Screen-correct: pointer at the pane's right edge pulls content left along the pane's own x axis.
    out.a = { moved: len > 0, delta, direction: len ? -delta.x / len : 0, lineEnd: end ? err(end, expected) * v.zoom * scale : null, oldLineEnd: err(old, expected) * v.zoom * scale, check: m.toPane(p) };
    pe(root, 'pointercancel', p); await frame();
  } finally { canvas.destroy(); }

  // (b) Group header and toggle offsets from the group frame, in pane units (centres survive any affine).
  canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'g', label: 'Group G', position: { x: 60, y: 40 }, width: 300, height: 200, group: { expanded: true } },
    { id: 'c', label: 'C', parentId: 'g', position: { x: 40, y: 70 }, width: 100, height: 50 },
  ], edges: [] }, { jumps: false } as never); canvas.setViewport(viewport); await frames(3);
  try {
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const m = affine(root);
    const frameEl = host.querySelector('[data-node-id="g"]'); const header = host.querySelector('[data-node-id="g"] [data-workflow-group-header]'); const toggle = host.querySelector('[data-group-toggle="g"]');
    const rel = (e: Element | null) => { if (!e || !frameEl) return null; const a = m.toPane(centre(e)); const f = m.toPane(centre(frameEl)); return { x: a.x - f.x, y: a.y - f.y }; };
    const oldRel = (e: Element | null) => { if (!e || !frameEl) return null; const a = e.getBoundingClientRect(); const f = frameEl.getBoundingClientRect(); return { x: a.left - f.left, y: a.top - f.top }; };
    out.b = { header: rel(header), toggle: rel(toggle), old: { header: oldRel(header), toggle: oldRel(toggle) } };
  } finally { canvas.destroy(); }

  // (c) overflow:auto card content, scrolled, marked `nowheel`.
  canvas = twoNodes(); canvas.setViewport(viewport); await frames(2);
  try {
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const m = affine(root);
    const nodeA = () => host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    const scroller = document.createElement('div'); scroller.className = 'nowheel'; scroller.dataset.testScroller = '';
    scroller.style.cssText = 'overflow:auto;height:40px;width:90px;margin:4px';
    scroller.innerHTML = '<div style="height:300px;position:relative"><span data-test-marker style="position:absolute;top:110px;left:10px;width:20px;height:12px;display:block"></span></div>';
    nodeA().append(scroller); scroller.scrollTop = 100; await frame();
    const c: Record<string, unknown> = { scrolled: scroller.scrollTop };
    // Drag by a point inside the scrolled card.
    { const marker = host.querySelector('[data-test-marker]')!; const p0 = centre(marker); const n0 = centre(nodeA()); const d = { x: 40, y: 25 };
      pe(marker, 'pointerdown', p0); pe(root, 'pointermove', { x: p0.x + d.x / 2, y: p0.y + d.y / 2 }); pe(root, 'pointermove', { x: p0.x + d.x, y: p0.y + d.y }); pe(root, 'pointerup', { x: p0.x + d.x, y: p0.y + d.y }); await frame();
      c.drag = err(centre(nodeA()), { x: n0.x + d.x, y: n0.y + d.y });
      // Old path: the client delta taken as a pane delta, then composed by the host transform.
      const oldMove = m.linear(d); c.oldDrag = err({ x: n0.x + oldMove.x, y: n0.y + oldMove.y }, { x: n0.x + d.x, y: n0.y + d.y });
      canvas.setGraph({ ...canvas.getSnapshot(), nodes: canvas.getSnapshot().nodes.map(n => n.id === 'a' ? { ...n, position: { x: 100, y: 100 } } : n) }); await frame(); }
    // Pane pan from empty pane.
    { const n0 = centre(nodeA()); const s = paneToClient(root, { x: 50, y: 330 }); const d = { x: 30, y: 20 };
      pe(root, 'pointerdown', s); pe(root, 'pointermove', { x: s.x + d.x / 2, y: s.y + d.y / 2 }); pe(root, 'pointermove', { x: s.x + d.x, y: s.y + d.y }); pe(root, 'pointerup', { x: s.x + d.x, y: s.y + d.y }); await frame();
      c.pan = err(centre(nodeA()), { x: n0.x + d.x, y: n0.y + d.y }); canvas.setViewport(viewport); await frame(); }
    // Connection from A's source handle (beside the scrolled region): line end under the pointer.
    { const src = host.querySelector('[data-node-id="a"] [data-handle-kind="source"]')!; const s = centre(src); const flow = { x: 275, y: 60 };
      const p = paneToClient(root, { x: flow.x * viewport.zoom + viewport.x, y: flow.y * viewport.zoom + viewport.y });
      pe(src, 'pointerdown', s); pe(root, 'pointermove', { x: (s.x + p.x) / 2, y: (s.y + p.y) / 2 }); pe(root, 'pointermove', p); await frames(2);
      const end = lineEndFlow(); c.connect = end ? err(end, flow) * viewport.zoom * scale : null; pe(root, 'pointercancel', p); await frame(); canvas.setViewport(viewport); await frame(); }
    // Wheel inside the card: the pane must not zoom and must not cancel the event (the browser scrolls the card).
    { const live = host.querySelector<HTMLElement>('[data-test-scroller]'); c.scrollerAlive = !!live;
      const w = new WheelEvent('wheel', { bubbles: true, composed: true, cancelable: true, clientX: centre(live ?? nodeA()).x, clientY: centre(live ?? nodeA()).y, deltaY: -100 });
      (live ?? nodeA()).dispatchEvent(w); await frames(2);
      const v = canvas.getViewport(); c.wheelCardPrevented = w.defaultPrevented; c.wheelCardViewportSame = !!live && v.x === viewport.x && v.y === viewport.y && v.zoom === viewport.zoom;
      // Control: the same wheel on the empty pane zooms.
      const e = paneToClient(root, { x: 50, y: 330 }); root.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: e.x, clientY: e.y, deltaY: -100 })); await frames(2);
      c.wheelPaneChanged = canvas.getViewport().zoom !== viewport.zoom; }
    out.c = c;
  } finally { canvas.destroy(); }
  return out;
}

async function run() {
  await document.fonts.ready;
  const only = new URLSearchParams(location.search).get('scenario');
  const results: Record<string, unknown> = {};
  for (const name of only ? [only] : Object.keys(scenarios)) { try { results[name] = await runScenario(name); } catch (e) { results[name] = { error: String(e) }; } }
  return results;
}
void run().catch(error => ({ error: String(error) })).then(result => fetch('/result', { method: 'POST', body: JSON.stringify(result) }));
