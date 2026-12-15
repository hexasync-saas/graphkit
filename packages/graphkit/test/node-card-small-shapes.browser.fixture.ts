import { createWorkflowCanvas, type WorkflowCanvasNode } from '../src/canvas.js';
// F18: fixed small cards for every built-in shape keep host geometry; overflow is reported, not resized away.
const host = document.querySelector<HTMLElement>('#host')!;
const shapes = ['rect', 'stadium', 'hexagon', 'diamond', 'ellipse', 'delay', 'subroutine'] as const;
// `long`: icon + 12-character title wraps into a column far taller than 48 px, so it must overflow.
// `fit`: a one-character title (~9×19 px) provably fits every 60×48 outline, so it must fit.
const cases = [['long', 60, 48, { title: 'Fetch orders', icon: 'X' }], ['fit', 60, 48, { title: 'A' }], ['tiny', 8, 6, { title: 'Fetch orders', icon: 'X' }]] as const;
const nodes: WorkflowCanvasNode[] = shapes.flatMap((shape, i) => cases.map(([name, w, h, cardLook], j) => ({ id: `${shape}-${name}`, shape, position: { x: 20 + i * 100, y: 20 + j * 100 }, width: w, height: h, cardLook })));
const reports = new Map<string, { status: string; contentBounds: unknown }>();
const run = () => {
  const canvas = createWorkflowCanvas(host, { nodes, edges: [] }, { jumps: false, onNodeContentOverflow: result => reports.set(result.id, { status: result.status, contentBounds: result.contentBounds }) });
  canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  Object.assign(window, { fixture: {
    read: () => nodes.map(({ id, width, height, cardLook }) => {
      const element = host.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(id)}"]`)!;
      const box = element.getBoundingClientRect(); const outline = element.querySelector<SVGGraphicsElement>('[data-node-shape]')?.getBBox();
      const title = element.querySelector<HTMLElement>('[data-card-field=title]');
      return { id, expectedTitle: cardLook?.title, width, height, w: box.width, h: box.height, outline: outline && { w: outline.width, h: outline.height }, title: title?.textContent, label: element.querySelector('[data-workflow-node-card]')?.getAttribute('aria-label'), status: reports.get(id)?.status, contentBounds: reports.get(id)?.contentBounds };
    }),
    destroy: () => canvas.destroy(),
  } });
};
void document.fonts.ready.then(run);
