import {createWorkflowCanvas, type WorkflowCanvasRendererContext} from '../src/canvas.js';
import {createWorkflowRendererRegistry} from '../src/renderer-registry.js';
// F33: a captured straight edge path whose `view-box` clip stays fixed in its SVG viewport while the
// live path translates during the drag. The oracle is the native hit of the real path, measured before translation.
// WORKFLOW_VIEWBOX_SHAPE extends the case to dashed, curved and self-transformed captured paths (same oracle).
const shapes: Record<string, {d: string; shifted: string; style?: Record<string, string>}> = {
  straight: {d: 'M100 120 L400 120', shifted: 'M100 40 L400 40'},
  dashed: {d: 'M100 120 L400 120', shifted: 'M100 40 L400 40', style: {strokeDasharray: '14 9', strokeDashoffset: '3'}},
  curved: {d: 'M100 120 C180 40 320 200 400 120', shifted: 'M100 40 C180 -40 320 120 400 40'},
  transformed: {d: 'M100 120 L400 120', shifted: 'M100 40 L400 40', style: {transformBox: 'fill-box', transformOrigin: '50% 50%', transform: 'rotate(7deg) translate(4px, -6px)'}},
};
const shape = () => shapes[new URLSearchParams(location.search).get('shape') ?? 'straight']!;
let canvas: ReturnType<typeof createWorkflowCanvas> | undefined; let container: HTMLElement; let shell: HTMLElement; let requests: string[] = [];
const init = (tree: string, zoom: number, x: number, y: number, clip: string) => {
  canvas?.destroy(); shell?.remove(); requests = [];
  shell = document.createElement('div'); document.querySelector('#host')!.append(shell); shell.style.width = '800px'; shell.style.height = '600px';
  const shadow = tree === 'light' ? undefined : shell.attachShadow({mode: tree as 'open' | 'closed'});
  container = document.createElement('div'); container.style.width = '800px'; container.style.height = '600px'; (shadow ?? shell).append(container);
  const renderers = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
  renderers.register('edge', 'line', (_g, ctx) => { ctx.commands.setEdgeInteractionPath!(shape().d); return {update() {}, dispose() {}}; });
  canvas = createWorkflowCanvas(container, {nodes: [{id: 'a', label: 'A', position: {x: 0, y: 0}, width: 40, height: 40, cardLook: {}}, {id: 'b', label: 'B', position: {x: 500, y: 0}, width: 40, height: 40, cardLook: {}}, {id: 'm', label: 'M', position: {x: 100, y: 200}, width: 40, height: 40, cardLook: {}}], edges: [{id: 'low', source: 'a', target: 'b', type: 'line'}]}, {renderers, jumps: false, onNodeContentOverflow: () => {}, onNodeDropOnEdge: drop => { requests.push(drop.edgeId); return 'cancelled'; }});
  canvas.setViewport({x, y, zoom});
  const path = container.querySelector<SVGPathElement>('[data-edge-hit=low]')!; path.style.clipPath = clip; Object.assign(path.style, shape().style ?? {});
};
const hit = () => container.querySelector<SVGPathElement>('[data-edge-hit=low]')!;
const start = () => { const r = container.querySelector<HTMLElement>('[data-node-id=m]')!.getBoundingClientRect(); return {x: r.left + r.width / 2, y: r.top + r.height / 2}; };
const point = (x: number, y: number) => { const p = new DOMPoint(x, y).matrixTransform(hit().getScreenCTM()!); return {x: p.x, y: p.y}; };
// Native truth for the captured geometry at the release point, measured on the real path before it moves.
const oracle = (x: number, y: number) => { const element = hit(); return ((element.getRootNode() as Document | ShadowRoot).elementsFromPoint(x, y)).includes(element); };
const shift = () => hit().setAttribute('d', shape().shifted);
// A point at a fraction of the captured path, offset along local y, in client coordinates.
const along = (fraction: number, dy: number) => { const e = hit(); const p = e.getPointAtLength(e.getTotalLength() * fraction); return point(p.x, p.y + dy); };
const mutations: string[] = []; let observer: MutationObserver | undefined;
const watch = () => { mutations.length = 0; observer?.disconnect(); observer = new MutationObserver(records => { for (const r of records) for (const n of r.addedNodes) if (n instanceof SVGPathElement && !n.hasAttribute('data-edge-hit')) mutations.push(n.outerHTML); }); observer.observe(container, {childList: true, subtree: true}); };
const probes = () => { mutations.push(...(observer?.takeRecords() ?? []).flatMap(r => [...r.addedNodes].filter(n => n instanceof SVGPathElement && !(n as Element).hasAttribute('data-edge-hit')).map(n => (n as Element).outerHTML))); return container.querySelectorAll('path:not([data-edge-hit])').length; };
// Overflow measurement creates one Range per card text node; counting createRange observes measurement passes.
let ranges = 0; const createRange = Document.prototype.createRange; Document.prototype.createRange = function (this: Document) { ranges++; return createRange.call(this); };
const settle = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
const touchCard = () => { const node = container.querySelector<HTMLElement>('[data-node-id=m]')!; node.append(document.createElement('span')); node.lastElementChild!.remove(); };
Object.assign(window, {fixture: {ranges: () => ranges, settle, touchCard, init, start, point, along, oracle, shift, watch, probes, requests: () => requests, graph: () => canvas!.graphState.getNode('m')!.position}});
document.fonts.ready.then(() => { document.querySelector('#result')!.textContent = 'ready'; });
