import { equivalentSelection, type GraphState, type GraphStateEdge, type GraphStateNode } from './graph-state.js';
import { createWorkflowSourceChangesDispatcher, type SourceChangesDispatchResult, type SourceEdgeChange, type SourceNodeChange } from './source-changes.js';

export type WorkflowSourceSelectionChange = { id: string; type: 'select'; selected: boolean };
export type WorkflowSourceSelectionEvent = { collection: 'nodes' | 'edges'; changes: WorkflowSourceSelectionChange[] };

/** Plan source changeset notifications from committed records without mutating them. */
export function planWorkflowSourceSelection(snapshot: { nodes: readonly { id: string; selected?: boolean }[]; edges: readonly { id: string; selected?: boolean }[] }, collection: 'nodes' | 'edges', ids: readonly string[], multiSelectionActive: boolean): WorkflowSourceSelectionEvent[] {
  if (!snapshot || !Array.isArray(snapshot.nodes) || !Array.isArray(snapshot.edges) || !['nodes','edges'].includes(collection) || !Array.isArray(ids) || ids.some(id => typeof id !== 'string' || !id) || typeof multiSelectionActive !== 'boolean') throw new TypeError('Invalid source selection request.');
  const change = (id: string, selected: boolean): WorkflowSourceSelectionChange => ({ id, type:'select', selected });
  if (multiSelectionActive) {
    const grouped=new Map<string,WorkflowSourceSelectionChange[]>();for (const id of ids) { const group=grouped.get(id) ?? [];group.push(change(id,true));grouped.set(id,group); }
    return [{collection,changes:[...grouped.values()].flat()}];
  }
  const requested=new Set(ids);
  const diff=(items:readonly {id:string;selected?:boolean}[], wanted:ReadonlySet<string>)=>items.flatMap(item=>{const selected=wanted.has(item.id);return item.selected === selected || (item.selected === undefined && !selected) ? [] : [change(item.id,selected)];});
  const empty=new Set<string>();
  const nodes={collection:'nodes' as const,changes:diff(snapshot.nodes,collection==='nodes'?requested:empty)};
  const edges={collection:'edges' as const,changes:diff(snapshot.edges,collection==='edges'?requested:empty)};
  return collection==='nodes'?[nodes,edges]:[edges,nodes];
}

/** Emit source-style selection input notifications; managed application is optional and never claims a commit. */
export function createWorkflowSourceSelectionPolicy<N extends GraphStateNode & {selected?:boolean},E extends GraphStateEdge & {selected?:boolean}>(state:GraphState<N,E>, options:{managed?:{nodes?:boolean;edges?:boolean};onNodesChange?:(changes:readonly SourceNodeChange<N>[])=>void;onEdgesChange?:(changes:readonly SourceEdgeChange<E>[])=>void}={}) {
  const managed=createWorkflowSourceChangesDispatcher(state,options);const notifyOnly=createWorkflowSourceChangesDispatcher(state,{onNodesChange:options.onNodesChange,onEdgesChange:options.onEdgesChange});let dispatching=false;
  const run=(plan:(snapshot:ReturnType<typeof state.getSnapshot>)=>WorkflowSourceSelectionEvent[],indexedPlan?:(token:NonNullable<ReturnType<NonNullable<typeof state.captureRevision>>>)=>WorkflowSourceSelectionEvent[]):SourceChangesDispatchResult=>{
    if(dispatching)throw new Error('Source selection dispatch is already in progress.');dispatching=true;
    try {
      const captured=indexedPlan?state.captureRevision?.():undefined;const token=captured?.getSelectionChanges?captured:undefined;const before=token?undefined:state.getSnapshot();const revision=token?undefined:state.getRevision?.();let planningChanged=false;const unsubscribe=token||revision!==undefined?()=>{}:state.subscribeChanges(()=>{planningChanged=true;});let events:WorkflowSourceSelectionEvent[];
      try {events=token?indexedPlan!(token):plan(before!);} finally {unsubscribe();}
      let result:SourceChangesDispatchResult='dispatched';let stale=token?!token.isCurrent():revision===undefined ? planningChanged || !equivalentSelection(before,state.getSnapshot()) : state.getRevision!()!==revision;
      for(let i=0;i<events.length;i++) {
        const event=events[i]!;if(i>0 && (token ? !token.isCurrent() && !token.isCollectionUnchanged(event.collection) : (revision===undefined || state.getRevision!()!==revision) && !equivalentSelection(before![event.collection],state.getSnapshot()[event.collection])))stale=true;
        const target=stale?notifyOnly:managed;const outcome=event.collection==='nodes'?target.dispatchNodes(event.changes):target.dispatchEdges(event.changes);
        if(outcome==='superseded')stale=true;else if(outcome==='apply-requested' && result==='dispatched')result='apply-requested';
      }
      return stale?'superseded':result;
    } finally {dispatching=false;}
  };
  const select=(collection:'nodes'|'edges',ids:readonly string[],multiSelectionActive=false)=>run(before=>planWorkflowSourceSelection(before,collection,ids,multiSelectionActive));
  const remove=(collection:'nodes'|'edges',ids:readonly string[])=>run(before=>{if(!Array.isArray(ids)||ids.some(id=>typeof id!=='string'||!id))throw new TypeError('Invalid source selection request.');const requested=new Set(ids);const changes=before[collection].flatMap(item=>requested.has(item.id)&&item.selected?[{id:item.id,type:'select' as const,selected:false}]:[]);return changes.length?[{collection,changes}]:[];});
  const validateBox=(nodeIds:readonly string[],edgeIds:readonly string[],nodeChanged:boolean,edgeChanged:boolean)=>{
    if(!Array.isArray(nodeIds)||!Array.isArray(edgeIds)||[...nodeIds,...edgeIds].some(id=>typeof id!=='string'||!id)||typeof nodeChanged!=='boolean'||typeof edgeChanged!=='boolean')throw new TypeError('Invalid box selection.');
  };
  const replaceBox=(nodeIds:readonly string[],edgeIds:readonly string[],nodeChanged:boolean,edgeChanged:boolean)=>run(before=>{
    validateBox(nodeIds,edgeIds,nodeChanged,edgeChanged);
    const nodes=new Set(nodeIds),edges=new Set(edgeIds);const diff=(items:readonly {id:string;selected?:boolean}[],wanted:ReadonlySet<string>)=>items.flatMap(item=>{const selected=wanted.has(item.id);return item.selected===selected||(item.selected===undefined&&!selected)?[]:[{id:item.id,type:'select' as const,selected}];});
    return [...(nodeChanged?[{collection:'nodes' as const,changes:diff(before.nodes,nodes)}]:[]),...(edgeChanged?[{collection:'edges' as const,changes:diff(before.edges,edges)}]:[])];
  },token=>{validateBox(nodeIds,edgeIds,nodeChanged,edgeChanged);return [...(nodeChanged?[{collection:'nodes' as const,changes:token.getSelectionChanges!('nodes',nodeIds)}]:[]),...(edgeChanged?[{collection:'edges' as const,changes:token.getSelectionChanges!('edges',edgeIds)}]:[])];});
  const clear=()=>run(before=>(['nodes','edges'] as const).flatMap(collection=>{const changes=before[collection].flatMap(item=>item.selected?[{id:item.id,type:'select' as const,selected:false}]:[]);return changes.length?[{collection,changes}]:[];}));
  return {selectNodes:(ids:readonly string[],multiSelectionActive=false)=>select('nodes',ids,multiSelectionActive),selectEdges:(ids:readonly string[],multiSelectionActive=false)=>select('edges',ids,multiSelectionActive),removeNodes:(ids:readonly string[])=>remove('nodes',ids),removeEdges:(ids:readonly string[])=>remove('edges',ids),replaceBox,clear};
}
