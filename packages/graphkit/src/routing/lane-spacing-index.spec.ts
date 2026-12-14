import { expect, test } from 'vitest';
import { createLaneSpacingSearch } from './lane-spacing-index.js';

test('returns the first source-order collision for duplicates, IEEE extremes and every cursor', () => {
  const tiny=Number.MIN_VALUE, huge=Number.MAX_VALUE;
  const lists = [[],[0,-0,0],[10,9,8,7,6,-1],[huge,-huge,tiny,-tiny,0], [NaN,Infinity,-Infinity,1,1]];
  const queries=[-huge,-1,-tiny,-0,0,tiny,1,huge,NaN,Infinity,-Infinity];
  const thresholds=[-1,0,tiny,1,20,Infinity,NaN];
  for(const values of lists)for(const threshold of thresholds){const search=createLaneSpacingSearch(values,threshold);for(const x of queries)for(let start=0;start<=values.length;start++){
    let expected=-1;for(let i=start;i<values.length;i++)if(Math.abs(x-values[i]!)<threshold){expected=i;break;}
    expect(search(x,start)).toBe(expected);
  }}
});

test('matches source-order scans after successive movements on deterministic varied inputs', () => {
  let seed=7927;const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%101-50;};
  for(let sample=0;sample<40;sample++){
    const values=Array.from({length:sample+3},next),threshold=19.999999,search=createLaneSpacingSearch(values,threshold);
    let x=next(),start=0;
    for(let step=0;step<100;step++){
      let expected=-1;for(let i=start;i<values.length;i++)if(Math.abs(x-values[i]!)<threshold){expected=i;break;}
      expect(search(x,start)).toBe(expected);
      if(expected<0){start=0;x=next();}else{start=expected+1;x=values[expected]!+20;}
    }
  }
});

test('preserves the source spacing result and collision order across repeated passes', () => {
  const threshold=19.999999;
  const execute=(values:number[], initial:number, indexed:boolean) => {
    let x=initial,moved=true,pass=0;let search:ReturnType<typeof createLaneSpacingSearch>|undefined;const collisions:number[]=[];
    while(moved){moved=false;let cursor=0;while(cursor<values.length){
      let index=-1;if(search)index=search(x,cursor);else for(let i=cursor;i<values.length;i++)if(Math.abs(x-values[i]!)<threshold){index=i;break;}
      if(index<0)break;cursor=index+1;collisions.push(index);x=values[index]!+20;moved=true;
      if(indexed&&pass>0&&!search)search=createLaneSpacingSearch(values,threshold);
    }pass++;}
    return {x,collisions};
  };
  let seed=4119;const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%101-50;};
  const cases=[Array.from({length:20},(_v,i)=>(19-i)*20),[0,0,-0,20,40,20],...Array.from({length:30},()=>Array.from({length:20},next))];
  for(const values of cases)for(const initial of [-20,0,20]) expect(execute(values,initial,true)).toEqual(execute(values,initial,false));
});

test('matches strict threshold boundaries and adjacent representable coordinates',()=>{
  const bits=new DataView(new ArrayBuffer(8));const next=(x:number,direction:1|-1)=>{if(x===0)return direction===1?Number.MIN_VALUE:-Number.MIN_VALUE;bits.setFloat64(0,x);const n=bits.getBigUint64(0);bits.setBigUint64(0,(x>0)===(direction>0)?n+1n:n-1n);return bits.getFloat64(0);};
  const t=19.999999,values=[-Number.MAX_VALUE,-1e17,-t,next(-t,-1),next(-t,1),-0,0,next(t,-1),t,next(t,1),1e17,Number.MAX_VALUE];
  const search=createLaneSpacingSearch(values,t);
  for(const x of [0,-0,t,-t,1e17,-1e17,Number.MAX_VALUE,-Number.MAX_VALUE])for(let start=0;start<=values.length;start++){
    let expected=-1;for(let i=start;i<values.length;i++)if(Math.abs(x-values[i]!)<t){expected=i;break;}expect(search(x,start)).toBe(expected);
  }
});
