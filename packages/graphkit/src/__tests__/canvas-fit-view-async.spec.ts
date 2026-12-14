// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

const observers: TestObserver[] = [];
class TestObserver {
  callback: ResizeObserverCallback;
  constructor(callback: ResizeObserverCallback) { this.callback = callback; observers.push(this); }
  observe() {} unobserve() {} disconnect() {}
  notify() { this.callback([], this as unknown as ResizeObserver); }
}
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); document.body.replaceChildren(); observers.length = 0; });
function setup(request?: () => 'accept' | 'reject' | 'defer', controlled = false) {
  vi.stubGlobal('ResizeObserver', TestObserver);
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 100 }], edges: [] }, { navigation: { request, controlled }, controlled: { nodes: controlled } });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const node = host.querySelector<HTMLElement>('[data-node-id=a]')!;
  let paneWidth = 0; let paneHeight = 0; let nodeWidth = 0; let nodeHeight = 0;
  Object.defineProperties(root, { clientWidth: { get: () => paneWidth }, clientHeight: { get: () => paneHeight } });
  Object.defineProperties(node, { offsetWidth: { get: () => nodeWidth }, offsetHeight: { get: () => nodeHeight } });
  return { canvas, root, setPane: (w: number, h: number) => { paneWidth = w; paneHeight = h; }, setNode: (w: number, h: number) => { nodeWidth = w; nodeHeight = h; }, notify: () => observers.at(-1)!.notify() };
}
it('waits for pane and selected node measurement without polling', async () => {
  const f = setup(); let resolved = false; const result = f.canvas.fitViewAsync({ nodes: [{ id: 'a' }], padding: 0 }).then(value => { resolved = true; return value; });
  await Promise.resolve(); expect(resolved).toBe(false); f.setPane(400, 300); f.notify(); await Promise.resolve(); expect(resolved).toBe(false);
  f.setNode(100, 100); f.notify(); expect(await result).toBe('committed'); expect(f.canvas.getViewport()).toEqual({ x: 100, y: 50, zoom: 2 }); f.canvas.destroy();
});
it('rechecks a hidden pane when an ancestor changes without ResizeObserver', async () => {
  const f = setup(); vi.stubGlobal('ResizeObserver', undefined); f.setNode(100, 100);
  let result: string | undefined; const pending = f.canvas.fitViewAsync({ padding: 0 }).then(value => { result = value; return value; });
  await Promise.resolve(); expect(result).toBeUndefined(); f.setPane(400, 300); f.root.parentElement!.setAttribute('data-layout-ready', 'yes');
  expect(await pending).toBe('committed'); expect(f.canvas.getViewport()).toEqual({ x: 100, y: 50, zoom: 2 }); f.canvas.destroy();
});
it('cleans fallback observers when coalesced fits are cancelled or destroyed', async () => {
  const f = setup(); vi.stubGlobal('ResizeObserver', undefined); const disconnect = vi.spyOn(MutationObserver.prototype, 'disconnect');
  const first = f.canvas.fitViewAsync(); const second = f.canvas.fitViewAsync(); await Promise.resolve();
  f.canvas.cancelFitView(); expect(await first).toBe('cancelled'); expect(await second).toBe('cancelled'); expect(disconnect).toHaveBeenCalled();
  const afterCancel = disconnect.mock.calls.length; const third = f.canvas.fitViewAsync(); f.canvas.destroy(); expect(await third).toBe('cancelled'); expect(disconnect.mock.calls.length).toBeGreaterThan(afterCancel);
});
it('rechecks pending measurements on animation completion without ResizeObserver', async () => {
  const f = setup(); vi.stubGlobal('ResizeObserver', undefined); f.setPane(400, 300); const pending = f.canvas.fitViewAsync({ padding: 0 });
  await Promise.resolve(); f.setNode(100, 100); f.root.querySelector('[data-node-id="a"]')!.dispatchEvent(new Event('animationend', { bubbles: true }));
  expect(await pending).toBe('committed'); f.canvas.destroy();
});
it('honors controlled deferred and rejected outcomes', async () => {
  for (const [request, controlled, outcome] of [[() => 'defer' as const, true, 'proposed'], [() => 'reject' as const, false, 'cancelled']] as const) {
    const f = setup(request, controlled); f.setPane(400, 300); f.setNode(100, 100);
    expect(await f.canvas.fitViewAsync({ padding: 0 })).toBe(outcome); expect(f.canvas.getViewport()).toEqual({ x: 0, y: 0, zoom: 1 }); f.canvas.destroy();
  }
});
it('cancels pending requests on abort, replacement, explicit cancel and destroy', async () => {
  const f = setup(); const controller = new AbortController(); const first = f.canvas.fitViewAsync({ signal: controller.signal }); controller.abort(); expect(await first).toBe('cancelled');
  const second = f.canvas.fitViewAsync(); const third = f.canvas.fitViewAsync(); f.canvas.cancelFitView(); expect(await second).toBe('cancelled'); expect(await third).toBe('cancelled');
  const fourth = f.canvas.fitViewAsync(); f.canvas.destroy(); expect(await fourth).toBe('cancelled');
});
it('times out only when requested', async () => {
  vi.useFakeTimers(); const f = setup(); const pending = f.canvas.fitViewAsync({ timeoutMs: 50 }); await vi.advanceTimersByTimeAsync(49);
  let settled = false; void pending.then(() => { settled = true; }); await Promise.resolve(); expect(settled).toBe(false);
  await vi.advanceTimersByTimeAsync(1); expect(await pending).toBe('cancelled'); f.canvas.destroy(); vi.useRealTimers();
});
it('runs the existing viewport transition and cancels it through AbortSignal', async () => {
  let now = 0; let next = 0; const frames = new Map<number, FrameRequestCallback>();
  vi.spyOn(window.performance, 'now').mockImplementation(() => now);
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { frames.set(++next, callback); return next; });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { frames.delete(id); });
  const f = setup(); f.setPane(400, 300); f.setNode(100, 100); const abort = new AbortController();
  const result = f.canvas.fitViewAsync({ duration: 100, interpolate: 'linear', ease: value => value, reducedMotion: false, signal: abort.signal });
  await Promise.resolve(); now = 50; const work = [...frames.values()]; frames.clear(); work.forEach(fn => fn(now)); expect(f.canvas.getViewport().zoom).not.toBe(1);
  abort.abort(); expect(await result).toBe('cancelled'); expect(frames.size).toBe(0); f.canvas.destroy();
});
it('waits for a later graph commit and fits hidden nodes with host dimensions', async () => {
  const f = setup(); f.setPane(400, 300); f.setNode(100, 100);
  const pending = f.canvas.fitViewAsync({ nodes: [{ id: 'hidden' }], includeHiddenNodes: true, padding: 0 });
  await Promise.resolve(); f.canvas.graphState.addNode({ id: 'hidden', label: 'Hidden', hidden: true, position: { x: 500, y: 0 }, width: 100, height: 100 });
  expect(await pending).toBe('committed'); expect(f.canvas.getViewport()).toEqual({ x: -900, y: 50, zoom: 2 }); f.canvas.destroy();
});
it('does not let a pending fit override a later sync or synchronous fit', async () => {
  const f = setup(); const first = f.canvas.fitViewAsync(); f.canvas.setViewport({ x: 20, y: 10, zoom: 1 }); expect(await first).toBe('cancelled');
  const second = f.canvas.fitViewAsync(); expect(f.canvas.fitView()).toBe(false); expect(await second).toBe('cancelled'); f.canvas.destroy();
});
it('completes an animated fit with the requested interpolation and duration', async () => {
  let now = 0; let next = 0; const frames = new Map<number, FrameRequestCallback>();
  vi.spyOn(window.performance, 'now').mockImplementation(() => now);
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { frames.set(++next, callback); return next; });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { frames.delete(id); });
  const f = setup(); f.setPane(400, 300); f.setNode(100, 100); const easing = vi.fn((t: number) => t);
  const result = f.canvas.fitViewAsync({ duration: 100, interpolate: 'linear', ease: easing, reducedMotion: false, padding: 0 });
  await Promise.resolve(); now = 100; const work = [...frames.values()]; frames.clear(); work.forEach(fn => fn(now));
  expect(await result).toBe('committed'); expect(easing).toHaveBeenCalledWith(1); expect(f.canvas.getViewport()).toEqual({ x: 100, y: 50, zoom: 2 }); f.canvas.destroy();
});
it('does not impose a timeout when the host omitted one', async () => {
  vi.useFakeTimers(); const f = setup(); let settled = false;
  const result = f.canvas.fitViewAsync().then(outcome => { settled = true; return outcome; });
  await vi.advanceTimersByTimeAsync(60000); expect(settled).toBe(false); f.canvas.cancelFitView(); expect(await result).toBe('cancelled');
  f.canvas.destroy(); vi.useRealTimers();
});
it('treats collapsed descendants as hidden in lifecycle readiness and rechecks on expansion', () => {
  let measured = true;
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.dataset.nodeId === 'child' && !measured ? 0 : 100; });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.dataset.nodeId === 'child' && !measured ? 0 : 100; });
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'group', label: 'Group', position: { x: 0, y: 0 }, group: { expanded: false } },
    { id: 'child', label: 'Child', parentId: 'group', position: { x: 10, y: 10 } },
  ], edges: [] });
  expect(canvas.lifecycle.getSnapshot().nodesMeasured).toBe(true);
  measured = false; canvas.graphState.updateNode('group', { group: { expanded: true } });
  expect(canvas.lifecycle.getSnapshot().nodesMeasured).toBe(false);
  measured = true; canvas.updateNodeInternals('child'); expect(canvas.lifecycle.getSnapshot().nodesMeasured).toBe(true);
  canvas.destroy();
});
it('fits matching requested nodes without waiting for other missing IDs', async () => {
  const f = setup(); f.setPane(400, 300); f.setNode(100, 100);
  expect(await f.canvas.fitViewAsync({ nodes: [{ id: 'a' }, { id: 'missing' }], padding: 0 })).toBe('committed');
  expect(f.canvas.getViewport()).toEqual({ x: 100, y: 50, zoom: 2 }); f.canvas.destroy();
});
function gesturePointer(type: string, x: number, y: number, init: MouseEventInit = {}) {
  const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y, ...init });
  Object.defineProperty(event, 'pointerId', { value: 19 });
  return event;
}
it.each([false, true])('cancels a pending fit when a node drag actually starts (controlled=%s)', async controlled => {
  const f = setup(undefined, controlled); const node = f.root.querySelector<HTMLElement>('[data-node-id=a]')!;
  const result = f.canvas.fitViewAsync(); await Promise.resolve();
  node.dispatchEvent(gesturePointer('pointerdown', 10, 10)); node.dispatchEvent(gesturePointer('pointermove', 30, 30));
  f.setPane(400, 300); f.setNode(100, 100); f.notify();
  expect(await result).toBe('cancelled'); expect(f.canvas.getViewport()).toEqual({ x: 0, y: 0, zoom: 1 });
  node.dispatchEvent(gesturePointer('pointercancel', 30, 30)); f.canvas.destroy();
});
it('does not cancel a pending fit for a node click or motion below drag threshold', async () => {
  const f=setup(); const node=f.root.querySelector<HTMLElement>('[data-node-id=a]')!;const result=f.canvas.fitViewAsync();
  node.dispatchEvent(gesturePointer('pointerdown',10,10));node.dispatchEvent(gesturePointer('pointermove',11,10));node.dispatchEvent(gesturePointer('pointerup',11,10));
  f.setPane(400,300);f.setNode(100,100);f.notify();expect(await result).toBe('committed'); f.canvas.destroy();
});
it('cancels a pending fit when keyed box selection begins', async () => {
  const f=setup(); f.canvas.setGesturePolicy({selectionThresholdMode:'vue-flow'});const result=f.canvas.fitViewAsync();
  f.root.dispatchEvent(gesturePointer('pointerdown',0,0,{shiftKey:true}));f.root.dispatchEvent(gesturePointer('pointermove',30,30,{shiftKey:true}));
  f.setPane(400,300);f.setNode(100,100);f.notify();expect(await result).toBe('cancelled');
  f.root.dispatchEvent(gesturePointer('pointercancel',30,30));f.canvas.destroy();
});
it('rejects a new async fit during an active drag but permits it after cancellation', async () => {
  const f=setup();const node=f.root.querySelector<HTMLElement>('[data-node-id=a]')!;
  node.dispatchEvent(gesturePointer('pointerdown',10,10));node.dispatchEvent(gesturePointer('pointermove',30,30));
  expect(await f.canvas.fitViewAsync()).toBe('cancelled');
  node.dispatchEvent(gesturePointer('pointercancel',30,30));const later=f.canvas.fitViewAsync();f.setPane(400,300);f.setNode(100,100);f.notify();expect(await later).toBe('committed');f.canvas.destroy();
});

it('does not start an async fit reentrantly from node drag start or while selecting', async () => {
  const f=setup();const node=f.root.querySelector<HTMLElement>('[data-node-id=a]')!;let started:Promise<string>|undefined;
  f.canvas.on('nodeDragStart',()=>{started=f.canvas.fitViewAsync();});
  node.dispatchEvent(gesturePointer('pointerdown',10,10));node.dispatchEvent(gesturePointer('pointermove',30,30));
  expect(await started).toBe('cancelled');node.dispatchEvent(gesturePointer('pointercancel',30,30));
  f.canvas.setGesturePolicy({selectionThresholdMode:'vue-flow'});f.root.dispatchEvent(gesturePointer('pointerdown',0,0,{shiftKey:true}));f.root.dispatchEvent(gesturePointer('pointermove',30,30,{shiftKey:true}));
  expect(await f.canvas.fitViewAsync()).toBe('cancelled');f.root.dispatchEvent(gesturePointer('pointercancel',30,30));f.canvas.destroy();
});
it('fits at a settled pane size when the host requests settling', async () => {
  const frames=new Map<number,FrameRequestCallback>();let next=0;vi.spyOn(window,'requestAnimationFrame').mockImplementation(callback=>{frames.set(++next,callback);return next;});vi.spyOn(window,'cancelAnimationFrame').mockImplementation(id=>{frames.delete(id)});
  const f=setup();f.setPane(200,200);f.setNode(100,100);let done=false;const result=f.canvas.fitViewAsync({settle:true,padding:0}).then(value=>{done=true;return value;});await Promise.resolve();
  expect(done).toBe(false);const tick=()=>{const pending=[...frames.values()];frames.clear();pending.forEach(callback=>callback(0));};tick();f.setPane(300,200);tick();f.setPane(400,300);tick();expect(done).toBe(false);tick();tick();expect(await result).toBe('committed');expect(f.canvas.getViewport()).toEqual({x:100,y:50,zoom:2});f.canvas.destroy();
});
it('stops settled-fit frames on abort and destroy; an unsized pane waits for an observer', async () => {
  const frames=new Map<number,FrameRequestCallback>();let next=0;vi.spyOn(window,'requestAnimationFrame').mockImplementation(callback=>{frames.set(++next,callback);return next;});vi.spyOn(window,'cancelAnimationFrame').mockImplementation(id=>{frames.delete(id)});
  const f=setup();f.setNode(100,100);const abort=new AbortController();const waiting=f.canvas.fitViewAsync({settle:true,signal:abort.signal});await Promise.resolve();expect(frames.size).toBe(0);
  f.setPane(300,200);f.notify();await Promise.resolve();expect(frames.size).toBe(1);abort.abort();expect(await waiting).toBe('cancelled');expect(frames.size).toBe(0);
  const pending=f.canvas.fitViewAsync({settle:true});await Promise.resolve();expect(frames.size).toBe(1);f.canvas.destroy();expect(await pending).toBe('cancelled');expect(frames.size).toBe(0);
});
it('fits after bounded changing frames and honors controlled viewport proposals', async () => {
  const frames=new Map<number,FrameRequestCallback>();let next=0;vi.spyOn(window,'requestAnimationFrame').mockImplementation(callback=>{frames.set(++next,callback);return next;});vi.spyOn(window,'cancelAnimationFrame').mockImplementation(id=>{frames.delete(id)});
  const f=setup(()=> 'defer',true);f.setPane(200,200);f.setNode(100,100);const pending=f.canvas.fitViewAsync({settle:true,padding:0});await Promise.resolve();
  for(let i=0;i<30;i++){f.setPane(201+i,200);const frame=[...frames.values()];frames.clear();expect(frame).toHaveLength(1);frame[0]!(i);}
  expect(await pending).toBe('proposed');expect(f.canvas.getViewport()).toEqual({x:0,y:0,zoom:1});expect(frames.size).toBe(0);f.canvas.destroy();
});
it('starts a fresh settled-fit sequence after the pane becomes hidden and visible', async () => {
  const frames=new Map<number,FrameRequestCallback>();let next=0;vi.spyOn(window,'requestAnimationFrame').mockImplementation(callback=>{frames.set(++next,callback);return next;});vi.spyOn(window,'cancelAnimationFrame').mockImplementation(id=>{frames.delete(id)});
  const f=setup();f.setPane(200,200);f.setNode(100,100);const pending=f.canvas.fitViewAsync({settle:true,padding:0});await Promise.resolve();const tick=()=>{const frame=[...frames.values()];frames.clear();frame.forEach(callback=>callback(0));};tick();f.setPane(0,0);tick();expect(frames.size).toBe(0);f.setPane(400,300);f.notify();await Promise.resolve();tick();tick();tick();expect(await pending).toBe('committed');expect(f.canvas.getViewport()).toEqual({x:100,y:50,zoom:2});f.canvas.destroy();
});


it('coalesces waiting fits using the latest options and resolves all callers', async () => {
  const f = setup(); const first = f.canvas.fitViewAsync({padding: 0}); const second = f.canvas.fitViewAsync({padding: 90});
  f.setPane(400, 300); f.setNode(100, 100); f.notify();
  expect(await Promise.all([first, second])).toEqual(['committed','committed']);
  expect(f.canvas.getViewport()).toEqual({x:140,y:90,zoom:1.2}); f.canvas.destroy();
});

it('aborts only the caller while a coalesced fit remains pending', async () => {
  const f = setup(); const abort = new AbortController();
  const first = f.canvas.fitViewAsync({signal:abort.signal}); const second = f.canvas.fitViewAsync({padding:0});
  abort.abort(); expect(await first).toBe('cancelled');
  f.setPane(400,300); f.setNode(100,100); f.notify(); expect(await second).toBe('committed'); f.canvas.destroy();
});

it('does not replace another waiting fit with an already aborted caller', async () => {
  const f = setup(); const first = f.canvas.fitViewAsync({padding:0}); const controller = new AbortController(); controller.abort();
  expect(await f.canvas.fitViewAsync({signal:controller.signal})).toBe('cancelled');
  f.setPane(400,300); f.setNode(100,100); f.notify(); expect(await first).toBe('committed'); f.canvas.destroy();
});


it('uses the newest remaining options if the latest caller aborts', async () => {
  const f = setup(); const controller = new AbortController(); const first = f.canvas.fitViewAsync({padding:0}); const second = f.canvas.fitViewAsync({padding:90,signal:controller.signal});
  controller.abort(); expect(await second).toBe('cancelled'); f.setPane(400,300); f.setNode(100,100); f.notify();
  expect(await first).toBe('committed'); expect(f.canvas.getViewport()).toEqual({x:100,y:50,zoom:2}); f.canvas.destroy();
});

it('settles callers separately when one fit times out', async () => {
  vi.useFakeTimers(); const f = setup(); const first = f.canvas.fitViewAsync({timeoutMs:10}); const second = f.canvas.fitViewAsync({padding:0});
  await vi.advanceTimersByTimeAsync(10); expect(await first).toBe('cancelled'); f.setPane(400,300); f.setNode(100,100); f.notify();
  expect(await second).toBe('committed'); f.canvas.destroy(); vi.useRealTimers();
});

it('returns the same controlled proposal to each pending caller', async () => {
  const request = vi.fn(() => 'defer' as const); const f = setup(request,true);
  const first = f.canvas.fitViewAsync(); const second = f.canvas.fitViewAsync({padding:0}); f.setPane(400,300); f.setNode(100,100); f.notify();
  expect(await Promise.all([first,second])).toEqual(['proposed','proposed']); expect(request).toHaveBeenCalledTimes(1); f.canvas.destroy();
});

it('rejects only the new caller when its signal registration throws', async () => {
  const f = setup(); const first = f.canvas.fitViewAsync({padding:0}); const failure = new Error('signal add');
  const signal = {aborted:false,addEventListener() {throw failure;},removeEventListener() {}} as unknown as AbortSignal;
  await expect(f.canvas.fitViewAsync({signal})).rejects.toBe(failure);
  f.setPane(400,300); f.setNode(100,100); f.notify(); expect(await first).toBe('committed'); f.canvas.destroy();
});

it('settles every fit caller even when a signal cleanup throws undefined', async () => {
  const f = setup(); const signal = {aborted:false,addEventListener() {},removeEventListener() {throw undefined;}} as unknown as AbortSignal;
  const first = f.canvas.fitViewAsync({signal}); const second = f.canvas.fitViewAsync({padding:0});
  f.setPane(400,300); f.setNode(100,100); f.notify();
  await expect(first).rejects.toBeUndefined(); expect(await second).toBe('committed'); f.canvas.destroy();
});

it.each([false,true])('finishes empty measurable graph fits without a viewport proposal (controlled=%s)', async controlled => {
  vi.stubGlobal('ResizeObserver',TestObserver);const host=document.createElement('div');document.body.append(host);const request=vi.fn(()=> 'defer' as const);
  const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]},{navigation:{controlled,request}});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;
  Object.defineProperties(root,{clientWidth:{value:400},clientHeight:{value:300}});
  const before=canvas.getViewport();expect(await canvas.fitViewAsync()).toBe('committed');expect(canvas.getViewport()).toEqual(before);expect(request).not.toHaveBeenCalled();canvas.destroy();
});

it('waits for an empty pane to become measurable before finishing its empty fit', async () => {
  vi.stubGlobal('ResizeObserver',TestObserver);const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]});
  const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;let width=0;Object.defineProperties(root,{clientWidth:{get:()=>width},clientHeight:{value:300}});
  let result:string|undefined;const pending=canvas.fitViewAsync().then(value=>{result=value;});await Promise.resolve();expect(result).toBeUndefined();width=400;observers.at(-1)!.notify();await pending;expect(result).toBe('committed');canvas.destroy();
});

it('keeps waiting for an explicitly requested node even when the graph starts empty', async () => {
  vi.stubGlobal('ResizeObserver',TestObserver);const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;
  Object.defineProperties(root,{clientWidth:{value:400},clientHeight:{value:300}});let result:string|undefined;
  const pending=canvas.fitViewAsync({nodes:[{id:'later'}],includeHiddenNodes:true,padding:0}).then(value=>{result=value;});await Promise.resolve();expect(result).toBeUndefined();
  canvas.graphState.addNode({id:'later',label:'Later',hidden:true,position:{x:0,y:0},width:100,height:100});await pending;expect(result).toBe('committed');canvas.destroy();
});

it('coalesces empty fits and settles an aborted caller independently', async () => {
  vi.stubGlobal('ResizeObserver',TestObserver);const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;
  Object.defineProperties(root,{clientWidth:{value:400},clientHeight:{value:300}});const abort=new AbortController();const first=canvas.fitViewAsync({signal:abort.signal});const second=canvas.fitViewAsync();abort.abort();
  expect(await Promise.all([first,second])).toEqual(['cancelled','committed']);canvas.destroy();
});

it.each([false, true])('optionally fits the currently computed route bounds (controlled=%s)', async controlled => {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(100);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(50);
  const host = document.createElement('div'); document.body.append(host);
  const request = vi.fn((_viewport: { x: number; y: number; zoom: number }) => controlled ? 'defer' as const : 'accept' as const);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 },
    { id: 'b', label: 'B', position: { x: 800, y: 0 }, width: 100, height: 50 },
  ], edges: [{ id: 'e', source: 'a', target: 'b', controlPoints: [{ x: 450, y: 600 }] }] }, { navigation: { controlled, request }, jumps: false });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  Object.defineProperties(root, { clientWidth: { value: 400 }, clientHeight: { value: 200 } });
  try {
    expect(() => canvas.fitView({ includeComputedEdgeRoutes: 'yes' as never })).toThrow(/fit view/i);
    canvas.fitView({ padding: 0 }); const baseline = request.mock.lastCall![0];
    canvas.fitView({ padding: 0, includeComputedEdgeRoutes: true }); const withRoute = request.mock.lastCall![0];
    expect(withRoute.zoom).toBeLessThan(baseline.zoom);
    expect(withRoute.y + 600 * withRoute.zoom).toBeLessThanOrEqual(200);
    canvas.fitView({ nodes: [{ id: 'a' }], padding: 0, includeComputedEdgeRoutes: true });
    expect(request.mock.lastCall![0].zoom).toBeLessThan(baseline.zoom);
    const before = canvas.getViewport();
    expect(await canvas.fitViewAsync({ padding: 0, includeComputedEdgeRoutes: true })).toBe(controlled ? 'proposed' : 'committed');
    expect(request.mock.lastCall![0].zoom).toBeCloseTo(withRoute.zoom);
    if (controlled) expect(canvas.getViewport()).toEqual(before);
    expect(() => canvas.setControlsFitViewOptions({ includeComputedEdgeRoutes: 'yes' as never })).toThrow(/fit view/i);
    canvas.setControlsFitViewOptions({ padding: 0, includeComputedEdgeRoutes: true });
    if (!controlled) canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    request.mockClear(); root.querySelector<HTMLButtonElement>('button[aria-label="Fit view"]')!.click();
    expect(request.mock.lastCall![0].zoom).toBeCloseTo(withRoute.zoom);
  } finally { canvas.destroy(); host.remove(); }
});

it('retains computed-route fitting while an async fit waits for the pane', async () => {
  const f = setup(); f.setNode(100, 100);
  f.canvas.graphState.addNode({ id: 'b', label: 'B', position: { x: 800, y: 0 }, width: 100, height: 100 });
  f.canvas.graphState.addEdge({ id: 'e', source: 'a', target: 'b', controlPoints: [{ x: 450, y: 600 }] });
  const b = f.root.querySelector<HTMLElement>('[data-node-id=b]')!;
  Object.defineProperties(b, { offsetWidth: { value: 100 }, offsetHeight: { value: 100 } });
  try {
    let settled = false; const fit = f.canvas.fitViewAsync({ padding: 0, includeComputedEdgeRoutes: true }).then(result => { settled = true; return result; });
    await Promise.resolve(); expect(settled).toBe(false);
    f.setPane(400, 200); f.notify(); expect(await fit).toBe('committed');
    const viewport = f.canvas.getViewport(); expect(viewport.y + 600 * viewport.zoom).toBeLessThanOrEqual(200);
  } finally { f.canvas.destroy(); }
});

it('fits computed routes even when their edge elements are culled', () => {
  const frames = new Map<number, FrameRequestCallback>(); let next = 0;
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { frames.set(++next, callback); return next; });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { frames.delete(id); });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(100);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(50);
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 1000, y: 0 }, width: 100, height: 50 },
    { id: 'b', label: 'B', position: { x: 1200, y: 0 }, width: 100, height: 50 },
  ], edges: [{ id: 'e', source: 'a', target: 'b', controlPoints: [{ x: 1150, y: 600 }] }] }, {
    onlyRenderVisibleElements: true, jumps: false,
    culling: { canCapture: () => true, revision: () => 0, subscribeInvalidation: () => () => {}, nodeBounds: () => null, edgeBounds: () => ({ x: 1000, y: 0, width: 300, height: 650 }), stage: async () => { throw new Error('not used'); } },
  });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 400 }, clientHeight: { value: 200 } });
  try {
    canvas.setViewport({ x: 0, y: 0, zoom: 1 }); const pending = [...frames.values()]; frames.clear(); pending.forEach(callback => callback(performance.now()));
    expect(host.querySelector('[data-edge-id="e"]')).toBeNull(); expect(host.querySelector('[data-workflow-culling-edge-proxy="e"]')).not.toBeNull();
    expect(canvas.fitView({ padding: 0, includeComputedEdgeRoutes: true })).toBe(true);
    const viewport = canvas.getViewport(); expect(viewport.y + 600 * viewport.zoom).toBeLessThanOrEqual(200);
  } finally { canvas.destroy(); }
});
