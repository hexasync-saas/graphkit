import { createWorkflowCanvas } from '../src/canvas.js';
const host = document.querySelector<HTMLElement>('#host')!;
const canvas = createWorkflowCanvas(host, { nodes: [
  {id:'a',label:'A',position:{x:0,y:0},width:80,height:40},
  {id:'b',label:'B',position:{x:350,y:0},width:80,height:40},
], edges: [
  {id:'in',source:'b',target:'a'}, {id:'loop',source:'a',target:'a',hidden:true}, {id:'out',source:'a',target:'missing'},
]}, {minimap:{autoHide:false},jumps:false});
canvas.setViewport({x:0,y:0,zoom:1});
const events: string[][] = [];
canvas.on('miniMapNodeMouseMove', event => { if (event.target.kind === 'miniMapNode') events.push(event.target.connectedEdges.map(edge => edge.id)); });
function point() { const target=host.querySelector<SVGElement>('[data-minimap-node="a"]')!; const box=target.getBoundingClientRect(); return {x:box.x+box.width/2,y:box.y+box.height/2}; }
Object.assign(window,{fixture:{canvas,events,point}}); document.querySelector('#result')!.textContent='ready';
