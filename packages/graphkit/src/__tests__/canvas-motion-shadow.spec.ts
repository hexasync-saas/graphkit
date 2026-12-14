// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
import { createWorkflowZoomMenu } from '../zoom-menu.js';
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();document.body.classList.remove('bh-motion-reduced');document.body.replaceChildren();});
it.each(['open','closed'] as const)('uses page reduced-motion in %s shadow and prevents an unsafe override', async mode=>{
  const host=document.createElement('div');document.body.append(host);document.body.classList.add('bh-motion-reduced');const shadow=host.attachShadow({mode});const mount=document.createElement('div');shadow.append(mount);
  const raf=vi.spyOn(window,'requestAnimationFrame').mockImplementation(()=>99);vi.spyOn(window,'cancelAnimationFrame').mockImplementation(()=>{});const canvas=createWorkflowCanvas(mount,{nodes:[],edges:[]},{jumps:false});
  try {const root=mount.querySelector<HTMLElement>('.graphkit-canvas')!;expect(root.hasAttribute('data-workflow-reduced-motion')).toBe(true);raf.mockClear();
    expect(await canvas.animateViewport({x:100,y:0,zoom:1},{duration:200,interpolate:(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:0,zoom:1})})).toBe('committed');expect(raf).not.toHaveBeenCalled();
    expect(await canvas.animateViewport({x:200,y:0,zoom:1},{duration:200,reducedMotion:false,interpolate:(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:0,zoom:1})})).toBe('committed');expect(raf).not.toHaveBeenCalled();
    document.body.classList.remove('bh-motion-reduced');const pending=canvas.animateViewport({x:300,y:0,zoom:1},{duration:200,reducedMotion:false,interpolate:(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:0,zoom:1})});expect(raf).toHaveBeenCalled();canvas.destroy();expect(await pending).toBe('cancelled');
  } finally {canvas.destroy();host.remove();}
});
it('standalone zoom menu checks page motion policy even with explicit false', () => {
  document.body.classList.add('bh-motion-reduced');const outer=document.createElement('div');document.body.append(outer);const tree=outer.attachShadow({mode:'closed'});const host=document.createElement('div');tree.append(host);const zoom=vi.fn();
  const config={zoom:1,minZoom:.5,maxZoom:2,onZoomTo:zoom,onFit:vi.fn(),onError:vi.fn()};const menu=createWorkflowZoomMenu(host,config);
  try {host.querySelector<HTMLButtonElement>('[aria-haspopup=menu]')!.click();host.querySelectorAll<HTMLButtonElement>('[role=menuitem]')[0]!.click();expect(zoom).toHaveBeenLastCalledWith(.5,{duration:0});
    menu.update({...config,reducedMotion:false});host.querySelector<HTMLButtonElement>('[aria-haspopup=menu]')!.click();host.querySelectorAll<HTMLButtonElement>('[role=menuitem]')[0]!.click();expect(zoom).toHaveBeenLastCalledWith(.5,{duration:0});document.body.classList.remove('bh-motion-reduced');host.querySelector<HTMLButtonElement>('[aria-haspopup=menu]')!.click();host.querySelectorAll<HTMLButtonElement>('[role=menuitem]')[0]!.click();expect(zoom).toHaveBeenLastCalledWith(.5,{duration:200});
  } finally {menu.destroy();outer.remove();}
});

it('honors system reduce despite explicit false and preserves controlled proposals', async () => {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches:true,addEventListener(){},removeEventListener(){} })));
  const host=document.createElement('div');document.body.append(host);const raf=vi.spyOn(window,'requestAnimationFrame').mockImplementation(()=>91);vi.spyOn(window,'cancelAnimationFrame').mockImplementation(()=>{});
  const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]},{jumps:false,navigation:{controlled:true}});raf.mockClear();
  try {
    const before=canvas.getViewport();const outcome=await canvas.animateViewport({x:100,y:0,zoom:1},{duration:200,reducedMotion:false,interpolate:(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:0,zoom:1})});
    expect(outcome).toBe('proposed');expect(canvas.getViewport()).toEqual(before);expect(raf).not.toHaveBeenCalled();
  } finally {canvas.destroy();host.remove();vi.unstubAllGlobals();}
});

it('refreshes after an asynchronous move into a previously unknown closed shadow root', async () => {
  const first=document.createElement('div'), second=document.createElement('div');second.className='bh-motion-reduced';document.body.append(first,second);
  const original=first.attachShadow({mode:'closed'}), destination=second.attachShadow({mode:'closed'});const mount=document.createElement('div');original.append(mount);
  const canvas=createWorkflowCanvas(mount,{nodes:[],edges:[]},{jumps:false});const root=mount.querySelector<HTMLElement>('.graphkit-canvas')!;
  try {
    mount.remove();await Promise.resolve();await Promise.resolve();destination.append(mount);canvas.refreshMotionContext();
    expect(root.hasAttribute('data-workflow-reduced-motion')).toBe(true);expect(canvas.isReducedMotion()).toBe(true);
  } finally {canvas.destroy();first.remove();second.remove();}
});

it('finishes an active viewport transition when page reduced-motion is enabled', async () => {
  const outer=document.createElement('div');document.body.append(outer);const tree=outer.attachShadow({mode:'closed'});const mount=document.createElement('div');tree.append(mount);
  const raf=vi.spyOn(window,'requestAnimationFrame').mockImplementation(()=>42);const cancel=vi.spyOn(window,'cancelAnimationFrame').mockImplementation(()=>{});
  const canvas=createWorkflowCanvas(mount,{nodes:[],edges:[]},{jumps:false});raf.mockClear();cancel.mockClear();
  try {
    const pending=canvas.animateViewport({x:120,y:0,zoom:1},{duration:500,interpolate:(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:0,zoom:1})});expect(raf).toHaveBeenCalled();
    document.body.classList.add('bh-motion-reduced');await Promise.resolve();await Promise.resolve();
    expect(await pending).toBe('committed');expect(canvas.getViewport().x).toBe(120);expect(cancel).toHaveBeenCalledWith(42);
  } finally {canvas.destroy();outer.remove();}
});
it('finishes a controlled transition as a proposal when reduced motion becomes active', async () => {
  const host=document.createElement('div');document.body.append(host);vi.spyOn(window,'requestAnimationFrame').mockImplementation(()=>24);vi.spyOn(window,'cancelAnimationFrame').mockImplementation(()=>{});
  const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]},{jumps:false,navigation:{controlled:true}});const before=canvas.getViewport();
  try {const pending=canvas.animateViewport({x:120,y:0,zoom:1},{duration:500,interpolate:(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:0,zoom:1})});document.body.classList.add('bh-motion-reduced');await Promise.resolve();await Promise.resolve();expect(await pending).toBe('proposed');expect(canvas.getViewport()).toEqual(before);}
  finally {canvas.destroy();host.remove();}
});

it('finishes active motion on a system preference change and removes its listener', async () => {
  let change: EventListener | undefined;const media={matches:false,addEventListener:vi.fn((_name:string,listener:EventListener)=>{change=listener;}),removeEventListener:vi.fn((_name:string,listener:EventListener)=>{if(change===listener)change=undefined;})};
  const coarse = { matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() };
  vi.stubGlobal('matchMedia', vi.fn((query: string) => query === '(prefers-reduced-motion: reduce)' ? media : coarse));const host=document.createElement('div');document.body.append(host);vi.spyOn(window,'requestAnimationFrame').mockImplementation(()=>41);vi.spyOn(window,'cancelAnimationFrame').mockImplementation(()=>{});
  const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]},{jumps:false});
  try {const pending=canvas.animateViewport({x:80,y:0,zoom:1},{duration:500,interpolate:(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:0,zoom:1})});media.matches=true;change!(new Event('change'));await Promise.resolve();expect(await pending).toBe('committed');expect(canvas.getViewport().x).toBe(80);}
  finally {canvas.destroy();host.remove();expect(media.removeEventListener).toHaveBeenCalledOnce();vi.unstubAllGlobals();}
});

it('notifies subscribers of preference changes and stops after reentrant destruction', async () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]},{jumps:false});const first=vi.fn(()=>canvas.destroy());const second=vi.fn();
  canvas.onReducedMotionChange(first);canvas.onReducedMotionChange(second);document.body.classList.add('bh-motion-reduced');await Promise.resolve();await Promise.resolve();
  expect(first).toHaveBeenCalledWith(true);expect(second).not.toHaveBeenCalled();host.remove();
});

it('does not deliver a stale motion preference to later listeners after a reentrant class change', async () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]},{jumps:false});const seen:boolean[]=[];
  canvas.onReducedMotionChange(reduced=>{if(reduced)document.body.classList.remove('bh-motion-reduced');});canvas.onReducedMotionChange(reduced=>seen.push(reduced));
  try {document.body.classList.add('bh-motion-reduced');for(let i=0;i<6;i++)await Promise.resolve();expect(seen).toEqual([false]);}
  finally {canvas.destroy();host.remove();}
});

it('updates a second canvas even when the first canvas diagnostic listener throws', async () => {
  const a=document.createElement('div'),b=document.createElement('div');document.body.append(a,b);const first=createWorkflowCanvas(a,{nodes:[],edges:[]},{jumps:false});const second=createWorkflowCanvas(b,{nodes:[],edges:[]},{jumps:false});
  const diagnostic=new Error('diagnostic failed');first.onReducedMotionChange(()=>{throw new Error('listener failed');});first.on('error',()=>{throw diagnostic;});
  try {
    document.body.classList.add('bh-motion-reduced');expect(()=>first.refreshMotionContext()).toThrow(diagnostic);
    expect(b.querySelector('.graphkit-canvas')!.hasAttribute('data-workflow-reduced-motion')).toBe(true);
    first.destroy();document.body.classList.remove('bh-motion-reduced');await Promise.resolve();await Promise.resolve();expect(b.querySelector('.graphkit-canvas')!.hasAttribute('data-workflow-reduced-motion')).toBe(false);
  } finally {first.destroy();second.destroy();a.remove();b.remove();document.body.classList.remove('bh-motion-reduced');}
});
