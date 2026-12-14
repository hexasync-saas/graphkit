/** Incremental incident-edge selection; self loops contribute once per selected node. */
export function createWorkflowSelectionEdgeIndex<E extends {id:string;source:string;target:string;selectable?:boolean}>(initial:readonly E[]) {
  const edges=new Map<string,E>();const adjacency=new Map<string,Set<string>>();const counts=new Map<string,number>();const eligible=new Set<string>();let selected=new Set<string>();let dirty=new Set<string>();let version=0;let appliedVersion=-1;let lastPolicy:unknown;let lastPredicate:((edge:E)=>boolean)|undefined;
  const link=(node:string,id:string)=>{let ids=adjacency.get(node);if(!ids){ids=new Set();adjacency.set(node,ids);}ids.add(id);};
  const unlink=(node:string,id:string)=>{const ids=adjacency.get(node);if(!ids)return;ids.delete(id);if(!ids.size)adjacency.delete(node);};
  const remove=(id:string)=>{const old=edges.get(id);if(!old)return;unlink(old.source,id);if(old.target!==old.source)unlink(old.target,id);edges.delete(id);dirty.delete(id);version++;};
  const upsert=(edge:E)=>{const old=edges.get(edge.id);if(old && old.source===edge.source && old.target===edge.target && old.selectable===edge.selectable){edges.set(edge.id,edge);dirty.add(edge.id);return;}if(old)remove(edge.id);edges.set(edge.id,edge);link(edge.source,edge.id);if(edge.target!==edge.source)link(edge.target,edge.id);version++;};
  for(const edge of initial)upsert(edge);
  return {
    upsert,remove,
    select(next:ReadonlySet<string>,isSelectable:(edge:E)=>boolean,policy?:unknown):Set<string>{
      const pending=dirty;dirty=new Set();
      try{
        const affected=new Set<string>();if(appliedVersion!==version){counts.clear();eligible.clear();selected=new Set();appliedVersion=version;}
        const modify=(node:string,delta:number)=>{for(const id of adjacency.get(node)??[]){const count=(counts.get(id)??0)+delta;if(count>0)counts.set(id,count);else counts.delete(id);affected.add(id);}};
        for(const id of selected)if(!next.has(id))modify(id,-1);
        for(const id of next)if(!selected.has(id))modify(id,1);
        for(const id of pending)if(counts.has(id))affected.add(id);
        if(lastPolicy!==policy||lastPredicate!==isSelectable)for(const id of counts.keys())affected.add(id);
        for(const id of affected){const edge=edges.get(id);if(edge&&counts.has(id)&&isSelectable(edge))eligible.add(id);else eligible.delete(id);}
        selected=new Set(next);lastPolicy=policy;lastPredicate=isSelectable;return new Set(eligible);
      }
      catch(error){appliedVersion=-1;throw error;}
    },
  };
}
