import { createBrowserPngRasterizer } from '../../../packages/graphkit/src/export-png.js';
const host=document.querySelector<HTMLElement>('#canvas')!; host.style.cssText='position:relative;width:500px;height:150px;background:white';
const list=document.createElement('ul');list.style.cssText='position:absolute;left:100px;top:30px;width:300px;margin:0;padding-left:40px;list-style-position:outside;font:30px Arial';const li=document.createElement('li');li.className='marker';li.textContent='item';list.append(li);host.append(list);
const theme=document.createElement('style');theme.textContent='.marker::marker{color:red}';document.head.append(theme);
async function probe(sourcePng:string) {
 const raster=createBrowserPngRasterizer(document); const markup=new XMLSerializer().serializeToString(host.cloneNode(true));
 const svg=(hide:boolean)=>`<svg xmlns="http://www.w3.org/2000/svg" width="500" height="150"><foreignObject width="500" height="150"><div xmlns="http://www.w3.org/1999/xhtml"><style>.marker::marker{color:${hide?'transparent':'red'}}</style>${markup}</div></foreignObject></svg>`;
 const bitmap=async (data:Blob|string) => {const image=new Image();image.src=typeof data==='string'?`data:image/png;base64,${data}`:URL.createObjectURL(data);await image.decode();const c=document.createElement('canvas');c.width=500;c.height=150;const ctx=c.getContext('2d')!;ctx.drawImage(image,0,0);if(typeof data!=='string')URL.revokeObjectURL(image.src);return ctx.getImageData(0,0,500,150).data;};
 const [visible,hidden,live]=await Promise.all([raster(svg(false),500,150).then(bitmap),raster(svg(true),500,150).then(bitmap),bitmap(sourcePng)]);
 // Restrict foreignObject's own viewport to the item area, excluding its marker.
 // A blank probe result cannot establish that no visible marker lies outside it.
 const clipped=(hide:boolean)=>svg(hide).replace('<foreignObject width="500" height="150">','<foreignObject x="140" width="360" height="150"><div xmlns="http://www.w3.org/1999/xhtml" style="position:relative;left:-140px">').replace('</foreignObject>','</div></foreignObject>');
 const [clippedVisible,clippedHidden]=await Promise.all([raster(clipped(false),500,150).then(bitmap),raster(clipped(true),500,150).then(bitmap)]);
 let clippedDiff=0;for(let i=0;i<clippedVisible.length;i+=4)if(clippedVisible[i]!==clippedHidden[i]||clippedVisible[i+1]!==clippedHidden[i+1]||clippedVisible[i+2]!==clippedHidden[i+2])clippedDiff++;
 const bounds=(f:(i:number)=>boolean)=>{let l=500,t=150,r=-1,b=-1,count=0;for(let y=0;y<150;y++)for(let x=0;x<500;x++){const i=(y*500+x)*4;if(f(i)){l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y);count++;}}return {l,t,r,b,count};};
 const rasterBounds=bounds(i=>visible[i]!==hidden[i]||visible[i+1]!==hidden[i+1]||visible[i+2]!==hidden[i+2]);const liveBounds=bounds(i=>live[i]!>180&&live[i+1]!<80&&live[i+2]!<80);let diffOutside=0,pixelDiff=0;for(let y=0;y<150;y++)for(let x=0;x<500;x++){if(x>=rasterBounds.l&&x<=rasterBounds.r&&y>=rasterBounds.t&&y<=rasterBounds.b)continue;const i=(y*500+x)*4;if(visible[i]!==live[i]||visible[i+1]!==live[i+1]||visible[i+2]!==live[i+2])pixelDiff++;if(visible[i]!==hidden[i]||visible[i+1]!==hidden[i+1]||visible[i+2]!==hidden[i+2])diffOutside++;}
 let fullDiff=0;for(let i=0;i<visible.length;i+=4)if(visible[i]!==live[i]||visible[i+1]!==live[i+1]||visible[i+2]!==live[i+2])fullDiff++;
 const pseudoMethod=(li as HTMLElement & {pseudo?: (type:string)=>unknown}).pseudo;
 let pseudoGeometry='unavailable';
 try {const marker=pseudoMethod?.call(li,'::marker') as {getBoundingClientRect?:()=>DOMRect;getBoxQuads?:()=>unknown}|undefined; pseudoGeometry=JSON.stringify({exists:!!marker,rect:typeof marker?.getBoundingClientRect,quads:typeof marker?.getBoxQuads});} catch (error) {pseudoGeometry=String(error);}
 return {raster:rasterBounds,live:liveBounds,diffOutside,pixelDiff,fullDiff,clippedDiff,pseudoGeometry,item:li.getBoundingClientRect().toJSON()};
}
Object.assign(window,{markerOutside:probe});
