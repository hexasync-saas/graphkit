import { createWorkflowCanvas } from '../src/canvas.js';
const host = document.querySelector<HTMLElement>('#host')!;
const events: Array<{type:string; x?:number; y?:number; trusted:boolean}> = [];
const canvas = createWorkflowCanvas(host, { nodes: [{id:'a',label:'A',position:{x:0,y:0},width:80,height:40}], edges:[] }, { minimap: {autoHide:false, pannable:false, onClick: event => events.push({type:'standalone', x:event.position.x, y:event.position.y, trusted:event.nativeEvent.isTrusted})}, jumps:false });
canvas.setViewport({x:0,y:0,zoom:1});
canvas.on('miniMapNodeClick', event => events.push({type:event.type, trusted:event.nativeEvent.isTrusted}));
canvas.on('miniMapClick', event => { if (event.target.kind === 'miniMap') events.push({type:event.type, x:event.target.position.x, y:event.target.position.y, trusted:event.nativeEvent.isTrusted}); });
function point(x:number,y:number) { const map=host.querySelector<SVGSVGElement>('.graphkit-minimap svg')!; const p=map.createSVGPoint(); p.x=x;p.y=y; const result=p.matrixTransform(map.getScreenCTM()!); return {x:result.x,y:result.y}; }
function backgroundPoint() { const rect=host.querySelector<SVGSVGElement>('.graphkit-minimap svg')!.getBoundingClientRect(); return {x:rect.left+3,y:rect.top+3}; }
Object.assign(window,{fixture:{canvas,events,point,backgroundPoint}}); document.querySelector('#result')!.textContent='ready';
