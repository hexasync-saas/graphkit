import { describe, expect, it } from 'vitest';
import { createGraphState } from '../graph-state.js';
import { createWorkflowWhiteboardSession } from '../whiteboard-session.js';
import { bindWhiteboardErasePreview } from '../whiteboard-erase-preview.js';
import { whiteboardEraserHitsRect } from '../whiteboard-geometry.js';

function setup() {
  const state = createGraphState<{ id: string }, { id: string; source: string; target: string }>({ nodes: [{ id: 'a' }, { id: 'b' }], edges: [] });
  const session = createWorkflowWhiteboardSession({ onCommit: () => 'cancelled' });
  session.setTool('erase');
  return { state, session };
}
describe('erase preview', () => {
  it('accumulates hits per new segment without changing graph and clears on end', async () => {
    const { state, session } = setup(); const snapshots: string[][] = []; let calls = 0;
    const preview = bindWhiteboardErasePreview({ state, session, radius: () => 0, targets: () => [0, 30, 300].map((x, i) => ({ id: String(i), kind: 'node' as const, bounds: { x, y: 0, width: 10, height: 10 }, intersects: (a, b, r) => { calls++; return whiteboardEraserHitsRect(a, b, { x, y: 0, width: 10, height: 10 }, r); } })), onChange: value => snapshots.push([...value.nodes]) });
    const before = state.getSnapshot(); session.begin({ x: -10, y: 5 }); session.move({ x: 15, y: 5 }); session.move({ x: 45, y: 5 });
    expect(snapshots).toEqual([['0'], ['0','1']]); expect(state.getSnapshot()).toEqual(before); expect(calls).toBeLessThan(6);
    await session.end(); expect(snapshots.at(-1)).toEqual([]); preview.destroy(); session.dispose(); state.destroy();
  });
  it('supports unbounded custom hit tests and clears immediately when committed state changes', () => {
    const { state, session } = setup(); const snapshots: string[][] = [];
    const preview = bindWhiteboardErasePreview({ state, session, radius: () => 2, targets: () => [{ id: 'custom', kind: 'edge', intersects: (_a, b) => b.x > 2 }], onChange: value => snapshots.push([...value.edges]) });
    session.begin({ x: 0, y: 0 }); session.move({ x: 3, y: 0 }); expect(snapshots.at(-1)).toEqual(['custom']);
    state.addNode({ id: 'c' }); expect(snapshots.at(-1)).toEqual([]); session.move({ x: 4, y: 0 }); expect(snapshots.at(-1)).toEqual([]);
    preview.destroy(); session.dispose(); state.destroy();
  });
  it('drops a hit if host callback cancels the gesture reentrantly', () => {
    const { state, session } = setup(); const snapshots: string[][] = [];
    const preview = bindWhiteboardErasePreview({ state, session, radius: () => 0, targets: () => [{ id: 'a', kind: 'node', intersects: () => { session.cancel(); return true; } }], onChange: value => snapshots.push([...value.nodes]) });
    session.begin({ x: 0, y: 0 }); expect(snapshots).toEqual([[]]); expect(session.getState()).toBeNull();
    preview.destroy(); session.dispose(); state.destroy();
  });
});

it('does not restart erase preview when the clear callback replaces the gesture during destroy', () => {
  const {state,session}=setup();const snapshots:string[][]=[];let replaced=false;
  const preview=bindWhiteboardErasePreview({state,session,radius:()=>0,targets:()=>[{id:'a',kind:'node',intersects:()=>true}],onChange:value=>{
    snapshots.push([...value.nodes]);
    if(!value.nodes.length&&!replaced){replaced=true;session.cancel();session.begin({x:1,y:1});}
  }});
  session.begin({x:1,y:1});expect(snapshots).toEqual([['a']]);preview.destroy();
  expect(replaced).toBe(true);expect(snapshots).toEqual([['a'],[]]);session.move({x:2,y:2});expect(snapshots).toEqual([['a'],[]]);
  session.dispose();state.destroy();
});

it('unsubscribes erase preview even if destroy notification throws', () => {
  const {state,session}=setup();let calls=0;const failure=new Error('erase destroy callback');
  const preview=bindWhiteboardErasePreview({state,session,radius:()=>0,targets:()=>[{id:'a',kind:'node',intersects:()=>true}],onChange:value=>{calls++;if(!value.nodes.length)throw failure;}});
  session.begin({x:1,y:1});expect(()=>preview.destroy()).toThrow(failure);const before=calls;
  session.cancel();session.begin({x:2,y:2});session.move({x:3,y:3});expect(calls).toBe(before);session.dispose();state.destroy();
});

it('ignores reentrant session events while a host unsubscribe callback runs during destroy', () => {
  const {state,session}=setup();const snapshots:string[][]=[];const failure=new Error('unsubscribe failed');
  const wrapped={...session,subscribe(listener:Parameters<typeof session.subscribe>[0]){const off=session.subscribe(listener);return()=>{session.move({x:3,y:0});off();throw failure;};}};
  const preview=bindWhiteboardErasePreview({state,session:wrapped,radius:()=>0,targets:()=>[{id:'a',kind:'node',intersects:(_a,b)=>b.x>2}],onChange:v=>snapshots.push([...v.nodes])});
  session.begin({x:0,y:0});expect(snapshots).toEqual([]);expect(()=>preview.destroy()).toThrow(failure);expect(snapshots).toEqual([[]]);
  session.cancel();session.dispose();state.destroy();
});
