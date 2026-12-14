import {whiteboardEraserHitsOrientedExplicitMarker as explicitMarkerHit} from '../src/whiteboard-oriented-marker-hit.js';
const SVG='http://www.w3.org/2000/svg';const svg=document.createElementNS(SVG,'svg');svg.setAttribute('width','300');svg.setAttribute('height','300');document.body.append(svg);
const cases: unknown[]=[];
for(const angle of [0,45,90,180,270])for(const fixed of [false,true])for(const closed of [false,true])for(const [size,units] of [[5,'strokeWidth'],[12.5,'strokeWidth'],[5,'userSpaceOnUse'],[12.5,'userSpaceOnUse']] as const){
 const path=document.createElementNS(SVG,'path');path.setAttribute('d',closed?'M-5 -4 L0 0 L-5 4 Z':'M-5 -4 L0 0 L-5 4');path.setAttribute('stroke','black');path.setAttribute('stroke-width','1');path.setAttribute('stroke-linecap','round');path.setAttribute('stroke-linejoin','round');path.setAttribute('fill',closed?'black':'none');path.setAttribute('transform',`translate(100 100) rotate(${angle}) scale(${size/20*(units==='strokeWidth'?2:1)})`);svg.append(path);const m=path.getCTM()!,inv=m.inverse();
 if(fixed && angle === 45){path.remove();continue;}
 const dir=fixed?{x:1,y:0}:angle===0?{x:1,y:0}:angle===45?{x:1,y:1}:angle===90?{x:0,y:1}:angle===180?{x:-1,y:0}:{x:0,y:-1};const geometry={start:{x:100-dir.x*100,y:100-dir.y*100},segments:[{type:'L' as const,to:{x:100,y:100}}]};
 for(const [x,y] of [[-2,0],[-6,0],[-2,-1.8],[-2,1.8],[1,0],[-5,0],[-4,4.2]]){const world=new DOMPoint(x,y).matrixTransform(m);const local=world.matrixTransform(inv);const native=(closed&&path.isPointInFill(local))||path.isPointInStroke(local);const ideal=explicitMarkerHit({x:world.x,y:world.y},{x:world.x,y:world.y},geometry,0,2,closed,size,units,fixed ? angle as 0 | 90 | 180 | 270 : undefined);if(native!==ideal)cases.push({angle,fixed,closed,size,units,x,y,native,ideal});}path.remove();
}
document.querySelector('#result')!.textContent=JSON.stringify({mismatches:cases});
