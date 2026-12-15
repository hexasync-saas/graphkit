// [0,0] consistency matrix: model position vs rendered top-left, handles and edge endpoints.
import { createWorkflowCanvas } from '../src/canvas.js';
type Row = Record<string, unknown>;
const EDGES = [{ id: 'e', source: 'a', sourceHandle: 'out', target: 'b', targetHandle: 'in' }];
const frame = () => new Promise<void>(r => requestAnimationFrame(() => r()));
const settle = async (n = 6) => { for (let i = 0; i < n; i++) await frame(); };
async function scenario(name: string, controlled: boolean, opts: { css?: string; zoom?: number; ancestor?: string; group?: boolean; nested?: boolean; act?: (c: any, host: HTMLElement) => Promise<void> }): Promise<Row> {
  const outer = document.createElement('div'); outer.style.cssText = `position:absolute;left:20px;top:30px;${opts.ancestor ?? ''}`; document.body.append(outer);
  const host = document.createElement('div'); host.style.cssText = 'width:700px;height:500px'; outer.append(host);
  const style = document.createElement('style'); style.textContent = opts.css ?? ''; document.head.append(style);
  const h = (k: 'source' | 'target') => [{ id: k === 'source' ? 'out' : 'in', kind: k, side: k === 'source' ? 'right' : 'left' }];
  const nodes: any[] = [];
  if (opts.group) {
    nodes.push({ id: 'g', label: 'G', position: { x: 40, y: 40 }, width: 400, height: 300, group: { expanded: true } });
    if (opts.nested) { nodes.push({ id: 'g2', label: 'G2', parentId: 'g', position: { x: 20, y: 60 }, width: 300, height: 200, group: { expanded: true } }); }
    nodes.push({ id: 'a', label: 'A', parentId: opts.nested ? 'g2' : 'g', expandParent: true, position: { x: 30, y: 70 }, width: 100, height: 40, resizable: true, handles: h('source') });
  } else nodes.push({ id: 'a', label: 'A', position: { x: 100, y: 60 }, width: 100, height: 40, resizable: true, handles: h('source') });
  nodes.push({ id: 'b', label: 'B', position: { x: 520, y: 360 }, width: 100, height: 40, handles: h('target') });
  let canvas: any;
  canvas = createWorkflowCanvas(host, { nodes, edges: EDGES }, { jumps: false, controlled: { nodes: controlled },
    onChange(next: any) { if (controlled) queueMicrotask(() => canvas.setGraph({ nodes: next.nodes, edges: EDGES })); } } as any);
  try {
    canvas.setViewport({ x: 10, y: 5, zoom: opts.zoom ?? 1 }); canvas.setAutoPanPolicy?.({ node: { enabled: false } });
    await settle();
    if (opts.act) { await opts.act(canvas, host); await settle(8); }
    const abs = (id: string): { x: number; y: number } => { const n = canvas.graphState.getNode(id); const p = n.parentId ? abs(n.parentId) : { x: 0, y: 0 }; return { x: p.x + n.position.x, y: p.y + n.position.y }; };
    const el = host.querySelector<HTMLElement>('[data-node-id="a"]')!; const r = el.getBoundingClientRect();
    const model = abs('a'); const exp = canvas.flowToScreenPosition(model);
    const toFlow = (x: number, y: number) => canvas.screenToFlowPosition({ x, y });
    const tl = toFlow(r.left, r.top); const br = toFlow(r.right, r.bottom);
    const hs = el.querySelector<HTMLElement>('[data-handle-kind="source"]')!.getBoundingClientRect(); const hf = toFlow(hs.left + hs.width / 2, hs.top + hs.height / 2);
    const ht = host.querySelector<HTMLElement>('[data-node-id="b"] [data-handle-kind="target"]')!.getBoundingClientRect(); const tf = toFlow(ht.left + ht.width / 2, ht.top + ht.height / 2);
    const g0 = host.querySelector<SVGElement>('[data-edge-id="e"]'); const path = (g0?.tagName === 'path' ? g0 : g0?.querySelector('path')) as SVGPathElement | null;
    const q0 = path!.getPointAtLength(0); const q1 = path!.getPointAtLength(path!.getTotalLength()); const m = path!.getScreenCTM()!; const sc = (q: DOMPoint) => { const v = new DOMPoint(q.x, q.y).matrixTransform(m); return toFlow(v.x, v.y); }; const pb = path!.getBoundingClientRect(); const p0 = sc(q0); const p1 = sc(q1);
    const hsOuter = toFlow(hs.right, hs.top + hs.height / 2); const htOuter = toFlow(ht.left, ht.top + ht.height / 2);
    const rd = (v: number) => Math.round(v * 100) / 100;
    // Rotation-safe edge-to-handle offsets: handle centre mapped through the canvas, plus half the handle's untransformed
    // layout width (flow px) toward its outer side. Bounding rects are not used, so this also holds under rotate/skew.
    const hsEl = el.querySelector<HTMLElement>('[data-handle-kind="source"]')!; const htEl = host.querySelector<HTMLElement>('[data-node-id="b"] [data-handle-kind="target"]')!;
    const sOut = { x: hf.x + hsEl.offsetWidth / 2, y: hf.y }; const tOut = { x: tf.x - htEl.offsetWidth / 2, y: tf.y };
    const cSrc = Math.hypot(p0.x - sOut.x, p0.y - sOut.y); const cTgt = Math.hypot(p1.x - tOut.x, p1.y - tOut.y);
    const node = canvas.graphState.getNode('a');
    return { name, controlled, raw: `hsRight=${rd(hs.right)} pathLeft=${rd(pb.left)} hsY=${rd(hs.top + hs.height / 2)} pathTop=${rd(pb.top)}`, model: `${rd(model.x)},${rd(model.y)}`, rendered: `${rd(tl.x)},${rd(tl.y)} ${rd(br.x - tl.x)}x${rd(br.y - tl.y)}`, modelSize: `${node.width}x${node.height}`, abs: canvas.getNodeAbsoluteBounds('a'),
      dRender: rd(Math.hypot(tl.x - model.x, tl.y - model.y)), dScreen: rd(Math.hypot(r.left - exp.x, r.top - exp.y)),
      handle: `${rd(hf.x)},${rd(hf.y)}`, dHandle: rd(Math.hypot(hf.x - br.x, hf.y - (tl.y + br.y) / 2)),
      edge: `${rd(p0.x)},${rd(p0.y)}→${rd(p1.x)},${rd(p1.y)}`, dEdgeSrc: rd(Math.hypot(p0.x - hsOuter.x, p0.y - hsOuter.y)), dEdgeTgt: rd(Math.hypot(p1.x - htOuter.x, p1.y - htOuter.y)), cSrc: rd(cSrc), cTgt: rd(cTgt), rotated: !!opts.ancestor?.includes('rotate') || !!opts.ancestor?.includes('skew') };
  } catch (e) { return { name, controlled, error: String(e) }; } finally { canvas.destroy(); style.remove(); outer.remove(); }
}
const pointerDrag = async (target: HTMLElement, host: HTMLElement, dx: number, dy: number) => {
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const s = target.getBoundingClientRect(); const x = s.left + s.width / 2, y = s.top + s.height / 2;
  target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, button: 0, buttons: 1, clientX: x, clientY: y, isPrimary: true }));
  for (let i = 1; i <= 4; i++) { root.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 1, buttons: 1, clientX: x + dx * i / 4, clientY: y + dy * i / 4, isPrimary: true })); await frame(); }
  root.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1, button: 0, clientX: x + dx, clientY: y + dy, isPrimary: true }));
};
const node = (host: HTMLElement) => host.querySelector<HTMLElement>('[data-node-id="a"]')!;
const resize = (dir: string) => async (c: any, host: HTMLElement) => {
  c.setGraph({ nodes: c.graphState.getNodes().map((n: any) => n.id === 'a' ? { ...n, selected: true } : n), edges: EDGES }); await settle();
  const handle = host.querySelector<HTMLElement>(`[data-resize-handle="${dir}"]`); if (!handle) throw new Error('no handle ' + dir); await pointerDrag(handle, host, dir.includes('w') ? -30 : dir.includes('e') ? 30 : 0, dir.includes('n') ? -20 : dir.includes('s') ? 20 : 0);
};
async function run() {
  await document.fonts.ready;
  const controlled = new URLSearchParams(location.search).has('controlled');
  const rows: Row[] = [];
  const S: [string, Parameters<typeof scenario>[2]][] = [
    ['token default', {}],
    ['static css width 160', { css: '[data-node-id="a"]{width:160px!important}' }],
    ['selected-state width', { css: '[data-node-id="a"][aria-selected="true"],[data-node-id="a"][data-selected]{width:170px!important}', act: async c => { c.setGraph({ nodes: c.graphState.getNodes().map((n: any) => n.id === 'a' ? { ...n, selected: true } : n), edges: EDGES }); } }],
    ['class toggle width', { css: '.wide [data-node-id="a"]{width:150px!important}', act: async (_c, h) => { h.classList.add('wide'); await settle(); h.classList.remove('wide'); await settle(); h.classList.add('wide'); } }],
    ['content-driven size', { css: '[data-node-id="a"]{width:auto!important;height:auto!important}', act: async (_c, h) => { const n = node(h); const s = document.createElement('div'); s.style.cssText = 'width:230px;height:70px'; n.append(s); } }],
    ['position-dependent css [0,0]', { css: '[data-node-id="a"][style*="left: 10"]{width:140px!important}' }],
    ['drag', { act: async (_c, h) => pointerDrag(node(h), h, 37, 23) }],
    ['drag + pos-dep css', { css: '[data-node-id="a"][style*="left: 13"]{width:140px!important}', act: async (_c, h) => pointerDrag(node(h), h, 37, 23) }],
    ...(['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const).map(d => [`resize ${d}`, { act: resize(d) }] as [string, any]),
    ['child in group (expandParent)', { group: true }],
    ['child drag past parent (expandParent)', { group: true, act: async (_c, h) => pointerDrag(node(h), h, 380, 0) }],
    ['nested group child', { group: true, nested: true }],
    ['nested child resize w', { group: true, nested: true, act: resize('w') }],
    ['zoom 0.5', { zoom: 0.5 }], ['zoom 2', { zoom: 2 }],
    ['zoom 2 drag', { zoom: 2, act: async (_c, h) => pointerDrag(node(h), h, 40, 20) }],
    ['ancestor transform', { ancestor: 'transform:translate(13px,7px) scale(1.5);transform-origin:0 0' }],
    ['ancestor transform drag', { ancestor: 'transform:translate(13px,7px) scale(1.5);transform-origin:0 0', act: async (_c, h) => pointerDrag(node(h), h, 45, 30) }],
    ['ancestor transform resize nw', { ancestor: 'transform:translate(13px,7px) scale(1.5);transform-origin:0 0', act: resize('nw') }],
    ['ancestor rotate', { ancestor: 'transform:translate(13px,7px) rotate(20deg) scale(1.2);transform-origin:0 0' }],
    ['ancestor rotate drag', { ancestor: 'transform:translate(13px,7px) rotate(20deg) scale(1.2);transform-origin:0 0', act: async (_c, h) => pointerDrag(node(h), h, 45, 30) }],
    ['ancestor skew', { ancestor: 'transform:translate(13px,7px) skewX(15deg);transform-origin:0 0' }],
  ];
  for (const [n, o] of S) rows.push(await scenario(n, controlled, o));
  return rows;
}
void run().catch(e => ({ error: String(e) })).then(r => fetch('/result', { method: 'POST', body: JSON.stringify(r) }));
