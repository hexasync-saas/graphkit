// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasNode } from '../canvas.js';
import { bindWorkflowNodeRotation } from '../node-rotation.js';
import { createWorkflowHistory } from '../history.js';
import { createWorkflowPersistence } from '../persistence.js';

const graph = { nodes: [{ id: 'a', label: 'Rotate', position: { x: 0, y: 0 }, width: 100, height: 100, data: { angle: 0, other: 'kept' } }], edges: [] };
const angle = (node: Readonly<WorkflowCanvasNode>) => (node.data as { angle: number }).angle;
const withAngle = (node: WorkflowCanvasNode, value: number) => ({ ...node, data: { ...(node.data as object), angle: value } });

it('refreshes a rotation control from its detached node without copying the full graph', async () => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph, { jumps: false });
  const binding = bindWorkflowNodeRotation(canvas, { nodeId: 'a', element: () => host.querySelector('[data-node-id="a"]'), angle: node => { const data = node.data as { angle: number; other: string }; data.other = 'changed in callback'; return data.angle; }, withAngle, request: () => 'accept' });
  await Promise.resolve(); const snapshot = vi.spyOn(canvas.graphState, 'getSnapshot'); const getNode = vi.spyOn(canvas.graphState, 'getNode');
  try {
    binding.setLabel('Rotate now'); await Promise.resolve();
    expect(getNode).toHaveBeenCalledWith('a'); expect(snapshot).not.toHaveBeenCalled();
    expect((canvas.graphState.getNode('a')!.data as { other: string }).other).toBe('kept');
    expect(host.querySelector('[data-node-rotation-control] button')?.getAttribute('aria-label')).toBe('Rotate now');
  } finally { binding.destroy(); canvas.destroy(); host.remove(); }
});

it('stops a rotation refresh if the node getter destroys the binding reentrantly', async () => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph, { jumps: false });
  const binding = bindWorkflowNodeRotation(canvas, { nodeId: 'a', element: () => host.querySelector('[data-node-id="a"]'), angle, withAngle, request: () => 'accept' });
  await Promise.resolve(); const original = canvas.graphState.getNode.bind(canvas.graphState);
  vi.spyOn(canvas.graphState, 'getNode').mockImplementation(id => { const node = original(id); binding.destroy(); return node; });
  try { binding.setLabel('Rotate'); await Promise.resolve(); expect(host.querySelector('[data-node-rotation-control] button')).toBeNull(); }
  finally { binding.destroy(); canvas.destroy(); host.remove(); }
});

it.each([false, true])('does not start a pointer gesture when focus destroys the binding (controlled=%s)', controlled => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph, { jumps: false, controlled: { nodes: controlled } });
  const request = vi.fn(() => 'accept' as const); const events = vi.fn();
  const binding = bindWorkflowNodeRotation(canvas, { nodeId: 'a', element: () => host.querySelector('[data-node-id="a"]'), angle, withAngle, request, onEvent: events });
  const pointer = (type: string, x: number, y: number) => { const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y }); Object.defineProperty(event, 'pointerId', { value: 5 }); return event; };
  try {
    const button = host.querySelector<HTMLButtonElement>('[data-node-rotation-control] button')!; button.addEventListener('focus', () => binding.destroy(), { once: true });
    button.dispatchEvent(pointer('pointerdown', 100, 50)); window.dispatchEvent(pointer('pointerup', 50, 100));
    expect(events).not.toHaveBeenCalled(); expect(request).not.toHaveBeenCalled(); expect(angle(canvas.graphState.getNode('a')!)).toBe(0);
  } finally { binding.destroy(); canvas.destroy(); host.remove(); }
});
it('keeps a replacement pointer gesture started by the control focus handler', () => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph, { jumps: false });
  const request = vi.fn(() => 'accept' as const); const events = vi.fn();
  const binding = bindWorkflowNodeRotation(canvas, { nodeId: 'a', element: () => host.querySelector('[data-node-id="a"]'), angle, withAngle, request, onEvent: events });
  const pointer = (type: string, id: number, x: number, y: number) => { const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y }); Object.defineProperty(event, 'pointerId', { value: id }); return event; };
  try {
    const button = host.querySelector<HTMLButtonElement>('[data-node-rotation-control] button')!;
    button.addEventListener('focus', () => button.dispatchEvent(pointer('pointerdown', 6, 100, 50)), { once: true });
    button.dispatchEvent(pointer('pointerdown', 5, 100, 50)); window.dispatchEvent(pointer('pointerup', 5, 50, 100));
    expect(request).not.toHaveBeenCalled(); window.dispatchEvent(pointer('pointerup', 6, 50, 100));
    expect(request).toHaveBeenCalledTimes(1); expect(events.mock.calls.map(call => call[0].type)).toEqual(['start', 'end']);
  } finally { binding.destroy(); canvas.destroy(); host.remove(); }
});
it('does not cancel a replacement when an obsolete start callback throws', () => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph, { jumps: false });
  const request = vi.fn(() => 'accept' as const); const errors = vi.fn(); const failure = new Error('old start failed'); let first = true;
  const pointer = (type: string, id: number, x: number, y: number) => { const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y }); Object.defineProperty(event, 'pointerId', { value: id }); return event; };
  let binding: ReturnType<typeof bindWorkflowNodeRotation>;
  binding = bindWorkflowNodeRotation(canvas, { nodeId: 'a', element: () => host.querySelector('[data-node-id="a"]'), angle, withAngle, request, onError: errors,
    onEvent(event) { if (event.type === 'start' && first) { first = false; binding.setAngle(0); host.querySelector<HTMLButtonElement>('[data-node-rotation-control] button')!.dispatchEvent(pointer('pointerdown', 6, 100, 50)); throw failure; } } });
  try {
    host.querySelector<HTMLButtonElement>('[data-node-rotation-control] button')!.dispatchEvent(pointer('pointerdown', 5, 100, 50));
    window.dispatchEvent(pointer('pointerup', 6, 50, 100)); expect(errors).toHaveBeenCalledWith(failure); expect(request).toHaveBeenCalledTimes(1);
  } finally { binding.destroy(); canvas.destroy(); host.remove(); }
});
it('does not cancel a replacement when an obsolete progress callback throws', () => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph, { jumps: false });
  const request = vi.fn(() => 'accept' as const); const errors = vi.fn(); const failure = new Error('old progress failed'); let first = true;
  const pointer = (type: string, id: number, x: number, y: number) => { const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y }); Object.defineProperty(event, 'pointerId', { value: id }); return event; };
  let binding: ReturnType<typeof bindWorkflowNodeRotation>;
  binding = bindWorkflowNodeRotation(canvas, { nodeId: 'a', element: () => host.querySelector('[data-node-id="a"]'), angle, withAngle, request, onError: errors,
    onEvent(event) { if (event.type === 'progress' && first) { first = false; binding.setAngle(0); host.querySelector<HTMLButtonElement>('[data-node-rotation-control] button')!.dispatchEvent(pointer('pointerdown', 6, 100, 50)); throw failure; } } });
  try {
    host.querySelector<HTMLButtonElement>('[data-node-rotation-control] button')!.dispatchEvent(pointer('pointerdown', 5, 100, 50));
    window.dispatchEvent(pointer('pointermove', 5, 50, 100)); window.dispatchEvent(pointer('pointerup', 6, 50, 100));
    expect(errors).toHaveBeenCalledWith(failure); expect(request).toHaveBeenCalledTimes(1);
  } finally { binding.destroy(); canvas.destroy(); host.remove(); }
});
it('does not paint an obsolete preview after the element callback starts a replacement gesture', () => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph, { jumps: false });
  const request = vi.fn(() => 'accept' as const); let armed = false; let binding: ReturnType<typeof bindWorkflowNodeRotation>;
  const pointer = (type: string, id: number, x: number, y: number) => { const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y }); Object.defineProperty(event, 'pointerId', { value: id }); return event; };
  const element = () => { const node = host.querySelector<HTMLElement>('[data-node-id="a"]'); if (armed) { armed = false; binding.setAngle(0); host.querySelector<HTMLButtonElement>('[data-node-rotation-control] button')!.dispatchEvent(pointer('pointerdown', 6, 100, 50)); } return node; };
  binding = bindWorkflowNodeRotation(canvas, { nodeId: 'a', element, angle, withAngle, request });
  try {
    host.querySelector<HTMLButtonElement>('[data-node-rotation-control] button')!.dispatchEvent(pointer('pointerdown', 5, 100, 50));
    armed = true; window.dispatchEvent(pointer('pointermove', 5, 50, 100));
    expect(element()?.style.rotate).toBe('0deg'); window.dispatchEvent(pointer('pointerup', 6, 50, 100)); expect(request).toHaveBeenCalledTimes(1);
  } finally { binding.destroy(); canvas.destroy(); host.remove(); }
});
it('keeps a new gesture and control when element lookup during sync reenters and returns null', async () => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph, { jumps: false });
  const request = vi.fn(() => 'accept' as const); let armed = false;
  const pointer = (type: string, x: number, y: number) => { const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y }); Object.defineProperty(event, 'pointerId', { value: 6 }); return event; };
  const element = () => { if (armed) { armed = false; host.querySelector<HTMLButtonElement>('[data-node-rotation-control] button')!.dispatchEvent(pointer('pointerdown', 100, 50)); return null; } return host.querySelector<HTMLElement>('[data-node-id="a"]'); };
  const binding = bindWorkflowNodeRotation(canvas, { nodeId: 'a', element, angle, withAngle, request });
  try {
    armed = true; binding.setLabel('Rotate'); await Promise.resolve();
    expect(host.querySelector('[data-node-rotation-control] button')).not.toBeNull();
    window.dispatchEvent(pointer('pointerup', 50, 100)); expect(request).toHaveBeenCalledTimes(1);
  } finally { binding.destroy(); canvas.destroy(); host.remove(); }
});

it('does not repeat geometry updates when CSSOM rounds a fractional rotation', async () => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph, { jumps: false });
  const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!; let cssRotate = '';
  Object.defineProperty(node.style, 'rotate', { configurable: true, get: () => cssRotate, set: (value: string) => { cssRotate = value ? `${Number.parseFloat(value).toFixed(4)}deg` : ''; } });
  const original = canvas.updateNodeInternals.bind(canvas); let calls = 0; const errors: unknown[] = [];
  vi.spyOn(canvas, 'updateNodeInternals').mockImplementation((...args) => { if (++calls > 5) throw new Error('repeated geometry updates'); return original(...args); });
  const binding = bindWorkflowNodeRotation(canvas, { nodeId: 'a', element: () => node, angle, withAngle, request: () => 'accept', onError: error => { errors.push(error); } });
  try {
    expect(binding.setAngle(78.69006752597977)).toBe('committed');
    for (let i = 0; i < 8; i++) await Promise.resolve();
    expect(errors).toEqual([]); expect(calls).toBeLessThanOrEqual(2); expect(cssRotate).toBe('78.6901deg');
    const previousCalls = calls; expect(binding.setAngle(78.690068)).toBe('committed');
    for (let i = 0; i < 8; i++) await Promise.resolve();
    expect(calls).toBeGreaterThan(previousCalls); expect(cssRotate).toBe('78.6901deg'); expect(errors).toEqual([]);
    binding.destroy(); expect(cssRotate).toBe('');
  } finally { binding.destroy(); canvas.destroy(); host.remove(); }
});

it.each([false, true])('leaves host-cancelled and secondary touch rotation gestures to the host (controlled=%s)', controlled => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph, { jumps: false, controlled: { nodes: controlled } });
  const request = vi.fn(() => 'accept' as const); const events = vi.fn(); const bubbled = vi.fn();
  const binding = bindWorkflowNodeRotation(canvas, { nodeId: 'a', element: () => host.querySelector('[data-node-id="a"]'), angle, withAngle, request, onEvent: events });
  const pointer = (type: string, x: number, y: number, primary = true) => { const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y }); Object.defineProperties(event, { pointerId: { value: 5 }, pointerType: { value: 'touch' }, isPrimary: { value: primary } }); return event; };
  const prevent = (event: Event) => event.preventDefault(); host.addEventListener('pointerdown', bubbled);
  try {
    const button = host.querySelector<HTMLButtonElement>('[data-node-rotation-control] button')!;
    host.addEventListener('pointerdown', prevent, true); button.dispatchEvent(pointer('pointerdown', 100, 50)); host.removeEventListener('pointerdown', prevent, true);
    window.dispatchEvent(pointer('pointerup', 50, 100)); expect(events).not.toHaveBeenCalled(); expect(request).not.toHaveBeenCalled();
    const secondary = pointer('pointerdown', 100, 50, false); button.dispatchEvent(secondary); window.dispatchEvent(pointer('pointerup', 50, 100, false));
    expect(secondary.defaultPrevented).toBe(false); expect(events).not.toHaveBeenCalled(); expect(request).not.toHaveBeenCalled(); expect(bubbled).toHaveBeenCalledTimes(2);
    button.dispatchEvent(pointer('pointerdown', 100, 50)); window.dispatchEvent(pointer('pointerup', 50, 100)); expect(request).toHaveBeenCalledTimes(1); expect(events.mock.calls.map(call => call[0].type)).toEqual(['start', 'end']);
  } finally { binding.destroy(); canvas.destroy(); host.remove(); }
});

it('commits a keyboard rotation once, supports undo/redo and persists the host angle', async () => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph, { jumps: false }); const history = createWorkflowHistory(canvas.graphState); const outcome = vi.fn();
  const binding = bindWorkflowNodeRotation(canvas, { nodeId: 'a', element: () => host.querySelector('[data-node-id="a"]'), angle, withAngle, request: () => 'accept', transact: operation => { history.begin(); try { const value = operation(); history.commit(); return value; } catch (error) { history.cancel(); throw error; } }, onOutcome: outcome });
  try {
    const button = host.querySelector<HTMLButtonElement>('[data-node-rotation-control] button')!; expect(button.getAttribute('aria-label')).toContain('Rotate');
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true })); await Promise.resolve();
    expect(outcome).toHaveBeenCalledWith('committed'); expect(angle(canvas.graphState.getNode('a')!)).toBe(15); expect(host.querySelector<HTMLElement>('[data-node-id="a"]')!.style.rotate).toBe('15deg');
    expect(history.undo(() => 'accept')).toBe('committed'); await Promise.resolve(); expect(angle(canvas.graphState.getNode('a')!)).toBe(0);
    expect(history.redo(() => 'accept')).toBe('committed'); await Promise.resolve(); expect(angle(canvas.graphState.getNode('a')!)).toBe(15);
    let stored: string | null = null; const persistence = createWorkflowPersistence({ load: () => stored, save: value => { stored = value; } });
    await persistence.saveGraph(canvas.getSnapshot(), canvas.getViewport()); expect((await persistence.restoreGraph<WorkflowCanvasNode>())!.graph.nodes[0]!.data).toMatchObject({ angle: 15, other: 'kept' });
  } finally { binding.destroy(); history.dispose(); canvas.destroy(); host.remove(); }
});

it.each(['reject', 'defer'] as const)('does not change graph or visual angle after host %s', async decision => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph, { jumps: false, controlled: { nodes: true } });
  const binding = bindWorkflowNodeRotation(canvas, { nodeId: 'a', element: () => host.querySelector('[data-node-id="a"]'), angle, withAngle, request: () => decision });
  try { const before = canvas.getSnapshot(); expect(binding.setAngle(45)).toBe(decision === 'defer' ? 'proposed' : 'cancelled'); await Promise.resolve(); expect(canvas.getSnapshot()).toEqual(before); expect(host.querySelector<HTMLElement>('[data-node-id="a"]')!.style.rotate).toBe('0deg'); }
  finally { binding.destroy(); canvas.destroy(); host.remove(); }
});

it('previews continuous pointer rotation without committing until release and cancels on host changes', async () => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph, { jumps: false }); const request = vi.fn(() => 'accept' as const); const events = vi.fn();
  const binding = bindWorkflowNodeRotation(canvas, { nodeId: 'a', element: () => host.querySelector('[data-node-id="a"]'), angle, withAngle, request, onEvent: events });
  const pointer = (type: string, x: number, y: number) => { const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y }); Object.defineProperty(event, 'pointerId', { value: 5 }); return event; };
  try {
    const button = host.querySelector<HTMLButtonElement>('[data-node-rotation-control] button')!; const before = canvas.getSnapshot();
    button.dispatchEvent(pointer('pointerdown', 100, 50)); window.dispatchEvent(pointer('pointermove', 50, 100));
    expect(canvas.getSnapshot()).toEqual(before); expect(host.querySelector<HTMLElement>('[data-node-id="a"]')!.style.rotate).toBe('90deg');
    window.dispatchEvent(pointer('pointerup', 50, 100)); expect(events.mock.calls.map(call => call[0].type)).toEqual(['start', 'progress', 'end']); expect(request).toHaveBeenCalledTimes(1); expect(angle(canvas.graphState.getNode('a')!)).toBe(90);
    await Promise.resolve(); button.dispatchEvent(pointer('pointerdown', 100, 50)); canvas.graphState.updateNode('a', { label: 'Host update' }); window.dispatchEvent(pointer('pointerup', 50, 100));
    expect(request).toHaveBeenCalledTimes(1); expect(canvas.graphState.getNode('a')!.label).toBe('Host update');
  } finally { binding.destroy(); canvas.destroy(); host.remove(); }
});

it('exports the rotated node while excluding its temporary rotation control', async () => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph, { jumps: false });
  const binding = bindWorkflowNodeRotation(canvas, { nodeId: 'a', element: () => host.querySelector('[data-node-id="a"]'), angle, withAngle, request: () => 'accept' });
  try {
    binding.setAngle(45); await Promise.resolve();
    const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' })); await canvas.exportPng({ rasterize });
    const svg = rasterize.mock.calls[0]![0]; expect(svg).toContain('45deg'); expect(svg).not.toContain('data-node-rotation-control');
  } finally { binding.destroy(); canvas.destroy(); host.remove(); }
});

it('preserves browser chords and composition while Shift+Arrow still rotates', () => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph, {jumps:false});
  const request = vi.fn(() => 'accept' as const);
  const binding = bindWorkflowNodeRotation(canvas, {nodeId:'a', element:() => host.querySelector('[data-node-id="a"]'), angle, withAngle, request});
  try {
    const button = host.querySelector<HTMLButtonElement>('[data-node-rotation-control] button')!;
    for (const init of [{ctrlKey:true}, {metaKey:true}, {altKey:true}, {isComposing:true}]) {
      const event = new KeyboardEvent('keydown', {key:'ArrowRight', bubbles:true, cancelable:true, ...init}); button.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false); expect(angle(canvas.graphState.getNode('a')!)).toBe(0);
    }
    const consumed = new KeyboardEvent('keydown', {key:'ArrowRight', bubbles:true, cancelable:true}); consumed.preventDefault(); button.dispatchEvent(consumed);
    expect(request).not.toHaveBeenCalled();
    const shift = new KeyboardEvent('keydown', {key:'ArrowRight', shiftKey:true, bubbles:true, cancelable:true}); button.dispatchEvent(shift);
    expect(shift.defaultPrevented).toBe(true); expect(request).toHaveBeenCalledTimes(1); expect(angle(canvas.graphState.getNode('a')!)).toBe(15);
  } finally { binding.destroy(); canvas.destroy(); host.remove(); }
});

it('cancels rotation on window blur and lost capture, restores preview and accepts a later gesture', async () => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph, {jumps:false});
  const request = vi.fn(() => 'accept' as const); const events = vi.fn();
  const binding = bindWorkflowNodeRotation(canvas, {nodeId:'a', element:() => host.querySelector('[data-node-id="a"]'), angle, withAngle, request, onEvent:events});
  const pointer = (type:string,x:number,y:number) => { const event = new MouseEvent(type, {bubbles:true, button:0, clientX:x, clientY:y}); Object.defineProperty(event, 'pointerId', {value:5}); return event; };
  try {
    const button = host.querySelector<HTMLButtonElement>('[data-node-rotation-control] button')!;
    const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    button.dispatchEvent(pointer('pointerdown',100,50)); window.dispatchEvent(pointer('pointermove',50,100));
    expect(node.style.rotate).toBe('90deg'); window.dispatchEvent(new Event('blur')); await Promise.resolve();
    expect(node.style.rotate).toBe('0deg'); window.dispatchEvent(pointer('pointerup',50,100)); expect(request).not.toHaveBeenCalled();
    button.dispatchEvent(pointer('pointerdown',100,50)); window.dispatchEvent(pointer('pointermove',50,100)); window.dispatchEvent(pointer('lostpointercapture',50,100)); await Promise.resolve();
    expect(node.style.rotate).toBe('0deg'); expect(events.mock.calls.filter(call => call[0].type === 'cancel')).toHaveLength(2); expect(request).not.toHaveBeenCalled();
    button.dispatchEvent(pointer('pointerdown',100,50)); window.dispatchEvent(pointer('pointerup',50,100)); expect(request).toHaveBeenCalledTimes(1);
  } finally { binding.destroy(); canvas.destroy(); host.remove(); }
});

it('uses the Beehexa touch target on coarse pointers and updates it without losing focus', async () => {
  const original = window.matchMedia; let coarse = false; const listeners = new Set<() => void>();
  Object.defineProperty(window, 'matchMedia', {configurable:true, value: () => ({get matches() {return coarse;}, addEventListener(_type:string, listener:() => void) {listeners.add(listener);}, removeEventListener(_type:string, listener:() => void) {listeners.delete(listener);}})});
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph, {jumps:false});
  const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!; node.style.setProperty('--bh-size-target-touch', '3rem');
  const binding = bindWorkflowNodeRotation(canvas, {nodeId:'a', element:() => node, angle, withAngle, request:() => 'accept'});
  try {
    const button = host.querySelector<HTMLButtonElement>('[data-node-rotation-control] button')!; const wrapper = button.closest<HTMLElement>('[data-workflow-control-key="node-rotation"]')!;
    expect(wrapper.style.width).toBe('28px'); button.focus(); coarse = true; for (const listener of listeners) listener(); await Promise.resolve();
    expect(wrapper.style.width).toBe('48px'); expect(document.activeElement).toBe(button);
    canvas.setViewport({x:0,y:0,zoom:2}); await Promise.resolve(); expect(wrapper.style.width).toBe('24px');
    coarse = false; for (const listener of listeners) listener(); await Promise.resolve(); expect(wrapper.style.width).toBe('14px');
  } finally { binding.destroy(); canvas.destroy(); host.remove(); Object.defineProperty(window, 'matchMedia', {configurable:true, value:original}); }
  expect(listeners.size).toBe(0);
});

it('cancels a pointer preview before applying a keyboard rotation', async () => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph, {jumps:false}); const events:string[]=[];
  const binding = bindWorkflowNodeRotation(canvas,{nodeId:'a',element:() => host.querySelector('[data-node-id="a"]'),angle,withAngle,request:() => {events.push('request');return 'accept';},onEvent:event => events.push(event.type)});
  const pointer = (type:string,x:number,y:number) => { const event = new MouseEvent(type,{bubbles:true,button:0,clientX:x,clientY:y}); Object.defineProperty(event,'pointerId',{value:5}); return event; };
  try {
    const button=host.querySelector<HTMLButtonElement>('[data-node-rotation-control] button')!;
    button.dispatchEvent(pointer('pointerdown',100,50)); window.dispatchEvent(pointer('pointermove',50,100));
    button.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true})); window.dispatchEvent(pointer('pointerup',50,100)); await Promise.resolve();
    expect(events).toEqual(['start','progress','cancel','request']); expect(angle(canvas.graphState.getNode('a')!)).toBe(1);
  } finally {binding.destroy();canvas.destroy();host.remove();}
});

it('does not commit a keyboard action when cancellation destroys the rotation binding', () => {
  const host=document.createElement('div'); document.body.append(host); const canvas=createWorkflowCanvas(host,graph,{jumps:false}); const request=vi.fn(() => 'accept' as const);
  let binding: ReturnType<typeof bindWorkflowNodeRotation>;
  binding=bindWorkflowNodeRotation(canvas,{nodeId:'a',element:() => host.querySelector('[data-node-id="a"]'),angle,withAngle,request,onEvent:event => {if(event.type === 'cancel') binding.destroy();}});
  const down=new MouseEvent('pointerdown',{bubbles:true,button:0,clientX:100,clientY:50}); Object.defineProperty(down,'pointerId',{value:5});
  try {const button=host.querySelector<HTMLButtonElement>('[data-node-rotation-control] button')!; button.dispatchEvent(down); button.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true})); expect(request).not.toHaveBeenCalled(); expect(angle(canvas.graphState.getNode('a')!)).toBe(0);}
  finally {binding.destroy();canvas.destroy();host.remove();}
});

it('resizes the focused rotation target on theme change and disconnects the sizing observer', async () => {
  const oldObserver = window.ResizeObserver; const oldMedia = window.matchMedia;
  const entries: Array<{ callback: ResizeObserverCallback; target?: Element; disconnected: boolean }> = [];
  class Observer { entry: typeof entries[number]; constructor(callback: ResizeObserverCallback) { this.entry = { callback, disconnected: false }; entries.push(this.entry); } observe(target: Element) { this.entry.target = target; } unobserve() {} disconnect() { this.entry.disconnected = true; } }
  Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: Observer });
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) });
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph, { jumps: false });
  const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!; node.style.setProperty('--bh-size-target-touch', '3rem');
  const binding = bindWorkflowNodeRotation(canvas, { nodeId: 'a', element: () => node, angle, withAngle, request: () => 'accept' });
  try {
    const observer = entries.find(item => item.target?.hasAttribute('data-node-rotation-sizing-probe'))!; expect(observer).toBeDefined();
    const button = host.querySelector<HTMLButtonElement>('[data-node-rotation-control] button')!; const wrapper = button.closest<HTMLElement>('[data-workflow-control-key="node-rotation"]')!;
    expect(wrapper.style.width).toBe('48px'); button.focus(); node.style.setProperty('--bh-size-target-touch', '4rem'); observer.callback([], {} as ResizeObserver); await Promise.resolve();
    expect(wrapper.style.width).toBe('64px'); expect(document.activeElement).toBe(button);
    binding.destroy(); expect(observer.disconnected).toBe(true); expect(node.querySelector('[data-node-rotation-sizing-probe]')).toBeNull();
  } finally { binding.destroy(); canvas.destroy(); host.remove(); Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: oldObserver }); Object.defineProperty(window, 'matchMedia', { configurable: true, value: oldMedia }); }
});
it('updates rotation accessible name and locale without replacing the focused button', async () => {
  const host=document.createElement('div'); document.body.append(host); const canvas=createWorkflowCanvas(host,graph,{jumps:false});
  const binding=bindWorkflowNodeRotation(canvas,{nodeId:'a',element:()=>host.querySelector('[data-node-id="a"]'),angle,withAngle,request:()=> 'accept'});
  try {const button=host.querySelector<HTMLButtonElement>('[data-node-rotation-control] button')!;button.focus();canvas.graphState.updateNode('a',{label:'Renamed'});await Promise.resolve(); expect(button.getAttribute('aria-label')).toContain('Renamed');
    binding.setLabel('Xoay'); await Promise.resolve();expect(button.getAttribute('aria-label')).toBe('Xoay');expect(button.title).toBe('Xoay');expect(document.activeElement).toBe(button);
    binding.setLabel(''); expect(button.getAttribute('aria-label')).toBe(''); expect(button.title).toBe(''); binding.setLabel(undefined); await Promise.resolve(); expect(button.getAttribute('aria-label')).toContain('Renamed');expect(button.title).toBe('Rotate node');expect(document.activeElement).toBe(button);
  } finally {binding.destroy();canvas.destroy();host.remove();}
});
it('changes the accessible label during a pointer preview without committing or losing host control', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,graph,{jumps:false,controlled:{nodes:true}});const request=vi.fn(()=> 'defer' as const);
  const binding=bindWorkflowNodeRotation(canvas,{nodeId:'a',element:()=>host.querySelector('[data-node-id="a"]'),angle,withAngle,request,label:'Original'});
  try {const button=host.querySelector<HTMLButtonElement>('[data-node-rotation-control] button')!;const event=new MouseEvent('pointerdown',{bubbles:true,button:0,clientX:100,clientY:50});Object.defineProperty(event,'pointerId',{value:1});button.dispatchEvent(event);binding.setLabel('Mới');expect(button.getAttribute('aria-label')).toBe('Mới');expect(button.title).toBe('Mới');expect(request).not.toHaveBeenCalled();expect(()=>binding.setLabel(42 as unknown as string)).toThrow(TypeError);} finally {binding.destroy();expect(()=>binding.setLabel('late')).toThrow();canvas.destroy();host.remove();}
});

it('uses the current viewport center when rotating after a pan', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, graph, { jumps: false });
  const binding = bindWorkflowNodeRotation(canvas, { nodeId: 'a', element: () => host.querySelector('[data-node-id="a"]'), angle, withAngle, request: () => 'accept' });
  const pointer = (type: string, x: number, y: number) => { const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y }); Object.defineProperty(event, 'pointerId', { value: 5 }); return event; };
  try {
    const button = host.querySelector<HTMLButtonElement>('[data-node-rotation-control] button')!;
    button.dispatchEvent(pointer('pointerdown', 100, 50));
    canvas.setViewport({ x: 100, y: 0, zoom: 1 });
    window.dispatchEvent(pointer('pointermove', 150, 100));
    window.dispatchEvent(pointer('pointerup', 150, 100));
    expect(angle(canvas.graphState.getNode('a')!)).toBeCloseTo(-90);
  } finally { binding.destroy(); canvas.destroy(); host.remove(); }
});

it('uses the current zoom on pointerup without a preceding move', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, graph, { jumps: false });
  const binding = bindWorkflowNodeRotation(canvas, { nodeId: 'a', element: () => host.querySelector('[data-node-id="a"]'), angle, withAngle, request: () => 'accept' });
  const pointer = (type: string, x: number, y: number) => { const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y }); Object.defineProperty(event, 'pointerId', { value: 5 }); return event; };
  try {
    host.querySelector<HTMLButtonElement>('[data-node-rotation-control] button')!.dispatchEvent(pointer('pointerdown', 100, 50));
    canvas.setViewport({ x: 0, y: 0, zoom: 2 });
    window.dispatchEvent(pointer('pointerup', 150, 100));
    expect(angle(canvas.graphState.getNode('a')!)).toBeCloseTo(90);
  } finally { binding.destroy(); canvas.destroy(); host.remove(); }
});
