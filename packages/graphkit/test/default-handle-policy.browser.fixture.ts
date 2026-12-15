import { createWorkflowCanvas } from '../src/canvas.js';
const host=document.querySelector<HTMLElement>('#host')!,result=document.querySelector<HTMLElement>('#result')!;
const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',type:'input',position:{x:80,y:80},width:100,height:60},{id:'b',label:'B',type:'output',position:{x:350,y:80},width:100,height:60}],edges:[]},{jumps:false,defaultHandles:'vue-flow'});canvas.setViewport({x:0,y:0,zoom:1});
const point=(id:string)=>{const r=host.querySelector<HTMLElement>(`[data-node-id="${id}"] [data-handle-kind]`)!.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2}};
const move=()=>{const graph=canvas.getSnapshot();canvas.setGraph({...graph,nodes:graph.nodes.map(n=>n.id==='a'?{...n,sourcePosition:'right'}:n)});};
Object.assign(window,{fixture:{point,move,read:()=>({edges:canvas.getSnapshot().edges.length,path:host.querySelector('[data-edge-hit]')?.getAttribute('d')??''}),destroy:()=>canvas.destroy()}});result.textContent='ready';
