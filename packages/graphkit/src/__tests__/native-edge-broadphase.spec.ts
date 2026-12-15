import { expect, it } from 'vitest';
import { createWorkflowNativeEdgeBroadPhase } from '../../test/prototypes/native-edge-broadphase.js';

it('finds curved, transformed and non-scaling stroke candidates without treating boxes as hits', () => {
  const index=createWorkflowNativeEdgeBroadPhase([
    {id:'curve',geometry:{start:{x:0,y:0},segments:[{type:'Q',control:{x:50,y:100},to:{x:100,y:0}}]},strokeWidth:16},
    {id:'rotated',geometry:{start:{x:0,y:0},segments:[{type:'L',to:{x:20,y:0}}]},strokeWidth:2,transform:{a:0,b:1,c:-1,d:0,e:200,f:0}},
    {id:'screen',geometry:{start:{x:400,y:0},segments:[{type:'L',to:{x:420,y:0}}]},strokeWidth:16,nonScalingScreenScale:2},
  ]);
  expect(index.query({x:45,y:45,width:5,height:5})).toContain('curve');
  expect(index.query({x:198,y:10,width:4,height:4})).toContain('rotated');
  expect(index.query({x:400,y:8,width:1,height:1})).toContain('screen');
  expect(index.query({x:800,y:800,width:1,height:1})).toEqual([]);
});

it('rejects invalid transforms and duplicate edges without a partial index', () => {
  const edge={id:'e',geometry:{start:{x:0,y:0},segments:[]},strokeWidth:1};
  expect(()=>createWorkflowNativeEdgeBroadPhase([edge,edge])).toThrow();
  expect(()=>createWorkflowNativeEdgeBroadPhase([{...edge,transform:{a:NaN,b:0,c:0,d:1,e:0,f:0}}])).toThrow();
});
