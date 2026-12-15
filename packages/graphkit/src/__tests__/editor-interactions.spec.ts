import { JSDOM } from 'jsdom';
import { describe, expect, it, vi } from 'vitest';
import { installWorkflowEditorInteractions, WORKFLOW_NODE_MIME, type WorkflowContextTarget } from '../editor-interactions.js';
import { createWorkflowCanvas } from '../canvas.js';

it('does not handle a redispatched drop whose default was already prevented', () => {
  const dom = new JSDOM('<div class="graphkit-canvas" id="a"></div><div class="graphkit-canvas" id="b"></div>');
  const doc = dom.window.document; const a = doc.querySelector<HTMLElement>('#a')!; const b = doc.querySelector<HTMLElement>('#b')!; const drops: string[] = [];
  const canvas = { getSelectedNodes: () => [], screenToFlowPosition: (point: { x: number; y: number }) => point };
  const install = (root: HTMLElement, name: string) => installWorkflowEditorInteractions({ root, canvas, actions: () => [], onDrop: () => { drops.push(name); return 'committed'; }, onError: error => { throw error; } });
  const first = install(a, 'a'), second = install(b, 'b');
  try { const event = new dom.window.MouseEvent('drop', { bubbles: true, composed: true, cancelable: true }); Object.defineProperty(event, 'dataTransfer', { value: { types: [WORKFLOW_NODE_MIME], getData: () => '{"version":1,"type":"task"}' } }); a.dispatchEvent(event); b.dispatchEvent(event); b.dispatchEvent(event); expect(drops).toEqual(['a']); }
  finally { first.destroy(); second.destroy(); dom.window.close(); }
});

function fixture(selected: string[] = [], selectedEdges: string[] = []) {
  const dom = new JSDOM('<!doctype html><div id="root" tabindex="0"><div data-node-id="a" tabindex="0">A</div><div data-node-id="b" tabindex="0">B</div><svg><path data-edge-hit="ab"></path></svg><input></div>', { url: 'https://example.test/' });
  const document = dom.window.document; const root = document.querySelector<HTMLElement>('#root')!;
  const received: WorkflowContextTarget[] = []; const errors: unknown[] = [];
  const onDrop = vi.fn(() => 'committed' as const);
  const controller = installWorkflowEditorInteractions({ root, canvas: { getSelectedNodes: () => selected.map((id) => ({ id, label: id, position: { x: 0, y: 0 } })), getSelectedEdges: () => selectedEdges.map((id) => ({ id, source: 'a', target: 'b' })), screenToFlowPosition: ({ x, y }) => ({ x: (x - 10) / 2, y: (y - 20) / 2 }) }, actions: (target) => { received.push(target); return [{ id: 'one', label: 'First', run() {} }, { id: 'two', label: 'Second', run() {} }]; }, onDrop, onError: (error) => errors.push(error) });
  return { dom, document, root, controller, received, errors, onDrop };
}

describe('context menu and external drops', () => {
  it('leaves cancelled, modified and composing keys in an open menu to the host', () => {
    const f=fixture();f.controller.openMenu({kind:'pane'});const first=f.document.querySelector<HTMLElement>('[role=menuitem]')!;const bubbled=vi.fn();f.root.addEventListener('keydown',bubbled);
    try {for(const init of [{ctrlKey:true},{metaKey:true},{altKey:true},{isComposing:true}]){first.dispatchEvent(new f.dom.window.KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true,...init}));expect(f.document.activeElement === first).toBe(true);}
      const block=(event:Event)=>event.preventDefault();f.root.addEventListener('keydown',block,true);first.dispatchEvent(new f.dom.window.KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));f.root.removeEventListener('keydown',block,true);expect(f.document.activeElement === first).toBe(true);expect(bubbled).toHaveBeenCalledTimes(5);
      first.dispatchEvent(new f.dom.window.KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));expect(f.document.activeElement?.textContent).toBe('Second');
      const second=f.document.activeElement!;second.dispatchEvent(new f.dom.window.KeyboardEvent('keydown',{key:'f',bubbles:true,cancelable:true}));expect(f.document.activeElement === first).toBe(true);
      first.dispatchEvent(new f.dom.window.KeyboardEvent('keydown',{key:'Tab',ctrlKey:true,bubbles:true,cancelable:true}));expect(f.document.querySelector('[role=menu]')).not.toBeNull();const tab=new f.dom.window.KeyboardEvent('keydown',{key:'Tab',shiftKey:true,bubbles:true,cancelable:true});first.dispatchEvent(tab);expect(tab.defaultPrevented).toBe(false);expect(f.document.querySelector('[role=menu]')).toBeNull();
    }finally{f.controller.destroy();f.dom.window.close();}
  });
  it('does not open a context menu when the host cancels mouse or keyboard invocation', () => {
    const f=fixture();const node=f.document.querySelector<HTMLElement>('[data-node-id=a]')!;const block=(event:Event)=>event.preventDefault();f.root.addEventListener('contextmenu',block,true);f.root.addEventListener('keydown',block,true);const bubbled=vi.fn();f.root.addEventListener('contextmenu',bubbled);f.root.addEventListener('keydown',bubbled);
    try {node.dispatchEvent(new f.dom.window.MouseEvent('contextmenu',{bubbles:true,cancelable:true}));node.dispatchEvent(new f.dom.window.KeyboardEvent('keydown',{key:'ContextMenu',bubbles:true,cancelable:true}));expect(f.received).toEqual([]);expect(bubbled).toHaveBeenCalledTimes(2);}
    finally{f.controller.destroy();f.dom.window.close();}
  });
  it('passes a keydown without key through an open action menu', () => {
    const f = fixture(); f.controller.openMenu({kind:'pane'});
    const errors = vi.fn((event: ErrorEvent) => event.preventDefault()); const propagated = vi.fn();
    f.dom.window.addEventListener('error', errors); f.root.addEventListener('keydown', propagated);
    const event = new f.dom.window.KeyboardEvent('keydown',{bubbles:true,cancelable:true}); Object.defineProperty(event,'key',{value:undefined});
    try { f.document.querySelector<HTMLElement>('[role=menuitem]')!.dispatchEvent(event); expect(errors).not.toHaveBeenCalled(); expect(propagated).toHaveBeenCalledOnce(); expect(event.defaultPrevented).toBe(false); }
    finally { f.dom.window.removeEventListener('error', errors); f.controller.destroy(); f.dom.window.close(); }
  });
  it('preserves native mouse and keyboard context menus on selects and options', () => {
    const f = fixture(); const select = f.document.createElement('select'); const option = f.document.createElement('option'); select.append(option); f.root.append(select);
    for (const target of [select, option]) {
      const mouse = new f.dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }); target.dispatchEvent(mouse);
      const key = new f.dom.window.KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true, cancelable: true }); target.dispatchEvent(key);
      expect(mouse.defaultPrevented).toBe(false); expect(key.defaultPrevented).toBe(false);
    }
    expect(f.received).toEqual([]); f.controller.destroy(); f.dom.window.close();
  });
  it('reports failures obtaining menu actions and restores the prior focus', () => {
    const dom = new JSDOM('<div id="root" tabindex="0"></div>'); const doc = dom.window.document; const root = doc.querySelector<HTMLElement>('#root')!;
    const failure = new Error('actions failed'); const errors: unknown[] = []; let fail = false;
    const interactions = installWorkflowEditorInteractions({ root, canvas: { getSelectedNodes: () => [], screenToFlowPosition: point => point }, actions: () => { if (fail) throw failure; return [{ id: 'one', label: 'One', run() {} }]; }, onDrop: () => 'cancelled', onError: error => errors.push(error) });
    root.focus(); interactions.openMenu({ kind: 'pane' }); fail = true;
    root.dispatchEvent(new dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    expect(errors).toEqual([failure]); expect(doc.querySelector('[role=menu]')).toBeNull(); expect(doc.activeElement).toBe(root);
    interactions.destroy(); dom.window.close();
  });
  it.each(['', 'plaintext-only'])('preserves native context menus for contenteditable="%s" and descendants', (value) => {
    const f = fixture(); const editable = f.document.createElement('div'); editable.setAttribute('contenteditable', value);
    const child = f.document.createElement('span'); editable.append(child); f.root.append(editable);
    const mouse = new f.dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }); child.dispatchEvent(mouse);
    const key = new f.dom.window.KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true, cancelable: true }); child.dispatchEvent(key);
    expect(mouse.defaultPrevented).toBe(false); expect(key.defaultPrevented).toBe(false); expect(f.received).toEqual([]);
    f.controller.destroy(); f.dom.window.close();
  });
  it.each(['button', 'select', '[role="button"]', '[contenteditable=""]', '[contenteditable="plaintext-only"]'])('does not start long press on %s', (selector) => {
    vi.useFakeTimers();
    const f = fixture(); const container = f.document.createElement('div');
    container.innerHTML = '<button><span>Button</span></button><select><option>Option</option></select><div role="button"><span>Action</span></div><div contenteditable=""><span>Editable</span></div><div contenteditable="plaintext-only"><span>Plain</span></div>';
    f.root.append(container); const element = container.querySelector(selector)!; const target = element.firstElementChild ?? element;
    const event = new f.dom.window.MouseEvent('pointerdown', { bubbles: true }); Object.defineProperties(event, { pointerType: { value: 'touch' }, pointerId: { value: 12 } });
    try { target.dispatchEvent(event); vi.advanceTimersByTime(600); expect(f.received).toEqual([]); expect(f.document.querySelector('[role=menu]')).toBeNull(); }
    finally { f.controller.destroy(); f.dom.window.close(); vi.useRealTimers(); }
  });
  it('routes context to node, selection, edge and pane without hijacking text fields', () => {
    const f = fixture(['a', 'b']); const click = (selector: string) => f.document.querySelector(selector)!.dispatchEvent(new f.dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 50, clientY: 40 }));
    click('[data-node-id=a]'); expect(f.received.at(-1)).toEqual({ kind: 'selection', ids: ['a', 'b'] });
    click('[data-edge-hit]'); expect(f.received.at(-1)).toEqual({ kind: 'edge', id: 'ab' });
    click('#root'); expect(f.received.at(-1)).toEqual({ kind: 'pane' });
    const count = f.received.length; click('input'); expect(f.received).toHaveLength(count);
    f.controller.destroy(); f.dom.window.close();
    const single = fixture(); single.document.querySelector('[data-node-id=a]')!.dispatchEvent(new single.dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true })); expect(single.received[0]).toEqual({ kind: 'node', id: 'a' }); single.controller.destroy(); single.dom.window.close();
  });
  it('retains selected edges in a mixed-selection context', () => {
    const f = fixture(['a'], ['ab']);
    f.document.querySelector('[data-edge-hit]')!.dispatchEvent(new f.dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    expect(f.received.at(-1)).toEqual({ kind: 'selection', ids: ['a'], edgeIds: ['ab'] });
    f.controller.destroy(); f.dom.window.close();
  });
  it('opens from the keyboard, navigates actions and restores focus on Escape', () => {
    const f = fixture(); const node = f.document.querySelector<HTMLElement>('[data-node-id=a]')!; node.focus();
    node.dispatchEvent(new f.dom.window.KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, cancelable: true }));
    expect(f.document.activeElement?.textContent).toBe('First');
    f.document.activeElement!.dispatchEvent(new f.dom.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); expect(f.document.activeElement?.textContent).toBe('Second');
    f.document.activeElement!.dispatchEvent(new f.dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); expect(f.document.activeElement).toBe(node); expect(f.document.querySelector('[role=menu]')).toBeNull();
    f.controller.destroy(); f.dom.window.close();
  });
  it('restores the originating focus before allowing Tab navigation', () => {
    const f = fixture(); const node = f.document.querySelector<HTMLElement>('[data-node-id=a]')!; node.focus();
    f.controller.openMenu({ kind: 'node', id: 'a' });
    const event = new f.dom.window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    f.document.activeElement!.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false); expect(f.document.activeElement).toBe(node); expect(f.document.querySelector('[role=menu]')).toBeNull();
    f.controller.destroy(); f.dom.window.close();
  });
  it('cancels the active canvas pointer before opening a long-press menu', () => {
    vi.useFakeTimers();
    try {
      const f = fixture(); const cancel = vi.fn(); f.root.addEventListener('pointercancel', cancel);
      const event = new f.dom.window.MouseEvent('pointerdown', { bubbles: true, clientX: 20, clientY: 30 });
      Object.defineProperties(event, { pointerType: { value: 'touch' }, pointerId: { value: 12 } });
      f.root.dispatchEvent(event); vi.advanceTimersByTime(600);
      expect(cancel).toHaveBeenCalledOnce(); expect(cancel.mock.calls[0]![0].pointerId).toBe(12); expect(f.document.querySelector('[role=menu]')).not.toBeNull();
      f.controller.destroy(); f.dom.window.close();
    } finally { vi.useRealTimers(); }
  });
  it('cancels a live node drag before opening the long-press menu', () => {
    vi.useFakeTimers();
    const dom = new JSDOM('<!doctype html><div id="host"></div>', { url: 'https://example.test/', pretendToBeVisual: true });
    const host = dom.window.document.querySelector<HTMLElement>('#host')!;
    const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }], edges: [] });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const events: string[] = [];
    canvas.on('move', event => events.push(event.type));
    const interactions = installWorkflowEditorInteractions({ root, canvas, actions: () => [{ id: 'one', label: 'First', run() {} }], onDrop: () => 'cancelled', onError: error => { throw error; } });
    const pointer = (type: string, x: number) => {
      const event = new dom.window.MouseEvent(type, { bubbles: true, button: 0, clientX: x });
      Object.defineProperties(event, { pointerType: { value: 'touch' }, pointerId: { value: 12 } }); return event;
    };
    try {
      host.querySelector<HTMLElement>('[data-node-id=a]')!.dispatchEvent(pointer('pointerdown', 0));
      root.dispatchEvent(pointer('pointermove', 4)); expect(events).toContain('start');
      vi.advanceTimersByTime(600); expect(events).toContain('cancel');
      root.dispatchEvent(pointer('pointerup', 4));
      expect(events).not.toContain('end'); expect(canvas.getSnapshot().nodes[0]!.position).toEqual({ x: 0, y: 0 });
    } finally { interactions.destroy(); canvas.destroy(); dom.window.close(); vi.useRealTimers(); }
  });
  it('leaves unrelated drop events to their owner', () => {
    const f = fixture(); const event = new f.dom.window.Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: { types: ['text/plain'], getData: () => 'text' } });
    f.root.dispatchEvent(event); expect(event.defaultPrevented).toBe(false); expect(f.errors).toEqual([]); expect(f.onDrop).not.toHaveBeenCalled();
    f.controller.destroy(); f.dom.window.close();
  });
  it('moves focus to the canvas when an action removes the formerly focused node', async () => {
    const dom = new JSDOM('<!doctype html><div id="root" tabindex="0"><div data-node-id="a" tabindex="0">A</div></div>', { url: 'https://example.test/' });
    const doc = dom.window.document; const root = doc.querySelector<HTMLElement>('#root')!; const node = doc.querySelector<HTMLElement>('[data-node-id=a]')!;
    const interactions = installWorkflowEditorInteractions({ root, canvas: { getSelectedNodes: () => [], screenToFlowPosition: (point) => point }, actions: () => [{ id: 'delete', label: 'Delete', run: async () => { node.remove(); } }], onDrop: () => 'cancelled', onError: (error) => { throw error; } });
    node.focus(); node.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true }));
    doc.querySelector<HTMLButtonElement>('[role=menuitem]')!.click(); await Promise.resolve(); await Promise.resolve();
    expect(doc.activeElement).toBe(root);
    interactions.destroy(); dom.window.close();
  });
  it('reports action errors and removes menu and listeners on disposal', async () => {
    const dom = new JSDOM('<!doctype html><div id="root" tabindex="0"></div>'); const doc = dom.window.document; const root = doc.querySelector<HTMLElement>('#root')!; const errors: unknown[] = [];
    const failure = new Error('host action failed');
    const interactions = installWorkflowEditorInteractions({ root, canvas: { getSelectedNodes: () => [], screenToFlowPosition: (point) => point }, actions: () => [{ id: 'fail', label: 'Fail', run: async () => { throw failure; } }], onDrop: () => 'proposed', onError: (error) => errors.push(error) });
    interactions.openMenu({ kind: 'pane' }); doc.querySelector<HTMLButtonElement>('[role=menuitem]')!.click(); await Promise.resolve(); await Promise.resolve(); expect(errors).toEqual([failure]);
    interactions.openMenu({ kind: 'pane' }); interactions.destroy(); expect(doc.querySelector('[role=menu]')).toBeNull();
    root.dispatchEvent(new dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true })); expect(doc.querySelector('[role=menu]')).toBeNull(); dom.window.close();
  });
  it('validates typed drop, converts screen coordinates and reports host decision', async () => {
    const f = fixture(); await expect(f.controller.drop({ version: 1, type: 'task', data: { id: 4 } }, { x: 30, y: 60 })).resolves.toBe('committed');
    expect(f.onDrop).toHaveBeenCalledWith({ version: 1, type: 'task', data: { id: 4 } }, { x: 10, y: 20 });
    f.onDrop.mockReturnValueOnce('proposed' as 'committed');
    await expect(f.controller.drop({ version: 1, type: 'task' }, { x: 30, y: 60 })).resolves.toBe('proposed');
    await expect(f.controller.drop({ version: 1, type: '' }, { x: 1, y: 2 })).rejects.toThrow(/nonempty/);
    const event = new f.dom.window.Event('drop', { bubbles: true, cancelable: true }); Object.defineProperty(event, 'dataTransfer', { value: { types: [WORKFLOW_NODE_MIME], getData: (key: string) => key === WORKFLOW_NODE_MIME ? '{bad' : '' } }); f.root.dispatchEvent(event); expect(f.errors).toHaveLength(1);
    f.controller.destroy(); await expect(f.controller.drop({ version: 1, type: 'task' }, { x: 1, y: 1 })).rejects.toThrow(/disposed/); f.dom.window.close();
  });
});

it('routes moved control owner to node and mixed selection for mouse and keyboard', () => {
  const f = fixture(['a'], ['ab']); const wrapper = f.document.createElement('div'); wrapper.dataset.workflowControlOwner = 'a';
  const button = f.document.createElement('button'); wrapper.append(button); f.root.append(wrapper); button.focus();
  button.dispatchEvent(new f.dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  button.dispatchEvent(new f.dom.window.KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, cancelable: true }));
  expect(f.received).toEqual([{ kind: 'selection', ids: ['a'], edgeIds: ['ab'] }, { kind: 'selection', ids: ['a'], edgeIds: ['ab'] }]);
  f.controller.destroy(); f.dom.window.close();
  const single = fixture(); const owner = single.document.createElement('div'); owner.dataset.workflowControlOwner = 'a';
  const control = single.document.createElement('button'); owner.append(control); single.root.append(owner);
  control.dispatchEvent(new single.dom.window.KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true, cancelable: true }));
  expect(single.received).toEqual([{ kind: 'node', id: 'a' }]); single.controller.destroy(); single.dom.window.close();
});

it('ignores owners that do not belong to this canvas and does not handle nested canvas twice', () => {
  const dom = new JSDOM('<div class="graphkit-canvas" id="outer"><div data-node-id="a"></div><div class="graphkit-canvas" id="inner"><div data-node-id="a"></div><div data-workflow-control-owner="a"><button></button></div></div><div data-workflow-control-owner="missing"><button></button></div></div>');
  const doc = dom.window.document; const outer = doc.querySelector<HTMLElement>('#outer')!, inner = doc.querySelector<HTMLElement>('#inner')!;
  const calls: string[] = []; const canvas = { getSelectedNodes: () => [], screenToFlowPosition: (point: { x: number; y: number }) => point };
  const install = (root: HTMLElement, name: string) => installWorkflowEditorInteractions({ root, canvas, actions: target => { calls.push(`${name}:${target.kind}`); return []; }, onDrop: () => 'cancelled', onError: error => { throw error; } });
  const a = install(outer, 'outer'), b = install(inner, 'inner');
  inner.querySelector('button')!.dispatchEvent(new dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  expect(calls).toEqual(['inner:node']);
  outer.querySelector('[data-workflow-control-owner=missing] button')!.dispatchEvent(new dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  expect(calls).toEqual(['inner:node', 'outer:pane']);
  a.destroy(); b.destroy(); dom.window.close();
});

it.each(['light', 'open', 'closed'] as const)('delivers an external drop only to the nested canvas (%s)', async mode => {
  const dom = new JSDOM('<div class="graphkit-canvas" id="outer"><div id="mount"></div></div>');
  const doc = dom.window.document; const outer = doc.querySelector<HTMLElement>('#outer')!; const mount = doc.querySelector<HTMLElement>('#mount')!; const inner = doc.createElement('div'); inner.className = 'graphkit-canvas'; inner.innerHTML = '<span></span>'; (mode === 'light' ? mount : mount.attachShadow({ mode })).append(inner); const drops: string[] = []; const host = vi.fn((event: Event) => event.preventDefault());
  const canvas = { getSelectedNodes: () => [], screenToFlowPosition: (point: { x: number; y: number }) => point };
  const install = (root: HTMLElement, name: string) => installWorkflowEditorInteractions({ root, canvas, actions: () => [], onDrop: () => { drops.push(name); return 'committed'; }, onError: error => { throw error; } });
  const a = install(outer, 'outer'), b = install(inner, 'inner'); outer.addEventListener('drop', host);
  try { const event = new dom.window.MouseEvent('drop', { bubbles: true, composed: true, cancelable: true }); Object.defineProperty(event, 'dataTransfer', { value: { types: [WORKFLOW_NODE_MIME], getData: () => '{"version":1,"type":"task"}' } }); inner.querySelector('span')!.dispatchEvent(event); expect(drops).toEqual(['inner']); const fresh = () => { const next = new dom.window.MouseEvent('drop', { bubbles: true, composed: true, cancelable: true }); Object.defineProperty(next, 'dataTransfer', { value: { types: [WORKFLOW_NODE_MIME], getData: () => '{\"version\":1,\"type\":\"task\"}' } }); return next; }; outer.dispatchEvent(fresh()); mount.dispatchEvent(fresh()); await Promise.resolve(); expect(drops).toEqual(['inner', 'outer', 'outer']); expect(host).toHaveBeenCalledTimes(3); }
  finally { a.destroy(); b.destroy(); dom.window.close(); }
});

it.each(['light', 'open', 'closed'] as const)('opens only the nested canvas menu for a long press (%s)', mode => {
  vi.useFakeTimers(); const dom = new JSDOM('<div class="graphkit-canvas" id="outer"><div id="mount"></div></div>');
  const doc = dom.window.document; const outer = doc.querySelector<HTMLElement>('#outer')!; const mount = doc.querySelector<HTMLElement>('#mount')!; const inner = doc.createElement('div'); inner.className = 'graphkit-canvas'; inner.innerHTML = '<span></span>'; (mode === 'light' ? mount : mount.attachShadow({ mode })).append(inner); const menus: string[] = [];
  const canvas = { getSelectedNodes: () => [], screenToFlowPosition: (point: { x: number; y: number }) => point };
  const install = (root: HTMLElement, name: string) => installWorkflowEditorInteractions({ root, canvas, actions: () => { menus.push(name); return [{ id: 'x', label: 'Action', run() {} }]; }, onDrop: () => 'cancelled', onError: error => { throw error; } });
  const a = install(outer, 'outer'), b = install(inner, 'inner');
  try { const event = new dom.window.MouseEvent('pointerdown', { bubbles: true, composed: true }); Object.defineProperties(event, { pointerType: { value: 'touch' }, pointerId: { value: 3 } }); inner.querySelector('span')!.dispatchEvent(event); vi.advanceTimersByTime(600); expect(menus).toEqual(['inner']); }
  finally { a.destroy(); b.destroy(); dom.window.close(); vi.useRealTimers(); }
});

it.each(['pointercancel', 'destroy'] as const)('does not open a nested closed-shadow menu after %s', action => {
  vi.useFakeTimers(); const dom = new JSDOM('<div class="graphkit-canvas" id="outer"><div id="mount"></div></div>');
  const doc = dom.window.document; const outer = doc.querySelector<HTMLElement>('#outer')!; const inner = doc.createElement('div'); inner.className = 'graphkit-canvas'; inner.innerHTML = '<span></span>'; doc.querySelector('#mount')!.attachShadow({ mode: 'closed' }).append(inner); const menus: string[] = [];
  const canvas = { getSelectedNodes: () => [], screenToFlowPosition: (point: { x: number; y: number }) => point };
  const install = (root: HTMLElement, name: string) => installWorkflowEditorInteractions({ root, canvas, actions: () => { menus.push(name); return []; }, onDrop: () => 'cancelled', onError: error => { throw error; } });
  const a = install(outer, 'outer'), b = install(inner, 'inner');
  try {
    const event = new dom.window.MouseEvent('pointerdown', { bubbles: true, composed: true }); Object.defineProperties(event, { pointerType: { value: 'touch' }, pointerId: { value: 3 } }); inner.querySelector('span')!.dispatchEvent(event);
    if (action === 'destroy') b.destroy(); else { const cancel = new dom.window.Event('pointercancel', { bubbles: true, composed: true }); Object.defineProperty(cancel, 'pointerId', { value: 3 }); inner.dispatchEvent(cancel); }
    vi.advanceTimersByTime(600); expect(menus).toEqual([]);
  } finally { a.destroy(); b.destroy(); dom.window.close(); vi.useRealTimers(); }
});

it('reports a single node event and node menu for an actual group control without affecting another canvas', () => {
  const dom = new JSDOM('<div id="one"></div><div id="two"></div>'); const doc = dom.window.document;
  const graph = { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, group: { expanded: true }, resizable: true, selected: true }], edges: [] };
  const one = createWorkflowCanvas(doc.querySelector<HTMLElement>('#one')!, graph); const two = createWorkflowCanvas(doc.querySelector<HTMLElement>('#two')!, graph);
  const firstRoot = doc.querySelector<HTMLElement>('#one .graphkit-canvas')!, secondRoot = doc.querySelector<HTMLElement>('#two .graphkit-canvas')!;
  const menus: string[] = []; let firstEvents = 0, secondEvents = 0;
  one.on('nodeContextMenu', () => firstEvents++); two.on('nodeContextMenu', () => secondEvents++);
  const install = (root: HTMLElement, canvas: typeof one, name: string) => installWorkflowEditorInteractions({ root, canvas, actions: target => { menus.push(`${name}:${target.kind}`); return []; }, onDrop: () => 'cancelled', onError: error => { throw error; } });
  const a = install(firstRoot, one, 'one'), b = install(secondRoot, two, 'two');
  firstRoot.querySelector('[data-group-toggle]')!.dispatchEvent(new dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  expect(menus).toEqual(['one:node']); expect(firstEvents).toBe(1); expect(secondEvents).toBe(0);
  a.destroy(); b.destroy(); one.destroy(); two.destroy(); dom.window.close();
});

it('keeps native context menus in open shadow editors and closed hosts with editable semantics', () => {
  const f = fixture(); const node = f.root.querySelector('[data-node-id="a"]')!;
  const host = f.document.createElement('div'); node.append(host); const shadow = host.attachShadow({ mode: 'open' });
  const input = f.document.createElement('input'); const editable = f.document.createElement('div'); editable.setAttribute('contenteditable', 'true'); shadow.append(input, editable);
  const closedHost = f.document.createElement('div'); closedHost.setAttribute('contenteditable', 'true'); node.append(closedHost); const closed = closedHost.attachShadow({ mode: 'closed' }); const nested = f.document.createElement('span'); closed.append(nested);
  for (const element of [input, editable, nested]) {
    const mouse = new f.dom.window.MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true }); element.dispatchEvent(mouse);
    const keyboard = new f.dom.window.KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, composed: true, cancelable: true }); element.dispatchEvent(keyboard);
    expect(mouse.defaultPrevented).toBe(false); expect(keyboard.defaultPrevented).toBe(false);
  }
  expect(f.received).toEqual([]);
  const noneditable = f.document.createElement('span'); noneditable.setAttribute('contenteditable', 'false'); editable.append(noneditable);
  const scoped = new f.dom.window.MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true }); noneditable.dispatchEvent(scoped);
  expect(scoped.defaultPrevented).toBe(true); expect(f.received).toEqual([{ kind: 'node', id: 'a' }]);
  const normal = new f.dom.window.MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true }); node.dispatchEvent(normal);
  expect(normal.defaultPrevented).toBe(true); expect(f.received).toEqual([{ kind: 'node', id: 'a' }, { kind: 'node', id: 'a' }]);
  f.controller.destroy(); f.dom.window.close();
});
it('does not open the workflow menu after a long press inside a shadow input', () => {
  vi.useFakeTimers(); const f = fixture(); const host = f.document.createElement('div'); f.root.append(host);
  const shadow = host.attachShadow({ mode: 'open' }); const input = f.document.createElement('input'); shadow.append(input);
  const event = new f.dom.window.Event('pointerdown', { bubbles: true, composed: true });
  Object.defineProperties(event, { pointerType: { value: 'touch' }, pointerId: { value: 1 }, clientX: { value: 10 }, clientY: { value: 10 } });
  input.dispatchEvent(event); vi.advanceTimersByTime(700); expect(f.received).toEqual([]); f.controller.destroy(); f.dom.window.close(); vi.useRealTimers();
});

it.each(['open', 'closed'] as const)('keeps context actions in the %s shadow theme and restores node focus', mode => {
  const dom = new JSDOM('<div id="outer"></div>'); const doc = dom.window.document; const outer = doc.querySelector<HTMLElement>('#outer')!; const shadow = outer.attachShadow({ mode });
  const root = doc.createElement('div'); root.style.position = 'relative'; root.style.setProperty('--bh-color-surface-overlay', 'rgb(11, 22, 33)'); const node = doc.createElement('div'); node.dataset.nodeId = 'a'; node.tabIndex = 0; root.append(node); shadow.append(root);
  const innerHost = doc.createElement('div'); node.append(innerHost); const inner = innerHost.attachShadow({ mode: 'open' }); const innerContent = doc.createElement('span'); inner.append(innerContent);
  const targets: WorkflowContextTarget[] = []; const interactions = installWorkflowEditorInteractions({ root, canvas: { getSelectedNodes: () => [], screenToFlowPosition: p => p }, actions: target => { targets.push(target); return [{ id: 'first', label: 'First', run() {} }, { id: 'second', label: 'Second', run() {} }]; }, onDrop: () => 'cancelled', onError: error => { throw error; } });
  try {
    node.focus(); innerContent.dispatchEvent(new dom.window.MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true })); expect(targets).toEqual([{ kind: 'node', id: 'a' }]);
    const popup = root.querySelector<HTMLElement>('[role=menu]')!; expect(popup.parentElement).toBe(root); expect(popup.style.background).toContain('var(--bh-color-surface-overlay)');
    const first = popup.querySelector<HTMLButtonElement>('button')!; expect(shadow.activeElement).toBe(first);
    first.dispatchEvent(new dom.window.MouseEvent('pointerdown', { bubbles: true, composed: true })); expect(root.contains(popup)).toBe(true);
    first.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); expect(shadow.activeElement?.textContent).toBe('Second');
    shadow.activeElement!.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); expect(shadow.activeElement).toBe(node); expect(root.querySelector('[role=menu]')).toBeNull();
  } finally { interactions.destroy(); dom.window.close(); }
});

it('shares Beehexa touch target styles for context menus and releases them with the last controller', () => {
  const f=fixture();const secondRoot=f.document.createElement('div');f.document.body.append(secondRoot);
  const second=installWorkflowEditorInteractions({root:secondRoot,canvas:{getSelectedNodes:()=>[],screenToFlowPosition:point=>point},actions:()=>[{id:'x',label:'Action',run(){}}],onDrop:()=> 'cancelled',onError() {}});
  try {
    const styles=f.document.head.querySelectorAll<HTMLStyleElement>('[data-workflow-editor-menu-style]');expect(styles).toHaveLength(1);expect(styles[0]!.textContent).toContain('--bh-size-target-touch');expect(styles[0]!.textContent).toContain('any-pointer:coarse');
    f.controller.openMenu({kind:'pane'});expect(f.root.querySelector('[data-workflow-editor-menu] [role=menuitem]')).not.toBeNull();
    f.controller.destroy();expect(f.document.head.querySelectorAll('[data-workflow-editor-menu-style]')).toHaveLength(1);second.destroy();expect(f.document.head.querySelectorAll('[data-workflow-editor-menu-style]')).toHaveLength(0);
  } finally {f.controller.destroy();second.destroy();f.dom.window.close();}
});

it('does not mount a stale menu after an actions callback opens a replacement or destroys the controller', () => {
  const dom=new JSDOM('<div id="root" tabindex="0"></div>');const doc=dom.window.document;const root=doc.querySelector<HTMLElement>('#root')!;
  let mode:'replace'|'destroy'|'normal'='replace';let controller:ReturnType<typeof installWorkflowEditorInteractions>;
  controller=installWorkflowEditorInteractions({root,canvas:{getSelectedNodes:()=>[],screenToFlowPosition:point=>point},actions:target=>{
    if(mode==='replace'){mode='normal';controller.openMenu({kind:'node',id:'replacement'});return [{id:'old',label:'Old',run(){}}];}
    if(mode==='destroy'){controller.destroy();return [{id:'late',label:'Late',run(){}}];}
    return [{id:'new',label:target.kind,run(){}}];
  },onDrop:()=> 'cancelled',onError(error){throw error;}});
  try {
    controller.openMenu({kind:'pane'});expect(root.querySelectorAll('[role=menu]')).toHaveLength(1);expect(root.querySelector('[role=menu]')?.textContent).toBe('node');
    mode='destroy';controller.openMenu({kind:'pane'});expect(root.querySelector('[role=menu]')).toBeNull();expect(doc.head.querySelector('[data-workflow-editor-menu-style]')).toBeNull();
  } finally {controller.destroy();dom.window.close();}
});

it.each(['edgeLabelBackground', 'rendererEdgeLabel'] as const)('routes %s to the edge menu and typed external drop', async key => {
  const f = fixture(); const svg = f.root.querySelector('svg')!; const label = f.document.createElementNS('http://www.w3.org/2000/svg', 'g'); label.dataset[key] = 'ab'; svg.append(label);
  try {
    const context = new f.dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }); label.dispatchEvent(context);
    expect(context.defaultPrevented).toBe(true); expect(f.received.at(-1)).toEqual({ kind: 'edge', id: 'ab' });
    const event = new f.dom.window.MouseEvent('drop', { bubbles: true, cancelable: true, clientX: 0, clientY: 0 }); Object.defineProperty(event, 'dataTransfer', { value: { types: [WORKFLOW_NODE_MIME], getData: () => '{"version":1,"type":"task"}' } });
    label.dispatchEvent(event); await Promise.resolve();
    expect(event.defaultPrevented).toBe(true); expect(f.onDrop).toHaveBeenCalledWith({version: 1, type: 'task'}, { x: -5, y: -10 }, 'ab');
  } finally { f.controller.destroy(); f.dom.window.close(); }
});

it('preserves host context and drops on interactive content in a custom edge label', () => {
  const f = fixture(); const label = f.document.createElement('div'); label.dataset.rendererEdgeLabel = 'ab'; const button = f.document.createElement('button'); label.append(button); f.root.append(label);
  try {
    const mouse = new f.dom.window.MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true }); button.dispatchEvent(mouse);
    const key = new f.dom.window.KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true, composed: true, cancelable: true }); button.dispatchEvent(key);
    const drop = new f.dom.window.Event('drop', { bubbles: true, composed: true, cancelable: true }); Object.defineProperty(drop, 'dataTransfer', { value: { types: [WORKFLOW_NODE_MIME], getData: () => '{"version":1,"type":"task"}' } }); button.dispatchEvent(drop);
    expect(mouse.defaultPrevented).toBe(false); expect(key.defaultPrevented).toBe(false); expect(drop.defaultPrevented).toBe(false); expect(f.received).toEqual([]); expect(f.onDrop).not.toHaveBeenCalled();
  } finally { f.controller.destroy(); f.dom.window.close(); }
});

it.each(['open', 'closed'] as const)('preserves native custom-label control context and typed drag in %s shadow', mode => {
  const f = fixture(); const label = f.document.createElement('div'); label.dataset.rendererEdgeLabel = 'ab'; const host = f.document.createElement('div'); if (mode === 'closed') host.dataset.noDrag = ''; label.append(host); f.root.append(label);
  const shadow = host.attachShadow({ mode }); const button = f.document.createElement('button'); shadow.append(button);
  try {
    for (const type of ['contextmenu', 'dragover', 'drop'] as const) {
      const event = new f.dom.window.MouseEvent(type, { bubbles: true, composed: true, cancelable: true });
      Object.defineProperty(event, 'dataTransfer', { value: { types: [WORKFLOW_NODE_MIME], getData: () => '{"version":1,"type":"task"}' } }); button.dispatchEvent(event); expect(event.defaultPrevented).toBe(false);
    }
    expect(f.received).toEqual([]); expect(f.onDrop).not.toHaveBeenCalled();
  } finally { f.controller.destroy(); f.dom.window.close(); }
});

it('preserves interactive edge-toolbar context and targets noninteractive toolbar content as an edge when IDs collide', () => {
  const dom = new JSDOM('<div id="root"><div data-node-id="same"></div><div data-workflow-control-owner="same"><div data-workflow-edge-toolbar><button>Action</button><span>Label</span></div></div></div>');
  const root = dom.window.document.querySelector<HTMLElement>('#root')!; const targets: WorkflowContextTarget[] = [];
  const controller = installWorkflowEditorInteractions({ root, canvas: { getSelectedNodes: () => [], getSelectedEdges: () => [], getInternalNode: () => ({}) as never, screenToFlowPosition: point => point }, actions: target => { targets.push(target); return []; }, onDrop: () => 'cancelled', onError: error => { throw error; } });
  try {
    const button = root.querySelector('button')!; const mouse = new dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }); button.dispatchEvent(mouse);
    const key = new dom.window.KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true, cancelable: true }); button.dispatchEvent(key);
    expect(mouse.defaultPrevented).toBe(false); expect(key.defaultPrevented).toBe(false); expect(targets).toEqual([]);
    const label = root.querySelector('span')!; const labelEvent = new dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }); label.dispatchEvent(labelEvent);
    expect(labelEvent.defaultPrevented).toBe(true); expect(targets).toEqual([{ kind: 'edge', id: 'same' }]);
  } finally { controller.destroy(); dom.window.close(); }
});

it.each(['detach', 'reparent', 'cancel-reentrant'] as const)('does not open a stale edge toolbar hold after %s', action => {
  vi.useFakeTimers();
  const f = fixture(); const owner = f.document.createElement('div'); owner.dataset.workflowControlOwner = 'ab';
  const toolbar = f.document.createElement('div'); toolbar.dataset.workflowEdgeToolbar = ''; const label = f.document.createElement('span'); toolbar.append(label); owner.append(toolbar); f.root.append(owner);
  const down = new f.dom.window.MouseEvent('pointerdown', { bubbles: true }); Object.defineProperties(down, { pointerType: { value: 'touch' }, pointerId: { value: 12 } });
  try {
    label.dispatchEvent(down);
    if (action === 'detach') owner.remove();
    if (action === 'reparent') { const other = f.document.createElement('div'); other.dataset.workflowControlOwner = 'other'; f.root.append(other); other.append(toolbar); }
    if (action === 'cancel-reentrant') f.root.addEventListener('pointercancel', () => owner.remove(), { once: true });
    vi.advanceTimersByTime(600); expect(f.received).toEqual([]); expect(f.document.querySelector('[role=menu]')).toBeNull();
  } finally { f.controller.destroy(); f.dom.window.close(); vi.useRealTimers(); }
});

it('does not open an old toolbar hold after a new touch starts and ends in pointer cancellation', () => {
  vi.useFakeTimers(); const f = fixture(); const owner = f.document.createElement('div'); owner.dataset.workflowControlOwner = 'ab';
  const toolbar = f.document.createElement('div'); toolbar.dataset.workflowEdgeToolbar = ''; const label = f.document.createElement('span'); toolbar.append(label); owner.append(toolbar); f.root.append(owner);
  const touch = (type: string, id: number) => { const event = new f.dom.window.MouseEvent(type, { bubbles: true }); Object.defineProperties(event, { pointerType: { value: 'touch' }, pointerId: { value: id } }); return event; };
  f.root.addEventListener('pointercancel', () => { label.dispatchEvent(touch('pointerdown', 13)); label.dispatchEvent(touch('pointerup', 13)); }, { once: true });
  try { label.dispatchEvent(touch('pointerdown', 12)); vi.advanceTimersByTime(600); expect(f.received).toEqual([]); }
  finally { f.controller.destroy(); f.dom.window.close(); vi.useRealTimers(); }
});

it('does not open an old toolbar hold when selection lookup starts and ends a new touch', () => {
  vi.useFakeTimers(); const dom = new JSDOM('<div id="root"><div data-workflow-control-owner="ab"><div data-workflow-edge-toolbar><span>Label</span></div></div></div>');
  const root = dom.window.document.querySelector<HTMLElement>('#root')!; const label = root.querySelector('span')!; const actions = vi.fn(() => []); let reenter = true;
  const touch = (type: string, id: number) => { const event = new dom.window.MouseEvent(type, { bubbles: true }); Object.defineProperties(event, { pointerType: { value: 'touch' }, pointerId: { value: id } }); return event; };
  const controller = installWorkflowEditorInteractions({ root, canvas: { getSelectedNodes: () => { if (reenter) { reenter = false; label.dispatchEvent(touch('pointerdown', 13)); label.dispatchEvent(touch('pointerup', 13)); } return []; }, screenToFlowPosition: point => point }, actions, onDrop: () => 'cancelled', onError: error => { throw error; } });
  try { label.dispatchEvent(touch('pointerdown', 12)); vi.advanceTimersByTime(600); expect(actions).not.toHaveBeenCalled(); }
  finally { controller.destroy(); dom.window.close(); vi.useRealTimers(); }
});

it('does not open an old toolbar menu when its actions callback completes a new touch', () => {
  vi.useFakeTimers(); const dom = new JSDOM('<div id="root"><div data-workflow-control-owner="ab"><div data-workflow-edge-toolbar><span>Label</span></div></div></div>');
  const root = dom.window.document.querySelector<HTMLElement>('#root')!; const label = root.querySelector('span')!;
  const touch = (type: string, id: number) => { const event = new dom.window.MouseEvent(type, { bubbles: true }); Object.defineProperties(event, { pointerType: { value: 'touch' }, pointerId: { value: id } }); return event; };
  const controller = installWorkflowEditorInteractions({ root, canvas: { getSelectedNodes: () => [], screenToFlowPosition: point => point }, actions: () => { label.dispatchEvent(touch('pointerdown', 13)); label.dispatchEvent(touch('pointerup', 13)); return [{ id: 'x', label: 'X', run() {} }]; }, onDrop: () => 'cancelled', onError: error => { throw error; } });
  try { label.dispatchEvent(touch('pointerdown', 12)); vi.advanceTimersByTime(600); expect(dom.window.document.querySelector('[role=menu]')).toBeNull(); }
  finally { controller.destroy(); dom.window.close(); vi.useRealTimers(); }
});
it.each(['radio','tab','menuitem','spinbutton','link','menuitemcheckbox','menuitemradio','searchbox','option','gridcell','treeitem','scrollbar'])('preserves %s control in custom edge label', role => {
  const f=fixture();const label=f.document.createElement('div');label.dataset.rendererEdgeLabel='ab';const target=f.document.createElement('span');target.setAttribute('role',role);label.append(target);f.root.append(label);
  try {const event=new f.dom.window.MouseEvent('contextmenu',{bubbles:true,composed:true,cancelable:true});target.dispatchEvent(event);expect(event.defaultPrevented).toBe(false);expect(f.received).toEqual([]);} finally {f.controller.destroy();f.dom.window.close();}
});

it('leaves a host-handled typed drop to the interactive node content', async () => {
  const f = fixture(); const target = f.document.createElement('textarea'); f.root.append(target);
  const propagated = vi.fn(); const handled = vi.fn((event: Event) => event.preventDefault());
  target.addEventListener('dragover', handled); target.addEventListener('drop', handled); f.root.addEventListener('drop', propagated);
  const make = (type: string) => { const event = new f.dom.window.MouseEvent(type, { bubbles: true, composed: true, cancelable: true }); Object.defineProperty(event, 'dataTransfer', { value: { types: [WORKFLOW_NODE_MIME], getData: () => '{"version":1,"type":"task"}', dropEffect: 'move' } }); return event; };
  try {
    const over = make('dragover'); target.dispatchEvent(over);
    expect(over.defaultPrevented).toBe(true); expect((over as unknown as DragEvent).dataTransfer!.dropEffect).toBe('move');
    const drop = make('drop'); target.dispatchEvent(drop); await Promise.resolve();
    expect(drop.defaultPrevented).toBe(true); expect(handled).toHaveBeenCalledTimes(2);
    expect(propagated).toHaveBeenCalledOnce(); expect(f.onDrop).not.toHaveBeenCalled();
  } finally { f.controller.destroy(); f.dom.window.close(); }
});

it.each(['light', 'open', 'closed'] as const)('leaves native editable drop targets alone in %s DOM', async mode => {
  const f = fixture(); const host = f.document.createElement('div'); f.root.append(host);
  if (mode === 'closed') host.dataset.noDrag = '';
  const tree = mode === 'light' ? host : host.attachShadow({ mode }); const input = f.document.createElement('textarea'); tree.append(input);
  const make = (type: string) => { const event = new f.dom.window.MouseEvent(type, { bubbles: true, composed: true, cancelable: true }); Object.defineProperty(event, 'dataTransfer', { value: { types: [WORKFLOW_NODE_MIME, 'text/plain'], getData: () => '{"version":1,"type":"task"}', dropEffect: 'move' } }); return event; };
  const bubble = vi.fn(); f.root.addEventListener('drop', bubble);
  try { const over = make('dragover'); const drop = make('drop'); input.dispatchEvent(over); input.dispatchEvent(drop); await Promise.resolve(); expect(over.defaultPrevented).toBe(false); expect(drop.defaultPrevented).toBe(false); expect(f.onDrop).not.toHaveBeenCalled(); expect(bubble).toHaveBeenCalledOnce(); }
  finally { f.controller.destroy(); f.dom.window.close(); }
});
it.each(['before', 'after'])('respects a touch down cancelled by the host %s the canvas listener', timing => {
  vi.useFakeTimers(); const f = fixture(); let cancels = 0;
  const cancel = (event: Event) => event.preventDefault();
  (timing === 'before' ? f.document : f.root).addEventListener('pointerdown', cancel, timing === 'before');
  f.root.addEventListener('pointercancel', () => cancels++);
  const event = new f.dom.window.MouseEvent('pointerdown', { bubbles: true, cancelable: true });
  Object.defineProperties(event, { pointerType: { value: 'touch' }, pointerId: { value: 7 } });
  try { f.root.dispatchEvent(event); vi.advanceTimersByTime(600); expect(cancels).toBe(0); expect(f.document.querySelector('[role=menu]')).toBeNull(); }
  finally { f.controller.destroy(); f.dom.window.close(); vi.useRealTimers(); }
});

it.each(['pointerup', 'pointercancel', 'pointermove'])('ends a pending hold when the host stops %s propagation', type => {
  vi.useFakeTimers(); const f = fixture(); let cancellations = 0; f.root.addEventListener('pointercancel', () => cancellations++);
  const touch = (name: string, x = 0) => { const event = new f.dom.window.MouseEvent(name, { bubbles: true, cancelable: true, clientX: x }); Object.defineProperties(event, { pointerType: { value: 'touch' }, pointerId: { value: 9 } }); return event; };
  f.root.addEventListener(type, event => event.stopPropagation());
  try { f.root.dispatchEvent(touch('pointerdown')); f.root.dispatchEvent(touch(type, 20)); vi.advanceTimersByTime(600); expect(f.document.querySelector('[role=menu]')).toBeNull(); expect(cancellations).toBe(type === 'pointercancel' ? 1 : 0); }
  finally { f.controller.destroy(); f.dom.window.close(); vi.useRealTimers(); }
});

it('clears touch ownership when the host stops pointerup propagation', async () => {
  vi.useFakeTimers(); const f = fixture(); f.root.addEventListener('pointerup', event => event.stopPropagation());
  const touch = (name: string, id: number) => { const event = new f.dom.window.MouseEvent(name, { bubbles: true }); Object.defineProperties(event, { pointerType: { value: 'touch' }, pointerId: { value: id } }); return event; };
  try { f.root.dispatchEvent(touch('pointerdown', 1)); await Promise.resolve(); f.root.dispatchEvent(touch('pointerup', 1)); f.root.dispatchEvent(touch('pointerdown', 2)); await Promise.resolve(); vi.advanceTimersByTime(600); expect(f.document.querySelector('[role=menu]')).not.toBeNull(); }
  finally { f.controller.destroy(); f.dom.window.close(); vi.useRealTimers(); }
});

it('clears touch ownership after window blur so a new gesture can open the menu', async () => {
  vi.useFakeTimers(); const f = fixture();
  const touch = (id: number) => { const event = new f.dom.window.MouseEvent('pointerdown', { bubbles: true }); Object.defineProperties(event, { pointerType: { value: 'touch' }, pointerId: { value: id } }); return event; };
  try { f.root.dispatchEvent(touch(1)); await Promise.resolve(); f.dom.window.dispatchEvent(new f.dom.window.Event('blur')); f.root.dispatchEvent(touch(2)); await Promise.resolve(); vi.advanceTimersByTime(600); expect(f.document.querySelector('[role=menu]')).not.toBeNull(); }
  finally { f.controller.destroy(); f.dom.window.close(); vi.useRealTimers(); }
});

it('does not start a new hold when a second touch follows a moved first touch', async () => {
  vi.useFakeTimers(); const f = fixture(); let cancellations = 0; f.root.addEventListener('pointercancel', () => cancellations++);
  const touch = (type: string, id: number, x = 0) => { const event = new f.dom.window.MouseEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x }); Object.defineProperties(event, { pointerType: { value: 'touch' }, pointerId: { value: id } }); return event; };
  try {
    f.root.dispatchEvent(touch('pointerdown', 1)); await Promise.resolve(); f.root.dispatchEvent(touch('pointermove', 1, 20));
    f.root.dispatchEvent(touch('pointerdown', 2)); await Promise.resolve(); vi.advanceTimersByTime(600);
    expect(cancellations).toBe(0); expect(f.document.querySelector('[role=menu]')).toBeNull();
    f.root.dispatchEvent(touch('pointerup', 1)); f.root.dispatchEvent(touch('pointerup', 2));
    f.root.dispatchEvent(touch('pointerdown', 3)); await Promise.resolve(); vi.advanceTimersByTime(600);
    expect(f.document.querySelector('[role=menu]')).not.toBeNull();
  } finally { f.controller.destroy(); f.dom.window.close(); vi.useRealTimers(); }
});

it('keeps a hold when another touch starts on a separate canvas', async () => {
  vi.useFakeTimers(); const f = fixture(); const other = f.document.createElement('div'); other.className = 'graphkit-canvas'; f.document.body.append(other);
  const second = installWorkflowEditorInteractions({ root: other, canvas: { getSelectedNodes: () => [], screenToFlowPosition: point => point }, actions: () => [], onDrop: () => 'cancelled', onError: error => { throw error; } });
  const touch = (id: number) => { const event = new f.dom.window.MouseEvent('pointerdown', { bubbles: true, cancelable: true, composed: true }); Object.defineProperties(event, { pointerType: { value: 'touch' }, pointerId: { value: id } }); return event; };
  try { f.root.dispatchEvent(touch(1)); other.dispatchEvent(touch(2)); await Promise.resolve(); vi.advanceTimersByTime(600); expect(f.document.querySelector('[role=menu]')).not.toBeNull(); }
  finally { second.destroy(); f.controller.destroy(); f.dom.window.close(); vi.useRealTimers(); }
});

it('keeps a parent hold when another touch targets a control in a closed-shadow nested canvas', async () => {
  vi.useFakeTimers(); const f = fixture(); const host = f.document.createElement('div'); f.root.append(host);
  const shadow = host.attachShadow({ mode: 'closed' }); const child = f.document.createElement('div'); child.className = 'graphkit-canvas';
  const button = f.document.createElement('button'); child.append(button); shadow.append(child);
  const nested = installWorkflowEditorInteractions({ root: child, canvas: { getSelectedNodes: () => [], screenToFlowPosition: point => point }, actions: () => [], onDrop: () => 'cancelled', onError: error => { throw error; } });
  const touch = (id: number) => { const event = new f.dom.window.MouseEvent('pointerdown', { bubbles: true, cancelable: true, composed: true }); Object.defineProperties(event, { pointerType: { value: 'touch' }, pointerId: { value: id } }); return event; };
  try { f.root.dispatchEvent(touch(1)); button.dispatchEvent(touch(2)); await Promise.resolve(); vi.advanceTimersByTime(600); expect(f.document.querySelector('[role=menu]')).not.toBeNull(); }
  finally { nested.destroy(); f.controller.destroy(); f.dom.window.close(); vi.useRealTimers(); }
});

it.each([false, true])('only cancels a pending hold for an uncancelled second contact (host cancels: %s)', async cancelled => {
  vi.useFakeTimers(); const f = fixture(); let cancellations = 0;
  f.root.addEventListener('pointercancel', () => cancellations++);
  const touch = (id: number) => { const event = new f.dom.window.MouseEvent('pointerdown', { bubbles: true, cancelable: true, composed: true }); Object.defineProperties(event, { pointerType: { value: 'touch' }, pointerId: { value: id } }); return event; };
  try {
    f.root.dispatchEvent(touch(1));
    if (cancelled) f.root.addEventListener('pointerdown', event => event.preventDefault(), { once: true });
    f.root.dispatchEvent(touch(2)); await Promise.resolve(); vi.advanceTimersByTime(600);
    expect(cancellations).toBe(cancelled ? 1 : 0);
    expect(f.document.querySelector('[role=menu]') !== null).toBe(cancelled);
  } finally { f.controller.destroy(); f.dom.window.close(); vi.useRealTimers(); }
});

it('leaves an unrelated pointermove without ID to the host while no long press is active', () => {
  const f = fixture(); const exceptions: unknown[] = []; const seen = vi.fn();
  f.dom.window.addEventListener('error', event => { exceptions.push(event.error); event.preventDefault(); });
  f.document.addEventListener('pointermove', seen);
  try {
    const event = new f.dom.window.MouseEvent('pointermove', { bubbles: true, cancelable: true, clientX: 30, clientY: 20 });
    f.document.body.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false); expect(seen).toHaveBeenCalledOnce(); expect(exceptions).toEqual([]);
  } finally { f.controller.destroy(); f.dom.window.close(); }
});

it('ignores a touch down without ID and still handles a later valid long press', () => {
  vi.useFakeTimers(); const f = fixture(); let cancels = 0; f.root.addEventListener('pointercancel', () => cancels++);
  const down = (id?: number) => { const event = new f.dom.window.MouseEvent('pointerdown', { bubbles: true, cancelable: true }); Object.defineProperty(event, 'pointerType', { value: 'touch' }); if (id !== undefined) Object.defineProperty(event, 'pointerId', { value: id }); f.root.dispatchEvent(event); return event; };
  try {
    expect(down().defaultPrevented).toBe(false); vi.advanceTimersByTime(600);
    expect(cancels).toBe(0); expect(f.document.querySelector('[role=menu]')).toBeNull();
    down(7); vi.advanceTimersByTime(600); expect(cancels).toBe(1); expect(f.document.querySelector('[role=menu]')).not.toBeNull();
  } finally { f.controller.destroy(); f.dom.window.close(); vi.useRealTimers(); }
});

it('does not invalidate a long-press menu when the actions callback emits an unrelated pointerup without ID', () => {
  vi.useFakeTimers(); const dom = new JSDOM('<div id="root" tabindex="0"></div>', { url: 'https://example.test/' });
  const doc = dom.window.document; const root = doc.querySelector<HTMLElement>('#root')!;
  const controller = installWorkflowEditorInteractions({ root, canvas: { getSelectedNodes: () => [], screenToFlowPosition: point => point },
    actions: () => { doc.body.dispatchEvent(new dom.window.MouseEvent('pointerup', { bubbles: true })); return [{ id: 'one', label: 'One', run() {} }]; },
    onDrop: () => 'cancelled', onError: error => { throw error; } });
  try {
    const event = new dom.window.MouseEvent('pointerdown', { bubbles: true }); Object.defineProperties(event, { pointerType: { value: 'touch' }, pointerId: { value: 7 } }); root.dispatchEvent(event);
    vi.advanceTimersByTime(600); expect(doc.querySelector('[role=menu]')).not.toBeNull();
  } finally { controller.destroy(); dom.window.close(); vi.useRealTimers(); }
});
