import { captureWorkflowScene } from '../../../packages/graphkit/src/scene-snapshot.js';
import { exportWorkflowPng, createBrowserPngRasterizer } from '../../../packages/graphkit/src/export-png.js';
import { hasWorkflowCssImport } from '../../../packages/graphkit/src/scene-css-resources.js';

async function badStringImportProbe() {
  const result: { newline: string; browserImport: boolean; detected: boolean; rejected: boolean; escapedDetected: boolean }[] = [];
  for (const newline of ['\n', '\r', '\r\n', '\f']) {
    const css = `@junk "bad${newline}; @import url(data:text/css,.x%7B%7D);`;
    const style = document.createElement('style'); style.textContent = css; document.head.append(style);
    const browserImport = Array.from(style.sheet!.cssRules).some(rule => rule.type === CSSRule.IMPORT_RULE);
    const scene = document.createElement('div'); document.body.append(scene);
    let rejected = false;
    try { await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 1, height: 1 }, fontCss: css }); }
    catch (error) { rejected = error instanceof Error && /imported font stylesheet/.test(error.message); }
    finally { scene.remove(); style.remove(); }
    result.push({ newline, browserImport, detected: hasWorkflowCssImport(css), rejected, escapedDetected: hasWorkflowCssImport(`"good\\${newline}@import;"`) });
  }
  return result;
}
Object.assign(window, { badStringImportProbe });

async function escapedQuoteImportProbe() {
  const css = String.raw`@junk \"foo; @import url(data:text/css,.x%7B%7D);`;
  const style = document.createElement('style'); style.textContent = css; document.head.append(style);
  const browserImport = Array.from(style.sheet!.cssRules).some(rule => rule.type === CSSRule.IMPORT_RULE);
  const scene = document.createElement('div'); document.body.append(scene); let rejected = false;
  try { await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 1, height: 1 }, fontCss: css }); }
  catch (error) { rejected = error instanceof Error && /imported font stylesheet/.test(error.message); }
  finally { scene.remove(); style.remove(); }
  return { browserImport, detected: hasWorkflowCssImport(css), rejected };
}
Object.assign(window, { escapedQuoteImportProbe });

function urlCommentImportProbe() {
  const cases = [String.raw`url(/*)`, String.raw`u\72l(/*)`, String.raw`url(a(/*)`, String.raw`xurl(/*)`, String.raw`url("/*")`].map(prefix => `@junk ${prefix}; @import url(data:text/css,.x%7B%7D);`);
  cases.push('@importé url(data:text/css,.x%7B%7D);', '@import😀 url(data:text/css,.x%7B%7D);');
  return cases.map(css => {
    const style = document.createElement('style'); style.textContent = css; document.head.append(style);
    try { return { browserImport: Array.from(style.sheet!.cssRules).some(rule => rule.type === CSSRule.IMPORT_RULE), detected: hasWorkflowCssImport(css) }; }
    finally { style.remove(); }
  });
}
Object.assign(window, { urlCommentImportProbe });
async function probe() {
  const style = document.createElement('style'); style.textContent = '.pseudo-probe::placeholder {color:rgb(255,0,0);opacity:1;cursor:url(https://example.invalid/placeholder.cur),auto} .pseudo-list li::marker{color:rgb(255,0,0)}'; document.head.append(style);
  const scene = document.createElement('div'); scene.style.cssText='position:relative;width:300px;height:100px;background:white';
  const input = document.createElement('input'); input.className='pseudo-probe'; input.placeholder='MMMMMMMM'; input.style.cssText='position:absolute;left:0;top:0;width:200px;height:45px;font: bold 30px Arial;color:black;background:white;border:0'; scene.append(input);
  const list = document.createElement('ul'); list.className='pseudo-list'; list.style.cssText='position:absolute;left:0;top:50px;font:30px Arial;list-style:none'; list.innerHTML='<li>item</li>'; scene.append(list); document.body.append(scene);
  let mutations=0; const observer=new MutationObserver(records=>{mutations+=records.length}); observer.observe(scene,{subtree:true,attributes:true,childList:true,characterData:true});
  const resources:string[]=[];const embed=async (url:string) => { resources.push(url);const c=document.createElement('canvas');c.width=c.height=1;return c.toDataURL('image/png'); };
  const snapshot=await captureWorkflowScene(scene,{resolveImage:embed,bounds:{x:0,y:0,width:300,height:100},measureClone:{width:300,height:100,selectors:['input','ul']}});
  const png=await exportWorkflowPng({nodes:[{id:'a',label:'',x:0,y:0,width:300,height:100}],edges:[],sceneSvg:snapshot.sceneSvg,extraBounds:snapshot.extraBounds,theme:{background:'white',nodeFill:'',nodeBorder:'',nodeText:'',edge:'',font:''}},{scale:1,rasterize:createBrowserPngRasterizer(document)});
  const image=await createImageBitmap(png);const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const ctx=canvas.getContext('2d')!;ctx.drawImage(image,0,0);
  const px=ctx.getImageData(0,0,canvas.width,canvas.height).data;let red=0,top=0,bottom=0;for(let i=0;i<px.length;i+=4)if(px[i]!>180&&px[i+1]!<80&&px[i+2]!<80){red++; if(Math.floor(i/4/canvas.width)<50) top++; else bottom++;}
  const requested = [getComputedStyle(input,'::placeholder').color,getComputedStyle(list.querySelector('li')!,'::marker').color];
  mutations+=observer.takeRecords().length; observer.disconnect();
  let began!:()=>void; const started=new Promise<void>(resolve=>{began=resolve}); const controller=new AbortController();
  const pending=captureWorkflowScene(scene,{signal:controller.signal,resolveImage:async()=>{began();return new Promise<string>(()=>{});},bounds:{x:0,y:0,width:300,height:100},measureClone:{width:300,height:100,selectors:['input','ul']}});
  await started; controller.abort(); let aborted=false; try { await pending; } catch { aborted=true; }
  const remainingFrames=document.querySelectorAll('iframe').length;
  list.style.listStylePosition='inside'; list.style.listStyleType='disc'; let insideError=''; try { await captureWorkflowScene(scene,{resolveImage:embed,bounds:{x:0,y:0,width:300,height:100},measureClone:{width:300,height:100,selectors:['input','ul']}}); } catch (error) { insideError=error instanceof Error?error.message:String(error); }
  list.style.listStylePosition='outside'; list.style.listStyleType='none'; const noMarker = await captureWorkflowScene(scene,{resolveImage:embed,bounds:{x:0,y:0,width:300,height:100},measureClone:{width:300,height:100,selectors:['input','ul']}});
  list.style.listStyleType='disc'; let outsideError=''; try { await captureWorkflowScene(scene,{resolveImage:embed,bounds:{x:0,y:0,width:300,height:100},measureClone:{width:300,height:100,selectors:['input','ul']}}); } catch (error) { outsideError=error instanceof Error?error.message:String(error); }
  scene.remove();style.remove();return {exported:{red,top,bottom},requested,mutations,outsideError,noMarker:!!noMarker.sceneSvg,resources,aborted,remainingFrames,insideError};
}
Object.assign(window,{pseudoProbe:probe});

async function probeCanvas() {
  const { createWorkflowCanvas, createWorkflowRendererRegistry } = await import('../../../packages/graphkit/src/index.js');
  const style=document.createElement('style');style.textContent='.probe-inner::placeholder{color:rgb(0,0,255);opacity:1}.probe-list li::marker{color:rgb(255,0,0)}';document.head.append(style);
  const host=document.createElement('div'); host.style.cssText='position:relative;width:600px;height:400px';document.body.append(host);
  const registry=createWorkflowRendererRegistry(() => {});
  registry.register('node','custom',container=>{ const input=document.createElement('input'); input.className='probe-inner'; input.placeholder='MMMMMMMM'; input.style.cssText='width:200px;height:45px;font:bold 30px Arial;border:0';container.append(input);const list=document.createElement('ul');list.className='probe-list';list.style.cssText='list-style-position:inside;font:30px Arial';const li=document.createElement('li');li.textContent='item';list.append(li);container.append(list);return {update(){},dispose(){}};});
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'a',type:'custom',position:{x:0,y:0},width:300,height:150}],edges:[]},{renderers:registry,jumps:false});
  try { const scene=host.querySelector('[data-workflow-scene]')!;const before=scene.outerHTML;let mutations=0;const observer=new MutationObserver(records=>{mutations+=records.length});observer.observe(scene,{subtree:true,attributes:true,childList:true,characterData:true});const png=await canvas.exportPng();const bitmap=await createImageBitmap(png);const c=document.createElement('canvas');c.width=bitmap.width;c.height=bitmap.height;const ctx=c.getContext('2d')!;ctx.drawImage(bitmap,0,0);const px=ctx.getImageData(0,0,c.width,c.height).data;let red=0,blue=0;for(let i=0;i<px.length;i+=4){if(px[i]!>180&&px[i+1]!<80&&px[i+2]!<80)red++;if(px[i]!<80&&px[i+1]!<80&&px[i+2]!>180)blue++;}mutations+=observer.takeRecords().length;observer.disconnect();const unchanged=scene.outerHTML===before;const list=scene.querySelector<HTMLElement>('.probe-list')!;list.style.listStylePosition='outside';let resolved=false;await canvas.exportPng({resolveMarkerBounds:(element)=>{resolved=element.localName==='li';return {x:-100,y:-100,width:600,height:500}}});return {red,blue,mutations,unchanged,resolved}; }
  finally {canvas.destroy();host.remove();style.remove();}
}
Object.assign(window,{pseudoProbeCanvas:probeCanvas});


async function probeOverflow() {
  const style=document.createElement('style');style.textContent='.far-marker::marker{color:red}';document.head.append(style);
  const scene=document.createElement('div');scene.style.cssText='position:relative;width:100px;height:50px';const list=document.createElement('ul');list.style.cssText='position:absolute;left:400px;top:0;width:180px;margin:0;padding:0;list-style-position:inside;font:30px Arial';const li=document.createElement('li');li.className='far-marker';li.textContent='far';list.append(li);scene.append(list);document.body.append(scene);
  try { const captured=await captureWorkflowScene(scene,{bounds:{x:0,y:0,width:100,height:50},measureClone:{width:100,height:50,selectors:[]}});const png=await exportWorkflowPng({nodes:[{id:'n',label:'',x:0,y:0,width:100,height:50}],edges:[],sceneSvg:captured.sceneSvg,extraBounds:captured.extraBounds,theme:{background:'white',nodeFill:'',nodeBorder:'',nodeText:'',edge:'',font:''}},{scale:1,rasterize:createBrowserPngRasterizer(document)});const bitmap=await createImageBitmap(png);const c=document.createElement('canvas');c.width=bitmap.width;c.height=bitmap.height;const ctx=c.getContext('2d')!;ctx.drawImage(bitmap,0,0);const px=ctx.getImageData(0,0,c.width,c.height).data;let red=0;for(let i=0;i<px.length;i+=4)if(px[i]!>180&&px[i+1]!<80&&px[i+2]!<80)red++;return { bounds:captured.extraBounds[0],width:li.getBoundingClientRect().width,red }; }
  finally { scene.remove();style.remove(); }
}
Object.assign(window,{pseudoProbeOverflow:probeOverflow});

async function outsideBoundsProbe() {
  const style=document.createElement('style'); style.textContent='.outside-bound::marker{color:red}'; document.head.append(style);
  const scene=document.createElement('div'); scene.style.cssText='position:relative;width:100px;height:80px';
  const list=document.createElement('ul'); list.style.cssText='position:absolute;left:0;top:0;margin:0;padding:0;list-style-position:outside;font:30px Arial';
  const li=document.createElement('li');li.className='outside-bound';li.textContent='item';list.append(li);scene.append(list);document.body.append(scene);
  const base={bounds:{x:0,y:0,width:100,height:80},measureClone:{width:100,height:80,selectors:[]}};
  try {
    let missing='';try{await captureWorkflowScene(scene,base)}catch(error){missing=String(error)}
    let invalid='';try{await captureWorkflowScene(scene,{...base,resolveMarkerBounds:()=>({x:NaN,y:0,width:10,height:10})})}catch(error){invalid=String(error)}
    let resolveCalled=false;const captured=await captureWorkflowScene(scene,{...base,resolveMarkerBounds:(element)=>{resolveCalled=element===li;return {x:-30,y:0,width:30,height:50}}});
    const png=await exportWorkflowPng({nodes:[{id:'n',label:'',x:0,y:0,width:100,height:80}],edges:[],sceneSvg:captured.sceneSvg,extraBounds:captured.extraBounds,theme:{background:'white',nodeFill:'',nodeBorder:'',nodeText:'',edge:'',font:''}},{scale:1,rasterize:createBrowserPngRasterizer(document)});
    const bitmap=await createImageBitmap(png);const c=document.createElement('canvas');c.width=bitmap.width;c.height=bitmap.height;const ctx=c.getContext('2d')!;ctx.drawImage(bitmap,0,0);const px=ctx.getImageData(0,0,c.width,c.height).data;let red=0;for(let y=0;y<c.height;y++)for(let x=0;x<54;x++){const i=(y*c.width+x)*4;if(px[i]!>180&&px[i+1]!<80&&px[i+2]!<80)red++;}
    const clip=document.createElement('div');clip.style.cssText='position:absolute;inset:0;overflow:hidden';scene.append(clip);clip.append(list);
    const clipped=await captureWorkflowScene(scene,{...base,resolveMarkerBounds:()=>({x:-30,y:0,width:30,height:50})});const clippedPng=await exportWorkflowPng({nodes:[{id:'n',label:'',x:0,y:0,width:100,height:80}],edges:[],sceneSvg:clipped.sceneSvg,extraBounds:clipped.extraBounds,theme:{background:'white',nodeFill:'',nodeBorder:'',nodeText:'',edge:'',font:''}},{scale:1,rasterize:createBrowserPngRasterizer(document)});const clippedBitmap=await createImageBitmap(clippedPng);ctx.clearRect(0,0,c.width,c.height);ctx.drawImage(clippedBitmap,0,0);const clippedPixels=ctx.getImageData(0,0,c.width,c.height).data;let clippedRed=0;for(let i=0;i<clippedPixels.length;i+=4)if(clippedPixels[i]!>180&&clippedPixels[i+1]!<80&&clippedPixels[i+2]!<80)clippedRed++;
    let started!:()=>void;const began=new Promise<void>(r=>started=r);const controller=new AbortController();const pending=captureWorkflowScene(scene,{...base,signal:controller.signal,resolveMarkerBounds:()=>{started();return new Promise<never>(()=>{})}});await began;controller.abort();let aborted=false;try{await pending}catch{aborted=true}
    return {missing,invalid,resolveCalled,bounds:captured.extraBounds[0],red,clippedRed,aborted,frames:document.querySelectorAll('iframe').length};
  } finally {scene.remove();style.remove()}
}
Object.assign(window,{outsideBoundsProbe});

async function clippedOutsideProbe() {
  const style = document.createElement('style'); style.textContent = '.auto-outside::marker{color:red}'; document.head.append(style);
  const scene = document.createElement('div'); scene.style.cssText = 'position:relative;width:100px;height:80px';
  const clip = document.createElement('div'); clip.style.cssText = 'position:absolute;left:250px;top:0;width:80px;height:50px;overflow:hidden';
  const list = document.createElement('ul'); list.style.cssText = 'margin:0;padding:0 0 0 30px;list-style-position:outside;font:30px Arial';
  const li = document.createElement('li'); li.className = 'auto-outside'; li.textContent = 'item'; list.append(li); clip.append(list); scene.append(clip); document.body.append(scene);
  const base = {bounds:{x:0,y:0,width:100,height:80},measureClone:{width:100,height:80,selectors:[]}};
  const render = async (resolveMarkerBounds?: () => {x:number;y:number;width:number;height:number}) => {
    const captured = await captureWorkflowScene(scene,{...base,resolveMarkerBounds});
    const png = await exportWorkflowPng({nodes:[{id:'n',label:'',x:0,y:0,width:100,height:80}],edges:[],sceneSvg:captured.sceneSvg,extraBounds:captured.extraBounds,theme:{background:'white',nodeFill:'',nodeBorder:'',nodeText:'',edge:'',font:''}},{scale:1,rasterize:createBrowserPngRasterizer(document)});
    const image = await createImageBitmap(png); const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height; const ctx = canvas.getContext('2d')!; ctx.drawImage(image,0,0);
    return {bounds:captured.extraBounds[0], width:image.width, height:image.height, pixels:Array.from(ctx.getImageData(0,0,image.width,image.height).data)};
  };
  try {
    const automatic = await render(); const explicit = await render(() => ({x:250,y:0,width:80,height:50}));
    let red = 0; for (let i=0;i<automatic.pixels.length;i+=4) if (automatic.pixels[i]!>180 && automatic.pixels[i+1]!<80 && automatic.pixels[i+2]!<80) red++;
    let differences = 0; for (let i=0;i<automatic.pixels.length;i++) if (automatic.pixels[i] !== explicit.pixels[i]) differences++;
    list.style.paddingLeft = '0'; const clipped = await render(() => ({x:200,y:0,width:150,height:50})); let escaped = 0;
    for (let y=0;y<clipped.height;y++) for (let x=0;x<274;x++) { const i=(y*clipped.width+x)*4; if (clipped.pixels[i]!>180 && clipped.pixels[i+1]!<80 && clipped.pixels[i+2]!<80) escaped++; }
    list.style.position = 'absolute'; let positioned = ''; try { await render(); } catch (error) { positioned = String(error); }
    list.style.position = ''; clip.style.transform = 'translateX(1px)'; let transformed = ''; try { await render(); } catch (error) { transformed = String(error); }
    return {bounds:automatic.bounds,red,differences,escaped,positioned,transformed,frames:document.querySelectorAll('iframe').length};
  } finally { scene.remove(); style.remove(); }
}
Object.assign(window,{clippedOutsideProbe});

async function emptyCanvasProbe() {
  const scene = document.createElement('div'); scene.style.cssText = 'position:relative;width:210px;height:80px;background:white';
  const empty = document.createElement('canvas'); empty.width = 0; empty.height = 0; empty.style.cssText = 'position:absolute;left:10px;top:10px;width:40px;height:40px'; scene.append(empty); document.body.append(scene);
  const zeroWidth = document.createElement('canvas'); zeroWidth.width = 0; zeroWidth.height = 20; zeroWidth.style.cssText = 'position:absolute;left:60px;top:10px;width:40px;height:40px'; scene.append(zeroWidth);
  const zeroHeight = document.createElement('canvas'); zeroHeight.width = 20; zeroHeight.height = 0; zeroHeight.style.cssText = 'position:absolute;left:110px;top:10px;width:40px;height:40px'; scene.append(zeroHeight);
  const painted = document.createElement('canvas'); painted.width = painted.height = 20; painted.style.cssText = 'position:absolute;left:160px;top:10px;width:40px;height:40px'; painted.getContext('2d')!.fillRect(0,0,20,20); scene.append(painted);
  try {
    const captured = await captureWorkflowScene(scene,{bounds:{x:0,y:0,width:210,height:80},measureClone:{width:210,height:80,selectors:[]}});
    const png = await exportWorkflowPng({nodes:[{id:'n',label:'',x:0,y:0,width:210,height:80}],edges:[],sceneSvg:captured.sceneSvg,extraBounds:captured.extraBounds,theme:{background:'white',nodeFill:'',nodeBorder:'',nodeText:'',edge:'',font:''}},{scale:1,rasterize:createBrowserPngRasterizer(document)});
    const image = await createImageBitmap(png); const surface = document.createElement('canvas'); surface.width=image.width; surface.height=image.height; const ctx=surface.getContext('2d')!; ctx.drawImage(image,0,0);
    return {pixels:[54,104,154,204].map(x=>Array.from(ctx.getImageData(x,54,1,1).data)),dimensions:[empty,zeroWidth,zeroHeight,painted].map(canvas=>[canvas.width,canvas.height])};
  } finally { scene.remove(); }
}
Object.assign(window,{emptyCanvasProbe});
