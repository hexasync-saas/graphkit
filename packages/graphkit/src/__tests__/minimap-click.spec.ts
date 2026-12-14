// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowMinimap } from '../minimap.js';
import { createWorkflowCanvasEvents } from '../canvas-events.js';
import { createWorkflowCanvas } from '../canvas.js';

function mockCoordinates(svg: SVGSVGElement) {
  Object.defineProperty(svg, 'getScreenCTM', { value: () => ({ inverse: () => ({}) }) });
  Object.defineProperty(svg, 'createSVGPoint', { value: () => ({ x: 0, y: 0, matrixTransform() { return { x: this.x / 2 + 10, y: this.y / 2 - 5 }; } }) });
}
const state = { nodes: [{ id:'a', position:{x:0,y:0}, width:20, height:20 }], viewport:{x:0,y:0,zoom:1}, pane:{width:100,height:100} };

it('reports source coordinates on native bubbling, preserving node-first order and cleanup', () => {
  const host = document.createElement('div'); document.body.append(host);
  const order: string[] = []; const viewport = vi.fn();
  const map = createWorkflowMinimap(host, state, {autoHide:false, pannable:false, onViewportChange:viewport, onClick: event => { order.push(`standalone:${event.position.x},${event.position.y}`); }});
  const svg = host.querySelector('svg')!; mockCoordinates(svg);
  const events = createWorkflowCanvasEvents({root:host, getNode:id => ({id}), getEdge:() => undefined});
  events.subscribe(event => { if (event.type === 'miniMapNodeClick') order.push('node'); if(event.target.kind === 'miniMap') order.push(`canvas:${event.target.position.x},${event.target.position.y}`); });
  const node = host.querySelector('[data-minimap-node] path')!;
  node.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:40,clientY:30}));
  expect(order).toEqual(['node','standalone:30,10','canvas:30,10']); expect(viewport).not.toHaveBeenCalled();
  order.length=0; svg.addEventListener('click', e => e.stopPropagation(), {once:true});
  svg.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:40,clientY:30}));
  expect(order).toEqual(['standalone:30,10']);
  map.destroy(); events.destroy(); order.length=0; svg.dispatchEvent(new MouseEvent('click',{bubbles:true})); expect(order).toEqual([]); host.remove();
});

it('does not notify canvas after standalone callback destroys the minimap', () => {
  const host=document.createElement('div'); document.body.append(host); let count=0;
  const map=createWorkflowMinimap(host,state,{autoHide:false,onViewportChange:()=>{},onClick:()=>map.destroy()});
  const svg=host.querySelector('svg')!; mockCoordinates(svg);
  const events=createWorkflowCanvasEvents({root:host,getNode:id=>({id}),getEdge:()=>undefined});
  events.subscribe(event=>{if(event.type==='miniMapClick') count++;});
  svg.dispatchEvent(new MouseEvent('click',{bubbles:true})); expect(count).toBe(0); events.destroy(); host.remove();
});

it('exposes the canvas subscription independently of controlled viewport changes', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, {nodes:[{id:'a',label:'A',position:{x:0,y:0},width:20,height:20}],edges:[]}, {minimap:{autoHide:false,pannable:false}});
  const svg=host.querySelector<SVGSVGElement>('.graphkit-minimap svg')!; mockCoordinates(svg);
  const seen: unknown[]=[]; const unsubscribe=canvas.on('miniMapClick', event => { if(event.target.kind==='miniMap') seen.push(event.target.position); });
  svg.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:40,clientY:30})); expect(seen).toEqual([{x:30,y:10}]);
  unsubscribe(); svg.dispatchEvent(new MouseEvent('click',{bubbles:true})); expect(seen).toHaveLength(1); canvas.destroy(); host.remove();
});
