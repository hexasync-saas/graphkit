import { captureWorkflowScene } from '../src/scene-snapshot.js';
import { createBrowserPngRasterizer } from '../src/export-png.js';
const result = document.querySelector<HTMLElement>('#result')!;
void (async () => {
  const scene = document.createElement('div'); scene.className = 'image-pseudo'; Object.assign(scene.style, { width:'12px', height:'12px', fontSize:'0' }); document.body.append(scene);
  const style = document.createElement('style'); style.textContent = '.image-pseudo::before{content:url("/logo.png");display:inline-block;width:12px;height:12px}'; document.head.append(style);
  const calls: string[] = [];
  try {
    const image = new Image(); image.src = '/logo.png'; await image.decode();
    const capture = await captureWorkflowScene(scene, { bounds:{x:0,y:0,width:12,height:12}, measureClone:{width:12,height:12,selectors:[]}, resolveImage: async url => { calls.push(url); const response = await fetch(url); const bytes = new Uint8Array(await response.arrayBuffer()); return `data:image/png;base64,${btoa(String.fromCharCode(...bytes))}`; } });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12">${capture.sceneSvg}</svg>`; const blob = await createBrowserPngRasterizer(document)(svg,12,12); const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 12; const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image,0,0,12,12); const expected = ctx.getImageData(0,0,12,12).data; ctx.clearRect(0,0,12,12); ctx.drawImage(bitmap,0,0); const actual = ctx.getImageData(0,0,12,12).data;
    let different=0; for(let i=0;i<expected.length;i+=4) if(expected[i]!==actual[i]||expected[i+1]!==actual[i+1]||expected[i+2]!==actual[i+2]||expected[i+3]!==actual[i+3]) different++;
    bitmap.close();
    const failed = await captureWorkflowScene(scene, { bounds:{x:0,y:0,width:12,height:12}, measureClone:{width:12,height:12,selectors:[]}, resolveImage: async () => 'https://example.test/not-embedded.png' }).then(() => false, () => true);
    style.textContent = '.image-pseudo::after{content:url("/logo.png");display:inline-block;width:12px;height:12px}';
    const after = await captureWorkflowScene(scene, { bounds:{x:0,y:0,width:12,height:12}, measureClone:{width:12,height:12,selectors:[]}, resolveImage: async url => { const response=await fetch(url); const bytes=new Uint8Array(await response.arrayBuffer()); return `data:image/png;base64,${btoa(String.fromCharCode(...bytes))}`; } });
    style.textContent = '.image-pseudo::before{content:url("/logo.png") "Hello";position:absolute;left:10px;width:12px;height:12px;white-space:nowrap;font:16px sans-serif}';
    const mixedImageFirstRejected = await captureWorkflowScene(scene, { bounds:{x:0,y:0,width:12,height:12}, measureClone:{width:12,height:12,selectors:[]}, resolveImage: async url => { const response=await fetch(url); const bytes=new Uint8Array(await response.arrayBuffer()); return `data:image/png;base64,${btoa(String.fromCharCode(...bytes))}`; } }).then(() => false, error => /generated content/.test(String(error)));
    style.textContent = '.image-pseudo::before{content:"Hello" url("/logo.png");position:absolute;left:10px;width:12px;height:12px;white-space:nowrap;font:16px sans-serif}';
    const mixedTextFirstRejected = await captureWorkflowScene(scene, { bounds:{x:0,y:0,width:12,height:12}, measureClone:{width:12,height:12,selectors:[]}, resolveImage: async url => { const response=await fetch(url); const bytes=new Uint8Array(await response.arrayBuffer()); return `data:image/png;base64,${btoa(String.fromCharCode(...bytes))}`; } }).then(() => false, error => /generated content/.test(String(error)));
    style.textContent = '.image-pseudo::before{content:url("/logo.png");display:inline-block;width:12px;height:12px}';
    const frames = document.querySelectorAll('iframe').length; const controller = new AbortController(); const reason = new Error('cancel generated image'); let started = false;
    const pending = captureWorkflowScene(scene, { bounds:{x:0,y:0,width:12,height:12}, measureClone:{width:12,height:12,selectors:[]}, signal:controller.signal, resolveImage: () => { started = true; return new Promise<string>(() => {}); } });
    while (!started) await new Promise(resolve => setTimeout(resolve, 0)); controller.abort(reason);
    const cancelled = await pending.then(() => false, error => error === reason); const cleaned = document.querySelectorAll('iframe').length === frames;
    result.textContent=JSON.stringify({different,calls,failed,cancelled,cleaned,mixedImageFirstRejected,mixedTextFirstRejected,afterEmbedded:after.sceneSvg.includes('data:image/png;base64,') && !after.sceneSvg.includes('/logo.png'),hasExternal:capture.sceneSvg.includes('/logo.png'),hasData:capture.sceneSvg.includes('data:image/png;base64,')});
  } finally { scene.remove(); style.remove(); }
})().catch(error => { result.textContent=`error ${error.stack ?? error}`; });
