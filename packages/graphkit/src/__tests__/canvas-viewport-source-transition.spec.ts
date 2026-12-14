// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); document.body.replaceChildren(); });
function mount(controlled = false) {
  const host = document.createElement('div'); document.body.append(host); const proposals: { x: number; y: number; zoom: number }[] = [];
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { navigation: { vueFlowGestures: true, controlled, request: next => { proposals.push({ ...next }); return controlled ? 'defer' : 'accept'; } } });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  Object.defineProperties(root, { clientWidth: { value: 400 }, clientHeight: { value: 300 } });
  return { host, root, canvas, proposals };
}
function raf() {
  let now = 0; let id = 0; const pending = new Map<number, FrameRequestCallback>();
  vi.spyOn(window.performance, 'now').mockImplementation(() => now);
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { pending.set(++id, callback); return id; });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(handle => { pending.delete(handle); });
  return { tick(time: number) { now = time; const calls = [...pending.values()]; pending.clear(); calls.forEach(callback => callback(time)); }, count: () => pending.size };
}

it.each([[0, 100, -.2], [1, 2, -.1], [2, 1, -1]])('uses source wheel exponent for delta mode %i', (deltaMode, deltaY, exponent) => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Linux x86_64');
  const { root, canvas } = mount();
  root.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: 100, clientY: 50, deltaY, deltaMode }));
  const view = canvas.getViewport(); expect(view.zoom).toBeCloseTo(2 ** exponent, 10);
  expect((100 - view.x) / view.zoom).toBeCloseTo(100, 10); expect((50 - view.y) / view.zoom).toBeCloseTo(50, 10); canvas.destroy();
});

it('uses source trackpad pinch amplification only on macOS', () => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Macintosh');
  const { root, canvas } = mount();
  root.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -2 }));
  expect(canvas.getViewport().zoom).toBeCloseTo(2 ** .04, 10); canvas.destroy();
});

it('animates a double-click zoom about the click and honors reduced motion', () => {
  const timer = raf(); vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false }));
  const { root, canvas, host } = mount();
  root.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: 100, clientY: 50 }));
  expect(canvas.getViewport().zoom).toBe(1); expect(timer.count()).toBe(1);
  timer.tick(125); const middle = canvas.getViewport(); expect(middle.zoom).toBeGreaterThan(1); expect(middle.zoom).toBeLessThan(2); expect((100 - middle.x) / middle.zoom).toBeCloseTo(100);
  timer.tick(250); const view = canvas.getViewport(); expect(view.zoom).toBeCloseTo(2); expect((100 - view.x) / view.zoom).toBeCloseTo(100);
  host.classList.add('bh-motion-reduced'); root.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, shiftKey: true, clientX: 100, clientY: 50 }));
  expect(canvas.getViewport().zoom).toBeCloseTo(1); expect(timer.count()).toBe(0); canvas.destroy();
});

it('does not mutate a controlled viewport after double-click is deferred', () => {
  const timer = raf(); vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false }));
  const { root, canvas, proposals } = mount(true);
  root.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: 100, clientY: 50 }));
  expect(proposals).toEqual([]); expect(timer.count()).toBe(1);
  timer.tick(125); expect(proposals.some(proposal => proposal.zoom > 1)).toBe(true);
  expect(canvas.getViewport()).toEqual({ x: 0, y: 0, zoom: 1 }); expect(timer.count()).toBe(0); canvas.destroy();
});

it('cancels double-click animation on a wheel gesture without stale frames', () => {
  const timer = raf(); vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false }));
  const { root, canvas } = mount();
  root.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: 100, clientY: 50 })); timer.tick(80);
  root.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 20 }));
  const afterWheel = canvas.getViewport(); timer.tick(250); expect(canvas.getViewport()).toEqual(afterWheel); expect(timer.count()).toBe(0); canvas.destroy();
});

it('zooms non-draggable node content in source mode while respecting host controls and dynamic ownership', () => {
  const host=document.createElement('div');document.body.append(host);host.classList.add('bh-motion-reduced');
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'locked',label:'Locked',draggable:false,position:{x:0,y:0}},{id:'open',label:'Open',draggable:true,position:{x:300,y:0}}],edges:[]},{navigation:{vueFlowGestures:true}});
  const locked=host.querySelector<HTMLElement>('[data-node-id="locked"]')!, open=host.querySelector<HTMLElement>('[data-node-id="open"]')!;let clicks=0;canvas.on('nodeDoubleClick',()=>clicks++);
  const event=()=>new MouseEvent('dblclick',{bubbles:true,cancelable:true,clientX:20,clientY:20});
  try {
    const first=event();locked.dispatchEvent(first);expect(first.defaultPrevented).toBe(true);expect(canvas.getViewport().zoom).toBe(2);expect(clicks).toBe(1);
    canvas.setViewport({x:0,y:0,zoom:1});open.dispatchEvent(event());expect(canvas.getViewport().zoom).toBe(1);
    locked.classList.add('nopan');locked.dispatchEvent(event());expect(canvas.getViewport().zoom).toBe(1);locked.classList.remove('nopan');
    const nested=document.createElement('div');nested.className='graphkit-canvas';locked.append(nested);nested.dispatchEvent(event());expect(canvas.getViewport().zoom).toBe(1);nested.remove();
    canvas.setViewport({x:0,y:0,zoom:2});locked.dispatchEvent(event());expect(canvas.getViewport().zoom).toBe(2);canvas.setViewport({x:0,y:0,zoom:1});
    const control=document.createElement('button');locked.append(control);control.dispatchEvent(event());expect(canvas.getViewport().zoom).toBe(1);
    const cancel=(e:Event)=>e.preventDefault();locked.addEventListener('dblclick',cancel,{once:true});const cancelled=event();locked.dispatchEvent(cancelled);expect(canvas.getViewport().zoom).toBe(1);
    canvas.setNavigationGestures({zoomOnDoubleClick:false});locked.dispatchEvent(event());expect(canvas.getViewport().zoom).toBe(1);
  } finally {canvas.destroy();host.remove();}
});

it('proposes non-draggable node zoom without applying a deferred viewport', () => {
  const timer=raf(); const host=document.createElement('div');document.body.append(host);const proposals:number[]=[];
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',draggable:false,position:{x:0,y:0}}],edges:[]},{navigation:{vueFlowGestures:true,controlled:true,request:next=>{proposals.push(next.zoom);return 'defer';}}});
  const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;Object.defineProperties(root,{clientWidth:{value:400},clientHeight:{value:300}});
  try {host.querySelector('[data-node-id="a"]')!.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,cancelable:true,clientX:20,clientY:20}));timer.tick(125);expect(proposals.some(zoom=>zoom>1)).toBe(true);expect(canvas.getViewport().zoom).toBe(1);} finally {canvas.destroy();host.remove();}
});

it('honors global draggable defaults, per-node override and reentrant destruction', () => {
  const host=document.createElement('div');document.body.append(host);host.classList.add('bh-motion-reduced');
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'global',label:'Global',position:{x:0,y:0}},{id:'override',label:'Override',draggable:true,position:{x:300,y:0}}],edges:[]},{navigation:{vueFlowGestures:true},interaction:{nodesDraggable:false}});
  const global=host.querySelector<HTMLElement>('[data-node-id="global"]')!,override=host.querySelector<HTMLElement>('[data-node-id="override"]')!;
  try {
    override.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,cancelable:true}));expect(canvas.getViewport().zoom).toBe(1);
    global.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,cancelable:true}));expect(canvas.getViewport().zoom).toBe(2);
    canvas.setViewport({x:0,y:0,zoom:1});const off=canvas.on('nodeDoubleClick',()=>canvas.destroy());
    const event=new MouseEvent('dblclick',{bubbles:true,cancelable:true});global.dispatchEvent(event);expect(event.defaultPrevented).toBe(false);off();
  } finally {canvas.destroy();host.remove();}
});
