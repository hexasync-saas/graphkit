// F21 (story 6-3): fixed-size cards (explicit width/height or fixed px style) for every built-in shape.
import { createWorkflowCanvas, type WorkflowCanvasNode } from '../src/canvas.js';
const params = new URLSearchParams(location.search);
if (!params.has('observer')) Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: undefined });
if (params.has('no-typed')) Object.defineProperty(HTMLElement.prototype, 'computedStyleMap', { configurable: true, value: undefined });
const host = document.querySelector<HTMLElement>('#host')!; host.style.cssText = 'width:1600px;height:900px';
const shapes = ['rect', 'stadium', 'hexagon', 'diamond', 'ellipse', 'delay', 'subroutine'] as const;
const sizing = params.get('sizing') ?? 'props';
const W = 260, H = 140;
const make = (title: string): WorkflowCanvasNode[] => shapes.map((shape, i) => ({ id: shape, shape, position: { x: 20 + (i % 4) * 300, y: 20 + Math.floor(i / 4) * 200 },
  ...(sizing === 'props' ? { width: W, height: H } : { style: { width: `${W}px`, height: `${H}px` } }), cardLook: { title, icon: 'T', subtitle: 'Item' } }));
let nodes = make('Fetch');
const reports = new Map<string, string>();
const errors: string[] = []; window.addEventListener('error', event => errors.push(event.message));
const canvas = createWorkflowCanvas(host, { nodes, edges: [] }, { jumps: false, controlled: { nodes: params.has('controlled') }, onNodeContentOverflow: result => reports.set(result.id, result.status) });
canvas.setViewport({ x: 0, y: 0, zoom: 1 });
Object.assign(window, { fixture: {
  read() {
    return shapes.map(id => {
      const element = host.querySelector<HTMLElement>(`[data-node-id="${id}"]`)!; const box = element.getBoundingClientRect(); const zoom = canvas.getViewport().zoom;
      const path = element.querySelector<SVGGraphicsElement & SVGGeometryElement>('[data-node-shape]'); const outline = path?.getBBox();
      const matrix = path?.getScreenCTM()?.inverse();
      const fields = [...element.querySelectorAll<HTMLElement>(zoom < 0.75 ? '[data-card-overview] [data-card-field]' : '[data-card-rows] [data-card-field]')].filter(field => field.getClientRects().length).map(field => {
        const r = field.getBoundingClientRect();
        const inside = !path || !matrix ? r.left >= box.left - .5 && r.right <= box.right + .5 && r.top >= box.top - .5 && r.bottom <= box.bottom + .5
          : [[r.left, r.top], [r.right, r.top], [r.left, r.bottom], [r.right, r.bottom]].every(([x, y]) => path.isPointInFill(new DOMPoint(x, y).matrixTransform(matrix)));
        return { field: field.dataset.cardField, inside };
      });
      return { id, inline: element.getAttribute('style'), computed: (({ width, height, minWidth, maxWidth, boxSizing, aspectRatio }) => ({ width, height, minWidth, maxWidth, boxSizing, aspectRatio }))(getComputedStyle(element)), w: box.width / zoom, h: box.height / zoom, outline: outline && { w: outline.width, h: outline.height }, fields, status: reports.get(id), snapshot: (({ width, height }) => ({ width, height }))(canvas.getSnapshot().nodes.find(n => n.id === id) as { width?: number; height?: number }) };
    });
  },
  zoom(z: number) { canvas.setViewport({ x: 0, y: 0, zoom: z }); },
  longTitle() { nodes = make('Fetch every open sales order and reconcile the inventory ledger for each warehouse location. '.repeat(6)); canvas.setGraph({ nodes, edges: [] }); },
  errors: () => [...errors],
  destroy() { canvas.destroy(); },
} });
void document.fonts.ready.then(() => { document.querySelector('#result')!.textContent = 'ready'; });
