/** Internal sweep for one constrained force-layout node. Inputs are canvas-owned snapshots. */
export interface ForcePlacementBody { x: number; y: number; width: number; height: number }
export interface ForcePlacementBounds { minX: number; minY: number; maxX: number; maxY: number }
export async function placeForceConstrained(body: ForcePlacementBody, placed: readonly ForcePlacementBody[], bounds: ForcePlacementBounds, gap: number, tick: () => Promise<void> | undefined): Promise<{ x: number; y: number } | undefined> {
  if (bounds.maxX < bounds.minX || bounds.maxY < bounds.minY) return undefined;
  const xs = new Set<number>([body.x]); const ys = new Set<number>([body.y]);
  const add = (set: Set<number>, value: number, low: number, high: number) => { if (Number.isFinite(value) && value >= low && value <= high) set.add(value); };
  add(xs, bounds.minX, bounds.minX, bounds.maxX); add(xs, bounds.maxX, bounds.minX, bounds.maxX);
  add(ys, bounds.minY, bounds.minY, bounds.maxY); add(ys, bounds.maxY, bounds.minY, bounds.maxY);
  const intervals: { other: ForcePlacementBody; low: number; high: number }[] = [];
  for (const other of placed) {
    const wait = tick(); if (wait) await wait;
    add(xs, other.x - body.width - gap, bounds.minX, bounds.maxX); add(xs, other.x + other.width + gap, bounds.minX, bounds.maxX);
    const low = other.y - body.height - gap, high = other.y + other.height + gap;
    add(ys, low, bounds.minY, bounds.maxY); add(ys, high, bounds.minY, bounds.maxY); intervals.push({ other, low, high });
  }
  const rankedX = [...xs].map((x, rank) => ({ x, rank })).sort((a, b) => a.x < b.x ? -1 : a.x > b.x ? 1 : 0);
  const sortedY = [...ys].sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
  const lower = (array: readonly number[], value: number, strict: boolean) => { let lo=0, hi=array.length; while(lo<hi){const mid=Math.floor((lo+hi)/2);if(array[mid]! < value || (strict && array[mid]===value))lo=mid+1;else hi=mid;}return lo; };
  const starts: { low: number; high: number }[][] = Array.from({length:rankedX.length},()=>[]);
  const ends: { low: number; high: number }[][] = Array.from({length:rankedX.length+1},()=>[]);
  for (const interval of intervals) {
    const wait=tick(); if(wait) await wait;
    const {other,low,high}=interval; let lo=0,hi=rankedX.length;
    while(lo<hi){const mid=Math.floor((lo+hi)/2);if(rankedX[mid]!.x+body.width+gap>other.x)hi=mid;else lo=mid+1;} const start=lo;
    lo=0;hi=rankedX.length;const right=other.x+other.width+gap;
    while(lo<hi){const mid=Math.floor((lo+hi)/2);if(rankedX[mid]!.x>=right)hi=mid;else lo=mid+1;}const end=lo;
    const y0=lower(sortedY,low,true), y1=lower(sortedY,high,false)-1;
    if(start<end && y0<=y1){const entry={low:y0,high:y1};starts[start]!.push(entry);ends[end]!.push(entry);}
  }
  // Range-add coverage, and find uncovered coordinate from either direction.
  const size=sortedY.length;const minimum=new Float64Array(size*4+4);const lazy=new Float64Array(size*4+4);
  const addRange=(index:number,left:number,right:number,from:number,to:number,delta:number):void=>{if(from<=left&&right<=to){minimum[index]!+=delta;lazy[index]!+=delta;return;}const mid=Math.floor((left+right)/2);if(from<=mid)addRange(index*2,left,mid,from,to,delta);if(to>mid)addRange(index*2+1,mid+1,right,from,to,delta);minimum[index]=lazy[index]!+Math.min(minimum[index*2]!,minimum[index*2+1]!);};
  const find=(index:number,left:number,right:number,from:number,to:number,reverse:boolean,carry:number):number=>{if(right<from||left>to||minimum[index]!+carry>0)return -1;if(left===right)return left;const mid=Math.floor((left+right)/2),next=carry+lazy[index]!;const first=reverse?index*2+1:index*2,second=reverse?index*2:index*2+1;const firstLeft=reverse?mid+1:left,firstRight=reverse?right:mid;const secondLeft=reverse?left:mid+1,secondRight=reverse?mid:right;const found=find(first,firstLeft,firstRight,from,to,reverse,next);return found>=0?found:find(second,secondLeft,secondRight,from,to,reverse,next);};
  const pivot=lower(sortedY,body.y,false); let best: {x:number;y:number;distance:number;rank:number}|undefined;
  for(let i=0;i<rankedX.length;i++){
    const wait=tick();if(wait)await wait;
    for(const entry of ends[i]!)addRange(1,0,size-1,entry.low,entry.high,-1);
    for(const entry of starts[i]!)addRange(1,0,size-1,entry.low,entry.high,1);
    const left=find(1,0,size-1,0,Math.min(pivot,size-1),true,0); const right=find(1,0,size-1,pivot,size-1,false,0);const {x,rank}=rankedX[i]!;
    for(const at of [left,right]){if(at<0)continue;const y=sortedY[at]!,distance=Math.hypot(x-body.x,y-body.y);if(!best||distance<best.distance||(distance===best.distance&&(rank<best.rank||(rank===best.rank&&y<best.y))))best={x,y,distance,rank};}
  }
  return best && {x:best.x,y:best.y};
}
