// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
import { routeEdges, routeThroughControlPoints } from '../routing/index.js';
import { deserializeWorkflowGraph, serializeWorkflowGraph } from '../graph-serialization.js';

function setup(options: Parameters<typeof createWorkflowCanvas>[2] = {}) {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 40, height: 40 },
    { id: 'obstacle', label: 'Obstacle', position: { x: 120, y: 0 }, width: 40, height: 40 },
    { id: 'b', label: 'B', position: { x: 240, y: 0 }, width: 40, height: 40 },
  ], edges: [{ id: 'ab', source: 'a', target: 'b', editable: true, label: 'Edge', controlPoints: [{ x: 140, y: 100 }] }] }, { jumps: false, ...options });
  canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  const control = () => host.querySelector<SVGElement>('[data-edge-control="ab"][data-control-index="0"]')!;
  return { canvas, host, root, control };
}
function pointer(type: string, x: number, y: number) { const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y }); Object.defineProperty(event, 'pointerId', { value: 7 }); return event; }

describe('editable edge geometry', () => {
  it('ignores pointer events without an ID when no gesture is active', () => {
    const { canvas, host, root, control } = setup(); const events: string[] = [];
    canvas.on('edgeGeometry', event => events.push(event.type));
    try {
      root.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 10, clientY: 20 }));
      root.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 10, clientY: 20 }));
      expect(events).toEqual([]);
      control().dispatchEvent(pointer('pointerdown', 140, 100)); root.dispatchEvent(pointer('pointermove', 150, 100)); root.dispatchEvent(pointer('pointerup', 150, 100));
      expect(events).toEqual(['start', 'progress', 'end']);
      expect(canvas.getSnapshot().edges[0]?.controlPoints).toEqual([{ x: 150, y: 100 }]);
    } finally { canvas.destroy(); host.remove(); }
  });
  it('does not treat an unrelated window event without a pointer ID as a secondary touch', () => {
    const { canvas, host, root } = setup();
    try {
      root.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 100, clientY: 100 }));
      window.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 150, clientY: 100 }));
      expect(canvas.getViewport()).toEqual({ x: 0, y: 0, zoom: 1 });
      root.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 100, clientY: 100 }));
    } finally { canvas.destroy(); host.remove(); }
  });
  it('keeps pane touch navigation when SVG screen geometry is unavailable', () => {
    const { canvas, host, root } = setup(); const scene = root.querySelector<HTMLElement>('[data-workflow-scene]')!; const events: string[] = [];
    canvas.on('edgeGeometry', event => events.push(event.type));
    const touch = (type: string, x: number) => {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: 100 });
      Object.defineProperties(event, { pointerId: { value: 7 }, pointerType: { value: 'touch' }, isPrimary: { value: true } });
      return event;
    };
    try {
      scene.dispatchEvent(touch('pointerdown', 140)); root.dispatchEvent(touch('pointermove', 160)); root.dispatchEvent(touch('pointerup', 160));
      expect(events).toEqual([]); expect(canvas.getViewport().x).toBe(20);
    } finally { canvas.destroy(); host.remove(); }
  });
  it.each([false, true])('ignores a secondary touch, leaving a subsequent primary edit available (controlled=%s)', controlled => {
    const { canvas, host, root, control } = setup({ controlled: { edges: controlled } }); const events: string[] = []; let bubbled = 0;
    canvas.on('edgeGeometry', event => events.push(event.type)); host.addEventListener('pointerdown', () => { bubbled++; });
    const down = (pointerType: string, isPrimary: boolean) => { const event = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, clientX: 140, clientY: 100 }); Object.defineProperties(event, { pointerId: { value: 7 }, pointerType: { value: pointerType }, isPrimary: { value: isPrimary } }); control().dispatchEvent(event); return event; };
    try {
      const secondary = down('touch', false); expect(secondary.defaultPrevented).toBe(false); expect(bubbled).toBe(1); expect(events).toEqual([]);
      const primary = down('touch', true); expect(primary.defaultPrevented).toBe(true); expect(events).toEqual(['start']); root.dispatchEvent(pointer('pointercancel', 140, 100)); expect(events).toEqual(['start', 'cancel']);
    } finally { canvas.destroy(); host.remove(); }
  });
  it.each(['mouse', 'pen'])('does not apply the touch-only guard to %s', pointerType => {
    const { canvas, host, root, control } = setup(); const events: string[] = []; canvas.on('edgeGeometry', event => events.push(event.type));
    try {
      const event = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, clientX: 140, clientY: 100 });
      Object.defineProperties(event, { pointerId: { value: 7 }, pointerType: { value: pointerType }, isPrimary: { value: false } }); control().dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true); expect(events).toEqual(['start']); root.dispatchEvent(pointer('pointercancel', 140, 100));
    } finally { canvas.destroy(); host.remove(); }
  });
  it.each([false, true])('leaves modified, composing and host-cancelled point keys to the host (controlled=%s)', controlled => {
    const { canvas, host, control } = setup({ controlled: { edges: controlled } }); const events: string[] = []; canvas.on('edgeGeometry', event => events.push(event.type));
    try {
      for (const init of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { isComposing: true }]) { const event = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true, ...init }); control().dispatchEvent(event); expect(event.defaultPrevented).toBe(false); }
      const block = (event: Event) => event.preventDefault(); host.addEventListener('keydown', block, true); const cancelled = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }); control().dispatchEvent(cancelled); host.removeEventListener('keydown', block, true);
      expect(events).toEqual([]); expect(canvas.getSnapshot().edges[0]?.controlPoints).toEqual([{ x: 140, y: 100 }]);
      const plain = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }); control().dispatchEvent(plain); expect(plain.defaultPrevented).toBe(true); expect(events).toEqual(['start', 'end']);
      if (!controlled) expect(canvas.getSnapshot().edges[0]?.controlPoints).toEqual([{ x: 141, y: 100 }]);
    } finally { canvas.destroy(); host.remove(); }
  });
  it.each([false,true])('tracks viewport changes while dragging a control point (controlled=%s)',controlled => {
    for (const [viewport, expected] of [[{x:20,y:0,zoom:1},{x:121,y:100}],[{x:0,y:0,zoom:2},{x:70.5,y:50}]] as const) {
      const {canvas,host,root,control}=setup({controlled:{edges:controlled},snapGrid:[10,10]});const points: {x:number;y:number}[]=[];
      canvas.on('edgeGeometry',event=>{if(event.type==='progress')points.push(event.controlPoints[0]!);});
      control().dispatchEvent(pointer('pointerdown',140,100));canvas.setViewport(viewport);root.dispatchEvent(pointer('pointermove',141,100));
      expect(points.at(-1)).toEqual(expected);root.dispatchEvent(pointer('pointercancel',141,100));
      expect(canvas.getSnapshot().edges[0]?.controlPoints).toEqual([{x:140,y:100}]);canvas.destroy();host.remove();
    }
  });
  it('updates a control point via keyboard, preserves labels and marker, and restores the graph', () => {
    const { canvas, host, control } = setup();
    control().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }));
    expect(canvas.getSnapshot().edges[0]?.controlPoints).toEqual([{ x: 160, y: 100 }]);
    expect(host.querySelector('[data-edge-id="ab"]')?.getAttribute('d')).toContain('160,100');
    expect(host.querySelector('[data-edge-id="ab"]')?.getAttribute('marker-end')).toMatch(/url/);
    expect(host.querySelector('[data-edge-hit="ab"]')?.getAttribute('d')).toBe(host.querySelector('[data-edge-id="ab"]')?.getAttribute('d'));
    expect(host.querySelector('[data-edge-label="ab"]')?.getAttribute('x')).toBeTruthy();
    const saved = serializeWorkflowGraph(canvas.getSnapshot(), canvas.getViewport());
    expect(deserializeWorkflowGraph(saved).graph.edges[0]).toMatchObject({ controlPoints: [{ x: 160, y: 100 }] });
    canvas.destroy(); host.remove();
  });
  it('previews a drag, detects crossing an obstacle, and rolls back cancellation', () => {
    const { canvas, host, root, control } = setup(); const events: string[] = [];
    const initialPath = host.querySelector('[data-edge-id="ab"]')?.getAttribute('d');
    canvas.on('edgeGeometry', (event) => events.push(event.type));
    control().dispatchEvent(pointer('pointerdown', 140, 100)); root.dispatchEvent(pointer('pointermove', 140, 20));
    expect(host.querySelector('[data-edge-id="ab"]')?.getAttribute('data-route-clear')).toBe('false');
    expect(canvas.getSnapshot().edges[0]?.controlPoints).toEqual([{ x: 140, y: 100 }]);
    root.dispatchEvent(pointer('pointercancel', 140, 20));
    expect(host.querySelector('[data-edge-id="ab"]')?.getAttribute('d')).toBe(initialPath);
    expect(events).toEqual(['start', 'progress', 'cancel']); canvas.destroy(); host.remove();
  });
  it('keeps controlled geometry unchanged after rejection and preserves it when endpoints move', () => {
    const { canvas, host, root, control } = setup({ controlled: { edges: true }, onChange: () => false });
    const events: string[] = []; canvas.on('edgeGeometry', (event) => events.push(event.type));
    control().dispatchEvent(pointer('pointerdown', 140, 100)); root.dispatchEvent(pointer('pointermove', 150, 90)); root.dispatchEvent(pointer('pointerup', 150, 90));
    expect(events.at(-1)).toBe('cancel'); expect(canvas.getSnapshot().edges[0]?.controlPoints).toEqual([{ x: 140, y: 100 }]);
    canvas.graphState.updateNode('b', { position: { x: 300, y: 0 } });
    expect(host.querySelector('[data-edge-id="ab"]')?.getAttribute('d')).toContain('140,100'); canvas.destroy(); host.remove();
  });
  it('emits proposed rather than cancellation while a controlled host waits to apply changes', () => {
    const { canvas, host, control } = setup({ controlled: { edges: true } }); const events: string[] = [];
    canvas.on('edgeGeometry', (event) => events.push(`${event.type}:${event.outcome ?? ''}`));
    control().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(events).toEqual(['start:', 'end:proposed']); expect(canvas.getSnapshot().edges[0]?.controlPoints).toEqual([{ x: 140, y: 100 }]);
    expect(canvas.addEdgeControlPoint('ab', { x: 160, y: 120 })).toBe('proposed');
    canvas.destroy(); host.remove();
  });
  it('inserts a control point at a requested position in the route', () => {
    const { canvas, host } = setup();
    expect(canvas.addEdgeControlPoint('ab', { x: 80, y: 80 }, 0)).toBe('committed');
    expect(canvas.getSnapshot().edges[0]?.controlPoints).toEqual([{ x: 80, y: 80 }, { x: 140, y: 100 }]);
    expect(() => canvas.addEdgeControlPoint('ab', { x: 100, y: 80 }, 3)).toThrow(/index/i);
    expect(canvas.getSnapshot().edges[0]?.controlPoints).toHaveLength(2);
    canvas.destroy(); host.remove();
  });
  it('cancels editing and reconciles graph even when a cancellation listener throws', () => {
    const { canvas, host, root, control } = setup();
    control().dispatchEvent(pointer('pointerdown', 140, 100)); root.dispatchEvent(pointer('pointermove', 150, 90));
    canvas.on('edgeGeometry', (event) => { if (event.type === 'cancel') throw new Error('cancel failed'); });
    expect(() => canvas.graphState.removeEdge('ab')).toThrow('cancel failed');
    expect(host.querySelector('[data-edge-id="ab"]')).toBeNull(); expect(canvas.getSnapshot().edges).toHaveLength(0);
    canvas.destroy(); host.remove();
  });

  it('commits pointer movement and isolates independent canvas instances', () => {
    const first = setup(); const second = setup();
    first.control().dispatchEvent(pointer('pointerdown', 140, 100)); first.root.dispatchEvent(pointer('pointermove', 180, 120)); first.root.dispatchEvent(pointer('pointerup', 180, 120));
    expect(first.canvas.getSnapshot().edges[0]?.controlPoints).toEqual([{ x: 180, y: 120 }]);
    expect(second.canvas.getSnapshot().edges[0]?.controlPoints).toEqual([{ x: 140, y: 100 }]);
    first.canvas.destroy(); second.canvas.destroy(); first.host.remove(); second.host.remove();
  });
  it('keeps parallel and self-edge geometry independent', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [
      { id: 'one', source: 'a', target: 'b', editable: true, controlPoints: [{ x: 120, y: 80 }] },
      { id: 'two', source: 'a', target: 'b', editable: true, controlPoints: [{ x: 120, y: 160 }] },
      { id: 'loop', source: 'a', target: 'a', editable: true, controlPoints: [{ x: -40, y: -70 }] },
    ] }, { jumps: false });
    expect(host.querySelector('[data-edge-id="one"]')?.getAttribute('d')).toContain('120,80');
    expect(host.querySelector('[data-edge-id="two"]')?.getAttribute('d')).toContain('120,160');
    expect(host.querySelector('[data-edge-id="loop"]')?.getAttribute('d')).toContain('-40,-70');
    expect(canvas.removeEdgeControlPoint('two', 0)).toBe('committed');
    expect(canvas.getSnapshot().edges.find((edge) => edge.id === 'one')?.controlPoints).toHaveLength(1);
    expect(canvas.getSnapshot().edges.find((edge) => edge.id === 'loop')?.controlPoints).toHaveLength(1);
    canvas.destroy(); host.remove();
  });

  it('reports custom routes entering the source or target interior', () => {
    const rects = [{ id: 'a', x: 0, y: 0, w: 100, h: 60 }, { id: 'b', x: 300, y: 0, w: 100, h: 60 }];
    const base = routeEdges(rects, [{ id: 'ab', source: 'a', target: 'b', sourcePort: 'right', targetPort: 'left' }]).get('ab')!;
    expect(routeThroughControlPoints(base, [{ x: 50, y: 30 }], rects, 'a', 'b').clear).toBe(false);
    expect(routeThroughControlPoints(base, [{ x: 350, y: 30 }], rects, 'a', 'b').clear).toBe(false);
  });
  it('cancels a control drag when a group hides an endpoint', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'g', label: 'G', position: { x: 0, y: 0 }, width: 200, height: 100, group: { expanded: true } },
      { id: 'a', label: 'A', parentId: 'g', position: { x: 10, y: 10 }, width: 30, height: 30 },
      { id: 'b', label: 'B', position: { x: 300, y: 0 }, width: 30, height: 30 },
    ], edges: [{ id: 'ab', source: 'a', target: 'b', editable: true, controlPoints: [{ x: 200, y: 150 }] }] }, { jumps: false });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const events: string[] = [];
    canvas.on('edgeGeometry', (event) => events.push(event.type));
    host.querySelector<SVGElement>('[data-edge-control="ab"]')!.dispatchEvent(pointer('pointerdown', 200, 150)); root.dispatchEvent(pointer('pointermove', 210, 160));
    const graph = canvas.getSnapshot(); canvas.setGraph({ ...graph, nodes: graph.nodes.map((node) => node.id === 'g' ? { ...node, group: { expanded: false } } : node) });
    expect(events.at(-1)).toBe('cancel'); expect(host.querySelector('[data-edge-control="ab"]')).toBeNull();
    expect(canvas.getSnapshot().edges[0]?.controlPoints).toEqual([{ x: 200, y: 150 }]); canvas.destroy(); host.remove();
  });

  it('does not flag the enclosing group as an obstacle for a custom route', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'g', label: 'Group', position: { x: 0, y: 0 }, width: 500, height: 300, group: { expanded: true } },
      { id: 'a', label: 'A', parentId: 'g', position: { x: 40, y: 80 }, width: 40, height: 40 },
      { id: 'b', label: 'B', parentId: 'g', position: { x: 400, y: 80 }, width: 40, height: 40 },
      { id: 'obstacle', label: 'Obstacle', parentId: 'g', position: { x: 220, y: 40 }, width: 40, height: 40 },
    ], edges: [{ id: 'ab', source: 'a', target: 'b', sourcePort: 'right', targetPort: 'left', editable: true, controlPoints: [{ x: 240, y: 140 }] }] }, { jumps: false });
    const path = () => host.querySelector('[data-edge-id="ab"]')!;
    expect(path().getAttribute('data-route-clear')).toBe('true');
    canvas.graphState.updateEdge('ab', { controlPoints: [{ x: 240, y: 60 }] });
    expect(path().getAttribute('data-route-clear')).toBe('false'); canvas.destroy(); host.remove();
  });

});

it('localizes the editable-edge collision description on the path and keyboard target at runtime', () => {
  const { canvas, host, root, control } = setup();
  control().dispatchEvent(pointer('pointerdown', 140, 100)); root.dispatchEvent(pointer('pointermove', 140, 20));
  const path = host.querySelector('[data-edge-id="ab"]')!; const hit = host.querySelector('[data-edge-hit="ab"]')!;
  expect(path.getAttribute('aria-label')).toContain('intersects an obstacle'); expect(hit.getAttribute('aria-label')).toContain('intersects an obstacle');
  canvas.setTexts({ edgeGeometry: { intersectsObstacle: 'cắt qua chướng ngại vật' } });
  expect(path.getAttribute('aria-label')).toContain('cắt qua chướng ngại vật'); expect(hit.getAttribute('aria-label')).toContain('cắt qua chướng ngại vật');
  root.dispatchEvent(pointer('pointercancel', 140, 20)); canvas.destroy(); host.remove();
});
