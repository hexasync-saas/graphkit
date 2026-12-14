// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasOptions } from '../canvas.js';

function setup(navigation: NonNullable<WorkflowCanvasOptions['navigation']>) {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { navigation });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  Object.defineProperties(root, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  return { host, canvas, root, dispose: () => { canvas.destroy(); host.remove(); } };
}

it('groups a source-mode wheel burst into one viewport session', () => {
  vi.useFakeTimers(); const { canvas, root, dispose } = setup({ vueFlowGestures: true, panOnScroll: true });
  const phases: string[] = []; canvas.on('viewport', event => { phases.push(event.type); });
  try {
    root.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 30 }));
    root.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 30 }));
    expect(phases).toEqual(['start', 'change', 'change']);
    vi.advanceTimersByTime(150); expect(phases).toEqual(['start', 'change', 'change', 'end']);
  } finally { dispose(); vi.useRealTimers(); }
});
it('ends a controlled wheel burst without committing host viewport', () => {
  vi.useFakeTimers(); const requests: number[] = [];
  const { canvas, root, dispose } = setup({ vueFlowGestures: true, panOnScroll: true, controlled: true, request: next => { requests.push(next.y); return 'defer'; } });
  const phases: string[] = []; canvas.on('viewport', event => { phases.push(event.type); });
  try {
    for (let i = 0; i < 2; i++) root.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 30 }));
    expect(requests).toEqual([-15, -15]); expect(canvas.getViewport().y).toBe(0);
    vi.advanceTimersByTime(150); expect(phases).toEqual(['start', 'change', 'change', 'end']);
  } finally { dispose(); vi.useRealTimers(); }
});
it('keeps a reentrant wheel in the same burst and ends with its latest native event', () => {
  vi.useFakeTimers(); const { canvas, root, dispose } = setup({ vueFlowGestures: true, panOnScroll: true });
  const first = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 30 });
  const second = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 20 });
  const phases: string[] = []; let last: Event | null | undefined; let nested = false;
  canvas.on('viewport', event => { phases.push(event.type); if (event.type === 'change' && !nested) { nested = true; root.dispatchEvent(second); } if (event.type === 'end') last = event.nativeEvent; });
  try { root.dispatchEvent(first); vi.advanceTimersByTime(150); expect(phases).toEqual(['start', 'change', 'change', 'end']); expect(last).toBe(second); }
  finally { dispose(); vi.useRealTimers(); }
});
it('cancels a wheel session when a host update replaces it and clears the timer on destroy', () => {
  vi.useFakeTimers(); const { canvas, root, dispose } = setup({ vueFlowGestures: true, panOnScroll: true });
  const phases: string[] = []; canvas.on('viewport', event => { phases.push(event.type); });
  try {
    root.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 30 }));
    canvas.setViewport({ x: 10, y: 0, zoom: 1 });
    expect(phases).toContain('cancel'); const count = phases.length; vi.advanceTimersByTime(150); expect(phases).toHaveLength(count);
    root.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 30 }));
    dispose(); vi.advanceTimersByTime(150);
  } finally { vi.useRealTimers(); }
});

it('normalizes line wheel deltas and applies configured vertical pan speed', () => {
  const { canvas, root, dispose } = setup({ wheel: 'pan', panOnScrollSpeed: .5, panOnScrollMode: 'vertical' });
  const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaMode: 1, deltaX: 2, deltaY: 3 }); root.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
  expect(canvas.getViewport()).toEqual({ x: 0, y: -30, zoom: 1 });
  dispose();
});

it('zooms on double-click only when enabled', () => {
  const { canvas, root, dispose } = setup({ zoomOnDoubleClick: true });
  root.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: 100, clientY: 120 }));
  expect(canvas.getViewport().zoom).toBeGreaterThan(1); dispose();
  const disabled = setup({ zoomOnDoubleClick: false });
  disabled.root.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: 100, clientY: 120 }));
  expect(disabled.canvas.getViewport().zoom).toBe(1); disabled.dispose();
});

it('leaves ordinary wheel scrolling to the page when preventScrolling is disabled', () => {
  const { canvas, root, dispose } = setup({ wheel: 'zoom', preventScrolling: false });
  const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 40 }); root.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(false); expect(canvas.getViewport().zoom).toBe(1); dispose();
});

it('does not zoom a ctrl-wheel trackpad pinch when pinch is disabled', () => {
  const { canvas, root, dispose } = setup({ wheel: 'zoom', zoomOnPinch: false });
  const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -40 }); root.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(false); expect(canvas.getViewport().zoom).toBe(1); dispose();
});

it('preserves legacy wheel-pan defaults when the source policy is not enabled', () => {
  const { canvas, root, dispose } = setup({ wheel: 'pan' });
  root.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX: 5, deltaY: 10 }));
  expect(canvas.getViewport()).toEqual({ x: -5, y: -10, zoom: 1 }); dispose();
});

it('opts into source defaults including double-click zoom', () => {
  const { canvas, root, host, dispose } = setup({ vueFlowGestures: true }); host.classList.add('bh-motion-reduced');
  const event = new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: 100, clientY: 100 }); root.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true); expect(canvas.getViewport().zoom).toBeGreaterThan(1); dispose();
});

it('leaves ordinary scrolling alone when zoom and pan on scroll are disabled', () => {
  const { canvas, root, dispose } = setup({ vueFlowGestures: true, zoomOnScroll: false, panOnScroll: false });
  const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 50 }); root.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(false); expect(canvas.getViewport()).toEqual({ x: 0, y: 0, zoom: 1 }); dispose();
});

it('updates the gesture policy at runtime without recreating the canvas', () => {
  const { canvas, root, dispose } = setup({ vueFlowGestures: true, panOnScroll: true });
  canvas.setNavigationGestures({ panOnScrollMode: 'horizontal', panOnScrollSpeed: 2 });
  root.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX: 8, deltaY: 10 }));
  expect(canvas.getViewport()).toEqual({ x: -16, y: 0, zoom: 1 }); dispose();
});

it('proposes wheel changes to a controlled host without mutating its viewport', () => {
  const proposals: unknown[] = [];
  const { canvas, root, dispose } = setup({ vueFlowGestures: true, panOnScroll: true, controlled: true, request: (next: unknown) => { proposals.push(next); return 'defer'; } });
  root.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 20 }));
  expect(proposals.at(-1)).toEqual({ x: 0, y: -10, zoom: 1 });
  expect(canvas.getViewport()).toEqual({ x: 0, y: 0, zoom: 1 }); dispose();
});

it('leaves external wheel alone and prevents native pinch in a nowheel descendant', () => {
  const { canvas, root, dispose } = setup({ vueFlowGestures: true });
  const outside = document.createElement('div'); document.body.append(outside);
  const externalEvent = new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -10 }); outside.dispatchEvent(externalEvent);
  const excluded = document.createElement('div'); excluded.className = 'nowheel'; root.append(excluded);
  const excludedEvent = new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -10 }); excluded.dispatchEvent(excludedEvent);
  expect(externalEvent.defaultPrevented).toBe(false); expect(excludedEvent.defaultPrevented).toBe(true);
  expect(canvas.getViewport().zoom).toBe(1); outside.remove(); dispose();
});

it('recognizes a real secondary touch for pinch when enabled, and ignores it when disabled', () => {
  const pointer = (type: string, id: number, x: number) => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x });
    Object.defineProperties(event, { pointerId: { value: id }, pointerType: { value: 'touch' }, isPrimary: { value: id === 1 } });
    return event;
  };
  for (const enabled of [true, false]) {
    const { canvas, root, dispose } = setup({ vueFlowGestures: true, zoomOnPinch: enabled });
    root.dispatchEvent(pointer('pointerdown', 1, 100)); root.dispatchEvent(pointer('pointerdown', 2, 200));
    root.dispatchEvent(pointer('pointermove', 2, 250));
    if (enabled) expect(canvas.getViewport().zoom).toBeGreaterThan(1);
    else expect(canvas.getViewport().zoom).toBe(1);
    root.dispatchEvent(pointer('pointerup', 2, 250)); root.dispatchEvent(pointer('pointerup', 1, 100)); dispose();
  }
});

it('rejects invalid runtime policy atomically', () => {
  const { canvas, root, dispose } = setup({ vueFlowGestures: true, panOnScroll: true });
  expect(() => canvas.setNavigationGestures({ panOnScrollSpeed: NaN })).toThrow(TypeError);
  root.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 20 }));
  expect(canvas.getViewport().y).toBe(-10); dispose();
});
it('pans on wheel while the source pan activation key is held, then restores scroll zoom',()=>{
 const f=setup({vueFlowGestures:true,panOnScroll:false,zoomOnScroll:true});try{f.root.focus();f.root.dispatchEvent(new KeyboardEvent('keydown',{key:' ',code:'Space',bubbles:true}));const event=new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:40});f.root.dispatchEvent(event);expect(event.defaultPrevented).toBe(true);expect(f.canvas.getViewport()).toEqual({x:0,y:-20,zoom:1});f.root.dispatchEvent(new KeyboardEvent('keyup',{key:' ',code:'Space',bubbles:true}));f.root.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:40}));expect(f.canvas.getViewport().zoom).not.toBe(1);}finally{f.dispose();}
});
it('does not activate wheel panning for held Space in legacy navigation',()=>{const f=setup({wheel:'zoom'});try{f.root.focus();f.root.dispatchEvent(new KeyboardEvent('keydown',{key:' ',code:'Space',bubbles:true}));f.root.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:40}));expect(f.canvas.getViewport().zoom).not.toBe(1);}finally{f.dispose();}});
it('honors no-pan, host cancellation, zoom activation and controlled proposals for activated wheel pan',()=>{
 const proposals:unknown[]=[];const f=setup({vueFlowGestures:true,panOnScroll:false,zoomOnScroll:true,controlled:true,request:value=>{proposals.push(value);return 'defer';}});
 try {f.root.focus();f.root.dispatchEvent(new KeyboardEvent('keydown',{key:' ',code:'Space',bubbles:true}));const excluded=document.createElement('div');excluded.className='nopan';f.root.append(excluded);const blocked=new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:40});excluded.dispatchEvent(blocked);expect(blocked.defaultPrevented).toBe(false);expect(proposals).toHaveLength(0);
 const cancel=(event:Event)=>event.preventDefault();f.root.addEventListener('wheel',cancel,{capture:true,once:true});f.root.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:40}));expect(proposals).toHaveLength(0);
 f.root.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:40}));expect(proposals.at(-1)).toEqual({x:0,y:-20,zoom:1});expect(f.canvas.getViewport()).toEqual({x:0,y:0,zoom:1});
 }finally{f.dispose();}
});
it('uses a remapped pan activation key for source wheel gestures',()=>{const f=setup({vueFlowGestures:true,panOnScroll:false,zoomOnScroll:true});try{f.canvas.setGesturePolicy({panActivationKey:'Alt'});f.root.focus();f.root.dispatchEvent(new KeyboardEvent('keydown',{key:'Alt',bubbles:true}));f.root.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:20,altKey:true}));expect(f.canvas.getViewport()).toEqual({x:0,y:-10,zoom:1});}finally{f.dispose();}});

it.each(['pointerup', 'pointercancel'] as const)('suspends source wheel only while a box selection is active until %s', end => {
  const f = setup({ vueFlowGestures: true });
  const pointer = (type: string, x: number) => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: x });
    Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: 'mouse' }, isPrimary: { value: true } });
    return event;
  };
  const wheel = () => { const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 40 }); f.root.dispatchEvent(event); return event; };
  try {
    f.canvas.setGesturePolicy({ selectionOnDrag: true, panOnDrag: false, paneDragThreshold: 10, selectionThresholdMode: 'vue-flow' });
    f.root.dispatchEvent(pointer('pointerdown', 10));
    expect(wheel().defaultPrevented).toBe(true);
    f.canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    f.root.dispatchEvent(pointer('pointermove', 40));
    const before = f.canvas.getViewport();
    expect(wheel().defaultPrevented).toBe(false);
    expect(f.canvas.getViewport()).toEqual(before);
    f.root.dispatchEvent(pointer(end, 40));
    expect(wheel().defaultPrevented).toBe(true);
    expect(f.canvas.getViewport().zoom).not.toBe(before.zoom);
  } finally { f.dispose(); }
});

it('rechecks selection activity across reentrant gesture callbacks and preserves legacy wheel behavior', () => {
  const pointer = (type: string, x: number) => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: x });
    Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: 'mouse' }, isPrimary: { value: true } });
    return event;
  };
  for (const source of [true, false]) {
    const f = setup(source ? { vueFlowGestures: true } : { wheel: 'zoom' });
    const prevented: boolean[] = []; const seen = new Set<string>();
    try {
      f.canvas.setGesturePolicy({ selectionOnDrag: true, panOnDrag: false, paneDragThreshold: 0, selectionThresholdMode: 'vue-flow' });
      f.canvas.on('selectionGesture', event => {
        if ((event.phase !== 'start' && event.phase !== 'progress') || seen.has(event.phase)) return;
        seen.add(event.phase);
        const wheel = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 20 });
        f.root.dispatchEvent(wheel); prevented.push(wheel.defaultPrevented);
      });
      f.root.dispatchEvent(pointer('pointerdown', 10));
      f.root.dispatchEvent(pointer('pointermove', 40));
      expect(prevented).toEqual(source ? [true, false] : [true, true]);
      f.root.dispatchEvent(pointer('pointercancel', 40));
    } finally { f.dispose(); }
  }
});
