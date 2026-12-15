/** Ordered collision lookup over detached numeric lane positions. */
export function createLaneSpacingSearch(values: readonly number[], threshold: number): (x: number, start: number) => number {
  // Nonfinite positions or thresholds retain the source predicate and order.
  const scan = (x: number, start: number) => { for (let i = start; i < values.length; i++) if (Math.abs(x - values[i]!) < threshold) return i; return -1; };
  if (!Number.isFinite(threshold) || threshold <= 0 || values.some(value => !Number.isFinite(value))) return scan;
  const sorted = values.map((value, ordinal) => ({ value, ordinal })).sort((a,b) => a.value < b.value ? -1 : a.value > b.value ? 1 : a.ordinal - b.ordinal);
  type Node = { start: number; end: number; ordinals: number[]; left?: Node; right?: Node };
  const build = (start: number, end: number): Node => {
    if (end - start === 1) return { start, end, ordinals: [sorted[start]!.ordinal] };
    const mid = start + Math.floor((end - start) / 2), left = build(start,mid), right = build(mid,end), ordinals: number[] = [];
    let i = 0, j = 0;
    while (i < left.ordinals.length || j < right.ordinals.length) {
      if (j === right.ordinals.length || (i < left.ordinals.length && left.ordinals[i]! < right.ordinals[j]!)) ordinals.push(left.ordinals[i++]!);
      else ordinals.push(right.ordinals[j++]!);
    }
    return { start, end, ordinals, left, right };
  };
  const root = sorted.length ? build(0,sorted.length) : undefined;
  const lowerOrdinal = (ordinals: readonly number[], start: number) => {
    let lo = 0, hi = ordinals.length; while (lo < hi) { const mid = lo + Math.floor((hi-lo)/2); if (ordinals[mid]! < start) lo = mid+1; else hi = mid; } return ordinals[lo];
  };
  return (x, start) => {
    if (!Number.isFinite(x)) return scan(x,start);
    let lo=0,hi=sorted.length;
    while(lo<hi){const mid=lo+Math.floor((hi-lo)/2),value=sorted[mid]!.value;if(value<x && Math.abs(x-value)>=threshold)lo=mid+1;else hi=mid;}
    const begin=lo;lo=begin;hi=sorted.length;
    while(lo<hi){const mid=lo+Math.floor((hi-lo)/2),value=sorted[mid]!.value;if(value>x && Math.abs(x-value)>=threshold)hi=mid;else lo=mid+1;}
    const end=lo;let result=Infinity;
    const visit=(node:Node|undefined):void=>{
      if(!node || node.end<=begin || node.start>=end)return;
      if(begin<=node.start && node.end<=end){const ordinal=lowerOrdinal(node.ordinals,start);if(ordinal!==undefined && ordinal<result)result=ordinal;return;}
      visit(node.left);visit(node.right);
    };
    visit(root);return Number.isFinite(result)?result:-1;
  };
}
