import '@beehexa/design-tokens/css';
import { createWorkflowCanvas } from '@beehexa/graphkit';
const host=document.querySelector<HTMLElement>('#canvas')!;
const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:20,y:50},width:100,height:60},{id:'b',label:'B',position:{x:360,y:50},width:100,height:60}],edges:[{id:'edge',source:'a',target:'b',type:'bezier'}]},{jumps:false});
const scene=host.querySelector<HTMLElement>('[data-workflow-scene]')!,hit=scene.querySelector<SVGPathElement>('[data-edge-hit=edge]')!,visible=scene.querySelector<SVGPathElement>('[data-edge-id=edge]')!;
async function probe(){
  const before=await canvas.exportPng();const ns='http://www.w3.org/2000/svg';const proxySvg=document.createElementNS(ns,'svg');proxySvg.dataset.nativeEdgeProxy='';Object.assign(proxySvg.style,{position:'absolute',inset:'0',width:'100%',height:'100%',overflow:'visible',pointerEvents:'none',zIndex:'200'});proxySvg.setAttribute('aria-hidden','true');
  const defs=document.createElementNS(ns,'defs'),geometry=hit.cloneNode(false) as SVGPathElement;geometry.id='proxy-png-geometry';for(const name of ['role','tabindex','aria-label','aria-pressed','aria-disabled','data-edge-hit','marker-start','marker-end','marker-mid'])geometry.removeAttribute(name);defs.append(geometry);
  const use=document.createElementNS(ns,'use');use.setAttribute('href','#proxy-png-geometry');use.style.pointerEvents='stroke';proxySvg.append(defs,use);scene.append(proxySvg);
  const after=await canvas.exportPng();const a=await createImageBitmap(before),b=await createImageBitmap(after);const surface=document.createElement('canvas');surface.width=a.width;surface.height=a.height;const ctx=surface.getContext('2d')!;ctx.drawImage(a,0,0);const first=ctx.getImageData(0,0,a.width,a.height).data;ctx.clearRect(0,0,a.width,a.height);ctx.drawImage(b,0,0);const second=ctx.getImageData(0,0,b.width,b.height).data;let mismatch=0;for(let i=0;i<first.length;i+=4)if(first[i]!==second[i]||first[i+1]!==second[i+1]||first[i+2]!==second[i+2]||first[i+3]!==second[i+3])mismatch++;
  const marker=visible.getAttribute('marker-end');const markerId=marker?.match(/#([^)]*)/)?.[1];if(markerId)document.getElementById(markerId)?.replaceChildren();
  const withoutMarker=await createImageBitmap(await canvas.exportPng());ctx.clearRect(0,0,a.width,a.height);ctx.drawImage(withoutMarker,0,0);const third=ctx.getImageData(0,0,a.width,a.height).data;let markerPixels=0;for(let i=0;i<first.length;i+=4)if(first[i]!==third[i]||first[i+1]!==third[i+1]||first[i+2]!==third[i+2]||first[i+3]!==third[i+3])markerPixels++;
  const result={before:{w:a.width,h:a.height},after:{w:b.width,h:b.height},mismatch,marker,markerPixels};proxySvg.remove();canvas.destroy();return result;
}
Object.assign(window,{nativeProxyPngProbe:probe});
