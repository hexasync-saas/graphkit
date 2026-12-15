// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowNativeEdgeHitLayer } from '../../test/prototypes/native-edge-hit-layer.js';
const ns='http://www.w3.org/2000/svg';
const edge={id:'e',geometry:{start:{x:0,y:20},segments:[{type:'Q' as const,control:{x:50,y:-20},to:{x:100,y:20}}]},strokeWidth:16,zIndex:3,raisedZIndex:100,fallbackZIndex:2};
function setup(){const scene=document.createElement('div');document.body.append(scene);const svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');path.setAttribute('d','M0 20 Q50 -20 100 20');path.setAttribute('tabindex','0');svg.append(path);scene.append(svg);return {scene,svg,path};}
it('adopts the original path, updates exact clips and restores ownership without replacing listeners', () => {
  const {scene,svg,path}=setup(); const click=vi.fn();path.addEventListener('click',click);const layer=createWorkflowNativeEdgeHitLayer(scene);
  layer.mount(path,edge);const raised=scene.querySelector<SVGSVGElement>('[data-workflow-native-edge-hit-layer=e]')!;expect(raised.style.zIndex).toBe('100');
  layer.setBlockers([{id:'node',zIndex:3,bounds:{x:20,y:0,width:10,height:20},hit:{type:'rect'}},{id:'lower',zIndex:2,bounds:{x:20,y:0,width:10,height:20},hit:{type:'rect'}}]);
  expect(raised.querySelectorAll('clipPath')).toHaveLength(1);expect(path.parentElement?.getAttribute('clip-path')).toContain('workflow-native-hit-');path.dispatchEvent(new MouseEvent('click'));expect(click).toHaveBeenCalledOnce();
  const before=path.parentElement;layer.setBlockers([{id:'unknown',zIndex:4,bounds:{x:20,y:0,width:10,height:20},hit:{type:'unresolved',reason:'custom shape'}}]);
  expect(raised.style.zIndex).toBe('2');expect(path.parentElement).toBe(before);expect(path.parentElement?.hasAttribute('clip-path')).toBe(false);expect(layer.getUnresolvedEdges()).toEqual([{edgeId:'e',reasons:['unknown: custom shape']}]);
  layer.setBlockers([]);expect(raised.style.zIndex).toBe('100');expect(layer.getUnresolvedEdges()).toEqual([]);
  expect(layer.remove('e')).toBe(true);expect(path.parentNode).toBe(svg);expect(scene.querySelector('[data-workflow-native-edge-hit-layer]')).toBeNull();layer.destroy();scene.remove();
});
it('isolates instances, rejects invalid updates atomically and cleans up on destruction', () => {
  const a=setup(),b=setup();const first=createWorkflowNativeEdgeHitLayer(a.scene),second=createWorkflowNativeEdgeHitLayer(b.scene);
  first.mount(a.path,edge);second.mount(b.path,edge);
  const blocker={id:'x',zIndex:4,bounds:{x:20,y:0,width:10,height:20},hit:{type:'rect' as const}};first.setBlockers([blocker]);second.setBlockers([blocker]);
  const aClip=a.path.parentElement!.getAttribute('clip-path'),bClip=b.path.parentElement!.getAttribute('clip-path');expect(aClip).not.toBe(bClip);
  expect(()=>first.setBlockers([blocker,blocker])).toThrow();expect(a.path.parentElement!.getAttribute('clip-path')).toBe(aClip);
  first.destroy();expect(a.path.parentNode).toBe(a.svg);expect(b.path.closest('[data-workflow-native-edge-hit-layer]')).not.toBeNull();
  second.destroy();expect(b.path.parentNode).toBe(b.svg);a.scene.remove();b.scene.remove();
});

it('does not leak or report success if focus-driven callbacks dispose during adoption', () => {
  const {scene,svg,path}=setup();const fallback=document.createElement('button');document.body.append(fallback);
  let layer:ReturnType<typeof createWorkflowNativeEdgeHitLayer>;layer=createWorkflowNativeEdgeHitLayer(scene,{focusFallback:()=>{layer.destroy();return fallback;}});
  const descriptor=Object.getOwnPropertyDescriptor(document,'activeElement');Object.defineProperty(document,'activeElement',{configurable:true,get:()=>path});
  try {expect(()=>layer.mount(path,{...edge,visible:false})).toThrow(/changed during mount/);expect(path.parentNode).toBe(svg);expect(scene.querySelector('[data-workflow-native-edge-hit-layer]')).toBeNull();}
  finally {if(descriptor)Object.defineProperty(document,'activeElement',descriptor);else Reflect.deleteProperty(document,'activeElement');scene.remove();fallback.remove();}
});

it('restores DOM ownership even if releasing native pointer capture fails', () => {
  const {scene,svg,path}=setup();path.addEventListener('pointerdown',event=>event.stopImmediatePropagation());const layer=createWorkflowNativeEdgeHitLayer(scene);layer.mount(path,edge);
  const event=new MouseEvent('pointerdown',{bubbles:true});Object.defineProperty(event,'pointerId',{value:7});path.dispatchEvent(event);
  Object.defineProperty(path,'hasPointerCapture',{value:()=>true});Object.defineProperty(path,'releasePointerCapture',{value:()=>{throw new Error('release failed');}});
  expect(()=>layer.remove('e')).toThrow(/pointer cleanup/);expect(path.parentNode).toBe(svg);expect(scene.querySelector('[data-workflow-native-edge-hit-layer]')).toBeNull();layer.destroy();scene.remove();
});

it('rebuilds only edge clips intersecting a changed blocker region', () => {
  const {scene,svg,path}=setup();const second=document.createElementNS(ns,'path');svg.append(second);const layer=createWorkflowNativeEdgeHitLayer(scene);layer.mount(path,edge);
  const far={...edge,id:'far',geometry:{start:{x:1000,y:0},segments:[{type:'L' as const,to:{x:1100,y:0}}]}};layer.mount(second,far);
  const firstLayer=scene.querySelector<SVGSVGElement>('[data-workflow-native-edge-hit-layer=e]')!,secondLayer=scene.querySelector<SVGSVGElement>('[data-workflow-native-edge-hit-layer=far]')!;
  const oldFirst=firstLayer.querySelector('defs'),oldSecond=secondLayer.querySelector('defs');
  const blocker={id:'moving',zIndex:4,bounds:{x:20,y:0,width:10,height:20},hit:{type:'rect' as const}};layer.setBlockers([blocker]);
  expect(firstLayer.querySelector('defs')).not.toBe(oldFirst);expect(secondLayer.querySelector('defs')).toBe(oldSecond);
  const after=firstLayer.querySelector('defs');layer.setBlockers([blocker]);expect(firstLayer.querySelector('defs')).toBe(after);
  layer.setBlockers([{...blocker,bounds:{x:1020,y:-5,width:10,height:10}}]);expect(secondLayer.querySelector('defs')).not.toBe(oldSecond);layer.destroy();scene.remove();
});

it('keeps unknown edge geometry at fallback rank until a real route is available', () => {
  const {scene,path}=setup();const layer=createWorkflowNativeEdgeHitLayer(scene);
  layer.mount(path,{id:'e',zIndex:3,raisedZIndex:100,fallbackZIndex:2,unresolvedReason:'Custom hit geometry unavailable'});
  const svg=scene.querySelector<SVGSVGElement>('[data-workflow-native-edge-hit-layer=e]')!;
  expect(svg.style.zIndex).toBe('2');expect(layer.getUnresolvedEdges()).toEqual([{edgeId:'e',reasons:['Custom hit geometry unavailable']}]);
  expect(layer.update('e',edge)).toBe(true);expect(svg.style.zIndex).toBe('100');expect(layer.getUnresolvedEdges()).toEqual([]);
  layer.setBlockers([{id:'host',zIndex:4,hit:{type:'unresolved',reason:'unknown overflow'}}]);
  expect(svg.style.zIndex).toBe('2');expect(layer.getUnresolvedEdges()[0]?.reasons).toEqual(['host: unknown overflow']);layer.destroy();scene.remove();
});
