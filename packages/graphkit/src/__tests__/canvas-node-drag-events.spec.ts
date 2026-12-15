// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas, type WorkflowNodeDragEvent } from '../canvas.js';

const pointer = (type: string, x: number) => { const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x }); Object.defineProperty(event, 'pointerId', { value: 7 }); return event; };
function setup(controlled = false) {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', selected: true, position: { x: 0, y: 0 }, data: { values: new Map([['x', 1]]) } }, { id: 'b', label: 'B', selected: true, position: { x: 100, y: 0 } }], edges: [] }, controlled ? { controlled: { nodes: true } } : {});
  canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
  const events: WorkflowNodeDragEvent[] = [];
  for (const type of ['nodeDragStart', 'nodeDrag', 'nodeDragStop'] as const) canvas.on(type, event => events.push(event));
  return { host, canvas, node, events };
}
it('publishes pointer identity, active node and independently isolated moved snapshots', () => {
  const { host, canvas, node, events } = setup();
  canvas.on('nodeDrag', event => { (event.node.data as { values: Map<string, number> }).values.set('x', 7); });
  const later: number[] = []; canvas.on('nodeDrag', event => later.push((event.node.data as { values: Map<string, number> }).values.get('x')!));
  const down = pointer('pointerdown', 0); const move = pointer('pointermove', 20); const up = pointer('pointerup', 20);
  node.dispatchEvent(down); node.dispatchEvent(move); node.dispatchEvent(up);
  expect(events.map(event => event.type)).toEqual(['nodeDragStart', 'nodeDrag', 'nodeDragStop']);
  expect(events.map(event => event.nativeEvent)).toEqual([move, move, up]);
  expect(events[1]).toMatchObject({ node: { id: 'a', position: { x: 20, y: 0 } }, nodes: [{ id: 'a' }, { id: 'b', position: { x: 120, y: 0 } }] });
  expect((events[1]!.node.data as { values: Map<string, number> }).values.get('x')).toBe(1); expect(later).toEqual([1]);
  expect(events[2]?.outcome).toBe('committed');
  expect((canvas.graphState.getNode('a')!.data as { values: Map<string, number> }).values.get('x')).toBe(1);
  canvas.destroy(); host.remove();
});
it('distinguishes deferred proposals and pointer cancellation', () => {
  const { host, canvas, node, events } = setup(true);
  node.dispatchEvent(pointer('pointerdown', 0)); node.dispatchEvent(pointer('pointermove', 20)); node.dispatchEvent(pointer('pointerup', 20));
  expect(events.at(-1)).toMatchObject({ type: 'nodeDragStop', outcome: 'proposed', node: { position: { x: 20, y: 0 } } });
  expect(canvas.graphState.getNode('a')?.position.x).toBe(0);
  node.dispatchEvent(pointer('pointerdown', 0)); node.dispatchEvent(pointer('pointermove', 20)); const cancel = pointer('pointercancel', 20); node.dispatchEvent(cancel);
  expect(events.at(-1)).toMatchObject({ type: 'nodeDragStop', outcome: 'cancelled', nativeEvent: cancel });
  canvas.destroy(); host.remove();
});
it('does not publish pointer drag events for keyboard movement', () => {
  const { host, canvas, node, events } = setup(); node.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowDown', altKey: true }));
  expect(events).toEqual([]); canvas.destroy(); host.remove();
});
it('orders reentrant cancellation after every start listener', () => {
  const { host, canvas, node } = setup(); const calls: string[] = [];
  canvas.on('nodeDragStart', () => { calls.push('start 1'); canvas.interaction.setFlags({ nodesDraggable: false }); });
  canvas.on('nodeDragStart', () => calls.push('start 2'));
  canvas.on('nodeDragStop', event => calls.push(`stop ${event.outcome}`));
  node.dispatchEvent(pointer('pointerdown', 0)); node.dispatchEvent(pointer('pointermove', 20));
  expect(calls).toEqual(['start 1', 'start 2', 'stop cancelled']);
  canvas.destroy(); host.remove();
});
it('reports a rejected host change as cancelled', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', selected: true, position: { x: 0, y: 0 } }], edges: [] }, { onChange: () => false });
  canvas.setViewport({ x: 0, y: 0, zoom: 1 }); const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
  const events: WorkflowNodeDragEvent[] = []; canvas.on('nodeDragStop', event => events.push(event));
  node.dispatchEvent(pointer('pointerdown', 0)); node.dispatchEvent(pointer('pointermove', 20)); node.dispatchEvent(pointer('pointerup', 20));
  expect(events[0]?.outcome).toBe('cancelled'); expect(canvas.graphState.getNode('a')?.position.x).toBe(0);
  canvas.destroy(); host.remove();
});

it.each([false,true])('starts immediately at threshold zero and preserves click and cancellation (controlled=%s)', controlled => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',selected:true,position:{x:0,y:0}}],edges:[]},{gesture:{nodeDragThreshold:0},controlled:{nodes:controlled}});
  const node=host.querySelector<HTMLElement>('[data-node-id="a"]')!; const events:string[]=[];
  canvas.on('nodeDragStart',event=>events.push(`${event.type}:${event.nativeEvent?.type}`));
  canvas.on('nodeDragStop',event=>events.push(`${event.type}:${event.nativeEvent?.type}:${event.outcome}`));
  canvas.on('nodeClick',()=>events.push('click'));
  try {
    node.dispatchEvent(pointer('pointerdown',0)); expect(events).toEqual(['nodeDragStart:pointerdown']);
    node.dispatchEvent(pointer('pointerup',0)); node.click();
    expect(events).toEqual(['nodeDragStart:pointerdown','nodeDragStop:pointerup:cancelled','click']);
    expect(canvas.graphState.getNode('a')?.position).toEqual({x:0,y:0});
    events.length=0;node.dispatchEvent(pointer('pointerdown',0));node.dispatchEvent(pointer('pointercancel',0));
    expect(events).toEqual(['nodeDragStart:pointerdown','nodeDragStop:pointercancel:cancelled']);
  } finally {canvas.destroy();host.remove();}
});

it('does not start a second drag event when a zero-threshold pointer moves', () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',selected:true,position:{x:0,y:0}}],edges:[]},{gesture:{nodeDragThreshold:0}});
  canvas.setViewport({x:0,y:0,zoom:1});const node=host.querySelector<HTMLElement>('[data-node-id="a"]')!;const events:string[]=[];
  for(const type of ['nodeDragStart','nodeDrag','nodeDragStop'] as const) canvas.on(type,event=>events.push(event.type));
  try {node.dispatchEvent(pointer('pointerdown',0));node.dispatchEvent(pointer('pointermove',20));node.dispatchEvent(pointer('pointerup',20));expect(events).toEqual(['nodeDragStart','nodeDrag','nodeDragStop']);expect(canvas.graphState.getNode('a')?.position.x).toBe(20);} finally {canvas.destroy();host.remove();}
});

it('ends an immediate start once if a start listener disables dragging reentrantly', () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',selected:true,position:{x:0,y:0}}],edges:[]},{gesture:{nodeDragThreshold:0}});
  const node=host.querySelector<HTMLElement>('[data-node-id="a"]')!; const events:string[]=[];
  canvas.on('nodeDragStart',()=>{events.push('start1');canvas.interaction.setFlags({nodesDraggable:false});});
  canvas.on('nodeDragStart',()=>events.push('start2'));canvas.on('nodeDragStop',event=>events.push(`stop:${event.outcome}`));
  try {node.dispatchEvent(pointer('pointerdown',0));node.dispatchEvent(pointer('pointerup',0));expect(events).toEqual(['start1','start2','stop:cancelled']);} finally {canvas.destroy();host.remove();}
});

it.each([[2,false],[3,false],[4,true]] as const)('starts only when movement %i exceeds threshold 3', (distance,starts) => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',selected:true,position:{x:0,y:0}}],edges:[]},{gesture:{nodeDragThreshold:3}});
  canvas.setViewport({x:0,y:0,zoom:1});const node=host.querySelector<HTMLElement>('[data-node-id="a"]')!;const events:string[]=[];
  canvas.on('nodeDragStart',()=>events.push('start'));canvas.on('nodeDragStop',()=>events.push('stop'));
  try {node.dispatchEvent(pointer('pointerdown',0));node.dispatchEvent(pointer('pointermove',distance));expect(events).toEqual(starts?['start']:[]);node.dispatchEvent(pointer('pointerup',distance));expect(events).toEqual(starts?['start','stop']:[]);expect(canvas.graphState.getNode('a')?.position.x).toBe(starts?distance:0);} finally {canvas.destroy();host.remove();}
});

it.each([false,true])('keeps a stationary snapped group as a click without a position proposal (controlled=%s)', controlled => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',selected:true,position:{x:100,y:100}},{id:'b',label:'B',selected:true,position:{x:200,y:100}}],edges:[]},{gesture:{nodeDragThreshold:1},snapGrid:[50,50],snapToGrid:true,controlled:{nodes:controlled}});
  canvas.setViewport({x:0,y:0,zoom:1});const node=host.querySelector<HTMLElement>('[data-node-id="a"]')!;const events:string[]=[];const proposals:unknown[]=[];
  canvas.graphState.subscribeProposals(event=>proposals.push(event));for(const type of ['nodeDragStart','nodeDrag','nodeDragStop'] as const)canvas.on(type,event=>events.push(event.type));canvas.on('nodeClick',()=>events.push('click'));
  try {node.dispatchEvent(pointer('pointerdown',0));for(const x of [2,5,10])node.dispatchEvent(pointer('pointermove',x));node.dispatchEvent(pointer('pointerup',10));node.click();expect(events).toEqual(['nodeDragStart','nodeDragStop','click']);expect(proposals).toHaveLength(0);expect(canvas.graphState.getNode('a')?.position).toEqual({x:100,y:100});expect(canvas.graphState.getNode('b')?.position).toEqual({x:200,y:100});} finally {canvas.destroy();host.remove();}
});

it('reports only snapped position changes when the drag leaves a cell and returns', () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',selected:true,position:{x:100,y:100}}],edges:[]},{gesture:{nodeDragThreshold:1},snapGrid:[50,50],snapToGrid:true});
  canvas.setViewport({x:0,y:0,zoom:1});const node=host.querySelector<HTMLElement>('[data-node-id="a"]')!;const positions:number[]=[];
  canvas.on('nodeDrag',event=>positions.push(event.node.position.x));
  try {node.dispatchEvent(pointer('pointerdown',0));for(const x of [2,30,35,10])node.dispatchEvent(pointer('pointermove',x));node.dispatchEvent(pointer('pointerup',10));expect(positions).toEqual([150,100]);expect(canvas.graphState.getNode('a')?.position.x).toBe(100);} finally {canvas.destroy();host.remove();}
});

it('does not emit a stale position after a move listener cancels the gesture', () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',selected:true,position:{x:100,y:100}}],edges:[]},{gesture:{nodeDragThreshold:1},snapGrid:[50,50],snapToGrid:true});
  canvas.setViewport({x:0,y:0,zoom:1});const node=host.querySelector<HTMLElement>('[data-node-id="a"]')!;const events:string[]=[];
  canvas.on('nodeDragStart',()=>events.push('start'));canvas.on('nodeDrag',()=>events.push('drag'));canvas.on('nodeDragStop',event=>events.push(`stop:${event.outcome}`));
  canvas.on('move',event=>{if(event.type==='progress')canvas.interaction.setFlags({nodesDraggable:false});});
  try {node.dispatchEvent(pointer('pointerdown',0));node.dispatchEvent(pointer('pointermove',30));node.dispatchEvent(pointer('pointerup',30));expect(events).toEqual(['start','stop:cancelled']);expect(canvas.graphState.getNode('a')?.position.x).toBe(100);} finally {canvas.destroy();host.remove();}
});
