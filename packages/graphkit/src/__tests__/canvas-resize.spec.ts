// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

const make = (options: Parameters<typeof createWorkflowCanvas>[2] = {}) => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'n', label: 'Node', position: { x: 10, y: 20 }, width: 100, height: 50, selected: true, resizable: true, resizeConstraints: { minWidth: 80, maxWidth: 120 } }], edges: [] }, options);
  return { host, canvas, handle: host.querySelector<HTMLButtonElement>('[data-resize-handle="e"]')! };
};
const pointer = (type: string, x: number, y: number) => {
  const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y });
  Object.defineProperty(event, 'pointerId', { value: 7 });
  return event;
};

describe('canvas resize', () => {
  it.each([false,true])('leaves modified, composing and host-cancelled resize keys to the host (controlled=%s)', controlled => {
    const calls: Event[]=[];const events: string[]=[];const {host,canvas,handle}=make({controlled:{nodes:controlled},shouldResize:(_rect,_state,_direction,event)=>{if(event)calls.push(event);}});let bubbled=0;host.addEventListener('keydown',()=>bubbled++);canvas.on('resize',event=>events.push(event.type));
    try {for(const init of [{ctrlKey:true},{metaKey:true},{altKey:true},{isComposing:true}]){const event=new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true,...init});handle.dispatchEvent(event);expect(event.defaultPrevented).toBe(false);}
      const block=(event:Event)=>event.preventDefault();host.addEventListener('keydown',block,true);handle.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));host.removeEventListener('keydown',block,true);
      expect(bubbled).toBe(5);expect(calls).toEqual([]);expect(events).toEqual([]);expect(canvas.getSnapshot().nodes[0]!.width).toBe(100);
      const shift=new KeyboardEvent('keydown',{key:'ArrowRight',shiftKey:true,bubbles:true,cancelable:true});handle.dispatchEvent(shift);expect(shift.defaultPrevented).toBe(true);expect(calls).toEqual([shift]);expect(events).toEqual(['resizeStart','resize','resizeEnd']);expect(canvas.getSnapshot().nodes[0]!.width).toBe(controlled?100:110);
    } finally {canvas.destroy();host.remove();}
  });
  it.each([false,true])('uses current viewport coordinates while pointer resizing (controlled=%s)', controlled => {
    for (const [nextViewport, expected] of [[{x:20,y:0,zoom:1},81],[{x:0,y:0,zoom:2},91]] as const) {
      const {host,canvas,handle} = make({controlled:{nodes:controlled}}); canvas.setViewport({x:0,y:0,zoom:1});
      const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const element = host.querySelector<HTMLElement>('[data-node-id="n"]')!;
      handle.dispatchEvent(pointer('pointerdown',20,0)); canvas.setViewport(nextViewport);
      root.dispatchEvent(pointer('pointermove', nextViewport.zoom === 1 ? 21 : 22,0));
      expect(Number.parseFloat(element.style.width)).toBe(expected);
      root.dispatchEvent(pointer('pointercancel',nextViewport.zoom === 1 ? 21 : 22,0));
      expect(canvas.getSnapshot().nodes[0]?.width).toBe(100); canvas.destroy(); host.remove();
    }
  });
  it('uses the viewport at pointerdown when resizeStart changes it reentrantly', () => {
    const {host,canvas,handle} = make(); canvas.setViewport({x:0,y:0,zoom:1});
    canvas.on('resize', event => { if (event.type === 'resizeStart') canvas.setViewport({x:20,y:0,zoom:1}); });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    handle.dispatchEvent(pointer('pointerdown',20,0)); root.dispatchEvent(pointer('pointermove',21,0));
    expect(Number.parseFloat(host.querySelector<HTMLElement>('[data-node-id="n"]')!.style.width)).toBe(81);
    root.dispatchEvent(pointer('pointercancel',21,0)); canvas.destroy(); host.remove();
  });
  it('supports keyboard resizing, constraints and lifecycle', () => {
    const { host, canvas, handle } = make(); const events: string[] = [];
    canvas.on('resize', (event) => events.push(`${event.type}:${event.outcome ?? ''}`));
    expect(handle.getAttribute('aria-label')).toContain('Node');
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }));
    expect(canvas.getSnapshot().nodes[0]?.width).toBe(110);
    expect(events).toEqual(['resizeStart:', 'resize:', 'resizeEnd:committed']);
    canvas.destroy(); host.remove();
  });
  it.each(['destroy', 'host-change'] as const)('handles %s during keyboard resizeStart without moving a cancelled session', action => {
    const { host, canvas, handle } = make(); const errors: unknown[] = []; const events: string[] = [];
    const onError = (event: ErrorEvent) => { errors.push(event.error); event.preventDefault(); }; window.addEventListener('error', onError);
    canvas.on('resize', event => { events.push(event.type); if (event.type === 'resizeStart') { if (action === 'destroy') canvas.destroy(); else canvas.graphState.updateNode('n', { position: { x: 35, y: 20 } }); } });
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(errors).toEqual([]);
    expect(events).not.toContain('resize');
    if (action === 'host-change') { expect(canvas.getSnapshot().nodes[0]?.position).toEqual({ x: 35, y: 20 }); canvas.destroy(); }
    window.removeEventListener('error', onError); host.remove();
  });
  it.each(['keyboard', 'pointer'] as const)('does not restore a disposed canvas when resizeEnd destroys it (%s)', input => {
    const { host, canvas, handle } = make(); const errors: unknown[] = [];
    const onError = (event: ErrorEvent) => { errors.push(event.error); event.preventDefault(); }; window.addEventListener('error', onError);
    canvas.on('resize', event => { if (event.type === 'resizeEnd') canvas.destroy(); });
    if (input === 'keyboard') handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    else { const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; handle.dispatchEvent(pointer('pointerdown', 0, 0)); root.dispatchEvent(pointer('pointermove', 10, 0)); root.dispatchEvent(pointer('pointerup', 10, 0)); }
    expect(errors).toEqual([]);
    window.removeEventListener('error', onError); host.remove();
  });
  it.each(['keyboard', 'pointer'] as const)('stops cleanly when a resize progress listener destroys the canvas (%s)', input => {
    const { host, canvas, handle } = make(); const errors: unknown[] = []; const events: string[] = [];
    const onError = (event: ErrorEvent) => { errors.push(event.error); event.preventDefault(); }; window.addEventListener('error', onError);
    canvas.on('resize', event => { events.push(event.type); if (event.type === 'resize') canvas.destroy(); });
    if (input === 'keyboard') handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    else { const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; handle.dispatchEvent(pointer('pointerdown', 0, 0)); root.dispatchEvent(pointer('pointermove', 10, 0)); root.dispatchEvent(pointer('pointerup', 10, 0)); }
    expect(errors).toEqual([]); expect(events).toEqual(['resizeStart', 'resize']);
    window.removeEventListener('error', onError); host.remove();
  });
  it('retains the committed graph change when a graph listener destroys the canvas', () => {
    const { host, canvas, handle } = make(); const errors: unknown[] = []; let observedWidth: number | undefined;
    const onError = (event: ErrorEvent) => { errors.push(event.error); event.preventDefault(); }; window.addEventListener('error', onError);
    canvas.graphState.subscribeChanges(() => { observedWidth = canvas.graphState.getNode('n')?.width; canvas.destroy(); });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    handle.dispatchEvent(pointer('pointerdown', 0, 0)); root.dispatchEvent(pointer('pointermove', 10, 0)); root.dispatchEvent(pointer('pointerup', 10, 0));
    expect(errors).toEqual([]); expect(observedWidth).toBe(110);
    window.removeEventListener('error', onError); host.remove();
  });
  it('passes the keyboard event and resize direction through validation and notifications', () => {
    const calls: Array<{ direction: readonly number[]; event?: Event }> = [];
    const { host, canvas, handle } = make({ shouldResize: (_rect, _state, direction, event) => { calls.push({ direction, event }); } });
    const events: Array<{ type: string; direction?: readonly number[]; nativeEvent?: Event }> = [];
    canvas.on('resize', event => events.push(event));
    const key = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true });
    handle.dispatchEvent(key);
    expect(calls).toEqual([{ direction: [1, 0], event: key }]);
    expect(events.map(event => event.nativeEvent)).toEqual([key, key, key]);
    expect(events[1]?.direction).toEqual([1, 0]);
    canvas.destroy(); host.remove();
  });
  it('passes pointer events through controlled resize and cancellation without sharing directions across listeners', () => {
    const { host, canvas, handle } = make({ controlled: { nodes: true } });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    const events: Array<{ type: string; direction?: readonly number[]; nativeEvent?: Event; outcome?: string }> = [];
    canvas.on('resize', event => { if (event.direction) (event.direction as unknown as number[])[0] = -1; });
    canvas.on('resize', event => events.push(event));
    const down = pointer('pointerdown', 0, 0); const move = pointer('pointermove', 10, 0); const up = pointer('pointerup', 10, 0);
    handle.dispatchEvent(down); root.dispatchEvent(move); root.dispatchEvent(up);
    expect(events.map(event => event.nativeEvent)).toEqual([down, move, up]);
    expect(events[1]?.direction).toEqual([1, 0]); expect(events[2]?.outcome).toBe('proposed');
    expect(canvas.getSnapshot().nodes[0]?.width).toBe(100);
    const nextDown = pointer('pointerdown', 0, 0); const cancel = pointer('pointercancel', 0, 0);
    handle.dispatchEvent(nextDown); root.dispatchEvent(cancel);
    expect(events.at(-1)).toMatchObject({ type: 'resizeEnd', outcome: 'cancelled', nativeEvent: cancel });
    canvas.destroy(); host.remove();
  });
  it.each([false, true])('preserves the Vue Flow aspect anchor through constrained hierarchy resize (controlled=%s)', controlled => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'n', label: 'Node', position: { x: 20, y: 20 }, width: 100, height: 50, selected: true, resizable: true, extent: [[0, 0], [200, 150]], resizeConstraints: { keepAspectRatio: true, aspectRatioAnchor: 'vue-flow' } }], edges: [] }, { controlled: { nodes: controlled } });
    const proposals: unknown[] = []; canvas.graphState.subscribeProposals(event => proposals.push(event));
    host.querySelector<HTMLButtonElement>('[data-resize-handle="n"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', shiftKey: true, bubbles: true }));
    if (controlled) {
      expect(canvas.getSnapshot().nodes[0]).toMatchObject({ position: { x: 20, y: 20 }, width: 100, height: 50 });
      expect(proposals).toEqual(expect.arrayContaining([expect.objectContaining({ collection: 'nodes', changes: expect.arrayContaining([expect.objectContaining({ type: 'update', id: 'n', patch: expect.objectContaining({ position: { x: 0, y: 10 }, width: 120, height: 60 }) })]) })]));
    } else expect(canvas.getSnapshot().nodes[0]).toMatchObject({ position: { x: 0, y: 10 }, width: 120, height: 60 });
    canvas.destroy(); host.remove();
  });
  it('previews and commits the same constrained aspect-locked rectangle', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'n', label: 'Node', position: { x: 20, y: 20 }, width: 100, height: 50, selected: true, resizable: true, extent: [[0, 0], [200, 150]], resizeConstraints: { keepAspectRatio: true, aspectRatioAnchor: 'vue-flow' } }], edges: [] });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    const node = host.querySelector<HTMLElement>('[data-node-id="n"]')!;
    host.querySelector<HTMLButtonElement>('[data-resize-handle="n"]')!.dispatchEvent(pointer('pointerdown', 0, 0));
    root.dispatchEvent(pointer('pointermove', 0, -10));
    expect([node.style.left, node.style.top, node.style.width, node.style.height]).toEqual(['0px', '10px', '120px', '60px']);
    root.dispatchEvent(pointer('pointerup', 0, -10));
    expect(canvas.getSnapshot().nodes[0]).toMatchObject({ position: { x: 0, y: 10 }, width: 120, height: 60 });
    canvas.destroy(); host.remove();
  });
  it.each([false, true])('uses per-button axis in preview and committed or controlled changes (controlled=%s)', controlled => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'n', label: 'N', position: { x: 20, y: 30 }, width: 100, height: 50, selected: true, resizable: true, resizeAxes: { handles: { nw: 'horizontal' } } }], edges: [] }, { controlled: { nodes: controlled } });
    const proposals: unknown[] = []; canvas.graphState.subscribeProposals(event => proposals.push(event));
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const element = host.querySelector<HTMLElement>('[data-node-id="n"]')!;
    host.querySelector<HTMLButtonElement>('[data-resize-handle="nw"]')!.dispatchEvent(pointer('pointerdown', 0, 0));
    root.dispatchEvent(pointer('pointermove', -10, -20));
    expect([element.style.left, element.style.top, element.style.width, element.style.height]).toEqual(['10px', '10px', '110px', '50px']);
    root.dispatchEvent(pointer('pointerup', -10, -20));
    if (controlled) expect(proposals).toEqual(expect.arrayContaining([expect.objectContaining({ changes: expect.arrayContaining([expect.objectContaining({ id: 'n', patch: expect.objectContaining({ position: { x: 10, y: 10 }, width: 110 }) })]) })]));
    else expect(canvas.getSnapshot().nodes[0]).toMatchObject({ position: { x: 10, y: 10 }, width: 110, height: 50 });
    canvas.destroy(); host.remove();
  });
  it('preserves constrained group children while projecting the axis', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'g', label: 'G', position: { x: 20, y: 30 }, width: 100, height: 50, selected: true, resizable: true, group: { expanded: true }, resizeAxes: { handles: { nw: 'horizontal' } } },
      { id: 'c', label: 'C', parentId: 'g', position: { x: 30, y: 20 }, width: 50, height: 20, extent: 'parent' },
    ], edges: [] });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    host.querySelector<HTMLButtonElement>('[data-resize-handle="nw"]')!.dispatchEvent(pointer('pointerdown', 0, 0));
    root.dispatchEvent(pointer('pointermove', -10, -20)); root.dispatchEvent(pointer('pointerup', -10, -20));
    expect(canvas.getSnapshot().nodes[0]).toMatchObject({ position: { x: 10, y: 20 }, width: 110, height: 50 });
    expect(canvas.getSnapshot().nodes[1]).toMatchObject({ position: { x: 40, y: 30 } });
    canvas.destroy(); host.remove();
  });
  it('keeps a nested, nonzero-origin group and child within their extents across multiple axis frames', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'outer', label: 'Outer', position: { x: 0, y: 0 }, width: 200, height: 150, group: { expanded: true } },
      { id: 'g', label: 'G', parentId: 'outer', position: { x: 70, y: 55 }, origin: [0.5, 0.5], width: 100, height: 50, selected: true, resizable: true, group: { expanded: true }, extent: 'parent', resizeAxes: { handles: { nw: 'horizontal' } } },
      { id: 'c', label: 'C', parentId: 'g', position: { x: 30, y: 20 }, width: 50, height: 20, extent: 'parent' },
    ], edges: [] });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    host.querySelector<HTMLButtonElement>('[data-resize-handle="nw"]')!.dispatchEvent(pointer('pointerdown', 0, 0));
    root.dispatchEvent(pointer('pointermove', -5, -10)); root.dispatchEvent(pointer('pointermove', -10, -20)); root.dispatchEvent(pointer('pointerup', -10, -20));
    const nodes = canvas.getSnapshot().nodes;
    expect(nodes[1]).toMatchObject({ position: { x: 65, y: 45 }, width: 110, height: 50 });
    expect(nodes[2]).toMatchObject({ position: { x: 40, y: 30 } });
    canvas.destroy(); host.remove();
  });
  it('keeps the locked dimension and extent in preview, and reports the adjustment', () => {
    const host = document.createElement('div'); document.body.append(host); const events: unknown[] = [];
    const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'n', label: 'N', position: { x: 20, y: 30 }, width: 100, height: 50, selected: true, resizable: true, extent: [[20, 30], [120, 80]], resizeAxes: { handles: { nw: 'horizontal' } } }], edges: [] });
    canvas.on('resize', event => events.push(event));
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const element = host.querySelector<HTMLElement>('[data-node-id="n"]')!;
    host.querySelector<HTMLButtonElement>('[data-resize-handle="nw"]')!.dispatchEvent(pointer('pointerdown', 0, 0));
    root.dispatchEvent(pointer('pointermove', 0, 20));
    expect([element.style.left, element.style.top, element.style.width, element.style.height]).toEqual(['20px', '30px', '100px', '50px']);
    expect(events).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'resize', state: expect.objectContaining({ axisPlan: expect.objectContaining({ extentAdjusted: true }) }) })]));
    root.dispatchEvent(pointer('pointerup', 0, 20));
    expect(canvas.getSnapshot().nodes[0]).toMatchObject({ position: { x: 20, y: 30 }, width: 100, height: 50 });
    canvas.destroy(); host.remove();
  });
  it('configures a side line independently of the button at the same side', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'n', label: 'N', position: { x: 20, y: 30 }, width: 100, height: 50, selected: true, resizable: true, resizeAxes: { handles: { e: 'vertical' }, lines: { e: 'horizontal' } } }], edges: [] });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    host.querySelector<HTMLButtonElement>('[data-resize-handle="e"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }));
    expect(canvas.getSnapshot().nodes[0]?.width).toBe(100);
    host.querySelector<HTMLElement>('[data-resize-line="e"]')!.dispatchEvent(pointer('pointerdown', 0, 0));
    root.dispatchEvent(pointer('pointermove', 10, 0)); root.dispatchEvent(pointer('pointerup', 10, 0));
    expect(canvas.getSnapshot().nodes[0]?.width).toBe(110);
    canvas.destroy(); host.remove();
  });
  it.each([false, true])('cancels an axis resize when constrained child geometry changes (controlled=%s)', controlled => {
    const host = document.createElement('div'); document.body.append(host); const events: unknown[] = [];
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'g', label: 'G', position: { x: 20, y: 30 }, width: 100, height: 50, selected: true, resizable: true, group: { expanded: true }, resizeAxes: { handles: { nw: 'horizontal' } } },
      { id: 'c', label: 'C', parentId: 'g', position: { x: 30, y: 10 }, width: 20, height: 20, extent: 'parent' },
    ], edges: [] }, { controlled: { nodes: controlled } });
    canvas.on('resize', event => events.push(event));
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    host.querySelector<HTMLButtonElement>('[data-resize-handle="nw"]')!.dispatchEvent(pointer('pointerdown', 0, 0));
    root.dispatchEvent(pointer('pointermove', 20, 0));
    const graph = canvas.getSnapshot(); graph.nodes = graph.nodes.map(node => node.id === 'c' ? { ...node, position: { x: 0, y: 10 } } : node); canvas.setGraph(graph);
    root.dispatchEvent(pointer('pointerup', 20, 0));
    expect(events).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'resizeEnd', outcome: 'cancelled' })]));
    expect(canvas.getSnapshot().nodes[0]).toMatchObject({ position: { x: 20, y: 30 }, width: 100 });
    expect(canvas.getSnapshot().nodes[1]).toMatchObject({ position: { x: 0, y: 10 } });
    canvas.destroy(); host.remove();
  });
  it('cancels an axis resize on extent changes but permits unrelated metadata changes', () => {
    const host = document.createElement('div'); document.body.append(host); const events: unknown[] = [];
    const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'n', label: 'N', position: { x: 20, y: 30 }, width: 100, height: 50, selected: true, resizable: true, resizeAxes: { handles: { nw: 'horizontal' } } }], edges: [] });
    canvas.on('resize', event => events.push(event));
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const handle = host.querySelector<HTMLButtonElement>('[data-resize-handle="nw"]')!;
    handle.dispatchEvent(pointer('pointerdown', 0, 0)); root.dispatchEvent(pointer('pointermove', -20, 0));
    let graph = canvas.getSnapshot(); graph.nodes = graph.nodes.map(node => ({ ...node, label: 'Renamed' })); canvas.setGraph(graph);
    expect(events).not.toEqual(expect.arrayContaining([expect.objectContaining({ type: 'resizeEnd' })]));
    expect(host.querySelector<HTMLElement>('[data-node-id="n"]')?.style.width).toBe('120px');
    graph = canvas.getSnapshot(); graph.nodes = graph.nodes.map(node => ({ ...node, extent: [[20, 30], [120, 80]] })); canvas.setGraph(graph);
    root.dispatchEvent(pointer('pointerup', -20, 0));
    expect(events).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'resizeEnd', outcome: 'cancelled' })]));
    expect(canvas.getSnapshot().nodes[0]).toMatchObject({ position: { x: 20, y: 30 }, width: 100, label: 'Renamed' });
    canvas.destroy(); host.remove();
  });
  it('ignores unrelated host-owned group metadata when starting or updating axis resize', () => {
    const host = document.createElement('div'); document.body.append(host); const events: unknown[] = [];
    const group = { expanded: true, metadata: 1n };
    const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'g', label: 'G', position: { x: 20, y: 30 }, width: 100, height: 50, selected: true, resizable: true, group, resizeAxes: { handles: { nw: 'horizontal' } } }], edges: [] });
    canvas.on('resize', event => events.push(event)); const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    host.querySelector<HTMLButtonElement>('[data-resize-handle="nw"]')!.dispatchEvent(pointer('pointerdown', 0, 0));
    root.dispatchEvent(pointer('pointermove', -10, 0));
    const graph = canvas.getSnapshot(); graph.nodes = graph.nodes.map(node => ({ ...node, group: { expanded: true, metadata: 2n } })); canvas.setGraph(graph);
    root.dispatchEvent(pointer('pointerup', -10, 0));
    expect(events).not.toEqual(expect.arrayContaining([expect.objectContaining({ type: 'resizeEnd', outcome: 'cancelled' })]));
    expect(canvas.getSnapshot().nodes[0]).toMatchObject({ position: { x: 10, y: 30 }, width: 110 });
    canvas.destroy(); host.remove();
  });
  it.each([{ width: 0, height: 20 }, { width: 20, height: 0 }, { width: 20, height: 20 }])('cancels an axis commit if a dependent element changes size from $width × $height before pointerup', initialSize => {
    const host = document.createElement('div'); document.body.append(host); const events: unknown[] = [];
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'g', label: 'G', position: { x: 20, y: 30 }, width: 100, height: 50, selected: true, resizable: true, group: { expanded: true }, resizeAxes: { handles: { nw: 'horizontal' } } },
      { id: 'c', label: 'C', parentId: 'g', position: { x: 30, y: 10 }, width: 20, height: 20, extent: 'parent' },
    ], edges: [] });
    canvas.on('resize', event => events.push(event));
    const child = host.querySelector<HTMLElement>('[data-node-id="c"]')!; let measuredWidth = initialSize.width; let measuredHeight = initialSize.height;
    Object.defineProperties(child, { offsetWidth: { configurable: true, get: () => measuredWidth }, offsetHeight: { configurable: true, get: () => measuredHeight } });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    host.querySelector<HTMLButtonElement>('[data-resize-handle="nw"]')!.dispatchEvent(pointer('pointerdown', 0, 0));
    root.dispatchEvent(pointer('pointermove', -10, 0)); measuredWidth = 30; measuredHeight = 30; root.dispatchEvent(pointer('pointerup', -10, 0));
    expect(events).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'resizeEnd', outcome: 'cancelled' })]));
    expect(canvas.getSnapshot().nodes[0]).toMatchObject({ position: { x: 20, y: 30 }, width: 100 });
    canvas.destroy(); host.remove();
  });
  it.each([false, true])('cancels if the target locked height changes just before commit (controlled=%s)', controlled => {
    const host = document.createElement('div'); document.body.append(host); const events: unknown[] = [];
    const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'n', label: 'N', position: { x: 20, y: 30 }, width: 100, height: 50, selected: true, resizable: true, resizeAxes: { handles: { nw: 'horizontal' } } }], edges: [] }, { controlled: { nodes: controlled } });
    canvas.on('resize', event => events.push(event)); const target = host.querySelector<HTMLElement>('[data-node-id="n"]')!; let height = 50;
    Object.defineProperties(target, { offsetWidth: { configurable: true, get: () => 100 }, offsetHeight: { configurable: true, get: () => height } });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    host.querySelector<HTMLButtonElement>('[data-resize-handle="nw"]')!.dispatchEvent(pointer('pointerdown', 0, 0));
    root.dispatchEvent(pointer('pointermove', -10, 0)); height = 100; root.dispatchEvent(pointer('pointerup', -10, 0));
    expect(events).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'resizeEnd', outcome: 'cancelled' })]));
    expect(canvas.getSnapshot().nodes[0]).toMatchObject({ position: { x: 20, y: 30 }, width: 100 });
    canvas.destroy(); host.remove();
  });
  it.each([false, true])('detects fractional dependent layout changes hidden by integer offsetWidth (controlled=%s)', controlled => {
    const host = document.createElement('div'); document.body.append(host); const events: unknown[] = [];
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'g', label: 'G', position: { x: 20, y: 30 }, width: 100, height: 50, selected: true, resizable: true, group: { expanded: true }, resizeAxes: { handles: { nw: 'horizontal' } } },
      { id: 'c', label: 'C', parentId: 'g', position: { x: 30, y: 10 }, width: 40, height: 20, extent: 'parent' },
    ], edges: [] }, { controlled: { nodes: controlled } });
    canvas.on('resize', event => events.push(event)); const child = host.querySelector<HTMLElement>('[data-node-id="c"]')!;
    Object.defineProperties(child, { offsetWidth: { configurable: true, get: () => 40 }, offsetHeight: { configurable: true, get: () => 20 }, getClientRects: { configurable: true, value: () => [new DOMRect(0, 0, 40, 20)] } });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    host.querySelector<HTMLButtonElement>('[data-resize-handle="nw"]')!.dispatchEvent(pointer('pointerdown', 0, 0));
    root.dispatchEvent(pointer('pointermove', -10, 0)); child.style.width = '40.4px'; root.dispatchEvent(pointer('pointerup', -10, 0));
    expect(events).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'resizeEnd', outcome: 'cancelled' })]));
    expect(canvas.getSnapshot().nodes[0]).toMatchObject({ position: { x: 20, y: 30 }, width: 100 });
    canvas.destroy(); host.remove();
  });
  it('detects a dependent element CSS transform change while permitting canvas viewport zoom', () => {
    const host = document.createElement('div'); document.body.append(host); const events: unknown[] = [];
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'g', label: 'G', position: { x: 20, y: 30 }, width: 100, height: 50, selected: true, resizable: true, group: { expanded: true }, resizeAxes: { handles: { nw: 'horizontal' } } },
      { id: 'c', label: 'C', parentId: 'g', position: { x: 30, y: 10 }, width: 40, height: 20, extent: 'parent' },
    ], edges: [] });
    canvas.on('resize', event => events.push(event)); const child = host.querySelector<HTMLElement>('[data-node-id="c"]')!;
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const handle = host.querySelector<HTMLButtonElement>('[data-resize-handle="nw"]')!;
    handle.dispatchEvent(pointer('pointerdown', 0, 0)); root.dispatchEvent(pointer('pointermove', -10, 0));
    canvas.setViewport({ x: 0, y: 0, zoom: 0.5 });
    expect(events).not.toEqual(expect.arrayContaining([expect.objectContaining({ type: 'resizeEnd' })]));
    child.style.transform = 'scale(2)'; root.dispatchEvent(pointer('pointerup', -10, 0));
    expect(events).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'resizeEnd', outcome: 'cancelled' })]));
    canvas.destroy(); host.remove();
  });
  it('cancels the stale axis frame if validation reentrantly changes child geometry', () => {
    const host = document.createElement('div'); document.body.append(host); const events: unknown[] = [];
    let canvas: ReturnType<typeof createWorkflowCanvas>;
    canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'g', label: 'G', position: { x: 20, y: 30 }, width: 100, height: 50, selected: true, resizable: true, group: { expanded: true }, resizeAxes: { handles: { nw: 'horizontal' } } },
      { id: 'c', label: 'C', parentId: 'g', position: { x: 30, y: 10 }, width: 20, height: 20, extent: 'parent' },
    ], edges: [] }, { shouldResize: () => { const graph = canvas.getSnapshot(); graph.nodes = graph.nodes.map(node => node.id === 'c' ? { ...node, position: { x: 0, y: 10 } } : node); canvas.setGraph(graph); } });
    canvas.on('resize', event => events.push(event));
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    host.querySelector<HTMLButtonElement>('[data-resize-handle="nw"]')!.dispatchEvent(pointer('pointerdown', 0, 0));
    root.dispatchEvent(pointer('pointermove', 20, 0)); root.dispatchEvent(pointer('pointerup', 20, 0));
    expect(events).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'resizeEnd', outcome: 'cancelled' })]));
    expect(events).not.toEqual(expect.arrayContaining([expect.objectContaining({ type: 'resize' })]));
    expect(canvas.getSnapshot().nodes[0]).toMatchObject({ position: { x: 20, y: 30 }, width: 100 });
    expect(canvas.getSnapshot().nodes[1]).toMatchObject({ position: { x: 0, y: 10 } });
    canvas.destroy(); host.remove();
  });
  it.each([false, true])('cancels when shouldResize changes the target measured height (controlled=%s)', controlled => {
    const host = document.createElement('div'); document.body.append(host); const events: unknown[] = []; let height = 50;
    const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'n', label: 'N', position: { x: 20, y: 30 }, width: 100, height: 50, selected: true, resizable: true, resizeAxes: { handles: { nw: 'horizontal' } } }], edges: [] }, { controlled: { nodes: controlled }, shouldResize: () => { height = 100; return true; } });
    canvas.on('resize', event => events.push(event)); const target = host.querySelector<HTMLElement>('[data-node-id="n"]')!;
    Object.defineProperties(target, { offsetWidth: { configurable: true, get: () => 100 }, offsetHeight: { configurable: true, get: () => height } });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    host.querySelector<HTMLButtonElement>('[data-resize-handle="nw"]')!.dispatchEvent(pointer('pointerdown', 0, 0));
    root.dispatchEvent(pointer('pointermove', -10, 0)); root.dispatchEvent(pointer('pointerup', -10, 0));
    expect(events).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'resizeEnd', outcome: 'cancelled' })]));
    expect(events).not.toEqual(expect.arrayContaining([expect.objectContaining({ type: 'resize' })]));
    expect(canvas.getSnapshot().nodes[0]).toMatchObject({ position: { x: 20, y: 30 }, width: 100 });
    canvas.destroy(); host.remove();
  });
  it.each([false, true])('uses the source aspect anchor for a constrained group preview and commit (controlled=%s)', controlled => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'group', label: 'Group', position: { x: 20, y: 30 }, width: 100, height: 50, selected: true, resizable: true, group: { expanded: true }, resizeConstraints: { keepAspectRatio: true, aspectRatioAnchor: 'vue-flow' } },
      { id: 'child', label: 'Child', parentId: 'group', position: { x: 30, y: 20 }, width: 50, height: 20, extent: 'parent' },
    ], edges: [] }, { controlled: { nodes: controlled } });
    const proposals: unknown[] = []; canvas.graphState.subscribeProposals(event => proposals.push(event));
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    const node = host.querySelector<HTMLElement>('[data-node-id="group"]')!;
    host.querySelector<HTMLButtonElement>('[data-resize-handle="n"]')!.dispatchEvent(pointer('pointerdown', 0, 0));
    root.dispatchEvent(pointer('pointermove', 0, 20));
    expect([node.style.left, node.style.top, node.style.width, node.style.height]).toEqual(['50px', '45px', '70px', '35px']);
    root.dispatchEvent(pointer('pointerup', 0, 20));
    if (controlled) {
      expect(canvas.getSnapshot().nodes[0]).toMatchObject({ position: { x: 20, y: 30 }, width: 100, height: 50 });
      expect(proposals).toEqual(expect.arrayContaining([expect.objectContaining({ collection: 'nodes', changes: expect.arrayContaining([expect.objectContaining({ type: 'update', id: 'group', patch: expect.objectContaining({ position: { x: 50, y: 45 }, width: 70, height: 35 }) })]) })]));
    } else expect(canvas.getSnapshot().nodes[0]).toMatchObject({ position: { x: 50, y: 45 }, width: 70, height: 35 });
    canvas.destroy(); host.remove();
  });
  it('reports a controlled resize proposal without moving committed geometry', () => {
    const { host, canvas, handle } = make({ controlled: { nodes: true } }); const events: string[] = [];
    canvas.on('resize', (event) => events.push(event.outcome ?? ''));
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(canvas.getSnapshot().nodes[0]?.width).toBe(100);
    expect(events.at(-1)).toBe('proposed');
    expect(host.querySelector<HTMLElement>('[data-node-id="n"]')!.style.width).toBe('100px');
    canvas.destroy(); host.remove();
  });
  it('previews a pointer resize and rolls back on cancellation', () => {
    const { host, canvas, handle } = make(); const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    const events: string[] = []; canvas.on('resize', (event) => events.push(`${event.type}:${event.outcome ?? ''}`));
    handle.dispatchEvent(pointer('pointerdown', 0, 0));
    root.dispatchEvent(pointer('pointermove', 30, 0));
    expect(host.querySelector<HTMLElement>('[data-node-id="n"]')!.style.width).toBe('120px');
    root.dispatchEvent(pointer('pointercancel', 30, 0));
    expect(canvas.getSnapshot().nodes[0]?.width).toBe(100);
    expect(host.querySelector<HTMLElement>('[data-node-id="n"]')!.style.width).toBe('100px');
    expect(events).toEqual(['resizeStart:', 'resize:', 'resizeEnd:cancelled']);
    canvas.destroy(); host.remove();
  });
  it('retains selection when resize pointer capture retargets the click', () => {
    const { host, canvas, handle } = make(); const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    handle.dispatchEvent(pointer('pointerdown', 0, 0)); root.dispatchEvent(pointer('pointermove', 10, 0)); root.dispatchEvent(pointer('pointerup', 10, 0)); root.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(canvas.getSelectedNodes().map((node) => node.id)).toEqual(['n']);
    expect(host.querySelector('[data-resize-handle="e"]')).not.toBeNull(); canvas.destroy(); host.remove();
  });
  it('honors host validation and avoids committing a perpendicular keypress', () => {
    let proposals = 0; const { host, canvas, handle } = make({ shouldResize: () => false });
    canvas.graphState.subscribeProposals(() => { proposals++; });
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(proposals).toBe(0); expect(canvas.getSnapshot().nodes[0]?.width).toBe(100); canvas.destroy(); host.remove();
  });
  it('cancels when selection is removed and continues syncing despite a throwing listener', () => {
    const { host, canvas, handle } = make(); const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    canvas.on('resize', (event) => { if (event.type === 'resizeEnd') throw new Error('cancel listener'); });
    handle.dispatchEvent(pointer('pointerdown', 0, 0)); root.dispatchEvent(pointer('pointermove', 10, 0));
    expect(() => canvas.graphState.proposeChanges({ nodes: [{ type: 'select', id: 'n', selected: false }] })).toThrow('cancel listener');
    expect(canvas.getSnapshot().nodes[0]?.selected).toBe(false);
    expect(host.querySelector('[data-node-id="n"]')?.getAttribute('aria-selected')).toBe('false');
    expect(host.querySelector<HTMLElement>('[data-node-id="n"]')?.style.width).toBe('100px'); canvas.destroy(); host.remove();
  });
  it('cancels an active resize on window blur', () => {
    const { host, canvas, handle } = make(); const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    handle.dispatchEvent(pointer('pointerdown', 0, 0)); root.dispatchEvent(pointer('pointermove', 10, 0)); window.dispatchEvent(new Event('blur'));
    expect(canvas.getSnapshot().nodes[0]?.width).toBe(100); expect(host.querySelector<HTMLElement>('[data-node-id="n"]')?.style.width).toBe('100px'); canvas.destroy(); host.remove();
  });

  it('cleans up after a resize progress listener throws', () => {
    const suppress = (event: ErrorEvent) => event.preventDefault(); window.addEventListener('error', suppress);
    const { host, canvas, handle } = make(); const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    try {
      const off = canvas.on('resize', (event) => { if (event.type === 'resize') throw new Error('progress failed'); });
      handle.dispatchEvent(pointer('pointerdown', 0, 0)); root.dispatchEvent(pointer('pointermove', 10, 0));
      expect(host.querySelector<HTMLElement>('[data-node-id="n"]')?.style.width).toBe('100px');
      off(); handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      expect(canvas.getSnapshot().nodes[0]?.width).toBe(101);
    } finally { window.removeEventListener('error', suppress); canvas.destroy(); host.remove(); }
  });
  it('cleans up when pointer capture fails', () => {
    const suppress = (event: ErrorEvent) => event.preventDefault(); window.addEventListener('error', suppress);
    const { host, canvas, handle } = make(); const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    try {
      root.setPointerCapture = () => { throw new Error('capture failed'); };
      handle.dispatchEvent(pointer('pointerdown', 0, 0));
      handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      expect(canvas.getSnapshot().nodes[0]?.width).toBe(101);
    } finally { window.removeEventListener('error', suppress); canvas.destroy(); host.remove(); }
  });

});

it('exposes opt-out of resize glyph auto scaling without changing graph dimensions', () => {
  const host = document.createElement('div'); document.body.append(host);
  const node = { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 60, selected: true, resizable: true };
  const canvas = createWorkflowCanvas(host, { nodes: [node], edges: [] }, { jumps: false });
  try {
    const glyph = () => host.querySelector<HTMLElement>('[data-resize-handle=nw] [data-resize-glyph]')!;
    canvas.setViewport({ x: 0, y: 0, zoom: .5 }); expect(glyph().style.transform).toBe('scale(2)');
    canvas.graphState.updateNode('a', { resizeAutoScale: false }); expect(glyph().style.transform).toBe('scale(1)');
    expect(canvas.getNodeBounds('a')).toMatchObject({ width: 100, height: 60 });
    expect(() => canvas.setGraph({ nodes: [{ ...node, resizeAutoScale: 'yes' as unknown as boolean }], edges: [] })).toThrow(/resize auto scale/i);
  } finally { canvas.destroy(); host.remove(); }
});
it('isolates axis resize event details between subscribers through start, progress and end', () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'n',label:'N',position:{x:20,y:30},width:100,height:50,selected:true,resizable:true,resizeAxes:{handles:{nw:'horizontal'}}}],edges:[]});
  const seen:Array<{type:string;x:number;child:number;native?:Event}>=[];
  canvas.on('resize',event=>{if(event.state.axisPlan){event.state.axisPlan.initial.x=999;event.state.axisPlan.childOffset.x=999;}});
  canvas.on('resize',event=>{if(event.state.axisPlan)seen.push({type:event.type,x:event.state.axisPlan.initial.x,child:event.state.axisPlan.childOffset.x,native:event.nativeEvent});});
  try {const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;const down=pointer('pointerdown',0,0),move=pointer('pointermove',-10,0),up=pointer('pointerup',-10,0);host.querySelector<HTMLButtonElement>('[data-resize-handle="nw"]')!.dispatchEvent(down);root.dispatchEvent(move);root.dispatchEvent(up);
    expect(seen.map(item=>item.type)).toEqual(['resizeStart','resize','resizeEnd']);expect(seen.every(item=>item.x!==999&&item.child!==999)).toBe(true);expect(seen.map(item=>item.native)).toEqual([down,move,up]);
  } finally {canvas.destroy();host.remove();}
});
it.each(['resizeStart','resize','resizeEnd'] as const)('notifies remaining resize subscribers when a %s listener fails', phase => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'n',label:'N',position:{x:20,y:30},width:100,height:50,selected:true,resizable:true}],edges:[]});
  const failure=new Error(`failed ${phase}`);const errors:unknown[]=[];const seen:string[]=[];const onError=(event:ErrorEvent)=>{errors.push(event.error);event.preventDefault();};window.addEventListener('error',onError);
  canvas.on('resize',event=>{if(event.type===phase)throw failure;});canvas.on('resize',event=>seen.push(event.type));
  try{const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;host.querySelector<HTMLButtonElement>('[data-resize-handle="e"]')!.dispatchEvent(pointer('pointerdown',0,0));root.dispatchEvent(pointer('pointermove',10,0));root.dispatchEvent(pointer('pointerup',10,0));expect(seen).toContain(phase);expect(errors).toContain(failure);expect(host.querySelector<HTMLElement>('[data-node-id="n"]')!.style.width).toBe(phase==='resizeEnd'?'110px':'100px');}finally{window.removeEventListener('error',onError);canvas.destroy();host.remove();}
});
it('preserves all resize subscriber failures, including undefined',()=>{
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'n',label:'N',position:{x:0,y:0},width:100,height:50,selected:true,resizable:true}],edges:[]});const second=new Error('second');let reported:unknown;const onError=(event:ErrorEvent)=>{reported=event.error;event.preventDefault();};window.addEventListener('error',onError);
  canvas.on('resize',event=>{if(event.type==='resizeStart')throw undefined;});canvas.on('resize',event=>{if(event.type==='resizeStart')throw second;});
  try{host.querySelector<HTMLButtonElement>('[data-resize-handle="e"]')!.dispatchEvent(pointer('pointerdown',0,0));expect(reported).toBeInstanceOf(AggregateError);expect((reported as AggregateError).errors).toEqual([undefined,second]);}finally{window.removeEventListener('error',onError);canvas.destroy();host.remove();}
});
it('skips a resize subscriber removed reentrantly even when an earlier subscriber fails',()=>{
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'n',label:'N',position:{x:0,y:0},width:100,height:50,selected:true,resizable:true}],edges:[]});const seen:string[]=[];const onError=(event:ErrorEvent)=>event.preventDefault();window.addEventListener('error',onError);let off=()=>{};
  canvas.on('resize',event=>{if(event.type==='resizeStart'){off();throw new Error('start failed');}});canvas.on('resize',event=>{if(event.type==='resizeStart')seen.push('remaining');});off=canvas.on('resize',event=>{if(event.type==='resizeStart')seen.push('removed');});
  try{host.querySelector<HTMLButtonElement>('[data-resize-handle="e"]')!.dispatchEvent(pointer('pointerdown',0,0));expect(seen).toEqual(['remaining']);}finally{window.removeEventListener('error',onError);canvas.destroy();host.remove();}
});
