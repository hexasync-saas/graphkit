// D9: a CSS transform, CSS zoom, scroll or shadow host on an ancestor of the canvas is a pure
// geometric transform. Each pointer gesture must keep flow geometry attached to the pointer.
// Ground truth is the browser's own composition: node bounding boxes and 0x0 probes appended
// to the pane (test-only), never the canvas's mapping.
import { createWorkflowCanvas } from '../src/canvas.js';

type P = { x: number; y: number };
const scenarios: Record<string, [string, string]> = {
  none: ['', ''], translate: ['transform:translate(7px,5px)', ''], scale: ['transform:scale(1.25)', ''],
  rotate: ['transform:rotate(30deg)', ''], skew: ['transform:skewX(10deg)', ''], nested: ['transform:rotate(15deg) scale(1.1)', 'transform:skewY(8deg) translate(5px,9px)'],
  zoom: ['zoom:1.5', ''], 'page-scroll': ['PAGESCROLL', 'transform:scale(1.2)'], 'scrolled-ancestor': ['SCROLLER', 'transform:rotate(10deg)'],
  shadow: ['SHADOW', 'transform:rotate(25deg) scale(.8)'], singular: ['transform:scale(0)', ''], 'singular-matrix': ['transform:matrix(1,2,2,4,0,0)', ''],
};
const frame = () => new Promise<void>(r => requestAnimationFrame(() => r()));
const centre = (e: Element): P => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
const finite = (...v: number[]) => v.every(Number.isFinite);

async function runScenario(name: string) {
  const [outerCss, innerCss] = scenarios[name]!;
  const stage = document.querySelector<HTMLElement>('#stage')!; stage.replaceChildren();
  document.body.style.height = outerCss === 'PAGESCROLL' ? '4000px' : ''; scrollTo(0, 0);
  const outer = document.createElement('div');
  outer.style.cssText = 'display:inline-block;margin:120px;border:3px solid;' + (outerCss === 'SCROLLER' ? 'overflow:auto;height:520px;width:760px' : outerCss.includes(':') ? outerCss : '');
  stage.append(outer);
  let parent: HTMLElement | ShadowRoot = outer;
  if (outerCss === 'SHADOW') { const h = document.createElement('div'); outer.append(h); parent = h.attachShadow({ mode: 'open' }); }
  const inner = document.createElement('div'); inner.style.cssText = 'padding:13px;border:2px solid;transform-origin:20% 30%;' + innerCss + (outerCss === 'SCROLLER' ? ';margin-top:200px;margin-bottom:400px' : '');
  parent.append(inner);
  const host = document.createElement('div'); host.style.cssText = 'width:600px;height:400px'; inner.append(host);
  if (outerCss === 'PAGESCROLL') scrollTo(0, 90);
  if (outerCss === 'SCROLLER') outer.scrollTop = 150;
  const out: Record<string, unknown> = {};
  const make = (gesture?: object) => createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 100, y: 100 }, width: 120, height: 60, handles: [{ id: 'out', kind: 'source', side: 'right' }] },
    { id: 'b', label: 'B', position: { x: 330, y: 100 }, width: 120, height: 60, handles: [{ id: 'in', kind: 'target', side: 'left' }] },
  ], edges: [] }, { jumps: false, ...(gesture ? { gesture } : {}) } as never);
  const viewport = { x: 20, y: 10, zoom: 1.5 };
  // Test-only probe: client point of a pane point, composed by the browser.
  const paneToClient = (root: HTMLElement, p: P): P => { const e = document.createElement('div'); e.style.cssText = `position:absolute;left:${p.x}px;top:${p.y}px;width:0;height:0;pointer-events:none`; root.append(e); const r = e.getBoundingClientRect(); e.remove(); return { x: r.left, y: r.top }; };
  const flowToClient = (root: HTMLElement, p: P) => paneToClient(root, { x: p.x * viewport.zoom + viewport.x, y: p.y * viewport.zoom + viewport.y });
  const pe = (target: EventTarget, type: string, p: P, extra: PointerEventInit = {}) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: p.x, clientY: p.y, ...extra }));
  const err = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);

  let canvas = make();
  try {
    canvas.setViewport(viewport); await frame();
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    const nodeA = () => host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    if (name.startsWith('singular')) {
      // Defined behaviour: no NaN anywhere, inputs ignored (viewport and model unchanged).
      let thrown: string | undefined;
      try {
        const p = { x: 300, y: 300 };
        pe(nodeA(), 'pointerdown', p); pe(root, 'pointermove', { x: 340, y: 330 }); pe(root, 'pointerup', { x: 340, y: 330 });
        pe(root, 'pointerdown', { x: 500, y: 500 }); pe(root, 'pointermove', { x: 530, y: 520 }); pe(root, 'pointerup', { x: 530, y: 520 });
        root.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: 300, clientY: 300, deltaY: -100 }));
      } catch (e) { thrown = String(e); }
      // screenToFlowPosition: either a finite point or the documented RangeError, never NaN.
      let screenError: string | undefined;
      try { out.screenToFlow = canvas.screenToFlowPosition({ x: 300, y: 300 }); } catch (e) { screenError = (e as Error).name; }
      const v = canvas.getViewport(); const a = canvas.getSnapshot().nodes.find(n => n.id === 'a')!;
      const s = out.screenToFlow as P | undefined;
      out.singular = { thrown, screenError, viewport: v, position: a.position, left: nodeA().style.left, top: nodeA().style.top,
        noNaN: finite(v.x, v.y, v.zoom, a.position.x, a.position.y) && !/NaN/.test(nodeA().style.cssText) && (s ? finite(s.x, s.y) : screenError === 'RangeError'),
        ignored: v.x === viewport.x && v.y === viewport.y && v.zoom === viewport.zoom && a.position.x === 100 && a.position.y === 100 };
      return out;
    }
    // 1. screenToFlowPosition at the rendered centre of A (affine maps centres to centres).
    { const f = canvas.screenToFlowPosition(centre(nodeA())); out.screenToFlow = err(f, { x: 160, y: 130 }); }
    // 2. Node drag: A's centre must follow the client pointer delta (preview and commit).
    { const c0 = centre(nodeA()); const d = { x: 40, y: 25 };
      pe(nodeA(), 'pointerdown', c0); pe(root, 'pointermove', { x: c0.x + d.x / 2, y: c0.y + d.y / 2 }); pe(root, 'pointermove', { x: c0.x + d.x, y: c0.y + d.y });
      out.dragPreview = err(centre(nodeA()), { x: c0.x + d.x, y: c0.y + d.y });
      pe(root, 'pointerup', { x: c0.x + d.x, y: c0.y + d.y }); await frame();
      out.dragCommit = err(centre(nodeA()), { x: c0.x + d.x, y: c0.y + d.y });
      canvas.setGraph({ ...canvas.getSnapshot(), nodes: canvas.getSnapshot().nodes.map(n => n.id === 'a' ? { ...n, position: { x: 100, y: 100 } } : n) }); await frame(); }
    // 3. Pane pan: A's centre must move by the client pointer delta.
    { const c0 = centre(nodeA()); const s = flowToClient(root, { x: 20, y: 220 }); const d = { x: 30, y: 20 };
      pe(root, 'pointerdown', s); pe(root, 'pointermove', { x: s.x + d.x / 2, y: s.y + d.y / 2 }); pe(root, 'pointermove', { x: s.x + d.x, y: s.y + d.y }); pe(root, 'pointerup', { x: s.x + d.x, y: s.y + d.y }); await frame();
      out.pan = err(centre(nodeA()), { x: c0.x + d.x, y: c0.y + d.y }); canvas.setViewport(viewport); await frame(); }
    // 4. Zoom at cursor: the flow point under the cursor stays under it.
    { const c0 = centre(nodeA()); root.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: c0.x, clientY: c0.y, deltaY: -100 })); await frame(); await frame();
      out.wheelZoomChanged = canvas.getViewport().zoom !== viewport.zoom; out.wheel = err(centre(nodeA()), c0); canvas.setViewport(viewport); await frame(); }
    // 5. Connection: the live connection line must end at the pointer; the target handle is found.
    { const src = host.querySelector('[data-node-id="a"] [data-handle-kind="source"]')!; const tgt = host.querySelector('[data-node-id="b"] [data-handle-kind="target"]')!;
      const s = centre(src); const mid = flowToClient(root, { x: 275, y: 60 }); const t = centre(tgt);
      pe(src, 'pointerdown', s); pe(root, 'pointermove', { x: (s.x + mid.x) / 2, y: (s.y + mid.y) / 2 }); pe(root, 'pointermove', mid);
      await frame(); await frame();
      const line = host.querySelector<SVGGeometryElement>('[data-workflow-connection-layer] path');
      // The connection layer draws in flow units; its end must be the flow point under the pointer.
      let lineEnd: number | null = null;
      if (line) { const end = line.getPointAtLength(line.getTotalLength()); lineEnd = err(end, { x: 275, y: 60 }); }
      out.connectLineEnd = lineEnd;
      pe(root, 'pointermove', t); out.connectTarget = canvas.getConnectionState()?.target?.nodeId ?? null; pe(root, 'pointerup', t); await frame(); }
    canvas.destroy();
    // 6. Selection box: a pane box drawn between two flow points selects exactly the enclosed node.
    canvas = make({ selectionOnDrag: true, panOnDrag: false }); canvas.setViewport(viewport); await frame();
    { const root2 = host.querySelector<HTMLElement>('.graphkit-canvas')!; const s = flowToClient(root2, { x: 92, y: 92 }); const e = flowToClient(root2, { x: 228, y: 168 });
      pe(root2, 'pointerdown', s); pe(root2, 'pointermove', { x: (s.x + e.x) / 2, y: (s.y + e.y) / 2 }); pe(root2, 'pointermove', e); pe(root2, 'pointerup', e); await frame();
      out.selection = canvas.getSnapshot().nodes.filter(n => n.selected).map(n => n.id).join(',');
      // A box in the empty gap between A (right 220) and B (left 330) must select nothing.
      canvas.setGraph({ ...canvas.getSnapshot(), nodes: canvas.getSnapshot().nodes.map(n => ({ ...n, selected: false })) }); await frame();
      const g0 = flowToClient(root2, { x: 232, y: 70 }); const g1 = flowToClient(root2, { x: 318, y: 190 });
      pe(root2, 'pointerdown', g0); pe(root2, 'pointermove', { x: (g0.x + g1.x) / 2, y: (g0.y + g1.y) / 2 }); pe(root2, 'pointermove', g1); pe(root2, 'pointerup', g1); await frame();
      out.selectionGap = canvas.getSnapshot().nodes.filter(n => n.selected).map(n => n.id).join(','); }
    canvas.destroy();
    // 7. Minimap pan: pressing the minimap at a flow point must give the same viewport as without any ancestor transform.
    canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 120, height: 60 }, { id: 'b', label: 'B', position: { x: 900, y: 600 }, width: 120, height: 60 },
    ], edges: [] }, { jumps: false, minimap: { autoHide: false, pannable: true } } as never); canvas.setViewport(viewport); await frame(); await frame();
    { const map = host.querySelector<SVGSVGElement>('.graphkit-minimap svg');
      if (!map) out.minimap = 'no minimap'; else {
        const target = { x: 600, y: 400 }; const m = map.getScreenCTM()!; const c = new DOMPoint(target.x, target.y).matrixTransform(m);
        pe(map, 'pointerdown', c); pe(map, 'pointermove', { x: c.x + 0.01, y: c.y }); pe(map, 'pointermove', c); pe(map, 'pointerup', c); await frame();
        const v = canvas.getViewport(); const root3 = host.querySelector<HTMLElement>('.graphkit-canvas')!;
        const centre = { x: (root3.clientWidth / 2 - v.x) / v.zoom, y: (root3.clientHeight / 2 - v.y) / v.zoom };
        out.minimap = centre; } }
    canvas.destroy();
    // 8. Paths not covered above: resize, edge control point, double-click zoom, 'flow' connection radius, minimap Vue Flow drag.
    const vec = (root: HTMLElement, p: P): P => { const o = flowToClient(root, { x: 0, y: 0 }); const q = flowToClient(root, p); return { x: q.x - o.x, y: q.y - o.y }; };
    canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'a', label: 'A', position: { x: 100, y: 100 }, width: 120, height: 60, resizable: true, selected: true, handles: [{ id: 'out', kind: 'source', side: 'right' }] },
      { id: 'b', label: 'B', position: { x: 330, y: 100 }, width: 120, height: 60, handles: [{ id: 'in', kind: 'target', side: 'left' }] },
    ], edges: [{ id: 'e', source: 'a', target: 'b', sourceHandle: 'out', targetHandle: 'in', editable: true, controlPoints: [{ x: 275, y: 230 }] }] },
    { jumps: false, navigation: { zoomOnDoubleClick: true }, connection: { radius: 20, radiusUnits: 'flow' } } as never);
    canvas.setViewport(viewport); await frame(); await frame();
    { const root4 = host.querySelector<HTMLElement>('.graphkit-canvas')!;
      // 8a. Resize from the se handle: the flow se corner must follow the client pointer delta.
      const handle = host.querySelector<HTMLElement>('[data-node-id="a"] [data-resize-handle="se"]') ?? host.querySelector<HTMLElement>('[data-resize-handle="se"]');
      if (!handle) out.resize = 'no handle'; else {
        const before = flowToClient(root4, { x: 220, y: 160 }); const h0 = centre(handle); const d = { x: 40, y: 25 };
        pe(handle, 'pointerdown', h0); pe(root4, 'pointermove', { x: h0.x + d.x / 2, y: h0.y + d.y / 2 }); pe(root4, 'pointermove', { x: h0.x + d.x, y: h0.y + d.y }); pe(root4, 'pointerup', { x: h0.x + d.x, y: h0.y + d.y }); await frame();
        const a = canvas.getSnapshot().nodes.find(n => n.id === 'a')!; const after = flowToClient(root4, { x: a.position.x + (a.width ?? 0), y: a.position.y + (a.height ?? 0) });
        out.resize = err({ x: after.x - before.x, y: after.y - before.y }, d); }
      // 8b. Edge control point drag: the committed control point must sit under the pointer.
      const control = host.querySelector<SVGCircleElement>('[data-edge-control="e"]');
      if (!control) out.controlPoint = 'no control'; else {
        const c0 = centre(control); const d = { x: 30, y: -20 };
        pe(control, 'pointerdown', c0); pe(root4, 'pointermove', { x: c0.x + d.x / 2, y: c0.y + d.y / 2 }); pe(root4, 'pointermove', { x: c0.x + d.x, y: c0.y + d.y }); pe(root4, 'pointerup', { x: c0.x + d.x, y: c0.y + d.y }); await frame();
        const cp = canvas.getSnapshot().edges.find(e => e.id === 'e')!.controlPoints![0]!; const c1 = flowToClient(root4, cp);
        out.controlPoint = err(c1, { x: c0.x + d.x, y: c0.y + d.y }); }
      // 8c. 'flow' connection radius (20 flow units): 15 flow units from B's target handle connects, 25 does not.
      const src = host.querySelector('[data-node-id="a"] [data-handle-kind="source"]')!; const tgt = host.querySelector('[data-node-id="b"] [data-handle-kind="target"]')!;
      const probeRadius = (distance: number) => { const s = centre(src); const t = centre(tgt); const off = vec(root4, { x: -distance, y: 0 }); const p = { x: t.x + off.x, y: t.y + off.y };
        pe(src, 'pointerdown', s); pe(root4, 'pointermove', { x: (s.x + p.x) / 2, y: (s.y + p.y) / 2 }); pe(root4, 'pointermove', p);
        const found = canvas.getConnectionState()?.target?.nodeId ?? null; pe(root4, 'pointercancel', p); return found; };
      out.radiusNear = probeRadius(15); await frame(); out.radiusFar = probeRadius(25); await frame();
      // 8d. Double-click zoom (legacy path): the flow point under the cursor stays under it.
      { const c0 = centre(host.querySelector('[data-node-id="b"]')!);
        root4.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, composed: true, clientX: c0.x, clientY: c0.y })); await frame(); await frame();
        out.dblclickZoomChanged = canvas.getViewport().zoom !== viewport.zoom; out.dblclick = err(centre(host.querySelector('[data-node-id="b"]')!), c0); } }
    canvas.destroy();
    // 8e. Minimap Vue Flow drag: the same drag in minimap user units must move the viewport identically under any host transform.
    canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 120, height: 60 }, { id: 'b', label: 'B', position: { x: 900, y: 600 }, width: 120, height: 60 },
    ], edges: [] }, { jumps: false, minimap: { autoHide: false, pannable: true, interactionMode: 'vue-flow' } } as never); canvas.setViewport(viewport); await frame(); await frame();
    { const map = host.querySelector<SVGSVGElement>('.graphkit-minimap svg');
      if (!map) out.minimapVueFlow = 'no minimap'; else {
        const m = map.getScreenCTM()!; const c0 = new DOMPoint(500, 300).matrixTransform(m); const c1 = new DOMPoint(560, 330).matrixTransform(m);
        pe(map, 'pointerdown', c0); pe(map, 'pointermove', { x: (c0.x + c1.x) / 2, y: (c0.y + c1.y) / 2 }); pe(map, 'pointermove', c1); pe(map, 'pointerup', c1); await frame();
        const v = canvas.getViewport(); out.minimapVueFlow = { x: v.x - viewport.x, y: v.y - viewport.y }; } }
    return out;
  } finally { canvas.destroy(); }
}

async function run() {
  await document.fonts.ready;
  const only = new URLSearchParams(location.search).get('scenario');
  const results: Record<string, unknown> = {};
  for (const name of only ? [only] : Object.keys(scenarios)) { try { results[name] = await runScenario(name); } catch (e) { results[name] = { error: String(e) }; } }
  return results;
}
void run().catch(error => ({ error: String(error) })).then(result => fetch('/result', { method: 'POST', body: JSON.stringify(result) }));
