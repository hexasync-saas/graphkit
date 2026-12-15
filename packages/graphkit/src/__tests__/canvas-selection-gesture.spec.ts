// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasNode, type WorkflowCanvasEdge } from '../canvas.js';
import type { WorkflowSelectionGestureEvent } from '../selection-events.js';

const makeEvent = (type: string, x: number, y: number, init: MouseEventInit = {}) => { const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y, ...init }); Object.defineProperty(event, 'pointerId', { value: 7 }); return event; };
function setup(controlled = false) {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 10, y: 10 }, width: 40, height: 40 }, { id: 'b', label: 'B', position: { x: 100, y: 10 }, width: 40, height: 40 }], edges: [] }, controlled ? { controlled: { nodes: true } } : {});
  canvas.setViewport({ x: 0, y: 0, zoom: 1 }); const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  const events: WorkflowSelectionGestureEvent<WorkflowCanvasNode, WorkflowCanvasEdge>[] = []; canvas.on('selectionGesture', event => events.push(event));
  return { host, root, canvas, events, node: (id: string) => host.querySelector<HTMLElement>(`[data-node-id="${id}"]`)! };
}
it.each([[false,'mouse'],[true,'mouse'],[false,'touch'],[true,'touch']] as const)('does not start box selection when viewport pans but the pointer has barely moved (controlled=%s, pointer=%s)', (controlled, pointerType) => {
  const {host,root,canvas,events}=setup(controlled); canvas.setGesturePolicy({selectionOnDrag:true,panOnDrag:false,paneDragThreshold:10,selectionThresholdMode:'vue-flow'});
  const fire = (type:string,x:number) => {const event=makeEvent(type,x,0);Object.defineProperty(event,'pointerType',{value:pointerType});root.dispatchEvent(event);};
  fire('pointerdown',0); canvas.setViewport({x:100,y:0,zoom:1}); fire('pointermove',1);
  expect(events).toEqual([]); fire('pointercancel',1); canvas.destroy();host.remove();
});
it('publishes box start, progress, committed selection and cancellation with native input', () => {
  const { host, root, canvas, events } = setup();
  const down = makeEvent('pointerdown', 0, 0, { shiftKey: true }); const move = makeEvent('pointermove', 120, 30); const up = makeEvent('pointerup', 120, 30);
  root.dispatchEvent(down); root.dispatchEvent(move); root.dispatchEvent(up);
  expect(events.map(event => event.phase)).toEqual(['start', 'progress', 'end']); expect(events.map(event => event.nativeEvent)).toEqual([down, move, up]);
  expect(events[2]).toMatchObject({ kind: 'box', outcome: 'committed', selection: { nodes: [{ id: 'a' }, { id: 'b' }] } });
  root.dispatchEvent(makeEvent('pointerdown', 0, 0, { shiftKey: true })); root.dispatchEvent(makeEvent('pointermove', 20, 20)); root.dispatchEvent(makeEvent('pointercancel', 20, 20));
  expect(events.at(-1)).toMatchObject({ phase: 'cancel', outcome: 'cancelled', selection: { nodes: [{ id: 'a' }, { id: 'b' }] } }); canvas.destroy(); host.remove();
});
it('optionally starts selection on the first keyed movement and honors controlled outcomes', () => {
  for (const controlled of [false,true]) {
    const {host,root,canvas,events}=setup(controlled); canvas.setGesturePolicy({selectionThresholdMode:'vue-flow',paneDragThreshold:10,selectionMode:'partial'});
    root.dispatchEvent(makeEvent('pointerdown',9,9,{shiftKey:true}));expect(events).toHaveLength(0);
    root.dispatchEvent(makeEvent('pointermove',9,9,{shiftKey:true}));expect(events).toHaveLength(0);
    const move=makeEvent('pointermove',11,11,{shiftKey:true});root.dispatchEvent(move);expect(events[0]).toMatchObject({phase:'start',nativeEvent:move});
    root.dispatchEvent(makeEvent('pointerup',11,11,{shiftKey:true}));expect(events.at(-1)).toMatchObject({phase:'end',outcome:controlled?'proposed':'committed'});
    expect(canvas.getSelectedNodes().map(node=>node.id)).toEqual(controlled?[]:['a']);canvas.destroy();host.remove();
  }
});
it('keeps an unkeyed selection-on-drag pending until it exceeds its configured threshold', () => {
  const {host,root,canvas,events}=setup();canvas.setGesturePolicy({selectionThresholdMode:'vue-flow',selectionOnDrag:true,paneDragThreshold:10});
  root.dispatchEvent(makeEvent('pointerdown',0,0));root.dispatchEvent(makeEvent('pointermove',10,0));root.dispatchEvent(makeEvent('pointerup',10,0));expect(events).toHaveLength(0);
  root.dispatchEvent(makeEvent('pointerdown',0,0));root.dispatchEvent(makeEvent('pointermove',11,0));expect(events[0]?.phase).toBe('start');root.dispatchEvent(makeEvent('pointercancel',11,0));expect(events.at(-1)?.phase).toBe('cancel');canvas.destroy();host.remove();
});
it('reports a controlled box proposal separately from the committed selection', () => {
  const { host, root, canvas, events } = setup(true);
  root.dispatchEvent(makeEvent('pointerdown', 0, 0, { shiftKey: true })); root.dispatchEvent(makeEvent('pointermove', 120, 30)); root.dispatchEvent(makeEvent('pointerup', 120, 30));
  expect(events.at(-1)).toMatchObject({ phase: 'end', outcome: 'proposed', selection: { nodes: [] }, proposal: { nodes: [{ id: 'a' }, { id: 'b' }] } });
  expect(canvas.getSelectedNodes()).toEqual([]); canvas.destroy(); host.remove();
});
it('reports a rejected box proposal as cancelled and retains its proposed selection', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 10, y: 10 }, width: 40, height: 40 }], edges: [] }, { onChange: () => false });
  canvas.setViewport({ x: 0, y: 0, zoom: 1 }); const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  const events: WorkflowSelectionGestureEvent<WorkflowCanvasNode, WorkflowCanvasEdge>[] = []; canvas.on('selectionGesture', event => events.push(event));
  root.dispatchEvent(makeEvent('pointerdown', 0, 0, { shiftKey: true })); root.dispatchEvent(makeEvent('pointermove', 40, 40)); root.dispatchEvent(makeEvent('pointerup', 40, 40));
  expect(events.at(-1)).toMatchObject({ phase: 'cancel', outcome: 'cancelled', selection: { nodes: [] }, proposal: { nodes: [{ id: 'a' }] } });
  canvas.destroy(); host.remove();
});
it('publishes selected group drag and cancellation without calling a single-node drag a selection drag', () => {
  const { host, canvas, events, node } = setup(); node('a').click();
  node('a').dispatchEvent(makeEvent('pointerdown', 10, 10)); node('a').dispatchEvent(makeEvent('pointermove', 30, 10)); node('a').dispatchEvent(makeEvent('pointerup', 30, 10)); expect(events).toHaveLength(0);
  const snapshot = canvas.getSnapshot(); canvas.setGraph({ ...snapshot, nodes: snapshot.nodes.map(item => ({ ...item, selected: true })) });
  const move = makeEvent('pointermove', 50, 30); node('a').dispatchEvent(makeEvent('pointerdown', 30, 10)); node('a').dispatchEvent(move); node('a').dispatchEvent(makeEvent('pointerup', 50, 30));
  expect(events.map(event => event.phase)).toEqual(['start', 'progress', 'end']); expect(events[1]?.nativeEvent).toBe(move);
  expect(events.at(-1)).toMatchObject({ kind: 'drag', outcome: 'committed', selection: { nodes: [{ id: 'a', position: { x: 50, y: 30 } }, { id: 'b', position: { x: 120, y: 30 } }] } });
  node('a').dispatchEvent(makeEvent('pointerdown', 50, 30)); node('a').dispatchEvent(makeEvent('pointermove', 70, 50)); node('a').dispatchEvent(makeEvent('pointercancel', 70, 50));
  expect(events.at(-1)).toMatchObject({ phase: 'cancel', outcome: 'cancelled' }); canvas.destroy(); host.remove();
});
it('distinguishes a controlled group drag proposal from current positions', () => {
  const { host, canvas, events, node } = setup(true); const graph = canvas.getSnapshot(); canvas.setGraph({ ...graph, nodes: graph.nodes.map(item => ({ ...item, selected: true })) });
  node('a').dispatchEvent(makeEvent('pointerdown', 10, 10)); node('a').dispatchEvent(makeEvent('pointermove', 30, 30)); node('a').dispatchEvent(makeEvent('pointerup', 30, 30));
  expect(events.at(-1)).toMatchObject({ kind: 'drag', phase: 'end', outcome: 'proposed', selection: { nodes: [{ position: { x: 10, y: 10 } }, { position: { x: 100, y: 10 } }] }, proposal: { nodes: [{ position: { x: 30, y: 30 } }, { position: { x: 120, y: 30 } }] } });
  canvas.destroy(); host.remove();
});
it('cancels a box when pointer capture is lost and ends subscriptions on destroy', () => {
  const { host, root, canvas, events } = setup();
  root.dispatchEvent(makeEvent('pointerdown', 0, 0, { shiftKey: true })); root.dispatchEvent(makeEvent('pointermove', 30, 30)); root.dispatchEvent(makeEvent('lostpointercapture', 30, 30));
  expect(events.at(-1)).toMatchObject({ phase: 'cancel', outcome: 'cancelled', nativeEvent: null });
  const count = events.length; canvas.destroy(); root.dispatchEvent(makeEvent('pointermove', 40, 40)); expect(events).toHaveLength(count); host.remove();
});
it('starts keyed selection over an edge without disturbing graph geometry', () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:10,y:10},width:40,height:40},{id:'b',label:'B',position:{x:100,y:10},width:40,height:40}],edges:[{id:'e',source:'a',target:'b'}]},{gesture:{selectionThresholdMode:'vue-flow',selectionMode:'partial'}});
  canvas.setViewport({x:0,y:0,zoom:1});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;const edge=host.querySelector<SVGElement>('[data-edge-hit]')!;
  const phases:string[]=[];canvas.on('selectionGesture',event=>phases.push(event.phase));
  edge.dispatchEvent(makeEvent('pointerdown',60,25,{shiftKey:true}));root.dispatchEvent(makeEvent('pointermove',120,50,{shiftKey:true}));root.dispatchEvent(makeEvent('pointerup',120,50,{shiftKey:true}));
  expect(phases).toEqual(['start','progress','end']);expect(canvas.getSnapshot().nodes[0]?.position).toEqual({x:10,y:10});canvas.destroy();host.remove();
});

it('moves a box-selected group from the persistent overlay and restores it after cancellation', () => {
 const {host,root,canvas,events}=setup();
 try {
  root.dispatchEvent(makeEvent('pointerdown',0,0,{shiftKey:true}));root.dispatchEvent(makeEvent('pointermove',150,60));root.dispatchEvent(makeEvent('pointerup',150,60));
  const overlay=host.querySelector<HTMLElement>('[data-selection-overlay]')!; expect(overlay).not.toBeNull();
  overlay.dispatchEvent(makeEvent('pointerdown',70,20));root.dispatchEvent(makeEvent('pointermove',90,40));root.dispatchEvent(makeEvent('pointercancel',90,40));
  expect(canvas.getSnapshot().nodes.map(node=>node.position)).toEqual([{x:10,y:10},{x:100,y:10}]);expect(overlay.style.transform).toBe('');expect(events.at(-1)).toMatchObject({kind:'drag',phase:'cancel'});
  overlay.dispatchEvent(makeEvent('pointerdown',70,20));root.dispatchEvent(makeEvent('pointermove',90,40));root.dispatchEvent(makeEvent('pointerup',90,40));
  expect(canvas.getSnapshot().nodes.map(node=>node.position)).toEqual([{x:30,y:30},{x:120,y:30}]);expect(events.at(-1)).toMatchObject({kind:'drag',phase:'end',outcome:'committed'});
 } finally {canvas.destroy();host.remove();}
});

it('keeps controlled group movement a proposal and restores overlay on rejected commit', () => {
 const {host,root,canvas,events}=setup(true);
 try {
  root.dispatchEvent(makeEvent('pointerdown',0,0,{shiftKey:true}));root.dispatchEvent(makeEvent('pointermove',150,60));root.dispatchEvent(makeEvent('pointerup',150,60));
  const snapshot=canvas.getSnapshot();canvas.setGraph({...snapshot,nodes:snapshot.nodes.map(node=>({...node,selected:true}))});
  expect(events.at(-1)?.outcome).toBe('proposed');expect(canvas.getSelectedNodes().map(node=>node.id)).toEqual(['a','b']);
  const overlay=host.querySelector<HTMLElement>('[data-selection-overlay]')!; expect(overlay).not.toBeNull();
  overlay.dispatchEvent(makeEvent('pointerdown',70,20));root.dispatchEvent(makeEvent('pointermove',90,40));root.dispatchEvent(makeEvent('pointerup',90,40));
  expect(canvas.getSnapshot().nodes.map(node=>node.position)).toEqual([{x:10,y:10},{x:100,y:10}]);expect(overlay.style.transform).toBe('');expect(events.at(-1)).toMatchObject({kind:'drag',phase:'end',outcome:'proposed'});
 } finally {canvas.destroy();host.remove();}
});

it('provides keyboard movement and runtime accessibility for the selected group', () => {
 const {host,root,canvas}=setup();
 try {
  root.dispatchEvent(makeEvent('pointerdown',0,0,{shiftKey:true}));root.dispatchEvent(makeEvent('pointermove',150,60));root.dispatchEvent(makeEvent('pointerup',150,60));
  const overlay=host.querySelector<HTMLElement>('[data-selection-overlay]')!;expect(document.activeElement).toBe(overlay);expect(overlay.getAttribute('aria-label')).toBe('Selected nodes');
  overlay.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));expect(canvas.getSnapshot().nodes.map(node=>node.position)).toEqual([{x:15,y:10},{x:105,y:10}]);
  canvas.setTexts({accessibility:{selectionGroup:'Selected tasks'}});expect(overlay.getAttribute('aria-label')).toBe('Selected tasks');
  canvas.setAccessibility({disableKeyboardA11y:true});expect(overlay.tabIndex).toBe(-1);expect(document.activeElement).not.toBe(overlay);
 } finally {canvas.destroy();host.remove();}
});

it.each([false,true])('leaves modified selection-overlay arrows to the host (controlled=%s)', controlled => {
 const {host,root,canvas}=setup(controlled);let bubbled=0;let proposals=0;host.addEventListener('keydown',()=>bubbled++);const off=canvas.graphState.subscribeProposals(()=>proposals++);
 try {root.dispatchEvent(makeEvent('pointerdown',0,0,{shiftKey:true}));root.dispatchEvent(makeEvent('pointermove',150,60));root.dispatchEvent(makeEvent('pointerup',150,60));
  if(controlled){const snapshot=canvas.getSnapshot();canvas.setGraph({...snapshot,nodes:snapshot.nodes.map(node=>({...node,selected:true}))});}proposals=0;
  const overlay=host.querySelector<HTMLElement>('[data-selection-overlay]')!;expect(overlay).not.toBeNull();
  for(const init of [{ctrlKey:true},{metaKey:true},{altKey:true},{isComposing:true}]){const event=new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true,...init});overlay.dispatchEvent(event);expect(event.defaultPrevented).toBe(false);}
  const block=(event:Event)=>event.preventDefault();host.addEventListener('keydown',block,true);overlay.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));host.removeEventListener('keydown',block,true);
  expect(bubbled).toBe(5);expect(proposals).toBe(0);expect(canvas.getSnapshot().nodes.map(node=>node.position)).toEqual([{x:10,y:10},{x:100,y:10}]);
  const shift=new KeyboardEvent('keydown',{key:'ArrowRight',shiftKey:true,bubbles:true,cancelable:true});overlay.dispatchEvent(shift);expect(shift.defaultPrevented).toBe(true);
  if(controlled){expect(proposals).toBeGreaterThan(0);expect(canvas.getSnapshot().nodes.map(node=>node.position)).toEqual([{x:10,y:10},{x:100,y:10}]);}else expect(canvas.getSnapshot().nodes.map(node=>node.position)).toEqual([{x:30,y:10},{x:120,y:10}]);
 }finally{off();canvas.destroy();host.remove();}
});

it('moves a selected parent and child only once via the selection overlay', () => {
 const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'p',label:'Parent',position:{x:10,y:10},width:200,height:100,group:{expanded:true}},{id:'c',label:'Child',parentId:'p',position:{x:20,y:20},width:40,height:40},{id:'b',label:'B',position:{x:260,y:10},width:40,height:40}],edges:[]});
 try {canvas.setViewport({x:0,y:0,zoom:1});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;root.dispatchEvent(makeEvent('pointerdown',0,0,{shiftKey:true}));root.dispatchEvent(makeEvent('pointermove',320,130));root.dispatchEvent(makeEvent('pointerup',320,130));
 const overlay=host.querySelector<HTMLElement>('[data-selection-overlay]')!;expect(overlay).not.toBeNull();overlay.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
 expect(canvas.getSnapshot().nodes.map(node=>node.position)).toEqual([{x:15,y:10},{x:20,y:20},{x:265,y:10}]);
 } finally {canvas.destroy();host.remove();}
});

it('keeps selection context menu and modifier box selection available over the overlay', () => {
 const {host,root,canvas,events}=setup();
 try {
  root.dispatchEvent(makeEvent('pointerdown',0,0,{shiftKey:true}));root.dispatchEvent(makeEvent('pointermove',150,60));root.dispatchEvent(makeEvent('pointerup',150,60));
  const overlay=host.querySelector<HTMLElement>('[data-selection-overlay]')!;let menus=0;canvas.on('selectionContextMenu',()=>menus++);
  overlay.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:70,clientY:20}));overlay.dispatchEvent(new KeyboardEvent('keydown',{key:'ContextMenu',bubbles:true}));expect(menus).toBe(2);
  overlay.dispatchEvent(makeEvent('pointerdown',70,20,{shiftKey:true}));root.dispatchEvent(makeEvent('pointermove',140,55,{shiftKey:true}));root.dispatchEvent(makeEvent('pointerup',140,55,{shiftKey:true}));
  expect(events.at(-1)).toMatchObject({kind:'box',phase:'end'});expect(canvas.getSelectedNodes().map(node=>node.id)).toEqual(['b']);
 } finally {canvas.destroy();host.remove();}
});

it('excludes hidden selected nodes from overlay bounds and returns focus when selection disappears', () => {
 const {host,root,canvas}=setup();
 try {
  root.dispatchEvent(makeEvent('pointerdown',0,0,{shiftKey:true}));root.dispatchEvent(makeEvent('pointermove',150,60));root.dispatchEvent(makeEvent('pointerup',150,60));
  const overlay=host.querySelector<HTMLElement>('[data-selection-overlay]')!;expect(document.activeElement).toBe(overlay);
  const snapshot=canvas.getSnapshot();canvas.setGraph({...snapshot,nodes:[...snapshot.nodes,{id:'hidden',label:'Hidden',position:{x:1000,y:10},width:40,height:40,hidden:true,selected:true}]});
  expect(overlay.style.width).toBe('130px');const updated=canvas.getSnapshot();canvas.setGraph({...updated,nodes:updated.nodes.map(node=>({...node,selected:false}))});
  expect(host.querySelector('[data-selection-overlay]')).toBeNull();expect(document.activeElement).toBe(root);
 } finally {canvas.destroy();host.remove();}
});

it('does not begin an overlay drag from a stale selection when focus changes the graph', () => {
 const {host,root,canvas}=setup();
 try {
  root.dispatchEvent(makeEvent('pointerdown',0,0,{shiftKey:true}));root.dispatchEvent(makeEvent('pointermove',150,60));root.dispatchEvent(makeEvent('pointerup',150,60));
  const overlay=host.querySelector<HTMLElement>('[data-selection-overlay]')!;root.focus();overlay.addEventListener('focus',()=>{const graph=canvas.getSnapshot();canvas.setGraph({...graph,nodes:graph.nodes.map(node=>({...node,selected:node.id==='a'}))});},{once:true});
  overlay.dispatchEvent(makeEvent('pointerdown',70,20));root.dispatchEvent(makeEvent('pointermove',100,40));root.dispatchEvent(makeEvent('pointerup',100,40));
  expect(canvas.getSnapshot().nodes.map(node=>node.position)).toEqual([{x:10,y:10},{x:100,y:10}]);
 } finally {canvas.destroy();host.remove();}
});

it.each(['different','removed'] as const)('invalidates a deferred selection overlay after %s host sync', reason => {
 const {host,root,canvas}=setup(true);
 try {
  root.dispatchEvent(makeEvent('pointerdown',0,0,{shiftKey:true}));root.dispatchEvent(makeEvent('pointermove',150,60));root.dispatchEvent(makeEvent('pointerup',150,60));
  const original=canvas.getSnapshot();canvas.setGraph({...original,nodes:reason==='removed'?original.nodes.filter(node=>node.id==='a') : original.nodes.map(node=>({...node,selected:node.id==='a'}))});
  expect(host.querySelector('[data-selection-overlay]')).toBeNull();
  canvas.setGraph({...original,nodes:original.nodes.map(node=>({...node,selected:true}))});
  expect(host.querySelector('[data-selection-overlay]')).toBeNull();
 } finally {canvas.destroy();host.remove();}
});

it('invalidates a deferred box overlay when the selection end listener changes the host graph reentrantly', () => {
 const {host,root,canvas}=setup(true);
 try {
  canvas.on('selectionGesture',event=>{if(event.kind==='box'&&event.phase==='end'){const graph=canvas.getSnapshot();canvas.setGraph({...graph,nodes:graph.nodes.map(node=>({...node,selected:node.id==='a'}))});}});
  root.dispatchEvent(makeEvent('pointerdown',0,0,{shiftKey:true}));root.dispatchEvent(makeEvent('pointermove',150,60));root.dispatchEvent(makeEvent('pointerup',150,60));
  expect(host.querySelector('[data-selection-overlay]')).toBeNull();
  const graph=canvas.getSnapshot();canvas.setGraph({...graph,nodes:graph.nodes.map(node=>({...node,selected:true}))});expect(host.querySelector('[data-selection-overlay]')).toBeNull();
 } finally {canvas.destroy();host.remove();}
});

it('invalidates a deferred overlay even when host syncs an unchanged graph', () => {
 const {host,root,canvas}=setup(true);
 try {
  root.dispatchEvent(makeEvent('pointerdown',0,0,{shiftKey:true}));root.dispatchEvent(makeEvent('pointermove',150,60));root.dispatchEvent(makeEvent('pointerup',150,60));
  const original=canvas.getSnapshot();canvas.setGraph(original);
  canvas.setGraph({...original,nodes:original.nodes.map(node=>({...node,selected:true}))});
  expect(host.querySelector('[data-selection-overlay]')).toBeNull();
 } finally {canvas.destroy();host.remove();}
});

it('does not keep a pending overlay when a managed selection is rejected', () => {
 const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:10,y:10},width:40,height:40}],edges:[]},{onChange:()=>false});
 try {canvas.setViewport({x:0,y:0,zoom:1});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;root.dispatchEvent(makeEvent('pointerdown',0,0,{shiftKey:true}));root.dispatchEvent(makeEvent('pointermove',60,60));root.dispatchEvent(makeEvent('pointerup',60,60));expect(host.querySelector('[data-selection-overlay]')).toBeNull();const graph=canvas.getSnapshot();canvas.setGraph({...graph,nodes:graph.nodes.map(node=>({...node,selected:true}))});expect(host.querySelector('[data-selection-overlay]')).toBeNull();}
 finally {canvas.destroy();host.remove();}
});

it('shows the selection overlay when the host accepts synchronously during selection end', () => {
 const {host,root,canvas}=setup(true);
 try {canvas.on('selectionGesture',event=>{if(event.kind==='box'&&event.phase==='end'){const graph=canvas.getSnapshot();canvas.setGraph({...graph,nodes:graph.nodes.map(node=>({...node,selected:true}))});}});root.dispatchEvent(makeEvent('pointerdown',0,0,{shiftKey:true}));root.dispatchEvent(makeEvent('pointermove',150,60));root.dispatchEvent(makeEvent('pointerup',150,60));expect(host.querySelector('[data-selection-overlay]')).not.toBeNull();}
 finally {canvas.destroy();host.remove();}
});

it('invalidates a deferred box selection when a new pointer interaction begins', () => {
 const {host,root,canvas,node}=setup(true);
 try {root.dispatchEvent(makeEvent('pointerdown',0,0,{shiftKey:true}));root.dispatchEvent(makeEvent('pointermove',150,60));root.dispatchEvent(makeEvent('pointerup',150,60));node('a').dispatchEvent(makeEvent('pointerdown',20,20));node('a').dispatchEvent(makeEvent('pointerup',20,20));const graph=canvas.getSnapshot();canvas.setGraph({...graph,nodes:graph.nodes.map(item=>({...item,selected:true}))});expect(host.querySelector('[data-selection-overlay]')).toBeNull();}
 finally {canvas.destroy();host.remove();}
});

it('keeps overlay bounds aligned with individually rounded selected nodes during snap drag', () => {
 const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:2.2,y:10},width:40,height:40},{id:'b',label:'B',position:{x:108.7,y:10},width:40,height:40}],edges:[]},{snapGrid:[10,10],multiDragSnapReference:'selection'});
 try {canvas.setViewport({x:0,y:0,zoom:1});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;root.dispatchEvent(makeEvent('pointerdown',0,0,{shiftKey:true}));root.dispatchEvent(makeEvent('pointermove',160,60));root.dispatchEvent(makeEvent('pointerup',160,60));const overlay=host.querySelector<HTMLElement>('[data-selection-overlay]')!;overlay.dispatchEvent(makeEvent('pointerdown',70,20));root.dispatchEvent(makeEvent('pointermove',76,20));const a=host.querySelector<HTMLElement>('[data-node-id=a]')!,b=host.querySelector<HTMLElement>('[data-node-id=b]')!;const translation=overlay.style.transform.match(/translate\(([-\d.]+)px,\s*([-\d.]+)px\)/);const x=Number.parseFloat(overlay.style.left)+(translation?Number(translation[1]):0);const right=x+Number.parseFloat(overlay.style.width);expect(x).toBeCloseTo(Math.min(Number.parseFloat(a.style.left),Number.parseFloat(b.style.left)));expect(right).toBeCloseTo(Math.max(Number.parseFloat(a.style.left)+40,Number.parseFloat(b.style.left)+40));root.dispatchEvent(makeEvent('pointercancel',76,20));}
 finally {canvas.destroy();host.remove();}
});

it('updates overlay bounds after explicit host measurement in controlled mode', () => {
 const {host,root,canvas}=setup(true);
 try {root.dispatchEvent(makeEvent('pointerdown',0,0,{shiftKey:true}));root.dispatchEvent(makeEvent('pointermove',150,60));root.dispatchEvent(makeEvent('pointerup',150,60));const graph=canvas.getSnapshot();canvas.setGraph({...graph,nodes:graph.nodes.map(node=>({...node,selected:true}))});const node=host.querySelector<HTMLElement>('[data-node-id=b]')!,overlay=host.querySelector<HTMLElement>('[data-selection-overlay]')!;Object.defineProperty(node,'offsetWidth',{configurable:true,value:80});Object.defineProperty(node,'offsetHeight',{configurable:true,value:40});canvas.updateNodeDimensions([{id:'b',nodeElement:node,forceUpdate:true}]);expect(overlay.style.width).toBe('170px');expect(canvas.getSnapshot().nodes[1]?.width).toBe(40);}
 finally {canvas.destroy();host.remove();}
});

it('updates selected descendants when a parent moves in layout preview and restores on clear', () => {
 const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'p',label:'Parent',position:{x:10,y:10},width:200,height:100,group:{expanded:true}},{id:'c',label:'Child',parentId:'p',position:{x:20,y:20},width:40,height:40},{id:'b',label:'B',position:{x:260,y:10},width:40,height:40}],edges:[]});
 try {canvas.setViewport({x:0,y:0,zoom:1});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;root.dispatchEvent(makeEvent('pointerdown',0,0,{shiftKey:true}));root.dispatchEvent(makeEvent('pointermove',320,130));root.dispatchEvent(makeEvent('pointerup',320,130));const overlay=host.querySelector<HTMLElement>('[data-selection-overlay]')!;expect(overlay.style.left).toBe('10px');const preview=canvas.beginLayoutPreview(()=>{});preview.update([{id:'p',x:110,y:10,width:200,height:100}]);expect(overlay.style.left).toBe('110px');expect(overlay.style.width).toBe('200px');preview.clear();expect(overlay.style.left).toBe('10px');expect(overlay.style.width).toBe('290px');}
 finally {canvas.destroy();host.remove();}
});
