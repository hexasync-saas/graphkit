import {createWorkflowCanvas} from '../src/canvas.js';
import {traceNodes, type TraceOptions} from '../src/graph-query.js';
// Cycle a→b→c→a, self-loop c→c, two-cycle c⇄d, tail d→e, unrelated f.
const nodes=[['a',20,20],['b',220,20],['c',420,20],['d',420,220],['e',220,220],['f',20,420]].map(([id,x,y])=>({id:id as string,label:String(id).toUpperCase(),position:{x:x as number,y:y as number}}));
let edges=[['ab','a','b'],['bc','b','c'],['ca','c','a'],['cc','c','c'],['cd','c','d'],['dc','d','c'],['de','d','e']].map(([id,source,target])=>({id,source,target}));
const controlled=location.search.includes('controlled');
await document.fonts.ready;
const host=document.querySelector<HTMLElement>('#host')!;
const canvas=createWorkflowCanvas(host,{nodes,edges},{jumps:false,controlled:{nodes:controlled,edges:controlled}});
canvas.setViewport({x:0,y:0,zoom:1});
const raf=()=>new Promise(r=>requestAnimationFrame(()=>r(null)));
function dom(){const n:Record<string,string|undefined>={},e:Record<string,string|undefined>={};for(const el of host.querySelectorAll<HTMLElement>('[data-node-id]'))n[el.dataset.nodeId!]=el.dataset.traced;for(const el of host.querySelectorAll<SVGPathElement>('path[data-edge-id]'))e[el.dataset.edgeId!]=el.dataset.traced;return{n,e}}
function oracle(id:string,o:TraceOptions){const t=traceNodes(nodes,edges,id,o)!;return{n:Object.fromEntries(nodes.map(x=>[x.id,String(t.nodes.has(x.id))])),e:Object.fromEntries(edges.map(x=>[x.id,String(t.edges.has(x.id))])),api:{nodes:[...t.nodes].sort(),edges:[...t.edges].sort()}}}
function opacity(id:string){return getComputedStyle(host.querySelector<HTMLElement>(`[data-node-id=${id}]`)!).opacity}
Object.assign(window,{fixture:{
  async run(id:string,o:TraceOptions){const r=canvas.trace(id,o);await raf();return{got:dom(),want:oracle(id,o),api:r?{nodes:[...r.nodes].sort(),edges:[...r.edges].sort()}:null}},
  async mutate(){edges=edges.filter(e=>e.id!=='ca'&&e.id!=='dc');canvas.setGraph({nodes,edges});await raf();return dom()},
  point(id:string){const r=host.querySelector<HTMLElement>(`[data-node-id=${id}]`)!.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}},
  opacities(){return Object.fromEntries(nodes.map(n=>[n.id,opacity(n.id)]))},
  dom,oracle,
  destroy(){canvas.destroy()}}});
