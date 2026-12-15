import { describe, it, expect, vi } from 'vitest';
import { createGraphState } from '../graph-state.js';
import { createWorkflowHistory } from '../history.js';
import { executeDeleteIntermediateNode } from '../intermediate-delete.js';

const graph = () => ({ nodes: [{ id: 'a' }, { id: 'm' }, { id: 'b' }, { id: 'other' }], edges: [{ id: 'in', source: 'a', target: 'm' }, { id: 'out', source: 'm', target: 'b' }, { id: 'unrelated', source: 'a', target: 'other' }] });
const options = () => ({ nodeId: 'm', createEdge: (_a: unknown, _b: unknown, c: { source: string; target: string }) => ({ id: 'in', ...c }), confirm: () => true, request: () => 'accept' as const });

describe('intermediate deletion transaction', () => {
  it('honors delete veto and default protected edge', async () => {
    const veto = createGraphState(graph(), { onBeforeDelete: () => false });
    expect(await executeDeleteIntermediateNode(veto, options())).toBe('cancelled'); expect(veto.getSnapshot()).toEqual(graph());
    const protectedEdges = createGraphState(graph(), { defaultEdgeDeletable: () => false });
    await expect(executeDeleteIntermediateNode(protectedEdges, options())).rejects.toThrow(/protected|incident/);
    expect(protectedEdges.getSnapshot()).toEqual(graph());
  });
  it('commits one transaction in planner order including reused edge ID', async () => {
    const before = graph(); const hook = vi.fn(selection => selection); const state = createGraphState(before, { onBeforeDelete: hook });
    const changes = vi.fn(); const deleted = vi.fn(); state.subscribeChanges(changes); state.subscribeDeletion(deleted);
    expect(await executeDeleteIntermediateNode(state, options())).toBe('committed');
    expect(hook).toHaveBeenCalledOnce(); expect(changes).toHaveBeenCalledOnce(); expect(deleted).toHaveBeenCalled();
    expect(state.getSnapshot()).toEqual({ nodes: [before.nodes[0], before.nodes[2], before.nodes[3]], edges: [{ id:'in',source:'a',sourceHandle:null,target:'b',targetHandle:null },before.edges[2]] });
  });
});

describe('host policy and ownership', () => {
  it.each([[false, false, 'committed'], [true, false, 'proposed'], [false, true, 'proposed'], [true, true, 'proposed']] as const)('controlled nodes %s edges %s reports %s', async (nodes, edges, result) => {
    const state = createGraphState(graph(), { controlled: { nodes, edges } });
    expect(await executeDeleteIntermediateNode(state, { ...options(), commitMode: 'controlled' })).toBe(result);
    const snapshot = state.getSnapshot();
    for (const edge of snapshot.edges) { expect(snapshot.nodes.some(node => node.id === edge.source)).toBe(true); expect(snapshot.nodes.some(node => node.id === edge.target)).toBe(true); }
  });
  it.each([[false, false], [true, false], [false, true], [true, true]] as const)('accepted transaction commits atomically with controlled %s %s', async (nodes, edges) => {
    const state = createGraphState(graph(), { controlled: { nodes, edges } }); const changes = vi.fn(); state.subscribeChanges(changes);
    expect(await executeDeleteIntermediateNode(state, options())).toBe('committed'); expect(changes).toHaveBeenCalledOnce();
  });
  it('honors hook transformation by confirming all additionally deleted edges', async () => {
    const state = createGraphState(graph(), { onBeforeDelete: selection => ({ ...selection, edges: [...selection.edges, graph().edges[2]!] }) });
    const confirm = vi.fn((_selection: unknown) => true);
    expect(await executeDeleteIntermediateNode(state, { ...options(), confirm })).toBe('committed');
    expect(confirm.mock.calls[0]?.[0]).toMatchObject({ edges: [{ id: 'in' }, { id: 'out' }, { id: 'unrelated' }] });
    expect(state.getSnapshot().edges.map(edge => edge.id)).toEqual(['in']);
  });
  it('rejects a transformed deletion missing a required incident edge before confirmation', async () => {
    const state = createGraphState(graph(), { onBeforeDelete: selection => ({ ...selection, edges: selection.edges.slice(0, 1) }) }); const confirm = vi.fn();
    await expect(executeDeleteIntermediateNode(state, { ...options(), confirm })).rejects.toThrow(/incident/); expect(confirm).not.toHaveBeenCalled(); expect(state.getSnapshot()).toEqual(graph());
  });
  it('rejects stale confirmation even when graph is restored', async () => {
    const state = createGraphState(graph()); let resume!: (value: boolean) => void; let ready!: () => void;
    const started = new Promise<void>(resolve => { ready = resolve; });
    const pending = executeDeleteIntermediateNode(state, { ...options(), confirm: () => new Promise<boolean>(resolve => { resume = resolve; ready(); }) });
    await started; state.addNode({ id: 'transient' }); state.removeNode('transient'); resume(true);
    await expect(pending).rejects.toThrow(/changed/); expect(state.getSnapshot()).toEqual(graph());
  });
});

it('emits indexed additions so a controlled host can replay exact order and reused identity', async () => {
  const initial = graph(); initial.edges = [initial.edges[0]!, initial.edges[2]!, initial.edges[1]!];
  const state = createGraphState(initial, { controlled: { nodes: true, edges: true } });
  const host = createGraphState(initial); state.subscribeProposals(proposal => host.proposeChanges({ [proposal.collection]: proposal.changes }));
  let after: typeof initial | undefined;
  expect(await executeDeleteIntermediateNode(state, { ...options(), commitMode: 'controlled', request: plan => { after = plan.after; return 'accept'; } })).toBe('proposed');
  expect(host.getSnapshot()).toEqual(after); expect(host.getSnapshot().edges.map(edge => edge.id)).toEqual(['in', 'unrelated']);
});
it('replays sequential indexed inserts and leaves invalid changes atomic', () => {
  const state = createGraphState({ nodes: [{ id:'a' }, { id:'b' }], edges: [] as { id:string; source:string; target:string }[] });
  state.proposeChanges({ nodes: [{ type:'add', item:{id:'x'}, index:1 }, { type:'add', item:{id:'y'}, index:1 }, { type:'update', id:'a', patch:{} }] });
  expect(state.getSnapshot().nodes.map(node => node.id)).toEqual(['a', 'y', 'x', 'b']);
  expect(() => state.proposeChanges({ nodes:[{type:'add',item:{id:'z'},index:50}] })).toThrow(/index/);
  expect(state.getSnapshot().nodes.map(node => node.id)).toEqual(['a', 'y', 'x', 'b']);
});

it('rejects unrelated reentrant host changes without overwriting them', async () => {
  const before=graph(); let state: ReturnType<typeof createGraphState<(typeof before.nodes)[number], (typeof before.edges)[number]>>;
  state=createGraphState(before,{controlled:{nodes:true,edges:true},onChange:()=>{const now=state.getSnapshot();state.sync({...now,nodes:[...now.nodes,{id:'host'}]});}});
  await expect(executeDeleteIntermediateNode(state,options())).rejects.toThrow(/host changed/i);
  expect(state.getSnapshot().nodes.map(node=>node.id)).toContain('host');expect(state.getSnapshot().nodes.map(node=>node.id)).toContain('m');
});
it('aborts a pending hook and does not commit when the hook later resolves', async () => {
  let finish!: (value:boolean)=>void; const state=createGraphState(graph(),{onBeforeDelete:()=>new Promise<boolean>(resolve=>{finish=resolve;})}); const controller=new AbortController();
  const pending=executeDeleteIntermediateNode(state,{...options(),signal:controller.signal});controller.abort();expect(await pending).toBe('cancelled');finish(true);await Promise.resolve();expect(state.getSnapshot()).toEqual(graph());
});

it('recognizes a reentrant host that synchronously applies the complete approved graph', async () => {
  const before=graph(); let state: ReturnType<typeof createGraphState<(typeof before.nodes)[number], (typeof before.edges)[number]>>;
  state=createGraphState(before,{controlled:{nodes:true,edges:true},onChange:draft=>{state.sync(draft);}}); const changes=vi.fn();state.subscribeChanges(changes);
  expect(await executeDeleteIntermediateNode(state,{...options(),commitMode:'controlled'})).toBe('committed');expect(changes).toHaveBeenCalledOnce();
  expect(state.getSnapshot().nodes.map(node=>node.id)).not.toContain('m');
});
it('reports a coherent partial reentrant host mutation without falsely claiming success or reverting it', async () => {
  const before=graph(); let state: ReturnType<typeof createGraphState<(typeof before.nodes)[number], (typeof before.edges)[number]>>;
  state=createGraphState(before,{controlled:{nodes:true,edges:true},onChange:()=>{const now=state.getSnapshot();state.sync({...now,edges:now.edges.filter(edge=>edge.id!=='out')});}});
  await expect(executeDeleteIntermediateNode(state,{...options(),commitMode:'controlled'})).rejects.toThrow(/host changed/i);
  expect(state.getSnapshot().edges.map(edge=>edge.id)).not.toContain('out');expect(state.getSnapshot().nodes.map(node=>node.id)).toContain('m');
});
it('does not let a transaction wrapper invoke the operation after returning', async () => {
  const state=createGraphState(graph()); let saved: (()=>unknown) | undefined;
  const transact = <T>(operation: () => T): T => { saved=operation; return undefined as T; };
  await expect(executeDeleteIntermediateNode(state,{...options(),transact})).rejects.toThrow(/transaction/);
  expect(()=>saved?.()).toThrow(/synchronously/);expect(state.getSnapshot()).toEqual(graph());
});

it('reports the removed original edge when its ID is reused, and records undo/redo', async () => {
  const before=graph(); const state=createGraphState(before); const history=createWorkflowHistory(state);
  const prepared=await state.prepareDeletion!({nodes:['m']}); expect(prepared?.commitPathEdit).toBeDefined();
  const after={nodes:[before.nodes[0]!,before.nodes[2]!,before.nodes[3]!],edges:[{id:'in',source:'a',target:'b'},before.edges[2]!]};
  const deletion: string[]=[];state.subscribeDeletion(event=>{if(event.type==='edges')deletion.push(...event.selection.edges.map(edge=>`${edge.id}:${edge.source}->${edge.target}`));});
  history.begin(); const result=prepared!.commitPathEdit!(after,'accepted'); history.commit();
  expect(result.status).toBe('committed');expect(result.edges.map(edge=>`${edge.id}:${edge.source}->${edge.target}`)).toEqual(['in:a->m','out:m->b']);expect(deletion).toEqual(['in:a->m','out:m->b']);
  expect(history.undo(()=> 'accept')).toBe('committed');expect(state.getSnapshot()).toEqual(before);
  expect(history.redo(()=> 'accept')).toBe('committed');expect(state.getSnapshot()).toEqual(after);
});

it('rejects a host-owned new edge mutated while confirmation is pending', async () => {
  class HostEdge { id='new';source='a';target='b';sourceHandle=null;targetHandle=null; }
  const edge=new HostEdge(); const state=createGraphState(graph()); let resume!: (yes:boolean)=>void; let ready!:()=>void;
  const started=new Promise<void>(resolve=>{ready=resolve;});
  const pending=executeDeleteIntermediateNode(state,{...options(),createEdge:()=>edge,confirm:()=>new Promise<boolean>(resolve=>{resume=resolve;ready();})});
  await started;edge.target='other';resume(true);await expect(pending).rejects.toThrow(/plan changed/);expect(state.getSnapshot()).toEqual(graph());
});

it('keeps sequential controlled collection proposals free of dangling edges', async () => {
  const initial=graph(); const state=createGraphState(initial,{controlled:{nodes:true,edges:true}}); const host=createGraphState(initial); const dangling: boolean[]=[];
  host.subscribeChanges(event=>{const ids=new Set(event.after.nodes.map(node=>node.id));dangling.push(event.after.edges.some(edge=>!ids.has(edge.source)||!ids.has(edge.target)));});
  state.subscribeProposals(proposal=>host.proposeChanges({[proposal.collection]:proposal.changes}));
  expect(await executeDeleteIntermediateNode(state,{...options(),commitMode:'controlled'})).toBe('proposed');
  expect(dangling).toEqual([false, false]);
});

it('does not commit when the host aborts synchronously during the change callback', async () => {
  const controller=new AbortController();const state=createGraphState(graph(),{onChange:()=>{controller.abort();}});
  expect(await executeDeleteIntermediateNode(state,{...options(),signal:controller.signal})).toBe('cancelled');expect(state.getSnapshot()).toEqual(graph());
});
it('reports a host commit performed before synchronous abort without pretending rollback', async () => {
  const initial=graph(); const controller=new AbortController();let state:ReturnType<typeof createGraphState<(typeof initial.nodes)[number],(typeof initial.edges)[number]>>;
  state=createGraphState(initial,{onChange:draft=>{state.sync(draft);controller.abort();}});
  await expect(executeDeleteIntermediateNode(state,{...options(),signal:controller.signal})).rejects.toThrow(/not rolled back/i);
  expect(state.getSnapshot().nodes.some(node=>node.id==='m')).toBe(false);
});

it('cancels before publish when a proposal subscriber aborts', async () => {
  const controller=new AbortController();const state=createGraphState(graph());state.subscribeProposals(()=>controller.abort());
  expect(await executeDeleteIntermediateNode(state,{...options(),signal:controller.signal})).toBe('cancelled');expect(state.getSnapshot()).toEqual(graph());
});
it('reports host sync followed by abort and veto without claiming rollback', async () => {
  const initial=graph();const controller=new AbortController();let state:ReturnType<typeof createGraphState<(typeof initial.nodes)[number],(typeof initial.edges)[number]>>;
  state=createGraphState(initial,{onChange:draft=>{state.sync(draft);controller.abort();return false;}});
  await expect(executeDeleteIntermediateNode(state,{...options(),signal:controller.signal})).rejects.toThrow(/not rolled back/i);expect(state.getSnapshot().nodes.some(node=>node.id==='m')).toBe(false);
});

it('stops further proposal and deletion notifications immediately after reentrant abort', async () => {
  for (const stage of ['proposal', 'deletion'] as const) {
    const controller=new AbortController();const state=createGraphState(graph(),{controlled:{nodes:true,edges:true}});const seen:string[]=[];
    if (stage==='proposal') state.subscribeProposals(event=>{seen.push(event.collection);controller.abort();});
    else state.subscribeDeletion(event=>{seen.push(event.type);controller.abort();});
    expect(await executeDeleteIntermediateNode(state,{...options(),commitMode:'controlled',signal:controller.signal})).toBe('cancelled');
    expect(seen).toEqual(['edges']);expect(state.getSnapshot()).toEqual(graph());
  }
});
it('stops after aborting proposal listener while retaining host changes already made', async () => {
  const controller=new AbortController();const state=createGraphState(graph(),{controlled:{nodes:true,edges:true}});const seen:string[]=[];
  state.subscribeProposals(event=>{seen.push(event.collection);if(event.collection==='edges'){const now=state.getSnapshot();state.sync({...now,edges:now.edges.filter(edge=>edge.id!=='out')});controller.abort();}});
  await expect(executeDeleteIntermediateNode(state,{...options(),commitMode:'controlled',signal:controller.signal})).rejects.toThrow(/not rolled back/i);
  expect(seen).toEqual(['edges']);expect(state.getSnapshot().edges.some(edge=>edge.id==='out')).toBe(false);
});
