import { JSDOM } from 'jsdom';
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
import { applyPathEdit, planInsertExistingNodeOnEdge } from '../path-editing.js';
import { mapSvgPresentationAttributes } from './svg-presentation-style.js';

it('does not offer an edge hidden during a drag using its captured path', () => {
  const dom = new JSDOM('<div id="host"></div>', { pretendToBeVisual: true }); const doc = dom.window.document; const host = doc.querySelector<HTMLElement>('#host')!;
  const request = vi.fn(() => 'cancelled' as const);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 400, y: 0 } }, { id: 'm', label: 'M', position: { x: 0, y: 100 } }], edges: [{ id: 'ab', source: 'a', target: 'b' }] }, { onNodeDropOnEdge: request });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const node = host.querySelector<HTMLElement>('[data-node-id=m]')!; const svg = host.querySelector<SVGSVGElement>('svg')!;
  Object.defineProperty(doc, 'elementsFromPoint', { value: () => [node] });
  Object.defineProperty(svg, 'getScreenCTM', { value: () => ({ inverse: () => ({}) }) });
  Object.defineProperty(svg, 'createSVGPoint', { value: () => ({ x: 0, y: 0, matrixTransform: () => ({ x: 1, y: 1 }) }) });
  Object.defineProperty(dom.window.SVGElement.prototype, 'isPointInStroke', { configurable: true, value: () => true });
  const pointer = (type: string, x: number, y: number) => { const event = new dom.window.MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y }); Object.defineProperty(event, 'pointerId', { value: 1 }); return event; };
  try {
    node.dispatchEvent(pointer('pointerdown', 10, 110)); root.dispatchEvent(pointer('pointermove', 210, 60));
    canvas.graphState.updateEdge('ab', { hidden: true }); root.dispatchEvent(pointer('pointerup', 210, 60));
    expect(request).not.toHaveBeenCalled(); expect(canvas.graphState.getNode('m')!.position).toEqual({ x: 200, y: 50 });
  } finally { canvas.destroy(); dom.window.close(); }
});

it('offers a dragged node and its proposed position to the host before committing on an edge', () => {
  const dom = new JSDOM('<div id="host"></div>', { pretendToBeVisual: true });
  const doc = dom.window.document; const host = doc.querySelector<HTMLElement>('#host')!;
  const request = vi.fn((_drop: { nodeId: string; edgeId: string; afterMove: unknown }) => 'cancelled' as const);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 400, y: 0 } }, { id: 'm', label: 'M', position: { x: 0, y: 100 } }], edges: [{ id: 'ab', source: 'a', target: 'b' }] }, { onNodeDropOnEdge: request });
  try {
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const node = host.querySelector<HTMLElement>('[data-node-id=m]')!; const edge = host.querySelector('[data-edge-hit=ab]')!;
    Object.defineProperty(doc, 'elementsFromPoint', { value: () => [node, edge] });
    const pointer = (type: string, x: number, y: number) => { const event = new dom.window.MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y }); Object.defineProperty(event, 'pointerId', { value: 1 }); return event; };
    node.dispatchEvent(pointer('pointerdown', 10, 110)); root.dispatchEvent(pointer('pointermove', 210, 60)); root.dispatchEvent(pointer('pointerup', 210, 60));
    expect(request).toHaveBeenCalledOnce(); expect(request.mock.calls[0]![0]).toMatchObject({ nodeId: 'm', edgeId: 'ab', afterMove: { nodes: expect.arrayContaining([expect.objectContaining({ id: 'm', position: { x: 200, y: 50 } })]) } });
    expect(canvas.graphState.getNode('m')!.position).toEqual({ x: 0, y: 100 });
  } finally { canvas.destroy(); dom.window.close(); }
});

it('atomically splits an edge on a real drag at the zoomed position when accepted', () => {
  const dom = new JSDOM('<div id="host"></div>', { pretendToBeVisual: true }); const doc = dom.window.document; const host = doc.querySelector<HTMLElement>('#host')!;
  let decision: 'accept' | 'reject' | 'defer' = 'reject'; let commits = 0;
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 400, y: 0 } }, { id: 'm', label: 'M', position: { x: 0, y: 100 }, handles: [{ id: 'i', kind: 'target', side: 'left' }, { id: 'o', kind: 'source', side: 'right' }] }], edges: [{ id: 'ab', source: 'a', target: 'b', sourceHandle: 'out', targetHandle: 'in', data: { kind: 'test' }, controlPoints: [{ x: 150, y: 30 }, { x: 300, y: 30 }] }] }, { onNodeDropOnEdge: ({ nodeId, edgeId, before, afterMove }) => {
    const plan = planInsertExistingNodeOnEdge({ nodes: [...afterMove.nodes], edges: [...afterMove.edges] }, { nodeId, edgeId, outgoingEdgeId: 'mb', inputHandle: 'i', outputHandle: 'o' });
    return applyPathEdit(canvas.graphState, { before: { nodes: [...before.nodes], edges: [...before.edges] }, after: plan.after }, () => decision);
  } });
  try {
    canvas.setViewport({ x: 10, y: 20, zoom: 2 }); canvas.graphState.subscribeChanges(() => commits++);
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const node = host.querySelector<HTMLElement>('[data-node-id=m]')!; const edge = host.querySelector('[data-edge-hit=ab]')!;
    Object.defineProperty(doc, 'elementsFromPoint', { value: () => [node, edge] });
    const drag = () => { const pointer = (type: string, x: number, y: number) => { const event = new dom.window.MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y }); Object.defineProperty(event, 'pointerId', { value: 1 }); return event; }; node.dispatchEvent(pointer('pointerdown', 10, 220)); root.dispatchEvent(pointer('pointermove', 410, 120)); root.dispatchEvent(pointer('pointerup', 410, 120)); };
    drag(); expect(canvas.graphState.getNode('m')!.position).toEqual({ x: 0, y: 100 }); expect(canvas.graphState.getSnapshot().edges).toHaveLength(1);
    decision = 'defer'; drag(); expect(canvas.graphState.getNode('m')!.position).toEqual({ x: 0, y: 100 }); expect(canvas.graphState.getSnapshot().edges).toHaveLength(1);
    decision = 'accept'; const beforeCommits = commits; drag(); const result = canvas.graphState.getSnapshot();
    expect(commits - beforeCommits).toBe(1); expect(result.nodes.find(item => item.id === 'm')!.position).toEqual({ x: 200, y: 50 });
    expect(result.edges).toEqual([expect.objectContaining({ id: 'ab', source: 'a', sourceHandle: 'out', target: 'm', targetHandle: 'i', data: { kind: 'test' } }), expect.objectContaining({ id: 'mb', source: 'm', sourceHandle: 'o', target: 'b', targetHandle: 'in', data: { kind: 'test' } })]);
    expect(result.edges.flatMap(item => item.controlPoints ?? [])).toEqual([{ x: 150, y: 30 }, { x: 300, y: 30 }]);
  } finally { canvas.destroy(); dom.window.close(); }
});

it('cancels the move if a host reports a commit without applying the split', () => {
  const dom = new JSDOM('<div id="host"></div>', { pretendToBeVisual: true }); const doc = dom.window.document; const host = doc.querySelector<HTMLElement>('#host')!;
  const errors: Error[] = []; dom.window.addEventListener('error', event => { errors.push(event.error); event.preventDefault(); });
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 400, y: 0 } }, { id: 'm', label: 'M', position: { x: 0, y: 100 } }], edges: [{ id: 'ab', source: 'a', target: 'b' }] }, { onNodeDropOnEdge: () => 'committed' });
  try {
    const events: string[] = []; canvas.on('move', event => events.push(event.type));
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const node = host.querySelector<HTMLElement>('[data-node-id=m]')!; const edge = host.querySelector('[data-edge-hit=ab]')!;
    Object.defineProperty(doc, 'elementsFromPoint', { value: () => [node, edge] });
    const pointer = (type: string, x: number, y: number) => { const event = new dom.window.MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y }); Object.defineProperty(event, 'pointerId', { value: 1 }); return event; };
    node.dispatchEvent(pointer('pointerdown', 10, 110)); root.dispatchEvent(pointer('pointermove', 210, 60)); root.dispatchEvent(pointer('pointerup', 210, 60));
    expect(errors[0]?.message).toMatch(/without applying/); expect(events.at(-1)).toBe('cancel'); expect(canvas.graphState.getNode('m')!.position).toEqual({ x: 0, y: 100 }); expect(node.style.left).toBe('0px');
  } finally { canvas.destroy(); dom.window.close(); }
});

it('detects reentrant graph changes when the host rejects the drop', () => {
  const dom = new JSDOM('<div id="host"></div>', { pretendToBeVisual: true }); const doc = dom.window.document; const host = doc.querySelector<HTMLElement>('#host')!;
  const errors: Error[] = []; dom.window.addEventListener('error', event => { errors.push(event.error); event.preventDefault(); });
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 400, y: 0 } }, { id: 'm', label: 'M', position: { x: 0, y: 100 } }], edges: [{ id: 'ab', source: 'a', target: 'b' }] }, { onNodeDropOnEdge: () => { canvas.graphState.updateNode('a', { label: 'Changed' }); return 'cancelled'; } });
  try {
    const events: string[] = []; canvas.on('move', event => events.push(event.type));
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const node = host.querySelector<HTMLElement>('[data-node-id=m]')!; const edge = host.querySelector('[data-edge-hit=ab]')!;
    Object.defineProperty(doc, 'elementsFromPoint', { value: () => [node, edge] });
    const pointer = (type: string, x: number, y: number) => { const event = new dom.window.MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y }); Object.defineProperty(event, 'pointerId', { value: 1 }); return event; };
    node.dispatchEvent(pointer('pointerdown', 10, 110)); root.dispatchEvent(pointer('pointermove', 210, 60)); root.dispatchEvent(pointer('pointerup', 210, 60));
    expect(errors[0]?.message).toMatch(/changed during/); expect(events.at(-1)).toBe('cancel'); expect(canvas.graphState.getNode('m')!.position).toEqual({ x: 0, y: 100 });
  } finally { canvas.destroy(); dom.window.close(); }
});

it('uses the edge geometry captured at gesture start when routing moves its live hit path', () => {
  const dom = new JSDOM('<div id="host"></div>', { pretendToBeVisual: true }); const doc = dom.window.document; const host = doc.querySelector<HTMLElement>('#host')!;
  mapSvgPresentationAttributes(dom.window as unknown as Window & typeof globalThis);
  const request = vi.fn((_drop: { edgeId: string }) => 'cancelled' as const);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 400, y: 0 } }, { id: 'm', label: 'M', position: { x: 0, y: 100 } }], edges: [{ id: 'ab', source: 'a', target: 'b' }] }, { onNodeDropOnEdge: request });
  try {
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const node = host.querySelector<HTMLElement>('[data-node-id=m]')!; const edge = host.querySelector<SVGPathElement>('[data-edge-hit=ab]')!; const svg = host.querySelector<SVGSVGElement>('[data-workflow-scene] > svg:not([data-workflow-edge-layer])')!;
    const original = edge.getAttribute('d'); expect(original).toBeTruthy();
    Object.defineProperty(doc, 'elementsFromPoint', { value: () => [node] });
    Object.defineProperty(svg, 'getScreenCTM', { value: () => ({ inverse: () => ({}) }) });
    Object.defineProperty(svg, 'createSVGPoint', { value: () => ({ x: 0, y: 0, matrixTransform: () => ({ x: 1, y: 1 }) }) });
    Object.defineProperty(dom.window.SVGElement.prototype, 'isPointInStroke', { configurable: true, value(this: SVGPathElement) { return this.getAttribute('d') === original; } });
    const pointer = (type: string, x: number, y: number) => { const event = new dom.window.MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y }); Object.defineProperty(event, 'pointerId', { value: 1 }); return event; };
    node.dispatchEvent(pointer('pointerdown', 10, 110)); root.dispatchEvent(pointer('pointermove', 210, 60)); edge.setAttribute('d', 'M 0 0 L 1 1'); root.dispatchEvent(pointer('pointerup', 210, 60));
    expect(request).toHaveBeenCalledOnce(); expect(request.mock.calls[0]![0].edgeId).toBe('ab'); expect(host.querySelectorAll('path[stroke="transparent"]')).toHaveLength(1);
  } finally { canvas.destroy(); dom.window.close(); }
});

it('does not offer a snapped stationary node for edge insertion', () => {
  const dom=new JSDOM('<div id="host"></div>',{pretendToBeVisual:true});const doc=dom.window.document;const host=doc.querySelector<HTMLElement>('#host')!;const onDrop=vi.fn(()=> 'cancelled' as const);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0}},{id:'b',label:'B',position:{x:400,y:0}},{id:'m',label:'M',selected:true,position:{x:100,y:100}}],edges:[{id:'ab',source:'a',target:'b'}]},{onNodeDropOnEdge:onDrop,snapGrid:[50,50],snapToGrid:true,gesture:{nodeDragThreshold:1}});
  const root=host.querySelector<HTMLElement>('.graphkit-canvas')!,node=host.querySelector<HTMLElement>('[data-node-id=m]')!,edge=host.querySelector('[data-edge-hit=ab]')!;
  Object.defineProperty(doc,'elementsFromPoint',{value:()=>[edge]});
  const pointer=(type:string,x:number)=>{const event=new dom.window.MouseEvent(type,{bubbles:true,button:0,clientX:x,clientY:100});Object.defineProperty(event,'pointerId',{value:1});return event;};
  try {canvas.setViewport({x:0,y:0,zoom:1});node.dispatchEvent(pointer('pointerdown',100));root.dispatchEvent(pointer('pointermove',110));root.dispatchEvent(pointer('pointerup',110));expect(onDrop).not.toHaveBeenCalled();expect(canvas.graphState.getNode('m')?.position).toEqual({x:100,y:100});} finally {canvas.destroy();dom.window.close();}
});
