// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { bindWorkflowFreehandPointEditor, getWorkflowFreehandPoints, planWorkflowFreehandPoints } from '../whiteboard-point-editor.js';
import { createWorkflowCanvas, type WorkflowCanvasNode, type WorkflowCanvasEdge } from '../canvas.js';
import type { PathEditPlan } from '../path-editing.js';
import { createWorkflowHistory } from '../history.js';
import { resolveWorkflowHierarchy } from '../hierarchy.js';

const stroke = { id: 'stroke', label: 'Stroke', type: 'whiteboard-freehand', selected: true, parentId: 'group', position: { x: 10, y: 20 }, origin: [0.5, 0.5] as [number, number], width: 100, height: 60, data: { other: 'kept', whiteboard: { kind: 'freehand', points: [{ x: 0, y: 0 }, { x: 50, y: 30 }], originalWidth: 50, originalHeight: 30 } } };
it.each([false, true])('refreshes point controls without copying edges when node snapshots are available (fallback=%s)', async fallback => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ ...stroke, parentId: undefined }], edges: [] }, { jumps: false });
  const editor = bindWorkflowFreehandPointEditor(canvas, { request: () => 'accept' });
  const snapshot = vi.spyOn(canvas.graphState, 'getSnapshot');
  const originalNodes = canvas.graphState.getNodes;
  if (fallback) canvas.graphState.getNodes = undefined;
  try {
    editor.setPointLabel((_node, index) => `Point ${index + 1}`); await Promise.resolve();
    expect(host.querySelector('[data-freehand-point="0"]')?.getAttribute('aria-label')).toBe('Point 1');
    expect(snapshot).toHaveBeenCalledTimes(fallback ? 1 : 0);
  } finally { canvas.graphState.getNodes = originalNodes; editor.destroy(); canvas.destroy(); host.remove(); }
});
it('keeps point label callback data detached while refreshing after viewport changes', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ ...stroke, parentId: undefined }], edges: [] }, { jumps: false });
  const editor = bindWorkflowFreehandPointEditor(canvas, { request: () => 'accept' });
  const getNodes = vi.spyOn(canvas.graphState, 'getNodes' as keyof typeof canvas.graphState);
  try {
    editor.setPointLabel((node, index) => { (node.data as typeof stroke.data).other = 'mutated'; return `Point ${index + 1}`; });
    await Promise.resolve(); canvas.setViewport({ x: -20, y: -10, zoom: 2 }); await Promise.resolve();
    expect(getNodes).toHaveBeenCalled(); expect((canvas.graphState.getNode('stroke')?.data as typeof stroke.data).other).toBe('kept');
    expect(host.querySelector('[data-freehand-point="1"]')?.getAttribute('aria-label')).toBe('Point 2');
  } finally { editor.destroy(); canvas.destroy(); host.remove(); }
});
it('updates localized point labels for locale and node changes without remounting or losing focus', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ ...stroke, parentId: undefined }], edges: [] }, { jumps: false });
  const editor = bindWorkflowFreehandPointEditor(canvas, { request: () => 'accept', pointLabel: (node, index) => `Điểm ${index + 1}: ${node.label}` });
  try {
    const button = host.querySelector<HTMLButtonElement>('[data-freehand-point="0"]')!;
    expect(button.getAttribute('aria-label')).toBe('Điểm 1: Stroke'); button.focus();
    canvas.graphState.updateNode('stroke', { label: 'Nét vẽ' }); await Promise.resolve();
    expect(button.getAttribute('aria-label')).toBe('Điểm 1: Nét vẽ');
    editor.setPointLabel((node, index) => `Point ${index + 1}: ${node.label}`); await Promise.resolve();
    expect(button.getAttribute('aria-label')).toBe('Point 1: Nét vẽ');
    expect(host.querySelector('[data-freehand-point="0"]')).toBe(button);
    expect(document.activeElement).toBe(button);
    editor.setPointLabel(); await Promise.resolve();
    expect(button.getAttribute('aria-label')).toBe('Move freehand point 1 of Nét vẽ');
  } finally { editor.destroy(); canvas.destroy(); host.remove(); }
});
it('edits and expands an ordinary parent under the explicit subflow policy', () => {
  const parent: WorkflowCanvasNode = { id: 'group', label: 'Parent', position: { x: 100, y: 100 }, width: 100, height: 100 };
  const child: WorkflowCanvasNode = { ...stroke, origin: [0, 0], position: { x: 10, y: 10 }, width: 40, height: 40, expandParent: true };
  const graph = { nodes: [parent, child], edges: [] as WorkflowCanvasEdge[] };
  const bounds = { x: 110, y: 110, width: 40, height: 40 }; const points = [{ x: 90, y: 90 }, { x: 150, y: 150 }];
  expect(() => planWorkflowFreehandPoints(graph, 'stroke', bounds, points)).toThrow(/invalid hierarchy/);
  const plan = planWorkflowFreehandPoints(graph, 'stroke', bounds, points, [0, 0], undefined, undefined, undefined, { parentPolicy: 'any-node' });
  expect(resolveWorkflowHierarchy(plan.after.nodes, [], { parentPolicy: 'any-node' }).rects.get('stroke')).toMatchObject({ x: 90, y: 90 });
  expect(plan.after.nodes.find(node => node.id === 'group')?.position).toEqual({ x: 90, y: 90 });
});
it('edits resized nested freehand points in flow space preserving origin, metadata and source graph', () => {
  const bounds = { x: 110, y: 220, width: 100, height: 60 }; const graph = { nodes: [stroke], edges: [] };
  expect(getWorkflowFreehandPoints(stroke, bounds)).toEqual([{ x: 110, y: 220 }, { x: 210, y: 280 }]);
  const plan = planWorkflowFreehandPoints(graph, 'stroke', bounds, [{ x: 100, y: 210 }, { x: 210, y: 280 }]);
  expect(plan.after.nodes[0]).toMatchObject({ id: 'stroke', parentId: 'group', position: { x: 5, y: 15 }, width: 110, height: 70, data: { other: 'kept', whiteboard: { points: [{ x: 0, y: 0 }, { x: 110, y: 70 }] } } });
  expect(graph.nodes[0]).toEqual(stroke);
  expect(() => planWorkflowFreehandPoints(graph, 'stroke', bounds, [{ x: Infinity, y: 0 }])).toThrow();
});

it('moves selected handles by keyboard and honors host rejection and history', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ ...stroke, parentId: undefined }], edges: [] }, { jumps: false });
  const history = createWorkflowHistory(canvas.graphState); let decision: 'accept' | 'reject' | 'defer' = 'accept'; const outcome = vi.fn();
  const editor = bindWorkflowFreehandPointEditor(canvas, { request: () => decision, transact: operation => { history.begin(); try { const result = operation(); history.commit(); return result; } catch (error) { history.cancel(); throw error; } }, onOutcome: outcome });
  try {
    const button = host.querySelector<HTMLButtonElement>('[data-freehand-point="0"]')!; expect(button.getAttribute('aria-label')).toContain('point 1');
    const before = canvas.getSnapshot(); button.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); await Promise.resolve();
    expect(outcome).toHaveBeenLastCalledWith('committed'); expect(canvas.getSnapshot()).not.toEqual(before);
    expect(history.undo(() => 'accept')).toBe('committed'); expect(canvas.getSnapshot()).toEqual(before);
    expect(history.redo(() => 'accept')).toBe('committed'); const committed = canvas.getSnapshot();
    decision = 'defer'; button.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); expect(outcome).toHaveBeenLastCalledWith('proposed'); expect(canvas.getSnapshot()).toEqual(committed);
    decision = 'reject'; button.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); expect(outcome).toHaveBeenLastCalledWith('cancelled'); expect(canvas.getSnapshot()).toEqual(committed);
  } finally { editor.destroy(); history.dispose(); canvas.destroy(); host.remove(); }
});

it('cancels a stale pointer gesture without overwriting a newer host update and removes controls on cleanup', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ ...stroke, parentId: undefined }], edges: [] }, { jumps: false });
  const error = vi.fn(); const request = vi.fn(() => 'accept' as const);
  const editor = bindWorkflowFreehandPointEditor(canvas, { request, onError: error });
  const pointer = (type: string, x: number) => { const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x }); Object.defineProperty(event, 'pointerId', { value: 7 }); return event; };
  try {
    const button = host.querySelector<HTMLButtonElement>('[data-freehand-point="0"]')!;
    button.dispatchEvent(pointer('pointerdown', 0)); window.dispatchEvent(pointer('pointermove', 20));
    canvas.graphState.updateNode('stroke', { label: 'Host update' });
    window.dispatchEvent(pointer('pointerup', 20));
    expect(error).toHaveBeenCalled(); expect(request).not.toHaveBeenCalled(); expect(canvas.graphState.getNode('stroke')?.label).toBe('Host update');
    await Promise.resolve(); editor.destroy(); expect(host.querySelector('[data-freehand-point]')).toBeNull();
    window.dispatchEvent(pointer('pointermove', 40));
  } finally { editor.destroy(); canvas.destroy(); host.remove(); }
});

it('uses configured default origin and refuses a changed policy during a pointer edit', () => {
  const host = document.createElement('div'); document.body.append(host);
  const node = { ...stroke, parentId: undefined, origin: undefined };
  const canvas = createWorkflowCanvas(host, { nodes: [node], edges: [] }, { jumps: false, nodeOrigin: [0.5, 0.5] });
  const error = vi.fn(); const request = vi.fn(() => 'accept' as const);
  const editor = bindWorkflowFreehandPointEditor(canvas, { request, onError: error });
  const pointer = (type: string, x: number) => { const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x }); Object.defineProperty(event, 'pointerId', { value: 3 }); return event; };
  try {
    const policy = canvas.getNodeGeometryPolicy(); (policy.nodeOrigin as unknown as number[])[0] = 0; expect(canvas.getNodeGeometryPolicy().nodeOrigin).toEqual([0.5, 0.5]);
    const before = canvas.graphState.getSnapshot(); const bounds = canvas.getNodeAbsoluteBounds('stroke')!;
    const points = getWorkflowFreehandPoints(before.nodes[0]!, bounds); points[0]!.x -= 10;
    const plan = planWorkflowFreehandPoints(before, 'stroke', bounds, points, canvas.getNodeGeometryPolicy().nodeOrigin);
    expect(plan.after.nodes[0]!.position.x).toBe(before.nodes[0]!.position.x - 5);
    const button = host.querySelector<HTMLButtonElement>('[data-freehand-point="0"]')!;
    button.dispatchEvent(pointer('pointerdown', 0)); canvas.setNodeGeometryPolicy({ nodeOrigin: [0, 0] }); window.dispatchEvent(pointer('pointerup', 20));
    expect(error).toHaveBeenCalled(); expect(request).not.toHaveBeenCalled(); expect(canvas.getSnapshot()).toEqual(before);
  } finally { editor.destroy(); canvas.destroy(); host.remove(); }
});

it('commits a pointer point move and removes editing controls when disabled', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ ...stroke, parentId: undefined }], edges: [] }, { jumps: false }); const outcome = vi.fn();
  const editor = bindWorkflowFreehandPointEditor(canvas, { request: () => 'accept', onOutcome: outcome });
  const pointer = (type: string, x: number) => { const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x }); Object.defineProperty(event, 'pointerId', { value: 9 }); return event; };
  try {
    const before = canvas.getSnapshot(); const button = host.querySelector<HTMLButtonElement>('[data-freehand-point="0"]')!;
    button.dispatchEvent(pointer('pointerdown', 0)); window.dispatchEvent(pointer('pointermove', 20));
    expect(canvas.getSnapshot()).toEqual(before); expect(button.style.transform).toContain('translate');
    window.dispatchEvent(pointer('pointerup', 20)); expect(outcome).toHaveBeenCalledWith('committed'); expect(canvas.getSnapshot()).not.toEqual(before);
    editor.setEnabled(false); await Promise.resolve(); expect(host.querySelector('[data-freehand-point]')).toBeNull();
  } finally { editor.destroy(); canvas.destroy(); host.remove(); }
});
it.each([false,true])('leaves host-cancelled point pointerdown to the host and handles the next gesture (controlled=%s)', controlled => {
  const host=document.createElement('div'); document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{...stroke,parentId:undefined}],edges:[]},{jumps:false,controlled:{nodes:controlled}});
  const request=vi.fn(()=>controlled ? 'defer' as const : 'accept' as const); const editor=bindWorkflowFreehandPointEditor(canvas,{request});
  const bubble=vi.fn(),cancel=(event:Event)=>event.preventDefault(); document.addEventListener('pointerdown',cancel,true); host.addEventListener('pointerdown',bubble);
  const pointer=(type:string,x:number)=>{const event=new MouseEvent(type,{bubbles:true,cancelable:true,button:0,clientX:x});Object.defineProperty(event,'pointerId',{value:9});return event;};
  try {
    const before=canvas.getSnapshot(); const button=host.querySelector<HTMLButtonElement>('[data-freehand-point="0"]')!;
    const down=pointer('pointerdown',0);button.dispatchEvent(down);window.dispatchEvent(pointer('pointermove',20));window.dispatchEvent(pointer('pointerup',20));
    expect(down.defaultPrevented).toBe(true);expect(bubble).toHaveBeenCalledOnce();expect(request).not.toHaveBeenCalled();expect(canvas.getSnapshot()).toEqual(before);
    document.removeEventListener('pointerdown',cancel,true);button.dispatchEvent(pointer('pointerdown',0));window.dispatchEvent(pointer('pointermove',20));window.dispatchEvent(pointer('pointerup',20));
    expect(request).toHaveBeenCalledOnce(); if(controlled)expect(canvas.getSnapshot()).toEqual(before);else expect(canvas.getSnapshot()).not.toEqual(before);
  } finally {document.removeEventListener('pointerdown',cancel,true);editor.destroy();canvas.destroy();host.remove();}
});
it.each([false,true])('leaves an unowned secondary touch to the host, then accepts a primary touch (controlled=%s)', controlled => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{...stroke,parentId:undefined}],edges:[]},{jumps:false,controlled:{nodes:controlled}});
  const request=vi.fn(()=>controlled ? 'defer' as const : 'accept' as const),editor=bindWorkflowFreehandPointEditor(canvas,{request}),bubble=vi.fn();host.addEventListener('pointerdown',bubble);
  const pointer=(type:string,x:number,id:number,primary:boolean)=>{const event=new MouseEvent(type,{bubbles:true,cancelable:true,button:0,clientX:x});Object.defineProperties(event,{pointerId:{value:id},pointerType:{value:'touch'},isPrimary:{value:primary}});return event;};
  try {
    const button=host.querySelector<HTMLButtonElement>('[data-freehand-point="0"]')!,before=canvas.getSnapshot();
    const secondary=pointer('pointerdown',0,2,false);button.dispatchEvent(secondary);window.dispatchEvent(pointer('pointermove',20,2,false));window.dispatchEvent(pointer('pointerup',20,2,false));
    expect(secondary.defaultPrevented).toBe(false);expect(bubble).toHaveBeenCalledOnce();expect(request).not.toHaveBeenCalled();expect(canvas.getSnapshot()).toEqual(before);
    button.dispatchEvent(pointer('pointerdown',0,3,true));window.dispatchEvent(pointer('pointermove',20,3,true));window.dispatchEvent(pointer('pointerup',20,3,true));expect(request).toHaveBeenCalledOnce();if(controlled)expect(canvas.getSnapshot()).toEqual(before);else expect(canvas.getSnapshot()).not.toEqual(before);
  } finally {editor.destroy();canvas.destroy();host.remove();}
});

it('rejects point moves that cannot be represented inside the node extent', () => {
  const host = document.createElement('div'); document.body.append(host);
  const node = { ...stroke, parentId: undefined, origin: [0, 0] as [number, number], position: { x: 0, y: 0 }, extent: [[0, 0], [120, 80]] as [[number, number], [number, number]] };
  const canvas = createWorkflowCanvas(host, { nodes: [node], edges: [] }, { jumps: false }); const error = vi.fn(); const request = vi.fn(() => 'accept' as const);
  const editor = bindWorkflowFreehandPointEditor(canvas, { request, onError: error });
  try {
    const before = canvas.getSnapshot(); host.querySelector<HTMLButtonElement>('[data-freehand-point="0"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(error).toHaveBeenCalled(); expect(request).not.toHaveBeenCalled(); expect(canvas.getSnapshot()).toEqual(before);
  } finally { editor.destroy(); canvas.destroy(); host.remove(); }
});


it('expands parent and ancestors atomically without moving untouched siblings', () => {
  const group = { id: 'group', label: 'Group', position: { x: 100, y: 100 }, width: 100, height: 100, parentId: 'outer', expandParent: true, group: { expanded: true } };
  const outer = { id: 'outer', label: 'Outer', position: { x: 0, y: 0 }, width: 200, height: 200, group: { expanded: true } };
  const node = { ...stroke, origin: [0, 0] as [number, number], position: { x: 10, y: 10 }, width: 40, height: 40, extent: 'parent' as const, expandParent: true };
  const sibling = { id: 'other', label: 'Other', position: { x: 60, y: 60 }, parentId: 'group', width: 10, height: 10 };
  const graph = { nodes: [outer, group, node, sibling], edges: [] };
  const before = resolveWorkflowHierarchy(graph.nodes).rects;
  const bounds = before.get('stroke')!; const points = getWorkflowFreehandPoints(node, bounds); points[0] = { x: -20, y: -20 };
  const plan = planWorkflowFreehandPoints(graph, 'stroke', bounds, points, [0, 0], before.get('group'), before);
  const after = resolveWorkflowHierarchy(plan.after.nodes).rects;
  expect(after.get('group')).toMatchObject({ x: -20, y: -20, width: 220, height: 220 });
  expect(after.get('other')).toEqual(before.get('other'));
  expect(after.get('stroke')!.x).toBe(-20); expect(after.get('stroke')!.y).toBe(-20);
  expect(after.get('outer')).toMatchObject({ x: -20, y: -20, width: 220, height: 220 });
  expect(plan.after.nodes.find(item => item.id === 'stroke')?.data).toMatchObject({ other: 'kept' });
  expect(graph.nodes[1]!.position).toEqual({ x: 100, y: 100 });
  expect(() => planWorkflowFreehandPoints(graph, 'stroke', bounds, points, [0, 0], before.get('group'), before, [[90, 90], [500, 500]])).toThrow(/extent/i);
});

it('defers an expanded parent edit as one proposal without mutating the graph', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const group = { id: 'group', label: 'Group', position: { x: 100, y: 100 }, width: 100, height: 100, group: { expanded: true } };
  const node = { ...stroke, origin: [0, 0] as [number, number], position: { x: 0, y: 0 }, width: 40, height: 40, extent: 'parent' as const, expandParent: true };
  const canvas = createWorkflowCanvas(host, { nodes: [group, node], edges: [] }, { jumps: false, controlled: { nodes: true } });
  const request = vi.fn((_plan: PathEditPlan<WorkflowCanvasNode, WorkflowCanvasEdge>) => 'defer' as const); const outcome = vi.fn(); const editor = bindWorkflowFreehandPointEditor(canvas, { request, onOutcome: outcome });
  try {
    const before = canvas.getSnapshot(); const button = host.querySelector<HTMLButtonElement>('[data-freehand-point="0"]')!;
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(outcome).toHaveBeenCalledWith('proposed'); expect(canvas.getSnapshot()).toEqual(before);
    const proposal = request.mock.calls[0]![0]; expect(proposal.after.nodes.find(item => item.id === 'group')!.position.x).toBe(99);
    expect(proposal.after.nodes.find(item => item.id === 'stroke')!.width).toBe(41);
  } finally { editor.destroy(); canvas.destroy(); host.remove(); }
});

it('undoes and redoes a parent expansion and freehand edit as one transaction', () => {
  const host = document.createElement('div'); document.body.append(host);
  const group = { id: 'group', label: 'Group', position: { x: 100, y: 100 }, width: 100, height: 100, group: { expanded: true } };
  const node = { ...stroke, origin: [0, 0] as [number, number], position: { x: 0, y: 0 }, width: 40, height: 40, extent: 'parent' as const, expandParent: true };
  const canvas = createWorkflowCanvas(host, { nodes: [group, node], edges: [] }, { jumps: false }); const history = createWorkflowHistory(canvas.graphState);
  const editor = bindWorkflowFreehandPointEditor(canvas, { request: () => 'accept', transact: operation => { history.begin(); try { const value = operation(); history.commit(); return value; } catch (error) { history.cancel(); throw error; } } });
  try {
    const before = canvas.getSnapshot(); host.querySelector<HTMLButtonElement>('[data-freehand-point="0"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    const after = canvas.getSnapshot(); expect(after).not.toEqual(before); expect(after.nodes.find(item => item.id === 'group')!.position.x).toBe(99);
    expect(history.undo(() => 'accept')).toBe('committed'); expect(canvas.getSnapshot()).toEqual(before);
    expect(history.redo(() => 'accept')).toBe('committed'); expect(canvas.getSnapshot()).toEqual(after);
  } finally { editor.destroy(); history.dispose(); canvas.destroy(); host.remove(); }
});

it('refuses fabricated or delayed transaction outcomes without running a late edit', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ ...stroke, parentId: undefined }], edges: [] }, { jumps: false });
  let delayed: (() => 'committed' | 'cancelled' | 'proposed') | undefined; const error = vi.fn(); const outcome = vi.fn();
  const editor = bindWorkflowFreehandPointEditor(canvas, { request: () => 'accept', transact: operation => { delayed = operation; return 'committed'; }, onError: error, onOutcome: outcome });
  try {
    const before = canvas.getSnapshot(); host.querySelector<HTMLButtonElement>('[data-freehand-point="0"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(error).toHaveBeenCalled(); expect(outcome).not.toHaveBeenCalled(); expect(canvas.getSnapshot()).toEqual(before);
    expect(() => delayed!()).toThrow(/once synchronously/i); expect(canvas.getSnapshot()).toEqual(before);
  } finally { editor.destroy(); canvas.destroy(); host.remove(); }
});

it('does not report success when a transaction wrapper throws after committing', () => {
  const host = document.createElement('div'); document.body.append(host); const failure = new Error('history write failed');
  const canvas = createWorkflowCanvas(host, { nodes: [{ ...stroke, parentId: undefined }], edges: [] }, { jumps: false });
  const error = vi.fn(); const outcome = vi.fn(); const editor = bindWorkflowFreehandPointEditor(canvas, { request: () => 'accept', transact: operation => { operation(); throw failure; }, onError: error, onOutcome: outcome });
  try {
    const before = canvas.getSnapshot(); host.querySelector<HTMLButtonElement>('[data-freehand-point="0"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(error).toHaveBeenCalledWith(failure); expect(outcome).not.toHaveBeenCalled(); expect(canvas.getSnapshot()).not.toEqual(before);
  } finally { editor.destroy(); canvas.destroy(); host.remove(); }
});

it('cancels point dragging on window blur or lost capture without committing and permits a new gesture', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, {nodes:[{...stroke, parentId:undefined}], edges:[]}, {jumps:false});
  const request = vi.fn(() => 'accept' as const); const editor = bindWorkflowFreehandPointEditor(canvas, {request});
  const pointer = (type: string, x: number) => { const event = new MouseEvent(type, {bubbles:true, button:0, clientX:x}); Object.defineProperty(event, 'pointerId', {value:9}); return event; };
  try {
    const before = canvas.getSnapshot(); const button = host.querySelector<HTMLButtonElement>('[data-freehand-point="0"]')!;
    button.dispatchEvent(pointer('pointerdown', 0)); window.dispatchEvent(pointer('pointermove', 20)); expect(button.style.transform).toContain('translate');
    window.dispatchEvent(new Event('blur')); expect(button.style.transform).toBe(''); window.dispatchEvent(pointer('pointerup', 20));
    expect(canvas.getSnapshot()).toEqual(before); expect(request).not.toHaveBeenCalled();
    button.dispatchEvent(pointer('pointerdown', 0)); window.dispatchEvent(pointer('pointermove', 10)); window.dispatchEvent(pointer('lostpointercapture', 10));
    expect(button.style.transform).toBe(''); expect(canvas.getSnapshot()).toEqual(before); expect(request).not.toHaveBeenCalled();
    button.dispatchEvent(pointer('pointerdown', 0)); window.dispatchEvent(pointer('pointerup', 10)); expect(request).toHaveBeenCalledTimes(1);
    await Promise.resolve();
  } finally { editor.destroy(); canvas.destroy(); host.remove(); }
});

it('preserves system key chords and composition while retaining Shift+Arrow editing', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, {nodes:[{...stroke, parentId:undefined}], edges:[]}, {jumps:false});
  const request = vi.fn(() => 'accept' as const); const editor = bindWorkflowFreehandPointEditor(canvas, {request});
  try {
    const button = host.querySelector<HTMLButtonElement>('[data-freehand-point="0"]')!; const before = canvas.getSnapshot();
    for (const init of [{ctrlKey:true}, {metaKey:true}, {altKey:true}, {isComposing:true}]) {
      const event = new KeyboardEvent('keydown', {key:'ArrowRight', bubbles:true, cancelable:true, ...init}); button.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false); expect(canvas.getSnapshot()).toEqual(before);
    }
    const consumed = new KeyboardEvent('keydown', {key:'ArrowRight', bubbles:true, cancelable:true}); consumed.preventDefault(); button.dispatchEvent(consumed);
    expect(request).not.toHaveBeenCalled();
    const shift = new KeyboardEvent('keydown', {key:'ArrowRight', shiftKey:true, bubbles:true, cancelable:true}); button.dispatchEvent(shift);
    expect(shift.defaultPrevented).toBe(true); expect(request).toHaveBeenCalledTimes(1); expect(canvas.getSnapshot()).not.toEqual(before);
  } finally { editor.destroy(); canvas.destroy(); host.remove(); }
});

it('keeps the point dot 14px while using Beehexa mouse and touch targets across zoom changes', async () => {
  const original = window.matchMedia; let coarse = false; const listeners = new Set<() => void>();
  Object.defineProperty(window, 'matchMedia', {configurable:true, value: () => ({get matches() {return coarse;}, addEventListener(_type:string, listener:() => void) {listeners.add(listener);}, removeEventListener(_type:string, listener:() => void) {listeners.delete(listener);}})});
  const host = document.createElement('div'); host.style.setProperty('--bh-size-target-touch','3rem'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, {nodes:[{...stroke,parentId:undefined}],edges:[]}, {jumps:false}); const editor = bindWorkflowFreehandPointEditor(canvas, {request:() => 'accept'});
  try {
    await Promise.resolve(); const button = host.querySelector<HTMLButtonElement>('[data-freehand-point="0"]')!;
    // jsdom does not compute inherited custom properties on descendants.
    button.parentElement!.style.setProperty('--bh-size-target-touch', '3rem');
    const wrapper = button.closest<HTMLElement>('[data-workflow-control-owner]')!; const dot = button.querySelector<HTMLElement>('span')!;
    expect(wrapper.style.width).toBe('24px'); expect(parseFloat(dot.style.width)).toBeCloseTo(100 * 14 / 24); button.focus();
    coarse = true; for (const listener of listeners) listener(); await Promise.resolve(); expect(wrapper.style.width).toBe('48px'); expect(parseFloat(dot.style.width)).toBeCloseTo(100 * 14 / 48); expect(document.activeElement).toBe(button);
    canvas.setViewport({x:0,y:0,zoom:2}); await Promise.resolve(); expect(wrapper.style.width).toBe('24px'); expect(parseFloat(dot.style.width)).toBeCloseTo(100 * 14 / 48);
  } finally { editor.destroy(); canvas.destroy(); host.remove(); Object.defineProperty(window,'matchMedia',{configurable:true,value:original}); }
  expect(listeners.size).toBe(0);
});

it('updates focused point hit areas when the theme token changes', async () => {
  const originalObserver = window.ResizeObserver; const originalMedia = window.matchMedia;
  const observers: Array<{ callback: ResizeObserverCallback; target?: Element; disconnected: boolean }> = [];
  class Observer {
    entry: typeof observers[number];
    constructor(callback: ResizeObserverCallback) { this.entry = { callback, disconnected: false }; observers.push(this.entry); }
    observe(target: Element) { this.entry.target = target; }
    unobserve() {}
    disconnect() { this.entry.disconnected = true; }
  }
  Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: Observer });
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) });
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, {nodes:[{...stroke,parentId:undefined}],edges:[]}, {jumps:false});
  const editor = bindWorkflowFreehandPointEditor(canvas, {request:() => 'accept'});
  try {
    await Promise.resolve(); const button = host.querySelector<HTMLButtonElement>('[data-freehand-point="0"]')!;
    const container = button.parentElement!; const wrapper = button.closest<HTMLElement>('[data-workflow-control-owner]')!;
    const observer = observers.find(item => item.target?.hasAttribute('data-freehand-sizing-probe'))!;
    expect(observer).toBeDefined(); button.focus(); container.style.setProperty('--bh-size-target-touch', '4rem');
    observer.callback([], {} as ResizeObserver); await Promise.resolve();
    expect(wrapper.style.width).toBe('64px'); expect(document.activeElement).toBe(button);
    editor.destroy(); expect(observer.disconnected).toBe(true);
  } finally { editor.destroy(); canvas.destroy(); host.remove(); Object.defineProperty(window, 'ResizeObserver', {configurable:true,value:originalObserver}); Object.defineProperty(window, 'matchMedia', {configurable:true,value:originalMedia}); }
});

it('chooses the nearest visible point, cycles coincident points and respects an intervening control', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const node = {...stroke, parentId:undefined, origin:[0,0] as [number,number], position:{x:0,y:0}, width:100,height:100, data:{whiteboard:{kind:'freehand',points:[{x:0,y:0},{x:5,y:0},{x:5,y:0}],originalWidth:100,originalHeight:100}}};
  const canvas = createWorkflowCanvas(host, {nodes:[node],edges:[]}, {jumps:false}); const editor = bindWorkflowFreehandPointEditor(canvas, {request:() => 'accept'});
  const previous = document.elementsFromPoint;
  const pointer = (type:string,x:number) => { const event = new MouseEvent(type,{bubbles:true,button:0,clientX:x,clientY:0}); Object.defineProperty(event,'pointerId',{value:9}); return event; };
  try {
    await Promise.resolve(); const list = [...host.querySelectorAll<HTMLButtonElement>('[data-freehand-point]')]; const blocker = document.createElement('button');
    Object.defineProperty(document,'elementsFromPoint',{configurable:true,value:() => [list[0],list[1],list[2]]});
    list[0]!.dispatchEvent(pointer('pointerdown',5)); expect(document.activeElement).toBe(list[1]); window.dispatchEvent(pointer('pointerup',5)); await Promise.resolve();
    list[0]!.dispatchEvent(pointer('pointerdown',5)); expect(document.activeElement).toBe(list[2]); window.dispatchEvent(pointer('pointerup',5)); await Promise.resolve();
    blocker.dataset.freehandPoint = '0'; blocker.dataset.freehandOwner = 'foreign-binding';
    Object.defineProperty(document,'elementsFromPoint',{configurable:true,value:() => [list[0],blocker,list[1],list[2]]});
    list[0]!.dispatchEvent(pointer('pointerdown',5)); expect(document.activeElement).toBe(list[0]); window.dispatchEvent(pointer('pointercancel',5));
  } finally { Object.defineProperty(document,'elementsFromPoint',{configurable:true,value:previous}); editor.destroy(); canvas.destroy(); host.remove(); }
});

it('cancels pointer preview before committing a keyboard point move', async () => {
  const host=document.createElement('div'); document.body.append(host); const canvas=createWorkflowCanvas(host,{nodes:[{...stroke,parentId:undefined}],edges:[]},{jumps:false});
  const request=vi.fn(() => 'accept' as const); const editor=bindWorkflowFreehandPointEditor(canvas,{request});
  const pointer=(type:string,x:number)=>{const event=new MouseEvent(type,{bubbles:true,button:0,clientX:x});Object.defineProperty(event,'pointerId',{value:9});return event;};
  try {
    const button=host.querySelector<HTMLButtonElement>('[data-freehand-point="0"]')!; button.dispatchEvent(pointer('pointerdown',0)); window.dispatchEvent(pointer('pointermove',20)); expect(button.style.transform).toContain('translate');
    button.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true})); expect(button.style.transform).toBe(''); window.dispatchEvent(pointer('pointerup',20)); await Promise.resolve(); expect(request).toHaveBeenCalledTimes(1);
  } finally {editor.destroy();canvas.destroy();host.remove();}
});
it.each([
  { original: .5, expected: {x:12.5,y:22.5} },
  { original: 0, expected: {x:12.5,y:22.5} },
  { original: undefined, expected: {x:10.25,y:20.25} },
  { original: null, expected: {x:10.25,y:20.25} },
  { original: 2, expected: {x:11.25,y:21.25} },
])('maps renderer-compatible original size $original to its visible point', ({original,expected}) => {
  const node: WorkflowCanvasNode = { id:'a', label:'A', type:'whiteboard-freehand', position:{x:10,y:20}, width:10, height:10, data:{whiteboard:{kind:'freehand',points:[{x:.25,y:.25}],originalWidth:original,originalHeight:original,style:{tone:'red'}}} };
  const bounds={x:10,y:20,width:10,height:10};
  expect(getWorkflowFreehandPoints(node,bounds)).toEqual([expected]);
  const plan=planWorkflowFreehandPoints({nodes:[node],edges:[]},'a',bounds,[expected]);
  expect((plan.after.nodes[0]!.data as any).whiteboard.style).toEqual({tone:'red'});
});
it('matches the renderer for zero displayed dimensions and rejects invalid original dimensions', () => {
  const node: WorkflowCanvasNode = {id:'a',label:'A',type:'whiteboard-freehand',position:{x:0,y:0},data:{whiteboard:{kind:'freehand',points:[{x:.25,y:.25}],originalWidth:.5,originalHeight:.5}}};
  expect(getWorkflowFreehandPoints(node,{x:10,y:20,width:0,height:0})).toEqual([{x:10,y:20}]);
  for (const value of [-1,NaN,Infinity,'1']) {
    const invalid={...node,data:{whiteboard:{kind:'freehand',points:[{x:.25,y:.25}],originalWidth:value,originalHeight:1}}};
    expect(()=>getWorkflowFreehandPoints(invalid,{x:0,y:0,width:10,height:10})).toThrow();
  }
});
it('proposes a point edit at the rendered location for a controlled fractional viewBox', () => {
  const host=document.createElement('div'); document.body.append(host);
  const node: WorkflowCanvasNode={id:'a',label:'A',type:'whiteboard-freehand',selected:true,position:{x:0,y:0},width:100,height:100,data:{whiteboard:{kind:'freehand',points:[{x:.25,y:.25}],originalWidth:.5,originalHeight:.5,style:{tone:'red'}}}};
  const canvas=createWorkflowCanvas(host,{nodes:[node],edges:[]},{jumps:false,controlled:{nodes:true}});
  const request=vi.fn((_plan:PathEditPlan<WorkflowCanvasNode,WorkflowCanvasEdge>)=>'defer' as const);const editor=bindWorkflowFreehandPointEditor(canvas,{request});
  try {
    const before=canvas.getSnapshot();host.querySelector<HTMLButtonElement>('[data-freehand-point="0"]')!.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
    expect(canvas.getSnapshot()).toEqual(before);const after=request.mock.calls[0]![0].after.nodes[0]!;
    expect(getWorkflowFreehandPoints(after,{x:after.position.x,y:after.position.y,width:after.width!,height:after.height!})).toEqual([{x:26,y:25}]);
    expect((after.data as any).whiteboard.style).toEqual({tone:'red'});
  } finally {editor.destroy();canvas.destroy();host.remove();}
});
