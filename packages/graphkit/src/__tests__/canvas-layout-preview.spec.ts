// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it.each([false, true])('keeps layout preview and host wheel when horizontal wheel cannot zoom (source=%s)', source => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }], edges: [] }, { jumps: false, navigation: { vueFlowGestures: source } });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const cancelled = vi.fn(); const bubbled = vi.fn(); host.addEventListener('wheel', bubbled);
  try {
    canvas.beginLayoutPreview(cancelled).update([{ id: 'a', x: 30, y: 0, width: 100, height: 50 }]);
    const wheel = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX: 80 }); root.dispatchEvent(wheel);
    expect(cancelled).not.toHaveBeenCalled(); expect(wheel.defaultPrevented).toBe(false); expect(bubbled).toHaveBeenCalledOnce(); expect(canvas.getNodeAbsoluteBounds('a')!.x).toBe(30);
  } finally { canvas.destroy(); host.remove(); }
});

it('keeps horizontal pan-on-scroll active and cancels the layout preview', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }], edges: [] }, { jumps: false, navigation: { panOnScroll: true } });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const cancelled = vi.fn();
  try {
    canvas.beginLayoutPreview(cancelled).update([{ id: 'a', x: 30, y: 0, width: 100, height: 50 }]);
    const wheel = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX: 80 }); root.dispatchEvent(wheel);
    expect(cancelled).toHaveBeenCalledOnce(); expect(wheel.defaultPrevented).toBe(true); expect(canvas.getViewport().x).toBe(-80);
  } finally { canvas.destroy(); host.remove(); }
});

it.each([
  { mode: 'vertical' as const, deltaX: 80, deltaY: 0 },
  { mode: 'horizontal' as const, deltaX: 0, deltaY: 80 },
])('leaves wheel with no movement in $mode pan mode to the host', ({ mode, deltaX, deltaY }) => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }], edges: [] }, { jumps: false, navigation: { panOnScroll: true, panOnScrollMode: mode } });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const cancelled = vi.fn(); const bubbled = vi.fn(); host.addEventListener('wheel', bubbled);
  try {
    canvas.beginLayoutPreview(cancelled).update([{ id: 'a', x: 30, y: 0, width: 100, height: 50 }]);
    const wheel = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX, deltaY }); root.dispatchEvent(wheel);
    expect(cancelled).not.toHaveBeenCalled(); expect(wheel.defaultPrevented).toBe(false); expect(bubbled).toHaveBeenCalledOnce(); expect(canvas.getViewport()).toEqual({ x: 0, y: 0, zoom: 1 });
  } finally { canvas.destroy(); host.remove(); }
});

it('keeps Shift vertical wheel as horizontal source pan where the platform supports it', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }], edges: [] }, { jumps: false, navigation: { vueFlowGestures: true, panOnScroll: true, panOnScrollMode: 'horizontal' } });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const cancelled = vi.fn();
  try {
    canvas.beginLayoutPreview(cancelled).update([{ id: 'a', x: 30, y: 0, width: 100, height: 50 }]);
    const wheel = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 80, shiftKey: true }); root.dispatchEvent(wheel);
    if (/Mac|iPhone|iPad/.test(navigator.platform)) { expect(cancelled).not.toHaveBeenCalled(); expect(wheel.defaultPrevented).toBe(false); }
    else { expect(cancelled).toHaveBeenCalledOnce(); expect(wheel.defaultPrevented).toBe(true); expect(canvas.getViewport().x).toBe(-40); }
  } finally { canvas.destroy(); host.remove(); }
});

it('keeps a source wheel gesture active when a horizontal wheel follows a zoom wheel', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }], edges: [] }, { jumps: false, navigation: { vueFlowGestures: true } });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const cancelled = vi.fn();
  try {
    root.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 30 }));
    canvas.beginLayoutPreview(cancelled).update([{ id: 'a', x: 30, y: 0, width: 100, height: 50 }]);
    const horizontal = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX: 80 }); root.dispatchEvent(horizontal);
    expect(horizontal.defaultPrevented).toBe(true); expect(cancelled).toHaveBeenCalledOnce();
  } finally { canvas.destroy(); host.remove(); }
});

it('keeps preview for host-cancelled wheel and cancels for canvas wheel', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},width:100,height:50}],edges:[]},{jumps:false});
  const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;const child=document.createElement('textarea');root.append(child);child.addEventListener('wheel',event=>event.preventDefault());const cancelled=vi.fn();
  try {canvas.beginLayoutPreview(cancelled).update([{id:'a',x:30,y:0,width:100,height:50}]);child.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:50}));expect(cancelled).not.toHaveBeenCalled();expect(canvas.getNodeAbsoluteBounds('a')!.x).toBe(30);root.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:50}));expect(cancelled).toHaveBeenCalledOnce();expect(canvas.getNodeAbsoluteBounds('a')!.x).toBe(0);}
  finally {canvas.destroy();host.remove();}
});

it('rechecks wheel policy after preview cancellation callbacks change navigation', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},width:100,height:50}],edges:[]},{jumps:false});
  const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;
  try {canvas.beginLayoutPreview(()=>canvas.setNavigationGestures({zoomOnScroll:false,zoomOnPinch:false,panOnScroll:false})).update([{id:'a',x:30,y:0,width:100,height:50}]);const wheel=new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:50});root.dispatchEvent(wheel);expect(wheel.defaultPrevented).toBe(false);expect(canvas.getViewport()).toEqual({x:0,y:0,zoom:1});}
  finally {canvas.destroy();host.remove();}
});

it('leaves nowheel content alone and stops processing when cancellation destroys the canvas', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},width:100,height:50}],edges:[]},{jumps:false});
  const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;const child=document.createElement('div');child.className='nowheel';root.append(child);const cancelled=vi.fn(()=>canvas.destroy());
  canvas.beginLayoutPreview(cancelled).update([{id:'a',x:30,y:0,width:100,height:50}]);child.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:50}));expect(cancelled).not.toHaveBeenCalled();
  const event=new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:50});root.dispatchEvent(event);expect(cancelled).toHaveBeenCalledOnce();expect(event.defaultPrevented).toBe(false);host.remove();
});

it('previews node geometry and routes without mutating graph state, then restores on cancellation', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }, { id: 'b', label: 'B', position: { x: 300, y: 0 }, width: 100, height: 50 }], edges: [{ id: 'e', source: 'a', target: 'b' }] }, { jumps: false });
  try {
    const before = canvas.getSnapshot(); const path = canvas.getEdgeRoute('e')!.path; const onCancel = vi.fn(); const changes = vi.fn(); canvas.on('change', changes);
    const preview = canvas.beginLayoutPreview(onCancel);
    preview.update([{ id: 'a', x: 100, y: 80, width: 120, height: 60 }, { id: 'b', x: 400, y: 0, width: 100, height: 50 }]);
    expect(canvas.getSnapshot()).toEqual(before); expect(changes).not.toHaveBeenCalled(); expect(canvas.getNodeAbsoluteBounds('a')).toMatchObject({ x: 100, y: 80, width: 120, height: 60 });
    expect(canvas.getEdgeRoute('e')!.path).not.toBe(path);
    expect(host.querySelector<HTMLElement>('[data-node-id="a"]')!.style.left).toBe('100px');
    preview.clear(); expect(onCancel).not.toHaveBeenCalled(); expect(canvas.getNodeAbsoluteBounds('a')).toMatchObject({ x: 0, y: 0, width: 100, height: 50 }); expect(canvas.getEdgeRoute('e')!.path).toBe(path);
    expect(() => preview.update([])).toThrow(/no longer active/);
  } finally { canvas.destroy(); host.remove(); }
});

it('cancels an active layout preview on user input and graph replacement', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }], edges: [] }, { jumps: false });
  const cancelled = vi.fn();
  try {
    const preview = canvas.beginLayoutPreview(cancelled); preview.update([{ id: 'a', x: 30, y: 0, width: 100, height: 50 }]);
    host.querySelector<HTMLElement>('.graphkit-canvas')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    expect(cancelled).toHaveBeenCalledTimes(1); expect(canvas.getNodeAbsoluteBounds('a')!.x).toBe(0);
    const next = canvas.beginLayoutPreview(cancelled); next.update([{ id: 'a', x: 30, y: 0, width: 100, height: 50 }]);
    canvas.graphState.updateNode('a', { position: { x: 70, y: 0 } });
    expect(cancelled).toHaveBeenCalledTimes(2); expect(canvas.getNodeAbsoluteBounds('a')!.x).toBe(70);
  } finally { canvas.destroy(); host.remove(); }
});

it('exports the committed graph after cancelling a temporary layout preview', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }], edges: [] }, { jumps: false }); const cancelled = vi.fn();
  try {
    const preview = canvas.beginLayoutPreview(cancelled); preview.update([{ id: 'a', x: 200, y: 0, width: 100, height: 50 }]);
    const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' })); await canvas.exportPng({ rasterize });
    expect(cancelled).toHaveBeenCalledTimes(1); expect(canvas.getNodeAbsoluteBounds('a')!.x).toBe(0); expect(rasterize).toHaveBeenCalled();
  } finally { canvas.destroy(); host.remove(); }
});

it.each(['light', 'open'] as const)('keeps outer preview while interacting with a nested canvas in %s DOM', mode => {
  const host = document.createElement('div'); document.body.append(host);
  const outer = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }], edges: [] }, { jumps: false });
  const wrapper = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
  const nestedHost = document.createElement('div'); wrapper.append(nestedHost);
  const mount = mode === 'open' ? nestedHost.attachShadow({ mode: 'open' }).appendChild(document.createElement('div')) : nestedHost;
  const inner = createWorkflowCanvas(mount, { nodes: [], edges: [] }, { jumps: false, navigation: { wheel: 'none' } });
  const innerRoot = mount.querySelector<HTMLElement>('.graphkit-canvas')!;
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  const cancelled = vi.fn();
  try {
    outer.beginLayoutPreview(cancelled).update([{ id: 'a', x: 30, y: 0, width: 100, height: 50 }]);
    innerRoot.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, composed: true, button: 0 }));
    innerRoot.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true, composed: true }));
    const viewport = outer.getViewport();
    const wheel = new WheelEvent('wheel', { deltaY: 100, bubbles: true, composed: true, cancelable: true });
    innerRoot.dispatchEvent(wheel);
    expect(wheel.defaultPrevented).toBe(false); expect(outer.getViewport()).toEqual(viewport);
    expect(cancelled).not.toHaveBeenCalled(); expect(outer.getNodeAbsoluteBounds('a')!.x).toBe(30);
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true, composed: true }));
    expect(cancelled).toHaveBeenCalledOnce(); expect(outer.getNodeAbsoluteBounds('a')!.x).toBe(0);
  } finally { inner.destroy(); outer.destroy(); host.remove(); }
});
