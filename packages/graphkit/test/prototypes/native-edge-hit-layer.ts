import { createWorkflowControlOccluderIndex } from '../../src/control-occluder-index.js';
import { serializeWorkflowControlHitPath, type WorkflowControlHitPathCommand } from '../../src/control-external-occluder.js';
import { createWorkflowNativeEdgeBroadPhase, type WorkflowNativeEdgeCandidate } from './native-edge-broadphase.js';

type Box = { x:number; y:number; width:number; height:number };
export interface WorkflowNativeHitBlocker {
  id:string; zIndex:number; bounds?:Box;
  hit: { type:'rect' } | { type:'path'; path:readonly WorkflowControlHitPathCommand[] } | { type:'unresolved'; reason:string };
}
type HitEdgeLevels = { zIndex:number; raisedZIndex:number; fallbackZIndex:number; visible?:boolean };
/** Unknown geometry may remain mounted at its original rank with an explicit advisory. */
export type WorkflowNativeHitEdge = HitEdgeLevels & (WorkflowNativeEdgeCandidate & { unresolvedReason?:string } | { id:string; geometry?:never; strokeWidth?:never; unresolvedReason:string });
export interface WorkflowNativeHitUnresolved { edgeId:string; reasons:string[] }

let nextLayerId=0;
const ownedPaths = new WeakSet<SVGPathElement>();
/**
 * Owns existing native edge-hit paths, not their visible paths or markers. Adopt
 * before pointer capture and stop any previous renderer from reparenting them.
 * Adopt only when moving the path does not change ancestor-dependent CSS, SVG
 * transforms, clips or inherited hit styles; otherwise leave it in its original
 * renderer and report unresolved. All bounds, blocker outlines and route geometry use the same scene flow space;
 * callers must update them synchronously with visibility, transforms and z changes.
 * Unknown hit geometry causes a fallback to the supplied original CSS z level.
 * CSS ranks must preserve the caller's equal-z order as well as node/control order.
 * Layer SVGs carry `data-workflow-native-edge-hit-layer` so graph export can omit them.
 */
export function createWorkflowNativeEdgeHitLayer(scene:HTMLElement, options:{focusFallback?:()=>HTMLElement|null|undefined}={}) {
  const doc=scene.ownerDocument,view=doc.defaultView,ns='http://www.w3.org/2000/svg';
  if (!view) throw new Error('A browser window is required.');
  type Entry={ id:string; path:SVGPathElement; spec:WorkflowNativeHitEdge; parent:Node; next:ChildNode|null; svg:SVGSVGElement; group:SVGGElement; defs:SVGDefsElement; prefix:string; generation:number; active:Set<number>; unresolved:string[] };
  let disposed=false;const entries=new Map<string,Entry>();
  const pathEntries=new WeakMap<SVGPathElement,Entry>();const activePointers=new Map<number,Set<Entry>>();
  let blockerIndex=createWorkflowControlOccluderIndex([]);let byId=new Map<string,WorkflowNativeHitBlocker>();let unbounded:WorkflowNativeHitBlocker[]=[];
  let edgeIndex:ReturnType<typeof createWorkflowNativeEdgeBroadPhase>|undefined;
  const currentEdgeIndex=()=>edgeIndex??=createWorkflowNativeEdgeBroadPhase([...entries.values()].flatMap(entry=>entry.spec.geometry ? [entry.spec as WorkflowNativeEdgeCandidate] : []));
  const copyBox=(box:Box)=>({...box});
  const copyEdge=(edge:WorkflowNativeHitEdge):WorkflowNativeHitEdge=> edge.geometry ? {...edge,geometry:{start:{...edge.geometry.start},segments:edge.geometry.segments.map(segment=>segment.type==='L'?{...segment,to:{...segment.to}}:segment.type==='Q'?{...segment,control:{...segment.control},to:{...segment.to}}:{...segment,control1:{...segment.control1},control2:{...segment.control2},to:{...segment.to}})},...(edge.transform?{transform:{...edge.transform}}:{})} : {...edge};
  const validateEdge=(edge:WorkflowNativeHitEdge)=>{
    if (!edge || !Number.isFinite(edge.zIndex) || !Number.isSafeInteger(edge.raisedZIndex) || !Number.isSafeInteger(edge.fallbackZIndex) || (edge.visible!==undefined && typeof edge.visible!=='boolean') || (edge.unresolvedReason!==undefined && (typeof edge.unresolvedReason!=='string'||!edge.unresolvedReason.trim()))) throw new TypeError('Invalid native hit edge.');
    if(!edge.id)throw new TypeError('A native edge ID is required.');
    if(!edge.geometry){if(edge.unresolvedReason)return undefined;throw new TypeError('Native edge geometry is required.');}
    return createWorkflowNativeEdgeBroadPhase([edge as WorkflowNativeEdgeCandidate]).getBounds(edge.id)!;
  };
  const freshPrefix=()=>{let prefix:string;do {prefix=`workflow-native-hit-${++nextLayerId}`;} while(doc.getElementById(prefix));return prefix;};
  const rectPath=(b:Box)=>`M${b.x} ${b.y} H${b.x+b.width} V${b.y+b.height} H${b.x} Z`;
  const apply=(entry:Entry,bounds=validateEdge(entry.spec))=>{
    if (disposed || entries.get(entry.id)!==entry) return;
    if (entry.spec.visible===false && entry.path.contains(doc.activeElement)) {options.focusFallback?.()?.focus({preventScroll:true});if(disposed || entries.get(entry.id)!==entry)return;}
    if(!bounds){entry.unresolved=[entry.spec.unresolvedReason!];entry.svg.style.display=entry.spec.visible===false?'none':'';entry.svg.style.zIndex=String(entry.spec.fallbackZIndex);entry.group.removeAttribute('clip-path');entry.defs.replaceChildren();return;}
    let lo=0,hi=unbounded.length;while(lo<hi){const middle=lo+Math.floor((hi-lo)/2);if(unbounded[middle]!.zIndex<entry.spec.zIndex)lo=middle+1;else hi=middle;}
    const candidates=blockerIndex.query(bounds).map(id=>byId.get(id)!).concat(unbounded.slice(lo));
    const above=candidates.filter(blocker=>blocker.zIndex>=entry.spec.zIndex);
    const reasons=[...(entry.spec.unresolvedReason?[entry.spec.unresolvedReason]:[]),...above.flatMap(blocker=>blocker.hit.type==='unresolved'?[`${blocker.id}: ${blocker.hit.reason}`]:[])];
    entry.unresolved=reasons;
    entry.svg.style.display=entry.spec.visible===false?'none':'';
    if (reasons.length) {entry.svg.style.zIndex=String(entry.spec.fallbackZIndex);entry.group.removeAttribute('clip-path');entry.defs.replaceChildren();return;}
    const next=doc.createElementNS(ns,'defs');let previous:string|undefined;entry.generation++;
    for (const blocker of above) {
      if (!blocker.bounds || blocker.hit.type==='unresolved') continue;
      const clip=doc.createElementNS(ns,'clipPath'),mask=doc.createElementNS(ns,'path');
      let clipId:string;do {clipId=`${entry.prefix}-${entry.generation++}-${next.childElementCount}`;} while(doc.getElementById(clipId));clip.id=clipId;clip.setAttribute('clipPathUnits','userSpaceOnUse');mask.setAttribute('clip-rule','evenodd');
      const hole=blocker.hit.type==='rect'?rectPath(blocker.bounds):serializeWorkflowControlHitPath(blocker.hit.path,{x:0,y:0});
      mask.setAttribute('d',`${rectPath(bounds)} ${hole}`);if(previous)mask.setAttribute('clip-path',`url(#${previous})`);clip.append(mask);next.append(clip);previous=clipId;
    }
    entry.svg.append(next);
    if(previous)entry.group.setAttribute('clip-path',`url(#${previous})`);else entry.group.removeAttribute('clip-path');
    entry.defs.remove();entry.defs=next;entry.svg.style.zIndex=String(entry.spec.raisedZIndex);
  };
  const onDown=(event:PointerEvent)=>{for(const target of event.composedPath()){if(target instanceof view.SVGElement && target.localName==='path'){const entry=pathEntries.get(target as SVGPathElement);if(entry){entry.active.add(event.pointerId);const list=activePointers.get(event.pointerId)??new Set<Entry>();list.add(entry);activePointers.set(event.pointerId,list);break;}}}};
  const onEnd=(event:PointerEvent)=>{for(const entry of activePointers.get(event.pointerId)??[])entry.active.delete(event.pointerId);activePointers.delete(event.pointerId);};
  doc.addEventListener('pointerdown',onDown,true);doc.addEventListener('pointerup',onEnd,true);doc.addEventListener('pointercancel',onEnd,true);
  const remove=(id:string)=>{
    const entry=entries.get(id);if(!entry)return false;entries.delete(id);edgeIndex=undefined;ownedPaths.delete(entry.path);pathEntries.delete(entry.path);
    for(const pointer of entry.active){const list=activePointers.get(pointer);list?.delete(entry);if(list?.size===0)activePointers.delete(pointer);}
    const failures:unknown[]=[];for(const pointer of entry.active)try{if(entry.path.hasPointerCapture?.(pointer))entry.path.releasePointerCapture(pointer);}catch(error){failures.push(error);}
    const focused=entry.path.contains(doc.activeElement);entry.parent.insertBefore(entry.path,entry.next?.parentNode===entry.parent?entry.next:null);entry.svg.remove();
    if(focused && entry.path.isConnected && doc.activeElement!==entry.path)entry.path.focus({preventScroll:true});
    else if(focused && !entry.path.isConnected)options.focusFallback?.()?.focus({preventScroll:true});
    if(failures.length)throw new AggregateError(failures,'Native edge pointer cleanup failed.');
    return true;
  };
  return {
    setBlockers(next:readonly WorkflowNativeHitBlocker[]):void {
      if(disposed)throw new Error('Native edge hit layer is disposed.');
      const copy=next.map(item=>{
        if(!item?.id||!Number.isFinite(item.zIndex)||!item.hit||!['rect','path','unresolved'].includes(item.hit.type))throw new TypeError('Invalid native hit blocker.');
        if(item.hit.type!=='unresolved'&&!item.bounds)throw new TypeError('Resolved blocker requires bounds.');
        if(item.hit.type==='unresolved'&&(!item.hit.reason||!item.hit.reason.trim()))throw new TypeError('Unresolved blocker requires a reason.');
        if(item.hit.type==='path')serializeWorkflowControlHitPath(item.hit.path,{x:0,y:0});
        return {...item,...(item.bounds?{bounds:copyBox(item.bounds)}:{}),hit:item.hit.type==='path'?{...item.hit,path:item.hit.path.map(command=>({...command}))}:{...item.hit}} as WorkflowNativeHitBlocker;
      });
      const seen=new Set<string>();for(const item of copy){if(seen.has(item.id))throw new TypeError('Duplicate native hit blocker.');seen.add(item.id);}
      const index=createWorkflowControlOccluderIndex(copy.flatMap(item=>item.bounds?[{id:item.id,...item.bounds}]:[]));
      const nextById=new Map(copy.map(item=>[item.id,item]));const affected=new Set<string>();
      for(const id of new Set([...byId.keys(),...nextById.keys()])) {
        const before=byId.get(id),after=nextById.get(id);if(before && after && JSON.stringify(before)===JSON.stringify(after))continue;
        for(const item of [before,after])if(item) {
          if(item.bounds)for(const edgeId of currentEdgeIndex().query(item.bounds))affected.add(edgeId);
          else for(const entry of entries.values())if(item.zIndex>=entry.spec.zIndex)affected.add(entry.id);
        }
      }
      byId=nextById;unbounded=copy.filter(item=>!item.bounds).sort((a,b)=>a.zIndex-b.zIndex);blockerIndex=index;
      for(const id of affected){const entry=entries.get(id);if(entry)apply(entry);}
      if(disposed)throw new Error('Native edge hit layer was disposed during update.');
    },
    mount(path:SVGPathElement,spec:WorkflowNativeHitEdge):void {
      if(disposed)throw new Error('Native edge hit layer is disposed.');const bounds=validateEdge(spec);
      if(!(path instanceof view.SVGElement)||path.localName!=='path'||path.ownerDocument!==doc||!path.parentNode||!scene.contains(path)||entries.has(spec.id)||ownedPaths.has(path))throw new TypeError('Invalid or duplicate native edge path.');
      const prefix=freshPrefix(),svg=doc.createElementNS(ns,'svg'),group=doc.createElementNS(ns,'g'),defs=doc.createElementNS(ns,'defs');svg.id=prefix;svg.dataset.workflowNativeEdgeHitLayer=spec.id;
      Object.assign(svg.style,{position:'absolute',inset:'0',width:'100%',height:'100%',overflow:'visible',pointerEvents:'none'});svg.append(defs,group);
      const entry:Entry={id:spec.id,path,spec:copyEdge(spec),parent:path.parentNode,next:path.nextSibling,svg,group,defs,prefix,generation:0,active:new Set(),unresolved:[]};
      const focused=path.contains(doc.activeElement);
      if(focused && spec.visible===false)options.focusFallback?.()?.focus({preventScroll:true});
      if(disposed || entries.has(spec.id) || ownedPaths.has(path))throw new Error('Native edge hit layer changed during mount.');
      scene.append(svg);group.append(path);
      if(disposed || entries.has(spec.id) || ownedPaths.has(path) || path.parentNode!==group) {if(path.parentNode===group)entry.parent.insertBefore(path,entry.next?.parentNode===entry.parent?entry.next:null);svg.remove();throw new Error('Native edge hit layer changed during mount.');}
      entries.set(spec.id,entry);edgeIndex=undefined;pathEntries.set(path,entry);ownedPaths.add(path);
      try{apply(entry,bounds);}catch(error){try{remove(spec.id);}catch(cleanup){throw new AggregateError([error,cleanup],'Native edge mount and cleanup failed.');}throw error;}
      if(disposed || entries.get(spec.id)!==entry)throw new Error('Native edge hit layer changed during mount.');
      if(focused&&spec.visible!==false&&path.isConnected&&doc.activeElement!==path)path.focus({preventScroll:true});
    },
    update(id:string,spec:WorkflowNativeHitEdge):boolean {if(disposed)throw new Error('Native edge hit layer is disposed.');if(spec.id!==id)throw new TypeError('Native edge ID cannot change.');const bounds=validateEdge(spec);const entry=entries.get(id);if(!entry)return false;entry.spec=copyEdge(spec);edgeIndex=undefined;apply(entry,bounds);return entries.get(id)===entry&&!disposed;},
    getUnresolvedEdges():WorkflowNativeHitUnresolved[] {return [...entries.values()].filter(entry=>entry.unresolved.length).map(entry=>({edgeId:entry.id,reasons:[...entry.unresolved]}));},
    remove,
    destroy():void {if(disposed)return;disposed=true;const failures:unknown[]=[];for(const id of [...entries.keys()])try{remove(id);}catch(error){failures.push(error);}doc.removeEventListener('pointerdown',onDown,true);doc.removeEventListener('pointerup',onEnd,true);doc.removeEventListener('pointercancel',onEnd,true);activePointers.clear();unbounded=[];byId.clear();if(failures.length)throw new AggregateError(failures,'Native edge hit cleanup failed.');},
  };
}
