// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowPointHitIndex } from '../whiteboard-point-hit-index.js';
it('finds nearest eligible points with stable ties and falls back for very large coordinates', () => {
  const buttons = Array.from({length:4}, () => document.createElement('button'));
  const items = [{id:'a',index:0,x:0,y:0,button:buttons[0]!},{id:'a',index:1,x:5,y:0,button:buttons[1]!},{id:'b',index:0,x:5,y:0,button:buttons[2]!},{id:'c',index:0,x:2**60,y:0,button:buttons[3]!}];
  const index = createWorkflowPointHitIndex(items, 24); const all = new Set(buttons);
  expect(index.nearest(5, 0, all).map(point => `${point.id}:${point.index}`)).toEqual(['a:1','b:0']);
  expect(index.nearest(5, 0, new Set([buttons[0]!,buttons[2]!])).map(point => point.id)).toEqual(['b']);
  expect(index.nearest(2**60, 0, all).map(point => point.id)).toEqual(['c']);
  expect(index.nearest(100, 100, all)).toEqual([]);
});
it('queries indexed neighboring cells on both sides of zero and keeps original tie order', () => {
  const a=document.createElement('button'); const b=document.createElement('button'); const c=document.createElement('button');
  const items=[{id:'a',index:0,x:1,y:0,button:a},{id:'b',index:0,x:-1,y:0,button:b},{id:'c',index:0,x:50,y:0,button:c}];
  const index=createWorkflowPointHitIndex(items,24);
  expect(index.nearest(0,0,new Set([a,b,c])).map(point=>point.id)).toEqual(['a','b']);
  expect(index.nearest(0,0,new Set([c]))).toEqual([]);
});
