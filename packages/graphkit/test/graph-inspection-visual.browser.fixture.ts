// F06 browser evidence: rotated host visual geometry, custom visual queries and
// host-provided handle geometry, compared with oracles computed from the live DOM
// and with the @xyflow/system 0.0.x getNodesInside area formula (Vue Flow 2.0.3).
import { createWorkflowCanvas, type WorkflowCanvasRendererContext } from '../src/canvas.js';
import { createWorkflowRendererRegistry } from '../src/renderer-registry.js';
import { createWorkflowRotatedRouteVisual } from '../src/routing/rotated-clearance.js';

type Rect = { x: number; y: number; width: number; height: number };
const host = document.querySelector<HTMLElement>('#host')!;
const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
// Host handle renderer: the visible handle is an 18x14 box owned by the host.
registry.register('handle', 'host', (container) => { const box = document.createElement('div'); box.dataset.hostHandle = ''; box.style.cssText = 'width:18px;height:14px;background:#08f'; container.append(box); return { update() {}, dispose() { box.remove(); } }; });
const ANGLE = 45;
const canvas = createWorkflowCanvas(host, { nodes: [
  { id: 'a', label: 'Rotated', position: { x: 100, y: 100 }, width: 120, height: 60, shape: 'diamond', handles: [{ id: 'out', kind: 'source', side: 'right' }] },
  { id: 'b', label: 'Host handles', position: { x: 320, y: 90 }, width: 140, height: 80, handles: [{ id: 'in', kind: 'target', side: 'left', type: 'host' }, { id: 'explicit', kind: 'source', side: 'bottom', type: 'host', position: { x: 30, y: 80 } }] },
  { id: 'c', label: 'CSS rotated', position: { x: 540, y: 110 }, width: 90, height: 40 },
  { id: 'd', label: 'Far', position: { x: 900, y: 420 }, width: 100, height: 50 },
], edges: [{ id: 'ab', source: 'a', target: 'b', sourceHandle: 'out', targetHandle: 'in' }] }, {
  jumps: false, renderers: registry,
  routing: { measureNodeGeometry: (node, geometry) => node.id === 'a' ? { outline: { x: 0, y: 0, width: geometry.width, height: geometry.height }, visual: createWorkflowRotatedRouteVisual(geometry, ANGLE, 'diamond') } : undefined },
});
const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
const frames = (n = 2) => new Promise<void>(resolve => { const step = (left: number) => left ? requestAnimationFrame(() => step(left - 1)) : resolve(); step(n); });
const rootBox = () => root.getBoundingClientRect();
// Flow-space rect of a DOM element from its screen rect and the current viewport.
const flowRect = (element: Element): Rect => { const r = element.getBoundingClientRect(); const o = rootBox(); const v = canvas.getViewport(); return { x: (r.left - o.left - v.x) / v.zoom, y: (r.top - o.top - v.y) / v.zoom, width: r.width / v.zoom, height: r.height / v.zoom }; };
const nodeElement = (id: string) => host.querySelector<HTMLElement>(`[data-node-id="${id}"]`)!;
const ids = ['a', 'b', 'c', 'd'];
const overlaps = (a: Rect, b: Rect) => Math.min(a.x + a.width, b.x + b.width) > Math.max(a.x, b.x) && Math.min(a.y + a.height, b.y + b.height) > Math.max(a.y, b.y);
const contains = (o: Rect, i: Rect) => i.x >= o.x && i.y >= o.y && i.x + i.width <= o.x + o.width && i.y + i.height <= o.y + o.height;
const near = (a: number, b: number, eps = 0.51) => Math.abs(a - b) <= eps;
const nearRect = (a: Rect, b: Rect, eps = 0.51) => near(a.x, b.x, eps) && near(a.y, b.y, eps) && near(a.width, b.width, eps) && near(a.height, b.height, eps);
// Independent rotated-diamond oracle: diamond vertices are the box mid-sides, rotated about the centre.
const rotatedDiamond = (box: Rect, angle: number) => { const cx = box.x + box.width / 2; const cy = box.y + box.height / 2; const t = angle * Math.PI / 180; return [[cx, box.y], [box.x + box.width, cy], [cx, box.y + box.height], [box.x, cy]].map(([x, y]) => ({ x: cx + (x - cx) * Math.cos(t) - (y - cy) * Math.sin(t), y: cy + (x - cx) * Math.sin(t) + (y - cy) * Math.cos(t) })); };
const inside = (poly: { x: number; y: number }[], p: { x: number; y: number }) => { let hit = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i]!, b = poly[j]!; if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) hit = !hit; } return hit; };

async function run() {
  await document.fonts.ready; await frames(3);
  const out: Record<string, unknown> = {}; const failures: string[] = [];
  const check = (name: string, ok: boolean, detail?: unknown) => { if (!ok) failures.push(`${name}: ${JSON.stringify(detail)}`); };
  for (const viewport of [{ x: 0, y: 0, zoom: 1 }, { x: 37, y: -21, zoom: 1.4 }, { x: -60, y: 15, zoom: 0.65 }]) {
    canvas.setViewport(viewport); await frames(3);
    const tag = `vp(${viewport.x},${viewport.y},${viewport.zoom})`;
    const dom = Object.fromEntries(ids.map(id => [id, flowRect(nodeElement(id))])) as Record<string, Rect>;
    // 1. Internal node geometry equals the rendered layout box.
    for (const id of ids) { const internal = canvas.getInternalNode(id)!; const r = { ...internal.internals.positionAbsolute, width: internal.measured.width!, height: internal.measured.height! }; check(`${tag} internal ${id}`, nearRect(r, dom[id]!), { internal: r, dom: dom[id] }); }
    // 2. Rotated host visual: bounds and shape queries against the independent oracle.
    const poly = rotatedDiamond(dom.a!, ANGLE);
    const oracleBounds = { x: Math.min(...poly.map(p => p.x)), y: Math.min(...poly.map(p => p.y)), width: Math.max(...poly.map(p => p.x)) - Math.min(...poly.map(p => p.x)), height: Math.max(...poly.map(p => p.y)) - Math.min(...poly.map(p => p.y)) };
    const vb = canvas.getNodeVisualBounds('a')!; check(`${tag} visual bounds a`, nearRect(vb, oracleBounds), { vb, oracleBounds });
    const probes = [{ x: oracleBounds.x + 1, y: oracleBounds.y + 1 }, { x: dom.a!.x + 1, y: dom.a!.y + 1 }, { x: dom.a!.x + dom.a!.width / 2, y: dom.a!.y + dom.a!.height / 2 }, { x: poly[0]!.x, y: poly[0]!.y + 4 }, { x: oracleBounds.x + oracleBounds.width - 1, y: oracleBounds.y + oracleBounds.height / 2 }];
    for (const p of probes) { const area = { x: p.x - 0.25, y: p.y - 0.25, width: 0.5, height: 0.5 }; const expected = inside(poly, p); const actual = canvas.isNodeVisualIntersecting('a', area); check(`${tag} visual hit a @${p.x.toFixed(1)},${p.y.toFixed(1)}`, actual === expected, { actual, expected }); }
    check(`${tag} visual contains-all a`, canvas.isNodeVisualIntersecting('a', { x: oracleBounds.x - 5, y: oracleBounds.y - 5, width: oracleBounds.width + 10, height: oracleBounds.height + 10 }, false) === true);
    // Default (unrotated) node b: visual bounds equal its layout box.
    check(`${tag} visual bounds b`, nearRect(canvas.getNodeVisualBounds('b')!, dom.b!), { got: canvas.getNodeVisualBounds('b'), dom: dom.b });
    // 3. CSS-rotated node without host geometry must refuse rather than guess.
    nodeElement('c').style.rotate = '30deg'; let refused = ''; try { canvas.getNodeVisualBounds('c'); } catch (error) { refused = String(error); } nodeElement('c').style.rotate = '';
    check(`${tag} css-rotated c refuses`, /Host visual geometry is required/.test(refused), refused);
    // 4. getNodesInside / getIntersectingNodes vs DOM oracle, geometric and vue-flow modes.
    const box = rootBox(); const panes: Rect[] = [{ x: 0, y: 0, width: box.width, height: box.height }, { x: 0, y: 0, width: box.width / 2, height: box.height }, { x: box.width * 0.3, y: 40, width: 260, height: 160 }, { x: 10, y: 10, width: 1, height: 1 }];
    for (const pane of panes) {
      const fr = { x: (pane.x - viewport.x) / viewport.zoom, y: (pane.y - viewport.y) / viewport.zoom, width: pane.width / viewport.zoom, height: pane.height / viewport.zoom };
      for (const partially of [false, true]) {
        const expected = ids.filter(id => (partially && overlaps(dom[id]!, fr)) || contains(fr, dom[id]!));
        const actual = canvas.getNodesInside(pane, { partially }).map(n => n.id);
        check(`${tag} inside geometric ${JSON.stringify(pane)} p=${partially}`, JSON.stringify(actual) === JSON.stringify(expected), { actual, expected });
        // @xyflow/system getNodesInside: overlapping area = ceil(xOverlap*yOverlap); partial if >0, full if >= node area.
        const vf = ids.filter(id => { const n = canvas.getInternalNode(id)!; const r = { ...n.internals.positionAbsolute, width: n.measured.width!, height: n.measured.height! }; const ox = Math.max(0, Math.min(r.x + r.width, fr.x + fr.width) - Math.max(r.x, fr.x)); const oy = Math.max(0, Math.min(r.y + r.height, fr.y + fr.height) - Math.max(r.y, fr.y)); const area = Math.ceil(ox * oy); return (partially && area > 0) || area >= r.width * r.height; });
        const vfActual = canvas.getNodesInside(pane, { partially, mode: 'vue-flow' }).map(n => n.id);
        check(`${tag} inside vue-flow ${JSON.stringify(pane)} p=${partially}`, JSON.stringify(vfActual) === JSON.stringify(vf), { vfActual, vf });
      }
    }
    for (const id of ids) {
      const expected = ids.filter(other => other !== id && (overlaps(dom[other]!, dom[id]!) || contains(dom[other]!, dom[id]!) || contains(dom[id]!, dom[other]!)));
      const actual = canvas.getIntersectingNodes(id).map(n => n.id); check(`${tag} intersecting ${id}`, JSON.stringify(actual) === JSON.stringify(expected), { actual, expected });
    }
    // 5. Host-provided handle geometry: internals.handleBounds equal the rendered handle border boxes.
    for (const id of ['a', 'b']) {
      const bounds = canvas.getInternalNode(id)!.internals.handleBounds; const all = [...(bounds?.source ?? []), ...(bounds?.target ?? [])];
      const elements = [...nodeElement(id).querySelectorAll<HTMLElement>('[data-handle-id][data-handle-kind]')];
      check(`${tag} handle count ${id}`, all.length === elements.length && elements.length > 0, { all, elements: elements.length });
      for (const element of elements) { const match = all.find(h => (h.id ?? '') === element.dataset.handleId && h.type === element.dataset.handleKind); const r = flowRect(element); check(`${tag} handle ${id}/${element.dataset.handleId}`, !!match && nearRect(match, r), { match, dom: r }); }
    }
    // Explicit host position: the handle box centre sits on the requested node-local point.
    const explicit = canvas.getInternalNode('b')!.internals.handleBounds!.source.find(h => h.id === 'explicit')!;
    // CSS absolute positioning is relative to the node padding box (as in Vue Flow's Handle), so the border width offsets it.
    const cs = getComputedStyle(nodeElement('b')); const bl = parseFloat(cs.borderLeftWidth) || 0; const bt = parseFloat(cs.borderTopWidth) || 0;
    check(`${tag} explicit handle position`, near(explicit.x + explicit.width / 2, dom.b!.x + bl + 30, 0.05) && near(explicit.y + explicit.height / 2, dom.b!.y + bt + 80, 0.05), { explicit, node: dom.b, bl, bt });
    out[tag] = { visualBounds: vb, oracleBounds };
  }
  return { failures, out };
}
Object.assign(window, { probe: { ready: true, run, destroy: () => canvas.destroy() } });
