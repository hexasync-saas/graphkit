// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasGraph, type WorkflowCanvasRendererContext, type WorkflowConnectionLineContext } from '../canvas.js';
import { createWorkflowRendererRegistry } from '../renderer-registry.js';

const graph = (): WorkflowCanvasGraph => ({
  nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, handles: [{ id: 'out', kind: 'source', side: 'right' }] },
    { id: 'b', label: 'B', position: { x: 200, y: 0 }, handles: [{ id: 'in', kind: 'target', side: 'left' }] },
    { id: 'c', label: 'C', position: { x: 400, y: 0 }, handles: [{ id: 'in', kind: 'target', side: 'left' }] },
  ], edges: [{ id: 'old', source: 'a', sourceHandle: 'out', target: 'b', targetHandle: 'in', data: { kept: true } }],
});
const hosts: HTMLElement[] = [];
afterEach(() => { vi.restoreAllMocks(); for (const host of hosts.splice(0)) host.remove(); });
function mount(options: Parameters<typeof createWorkflowCanvas>[2] = {}) {
  const rect = (x: number, width: number) => ({ x, y: 0, left: x, right: x + width, top: 0, bottom: 20, width, height: 20, toJSON() {} });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const node = this.closest<HTMLElement>('[data-node-id]');
    const x = node?.dataset.nodeId === 'a' ? 0 : node?.dataset.nodeId === 'b' ? 200 : node?.dataset.nodeId === 'c' ? 400 : 0;
    if (this.dataset.handleKind) return rect(x + (this.dataset.handleKind === 'source' ? 100 : 0), 10);
    return rect(x, node ? 100 : 800);
  });
  const host = document.createElement('div'); document.body.append(host); hosts.push(host);
  const canvas = createWorkflowCanvas(host, graph(), { jumps: false, ...options });
  const handle = (node: string, kind: string) => host.querySelector<HTMLElement>(`[data-node-id="${node}"] [data-handle-kind="${kind}"]`)!;
  return { host, canvas, handle };
}
// Vitest returns an inherited spy from vi.spyOn(element, ...); give the element its own method so the spy covers only it.
function spyOnRect(element: HTMLElement) {
  Object.defineProperty(element, 'getBoundingClientRect', { configurable: true, writable: true, value: function (this: HTMLElement) { return HTMLElement.prototype.getBoundingClientRect.call(this); } });
  return vi.spyOn(element, 'getBoundingClientRect');
}
function pointer(type: string, x: number, y = 10): MouseEvent {
  const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y });
  Object.defineProperty(event, 'pointerId', { value: 7 });
  return event;
}

describe('canvas connections', () => {
  it.each([false, true])('leaves modified, composing and cancelled node handle keys to the host (controlled=%s)', controlled => {
    const { host, canvas, handle } = mount({ controlled: { edges: controlled } }); const endpoint = handle('a', 'source'); const bubbled = vi.fn(); host.addEventListener('keydown', bubbled);
    try {
      for (const init of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { isComposing: true }]) { const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init }); endpoint.dispatchEvent(event); expect(event.defaultPrevented).toBe(false); expect(canvas.getConnectionState()).toBeNull(); }
      const block = (event: Event) => event.preventDefault(); host.addEventListener('keydown', block, true); endpoint.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); host.removeEventListener('keydown', block, true);
      expect(canvas.getConnectionState()).toBeNull(); expect(bubbled).toHaveBeenCalledTimes(5);
      const accepted = new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, cancelable: true }); endpoint.dispatchEvent(accepted); expect(accepted.defaultPrevented).toBe(true); expect(canvas.getConnectionState()).not.toBeNull();
    } finally { canvas.destroy(); }
  });
  it('honors a cancelled key from a custom handle open shadow root', () => {
    const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {}); let child!: HTMLElement;
    registry.register('handle', 'custom', container => { const element=document.createElement('span');container.append(element);child=document.createElement('span');element.attachShadow({mode:'open'}).append(child);child.addEventListener('keydown',event=>event.preventDefault());return {update(){},dispose(){}}; });
    const base=graph();base.nodes[0]!.handles![0]!.type='custom';const host=document.createElement('div');document.body.append(host);hosts.push(host);const canvas=createWorkflowCanvas(host,base,{renderers:registry});const bubbled=vi.fn();host.addEventListener('keydown',bubbled);
    try {child.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,composed:true,cancelable:true}));expect(canvas.getConnectionState()).toBeNull();expect(bubbled).toHaveBeenCalledOnce();}finally{canvas.destroy();}
  });
  it.each([false, true])('leaves modified, composing and cancelled reconnect keys to the host (controlled=%s)', controlled => {
    const { host, canvas } = mount({ controlled: { edges: controlled } }); const endpoint = host.querySelector<SVGElement>('[data-reconnect-edge="old"][data-reconnect-endpoint="target"]')!; const bubbled = vi.fn(); host.addEventListener('keydown', bubbled);
    try {
      for (const init of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { isComposing: true }]) { const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init }); endpoint.dispatchEvent(event); expect(event.defaultPrevented).toBe(false); expect(canvas.getConnectionState()).toBeNull(); }
      const block = (event: Event) => event.preventDefault(); host.addEventListener('keydown', block, true); endpoint.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); host.removeEventListener('keydown', block, true);
      expect(canvas.getConnectionState()).toBeNull(); expect(bubbled).toHaveBeenCalledTimes(5);
      const accepted = new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, cancelable: true }); endpoint.dispatchEvent(accepted); expect(accepted.defaultPrevented).toBe(true); expect(canvas.getConnectionState()).not.toBeNull();
    } finally { canvas.destroy(); }
  });
  it.each(['builtin','custom'] as const)('hides and restores the %s preview while the source handle is unmeasurable', kind => {
    const dispose = vi.fn(); const events: string[] = [];
    const result = mount(kind === 'custom' ? {connection:{lineRenderer: container => { const path = document.createElementNS('http://www.w3.org/2000/svg','path'); path.dataset.customPreview = ''; container.append(path); return {update(){},dispose}; }}} : {});
    const source = result.handle('a','source'); const box = source.getBoundingClientRect(); let measurable = true;
    spyOnRect(source).mockImplementation(() => measurable ? box : {...box,width:0,height:0,right:box.left,bottom:box.top,toJSON(){return {};}});
    result.canvas.on('connection',event => events.push(event.type)); vi.useFakeTimers();
    try {
      source.click(); result.host.querySelector<HTMLElement>('.graphkit-canvas')!.dispatchEvent(pointer('pointermove',150));
      const visual = kind === 'custom' ? result.host.querySelector<SVGElement>('[data-custom-preview]')!.parentElement! : result.host.querySelector<SVGElement>('[data-connection-preview]')!;
      expect(visual.style.display).not.toBe('none'); measurable = false; result.canvas.updateNodeInternals('a'); vi.advanceTimersByTime(50);
      expect(visual.style.display).toBe('none'); expect(result.canvas.getConnectionState()).not.toBeNull(); expect(dispose).not.toHaveBeenCalled();
      measurable = true; result.canvas.updateNodeInternals('a'); vi.advanceTimersByTime(50);
      expect(visual.style.display).not.toBe('none'); expect(events.filter(type => type === 'connectionProgress')).toHaveLength(1); result.canvas.destroy();
      if (kind === 'custom') expect(dispose).toHaveBeenCalledOnce();
    } finally { vi.useRealTimers(); }
  });
  it.each([false,true])('refreshes a connection preview after source handle measurement changes without a progress event (controlled=%s)', controlled => {
    const contexts: number[] = []; const events: string[] = [];
    const result = mount({controlled:{nodes:controlled},connection:{line: context => { contexts.push(context.from.x); return `M${context.from.x} ${context.from.y} L${context.to.x} ${context.to.y}`; }}});
    const source = result.handle('a','source'); const base = source.getBoundingClientRect(); let offset = 0;
    spyOnRect(source).mockImplementation(() => ({...base,x:base.x+offset,left:base.left+offset,right:base.right+offset,toJSON(){return {};}}));
    result.canvas.on('connection',event => events.push(event.type)); vi.useFakeTimers();
    try {
      source.click(); result.host.querySelector<HTMLElement>('.graphkit-canvas')!.dispatchEvent(pointer('pointermove',150));
      const before = contexts.at(-1)!; const graph = result.canvas.getSnapshot(); offset = 100;
      result.canvas.setGraph({...graph,nodes:graph.nodes.map(node => node.id === 'a' ? {...node,position:{x:100,y:0}} : node)});
      vi.advanceTimersByTime(50);
      expect(contexts.at(-1)).toBe(before + 100); expect(events.filter(type => type === 'connectionProgress')).toHaveLength(1);
      result.canvas.destroy();
    } finally { vi.useRealTimers(); }
  });
  it('refreshes custom connection content after a viewport change and cancels pending refresh on gesture end', () => {
    const contexts: number[] = []; const dispose = vi.fn(); const events: string[] = [];
    const result = mount({connection:{lineRenderer:(_container,context) => { contexts.push(context.to.x); return {update(next) { contexts.push(next.to.x); },dispose}; }}});
    result.canvas.on('connection',event => events.push(event.type)); vi.useFakeTimers();
    try {
      result.handle('a','source').click(); result.host.querySelector<HTMLElement>('.graphkit-canvas')!.dispatchEvent(pointer('pointermove',150));
      result.canvas.setViewport({x:50,y:0,zoom:2}); vi.advanceTimersByTime(50);
      expect(contexts.at(-1)).toBe(50); expect(events.filter(type => type === 'connectionProgress')).toHaveLength(1);
      result.canvas.setViewport({x:60,y:0,zoom:2}); result.canvas.graphState.updateNode('a',{handles:[]});
      const stopped = contexts.length; vi.advanceTimersByTime(50); expect(contexts).toHaveLength(stopped); expect(dispose).toHaveBeenCalledOnce();
      result.canvas.destroy();
    } finally { vi.useRealTimers(); }
  });
  it('ends the active connection with error when an asynchronously refreshed line throws', () => {
    let calls = 0; const errors: string[] = []; const outcomes: string[] = [];
    const result = mount({onDiagnostic: error => errors.push(error.code),connection:{line:() => { if (++calls > 1) throw new Error('refresh failed'); return 'M0 0L1 1'; }}});
    result.canvas.on('connection',event => { if (event.type === 'clickConnectEnd') outcomes.push(event.outcome ?? ''); }); vi.useFakeTimers();
    try {
      result.handle('a','source').click(); result.host.querySelector<HTMLElement>('.graphkit-canvas')!.dispatchEvent(pointer('pointermove',150));
      result.canvas.setViewport({x:50,y:0,zoom:2}); expect(() => vi.advanceTimersByTime(50)).toThrow('refresh failed');
      expect(result.canvas.getConnectionState()).toBeNull(); expect(outcomes).toEqual(['error']); expect(errors).toContain('CONNECTION_LINE_FAILED');
      result.canvas.destroy();
    } finally { vi.useRealTimers(); }
  });
  it('keeps the latest built-in connection line when its path callback reenters progress', () => {
    let host!: HTMLElement; let calls = 0; const events: string[] = [];
    const result = mount({connection:{line:context => {
      if (++calls === 2) host.querySelector<HTMLElement>('.graphkit-canvas')!.dispatchEvent(pointer('pointermove',300));
      return `M0 0 L${context.to.x} 0`;
    }}});
    host = result.host; result.canvas.on('connection', event => events.push(event.type)); result.handle('a','source').click();
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    root.dispatchEvent(pointer('pointermove',150)); root.dispatchEvent(pointer('pointermove',200));
    expect(host.querySelector('[data-connection-preview]')!.getAttribute('d')).toBe('M0 0 L300 0');
    expect(events.filter(type => type === 'connectionProgress')).toHaveLength(3); result.canvas.destroy();
  });
  it('does not show a stale built-in connection line after its path callback cancels the gesture', () => {
    let canvas!: ReturnType<typeof createWorkflowCanvas>; let calls = 0;
    const result = mount({connection:{line:context => { if (++calls === 2) canvas.graphState.updateNode('a',{handles:[]}); return `M0 0 L${context.to.x} 0`; }}});
    canvas = result.canvas; result.handle('a','source').click(); const root = result.host.querySelector<HTMLElement>('.graphkit-canvas')!;
    root.dispatchEvent(pointer('pointermove',150)); root.dispatchEvent(pointer('pointermove',200));
    expect(canvas.getConnectionState()).toBeNull(); expect(result.host.querySelector<SVGElement>('[data-connection-preview]')!.style.display).toBe('none'); canvas.destroy();
  });
  it('resolves a direct target handle without measuring unrelated handles', () => {
    const result = mount(); const source = result.handle('a', 'source'); const other = result.handle('b', 'target'); const target = result.handle('c', 'target');
    const sourceRect = spyOnRect(source); const otherRect = spyOnRect(other);
    result.handle('a', 'source').click(); sourceRect.mockClear(); otherRect.mockClear();
    target.dispatchEvent(pointer('pointermove', 405));
    expect(result.canvas.getConnectionState()?.target?.nodeId).toBe('c');
    expect(sourceRect).not.toHaveBeenCalled(); expect(otherRect).not.toHaveBeenCalled();
    result.canvas.destroy();
  });
  it('keeps scan order for host-reparented nested handles', () => {
    const result = mount(); const earlier = result.handle('b', 'target'); const later = result.handle('c', 'target');
    earlier.append(later); result.handle('a', 'source').click(); later.dispatchEvent(pointer('pointermove', 405));
    expect(result.canvas.getConnectionState()?.target?.nodeId).toBe('b'); result.canvas.destroy();
  });
  it('preserves host renderer registry callbacks in Vue Flow default-handle mode', () => {
    const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {}); const has = vi.spyOn(registry,'has');
    const result = mount({defaultHandles:'vue-flow',renderers:registry});
    result.canvas.graphState.updateNode('b',{type:'host-b'}); result.handle('a', 'source').click(); has.mockClear();
    result.handle('c', 'target').dispatchEvent(pointer('pointermove',405));
    expect(has).toHaveBeenCalledWith('node','host-b'); result.canvas.destroy();
  });
  it('uses current handle permissions for a direct native hit', () => {
    const result = mount(); result.canvas.graphState.updateNode('c',{handles:[{id:'in',kind:'target',side:'left',connectable:false}]});
    result.handle('a', 'source').click(); result.handle('c', 'target').dispatchEvent(pointer('pointermove', 405));
    expect(result.canvas.getConnectionState()?.target).toMatchObject({nodeId:'c',canEnd:false});
    expect(result.canvas.getConnectionState()?.isValid).toBe(false); result.canvas.destroy();
  });
  it('reads current descriptors after native hit testing reentrantly changes the graph', () => {
    const result = mount(); result.handle('a', 'source').click(); const target = result.handle('c', 'target');
    const before = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');
    Object.defineProperty(document, 'elementFromPoint', { configurable:true, value: () => {
      result.canvas.graphState.updateNode('c',{handles:[{id:'in',kind:'target',side:'left',connectable:false}]}); return target;
    }});
    try {
      target.dispatchEvent(pointer('pointermove',405));
      expect(result.canvas.getConnectionState()?.target).toMatchObject({nodeId:'c',canEnd:false});
    } finally { if (before) Object.defineProperty(document,'elementFromPoint',before); else delete (document as Partial<Document>).elementFromPoint; result.canvas.destroy(); }
  });
  it.each(['open','closed'] as const)('uses the native retargeted handle within a %s custom shadow', mode => {
    const result = mount(); const target = result.handle('c', 'target'); const shadowHost = document.createElement('span'); target.append(shadowHost);
    const shadow = shadowHost.attachShadow({mode}); const child = document.createElement('span'); shadow.append(child);
    const otherRect = spyOnRect(result.handle('b', 'target'));
    result.handle('a', 'source').click(); otherRect.mockClear();
    child.dispatchEvent(new MouseEvent('pointermove',{bubbles:true,composed:true,clientX:405,clientY:10}));
    expect(result.canvas.getConnectionState()?.target?.nodeId).toBe('c'); expect(otherRect).not.toHaveBeenCalled(); result.canvas.destroy();
  });
  it('provides detached connection endpoint, handle and presentation context to custom renderers', () => {
    const line=vi.fn((_context:Readonly<WorkflowConnectionLineContext>)=> 'M0 0 L1 1');const {canvas,host,handle}=mount({controlled:{edges:true},connection:{line,lineType:'bezier',lineMarkerEnd:'marker-id',lineStyle:{stroke:'red'}}});
    canvas.graphState.updateNode('a',{data:{nested:{name:'original'},date:new Date(123)}});handle('a','source').click();host.querySelector<HTMLElement>('.graphkit-canvas')!.dispatchEvent(pointer('pointermove',150));
    const first=line.mock.calls.at(-1)![0];expect(first).toMatchObject({fromNode:{id:'a'},toNode:null,fromPosition:'right',toPosition:'left',toHandle:null,connectionStatus:null,lineType:'bezier',lineStyle:{stroke:'red'},markerEnd:expect.stringContaining('marker-id')});
    expect(first.fromHandleCenter).toEqual({x:first.fromHandle!.x+first.fromHandle!.width/2,y:first.fromHandle!.y+first.fromHandle!.height/2});expect(Object.isFrozen(first.fromNode)).toBe(true);
    ((first.fromNode!.data as {date:Date}).date).setTime(999);expect((canvas.graphState.getNode('a')!.data as {date:Date}).date.getTime()).toBe(123);
    handle('c','target').dispatchEvent(pointer('pointermove',405));const target=line.mock.calls.at(-1)![0];expect(target).toMatchObject({toNode:{id:'c'},toHandle:{id:'in',side:'left'},connectionStatus:'valid',valid:true});
    canvas.destroy();
  });
  it('cleans up a custom line when an update reentrantly removes its start handle', () => {
    let canvas!:ReturnType<typeof createWorkflowCanvas>;const dispose=vi.fn();const {host,handle,canvas:mounted}=mount({controlled:{edges:true},connection:{lineRenderer:()=>({update(context){if(context.toNode)canvas.graphState.updateNode('a',{handles:[]});},dispose})}});canvas=mounted;
    handle('a','source').click();host.querySelector<HTMLElement>('.graphkit-canvas')!.dispatchEvent(pointer('pointermove',150));handle('c','target').dispatchEvent(pointer('pointermove',405));expect(canvas.getConnectionState()).toBeNull();expect(dispose).toHaveBeenCalledTimes(1);expect(canvas.getSnapshot().edges).toHaveLength(1);canvas.destroy();
  });
  it('disposes a custom line returned after its mount reentrantly cancels the connection', () => {
    let canvas!: ReturnType<typeof createWorkflowCanvas>;
    const dispose = vi.fn();
    const {host, handle, canvas: mounted} = mount({connection:{lineRenderer:(container) => {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.dataset.staleLine = '';
      container.append(path);
      canvas.graphState.updateNode('a', {handles: []});
      return {update() {}, dispose};
    }}});
    canvas = mounted;
    handle('a', 'source').click();
    host.querySelector<HTMLElement>('.graphkit-canvas')!.dispatchEvent(pointer('pointermove', 150));
    expect(canvas.getConnectionState()).toBeNull();
    expect(dispose).toHaveBeenCalledOnce();
    expect(host.querySelector('[data-stale-line]')).toBeNull();
    canvas.destroy();
    expect(dispose).toHaveBeenCalledOnce();
  });
  it('retains a newer line when mount triggers another connection progress event', () => {
    let host!: HTMLElement;
    const staleDispose = vi.fn(); const currentDispose = vi.fn(); let calls = 0;
    const result = mount({connection:{lineRenderer:(container) => {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      const revision = ++calls; path.dataset.lineRevision = String(revision); container.append(path);
      if (revision === 1) host.querySelector<HTMLElement>('.graphkit-canvas')!.dispatchEvent(pointer('pointermove', 175));
      return {update() {}, dispose: revision === 1 ? staleDispose : currentDispose};
    }}});
    host = result.host;
    result.handle('a', 'source').click();
    host.querySelector<HTMLElement>('.graphkit-canvas')!.dispatchEvent(pointer('pointermove', 150));
    expect(calls).toBe(2);
    expect(host.querySelector('[data-line-revision="1"]')).toBeNull();
    expect(host.querySelector('[data-line-revision="2"]')).not.toBeNull();
    result.canvas.destroy();
    expect(staleDispose).toHaveBeenCalledOnce(); expect(currentDispose).toHaveBeenCalledOnce();
  });
  it('serializes nested renderer updates and keeps every connection progress event', () => {
    let host!: HTMLElement; let nested = false;
    const result = mount({connection:{lineRenderer:(container) => {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); container.append(path);
      return {update(context) {
        if (!nested) { nested = true; host.querySelector<HTMLElement>('.graphkit-canvas')!.dispatchEvent(pointer('pointermove', 300)); }
        path.dataset.final = String(context.to.x);
      }, dispose() { path.remove(); }};
    }}});
    host = result.host; const events: string[] = [];
    result.canvas.on('connection', event => { if (event.type === 'connectionProgress') events.push(event.type); });
    vi.useFakeTimers();
    try {
      result.handle('a', 'source').click();
      const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
      root.dispatchEvent(pointer('pointermove', 150));
      root.dispatchEvent(pointer('pointermove', 200));
      expect(events).toHaveLength(3);
      vi.advanceTimersByTime(1);
      expect(host.querySelector('[data-final]')?.getAttribute('data-final')).toBe('300');
      result.canvas.destroy();
    } finally { vi.useRealTimers(); }
  });
  it('yields repeated nested progress and cancels pending renderer updates with the gesture', () => {
    let host!: HTMLElement; const dispose = vi.fn(); let updates = 0;
    const result = mount({connection:{lineRenderer:() => ({update() {
      updates++; host.querySelector<HTMLElement>('.graphkit-canvas')!.dispatchEvent(pointer('pointermove', 300 + updates));
    }, dispose})}});
    host = result.host; vi.useFakeTimers();
    try {
      result.handle('a', 'source').click();
      const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
      root.dispatchEvent(pointer('pointermove', 150)); root.dispatchEvent(pointer('pointermove', 200));
      expect(updates).toBe(1);
      vi.advanceTimersByTime(1); expect(updates).toBeGreaterThan(1);
      result.canvas.graphState.updateNode('a', {handles: []});
      const stoppedAt = updates; vi.advanceTimersByTime(10);
      expect(updates).toBe(stoppedAt); expect(dispose).toHaveBeenCalledOnce();
      result.canvas.destroy();
    } finally { vi.useRealTimers(); }
  });
  it('reports and cleans up an error in a deferred renderer update', () => {
    let host!: HTMLElement; let updates = 0; const dispose = vi.fn(); const diagnostics: string[] = [];
    const result = mount({onDiagnostic: item => diagnostics.push(item.code), connection:{lineRenderer:() => ({update() {
      if (++updates === 1) host.querySelector<HTMLElement>('.graphkit-canvas')!.dispatchEvent(pointer('pointermove', 300));
      else throw new Error('deferred renderer failure');
    }, dispose})}});
    host = result.host; const outcomes: string[] = [];
    result.canvas.on('connection', event => { if (event.type === 'clickConnectEnd') outcomes.push(event.outcome ?? ''); });
    vi.useFakeTimers();
    try {
      result.handle('a', 'source').click(); const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
      root.dispatchEvent(pointer('pointermove', 150)); root.dispatchEvent(pointer('pointermove', 200));
      expect(() => vi.advanceTimersByTime(1)).toThrow('deferred renderer failure');
      expect(diagnostics).toContain('CONNECTION_LINE_FAILED'); expect(dispose).toHaveBeenCalledOnce();
      expect(result.canvas.getConnectionState()).toBeNull(); expect(outcomes).toEqual(['error']);
      expect(result.canvas.getSnapshot().edges).toHaveLength(1);
      result.canvas.destroy();
    } finally { vi.useRealTimers(); }
  });
  it('does not cancel a replacement gesture when a deferred old update throws', () => {
    let host!: HTMLElement; let canvas!: ReturnType<typeof createWorkflowCanvas>; let mounts = 0; let updates = 0;
    const result = mount({connection:{lineRenderer:(container) => {
      const id = ++mounts; const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.dataset.gestureLine = String(id); container.append(path);
      return {update() {
        if (id !== 1) return;
        if (++updates === 1) host.querySelector<HTMLElement>('.graphkit-canvas')!.dispatchEvent(pointer('pointermove', 300));
        else {
          canvas.graphState.updateNode('a', {handles: []});
          canvas.graphState.updateNode('a', {handles: [{id:'out',kind:'source',side:'right'}]});
          host.querySelector<HTMLElement>('[data-node-id="a"] [data-handle-kind="source"]')!.click();
          host.querySelector<HTMLElement>('.graphkit-canvas')!.dispatchEvent(pointer('pointermove', 350));
          throw new Error('old gesture failed');
        }
      }, dispose() { path.remove(); }};
    }}});
    host = result.host; canvas = result.canvas; vi.useFakeTimers();
    try {
      result.handle('a', 'source').click(); const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
      root.dispatchEvent(pointer('pointermove', 150)); root.dispatchEvent(pointer('pointermove', 200));
      expect(() => vi.advanceTimersByTime(1)).toThrow('old gesture failed');
      expect(canvas.getConnectionState()).not.toBeNull(); expect(host.querySelector('[data-gesture-line="2"]')).not.toBeNull();
      canvas.destroy();
    } finally { vi.useRealTimers(); }
  });
  it('disposes a custom line returned after its mount destroys the canvas', () => {
    let canvas!: ReturnType<typeof createWorkflowCanvas>; const dispose = vi.fn();
    const result = mount({connection:{lineRenderer:() => { canvas.destroy(); return {update() {}, dispose}; }}});
    canvas = result.canvas;
    result.handle('a', 'source').click();
    result.host.querySelector<HTMLElement>('.graphkit-canvas')!.dispatchEvent(pointer('pointermove', 150));
    expect(dispose).toHaveBeenCalledOnce();
    expect(result.host.querySelector('[data-workflow-connection-layer]')).toBeNull();
  });
  it('reports an invalid target in custom line context without committing it', () => {
    const line=vi.fn((_context:Readonly<WorkflowConnectionLineContext>)=>'M0 0L1 1');const {canvas,handle}=mount({connection:{line,validate:()=>false}});handle('a','source').click();handle('c','target').dispatchEvent(pointer('pointermove',405));expect(line.mock.calls.at(-1)![0]).toMatchObject({toNode:{id:'c'},valid:false,connectionStatus:'invalid'});handle('c','target').click();expect(canvas.getSnapshot().edges).toHaveLength(1);canvas.destroy();
  });
  it('renders and updates source-style preview geometry and marker definitions without committing controlled state', () => {
    const marker={type:'arrowclosed' as const,color:'red',width:11};const {canvas,host,handle}=mount({controlled:{edges:true},connection:{lineType:'bezier',lineMarkerEnd:marker}});marker.color='blue';
    const preview=host.querySelector<SVGPathElement>('[data-connection-preview]')!;const ref=preview.getAttribute('marker-end')!;const id=ref.slice(5,-1);expect(host.querySelector(`[id="${id}"] path`)?.getAttribute('fill')).toBe('red');expect(host.querySelector(`[id="${id}"]`)?.getAttribute('viewBox')).toBe('-10 -10 20 20');expect(host.querySelector(`[id="${id}"] path`)?.getAttribute('stroke-linejoin')).toBe('round');
    handle('a','source').click();host.querySelector<HTMLElement>('.graphkit-canvas')!.dispatchEvent(pointer('pointermove',250));expect(preview.getAttribute('d')).toContain('C');
    canvas.setConnectionLineAppearance({lineType:'step',lineMarkerStart:'host-marker',lineMarkerEnd:null});expect(preview.getAttribute('d')).not.toContain('C');expect(preview.getAttribute('marker-start')).toContain('host-marker');expect(preview.hasAttribute('marker-end')).toBe(false);expect(host.querySelector(`[id="${id}"]`)).toBeNull();
    expect(()=>canvas.setConnectionLineAppearance({lineClass:'bad',lineType:'invalid' as 'step'})).toThrow(TypeError);expect(preview.getAttribute('class')).not.toBe('bad');canvas.setConnectionLineAppearance({lineType:null,lineMarkerStart:null});expect(preview.hasAttribute('marker-start')).toBe(false);
    handle('c','target').click();expect(preview.style.display).toBe('none');expect(canvas.getSnapshot().edges).toHaveLength(1);canvas.destroy();
  });
  it('updates built-in connection preview styling without exposing it outside its gesture', () => {
    const style={stroke:'red',strokeWidth:4};const {canvas,host,handle}=mount({connection:{lineClass:'host-line',lineStyle:style}});style.stroke='blue';
    const preview=host.querySelector<SVGPathElement>('[data-connection-preview]')!;expect(preview.getAttribute('class')).toBe('host-line');expect(preview.style.stroke).toBe('red');expect(preview.style.display).toBe('none');
    handle('a','source').click();host.querySelector<HTMLElement>('.graphkit-canvas')!.dispatchEvent(pointer('pointermove',250));expect(preview.style.display).toBe('');
    canvas.setConnectionLineAppearance({lineClass:'changed',lineStyle:{stroke:'green',strokeDasharray:'2 3'}});expect(preview.style.stroke).toBe('green');expect(preview.style.strokeWidth).toBe('');expect(preview.style.display).toBe('');
    expect(()=>canvas.setConnectionLineAppearance({lineClass:'bad',lineStyle:{display:'block'}})).toThrow(TypeError);expect(preview.getAttribute('class')).toBe('changed');
    handle('c','target').click();expect(preview.style.display).toBe('none');canvas.destroy();
  });
  it('validates connection preview appearance before mounting and keeps custom renderers in charge', () => {
    const host=document.createElement('div');document.body.append(host);hosts.push(host);expect(()=>createWorkflowCanvas(host,graph(),{connection:{lineStyle:{display:'block'}}})).toThrow(TypeError);expect(host.children).toHaveLength(0);
    const renderer=vi.fn((container:SVGGElement)=>{const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('stroke','purple');container.append(path);return{update(){},dispose(){path.remove()}}});const mounted=mount({connection:{lineClass:'built-in',lineStyle:{stroke:'red'},lineRenderer:renderer}});
    mounted.handle('a','source').click();mounted.host.querySelector<HTMLElement>('.graphkit-canvas')!.dispatchEvent(pointer('pointermove',250));expect(renderer).toHaveBeenCalledOnce();expect(mounted.host.querySelector('g path[stroke="purple"]')).not.toBeNull();expect(mounted.host.querySelector<SVGPathElement>('[data-connection-preview]')?.style.display).toBe('none');mounted.canvas.destroy();
  });
  it('styles the connection SVG independently for built-in and custom previews, with atomic runtime reset', () => {
    const style = { opacity: 0.5, zIndex: 7, width: '80%' }; const dispose = vi.fn();
    const renderer = vi.fn((container: SVGGElement) => { const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.dataset.customConnection = ''; container.append(path); return { update() {}, dispose }; });
    const { host, canvas, handle } = mount({ connection: { lineContainerStyle: style, lineRenderer: renderer, lineMarkerEnd: { type: 'arrowclosed' } } });
    style.opacity = 0.8; const layer = host.querySelector<SVGSVGElement>('[data-workflow-connection-layer]')!;
    const preview = host.querySelector<SVGPathElement>('[data-connection-preview]')!; const edge = host.querySelector('[data-edge-id="old"]')!;
    expect(preview.closest('svg')).toBe(layer); expect(edge.closest('svg')).not.toBe(layer); expect(layer.style.opacity).toBe('0.5'); expect(layer.style.width).toBe('80%');
    handle('a', 'source').click(); host.querySelector<HTMLElement>('.graphkit-canvas')!.dispatchEvent(pointer('pointermove', 250));
    expect(layer.querySelector('[data-custom-connection]')).not.toBeNull(); expect(preview.getAttribute('marker-end')).toMatch(/^url\(#/);
    canvas.setConnectionLineAppearance({ lineContainerStyle: { opacity: 0.25 } }); expect(layer.style.opacity).toBe('0.25'); expect(layer.style.width).toBe('100%');
    expect(() => canvas.setConnectionLineAppearance({ lineClass: 'should-not-apply', lineContainerStyle: { opacity: NaN } })).toThrow(TypeError); expect(layer.style.opacity).toBe('0.25'); expect(preview.getAttribute('class')).not.toBe('should-not-apply');
    canvas.setConnectionLineAppearance({ lineContainerStyle: {} }); expect(layer.style.opacity).toBe(''); expect(layer.style.position).toBe('absolute');
    canvas.destroy(); expect(dispose).toHaveBeenCalledOnce();
  });
  it('does not suppress a later pointer or keyboard gesture in the same task', () => {
    vi.useFakeTimers();
    try {
      for (const input of ['pointer','keyboard'] as const) {
        const {canvas,host,handle}=mount({connection:{reconnectReplaceId:false}});
        const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;
        handle('a','source').dispatchEvent(pointer('pointerdown',105));root.dispatchEvent(pointer('pointerup',105));handle('a','source').click();
        expect(canvas.getConnectionState()?.input).toBe('click');
        if (input==='pointer') { handle('c','target').dispatchEvent(pointer('pointerdown',405)); handle('c','target').click(); }
        else handle('c','target').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
        expect(canvas.graphState.getSnapshot().edges).toHaveLength(2);canvas.destroy();
      }
    } finally { vi.useRealTimers(); }
  });
  it('still ignores the click synthesized by the gesture that starts click-connect', () => {
    vi.useFakeTimers();try {const {canvas,host,handle}=mount();const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;handle('a','source').dispatchEvent(pointer('pointerdown',105));root.dispatchEvent(pointer('pointerup',105));handle('a','source').dispatchEvent(pointer('click',105));expect(canvas.getConnectionState()?.input).toBe('click');expect(canvas.getSnapshot().edges).toHaveLength(1);canvas.destroy();}finally{vi.useRealTimers();}
  });
  it('optionally shows transparent source-style reconnect controls only while a connection observer exists', () => {
    const { canvas, host }=mount({reconnectPresentation:'vue-flow'});
    const getControl=()=>host.querySelector<SVGElement>('[data-reconnect-edge="old"][data-reconnect-endpoint="target"]');
    expect(getControl()).toBeNull();
    const listener=vi.fn(); const off=canvas.on('connection',listener); const second=canvas.on('connection',()=>{});
    expect(getControl()?.getAttribute('fill')).toBe('transparent'); expect(getControl()?.getAttribute('stroke')).toBe('transparent');
    getControl()!.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true})); expect(canvas.getConnectionState()?.reconnect).toBeDefined();
    off(); expect(getControl()).not.toBeNull(); second(); expect(canvas.getConnectionState()).toBeNull(); expect(getControl()).toBeNull();
    canvas.setReconnectPolicy({reconnectPresentation:'legacy'}); expect(getControl()?.getAttribute('fill')).toBe('var(--bh-diagram-node-fill)');
    canvas.destroy();
  });
  it('handles an observer unsubscribing reentrantly when reconnect starts', () => {
    const { canvas, host }=mount({ reconnectPresentation:'vue-flow' });
    let off=()=>{};off=canvas.on('connection',event=>{if(event.type==='reconnectStart')off();});
    host.querySelector<SVGElement>('[data-reconnect-edge="old"][data-reconnect-endpoint="target"]')!.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
    expect(canvas.getConnectionState()).toBeNull();expect(host.querySelector('[data-reconnect-edge="old"]')).toBeNull();canvas.destroy();
  });
  it('limits reconnect to the specified endpoint and cancels a gesture when that endpoint becomes disabled', () => {
    const { canvas, host } = mount();
    const control = (end: string) => host.querySelector<SVGElement>(`[data-reconnect-edge="old"][data-reconnect-endpoint="${end}"]`)!;
    canvas.graphState.updateEdge('old', { reconnectable: 'target' });
    expect(control('source').style.display).toBe('none'); expect(control('target').style.display).toBe('');
    control('target').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(canvas.getConnectionState()?.reconnect?.endpoint).toBe('target');
    canvas.graphState.updateEdge('old', { reconnectable: 'source' });
    expect(canvas.getConnectionState()).toBeNull(); expect(control('source').style.display).toBe(''); expect(control('target').style.display).toBe('none');
    canvas.destroy();
  });
  it('places source-style anchors one radius outward from the routed endpoints and updates at runtime', () => {
    const { canvas, host } = mount({ reconnectAnchorMode: 'vue-flow', reconnectRadius: 10 });
    const verify = (radius: number) => { const route = canvas.getEdgeRoute('old')!; for (const endpoint of ['source', 'target'] as const) { const point = route[endpoint]; const side = route[`${endpoint}Side`]; const control = host.querySelector<SVGElement>(`[data-reconnect-edge="old"][data-reconnect-endpoint="${endpoint}"]`)!; expect(Number(control.getAttribute('cx'))).toBe(point.x + (side === 'left' ? -radius : side === 'right' ? radius : 0)); expect(Number(control.getAttribute('cy'))).toBe(point.y + (side === 'top' ? -radius : side === 'bottom' ? radius : 0)); } };
    verify(10); canvas.setReconnectPolicy({ reconnectRadius: 15 }); verify(15);
    expect(() => canvas.setReconnectPolicy({ reconnectAnchorMode: 'bad' as 'legacy' })).toThrow(TypeError);
    canvas.destroy();
  });
  it('honors only committed endpoint changes on a controlled graph', () => {
    const { canvas, host } = mount({ controlled: { edges: true } });
    const control = (end: string) => host.querySelector<SVGElement>(`[data-reconnect-edge="old"][data-reconnect-endpoint="${end}"]`)!;
    canvas.graphState.updateEdge('old', { reconnectable: 'source' });
    expect(control('target').style.display).toBe('');
    const snapshot=canvas.getSnapshot(); canvas.setGraph({ ...snapshot, edges: snapshot.edges.map(edge => ({ ...edge, reconnectable: 'source' as const })) });
    expect(control('target').style.display).toBe('none'); expect(control('source').style.display).toBe('');
    canvas.destroy();
  });
  it('applies reconnect defaults, edge overrides and runtime radius without changing graph state', () => {
    const { canvas, host } = mount({ edgesReconnectable: false, reconnectRadius: 10 });
    const control = () => host.querySelector<SVGElement>('[data-reconnect-edge="old"][data-reconnect-endpoint="target"]');
    expect(control()).toBeNull();
    canvas.graphState.updateEdge('old', { reconnectable: true });
    expect(control()?.getAttribute('r')).toBe('10');
    canvas.setReconnectPolicy({ reconnectRadius: 14 });
    expect(control()?.getAttribute('r')).toBe('14');
    canvas.setReconnectPolicy({ edgesReconnectable: true });
    canvas.graphState.updateEdge('old', { reconnectable: false });
    expect(control()).toBeNull();
    expect(canvas.graphState.getEdge('old')?.reconnectable).toBe(false);
    expect(() => canvas.setReconnectPolicy({ reconnectRadius: NaN })).toThrow(TypeError);
    canvas.destroy();
  });
  it('cancels a pending reconnect when runtime policy disables its edge, including controlled graphs', () => {
    for (const controlled of [false, true]) {
      const { canvas, host, handle } = mount({ controlled: { edges: controlled }, connection: { reconnectReplaceId: false } });
      const events: string[] = []; canvas.on('connection', event => events.push(`${event.type}:${event.outcome ?? ''}`));
      host.querySelector<SVGElement>('[data-reconnect-edge="old"][data-reconnect-endpoint="target"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect(canvas.getConnectionState()?.reconnect?.edgeId).toBe('old');
      canvas.setReconnectPolicy({ edgesReconnectable: false });
      expect(canvas.getConnectionState()).toBeNull();
      expect(host.querySelector('[data-reconnect-edge="old"]')).toBeNull();
      handle('c', 'target').click();
      expect(canvas.graphState.getEdge('old')?.target).toBe('b');
      expect(events).toContain('reconnectEnd:cancelled');
      canvas.destroy();
    }
  });
  it('lets a host own the complete connection transaction without creating a default edge', () => {
    const commit = vi.fn(() => 'proposed' as const);
    const { canvas, handle } = mount({ connection: { onCommit: commit } });
    const events: string[] = [];
    canvas.on('connection', (event) => events.push(`${event.type}:${event.outcome ?? ''}`));
    handle('a', 'source').click(); handle('c', 'target').click();
    expect(commit).toHaveBeenCalledWith({ source: 'a', sourceHandle: 'out', target: 'c', targetHandle: 'in' }, undefined);
    expect(canvas.getSnapshot().edges).toHaveLength(1);
    expect(events).toContain('connect:proposed');
    canvas.destroy();
  });
  it('falls back to the normal connection when the host does not override it', () => {
    const { canvas, handle } = mount({ connection: { onCommit: () => undefined } });
    handle('a', 'source').click(); handle('c', 'target').click();
    expect(canvas.getSnapshot().edges).toHaveLength(2);
    canvas.destroy();
  });
  it('converts between screen and flow positions using the current viewport', () => {
    const { canvas, host } = mount();
    canvas.setViewport({ x: 20, y: 30, zoom: 2 });
    expect(canvas.screenToFlowPosition({ x: 220, y: 130 })).toEqual({ x: 100, y: 50 });
    expect(canvas.flowToScreenPosition({ x: 100, y: 50 })).toEqual({ x: 220, y: 130 });
    spyOnRect(host.querySelector<HTMLElement>('.graphkit-canvas')!).mockReturnValue({ left: 100, top: 50 } as DOMRect);
    expect(canvas.screenToFlowPosition({ x: 320, y: 180 })).toEqual({ x: 100, y: 50 });
    expect(canvas.flowToScreenPosition({ x: 100, y: 50 })).toEqual({ x: 320, y: 180 });
    expect(() => canvas.screenToFlowPosition({ x: Infinity, y: 0 })).toThrow();
    canvas.destroy();
  });
  it('snaps screen coordinates after offset and zoom, with explicit per-call overrides', () => {
    const { canvas, host } = mount({ snapGrid: [10, 20] });
    canvas.setViewport({ x: 20, y: 30, zoom: 2 });
    spyOnRect(host.querySelector<HTMLElement>('.graphkit-canvas')!).mockReturnValue({ left: 100, top: 50 } as DOMRect);
    const point = { x: 174, y: 146 }; // flow (27, 33)
    expect(canvas.screenToFlowPosition(point)).toEqual({ x: 30, y: 40 });
    expect(canvas.screenToFlowPosition(point, { snapToGrid: false })).toEqual({ x: 27, y: 33 });
    expect(canvas.screenToFlowPosition(point, { snapGrid: [7, 6] })).toEqual({ x: 28, y: 36 });
    expect(canvas.flowToScreenPosition({ x: 27, y: 33 })).toEqual(point);
    expect(() => canvas.screenToFlowPosition(point, { snapGrid: [0, 2] })).toThrow(TypeError);
    expect(() => canvas.screenToFlowPosition(point, { snapToGrid: false, snapGrid: [NaN, 2] })).toThrow(TypeError);
    expect(() => canvas.screenToFlowPosition({ x: Infinity, y: 0 })).toThrow(TypeError);
    canvas.destroy();
  });
  it('supports the Vue Flow default grid without changing unsnapped defaults', () => {
    const { canvas } = mount(); canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    expect(canvas.screenToFlowPosition({ x: 23, y: -8 })).toEqual({ x: 23, y: -8 });
    expect(canvas.screenToFlowPosition({ x: 23, y: -8 }, { snapToGrid: true })).toEqual({ x: 30, y: -15 });
    canvas.destroy();
    const disabled = mount({ snapGrid: [10, 10], snapToGrid: false }).canvas;
    disabled.setViewport({ x: 0, y: 0, zoom: 1 });
    expect(disabled.screenToFlowPosition({ x: 23, y: 18 })).toEqual({ x: 23, y: 18 });
    expect(disabled.screenToFlowPosition({ x: 23, y: 18 }, { snapToGrid: true })).toEqual({ x: 20, y: 20 });
    disabled.destroy();
  });
  it('validates grid before mounting and uses the committed controlled viewport', () => {
    const host = document.createElement('div'); document.body.append(host); hosts.push(host);
    expect(() => createWorkflowCanvas(host, graph(), { snapGrid: [Infinity, 10] })).toThrow(TypeError);
    expect(host.children).toHaveLength(0);
    const { canvas } = mount({ snapGrid: [10, 10], navigation: { controlled: true } });
    canvas.setViewport({ x: 20, y: 30, zoom: 2 });
    canvas.panBy({ x: 100, y: 100 });
    expect(canvas.getViewport()).toEqual({ x: 20, y: 30, zoom: 2 });
    expect(canvas.screenToFlowPosition({ x: 74, y: 96 })).toEqual({ x: 30, y: 30 });
    canvas.destroy();
  });
  it('does not let a per-call override change subsequent node dragging', () => {
    const { canvas, host } = mount({ snapGrid: [10, 10] }); canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    canvas.screenToFlowPosition({ x: 23, y: 0 }, { snapToGrid: false });
    const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    node.dispatchEvent(pointer('pointerdown', 0)); node.dispatchEvent(pointer('pointermove', 23)); node.dispatchEvent(pointer('pointerup', 23));
    expect(canvas.graphState.getNode('a')?.position.x).toBe(20); canvas.destroy();
  });
  it('connects through a detached handle with a keyboard', () => {
    const { canvas, handle } = mount();
    canvas.graphState.updateNode('a', { handles: [{ id: 'out', kind: 'source', side: 'right', position: { x: 145, y: -30 } }] });
    expect(handle('a', 'source').style.left).toBe('145px');
    expect(handle('a', 'source').style.top).toBe('-30px');
    handle('a', 'source').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    handle('c', 'target').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(canvas.getSnapshot().edges.at(-1)).toMatchObject({ source: 'a', sourceHandle: 'out', target: 'c', targetHandle: 'in' });
    canvas.destroy();
  });
  it('accepts a drop on an opted-in node body using its compatible target handle', () => {
    const { host, canvas, handle } = mount({ connection: { radius: 0 } });
    canvas.graphState.updateNode('c', { connectOnBody: true });
    const body = host.querySelector<HTMLElement>('[data-node-id="c"]')!;
    handle('a', 'source').dispatchEvent(pointer('pointerdown', 105));
    body.dispatchEvent(pointer('pointermove', 450));
    body.dispatchEvent(pointer('pointerup', 450));
    expect(canvas.getSnapshot().edges.at(-1)).toMatchObject({ source: 'a', sourceHandle: 'out', target: 'c', targetHandle: 'in' });
    canvas.destroy();
  });
  it('does not connect through a body without opt-in or when its target handle is disabled', () => {
    const { host, canvas, handle } = mount({ connection: { radius: 0 } });
    const body = host.querySelector<HTMLElement>('[data-node-id="c"]')!;
    const drop = () => {
      handle('a', 'source').dispatchEvent(pointer('pointerdown', 105));
      body.dispatchEvent(pointer('pointermove', 450));
      body.dispatchEvent(pointer('pointerup', 450));
    };
    drop();
    canvas.graphState.updateNode('c', { connectOnBody: true, handles: [{ id: 'in', kind: 'target', side: 'left', canEnd: false }] });
    drop();
    expect(canvas.getSnapshot().edges).toHaveLength(1);
    canvas.destroy();
  });
  it('connects with click and reconnects an endpoint through keyboard', () => {
    const { host, canvas, handle } = mount({ connection: { reconnectReplaceId: false } });
    const events: string[] = []; canvas.on('connection', (event) => events.push(`${event.type}:${event.outcome ?? ''}`));
    handle('a', 'source').click(); handle('b', 'target').click();
    expect(canvas.getSnapshot().edges).toHaveLength(2);
    expect(events).toEqual(['clickConnectStart:', 'connect:committed', 'clickConnectEnd:committed']);
    const endpoint = host.querySelector<SVGElement>('[data-reconnect-edge="old"][data-reconnect-endpoint="target"]')!;
    endpoint.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    handle('c', 'target').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(canvas.graphState.getEdge('old')).toMatchObject({ source: 'a', target: 'c', data: { kept: true } });
    expect(events.slice(-4)).toEqual(['clickConnectStart:', 'reconnectStart:', 'reconnect:committed', 'clickConnectEnd:committed'].concat('reconnectEnd:committed').slice(-4));
    canvas.destroy();
  });
  it('replaces reconnect ID by default while retaining edge data and position', () => {
    const { host, canvas, handle } = mount();
    host.querySelector<SVGElement>('[data-reconnect-edge="old"][data-reconnect-endpoint="target"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    handle('c', 'target').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(canvas.getSnapshot().edges).toEqual([expect.objectContaining({ id: 'xy-edge__aout-cin', source: 'a', target: 'c', data: { kept: true } })]);
    canvas.destroy();
  });
  it('reports a rejected controlled reconnect without claiming a commit', () => {
    const { host, canvas, handle } = mount({ controlled: { edges: true }, onChange: () => false });
    const events: string[] = []; canvas.on('connection', (event) => events.push(`${event.type}:${event.outcome ?? ''}`));
    host.querySelector<SVGElement>('[data-reconnect-edge="old"][data-reconnect-endpoint="target"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    handle('c', 'target').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(canvas.graphState.getEdge('old')?.target).toBe('b');
    expect(events).toContain('reconnectEnd:cancelled');
    expect(events).not.toContain('reconnect:committed');
    canvas.destroy();
  });
  it('keeps controlled edges unchanged until host accepts the proposal', () => {
    const { canvas, handle } = mount({ controlled: { edges: true } });
    const events: string[] = []; const proposals: unknown[] = [];
    canvas.on('connection', (event) => events.push(`${event.type}:${event.outcome ?? ''}`));
    canvas.graphState.subscribeProposals((event) => proposals.push(event));
    handle('a', 'source').click(); handle('c', 'target').click();
    expect(canvas.getSnapshot().edges).toHaveLength(1);
    expect(proposals).toHaveLength(1);
    expect(events).toContain('connect:proposed');
    canvas.destroy();
  });
  it('reports rejected and synchronously accepted controlled proposals honestly', () => {
    const rejected = mount({ controlled: { edges: true }, onChange: () => false });
    const rejectedEvents: string[] = [];
    rejected.canvas.on('connection', (event) => rejectedEvents.push(`${event.type}:${event.outcome ?? ''}`));
    rejected.handle('a', 'source').click(); rejected.handle('c', 'target').click();
    expect(rejectedEvents.at(-1)).toBe('clickConnectEnd:cancelled');
    expect(rejected.canvas.getSnapshot().edges).toHaveLength(1);
    rejected.canvas.destroy();

    let canvas!: ReturnType<typeof createWorkflowCanvas>;
    const accepted = mount({ controlled: { edges: true }, onChange: (next) => { canvas.setGraph(next); } });
    canvas = accepted.canvas;
    const events: string[] = []; canvas.on('connection', (event) => events.push(`${event.type}:${event.outcome ?? ''}`));
    accepted.handle('a', 'source').click(); accepted.handle('c', 'target').click();
    expect(canvas.getSnapshot().edges).toHaveLength(2);
    expect(events).toContain('connect:committed');
    canvas.destroy();
  });
  it('connects by pointer proximity and clears the preview on completion or cancellation', () => {
    const { host, canvas, handle } = mount();
    const events: string[] = []; canvas.on('connection', (event) => events.push(event.type));
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    handle('a', 'source').dispatchEvent(pointer('pointerdown', 105));
    root.dispatchEvent(pointer('pointermove', 405));
    expect(host.querySelector<SVGElement>('[data-connection-preview]')?.style.display).toBe('');
    root.dispatchEvent(pointer('pointerup', 405));
    expect(canvas.getSnapshot().edges).toHaveLength(2);
    expect(host.querySelector<SVGElement>('[data-connection-preview]')?.style.display).toBe('none');
    expect(events).toEqual(['connectStart', 'connectionProgress', 'connect', 'connectEnd']);
    handle('a', 'source').dispatchEvent(pointer('pointerdown', 105));
    root.dispatchEvent(pointer('pointermove', 405));
    root.dispatchEvent(pointer('pointercancel', 405));
    expect(canvas.getSnapshot().edges).toHaveLength(2);
    expect(events.at(-1)).toBe('connectEnd');
    canvas.destroy();
  });
  it('renders a host-defined connection preview with graph coordinates and validity', () => {
    const line = vi.fn(() => 'M 1 2 Q 3 4 5 6');
    const { host, canvas, handle } = mount({ connection: { line } });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    handle('a', 'source').dispatchEvent(pointer('pointerdown', 105));
    root.dispatchEvent(pointer('pointermove', 405));
    expect(line).toHaveBeenCalledWith(expect.objectContaining({ from: expect.objectContaining({ x: expect.any(Number), y: expect.any(Number) }), to: { x: 405, y: 10 }, valid: true }));
    expect(host.querySelector('[data-connection-preview]')?.getAttribute('d')).toBe('M 1 2 Q 3 4 5 6');
    root.dispatchEvent(pointer('pointercancel', 405));
    canvas.destroy();
  });
  it('mounts, updates, and disposes a custom line during click-to-connect', () => {
    const update = vi.fn(); const dispose = vi.fn();
    const mountLine = vi.fn((container: SVGGElement) => { container.append(document.createElementNS('http://www.w3.org/2000/svg', 'circle')); return { update, dispose }; });
    const { host, canvas, handle } = mount({ connection: { lineRenderer: mountLine } });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    handle('a', 'source').click();
    root.dispatchEvent(pointer('pointermove', 300));
    root.dispatchEvent(pointer('pointermove', 405));
    expect(mountLine).toHaveBeenCalledTimes(1); expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ valid: true }));
    handle('c', 'target').click();
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(mountLine.mock.calls[0][0].childNodes).toHaveLength(0);
    canvas.destroy(); expect(dispose).toHaveBeenCalledTimes(1);
  });
  it('reports renderer failures, disposes its content and permits a new gesture', () => {
    const diagnostics: string[] = []; const dispose = vi.fn();
    const suppress = (event: ErrorEvent) => event.preventDefault(); window.addEventListener('error', suppress);
    try {
      const { host, canvas, handle } = mount({ onDiagnostic: (item) => diagnostics.push(item.code), connection: { lineRenderer: () => ({ update() { throw new Error('line failed'); }, dispose }) } });
      const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
      handle('a', 'source').click(); root.dispatchEvent(pointer('pointermove', 300)); root.dispatchEvent(pointer('pointermove', 400));
      expect(diagnostics).toContain('CONNECTION_LINE_FAILED'); expect(dispose).toHaveBeenCalledTimes(1);
      handle('a', 'source').click(); handle('c', 'target').click();
      expect(canvas.getSnapshot().edges).toHaveLength(2);
      canvas.destroy();
    } finally { window.removeEventListener('error', suppress); }
  });
  it('disposes a custom line when the canvas is destroyed mid-gesture', () => {
    const dispose = vi.fn();
    const { host, canvas, handle } = mount({ connection: { lineRenderer: () => ({ update() {}, dispose }) } });
    handle('a', 'source').click();
    host.querySelector<HTMLElement>('.graphkit-canvas')!.dispatchEvent(pointer('pointermove', 300));
    canvas.destroy();
    expect(dispose).toHaveBeenCalledTimes(1);
  });
  it('starts click-to-connect from the uncaptured handle click and cancels if the origin disappears', () => {
    const { host, canvas, handle } = mount();
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    const events: string[] = []; canvas.on('connection', (event) => events.push(`${event.type}:${event.outcome ?? ''}`));
    handle('a', 'source').dispatchEvent(pointer('pointerdown', 105));
    root.dispatchEvent(pointer('pointerup', 105));
    expect(events).toEqual([]); // F12: no capture and no click-connect before the native click reaches the handle.
    handle('a', 'source').click();
    expect(events).toContain('clickConnectStart:');
    canvas.graphState.removeNode('a');
    expect(events).toContain('clickConnectEnd:cancelled');
    expect(canvas.getSnapshot().edges.some((edge) => edge.id.startsWith('workflow-edge-'))).toBe(false);
    canvas.destroy();
  });
  it('reconciles graph removal even when a cancellation listener throws', () => {
    const { host, canvas, handle } = mount();
    handle('a', 'source').click();
    canvas.on('connection', (event) => { if (event.type === 'clickConnectEnd') throw new Error('listener failed'); });
    expect(() => canvas.graphState.removeNode('a')).toThrow('listener failed');
    expect(host.querySelector('[data-node-id="a"]')).toBeNull();
    expect(canvas.getSnapshot().nodes.some((node) => node.id === 'a')).toBe(false);
    canvas.destroy();
  });
  it.each([false, true])('delivers all connection listeners after cancellation errors (controlled=%s)', controlled => {
    const { canvas, handle } = mount({ controlled: { edges: controlled } });
    handle('a', 'source').click();
    const first = new Error('first connection listener'); const seen: number[] = [];
    canvas.on('connection', event => { if (event.type === 'clickConnectEnd') { event.state.pointer.x = 999; throw first; } });
    canvas.on('connection', event => { if (event.type === 'clickConnectEnd') { seen.push(event.state.pointer.x); throw undefined; } });
    canvas.on('connection', event => { if (event.type === 'clickConnectEnd') seen.push(event.state.pointer.x); });
    let error: unknown; try { canvas.graphState.removeNode('a'); } catch (failure) { error = failure; }
    expect(error).toBeInstanceOf(AggregateError); expect((error as AggregateError).errors).toEqual([first, undefined]);
    expect(seen).toHaveLength(2); expect(seen[0]).not.toBe(999); expect(seen[1]).toBe(seen[0]); expect(canvas.getConnectionState()).toBeNull();
    canvas.destroy();
  });
  it('does not include interactive connection controls in the PNG scene', async () => {
    const { host, canvas } = mount();
    expect(host.querySelector('[data-reconnect-edge]')).not.toBeNull();
    const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' }));
    await canvas.exportPng({ rasterize });
    expect(rasterize.mock.calls[0]![0]).not.toContain('data-reconnect-edge');
    expect(rasterize.mock.calls[0]![0]).not.toContain('data-connection-preview');
    expect(host.querySelector('[data-reconnect-edge]')).not.toBeNull();
    canvas.destroy();
  });
  it('starts a reconnect click from the uncaptured endpoint click, then chooses the target', async () => {
    const { host, canvas, handle } = mount();
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    const endpoint = host.querySelector<SVGElement>('[data-reconnect-edge="old"][data-reconnect-endpoint="target"]')!;
    const events: string[] = []; canvas.on('connection', (event) => events.push(event.type));
    endpoint.dispatchEvent(pointer('pointerdown', 180));
    root.dispatchEvent(pointer('pointerup', 180));
    endpoint.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(events).toEqual(['clickConnectStart', 'reconnectStart']);
    await new Promise((done) => setTimeout(done, 0));
    handle('c', 'target').click();
    expect(canvas.graphState.getEdge('xy-edge__aout-cin')?.target).toBe('c');
    canvas.destroy();
  });
  it('reconnects by dragging an endpoint to a different target', () => {
    const { host, canvas } = mount();
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    const endpoint = host.querySelector<SVGElement>('[data-reconnect-edge="old"][data-reconnect-endpoint="target"]')!;
    endpoint.dispatchEvent(pointer('pointerdown', 180));
    root.dispatchEvent(pointer('pointermove', 405));
    root.dispatchEvent(pointer('pointerup', 405));
    expect(canvas.graphState.getEdge('xy-edge__aout-cin')).toMatchObject({ source: 'a', target: 'c', data: { kept: true } });
    canvas.destroy();
  });
  it('pans while dragging near the edge and cancels the scheduled frame on pointer cancellation', () => {
    let frame: FrameRequestCallback | undefined;
    const request = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => { frame = callback; return 42; });
    const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
    const { host, canvas, handle } = mount();
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    handle('a', 'source').dispatchEvent(pointer('pointerdown', 105));
    root.dispatchEvent(pointer('pointermove', 799));
    expect(request).toHaveBeenCalled();
    const before = canvas.getViewport();
    frame!(0);
    expect(canvas.getViewport().x).toBe(before.x - 8);
    root.dispatchEvent(pointer('pointercancel', 799));
    expect(cancel).toHaveBeenCalledWith(42);
    canvas.destroy();
  });
  it('rejects invalid targets, supports Escape cancellation and leaves graph untouched', () => {
    const { host, canvas, handle } = mount({ connection: { validate: () => false } });
    const events: string[] = []; canvas.on('connection', (event) => events.push(`${event.type}:${event.outcome ?? ''}`));
    handle('a', 'source').click(); handle('c', 'target').click();
    expect(canvas.getSnapshot().edges).toHaveLength(1);
    expect(events).toContain('clickConnectEnd:invalid');
    handle('a', 'source').click();
    host.querySelector('.graphkit-canvas')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(events.at(-1)).toBe('clickConnectEnd:cancelled');
    canvas.destroy();
  });
  it('leaves a composing Escape to the host while retaining ordinary connection cancellation', () => {
    const { host, canvas, handle } = mount();
    const input = document.createElement('input'); host.querySelector('[data-node-id="a"]')!.append(input);
    const bubbled = vi.fn(); host.addEventListener('keydown', bubbled);
    try {
      handle('a', 'source').click(); input.focus();
      const composing = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true, isComposing: true });
      input.dispatchEvent(composing);
      expect(canvas.getConnectionState()?.input).toBe('click');
      expect(composing.defaultPrevented).toBe(false); expect(bubbled).toHaveBeenCalledOnce();
      const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      host.querySelector('.graphkit-canvas')!.dispatchEvent(escape);
      expect(canvas.getConnectionState()).toBeNull(); expect(escape.defaultPrevented).toBe(true);
    } finally { canvas.destroy(); }
  });
  it.each(['light', 'open'] as const)('does not cancel the outer connection for Escape in a nested canvas in %s DOM', mode => {
    const { host, canvas, handle } = mount();
    const parentNode = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    const nestedHost = document.createElement('div'); parentNode.append(nestedHost);
    const mountPoint = mode === 'open' ? nestedHost.attachShadow({ mode: 'open' }).appendChild(document.createElement('div')) : nestedHost;
    const nested = createWorkflowCanvas(mountPoint, { nodes: [], edges: [] }, { jumps: false });
    const innerRoot = mountPoint.querySelector<HTMLElement>('.graphkit-canvas')!;
    const outerRoot = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    let bubbled = 0; host.addEventListener('keydown', () => { bubbled++; });
    handle('a', 'source').click(); expect(canvas.getConnectionState()?.input).toBe('click');
    innerRoot.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }));
    expect(canvas.getConnectionState()?.input).toBe('click'); expect(bubbled).toBe(1);
    outerRoot.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(canvas.getConnectionState()).toBeNull();
    nested.destroy(); canvas.destroy();
  });
});

it('updates built-in handle feedback on valid target, leave and pointer cancellation', () => {
 const {host,canvas,handle}=mount();
 try {
  const source=handle('a','source'), target=handle('c','target');
  source.dispatchEvent(pointer('pointerdown',105));
  target.dispatchEvent(pointer('pointermove',405));
  expect(source.dataset.connectionFrom).toBe('true');
  expect(target.dataset.connectionValid).toBe('true');
  host.querySelector<HTMLElement>('.graphkit-canvas')!.dispatchEvent(pointer('pointermove',600));
  expect(target.hasAttribute('data-connection-valid')).toBe(false);
  host.querySelector<HTMLElement>('.graphkit-canvas')!.dispatchEvent(pointer('pointercancel',600));
  expect(source.hasAttribute('data-connection-from')).toBe(false);
  expect(canvas.getConnectionState()).toBeNull();
 } finally {canvas.destroy();}
});

it('does not create an edge when a JS connection validator returns a Promise', () => {
  const failures: ErrorEvent[] = []; const onError = (event: ErrorEvent) => { failures.push(event); event.preventDefault(); };
  window.addEventListener('error', onError);
  const { canvas, handle } = mount({ connection: { validate: (() => Promise.resolve(false)) as never } });
  try {
    handle('a', 'source').click(); handle('c', 'target').click();
    expect(canvas.getSnapshot().edges.map(edge => edge.id)).toEqual(['old']);
    expect(canvas.getConnectionState()).toBeNull(); expect(failures.some(event => /validator.*boolean/i.test(event.message))).toBe(true);
  } finally { canvas.destroy(); window.removeEventListener('error', onError); }
});
it.each([false,true])('isolates canvas connection events while retaining native input (controlled=%s)', controlled=>{
 const {canvas,handle}=mount({controlled:{edges:controlled}});const seen:Array<{type:string;start:string;pointer:number;native:Event|null|undefined}>=[];
 canvas.on('connection',event=>{event.state.start.nodeId='poison';event.state.pointer.x=999;});
 canvas.on('connection',event=>seen.push({type:event.type,start:event.state.start.nodeId,pointer:event.state.pointer.x,native:event.nativeEvent}));
 try {const down=new MouseEvent('click',{bubbles:true,clientX:105,clientY:10});const up=new MouseEvent('click',{bubbles:true,clientX:405,clientY:10});handle('a','source').dispatchEvent(down);handle('c','target').dispatchEvent(up);expect(seen.length).toBeGreaterThanOrEqual(2);expect(seen.every(event=>event.start==='a'&&event.pointer!==999)).toBe(true);expect(seen[0]!.native).toBe(down);expect(seen.at(-1)!.native).toBe(up);expect(canvas.getSnapshot().edges.length).toBe(controlled?1:2);}finally{canvas.destroy();}
});
it('isolates reconnect originalEdge collections while preserving event alias and opaque host data',()=>{
 const {host,canvas}=mount();class Opaque { value=1; }const opaque=new Opaque();const data={map:new Map([['k','v']]),opaque};canvas.graphState.updateEdge('old',{data});const seen:Array<{size:number;alias:boolean;opaque:boolean;native:Event|null|undefined}>=[];
 canvas.on('connection',event=>{const edge=event.originalEdge as {data?:typeof data}|undefined;edge?.data?.map.clear();});
 canvas.on('connection',event=>{const edge=event.originalEdge as {data?:typeof data}|undefined;if(edge)seen.push({size:edge.data!.map.size,alias:event.originalEdge===event.state.originalEdge,opaque:edge.data!.opaque===opaque,native:event.nativeEvent});});
 try {const native=new KeyboardEvent('keydown',{key:'Enter',bubbles:true});host.querySelector<SVGElement>('[data-reconnect-edge="old"][data-reconnect-endpoint="target"]')!.dispatchEvent(native);expect(seen.length).toBeGreaterThan(0);expect(seen.every(item=>item.size===1&&item.alias&&item.opaque&&item.native===native)).toBe(true);}finally{canvas.destroy();}
});
