const style=document.createElement('style'); style.textContent='.marker li::marker{color:red}.marker ul li::marker{color:blue}'; document.head.append(style);
const host=document.querySelector<HTMLElement>('#canvas')!;const list=document.createElement('ul');list.className='marker';list.style.cssText='margin:0;padding:0;width:200px;list-style-position:inside;font:30px Arial';const li=document.createElement('li');li.textContent='item';list.append(li);host.append(list);
Object.assign(window,{markerPrototype:()=>{const range=document.createRange();range.selectNodeContents(li.firstChild!);const before=range.getBoundingClientRect().toJSON();const actual=getComputedStyle(li,'::marker');const span=document.createElement('span');for(const key of ['color','font-family','font-size','font-weight','font-style','line-height','-webkit-text-fill-color'])span.style.setProperty(key,actual.getPropertyValue(key));span.textContent='• ';li.style.listStyleType='none';li.prepend(span);const after=range.getBoundingClientRect().toJSON();return {before,after,markerFont:actual.font,markerContent:actual.content};}});
async function markerSvg() {
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80"><foreignObject width="200" height="80"><div xmlns="http://www.w3.org/1999/xhtml"><style>li::marker{color:red}</style><ul style="padding:0;margin:0;list-style-position:inside;font:30px Arial"><li>item</li></ul></div></foreignObject></svg>`;
  const {createBrowserPngRasterizer}=await import('../../../packages/graphkit/src/export-png.js');const blob=await createBrowserPngRasterizer(document)(svg,200,80);const bmp=await createImageBitmap(blob);const c=document.createElement('canvas');c.width=200;c.height=80;const ctx=c.getContext('2d')!;ctx.drawImage(bmp,0,0);const d=ctx.getImageData(0,0,200,80).data;let red=0;for(let i=0;i<d.length;i+=4)if(d[i]!>180&&d[i+1]!<80&&d[i+2]!<80&&d[i+3]!>0)red++;return red;
}
Object.assign(window,{markerSvg});
async function markerReduction(sourcePng:string, exhaustive=false) {
  const src=new Image();src.src=`data:image/png;base64,${sourcePng}`;await src.decode();const sourceCanvas=document.createElement('canvas');sourceCanvas.width=200;sourceCanvas.height=80;const sourceContext=sourceCanvas.getContext('2d')!;sourceContext.drawImage(src,0,0);const expected=sourceContext.getImageData(0,0,200,80).data;
  const {captureWorkflowScene}=await import('../../../packages/graphkit/src/scene-snapshot.js');const {exportWorkflowPng,createBrowserPngRasterizer}=await import('../../../packages/graphkit/src/export-png.js');
  const captured=await captureWorkflowScene(host,{bounds:{x:0,y:0,width:200,height:80},measureClone:{width:200,height:80,selectors:[]}});
  const render=async (variant:string) => {const doc=new DOMParser().parseFromString(captured.sceneSvg,'image/svg+xml');const li=doc.querySelector('li')!,ul=doc.querySelector('ul')!;
    if(variant.includes('li'))li.removeAttribute('style');if(variant.includes('ul'))ul.removeAttribute('style');
    if(variant.includes('all'))for(const el of doc.querySelectorAll('ul,li'))el.removeAttribute('style');
    if(variant.includes('root'))doc.querySelector('main')?.removeAttribute('style');
    if(variant === 'fill' || variant === 'fill-clean') for(const el of doc.querySelectorAll('main,ul,li'))(el as unknown as HTMLElement).style.removeProperty('-webkit-text-fill-color');
    if(variant === 'current') for(const el of doc.querySelectorAll('main,ul,li')) { const st=(el as unknown as HTMLElement).style; if(st.getPropertyValue('-webkit-text-fill-color')===st.color)st.setProperty('-webkit-text-fill-color','currentcolor'); }
    if(variant === 'fillcond') for(const el of doc.querySelectorAll('main,ul,li')) { const st=(el as unknown as HTMLElement).style; if(st.getPropertyValue('-webkit-text-fill-color')===st.color)st.removeProperty('-webkit-text-fill-color'); }
    if(variant.includes('clean'))doc.querySelectorAll('style').forEach(el=>el.remove());

    const sceneSvg=new XMLSerializer().serializeToString(doc);const blob=await exportWorkflowPng({nodes:[{id:'n',label:'',x:0,y:0,width:200,height:80}],edges:[],sceneSvg,extraBounds:captured.extraBounds,theme:{background:'white',nodeFill:'',nodeBorder:'',nodeText:'',edge:'',font:''}},{scale:1,rasterize:createBrowserPngRasterizer(document)});const bmp=await createImageBitmap(blob);const c=document.createElement('canvas');c.width=bmp.width;c.height=bmp.height;const x=c.getContext('2d')!;x.drawImage(bmp,0,0);const px=x.getImageData(0,0,c.width,c.height).data;let red=0;for(let i=0;i<px.length;i+=4)if(px[i]!>180&&px[i+1]!<80&&px[i+2]!<80)red++;let diff=0;const part=x.getImageData(24,24,200,80).data;for(let i=0;i<part.length;i+=4)if(part[i]!==expected[i]||part[i+1]!==expected[i+1]||part[i+2]!==expected[i+2])diff++;return {red,diff};};
  const variants=exhaustive?['base','li','ul','all','clean','all-clean','root','root-li','root-ul','root-li-clean','root-ul-clean','root-all','root-all-clean','fill','fill-clean','fillcond','current']:['base'];return Object.fromEntries(await Promise.all(variants.map(async v=>[v,await render(v)])));
}
Object.assign(window,{markerReduction});

Object.assign(window,{markerConfigure:(mode:string)=>{host.querySelectorAll('[data-extra]').forEach(e=>e.remove());li.querySelectorAll('[data-nested]').forEach(e=>e.remove());host.style.writingMode=mode==='vertical'?'vertical-rl':'';host.style.setProperty('-webkit-text-fill-color', mode==='explicit' ? 'rgb(0,0,255)' : mode==='equal' ? 'rgb(0,0,0)' : ''); document.body.style.counterReset=mode==='external'?'list-item 12':'';li.style.listStyleType=['square','circle','decimal','decimal-leading-zero','lower-roman','upper-roman','lower-alpha','upper-alpha','external'].includes(mode)?(mode==='external'?'decimal':mode):'disc'; li.style.listStylePosition=mode==='outside'?'outside':'inside';li.style.display=mode==='flow-root'?'flow-root list-item':'';
if(mode==='nested'){const ul=document.createElement('ul');ul.dataset.nested='';ul.style.cssText='list-style-position:inside;padding:0;margin:0;font-size:18px';const n=document.createElement('li');n.textContent='nested';ul.append(n);li.append(ul);}
if(mode==='ordered'){const ol=document.createElement('ol');ol.dataset.extra='';ol.className='marker';ol.setAttribute('start','7');ol.setAttribute('reversed','');ol.style.cssText='position:absolute;left:0;top:45px;list-style-position:inside;padding:0;margin:0;font:20px Arial';const a=document.createElement('li');a.textContent='first';const b=document.createElement('li');b.setAttribute('value','3');b.textContent='second';ol.append(a,b);host.append(ol);}
return {nodeColor:getComputedStyle(li).color,nodeFill:getComputedStyle(li).getPropertyValue('-webkit-text-fill-color'),markerFill:getComputedStyle(li,'::marker').getPropertyValue('-webkit-text-fill-color'),markerColor:getComputedStyle(li,'::marker').color};}});
async function markerUnsupported() {
  const {captureWorkflowScene}=await import('../../../packages/graphkit/src/scene-snapshot.js');const rule=document.createElement('style');rule.textContent='.marker li::marker{content:counter(custom);color:red}';document.head.append(rule);
  try {await captureWorkflowScene(host,{bounds:{x:0,y:0,width:200,height:80},measureClone:{width:200,height:80,selectors:[]}});return '';} catch(error){return error instanceof Error?error.message:String(error);} finally {rule.remove();}
}
Object.assign(window,{markerUnsupported});

async function markerFiltered() {
 const {captureWorkflowScene}=await import('../../../packages/graphkit/src/scene-snapshot.js');const ol=document.createElement('ol');ol.style.listStylePosition='inside';const first=document.createElement('li');first.dataset.remove='';first.textContent='first';const second=document.createElement('li');second.textContent='second';ol.append(first,second);host.append(ol);
 try { await captureWorkflowScene(host,{bounds:{x:0,y:0,width:200,height:80},measureClone:{width:200,height:80,selectors:[]},prepareClone:clone=>clone.querySelector('[data-remove]')?.remove()});return ''; } catch(error){return error instanceof Error?error.message:String(error);} finally{ol.remove();}
}
Object.assign(window,{markerFiltered});
async function markerStroke() {
  const {captureWorkflowScene}=await import('../../../packages/graphkit/src/scene-snapshot.js');const rule=document.createElement('style');rule.textContent='.marker li::marker{-webkit-text-stroke:4px blue}';document.head.append(rule);
  const width=parseFloat(getComputedStyle(li,'::marker').getPropertyValue('-webkit-text-stroke-width')) || 0;
  try {await captureWorkflowScene(host,{bounds:{x:0,y:0,width:200,height:80},measureClone:{width:200,height:80,selectors:[]}});return {width,error:''};} catch(error){return {width,error:error instanceof Error?error.message:String(error)};} finally {rule.remove();}
}
Object.assign(window,{markerStroke});
Object.assign(window,{markerRanges:()=>{li.style.listStylePosition='outside';list.style.paddingLeft='40px';const r1=document.createRange();r1.selectNode(li);const r2=document.createRange();r2.selectNodeContents(li);return {li:li.getBoundingClientRect().toJSON(),node:r1.getBoundingClientRect().toJSON(),contents:r2.getBoundingClientRect().toJSON(),list:list.getBoundingClientRect().toJSON()};}});

async function markerCustomStyle() {const {captureWorkflowScene}=await import('../../../packages/graphkit/src/scene-snapshot.js');const rule=document.createElement('style');rule.textContent='@counter-style custom-flow {system:cyclic;symbols: X;suffix:" "}.marker li{list-style-type:custom-flow!important}';document.head.append(rule);try{await captureWorkflowScene(host,{bounds:{x:0,y:0,width:200,height:80},measureClone:{width:200,height:80,selectors:[]}});return '';}catch(error){return error instanceof Error?error.message:String(error);}finally{rule.remove();}}
Object.assign(window,{markerCustomStyle});
