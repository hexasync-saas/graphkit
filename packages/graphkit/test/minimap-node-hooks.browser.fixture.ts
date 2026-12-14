// Built-in minimap node rules: each node's outline and bands use graphkit's own shape geometry at
// the node's absolute position, kind/selected/group/faded class hooks, frame-before-child order and
// the "visible while some measured node is partly outside the pane" rule.
import { createWorkflowCanvas } from '../src/canvas.js';
import { shapeBands, shapeOutline, type NodeShape as Shape } from '../src/routing/index.js';
const host = document.querySelector<HTMLElement>('#host')!;
const nodes = [
  { id: 'g', label: 'Group', position: { x: 0, y: 0 }, width: 400, height: 300, kind: 'frame', group: { expanded: true } },
  { id: 'ch', label: 'Child', parentId: 'g', position: { x: 40, y: 60 }, width: 160, height: 60, shape: 'subroutine' as Shape, kind: 'basic' },
  { id: 'k', label: 'K', position: { x: 520, y: 40 }, width: 120, height: 60, shape: 'diamond' as Shape, kind: 'basic', selected: true },
  { id: 'u', label: 'U', position: { x: 520, y: 200 }, width: 140, height: 60, shape: 'hexagon' as Shape, kind: 'bad kind!' },
  { id: 'f', label: 'F', position: { x: 760, y: 360 }, width: 150, height: 50, shape: 'stadium' as Shape },
];
const canvas = createWorkflowCanvas(host, { nodes, edges: [{ id: 'e1', source: 'ch', target: 'k' }, { id: 'e2', source: 'k', target: 'f' }] }, { jumps: false });
const frames = (n = 4) => new Promise<void>(r => { const s = (k: number) => k ? requestAnimationFrame(() => s(k - 1)) : r(); s(n); });
const nums = (d: string | null) => (d ?? '').match(/-?\d*\.?\d+(?:e-?\d+)?/gi)?.map(Number) ?? [];
const sameD = (a: string | null, b: string | null | undefined) => { const x = nums(a), y = nums(b ?? null); return (a ?? '').replace(/[-\d.e\s,]/gi, '') === (b ?? '').replace(/[-\d.e\s,]/gi, '') && x.length === y.length && x.every((v, i) => Math.abs(v - y[i]!) < 1e-6); };
async function run() {
  await document.fonts.ready; await frames();
  const failures: string[] = []; const check = (n: string, ok: boolean, d?: unknown) => { if (!ok) failures.push(`${n}: ${JSON.stringify(d)}`); };
  const mm = host.querySelector<HTMLElement>('.graphkit-minimap')!;
  const shown = () => !mm.hidden && getComputedStyle(mm).display !== 'none' && !!mm.closest('.graphkit-canvas');
  // Visibility rule: visible iff some shown, measured node is partly outside the pane.
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  canvas.setViewport({ x: 20, y: 20, zoom: Math.min((root.clientWidth - 40) / 910, (root.clientHeight - 40) / 410) }); await frames();
  check('hidden when every node is inside the pane', !shown(), { hidden: mm.hidden });
  canvas.setViewport({ x: 0, y: 0, zoom: 1.5 }); await frames();
  check('shown when a node is partly outside the pane', shown(), { hidden: mm.hidden });
  const sel = (id: string) => mm.querySelector<SVGGElement>(`[data-minimap-node="${id}"]`);
  // Geometry: the node's absolute position and measured dimensions; frames draw as 'rect'.
  for (const n of nodes) {
    const g = sel(n.id); check(`${n.id} rendered`, !!g); if (!g) continue;
    const internal = canvas.getInternalNode(n.id)!; const { x, y } = internal.internals.positionAbsolute; const w = internal.measured.width!, h = internal.measured.height!;
    const shape: Shape = n.id === 'g' ? 'rect' : n.shape;
    const outline = g.querySelector('path'); const expected = shapeOutline(shape, x, y, w, h, 8);
    check(`${n.id} outline d`, sameD(outline?.getAttribute('d') ?? null, expected), { got: outline?.getAttribute('d'), expected });
    const bands = shapeBands(shape, x, y, w, h, 8, w * 0.2).bands; const band = g.querySelectorAll('path')[1];
    check(`${n.id} bands`, bands ? sameD(band?.getAttribute('d') ?? null, bands) : !band, { got: band?.getAttribute('d'), bands });
  }
  const cls = (id: string) => sel(id)?.getAttribute('class') ?? '';
  // Class hooks: kind (safe token only), selected, group and faded.
  check('safe kind class', /kind--basic\b/.test(cls('k')) && /kind--basic\b/.test(cls('ch')), [cls('k'), cls('ch')]);
  check('unsafe kind has no kind class', !/kind--/.test(cls('u')), cls('u'));
  check('selected hook', /selected/.test(cls('k')) && !/selected/.test(cls('u')), [cls('k'), cls('u')]);
  check('group (frame) hook', /(^|\s)[\w-]*group\b/.test(cls('g')) && !/group\b/.test(cls('ch')), { g: cls('g'), ch: cls('ch') });
  const order = [...mm.querySelectorAll('[data-minimap-node]')].map(e => e.getAttribute('data-minimap-node'));
  check('frame drawn before its child', order.indexOf('g') < order.indexOf('ch'), order);
  // Trace: off-trace nodes faded, traced nodes not.
  const traced = canvas.trace('k'); await frames();
  const onTrace = new Set(traced ? [...(traced as unknown as { nodes: Iterable<string> }).nodes] : []);
  check('trace pinned', onTrace.has('k'), traced);
  for (const n of nodes) { const faded = /faded/.test(cls(n.id)); check(`${n.id} faded=${!onTrace.has(n.id)}`, faded === !onTrace.has(n.id), { cls: cls(n.id), onTrace: [...onTrace] }); }
  return { failures, out: { order, classes: Object.fromEntries(nodes.map(n => [n.id, cls(n.id)])), onTrace: [...onTrace] } };
}
Object.assign(window, { probe: { ready: true, run, destroy: () => canvas.destroy() } });
