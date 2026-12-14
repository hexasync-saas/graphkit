import { resolveWorkflowMarker } from '../../../packages/graphkit/src/edge-marker.js';
import { cloneWorkflowMarkerDefinitions, parseWorkflowMarkerReference } from '../../../packages/graphkit/src/edge-marker-export.js';
const ns = 'http://www.w3.org/2000/svg';
const source = document.createElementNS(ns, 'svg'); source.setAttribute('width','0'); source.setAttribute('height','0');
const defs = document.createElementNS(ns, 'defs'); const marker = document.createElementNS(ns, 'marker');
const id = 'space #"%漢'; marker.id=id; marker.setAttribute('viewBox','0 0 10 10'); marker.setAttribute('refX','9'); marker.setAttribute('refY','5'); marker.setAttribute('markerWidth','20'); marker.setAttribute('markerHeight','20'); marker.setAttribute('orient','auto');
const triangle=document.createElementNS(ns,'path'); triangle.setAttribute('d','M 0 0 L 10 5 L 0 10 z'); triangle.setAttribute('fill','url(#gradient)'); marker.append(triangle); defs.append(marker);
const gradient=document.createElementNS(ns,'linearGradient'); gradient.id='gradient'; gradient.setAttribute('href','#base');
const base=document.createElementNS(ns,'linearGradient'); base.id='base'; const stop=document.createElementNS(ns,'stop'); stop.setAttribute('offset','0'); stop.setAttribute('style','stop-color: var(--marker-ink)'); base.append(stop); defs.append(gradient,base); source.append(defs); document.body.append(source);
async function exercise() {
  const resolved=resolveWorkflowMarker(id); if(resolved.kind!=='reference') throw new Error('Expected reference');
  const svg=document.createElementNS(ns,'svg'); svg.setAttribute('width','240'); svg.setAttribute('height','100'); const clonedDefs=document.createElementNS(ns,'defs'); svg.append(clonedDefs);
  cloneWorkflowMarkerDefinitions(source,clonedDefs,[parseWorkflowMarkerReference(resolved.cssUrl)!]);
  const line=document.createElementNS(ns,'path'); line.setAttribute('d','M 20 50 L 200 50'); line.setAttribute('stroke','#000'); line.setAttribute('stroke-width','2'); line.setAttribute('fill','none'); line.setAttribute('marker-end',resolved.cssUrl); svg.append(line);
  const text=new XMLSerializer().serializeToString(svg); const image=document.createElement('img'); image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(text); await image.decode();
  const canvas=document.createElement('canvas'); canvas.width=240;canvas.height=100;const ctx=canvas.getContext('2d')!;ctx.drawImage(image,0,0);const pixels=ctx.getImageData(0,0,240,100).data;let red=0;
  for(let i=0;i<pixels.length;i+=4) if(pixels[i]!>230&&pixels[i+1]!<30&&pixels[i+2]!<30&&pixels[i+3]!>0) red++;
  return {red, ids:[...clonedDefs.children].map(item=>item.id), originalStyle:stop.getAttribute('style'), clonedStyle:clonedDefs.querySelector('stop')?.getAttribute('style'), clonedColor:clonedDefs.querySelector('stop')?.getAttribute('stop-color')};
}
Object.assign(window,{ markerExportFixture:{ exercise } });
