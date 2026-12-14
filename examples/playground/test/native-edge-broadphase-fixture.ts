import { createWorkflowNativeEdgeBroadPhase, type WorkflowNativeEdgeCandidate } from '../../../packages/graphkit/test/prototypes/native-edge-broadphase.js';
const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');document.body.append(svg);
const cases:{d:string;edge:WorkflowNativeEdgeCandidate}[]=[
  {d:'M10 30 Q50 -30 90 30',edge:{id:'q',geometry:{start:{x:10,y:30},segments:[{type:'Q',control:{x:50,y:-30},to:{x:90,y:30}}]},strokeWidth:16}},
  {d:'M0 0 C100 -100 -100 -100 0 0',edge:{id:'loop',geometry:{start:{x:0,y:0},segments:[{type:'C',control1:{x:100,y:-100},control2:{x:-100,y:-100},to:{x:0,y:0}}]},strokeWidth:16,transform:{a:0,b:1,c:-1,d:0,e:180,f:40}}},
  {d:'M0 50 L50 0 L100 50',edge:{id:'join',geometry:{start:{x:0,y:50},segments:[{type:'L',to:{x:50,y:0}},{type:'L',to:{x:100,y:50}}]},strokeWidth:16,miterLimit:4}},
];
const results:{id:string;hits:number;misses:number}[]=[];
for(const item of cases){const path=document.createElementNS(ns,'path');path.setAttribute('d',item.d);path.setAttribute('fill','none');path.setAttribute('stroke','black');path.setAttribute('stroke-width',String(item.edge.strokeWidth));svg.append(path);const index=createWorkflowNativeEdgeBroadPhase([item.edge]),m=item.edge.transform??{a:1,b:0,c:0,d:1,e:0,f:0};let hits=0,misses=0;
  for(let x=-110;x<=110;x+=5)for(let y=-110;y<=110;y+=5)if(path.isPointInStroke(new DOMPoint(x,y))){hits++;const fx=m.a*x+m.c*y+m.e,fy=m.b*x+m.d*y+m.f;if(!index.query({x:fx-.01,y:fy-.01,width:.02,height:.02}).includes(item.edge.id))misses++;}
  results.push({id:item.edge.id,hits,misses});path.remove();}
Object.assign(window,{nativeBroadPhaseResults:results});
