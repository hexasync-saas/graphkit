import { requireWorkflowMarkerDefinitions, resolveWorkflowMarker } from '../../../packages/graphkit/src/edge-marker.js';
const svgNs = 'http://www.w3.org/2000/svg';
const svg = document.createElementNS(svgNs, 'svg'); svg.setAttribute('width', '240'); svg.setAttribute('height', '100');
const defs = document.createElementNS(svgNs, 'defs'); const marker = document.createElementNS(svgNs, 'marker');
const id = 'space #"%漢'; marker.id = id; marker.setAttribute('viewBox','0 0 10 10'); marker.setAttribute('refX','9'); marker.setAttribute('refY','5'); marker.setAttribute('markerWidth','20'); marker.setAttribute('markerHeight','20'); marker.setAttribute('orient','auto');
const triangle = document.createElementNS(svgNs, 'path'); triangle.setAttribute('d','M 0 0 L 10 5 L 0 10 z'); triangle.setAttribute('fill','#ff0000'); marker.append(triangle); defs.append(marker); svg.append(defs);
const line = document.createElementNS(svgNs, 'path'); line.setAttribute('d','M 20 50 L 200 50'); line.setAttribute('stroke','#000000'); line.setAttribute('stroke-width','2'); line.setAttribute('fill','none');
const resolved = resolveWorkflowMarker(id); if (resolved.kind !== 'reference') throw new Error('Expected reference');
line.setAttribute('marker-end', resolved.cssUrl); svg.append(line); document.body.append(svg);
async function pixels() {
  requireWorkflowMarkerDefinitions([resolved], new Set([marker.id]));
  const image = document.createElement('img'); image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg)); await image.decode();
  const canvas = document.createElement('canvas'); canvas.width=240; canvas.height=100; const ctx=canvas.getContext('2d')!; ctx.drawImage(image,0,0);
  const data=ctx.getImageData(0,0,240,100).data; let red=0; for(let i=0;i<data.length;i+=4) if(data[i]!>230 && data[i+1]!<30 && data[i+2]!<30 && data[i+3]!>0) red++; return red;
}
Object.assign(window,{ edgeMarkerFixture:{ pixels } });
