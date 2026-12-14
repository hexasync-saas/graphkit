// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it('leaves host-cancelled wheel and pinch events to the host without viewport proposals', () => {
  for (const controlled of [false, true]) {
    const host=document.createElement('div');document.body.append(host);let requests=0;let bubbled=0;
    const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]},{navigation:{controlled,request(){requests++;return 'accept'}}});
    const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;const child=document.createElement('textarea');root.append(child);child.addEventListener('wheel',event=>event.preventDefault());host.addEventListener('wheel',()=>bubbled++);
    try { for(const ctrlKey of [false,true]) child.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:80,ctrlKey}));expect(canvas.getViewport()).toEqual({x:0,y:0,zoom:1});expect(requests).toBe(0);expect(bubbled).toBe(2); }
    finally {canvas.destroy();host.remove();}
  }
});

it('does not apply a legacy nested canvas wheel gesture twice', () => {
  const host=document.createElement('div');document.body.append(host);const outer=createWorkflowCanvas(host,{nodes:[],edges:[]});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;const nested=document.createElement('div');root.append(nested);const inner=createWorkflowCanvas(nested,{nodes:[],edges:[]});const innerRoot=nested.querySelector<HTMLElement>('.graphkit-canvas')!;
  try {innerRoot.dispatchEvent(new WheelEvent('wheel',{bubbles:true,composed:true,cancelable:true,deltaY:80}));expect(inner.getViewport().zoom).toBeLessThan(1);expect(outer.getViewport()).toEqual({x:0,y:0,zoom:1});}
  finally {inner.destroy();outer.destroy();host.remove();}
});

it('applies configured zoom bounds to wheel and programmatic navigation, and supports page scrolling', () => {
  const host=document.createElement('div'); document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]},{navigation:{minZoom:0.5,maxZoom:1.5,wheel:'none'}});
  const root=host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root,{clientWidth:{value:800},clientHeight:{value:600}});
  const wheel=new WheelEvent('wheel',{deltaY:-100,bubbles:true,cancelable:true}); root.dispatchEvent(wheel); expect(wheel.defaultPrevented).toBe(false); expect(canvas.getViewport().zoom).toBe(1);
  canvas.zoomTo(10); expect(canvas.getViewport().zoom).toBe(1.5); canvas.zoomTo(0.01); expect(canvas.getViewport().zoom).toBe(0.5);
  canvas.setViewport({x:0,y:0,zoom:20}); expect(canvas.getViewport().zoom).toBe(1.5);
  canvas.panBy({x:10,y:-20}); expect(canvas.getViewport()).toMatchObject({x:10,y:-20}); canvas.destroy();host.remove();
});

it('centers graph coordinates and fits a supplied bounds rectangle', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]});
  const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;Object.defineProperties(root,{clientWidth:{value:800},clientHeight:{value:600}});
  canvas.setCenter({x:100,y:200},{zoom:2});expect(canvas.getViewport()).toEqual({x:200,y:-100,zoom:2});
  expect(canvas.fitBounds({x:0,y:0,width:400,height:200},{padding:0})).toBe(true); expect(canvas.getViewport()).toEqual({x:0,y:100,zoom:2});
  canvas.destroy();host.remove();
});

it('keeps graph center stable when fit is constrained by minimum zoom', () => {
  const host=document.createElement('div'); document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},width:2000,height:1000}],edges:[]},{navigation:{minZoom:0.75,maxZoom:2}});
  const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;Object.defineProperties(root,{clientWidth:{value:800},clientHeight:{value:600}});
  expect(canvas.fitView()).toBe(true);const view=canvas.getViewport();expect(view.zoom).toBe(0.75);expect(view.x+1000*view.zoom).toBeCloseTo(400);expect(view.y+500*view.zoom).toBeCloseTo(300);canvas.destroy();host.remove();
});

it('proposes controlled viewport gestures without mutating until the host synchronizes', () => {
  const host=document.createElement('div');document.body.append(host);const proposed:{x:number;y:number;zoom:number}[]=[];const phases:string[]=[];
  const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]},{navigation:{controlled:true,request:next=>{proposed.push({...next});return 'accept'}}});
  canvas.on('viewport', event=>phases.push(event.type)); canvas.panBy({x:30,y:40});
  expect(proposed).toEqual([{x:30,y:40,zoom:1}]);expect(canvas.getViewport()).toEqual({x:0,y:0,zoom:1});expect(phases).toEqual(['start','change','end']);
  canvas.setViewport(proposed[0]!);expect(canvas.getViewport()).toEqual(proposed[0]); canvas.destroy();host.remove();
});

it('does not report a controlled fit as committed when the host defers it', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]},{navigation:{controlled:true,request:()=> 'defer'}});
  const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;Object.defineProperties(root,{clientWidth:{value:800},clientHeight:{value:600}});
  expect(canvas.fitBounds({x:0,y:0,width:400,height:200},{padding:0})).toBe(false);expect(canvas.getViewport()).toEqual({x:0,y:0,zoom:1});canvas.destroy();host.remove();
});

it('emits one viewport gesture with its native pointer events across pan movements', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;
  const phases:{type:string;nativeEvent:Event|null}[]=[];canvas.on('viewport',event=>phases.push({type:event.type,nativeEvent:event.nativeEvent}));
  const pointer=(type:string,x:number)=>{const event=new MouseEvent(type,{bubbles:true,button:0,clientX:x});Object.defineProperty(event,'pointerId',{value:1});return event;};
  root.dispatchEvent(pointer('pointerdown',0));root.dispatchEvent(pointer('pointermove',10));root.dispatchEvent(pointer('pointermove',20));root.dispatchEvent(pointer('pointerup',20));
  expect(phases.map(event=>event.type)).toEqual(['start','change','change','end']);expect(phases.every(event=>event.nativeEvent instanceof MouseEvent)).toBe(true);canvas.destroy();host.remove();
});

it('accumulates controlled pan proposals across a gesture without mutating the canonical view', () => {
  const host=document.createElement('div');document.body.append(host);const proposals:{x:number;y:number;zoom:number}[]=[];
  const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]},{navigation:{controlled:true,request:next=>{proposals.push({...next});return 'defer'}}});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;
  const pointer=(type:string,x:number)=>{const event=new MouseEvent(type,{bubbles:true,button:0,clientX:x});Object.defineProperty(event,'pointerId',{value:1});return event;};
  root.dispatchEvent(pointer('pointerdown',0));root.dispatchEvent(pointer('pointermove',10));root.dispatchEvent(pointer('pointermove',20));root.dispatchEvent(pointer('pointerup',20));
  expect(proposals.map(view=>view.x)).toEqual([10,20]);expect(canvas.getViewport().x).toBe(0);canvas.destroy();host.remove();
});

it('fits below host-supplied top overlays', () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},width:100,height:60},{id:'b',label:'B',position:{x:400,y:400},width:100,height:60}],edges:[]},{navigation:{topInset:90,traceBarHeight:30}});
  const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;Object.defineProperties(root,{clientWidth:{value:800},clientHeight:{value:600}});
  expect(canvas.fitView()).toBe(true);const view=canvas.getViewport();expect(view.y).toBeGreaterThanOrEqual(90+15+30+8);canvas.destroy();host.remove();
});

it('rejects invalid overlay clearance at canvas creation', () => {
  const host=document.createElement('div'); document.body.append(host);
  const graph={nodes:[{id:'a',label:'A',position:{x:0,y:0}}],edges:[]};
  expect(()=>createWorkflowCanvas(host,graph,{navigation:{topInset:NaN}})).toThrow();
  expect(()=>createWorkflowCanvas(host,graph,{navigation:{traceBarHeight:-1}})).toThrow();host.remove();
});

it('updates zoom and translation policy atomically without recreating the canvas', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0}}],edges:[]});
  const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;Object.defineProperties(root,{clientWidth:{value:400},clientHeight:{value:300}});canvas.setViewport({x:-200,y:-200,zoom:2});const node=host.querySelector('[data-node-id=a]');
  canvas.setViewportPolicy({maxZoom:0.5,translateExtent:{minX:0,minY:0,maxX:1000,maxY:1000}});expect(canvas.getViewport().zoom).toBe(0.5);expect(host.querySelector('[data-node-id=a]')).toBe(node);
  const before=canvas.getViewport();expect(()=>canvas.setViewportPolicy({minZoom:-1})).toThrow();expect(canvas.getViewport()).toEqual(before);canvas.zoomTo(2);expect(canvas.getViewport().zoom).toBe(0.5);canvas.destroy();host.remove();
});

it('uses one effective policy and rejects an incompatible update before changing state', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]});
  expect(canvas.getViewportPolicy().maxZoom).toBe(2);
  expect(()=>canvas.setViewportPolicy({minZoom:3})).toThrow(/bounds/i);
  expect(canvas.getViewportPolicy().maxZoom).toBe(2); expect(canvas.getViewport().zoom).toBe(1);canvas.destroy();host.remove();
});

it('synchronizes the live viewport before callbacks, including nested policy changes and thrown listeners', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]});
  const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;Object.defineProperties(root,{clientWidth:{value:400},clientHeight:{value:300}});
  const scene=root.querySelector<HTMLElement>('[data-workflow-scene]')!;const seen:number[]=[];let nested=false;
  canvas.on('viewport',event=>{if(event.type==='change'){expect(canvas.getViewport()).toEqual(event.viewport);expect(scene.style.transform).toContain(`scale(${event.viewport.zoom})`);seen.push(event.viewport.zoom);if(!nested){nested=true;canvas.setViewportPolicy({maxZoom:.25});}}});
  canvas.setViewportPolicy({maxZoom:.5});expect(canvas.getViewportPolicy().maxZoom).toBe(.25);expect(canvas.getViewport().zoom).toBe(.25);expect(seen).toEqual([.5,.25]);
  const stop=canvas.on('viewport',event=>{if(event.type==='change') throw Error('observer failed');});
  expect(()=>canvas.setViewportPolicy({maxZoom:.1})).toThrow('observer failed');
  expect(canvas.getViewport().zoom).toBe(.1);expect(scene.style.transform).toContain('scale(0.1)');expect(canvas.getViewportPolicy().maxZoom).toBe(.1);
  stop();canvas.destroy();host.remove();
});

it('uses the current pane for policy clamping in one transaction and does not emit no-op changes', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;
  let width=100;Object.defineProperties(root,{clientWidth:{get:()=>width},clientHeight:{value:100}});
  canvas.setViewport({x:0,y:0,zoom:1});width=200;const phases:string[]=[];const legacy:number[]=[];
  canvas.on('viewport',event=>phases.push(event.type));canvas.on('viewportChange',view=>legacy.push(view.x));
  canvas.setViewportPolicy({translateExtent:{minX:0,minY:0,maxX:40,maxY:40}});
  expect(canvas.getViewport().x).toBe(80);expect(phases).toEqual(['change']);expect(legacy).toEqual([80]);
  canvas.setViewportPolicy({});expect(phases).toEqual(['change']);expect(legacy).toEqual([80]);canvas.destroy();host.remove();
});

it.each([1,2])('cancels %i-pointer viewport gestures until pointer release after policy changes', count => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;
  const pointer=(type:string,id:number,x:number)=>{const event=new MouseEvent(type,{bubbles:true,button:0,clientX:x});Object.defineProperty(event,'pointerId',{value:id});return event;};
  const phases:string[]=[];canvas.on('viewport',event=>phases.push(event.type));root.dispatchEvent(pointer('pointerdown',1,0));
  if(count===2)root.dispatchEvent(pointer('pointerdown',2,100));
  canvas.setViewportPolicy({maxZoom:.5});const before=canvas.getViewport();const afterCancel=phases.slice();
  root.dispatchEvent(pointer('pointermove',1,30));if(count===2)root.dispatchEvent(pointer('pointermove',2,130));
  expect(canvas.getViewport()).toEqual(before);expect(phases).toEqual(afterCancel);expect(phases).toContain('cancel');
  root.dispatchEvent(pointer('pointerup',1,30));if(count===2)root.dispatchEvent(pointer('pointerup',2,130));canvas.destroy();host.remove();
});

it('uses the configured zoom activation key when wheel is set to pan', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]},{navigation:{wheel:'pan'},gesture:{zoomActivationKey:'Alt'}});
  const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;Object.defineProperties(root,{clientWidth:{value:800},clientHeight:{value:600}});
  root.dispatchEvent(new WheelEvent('wheel',{deltaY:100,bubbles:true,cancelable:true}));expect(canvas.getViewport()).toEqual({x:0,y:-100,zoom:1});
  root.dispatchEvent(new WheelEvent('wheel',{deltaY:-100,altKey:true,bubbles:true,cancelable:true}));expect(canvas.getViewport().zoom).toBeGreaterThan(1);
  canvas.setGesturePolicy({zoomActivationKey:null});const before=canvas.getViewport();root.dispatchEvent(new WheelEvent('wheel',{deltaY:100,altKey:true,bubbles:true,cancelable:true}));expect(canvas.getViewport().zoom).toBe(before.zoom);canvas.destroy();host.remove();
});

it('fits an explicit node subset with padding and excludes hidden nodes by default', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 100 },
    { id: 'b', label: 'B', position: { x: 1000, y: 0 }, width: 100, height: 100 },
    { id: 'c', label: 'C', hidden: true, position: { x: 2000, y: 0 }, width: 100, height: 100 },
  ], edges: [] });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  expect(canvas.fitView({ nodes: [{ id: 'b' }], padding: 0, maxZoom: 2 })).toBe(true);
  expect(canvas.getViewport()).toEqual({ x: -1700, y: 200, zoom: 2 });
  const before = canvas.getViewport(); expect(canvas.fitView({ nodes: [{ id: 'c' }] })).toBe(false); expect(canvas.getViewport()).toEqual(before);
  expect(canvas.fitView({ nodes: [{ id: 'c' }], includeHiddenNodes: true, padding: 0 })).toBe(true);
  expect(canvas.getViewport()).toEqual({ x: -3700, y: 200, zoom: 2 });
  expect(canvas.fitView({ nodes: [{ id: 'missing' }] })).toBe(false);
  expect(canvas.fitView({ nodes: [{ id: 'a' }], padding: '100px', maxZoom: 10 })).toBe(true);
  expect(canvas.getViewport()).toEqual({ x: 300, y: 200, zoom: 2 }); // canvas zoom policy remains authoritative and keeps the node centered
  expect(() => canvas.fitView({ minZoom: 3, maxZoom: 2 })).toThrow(TypeError);
  canvas.destroy(); host.remove();
});

it('fits nested hidden geometry and respects deferred host viewport ownership', () => {
  const host = document.createElement('div'); document.body.append(host); const proposals: unknown[] = [];
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'group', label: 'Group', position: { x: 100, y: 50 }, width: 200, height: 200, group: { expanded: false } },
    { id: 'child', label: 'Child', parentId: 'group', position: { x: 40, y: 30 }, width: 100, height: 100 },
  ], edges: [] }, { navigation: { controlled: true, request: next => { proposals.push(next); return 'defer'; } } });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  expect(canvas.fitView({ nodes: [{ id: 'child' }], includeHiddenNodes: true, padding: 0 })).toBe(false);
  expect(proposals.at(-1)).toEqual({ x: 20, y: 40, zoom: 2 });
  expect(canvas.getViewport()).toEqual({ x: 0, y: 0, zoom: 1 });
  canvas.destroy(); host.remove();
});

it('keeps the fit button on the original no-options path', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 100 }], edges: [] });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  host.querySelector<HTMLButtonElement>('button[aria-label="Fit view"]')!.click();
  expect(canvas.getViewport()).toEqual({ x: 350, y: 250, zoom: 1 }); canvas.destroy(); host.remove();
});

it('preserves overlay clearance for an explicit fit and returns false for an unmeasured pane', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 100 }], edges: [] }, { navigation: { topInset: 90, traceBarHeight: 30 } });
  expect(canvas.fitView({ nodes: [{ id: 'a' }] })).toBe(false);
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  expect(canvas.fitView({ nodes: [{ id: 'a' }], padding: 0 })).toBe(true);
  expect(canvas.getViewport().y).toBeGreaterThanOrEqual(143);
  canvas.destroy(); host.remove();
});

it('applies padding and reports rejected viewport requests without changing the view', () => {
  const graph = { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 1000, height: 400 }], edges: [] };
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph);
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  expect(canvas.fitView({ padding: 0 })).toBe(true); const raw = canvas.getViewport().zoom;
  expect(canvas.fitView({ padding: '10%' })).toBe(true); expect(canvas.getViewport().zoom).toBeLessThan(raw); canvas.destroy(); host.remove();
  const rejectedHost = document.createElement('div'); document.body.append(rejectedHost);
  const rejected = createWorkflowCanvas(rejectedHost, graph, { navigation: { request: () => 'reject' } });
  const rejectedRoot = rejectedHost.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(rejectedRoot, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  expect(rejected.fitView({ padding: 0 })).toBe(false); expect(rejected.getViewport()).toEqual({ x: 0, y: 0, zoom: 1 }); rejected.destroy(); rejectedHost.remove();
});

it('honors nopan for source wheel panning while allowing an explicit zoom key and nowheel opt-out', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]},{navigation:{vueFlowGestures:true,panOnScroll:true,zoomOnScroll:false},gesture:{zoomActivationKey:'Alt',noPanClassName:'host-nopan'}});
  const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;Object.defineProperties(root,{clientWidth:{value:400},clientHeight:{value:300}});const shadowHost=document.createElement('div');shadowHost.className='host-nopan';root.append(shadowHost);const shadow=shadowHost.attachShadow({mode:'closed'});const child=document.createElement('div');shadow.append(child);
  try {const blocked=new WheelEvent('wheel',{bubbles:true,composed:true,cancelable:true,deltaY:80});child.dispatchEvent(blocked);expect(blocked.defaultPrevented).toBe(false);expect(canvas.getViewport()).toEqual({x:0,y:0,zoom:1});
    const zoom=new WheelEvent('wheel',{bubbles:true,composed:true,cancelable:true,deltaY:-80,altKey:true,clientX:100,clientY:100});child.dispatchEvent(zoom);expect(zoom.defaultPrevented).toBe(true);expect(canvas.getViewport().zoom).toBeGreaterThan(1);
    shadowHost.classList.add('nowheel');const before=canvas.getViewport();const wheel=new WheelEvent('wheel',{bubbles:true,composed:true,cancelable:true,deltaY:80,altKey:true});child.dispatchEvent(wheel);expect(wheel.defaultPrevented).toBe(false);expect(canvas.getViewport()).toEqual(before);
    const pinch=new WheelEvent('wheel',{bubbles:true,composed:true,cancelable:true,deltaY:80,ctrlKey:true});child.dispatchEvent(pinch);expect(pinch.defaultPrevented).toBe(true);expect(canvas.getViewport()).toEqual(before);
    canvas.setNavigationGestures({panOnScroll:false,zoomOnScroll:true});const zoomPinch=new WheelEvent('wheel',{bubbles:true,composed:true,cancelable:true,deltaY:80,ctrlKey:true});child.dispatchEvent(zoomPinch);expect(zoomPinch.defaultPrevented).toBe(true);expect(canvas.getViewport()).toEqual(before);
  } finally {canvas.destroy();host.remove();}
});

it('does not propagate consumed source wheel gestures to a containing canvas', () => {
  const host=document.createElement('div');document.body.append(host);const outer=createWorkflowCanvas(host,{nodes:[],edges:[]},{navigation:{vueFlowGestures:true,panOnScroll:true}});const outerRoot=host.querySelector<HTMLElement>('.graphkit-canvas')!;Object.defineProperties(outerRoot,{clientWidth:{value:400},clientHeight:{value:300}});
  const nested=document.createElement('div');outerRoot.append(nested);const requests:unknown[]=[];const inner=createWorkflowCanvas(nested,{nodes:[],edges:[]},{navigation:{vueFlowGestures:true,panOnScroll:true,controlled:true,request(value){requests.push(value);return 'defer';}}});const innerRoot=nested.querySelector<HTMLElement>('.graphkit-canvas')!;Object.defineProperties(innerRoot,{clientWidth:{value:200},clientHeight:{value:150}});
  try {const event=new WheelEvent('wheel',{bubbles:true,composed:true,cancelable:true,deltaY:80});innerRoot.dispatchEvent(event);expect(event.defaultPrevented).toBe(true);expect(requests).toContainEqual({x:0,y:-40,zoom:1});expect(inner.getViewport()).toEqual({x:0,y:0,zoom:1});expect(outer.getViewport()).toEqual({x:0,y:0,zoom:1});}
  finally {inner.destroy();outer.destroy();host.remove();}
});

it('preserves legacy wheel handling for nopan and nowheel descendants', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]},{navigation:{wheel:'pan'}});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;Object.defineProperties(root,{clientWidth:{value:400},clientHeight:{value:300}});const child=document.createElement('div');child.className='nopan';root.append(child);
  try {const pan=new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:40});child.dispatchEvent(pan);expect(pan.defaultPrevented).toBe(true);expect(canvas.getViewport().y).toBe(-40);child.className='nowheel';const pinch=new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:40,ctrlKey:true});child.dispatchEvent(pinch);expect(pinch.defaultPrevented).toBe(false);expect(canvas.getViewport().y).toBe(-40);}
  finally {canvas.destroy();host.remove();}
});
