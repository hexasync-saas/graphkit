/** Mutable bounds index for a fixed set of selected nodes. */
export interface WorkflowSelectionBounds { x: number; y: number; width: number; height: number }
type Edges = { left: number; top: number; right: number; bottom: number };
const empty = (): Edges => ({ left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity });
const merge = (a: Edges, b: Edges): Edges => ({ left: Math.min(a.left,b.left), top: Math.min(a.top,b.top), right: Math.max(a.right,b.right), bottom: Math.max(a.bottom,b.bottom) });
export function createWorkflowSelectionBoundsIndex(items: readonly { id: string; rect: WorkflowSelectionBounds }[]) {
 let size = 1; while (size < items.length) size *= 2;
 const tree = Array.from({length:size*2},empty); const positions = new Map<string,number>();
 const write = (index:number,rect:WorkflowSelectionBounds) => { tree[index] = {left:rect.x,top:rect.y,right:rect.x+rect.width,bottom:rect.y+rect.height}; };
 items.forEach(({id,rect},i)=>{positions.set(id,size+i);write(size+i,rect);});
 for(let i=size-1;i>0;i--) tree[i]=merge(tree[i*2]!,tree[i*2+1]!);
 return {
  update(id:string,rect:WorkflowSelectionBounds) {let at=positions.get(id);if(at===undefined)return;write(at,rect);while(at>1){at=Math.floor(at/2);tree[at]=merge(tree[at*2]!,tree[at*2+1]!);}},
  bounds():WorkflowSelectionBounds|undefined {const box=tree[1]!;if(!Number.isFinite(box.left)||!Number.isFinite(box.top))return undefined;return {x:box.left,y:box.top,width:box.right-box.left,height:box.bottom-box.top};},
 };
}
