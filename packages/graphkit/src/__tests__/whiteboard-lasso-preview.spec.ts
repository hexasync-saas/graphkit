import { describe, expect, it, vi } from 'vitest';
import { createGraphState } from '../graph-state.js';
import { createWorkflowWhiteboardSession } from '../whiteboard-session.js';
import { bindWhiteboardLassoPreview } from '../whiteboard-lasso-preview.js';
import { whiteboardLassoHitsRect } from '../whiteboard-geometry.js';

const targets = [{ id: 'a', rect: { x: 1, y: 1, width: 1, height: 1 } }, { id: 'b', rect: { x: 5, y: 4, width: 1, height: 1 } }];
const scenarios = [
  [{x:10,y:7},{x:-7,y:-9},{x:-4,y:-2},{x:3,y:-4}],
  [{x:0,y:0},{x:8,y:8},{x:0,y:8},{x:8,y:0},{x:0,y:0}],
  [{x:0,y:0},{x:8,y:0},{x:8,y:8},{x:4,y:4},{x:0,y:8}],
];
function setup(controlled = false) {
  const onChange = vi.fn();
  const state = createGraphState<{ id: string }, { id: string; source: string; target: string }>({ nodes: [{id:'a'},{id:'b'}], edges: [] }, { controlled: { nodes: controlled, edges: controlled }, onChange });
  const session = createWorkflowWhiteboardSession({ onCommit: () => 'cancelled' }); session.setTool('lasso');
  return { state, session, onChange };
}
describe('lasso membership preview', () => {
  it.each(['partial','full'] as const)('matches every prefix including self-intersection and concavity in %s mode', mode => {
    for (const points of scenarios) {
      const { state, session, onChange } = setup(true); const selected = new Set<string>(); const changes: string[][] = [];
      const preview = bindWhiteboardLassoPreview({ state, session, mode, targets: () => targets, onChange(delta) { for (const id of delta.removed) selected.delete(id); for (const id of delta.added) selected.add(id); changes.push([...delta.removed]); } });
      session.begin(points[0]!);
      for (let i=0; i<points.length; i++) {
        if (i) session.move(points[i]!);
        expect([...selected].sort()).toEqual(targets.filter(t => whiteboardLassoHitsRect(points.slice(0,i+1),t.rect,mode)).map(t => t.id).sort());
      }
      expect(state.getSnapshot().nodes).toEqual([{id:'a'},{id:'b'}]); expect(onChange).not.toHaveBeenCalled();
      if (mode === 'partial' && points === scenarios[0]) expect(changes.some(ids => ids.includes('a'))).toBe(true);
      session.cancel(); expect(selected.size).toBe(0); preview.destroy(); session.dispose(); state.destroy();
    }
  });
  it('clears on committed graph change and ignores the old gesture', () => {
    const {state,session} = setup(); const selected = new Set<string>();
    const preview = bindWhiteboardLassoPreview({ state, session, targets: () => targets, onChange(d) { d.added.forEach(id => selected.add(id)); d.removed.forEach(id => selected.delete(id)); } });
    session.begin({x:1,y:1}); expect(selected.has('a')).toBe(true); state.addNode({id:'c'}); expect(selected.size).toBe(0);
    session.move({x:2,y:2}); expect(selected.size).toBe(0); preview.destroy(); session.dispose(); state.destroy();
  });
  it('does not publish stale results when target callback cancels reentrantly', () => {
    const {state,session} = setup(); const changes = vi.fn();
    const preview = bindWhiteboardLassoPreview({state,session,targets: () => { session.cancel(); return targets; },onChange:changes});
    expect(session.begin({x:1,y:1})).toBe(false); expect(changes).not.toHaveBeenCalled(); preview.destroy(); session.dispose(); state.destroy();
  });
});

it('keeps host-controlled selection unchanged when the host defers the commit', async () => {
  const { createWorkflowWhiteboard } = await import('../whiteboard.js');
  const state = createGraphState<import('../canvas.js').WorkflowCanvasNode, import('../canvas.js').WorkflowCanvasEdge>({ nodes: [{id:'a',label:'A',position:{x:1,y:1},width:1,height:1}], edges: [] }, {controlled:{nodes:true}});
  const session = createWorkflowWhiteboard({ state, createId: () => 'new', bounds: () => targets[0]!.rect, request: () => 'defer', confirmErase: () => true });
  const selected = new Set<string>(); const preview = bindWhiteboardLassoPreview({ state, session, targets: () => [targets[0]!], onChange(d) { d.added.forEach(id => selected.add(id)); d.removed.forEach(id => selected.delete(id)); } });
  session.setTool('lasso'); session.begin({x:0,y:0}); session.move({x:4,y:0}); session.move({x:4,y:4}); session.move({x:0,y:4});
  expect(selected.has('a')).toBe(true); expect(state.getNode('a')?.selected).toBeUndefined();
  expect(await session.end()).toBe('proposed'); expect(state.getNode('a')?.selected).toBeUndefined(); expect(selected.size).toBe(0);
  preview.destroy(); session.dispose(); state.destroy();
});

it('coalesces full preview points into one frame and cancels stale frames on end', async () => {
  const {state,session} = setup(); const scheduled = new Map<number,()=>void>(); let next = 0; const changes = vi.fn();
  const frame = {request: (fn:()=>void) => { const id=++next; scheduled.set(id,fn); return id; }, cancel: (id:number) => { scheduled.delete(id); }};
  const preview=bindWhiteboardLassoPreview({state,session,mode:'full',targets:()=>targets,onChange:changes,frame});
  session.begin({x:0,y:0});session.move({x:4,y:0});session.move({x:4,y:4});session.move({x:0,y:4});
  expect(scheduled.size).toBe(1); expect(changes).not.toHaveBeenCalled();
  const run=[...scheduled.values()][0]!; scheduled.clear(); run(); expect(changes).toHaveBeenCalledWith({added:['a'],removed:[]});
  session.move({x:-1,y:5}); expect(scheduled.size).toBe(1); const stale=[...scheduled.values()][0]!; await session.end(); expect(scheduled.size).toBe(0);
  expect(changes).toHaveBeenLastCalledWith({added:[],removed:['a']}); const count=changes.mock.calls.length; stale(); expect(changes).toHaveBeenCalledTimes(count);
  preview.destroy();session.dispose();state.destroy();
});

it('reports an asynchronous preview callback error and cancels the gesture', () => {
  const {state,session}=setup();let scheduled!:()=>void;const error=Error('render failed');const onError=vi.fn();
  const preview=bindWhiteboardLassoPreview({state,session,mode:'full',targets:()=>targets,onChange:()=>{throw error;},frame:{request:fn=>{scheduled=fn;return 1;},cancel:()=>{},onError}});
  session.begin({x:0,y:0});session.move({x:4,y:0});session.move({x:4,y:4});session.move({x:0,y:4});scheduled();expect(session.getState()).toBeNull();expect(onError).toHaveBeenCalledOnce();preview.destroy();session.dispose();state.destroy();
});

it('keeps preview advisory during a pending commit and clears it on cancellation', async () => {
  const {state} = setup(); let resolve!: (outcome: 'committed') => void;
  const session = createWorkflowWhiteboardSession({onCommit: () => new Promise<'committed'>(done => {resolve=done;})}); session.setTool('lasso');
  const scheduled=new Map<number,()=>void>();let next=0;const selected=new Set<string>();
  const preview=bindWhiteboardLassoPreview({state,session,mode:'full',targets:()=>targets,onChange:d=>{d.added.forEach(id=>selected.add(id));d.removed.forEach(id=>selected.delete(id));},frame:{request:fn=>{const id=++next;scheduled.set(id,fn);return id;},cancel:id=>{scheduled.delete(id);}}});
  session.begin({x:0,y:0});session.move({x:4,y:0});session.move({x:4,y:4});session.move({x:0,y:4});const end=session.end();
  const draw=[...scheduled.values()][0]!;scheduled.clear();draw();expect(selected.has('a')).toBe(true); expect(state.getNode('a')).toEqual({id:'a'});
  session.cancel();expect(await end).toBe('cancelled');expect(selected.size).toBe(0);resolve('committed');preview.destroy();session.dispose();state.destroy();
});

it('matches full containment at each coalesced frame across retraces, extreme geometry and gesture replacement', () => {
  const state = createGraphState<{id:string},{id:string;source:string;target:string}>({nodes:[],edges:[]});
  const session = createWorkflowWhiteboardSession({onCommit:()=> 'cancelled'}); session.setTool('lasso');
  const areas = [
    {id:'inside',rect:{x:1,y:1,width:2,height:2}}, {id:'cross',rect:{x:4,y:4,width:2,height:2}},
    {id:'point',rect:{x:0,y:0,width:0,height:0}}, {id:'tiny',rect:{x:0,y:0,width:Number.MIN_VALUE,height:Number.MIN_VALUE}},
    {id:'huge',rect:{x:0,y:0,width:Number.MAX_VALUE,height:Number.MAX_VALUE}},
  ];
  const paths = [
    [{x:0,y:0},{x:8,y:0},{x:0,y:0},{x:8,y:0},{x:8,y:8},{x:0,y:8}],
    [{x:0,y:-1e308},{x:1+Number.EPSILON,y:1},{x:1+Number.EPSILON,y:1+Number.EPSILON},{x:1+Number.EPSILON,y:-1}],
  ];
  const callbacks = new Map<number,()=>void>(); let next=0; const selected=new Set<string>();
  const preview=bindWhiteboardLassoPreview({state,session,mode:'full',targets:()=>areas,onChange:d=>{d.removed.forEach(id=>selected.delete(id));d.added.forEach(id=>selected.add(id));},frame:{request:fn=>{const id=++next;callbacks.set(id,fn);return id;},cancel:id=>{callbacks.delete(id);}}});
  for(const path of paths){
    session.begin(path[0]!); const prefix=[path[0]!];
    for(let i=0;i<path.length;i++){
      if(i){prefix.push(path[i]!);session.move(path[i]!);}
      const pending=[...callbacks.values()];callbacks.clear();pending.forEach(run=>run());
      expect([...selected].sort()).toEqual(areas.filter(t=>whiteboardLassoHitsRect(prefix,t.rect,'full')).map(t=>t.id).sort());
    }
    session.cancel();expect(selected.size).toBe(0);
  }
  preview.destroy();session.dispose();state.destroy();
});

it('clears full-frame preview if onChange synchronously mutates graph and does not publish stale work', () => {
  const {state,session}=setup(); const scheduled=new Map<number,()=>void>(); let next=0; const selected=new Set<string>(); const deltas: {added:readonly string[];removed:readonly string[]}[]=[]; let changed=false;
  const preview=bindWhiteboardLassoPreview({state,session,mode:'full',targets:()=>targets,onChange:d=>{
    deltas.push(d);d.removed.forEach(id=>selected.delete(id));d.added.forEach(id=>selected.add(id));
    if(!changed && d.added.includes('a')){changed=true;state.addNode({id:'c'});}
  },frame:{request:fn=>{const id=++next;scheduled.set(id,fn);return id;},cancel:id=>{scheduled.delete(id);}}});
  session.begin({x:0,y:0});session.move({x:4,y:0});session.move({x:4,y:4});session.move({x:0,y:4});
  const run=[...scheduled.values()][0]!;scheduled.clear();run();
  expect(deltas).toEqual([{added:['a'],removed:[]},{added:[],removed:['a']}]);expect(selected.size).toBe(0);expect(state.getNode('c')).toEqual({id:'c'});
  session.move({x:5,y:5});expect(scheduled.size).toBe(0);run();expect(deltas).toHaveLength(2);
  preview.destroy();session.dispose();state.destroy();
});

it('does not let a full-frame callback from a cancelled gesture corrupt its reentrant replacement', () => {
  const {state,session}=setup();const scheduled=new Map<number,()=>void>();let next=0,replaced=false;const selected=new Set<string>();
  const preview=bindWhiteboardLassoPreview({state,session,mode:'full',targets:()=>targets,onChange:d=>{
    d.removed.forEach(id=>selected.delete(id));d.added.forEach(id=>selected.add(id));
    if(!replaced && d.added.includes('a')){replaced=true;session.cancel();session.begin({x:4,y:3});}
  },frame:{request:fn=>{const id=++next;scheduled.set(id,fn);return id;},cancel:id=>{scheduled.delete(id);}}});
  session.begin({x:0,y:0});session.move({x:4,y:0});session.move({x:4,y:4});session.move({x:0,y:4});
  const old=[...scheduled.values()][0]!;scheduled.clear();old();expect(replaced).toBe(true);expect(selected.size).toBe(0);
  session.move({x:8,y:3});session.move({x:8,y:7});session.move({x:4,y:7});
  expect(scheduled.size).toBe(1);const current=[...scheduled.values()][0]!;scheduled.clear();current();
  expect([...selected]).toEqual(['b']);old();expect([...selected]).toEqual(['b']);
  preview.destroy();expect(selected.size).toBe(0);expect(scheduled.size).toBe(0);session.dispose();state.destroy();
});

it.each(['partial','full'] as const)('does not restart %s preview when removal callback replaces the gesture during destroy', mode => {
  const {state,session}=setup(); const scheduled=new Map<number,()=>void>(); let next=0; const events: {added:readonly string[];removed:readonly string[]}[]=[]; let replaced=false;
  const preview=bindWhiteboardLassoPreview({state,session,mode,targets:()=>targets,onChange:d=>{
    events.push(d);
    if(d.removed.includes('a')&&!replaced){replaced=true;session.cancel();session.begin({x:0,y:0});session.move({x:4,y:0});session.move({x:4,y:4});session.move({x:0,y:4});}
  },frame:{request:fn=>{const id=++next;scheduled.set(id,fn);return id;},cancel:id=>{scheduled.delete(id);}}});
  session.begin({x:0,y:0});session.move({x:4,y:0});session.move({x:4,y:4});session.move({x:0,y:4});
  if(mode==='full'){const draw=[...scheduled.values()][0]!;scheduled.clear();draw();}
  expect(events.some(d=>d.added.includes('a'))).toBe(true);preview.destroy();
  expect(replaced).toBe(true);expect(events.at(-1)).toEqual({added:[],removed:['a']});expect(scheduled.size).toBe(0);
  const count=events.length;session.move({x:-1,y:5});expect(events).toHaveLength(count);expect(scheduled.size).toBe(0);
  session.dispose();state.destroy();
});

it('unsubscribes and cancels queued full-frame work even when the destroy notification throws', () => {
  const {state,session}=setup();const scheduled=new Map<number,()=>void>();let next=0,calls=0;const failure=new Error('destroy callback');
  const preview=bindWhiteboardLassoPreview({state,session,mode:'full',targets:()=>targets,onChange:d=>{calls++;if(d.removed.length)throw failure;},frame:{request:fn=>{const id=++next;scheduled.set(id,fn);return id;},cancel:id=>{scheduled.delete(id);}}});
  session.begin({x:0,y:0});session.move({x:4,y:0});session.move({x:4,y:4});session.move({x:0,y:4});const draw=[...scheduled.values()][0]!;scheduled.clear();draw();
  session.move({x:-1,y:4});const stale=[...scheduled.values()][0]!;expect(()=>preview.destroy()).toThrow(failure);expect(scheduled.size).toBe(0);
  const before=calls;session.cancel();session.begin({x:0,y:0});session.move({x:4,y:0});stale();expect(calls).toBe(before);expect(scheduled.size).toBe(0);
  session.dispose();state.destroy();
});

it('clears selection and ignores a stale frame even when the host frame cancel throws during destroy', () => {
  const {state,session}=setup();const scheduled=new Map<number,()=>void>();let next=0;const changes:{added:readonly string[];removed:readonly string[]}[]=[];const failure=new Error('frame cancellation failed');
  const preview=bindWhiteboardLassoPreview({state,session,mode:'full',targets:()=>targets,onChange:d=>changes.push(d),frame:{request:fn=>{const id=++next;scheduled.set(id,fn);return id;},cancel:id=>{scheduled.delete(id);throw failure;}}});
  session.begin({x:0,y:0});session.move({x:4,y:0});session.move({x:4,y:4});session.move({x:0,y:4});const draw=[...scheduled.values()][0]!;scheduled.clear();draw();
  session.move({x:-1,y:4});const stale=[...scheduled.values()][0]!;expect(()=>preview.destroy()).toThrow(failure);
  expect(changes.at(-1)).toEqual({added:[],removed:['a']});expect(scheduled.size).toBe(0);const before=changes.length;
  stale();session.cancel();session.begin({x:0,y:0});session.move({x:4,y:0});expect(changes).toHaveLength(before);expect(scheduled.size).toBe(0);
  session.dispose();state.destroy();
});

it('ignores reentrant session events while a host unsubscribe callback runs during destroy', () => {
  const {state,session}=setup();const deltas:{added:readonly string[];removed:readonly string[]}[]=[];const failure=new Error('unsubscribe failed');
  const wrapped={...session,subscribe(listener:Parameters<typeof session.subscribe>[0]){const off=session.subscribe(listener);return()=>{session.move({x:6,y:4});off();throw failure;};}};
  const preview=bindWhiteboardLassoPreview({state,session:wrapped,targets:()=>targets,onChange:d=>deltas.push(d)});
  session.begin({x:1,y:1});expect(deltas).toEqual([{added:['a'],removed:[]}]);expect(()=>preview.destroy()).toThrow(failure);
  expect(deltas).toEqual([{added:['a'],removed:[]},{added:[],removed:['a']}]);session.cancel();session.dispose();state.destroy();
});
