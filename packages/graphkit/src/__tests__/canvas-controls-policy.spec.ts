// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../index.js';

it('can independently hide each built-in zoom control at runtime', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { controlsPolicy: { showZoomIn: false } });
  try {
    const zoomIn = host.querySelector<HTMLButtonElement>('button[aria-label="Zoom in"]')!;
    const zoomOut = host.querySelector<HTMLButtonElement>('button[aria-label="Zoom out"]')!;
    expect(zoomIn.hidden).toBe(true); expect(zoomOut.hidden).toBe(false);
    canvas.setControlsPolicy({ showZoomIn: true, showZoomOut: false }); expect(zoomIn.hidden).toBe(false); expect(zoomOut.hidden).toBe(true);
    canvas.setControlsPolicy({ showZoom: false, showZoomOut: true }); expect(zoomIn.hidden).toBe(true); expect(zoomOut.hidden).toBe(true);
    canvas.setControlsPolicy({ showZoom: true }); expect(zoomIn.hidden).toBe(false); expect(zoomOut.hidden).toBe(false);
  } finally { canvas.destroy(); host.remove(); }
});

it('updates source-style controls against committed state while preserving native focus and labels', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }], edges: [] }, { controlsPolicy: { sourceDefaults: true }, navigation: { minZoom: 1, maxZoom: 2 } });
  const inside = canvas.getInternalNode('a'); const typedId: string | undefined = inside?.id; expect(typedId).toBe('a');
  const visibleId: string = canvas.getNodesInside({ x: 0, y: 0, width: 100, height: 100 })[0]!.id; expect(visibleId).toBe('a');
  const intersectingId: string = canvas.getIntersectingNodes({ x: 0, y: 0, width: 100, height: 100 })[0]!.id; expect(intersectingId).toBe('a');
  const inButton = host.querySelector<HTMLButtonElement>('button[aria-label="Zoom in"]')!;
  const outButton = host.querySelector<HTMLButtonElement>('button[aria-label="Zoom out"]')!;
  const fit = host.querySelector<HTMLButtonElement>('button[aria-label="Fit view"]')!;
  const interactive = host.querySelector<HTMLButtonElement>('[data-workflow-interactive-control]')!;
  expect(inButton.parentElement?.style.flexDirection).toBe('column'); expect(outButton.disabled).toBe(true); expect(interactive.hidden).toBe(false);
  canvas.setViewport({ x: 0, y: 0, zoom: 2 }); expect(inButton.disabled).toBe(true); expect(outButton.disabled).toBe(false);
  interactive.click(); expect(canvas.interaction.get().nodesDraggable).toBe(false); expect(interactive.getAttribute('aria-pressed')).toBe('false');
  canvas.setAccessibility({ ariaLabelConfig: { 'controls.zoomIn.ariaLabel': 'Phóng to' } }); expect(inButton.title).toBe('Phóng to');
  fit.focus(); canvas.setControlsPolicy({ showFitView: false, showZoom: false, showInteractive: false, orientation: 'horizontal' });
  expect(fit.hidden && inButton.hidden && outButton.hidden && interactive.hidden).toBe(true); expect(host.contains(document.activeElement)).toBe(true);
  expect(() => canvas.setControlsPolicy({ orientation: 'bad' as never })).toThrow(/policy/);
  expect(fit.hidden).toBe(true); canvas.destroy(); host.remove();
});

it('animates control fit with host easing and stops a cancelled transition', async () => {
  let now = 0; let next = 0; const frames = new Map<number, FrameRequestCallback>();
  const clock = vi.spyOn(window.performance, 'now').mockImplementation(() => now);
  const request = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { frames.set(++next, callback); return next; });
  const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { frames.delete(id); });
  const host = document.createElement('div'); document.body.append(host); const actions: string[] = []; const ease = vi.fn((value: number) => value);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 100 }], edges: [] }, { controlsFitViewOptions: { duration: 100, interpolate: 'linear', ease, padding: 0 }, onControlAction: event => actions.push(event.type) });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!, node = host.querySelector<HTMLElement>('[data-node-id=a]')!;
  Object.defineProperties(root, { clientWidth: { value: 400 }, clientHeight: { value: 300 } }); Object.defineProperties(node, { offsetWidth: { value: 100 }, offsetHeight: { value: 100 } });
  host.querySelector<HTMLButtonElement>('button[aria-label="Fit view"]')!.click(); expect(actions).toEqual(['fitView']); await Promise.resolve();
  now = 50; const halfway = [...frames.values()]; frames.clear(); halfway.forEach(frame => frame(now)); expect(ease).toHaveBeenCalledWith(0.5); expect(canvas.getViewport().zoom).toBeGreaterThan(1);
  canvas.cancelFitView(); const stopped = canvas.getViewport(); expect(frames.size).toBe(0);
  now = 100; await Promise.resolve(); expect(canvas.getViewport()).toEqual(stopped);
  expect(() => canvas.setControlsFitViewOptions({ duration: -1 })).toThrow(/transition/);
  canvas.destroy(); host.remove(); clock.mockRestore(); request.mockRestore(); cancel.mockRestore();
});

it('reports animated fit activation while a controlled host keeps its viewport', async () => {
  let frame: FrameRequestCallback | undefined; let now = 0; const events: string[] = []; const proposals: number[] = [];
  const clock = vi.spyOn(window.performance, 'now').mockImplementation(() => now);
  const request = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { frame = callback; return 1; });
  const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 100 }], edges: [] }, { controlsFitViewOptions: { duration: 100, interpolate: 'linear', padding: 0 }, onControlAction: event => events.push(event.type), navigation: { controlled: true, request: value => { proposals.push(value.zoom); return 'defer'; } } });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!, node = host.querySelector<HTMLElement>('[data-node-id=a]')!;
  Object.defineProperties(root, { clientWidth: { value: 400 }, clientHeight: { value: 300 } }); Object.defineProperties(node, { offsetWidth: { value: 100 }, offsetHeight: { value: 100 } });
  host.querySelector<HTMLButtonElement>('button[aria-label="Fit view"]')!.click(); await Promise.resolve(); now = 50; frame!(now);
  expect(events).toEqual(['fitView']); expect(proposals.length).toBeGreaterThan(0); expect(canvas.getViewport().zoom).toBe(1);
  canvas.cancelFitView(); canvas.destroy(); host.remove(); clock.mockRestore(); request.mockRestore(); cancel.mockRestore();
});

it('keeps legacy controls enabled and accessibility toggle opt-in by default', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { navigation: { minZoom: 1, maxZoom: 2 }, accessibility: { showInteractiveControl: true } });
  expect(host.querySelector<HTMLButtonElement>('button[aria-label="Zoom out"]')!.disabled).toBe(false);
  const interactive = host.querySelector<HTMLButtonElement>('[data-workflow-interactive-control]')!; expect(interactive.hidden).toBe(false);
  canvas.setAccessibility({ showInteractiveControl: false }); expect(interactive.hidden).toBe(true);
  canvas.destroy(); host.remove();
});

it('keeps zoom controls tied to committed controlled viewport, not a deferred proposal', () => {
  const host = document.createElement('div'); document.body.append(host); const events: string[] = [];
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { controlsPolicy: { sourceDefaults: true }, onControlAction: event => events.push(event.type), navigation: { minZoom: 1, maxZoom: 2, controlled: true, request: () => 'defer' } });
  const inButton = host.querySelector<HTMLButtonElement>('button[aria-label="Zoom in"]')!;
  const outButton = host.querySelector<HTMLButtonElement>('button[aria-label="Zoom out"]')!;
  inButton.click(); expect(events).toEqual(['zoomIn']); expect(canvas.getViewport().zoom).toBe(1); expect(inButton.disabled).toBe(false); expect(outButton.disabled).toBe(true);
  canvas.setViewport({ x: 0, y: 0, zoom: 2 }); expect(inButton.disabled).toBe(true); expect(outButton.disabled).toBe(false);
  canvas.setViewportPolicy({ minZoom: 1, maxZoom: 3 }); expect(inButton.disabled).toBe(false);
  canvas.destroy(); host.remove();
});

it('uses detached runtime fit options and emits only actual control activations', () => {
  const host = document.createElement('div'); document.body.append(host); const events: string[] = [];
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 100 }, { id: 'b', label: 'B', position: { x: 1000, y: 0 }, width: 100, height: 100 }], edges: [] }, { controlsPolicy: { sourceDefaults: true }, onControlAction: event => events.push(event.type === 'interactionChange' ? `${event.type}:${event.enabled}` : event.type) });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 400 }, clientHeight: { value: 400 } });
  const nodes = [{ id: 'a' }]; canvas.setControlsFitViewOptions({ nodes, padding: 0 }); nodes[0]!.id = 'b';
  host.querySelector<HTMLButtonElement>('button[aria-label="Fit view"]')!.click(); expect(canvas.getViewport().x).toBeGreaterThan(-100);
  host.querySelector<HTMLButtonElement>('[data-workflow-interactive-control]')!.click();
  host.querySelector<HTMLButtonElement>('button[aria-label="Zoom out"]')!.click();
  expect(events).toEqual(['fitView', 'interactionChange:false', 'zoomOut']);
  expect(() => canvas.setControlsFitViewOptions({ nodes: [{ id: '' }] })).toThrow(/fit view/);
  expect(() => canvas.setControlsFitViewOptions({ padding: '-1px' as never })).toThrow(/padding/);
  canvas.destroy(); host.remove();
});
it('optionally waits for a stable viewport before the Fit control applies', async () => {
  const frames=new Map<number,FrameRequestCallback>();let next=0;vi.spyOn(window,'requestAnimationFrame').mockImplementation(callback=>{frames.set(++next,callback);return next;});vi.spyOn(window,'cancelAnimationFrame').mockImplementation(id=>{frames.delete(id)});
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},width:100,height:100}],edges:[]},{controlsFitViewOptions:{settle:true,padding:0}});
  const root=host.querySelector<HTMLElement>('.graphkit-canvas')!,node=host.querySelector<HTMLElement>('[data-node-id=a]')!;let width=200;Object.defineProperties(root,{clientWidth:{get:()=>width},clientHeight:{value:300}});Object.defineProperties(node,{offsetWidth:{value:100},offsetHeight:{value:100}});
  host.querySelector<HTMLButtonElement>('button[aria-label="Fit view"]')!.click();await Promise.resolve();expect(canvas.getViewport()).toEqual({x:0,y:0,zoom:1});const tick=()=>{const pending=[...frames.values()];frames.clear();pending.forEach(callback=>callback(0));};tick();width=400;tick();tick();tick();await Promise.resolve();expect(canvas.getViewport()).toEqual({x:100,y:50,zoom:2});canvas.destroy();host.remove();
});
