import { describe, expect, it } from 'vitest';
import { createForceLayoutAdapter } from '../layout-force.js';
import type { WorkflowCanvasNode, WorkflowCanvasEdge } from '../canvas.js';

const context = () => ({ signal: new AbortController().signal, direction: 'down' as const });
const node = (id: string, x = 0, y = 0): WorkflowCanvasNode => ({ id, label: id, position: { x, y }, width: 40, height: 30 });
const graph = (nodes: WorkflowCanvasNode[], edges: WorkflowCanvasEdge[] = []) => ({ nodes, edges });

describe('force layout adapter', () => {
  it('lays out plain-parent subflows with an explicit policy', async () => {
    const input = graph([{ ...node('child', 10, 20), parentId: 'plain' }, node('plain')]);
    await expect(createForceLayoutAdapter({ iterations: 1 })(input, context())).rejects.toThrow(/invalid hierarchy/);
    const result = await createForceLayoutAdapter({ parentPolicy: 'any-node', iterations: 1 })(input, context());
    expect(result.map(item => item.id)).toEqual(['child', 'plain']);
  });
  it('separates coincident disconnected nodes and keeps pinned positions', async () => {
    const result = await createForceLayoutAdapter({ pinned: ['a'] })(graph([node('a'), node('b'), node('c')]), context());
    const byId = new Map(result.map(item => [item.id, item.position]));
    expect(byId.get('a')).toEqual({ x: 0, y: 0 });
    const points = [...byId.values()];
    for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++) {
      expect(Math.abs(points[i]!.x - points[j]!.x) >= 40 || Math.abs(points[i]!.y - points[j]!.y) >= 30).toBe(true);
    }
  });
  it('returns local positions for children and retains pinned local coordinates', async () => {
    const parent = { ...node('group', 500, 400), width: 300, height: 200, group: { expanded: true } };
    const child = { ...node('child', 20, 30), parentId: 'group' }; const other = { ...node('other', 20, 30), parentId: 'group' };
    const result = await createForceLayoutAdapter({ pinned: ['child'] })(graph([parent, child, other]), context());
    expect(result.find(item => item.id === 'child')!.position).toEqual({ x: 20, y: 30 });
    const position = result.find(item => item.id === 'other')!.position;
    expect(Math.abs(position.x - 20) >= 40 || Math.abs(position.y - 30) >= 30).toBe(true);
  });
  it('attracts linked siblings and preserves origin-based local positions', async () => {
    const a = { ...node('a', 50, 50), origin: [0.5, 0.5] as const }; const b = node('b', 600, 50);
    const result = await createForceLayoutAdapter({ pinned: ['a'] })(graph([a, b], [{ id: 'ab', source: 'a', target: 'b' }]), context());
    expect(result[0]!.position).toEqual(a.position); expect(result[1]!.position.x).toBeLessThan(600);
    expect(result.every(item => Number.isFinite(item.position.x) && Number.isFinite(item.position.y))).toBe(true);
  });
  it('excludes overlay edges from attraction across sibling and nested containers', async () => {
    const parent = { ...node('group'), width: 100, height: 100, group: { expanded: true } };
    const child = { ...node('child', 10, 10), parentId: 'group' }; const other = node('other', 800, 10);
    const adapter = createForceLayoutAdapter({ iterations: 4, pinned: ['group', 'child'] });
    const base = graph([parent, child, other]); const baseline = await adapter(base, context());
    const overlay = graph(base.nodes, [{ id: 'overlay', source: 'child', target: 'other', layout: false }]);
    const snapshot = structuredClone(overlay); expect(await adapter(overlay, context())).toEqual(baseline); expect(overlay).toEqual(snapshot);
    const active = graph(base.nodes, [{ id: 'active', source: 'child', target: 'other' }]);
    expect((await adapter(active, context())).find(item => item.id === 'other')!.position.x).toBeLessThan(baseline.find(item => item.id === 'other')!.position.x);
  });
  it('keeps extent-constrained children within their parent', async () => {
    const parent = { ...node('g', 500, 400), width: 100, height: 100, group: { expanded: true } };
    const a = { ...node('a'), parentId: 'g', extent: 'parent' as const };
    const b = { ...node('b'), parentId: 'g', extent: 'parent' as const };
    const result = await createForceLayoutAdapter()(graph([parent, a, b]), context());
    const frame = result[0]!;
    for (const { position } of result.slice(1)) { expect(position.x).toBeGreaterThanOrEqual(0); expect(position.x + 40).toBeLessThanOrEqual(frame.width ?? 100); expect(position.y).toBeGreaterThanOrEqual(0); expect(position.y + 30).toBeLessThanOrEqual(frame.height ?? 100); }
  });
  it('expands nested frames bottom-up while preserving a pinned group position', async () => {
    const outer = { ...node('outer', 200, 300), width: 50, height: 50, group: { expanded: true } };
    const inner = { ...node('inner', 15, 20), width: 30, height: 20, parentId: 'outer', group: { expanded: true } };
    const child = { ...node('child', 60, 40), width: 80, height: 60, parentId: 'inner', extent: 'parent' as const };
    const result = await createForceLayoutAdapter({ pinned: ['inner', 'child'] })(graph([outer, inner, child]), context());
    const [a, b, c] = result; expect(b!.position).toEqual(inner.position); expect(c!.position).toEqual(child.position);
    expect(b!.width).toBeGreaterThanOrEqual(140); expect(b!.height).toBeGreaterThanOrEqual(100);
    expect(a!.width).toBeGreaterThanOrEqual(inner.position.x + b!.width!); expect(a!.height).toBeGreaterThanOrEqual(inner.position.y + b!.height!);
  });
  it('allows a pinned child to overflow while laying out its siblings', async () => {
    const group = { ...node('g'), width: 80, height: 80, group: { expanded: true } };
    const pinned = { ...node('p', -20, -30), parentId: 'g' }; const other = { ...node('other', -20, -30), parentId: 'g' };
    const result = await createForceLayoutAdapter({ pinned: ['p'] })(graph([group, pinned, other]), context());
    expect(result[1]!.position).toEqual({ x: -20, y: -30 });
    expect(result[2]!.position.x).toBeGreaterThanOrEqual(0); expect(result[2]!.position.y).toBeGreaterThanOrEqual(0);
  });
  it('separates sibling groups after their frames expand', async () => {
    const first = { ...node('g1'), width: 30, height: 30, group: { expanded: true } };
    const second = { ...node('g2', 100), width: 30, height: 30, group: { expanded: true } };
    const child = { ...node('child', 70, 0), width: 80, parentId: 'g1' };
    const [a, b] = await createForceLayoutAdapter({ pinned: ['child'] })(graph([first, second, child]), context());
    expect(a!.width).toBeGreaterThanOrEqual(150);
    expect(a!.position.x + a!.width! <= b!.position.x || b!.position.x + (b!.width ?? 30) <= a!.position.x || a!.position.y + (a!.height ?? 30) <= b!.position.y || b!.position.y + (b!.height ?? 30) <= a!.position.y).toBe(true);
  });
  it('keeps collapsed frames unchanged and excludes every hidden descendant', async () => {
    const outer = { ...node('outer'), width: 60, height: 40, group: { expanded: true } };
    const collapsed = { ...node('closed', 10, 20), width: 30, height: 25, parentId: 'outer', group: { expanded: false } };
    const hiddenGroup = { ...node('hidden-group', -30, -40), width: 10, height: 10, parentId: 'closed', group: { expanded: true } };
    const hiddenChild = { ...node('hidden-child', 100, 100), parentId: 'hidden-group' };
    const input = graph([outer, collapsed, hiddenGroup, hiddenChild]); const before = structuredClone(input);
    const result = await createForceLayoutAdapter()(input, context());
    const closed = result.find(item => item.id === 'closed')!;
    expect(closed.width).toBeUndefined(); expect(closed.height).toBeUndefined();
    expect(result.some(item => item.id === 'hidden-group' || item.id === 'hidden-child')).toBe(false);
    expect(input).toEqual(before);
  });
  it('excludes explicitly hidden nodes and their descendants from placement and forces', async () => {
    const hidden = { ...node('hidden'), hidden: true, group: { expanded: true } };
    const hiddenChild = { ...node('hidden-child'), parentId: 'hidden' };
    const visible = node('visible'); const other = node('other', 400, 0);
    const adapter = createForceLayoutAdapter({ iterations: 2, pinned: ['hidden', 'hidden-child'] });
    const baseline = await adapter(graph([visible, other]), context());
    const input = graph([hiddenChild, visible, hidden, other], [{ id: 'hidden-link', source: 'hidden', target: 'other' }]);
    const before = structuredClone(input); const result = await adapter(input, context());
    expect(result).toEqual(baseline); expect(input).toEqual(before);
  });
  it('does not grow groups around explicitly hidden pinned children', async () => {
    const parent = { ...node('group'), width: 100, height: 100, group: { expanded: true } };
    const hidden = { ...node('hidden', 500, 500), parentId: 'group', hidden: true };
    const adapter = createForceLayoutAdapter({ iterations: 1, pinned: ['hidden'] });
    expect(await adapter(graph([hidden, parent]), context())).toEqual(await adapter(graph([parent]), context()));
  });
  it('reports unresolved overlap without rejecting the layout', async () => {
    const diagnostics: unknown[] = [];
    const adapter = createForceLayoutAdapter({ iterations: 1, pinned: ['a', 'b'], onDiagnostic: event => diagnostics.push(event) });
    const result = await adapter(graph([node('a'), node('b')]), context());
    expect(result).toHaveLength(2); expect(diagnostics).toEqual([{ type: 'overlap', nodeIds: ['a', 'b'] }]);
  });
  it('separates forty coincident movable nodes even with one iteration', async () => {
    const items = Array.from({ length: 40 }, (_, i) => ({ ...node(String(i)), width: 50 }));
    const result = await createForceLayoutAdapter({ iterations: 1 })(graph(items), context());
    for (let i = 0; i < result.length; i++) for (let j = i + 1; j < result.length; j++) {
      const a = result[i]!.position; const b = result[j]!.position;
      expect(Math.abs(a.x - b.x) >= 50 || Math.abs(a.y - b.y) >= 30).toBe(true);
    }
  });
  it('retains ordered placement when dense indexed searches fall back to a scan', async () => {
    const pinned = Array.from({ length: 60 }, (_, i) => ({ ...node(`p${i}`, i * 10), width: 10, height: 10 }));
    const sentinel = { ...node('sentinel', 0, 100), width: 1000, height: 1 };
    const moving = { ...node('moving'), width: 10, height: 10 };
    const input = graph([...pinned, sentinel, moving]);
    const before = structuredClone(input);
    const result = await createForceLayoutAdapter({ iterations: 1, gap: 0, pinned: [...pinned.map(item => item.id), sentinel.id] })(input, context());
    expect(result.at(-1)!.position).toEqual({ x: 600, y: 0 });
    expect(input).toEqual(before);
  });
  it('rejects aborted work before and during computation', async () => {
    const controller = new AbortController(); controller.abort();
    await expect(createForceLayoutAdapter()(graph([node('a')]), { signal: controller.signal, direction: 'down' })).rejects.toMatchObject({ name: 'AbortError' });
    const active = new AbortController(); const work = createForceLayoutAdapter({ iterations: 40 })(graph([node('a'), node('b')]), { signal: active.signal, direction: 'down' });
    setTimeout(() => active.abort(), 0);
    await expect(work).rejects.toMatchObject({ name: 'AbortError' });
  });
  it('allows cancellation during a single dense collision iteration', async () => {
    const nodes = Array.from({ length: 100 }, (_, index) => node(String(index)));
    const input = graph(nodes); const before = structuredClone(input); const controller = new AbortController();
    const work = createForceLayoutAdapter({ iterations: 1, pinned: nodes.map(item => item.id) })(input, { signal: controller.signal, direction: 'down' });
    setTimeout(() => controller.abort(), 0);
    await expect(work).rejects.toMatchObject({ name: 'AbortError' });
    expect(input).toEqual(before);
  });
  it('rejects invalid or overflowing geometry without mutating the graph', async () => {
    const input = graph([node('a', Number.MAX_VALUE), node('b', -Number.MAX_VALUE)]);
    await expect(createForceLayoutAdapter()(input, context())).rejects.toThrow();
    expect(input.nodes[0]!.position.x).toBe(Number.MAX_VALUE);
  });
});
it('keeps movable root nodes within explicit coordinate extents after separating overlaps',async()=>{
 const extent=[[0,0],[100,100]] as const;const input=graph([{...node('a'),extent},{...node('b'),extent}]);const result=await createForceLayoutAdapter({iterations:1})(input,context());
 for(const item of result){expect(item.position.x).toBeGreaterThanOrEqual(0);expect(item.position.y).toBeGreaterThanOrEqual(0);expect(item.position.x+40).toBeLessThanOrEqual(100);expect(item.position.y+30).toBeLessThanOrEqual(100);}
});
it('uses left-side free space when the right side of an extent is blocked',async()=>{
 const extent=[[0,0],[100,30]] as const;const input=graph([{...node('a',40,0),extent},{...node('b',40,0),extent}]);const result=await createForceLayoutAdapter({pinned:['a'],iterations:1,gap:0})(input,context());
 expect(result.find(x=>x.id==='a')!.position).toEqual({x:40,y:0});expect(result.find(x=>x.id==='b')!.position).toEqual({x:0,y:0});
});
it('returns an in-extent position and overlap advisory if all feasible positions are blocked',async()=>{
 const diagnostics:unknown[]=[];const extent=[[0,0],[50,30]] as const;const input=graph([{...node('a'),extent},{...node('b'),extent}]);const result=await createForceLayoutAdapter({pinned:['a'],iterations:1,gap:0,onDiagnostic:d=>diagnostics.push(d)})(input,context());
 const b=result.find(x=>x.id==='b')!.position;expect(b.x).toBeGreaterThanOrEqual(0);expect(b.x).toBeLessThanOrEqual(10);expect(b.y).toBe(0);expect(diagnostics).toEqual([{type:'overlap',nodeIds:['a','b']}]);
});
it('honors local extents and origins while keeping pinned out-of-extent positions',async()=>{
 const extent=[[0,0],[100,100]] as const;const parent={...node('g',500,300),width:200,height:200,group:{expanded:true}};const first={...node('a',20,15),origin:[0.5,0.5] as const,parentId:'g',extent};const second={...node('b',20,15),origin:[0.5,0.5] as const,parentId:'g',extent};const fixed={...node('p',150,150),parentId:'g',extent};
 const result=await createForceLayoutAdapter({pinned:['p'],iterations:1,gap:0})(graph([parent,first,second,fixed]),context());expect(result.find(x=>x.id==='p')!.position).toEqual({x:150,y:150});
 for(const id of ['a','b']){const p=result.find(x=>x.id===id)!.position;expect(p.x-20).toBeGreaterThanOrEqual(0);expect(p.x+20).toBeLessThanOrEqual(100);expect(p.y-15).toBeGreaterThanOrEqual(0);expect(p.y+15).toBeLessThanOrEqual(100);}
});
it('returns finite best-effort geometry for a node larger than its coordinate extent',async()=>{
 const extent=[[0,0],[10,10]] as const;const result=await createForceLayoutAdapter({iterations:1})(graph([{...node('a'),extent}]),context());expect(result[0]!.position).toEqual({x:-30,y:-20});
});

it('attracts sibling group frames for edges between their nested descendants',async()=>{
  const left={...node('left',0,0),width:150,height:100,group:{expanded:true}},right={...node('right',1000,0),width:150,height:100,group:{expanded:true}};
  const leftChild={...node('left-child',10,10),parentId:'left'},rightChild={...node('right-child',10,10),parentId:'right'};
  const input=graph([left,right,leftChild,rightChild],[{id:'link',source:'left-child',target:'right-child'}]);const before=structuredClone(input);
  const adapter=createForceLayoutAdapter({iterations:1,pinned:['left','left-child','right-child']}),result=await adapter(input,context());
  expect(result.find(item=>item.id==='left')!.position).toEqual(left.position);
  expect(result.find(item=>item.id==='right')!.position.x).toBeLessThan(right.position.x);
  expect(result.find(item=>item.id==='right-child')!.position).toEqual(rightChild.position);
  expect(input).toEqual(before);
});

it('lifts deep cross-branch links only to siblings in their common parent',async()=>{
  const outer={...node('outer',100,100),width:1200,height:200,group:{expanded:true}};
  const left={...node('left',0,0),width:150,height:100,parentId:'outer',group:{expanded:true}},right={...node('right',800,0),width:150,height:100,parentId:'outer',group:{expanded:true}};
  const a={...node('a',10,10),parentId:'left'},b={...node('b',10,10),parentId:'right'};
  const result=await createForceLayoutAdapter({iterations:1,pinned:['outer','left','a','b']})(graph([outer,left,right,a,b],[{id:'ab',source:'a',target:'b'}]),context());
  expect(result.find(item=>item.id==='outer')!.position).toEqual(outer.position);
  expect(result.find(item=>item.id==='right')!.position.x).toBeLessThan(right.position.x);
  expect(result.find(item=>item.id==='b')!.position).toEqual(b.position);
});

it('matches explicit common-container links across depths, parallel edges and ancestor links',async()=>{
  const group=(id:string,x:number,parentId?:string)=>({...node(id,x,0),width:80,height:80,group:{expanded:true},...(parentId?{parentId}:{})});
  const nodes=[group('root',0),group('left',0,'root'),group('left-inner',0,'left'),{...node('a',0,0),parentId:'left-inner'},group('right',700,'root'),{...node('b',0,0),parentId:'right'},group('other',1200),{...node('c',0,0),parentId:'other'}];
  const source=[{id:'ab1',source:'a',target:'b'},{id:'ab2',source:'a',target:'b'},{id:'ac',source:'a',target:'c'},{id:'ancestor',source:'left',target:'a'},{id:'dangling',source:'a',target:'missing'}];
  const projected=[{id:'ab1',source:'left',target:'right'},{id:'ab2',source:'left',target:'right'},{id:'ac',source:'root',target:'other'}];
  const adapter=createForceLayoutAdapter({iterations:2,pinned:['a','b','c']});
  expect(await adapter(graph(nodes,source),context())).toEqual(await adapter(graph(nodes,projected),context()));
});
it('uses host-measured sizes for collision without writing those sizes into graph records', async () => {
  const input=graph([{id:'a',label:'A',position:{x:0,y:0}},{id:'b',label:'B',position:{x:0,y:0}}]);const calls:string[]=[];
  const result=await createForceLayoutAdapter({size:node=>{calls.push(node.id);return {width:500,height:200}}})(input,context());
  expect(calls).toEqual(['a','b']);expect(result.every(item=>item.width===undefined&&item.height===undefined)).toBe(true);
  const [a,b]=result.map(item=>item.position);expect(Math.abs(a!.x-b!.x)>=500 || Math.abs(a!.y-b!.y)>=200).toBe(true);
});
it('rejects invalid host dimensions and observes cancellation from the size callback', async () => {
  const input=graph([node('a'),node('b')]);await expect(createForceLayoutAdapter({size:()=>({width:NaN,height:30})})(input,context())).rejects.toThrow(/geometry/);
  const controller=new AbortController();const calls:string[]=[];await expect(createForceLayoutAdapter({size:item=>{calls.push(item.id);controller.abort();return {width:40,height:30}}})(input,{signal:controller.signal,direction:'down'})).rejects.toMatchObject({name:'AbortError'});expect(calls).toEqual(['a']);
});
it('expands a pinned group using measured child size without writing child measurement', async () => {
  const parent={...node('parent',40,50),width:100,height:80,group:{expanded:true}};const child={...node('child',10,10),parentId:'parent'};
  const result=await createForceLayoutAdapter({iterations:1,pinned:['parent','child'],size:item=>item.id==='parent'?{width:100,height:80}:{width:120,height:60}})(graph([parent,child]),context());
  expect(result.find(item=>item.id==='parent')).toMatchObject({position:{x:40,y:50},width:146,height:86});expect(result.find(item=>item.id==='child')).toEqual({id:'child',position:{x:10,y:10}});
});
