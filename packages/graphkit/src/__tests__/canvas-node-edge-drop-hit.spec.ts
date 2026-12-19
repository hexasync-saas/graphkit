import { JSDOM } from 'jsdom';
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasEdge } from '../canvas.js';
import { mapSvgPresentationAttributes } from './svg-presentation-style.js';

function fixture(edges: WorkflowCanvasEdge[], shadow = false) {
  const dom = new JSDOM('<div id="host"></div>', { pretendToBeVisual: true });
  const doc = dom.window.document; const host = doc.querySelector<HTMLElement>('#host')!; mapSvgPresentationAttributes(dom.window as unknown as Window & typeof globalThis);
  const tree = shadow ? host.attachShadow({ mode: 'open' }) : host; const container = doc.createElement('div'); tree.append(container);
  const request = vi.fn((_drop: { edgeId: string }) => 'cancelled' as const);
  const canvas = createWorkflowCanvas(container, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 400, y: 0 } },
    { id: 'c', label: 'C', position: { x: 400, y: 200 } }, { id: 'm', label: 'M', position: { x: 0, y: 100 } },
  ], edges }, { jumps: false, onNodeDropOnEdge: request });
  const root = container.querySelector<HTMLElement>('.graphkit-canvas')!; const node = container.querySelector<HTMLElement>('[data-node-id=m]')!;
  const svg = container.querySelector<SVGSVGElement>('[data-workflow-scene] > svg:not([data-workflow-edge-layer])')!;
  let distance = 0; let enabled = true;
  Object.defineProperty(doc, 'elementsFromPoint', { value: () => [node] });
  Object.defineProperty(svg, 'getScreenCTM', { value: () => ({ inverse: () => ({}) }) });
  Object.defineProperty(svg, 'createSVGPoint', { value: () => ({ x: 0, y: 0, matrixTransform: () => ({ x: 1, y: distance }) }) });
  Object.defineProperty(dom.window.SVGElement.prototype, 'isPointInStroke', { configurable: true, value(this: SVGPathElement, point: DOMPoint) { const width = Number.parseFloat(this.style.strokeWidth || this.getAttribute('stroke-width') || '0'); return enabled && point.y <= width / 2; } });
  const pointer = (type: string) => { const event = new dom.window.MouseEvent(type, { bubbles: true, button: 0, clientX: 210, clientY: 60 }); Object.defineProperty(event, 'pointerId', { value: 1 }); return event; };
  // Give the move nonzero screen displacement, without assuming the element geometry.
  const begin = () => { const down = new dom.window.MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 10, clientY: 110 }); Object.defineProperty(down, 'pointerId', { value: 1 }); node.dispatchEvent(down); root.dispatchEvent(pointer('pointermove')); };
  const end = () => root.dispatchEvent(pointer('pointerup'));
  return { dom, doc, host, tree, container, canvas, node, request, begin, end, setDistance: (value: number) => { distance = value; }, setProbeEnabled: (value: boolean) => { enabled = value; }, close: () => { canvas.destroy(); dom.window.close(); } };
}

it('uses the current effective width for the captured path and ignores a disabled hit', () => {
  for (const [width, expected] of [[undefined, true], [30, true], [0, false]] as const) {
    const f = fixture([{ id: 'e', source: 'a', target: 'b', ...(width === undefined ? {} : { interactionWidth: width }) }]);
    try { f.setDistance(width === 0 ? 0 : 9); f.begin(); f.end(); expect(f.request.mock.calls.length).toBe(expected ? 1 : 0); } finally { f.close(); }
  }
});

it('uses current stacking order rather than graph order for overlapping captured paths', () => {
  const f = fixture([{ id: 'low', source: 'a', target: 'b', zIndex: 0 }, { id: 'high', source: 'a', target: 'b', zIndex: 10 }]);
  try { f.begin(); f.end(); expect(f.request.mock.calls[0]![0].edgeId).toBe('high'); } finally { f.close(); }
});

it('does not offer captured geometry after an edge is retargeted or replaced under the same ID', () => {
  for (const mode of ['retarget', 'replace'] as const) {
    const f = fixture([{ id: 'e', source: 'a', target: 'b' }]);
    try {
      f.begin();
      if (mode === 'retarget') f.canvas.graphState.updateEdge('e', { source: 'b', target: 'c' });
      else { f.canvas.graphState.removeEdge('e'); f.canvas.graphState.addEdge({ id: 'e', source: 'a', target: 'b' }); }
      f.end(); expect(f.request).not.toHaveBeenCalled();
    } finally { f.close(); }
  }
});

it('uses the current shadow-root hit list for a live edge', () => {
  const f = fixture([{ id: 'e', source: 'a', target: 'b' }], true);
  try {
    f.setProbeEnabled(false); const hit = f.container.querySelector('[data-edge-hit=e]')!;
    Object.defineProperty(f.tree, 'elementsFromPoint', { value: () => [f.node, hit] });
    f.begin(); f.end(); expect(f.request).toHaveBeenCalledOnce();
  } finally { f.close(); }
});

it('uses updated width and stacking without discarding a metadata-only update', () => {
  const f = fixture([{ id: 'low', source: 'a', target: 'b', zIndex: 0 }, { id: 'high', source: 'a', target: 'b', zIndex: 10 }]);
  try {
    f.setDistance(12); f.begin();
    f.canvas.graphState.updateEdge('low', { interactionWidth: 30, zIndex: 20, label: 'new metadata' });
    f.end(); expect(f.request.mock.calls[0]![0].edgeId).toBe('low');
  } finally { f.close(); }
});

it('respects a current host CSS hit-width override and pointer-events none', () => {
  for (const disabled of [false, true]) {
    const f = fixture([{ id: 'e', source: 'a', target: 'b' }]);
    try {
      f.setDistance(12); f.begin();
      const hit = f.container.querySelector<SVGPathElement>('[data-edge-hit=e]')!;
      hit.style.strokeWidth = '30px'; if (disabled) hit.style.pointerEvents = 'none';
      f.end(); expect(f.request.mock.calls.length).toBe(disabled ? 0 : 1);
    } finally { f.close(); }
  }
});

it('does not offer a captured edge retargeted during hit testing', () => {
  const f = fixture([{ id: 'e', source: 'a', target: 'b' }]);
  try {
    f.begin(); let armed = true; const original = f.dom.window.getComputedStyle.bind(f.dom.window);
    f.dom.window.getComputedStyle = ((element: Element, pseudo?: string | null) => {
      if (armed && element.getAttribute('data-edge-hit') === 'e') { armed = false; f.canvas.graphState.updateEdge('e', { source: 'b', target: 'c' }); }
      return original(element, pseudo);
    }) as typeof f.dom.window.getComputedStyle;
    f.end(); expect(f.request).not.toHaveBeenCalled();
  } finally { f.close(); }
});
