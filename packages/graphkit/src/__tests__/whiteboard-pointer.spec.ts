// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowWhiteboardSession } from '../whiteboard-session.js';
import { bindWorkflowWhiteboardPointer } from '../whiteboard-pointer.js';
const roots: HTMLElement[] = [];
afterEach(() => { for (const root of roots.splice(0)) root.remove(); });
function setup() {
  const root = document.createElement('div'); root.innerHTML = '<div data-workflow-scene><div data-node-id="a"></div><button>Control</button></div>'; document.body.append(root); roots.push(root);
  const held = new Set<number>(); root.setPointerCapture = id => { held.add(id); }; root.hasPointerCapture = id => held.has(id); root.releasePointerCapture = id => { held.delete(id); };
  const commit = vi.fn((_gesture: unknown) => 'committed' as const); const errors: unknown[] = [];
  const session = createWorkflowWhiteboardSession({ onCommit: commit });
  const binding = bindWorkflowWhiteboardPointer({ root, session, screenToFlowPosition: p => ({ x: (p.x - 10) / 2, y: (p.y - 20) / 2 }), onError: error => errors.push(error) });
  const pointer = (target: Element, type: string, x: number, y: number) => { const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y }); Object.defineProperty(event, 'pointerId', { value: 7 }); target.dispatchEvent(event); return event; };
  return { root, session, binding, pointer, commit, errors, held };
}
it('shows a single freehand point with the committed default ink and replaces it with a path on movement', () => {
  const {root,session,binding,pointer} = setup(); session.setTool('freehand');
  try {
    pointer(root,'pointerdown',30,60);
    const dot=root.querySelector<SVGCircleElement>('[data-whiteboard-preview] circle')!;
    expect([dot.getAttribute('cx'),dot.getAttribute('cy'),dot.getAttribute('r')]).toEqual(['10','20','1']);
    expect(dot.getAttribute('fill')).toBe('var(--bh-color-border-brand)'); expect(dot.getAttribute('stroke')).toBe('var(--bh-color-border-brand)');
    expect(root.querySelector('[data-whiteboard-preview] path')!.getAttribute('stroke')).toBe('var(--bh-color-border-brand)');
    pointer(root,'pointermove',30,60); expect(root.querySelector('[data-whiteboard-preview] circle')).toBe(dot);
    pointer(root,'pointermove',40,70); expect(root.querySelector('[data-whiteboard-preview] circle')).toBeNull();
    session.cancel(); expect(root.querySelector('[data-whiteboard-preview] path')).toBeNull();
    session.setTool('rectangle'); pointer(root,'pointerdown',30,60); expect(root.querySelector('[data-whiteboard-preview] rect')!.getAttribute('stroke')).toBe('var(--bh-color-border-brand)');
    session.cancel(); session.setTool('lasso'); pointer(root,'pointerdown',30,60); expect(root.querySelector('[data-whiteboard-preview] path')!.getAttribute('stroke')).toBe('var(--bh-color-border-focus)');
  } finally { binding.destroy(); }
});
it('leaves a secondary touch to the host when the primary contact is outside, then accepts a primary touch', () => {
  const {root,session,binding,held} = setup(); const seen=vi.fn(); root.addEventListener('pointerdown',seen); session.setTool('freehand');
  const down = (id:number, primary:boolean) => { const event=new MouseEvent('pointerdown',{bubbles:true,cancelable:true,button:0}); Object.defineProperties(event,{pointerId:{value:id},pointerType:{value:'touch'},isPrimary:{value:primary}}); root.dispatchEvent(event); return event; };
  try {
    expect(down(2,false).defaultPrevented).toBe(false); expect(seen).toHaveBeenCalledOnce(); expect(session.getState()).toBeNull(); expect(held.size).toBe(0);
    expect(down(3,true).defaultPrevented).toBe(true); expect(session.getState()?.tool).toBe('freehand'); expect(held.has(3)).toBe(true);
    expect(down(4,false).defaultPrevented).toBe(true); expect(seen).toHaveBeenCalledOnce(); expect(held.has(3)).toBe(true);
  } finally { binding.destroy(); }
});
it('leaves a host-cancelled pointerdown to the host and still accepts the next gesture', async () => {
  const { root, session, binding, pointer, held, commit } = setup(); const observed = vi.fn();
  const cancel = (event: Event) => event.preventDefault(); document.addEventListener('pointerdown', cancel, true);
  root.addEventListener('pointerdown', observed); session.setTool('freehand');
  try {
    const event = pointer(root.querySelector('[data-node-id]')!, 'pointerdown', 30, 60);
    expect(event.defaultPrevented).toBe(true); expect(observed).toHaveBeenCalledOnce();
    expect(session.getState()).toBeNull(); expect(held.size).toBe(0);
    document.removeEventListener('pointerdown', cancel, true);
    pointer(root, 'pointerdown', 30, 60); expect(held.has(7)).toBe(true);
    pointer(root, 'pointermove', 40, 70); pointer(root, 'pointerup', 40, 70); await Promise.resolve();
    expect(commit).toHaveBeenCalledOnce(); expect(held.size).toBe(0);
  } finally { document.removeEventListener('pointerdown', cancel, true); binding.destroy(); }
});
it('draws in graph coordinates, captures pointer, blocks canvas pan and excludes preview from scene', async () => {
  const { root, session, binding, pointer, commit, held } = setup(); let bubbled = 0; root.addEventListener('pointerdown', () => bubbled++);
  session.setTool('rectangle'); const node = root.querySelector('[data-node-id]')!;
  pointer(node, 'pointerdown', 30, 60); expect(held.has(7)).toBe(true); expect(bubbled).toBe(0);
  expect(root.querySelector('[data-workflow-scene] [data-whiteboard-preview]')).toBeNull();
  pointer(root, 'pointermove', 10, 20); const rect = root.querySelector('[data-whiteboard-preview] rect')!;
  expect([rect.getAttribute('x'), rect.getAttribute('y'), rect.getAttribute('width'), rect.getAttribute('height')]).toEqual(['0', '0', '10', '20']);
  pointer(root, 'pointerup', 10, 20); await Promise.resolve();
  expect(commit).toHaveBeenCalledWith({ tool: 'rectangle', additive: false, points: [{ x: 10, y: 20 }, { x: 0, y: 0 }] }, expect.any(AbortSignal));
  expect(held.size).toBe(0); expect(root.querySelector('[data-whiteboard-preview] rect')).toBeNull(); binding.destroy();
});
it('previews the committed minimum rectangle dimensions for a tap and a horizontal drag', () => {
  const {root,session,binding,pointer,held}=setup();session.setTool('rectangle');
  try {
    pointer(root,'pointerdown',30,60);const rect=root.querySelector<SVGRectElement>('[data-whiteboard-preview] rect')!;
    const geometry=()=>['x','y','width','height'].map(name=>rect.getAttribute(name));
    expect(geometry()).toEqual(['10','20','1','1']);
    pointer(root,'pointermove',31,60);expect(geometry()).toEqual(['10','20','1','1']);
    pointer(root,'pointermove',10,60);expect(geometry()).toEqual(['0','20','10','1']);
    session.cancel();expect(root.querySelector('[data-whiteboard-preview] rect')).toBeNull();expect(held.size).toBe(0);
  } finally {binding.destroy();}
});
it('follows viewport style and cleans up cancellation and tool switches', async () => {
  const { root, session, binding, pointer, held, commit } = setup(); const scene = root.querySelector<HTMLElement>('[data-workflow-scene]')!;
  scene.style.transform = 'translate(12px, 14px) scale(2)'; await Promise.resolve();
  expect(root.querySelector<SVGGElement>('[data-whiteboard-preview] g')!.style.transform).toBe(scene.style.transform);
  session.setTool('freehand'); pointer(root, 'pointerdown', 30, 30); pointer(root, 'pointermove', 40, 40); session.setTool('select');
  expect(held.size).toBe(0); expect(root.querySelector('[data-whiteboard-preview] path')).toBeNull(); expect(commit).not.toHaveBeenCalled();
  binding.destroy(); expect(root.querySelector('[data-whiteboard-preview]')).toBeNull();
});
it('ignores controls, lets select mode pass through, and cancels on Escape', () => {
  const { root, session, binding, pointer, held, commit } = setup(); let bubbled = 0; root.addEventListener('pointerdown', () => bubbled++);
  pointer(root, 'pointerdown', 0, 0); expect(bubbled).toBe(1); session.setTool('lasso'); pointer(root.querySelector('button')!, 'pointerdown', 0, 0); expect(bubbled).toBe(2);
  pointer(root, 'pointerdown', 0, 0); root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  expect(held.size).toBe(0); expect(session.getState()).toBeNull(); expect(commit).not.toHaveBeenCalled(); binding.destroy();
});
it('starts erasing on a canvas edge hit path while preserving ordinary buttons', () => {
  const { root, session, binding, pointer, held } = setup();
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');path.setAttribute('data-edge-hit','e');path.setAttribute('role','button');root.querySelector('[data-workflow-scene]')!.append(path);
  session.setTool('erase');pointer(root.querySelector('button')!,'pointerdown',10,20);expect(session.getState()).toBeNull();
  pointer(path,'pointerdown',10,20);expect(session.getState()?.tool).toBe('erase');expect(held.has(7)).toBe(true);session.cancel();
  session.setTool('lasso');pointer(path,'pointerdown',10,20);expect(session.getState()).toBeNull();binding.destroy();
});

it('cancels on pointercancel, lost capture and window blur', () => {
  const { root, session, binding, pointer, held, commit } = setup(); session.setTool('lasso');
  pointer(root, 'pointerdown', 10, 20); pointer(root, 'pointercancel', 20, 40); expect(session.getState()).toBeNull(); expect(held.size).toBe(0);
  pointer(root, 'pointerdown', 10, 20); pointer(root, 'lostpointercapture', 20, 40); expect(session.getState()).toBeNull(); expect(held.size).toBe(0);
  pointer(root, 'pointerdown', 10, 20); window.dispatchEvent(new Event('blur')); expect(session.getState()).toBeNull(); expect(held.size).toBe(0); expect(commit).not.toHaveBeenCalled(); binding.destroy();
});
it('does not let a captured pointer click clear canvas selection', async () => {
  const { root, session, binding, pointer } = setup(); let cleared = 0; root.addEventListener('click', () => cleared++);
  session.setTool('lasso'); pointer(root, 'pointerdown', 10, 20); pointer(root, 'pointerup', 30, 40);
  root.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); expect(cleared).toBe(0);
  await new Promise(resolve => setTimeout(resolve, 0)); root.dispatchEvent(new MouseEvent('click', { bubbles: true })); expect(cleared).toBe(1); binding.destroy();
});

it('keeps long freehand previews in bounded continuous chunks without restricting the gesture', async () => {
  const { root, session, binding, pointer, commit } = setup(); session.setTool('freehand'); pointer(root, 'pointerdown', 10, 20);
  for (let i = 1; i <= 130; i++) pointer(root, 'pointermove', 10 + 2 * i, 20 + 2 * i);
  const paths = [...root.querySelectorAll<SVGPathElement>('[data-whiteboard-preview] path')];
  expect(paths).toHaveLength(3); expect(paths[0]!.getAttribute('d')).toContain('L 64 64');
  expect(paths[1]!.getAttribute('d')).toMatch(/^M 64 64 L 65 65/); expect(paths[2]!.getAttribute('d')).toMatch(/^M 128 128 L 129 129 L 130 130$/);
  pointer(root, 'pointerup', 270, 280); await Promise.resolve();
  const gesture = commit.mock.calls[0]![0] as { points: { x: number; y: number }[] }; expect(gesture.points).toHaveLength(131); expect(gesture.points.at(-1)).toEqual({ x: 130, y: 130 }); binding.destroy();
});

it('cancels with Escape when focus remains outside the canvas', () => {
  const { root, session, binding, pointer, held, commit } = setup(); const toolbarButton = document.createElement('button'); document.body.append(toolbarButton); toolbarButton.focus();
  session.setTool('freehand'); pointer(root, 'pointerdown', 10, 20); expect(held.has(7)).toBe(true);
  toolbarButton.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  expect(session.getState()).toBeNull(); expect(held.size).toBe(0); expect(commit).not.toHaveBeenCalled(); binding.destroy(); toolbarButton.remove();
});

it.each(['open', 'closed'] as const)('preserves native input gestures in %s shadow content', (mode) => {
  const {root, session, binding, held} = setup(); session.setTool('freehand');
  const host = document.createElement('div'); if (mode === 'closed') host.dataset.noDrag = '';
  root.querySelector('[data-workflow-scene]')!.append(host);
  const shadow = host.attachShadow({mode}); const button = document.createElement('button'); shadow.append(button);
  const event = new MouseEvent('pointerdown', {bubbles:true, composed:true, cancelable:true, button:0}); Object.defineProperty(event, 'pointerId', {value:7});
  button.dispatchEvent(event); expect(event.defaultPrevented).toBe(false); expect(session.getState()).toBeNull(); expect(held.size).toBe(0);
  binding.destroy();
});

it('starts a whiteboard gesture on ordinary open shadow content', () => {
  const {root, session, binding, held} = setup(); session.setTool('freehand');
  const host = document.createElement('div'); root.querySelector('[data-workflow-scene]')!.append(host);
  const inner = document.createElement('span'); host.attachShadow({mode:'open'}).append(inner);
  const event = new MouseEvent('pointerdown', {bubbles:true, composed:true, cancelable:true, button:0}); Object.defineProperty(event, 'pointerId', {value:7});
  inner.dispatchEvent(event); expect(event.defaultPrevented).toBe(true); expect(held.has(7)).toBe(true); expect(session.getState()?.tool).toBe('freehand');
  binding.destroy();
});

it('leaves Escape to editors, no-key hosts, other canvases and host dialogs', () => {
  const {root, session, binding, pointer, held} = setup(); root.classList.add('graphkit-canvas');
  session.setTool('freehand'); pointer(root, 'pointerdown', 10, 20);
  const targets = [document.createElement('input'), document.createElement('div'), document.createElement('div'), document.createElement('dialog')];
  targets[1]!.dataset.workflowNoKeys = ''; targets[2]!.className = 'graphkit-canvas';
  for (const target of targets) {
    document.body.append(target); const event = new KeyboardEvent('keydown', {key:'Escape', bubbles:true, composed:true, cancelable:true});
    target.dispatchEvent(event); expect(event.defaultPrevented).toBe(false); expect(held.has(7)).toBe(true); target.remove();
  }
  root.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', bubbles:true, cancelable:true})); expect(session.getState()).toBeNull(); binding.destroy();
});
it.each(['open', 'closed'] as const)('preserves Escape for editor in %s shadow tree with host opt-out', mode => {
  const {root, session, binding, pointer, held} = setup(); session.setTool('freehand'); pointer(root, 'pointerdown', 10, 20);
  const host = document.createElement('div'); if (mode === 'closed') host.dataset.workflowNoKeys = '';
  root.append(host); const editor = document.createElement('input'); host.attachShadow({mode}).append(editor);
  const event = new KeyboardEvent('keydown', {key:'Escape', bubbles:true, composed:true, cancelable:true}); editor.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(false); expect(held.has(7)).toBe(true); binding.destroy();
});
it('leaves pointer gestures to a nested canvas rather than starting the outer whiteboard', () => {
  const {root,session,binding,held}=setup();root.classList.add('graphkit-canvas');session.setTool('freehand');
  const nested=document.createElement('div');nested.className='graphkit-canvas';const inner=document.createElement('div');nested.append(inner);root.querySelector('[data-workflow-scene]')!.append(nested);
  const received=vi.fn();nested.addEventListener('pointerdown',received);const event=new MouseEvent('pointerdown',{bubbles:true,composed:true,cancelable:true,button:0});Object.defineProperty(event,'pointerId',{value:7});inner.dispatchEvent(event);
  expect(received).toHaveBeenCalledOnce();expect(event.defaultPrevented).toBe(false);expect(session.getState()).toBeNull();expect(held.size).toBe(0);binding.destroy();
});
it('leaves pointer gestures to a nested canvas in an open shadow tree', () => {
  const {root,session,binding,held}=setup();root.classList.add('graphkit-canvas');session.setTool('rectangle');
  const host=document.createElement('div');root.querySelector('[data-workflow-scene]')!.append(host);const shadow=host.attachShadow({mode:'open'});
  const nested=document.createElement('div');nested.className='graphkit-canvas';const inner=document.createElement('span');nested.append(inner);shadow.append(nested);
  const received=vi.fn();nested.addEventListener('pointerdown',received);const event=new MouseEvent('pointerdown',{bubbles:true,composed:true,cancelable:true,button:0});Object.defineProperty(event,'pointerId',{value:7});inner.dispatchEvent(event);
  expect(received).toHaveBeenCalledOnce();expect(event.defaultPrevented).toBe(false);expect(session.getState()).toBeNull();expect(held.size).toBe(0);binding.destroy();
});


it('shows the temporary closing border only from three lasso points and cleans it on switch', () => {
  const { root, session, binding, pointer } = setup();
  expect(root.querySelector('[data-whiteboard-lasso-closing]')).toBeNull();
  session.setTool('lasso'); pointer(root, 'pointerdown', 10, 20);
  const closing = root.querySelector<SVGPathElement>('[data-whiteboard-lasso-closing]')!;
  expect(closing.getAttribute('visibility')).toBe('hidden');
  pointer(root, 'pointermove', 30, 20); expect(closing.getAttribute('visibility')).toBe('hidden');
  pointer(root, 'pointermove', 30, 40); expect(closing.getAttribute('visibility')).toBe('visible');
  expect(closing.getAttribute('d')).toBe('M 10 10 L 0 0');
  expect(closing.getAttribute('fill')).toBe('none'); expect(closing.getAttribute('stroke')).toBe('var(--bh-color-border-focus)');
  pointer(root, 'pointermove', 10, 40); expect(closing.getAttribute('d')).toBe('M 0 10 L 0 0');
  session.setTool('select'); expect(root.querySelector('[data-whiteboard-lasso-closing]')).toBeNull(); binding.destroy();
});


it.each(['rectangle', 'freehand'] as const)('keeps %s preview stroke aligned with the annotation theme across zoom', tool => {
  const {root, session, binding, pointer} = setup();
  try {
    root.style.setProperty('--bh-border-width-selected', '5px');
    root.querySelector<HTMLElement>('[data-workflow-scene]')!.style.transform = 'scale(2)';
    session.setTool(tool); pointer(root, 'pointerdown', 30, 40); pointer(root, 'pointermove', 60, 70);
    const shape = root.querySelector<SVGElement>(tool === 'rectangle' ? '[data-whiteboard-preview] rect' : '[data-whiteboard-preview] path')!;
    expect(shape.getAttribute('stroke-width')).toBe('var(--bh-border-width-selected)');
    expect(shape.getAttribute('vector-effect')).toBe('non-scaling-stroke');
  } finally { binding.destroy(); }
});

it('keeps a secondary touch from starting a canvas gesture while preserving controls', () => {
  const { root, session, binding, pointer } = setup();
  let nodeDown = 0; let buttonDown = 0;
  const node = root.querySelector('[data-node-id]')!; const button = root.querySelector('button')!;
  node.addEventListener('pointerdown', () => nodeDown++); button.addEventListener('pointerdown', () => buttonDown++);
  const secondary = (target: Element, id: number) => {
    const event = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 });
    Object.defineProperties(event, { pointerId: { value: id }, pointerType: { value: 'touch' } });
    target.dispatchEvent(event); return event;
  };
  try {
    session.setTool('freehand'); pointer(root, 'pointerdown', 30, 40);
    expect(secondary(node, 8).defaultPrevented).toBe(true);
    expect(nodeDown).toBe(0);
    expect(secondary(button, 9).defaultPrevented).toBe(false);
    expect(buttonDown).toBe(1);
    expect(session.getState()?.points).toHaveLength(1);
    pointer(root, 'pointercancel', 30, 40); session.setTool('select');
    expect(secondary(node, 10).defaultPrevented).toBe(false);
    expect(nodeDown).toBe(1);
  } finally { binding.destroy(); }
});

it('uses the captured annotation style for every freehand preview chunk', () => {
  const {root, session, binding, pointer} = setup();
  (session as typeof session & { getAnnotationStyle(): {tone:'green';strokeWidth:number} }).getAnnotationStyle = () => ({tone:'green',strokeWidth:8});
  try {
    session.setTool('freehand'); pointer(root,'pointerdown',10,20);
    for (let x = 1; x <= 70; x++) pointer(root,'pointermove',10 + x,20);
    const shapes = [...root.querySelectorAll<SVGElement>('[data-whiteboard-preview] path')];
    expect(shapes.length).toBeGreaterThan(1);
    for (const shape of shapes) { expect(shape.getAttribute('stroke')).toBe('var(--bh-color-green-9)'); expect(shape.getAttribute('stroke-width')).toBe('8'); }
  } finally {binding.destroy();}
});


it('keeps a replacement preview when a style getter cancels and starts another gesture', () => {
  const {root, session, binding} = setup(); let first = true;
  (session as typeof session & {getAnnotationStyle(): {strokeWidth:number}}).getAnnotationStyle = () => {
    if (first) { first = false; session.cancel(); session.begin({x:7,y:8}); return {strokeWidth:2}; }
    return {strokeWidth:8};
  };
  try { session.setTool('freehand'); expect(session.begin({x:1,y:2})).toBe(false);
    const shapes = root.querySelectorAll('[data-whiteboard-preview] path'); expect(shapes).toHaveLength(1);
    expect(shapes[0]!.getAttribute('d')).toBe('M 7 8'); expect(shapes[0]!.getAttribute('stroke-width')).toBe('8');
  } finally {binding.destroy();}
});

it('cleans an existing preview if a later start listener throws', () => {
  const {root, session, binding, errors, held} = setup();
  const failure = new Error('host start failed');
  session.subscribe(event => { if (event.type === 'start') throw failure; });
  try {
    session.setTool('freehand'); expect(() => session.begin({x:10,y:20})).toThrow(failure);
    expect(root.querySelector('[data-whiteboard-preview] path')).toBeNull();
    expect(session.getState()).toBeNull(); expect(held.size).toBe(0); expect(errors).toEqual([]);
  } finally { binding.destroy(); }
});

it('preserves a replacement gesture when an obsolete pointer start listener throws', () => {
  const {root, session, binding, pointer, errors} = setup(); let first = true; const failure = new Error('old start');
  session.subscribe(event => { if (event.type === 'start' && first) { first = false; session.cancel(); session.begin({x:7,y:8}); throw failure; } });
  try {
    session.setTool('freehand'); pointer(root,'pointerdown',10,20);
    expect(session.getState()?.points).toEqual([{x:7,y:8}]);
    expect(root.querySelector('[data-whiteboard-preview] path')?.getAttribute('d')).toBe('M 7 8');
    expect(errors).toEqual([failure]);
  } finally {binding.destroy();}
});

it.each(['pointermove', 'pointerup'])('preserves a host replacement when old %s progress throws', type => {
  const { root, session, binding, pointer, errors, held } = setup(); const failure = new Error('old progress'); let first = true;
  session.subscribe(event => { if (event.type === 'progress' && first) { first = false; session.cancel(); session.begin({ x: 7, y: 8 }); throw failure; } });
  try {
    session.setTool('freehand'); pointer(root, 'pointerdown', 10, 20); pointer(root, type, 30, 40);
    expect(session.getState()?.points).toEqual([{ x: 7, y: 8 }]);
    expect(root.querySelector('[data-whiteboard-preview] path')?.getAttribute('d')).toBe('M 7 8');
    expect(errors).toEqual([failure]); expect(held.size).toBe(0);
  } finally { binding.destroy(); }
});

it('keeps a replacement started while releasing the old pointer capture', () => {
  const { root, session, binding, pointer, held } = setup(); const release = root.releasePointerCapture;
  root.releasePointerCapture = id => { release(id); session.begin({ x: 7, y: 8 }); };
  try {
    session.setTool('freehand'); pointer(root, 'pointerdown', 10, 20); pointer(root, 'pointercancel', 20, 30);
    expect(session.getState()?.points).toEqual([{ x: 7, y: 8 }]);
    expect(root.querySelector('[data-whiteboard-preview] path')?.getAttribute('d')).toBe('M 7 8'); expect(held.size).toBe(0);
  } finally { root.releasePointerCapture = release; binding.destroy(); }
});

it('does not finish a replacement started during pointerup capture release', () => {
  const { root, session, binding, pointer, held, commit } = setup(); const release = root.releasePointerCapture;
  root.releasePointerCapture = id => { release(id); session.cancel(); session.begin({ x: 7, y: 8 }); };
  try {
    session.setTool('freehand'); pointer(root, 'pointerdown', 10, 20); pointer(root, 'pointerup', 30, 40);
    expect(session.getState()?.points).toEqual([{ x: 7, y: 8 }]); expect(commit).not.toHaveBeenCalled();
    expect(root.querySelector('[data-whiteboard-preview] path')?.getAttribute('d')).toBe('M 7 8'); expect(held.size).toBe(0);
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }); document.body.dispatchEvent(escape);
    expect(escape.defaultPrevented).toBe(false); expect(session.getState()?.points).toEqual([{ x: 7, y: 8 }]);
  } finally { root.releasePointerCapture = release; binding.destroy(); }
});

it('keeps a host replacement when pointer capture setup throws', () => {
  const { root, session, binding, pointer, errors } = setup(); const failure = new Error('capture failed');
  root.setPointerCapture = () => { session.cancel(); session.begin({ x: 7, y: 8 }); throw failure; };
  try {
    session.setTool('freehand'); pointer(root, 'pointerdown', 10, 20);
    expect(session.getState()?.points).toEqual([{ x: 7, y: 8 }]);
    expect(root.querySelector('[data-whiteboard-preview] path')?.getAttribute('d')).toBe('M 7 8'); expect(errors).toEqual([failure]);
  } finally { binding.destroy(); }
});

it('does not start or capture a gesture after coordinate conversion destroys the binding', () => {
  const root = document.createElement('div'); root.innerHTML = '<div data-workflow-scene></div>'; document.body.append(root); roots.push(root);
  const capture = vi.fn(); root.setPointerCapture = capture;
  const session = createWorkflowWhiteboardSession({ onCommit: () => 'committed' }); session.setTool('freehand'); const errors: unknown[] = [];
  let binding: ReturnType<typeof bindWorkflowWhiteboardPointer>;
  binding = bindWorkflowWhiteboardPointer({ root, session, screenToFlowPosition(point) { binding.destroy(); return point; }, onError: error => errors.push(error) });
  try {
    const event = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }); Object.defineProperty(event, 'pointerId', { value: 1 }); root.dispatchEvent(event);
    expect(session.getState()).toBeNull(); expect(capture).not.toHaveBeenCalled(); expect(errors).toEqual([]);
  } finally { binding.destroy(); session.dispose(); }
});

it.each(['pointermove', 'pointerup'])('does not use an old gesture when %s coordinate conversion cancels it', type => {
  const root = document.createElement('div'); root.innerHTML = '<div data-workflow-scene></div>'; document.body.append(root); roots.push(root);
  const held = new Set<number>(); root.setPointerCapture = id => { held.add(id); }; root.hasPointerCapture = id => held.has(id); root.releasePointerCapture = id => { held.delete(id); };
  const commit = vi.fn(() => 'committed' as const); const errors: unknown[] = []; const session = createWorkflowWhiteboardSession({ onCommit: commit }); session.setTool('freehand'); let calls = 0;
  const binding = bindWorkflowWhiteboardPointer({ root, session, screenToFlowPosition(point) { if (++calls === 2) session.cancel(); return point; }, onError: error => errors.push(error) });
  const pointer = (name: string, x: number) => { const event = new MouseEvent(name, { bubbles: true, cancelable: true, button: 0, clientX: x }); Object.defineProperty(event, 'pointerId', { value: 1 }); root.dispatchEvent(event); };
  try {
    pointer('pointerdown', 0); pointer(type, 20);
    expect(session.getState()).toBeNull(); expect(errors).toEqual([]); expect(commit).not.toHaveBeenCalled(); expect(held.size).toBe(0);
    expect(root.querySelector('[data-whiteboard-preview] path')).toBeNull();
  } finally { binding.destroy(); session.dispose(); }
});

it.each(['pointerdown', 'pointermove', 'pointerup'])('surfaces a %s conversion error after binding destruction without calling the host', type => {
  const root = document.createElement('div'); root.innerHTML = '<div data-workflow-scene></div>'; document.body.append(root); roots.push(root);
  const session = createWorkflowWhiteboardSession({ onCommit: () => 'committed' }); session.setTool('freehand'); const errors = vi.fn(); const failure = new Error('conversion failed');
  const callbacks: VoidFunction[] = []; const enqueue = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(callback => { callbacks.push(callback); }); let calls = 0;
  let binding: ReturnType<typeof bindWorkflowWhiteboardPointer>;
  binding = bindWorkflowWhiteboardPointer({ root, session, screenToFlowPosition(point) { if (++calls === (type === 'pointerdown' ? 1 : 2)) { binding.destroy(); throw failure; } return point; }, onError: errors });
  const pointer = (name: string) => { const event = new MouseEvent(name, { bubbles: true, cancelable: true, button: 0 }); Object.defineProperty(event, 'pointerId', { value: 1 }); root.dispatchEvent(event); };
  try {
    pointer('pointerdown'); if (type !== 'pointerdown') pointer(type);
    expect(errors).not.toHaveBeenCalled(); expect(callbacks).toHaveLength(1); expect(callbacks[0]).toThrow(failure); expect(session.getState()).toBeNull();
  } finally { enqueue.mockRestore(); binding.destroy(); session.dispose(); }
});

it('removes pointer listeners and preview even if the host unsubscribe throws on destroy', () => {
  const root = document.createElement('div'); root.innerHTML = '<div data-workflow-scene></div>'; document.body.append(root); roots.push(root);
  const session = createWorkflowWhiteboardSession({ onCommit: () => 'committed' }); session.setTool('freehand');
  const subscribe = session.subscribe.bind(session); const failure = new Error('unsubscribe failed');
  session.subscribe = listener => { const off = subscribe(listener); return () => { off(); throw failure; }; };
  const binding = bindWorkflowWhiteboardPointer({ root, session, screenToFlowPosition: point => point, onError: () => {} });
  expect(() => binding.destroy()).toThrow(failure);
  expect(root.querySelector('[data-whiteboard-preview]')).toBeNull();
  const event = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }); Object.defineProperty(event, 'pointerId', { value: 1 }); root.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(false); expect(session.getState()).toBeNull(); session.dispose();
});

it('retains cancellation and unsubscribe errors when destroy reenters', () => {
  const root = document.createElement('div'); root.innerHTML = '<div data-workflow-scene></div>'; document.body.append(root); roots.push(root);
  const session = createWorkflowWhiteboardSession({ onCommit: () => 'committed' }); const subscribe = session.subscribe.bind(session); const failure = new Error('unsubscribe failed');
  session.subscribe = listener => { const off = subscribe(listener); return () => { off(); throw failure; }; };
  let binding: ReturnType<typeof bindWorkflowWhiteboardPointer>;
  binding = bindWorkflowWhiteboardPointer({ root, session, screenToFlowPosition: point => point, onError: () => {} });
  const cancel = session.cancel.bind(session); session.cancel = () => { binding.destroy(); throw undefined; };
  try { binding.destroy(); throw new Error('Expected cleanup failure'); } catch (error) {
    expect(error).toBeInstanceOf(AggregateError); expect((error as AggregateError).errors).toEqual([undefined, failure]);
  } finally { session.cancel = cancel; session.dispose(); }
  expect(root.querySelector('[data-whiteboard-preview]')).toBeNull(); expect(() => binding.destroy()).not.toThrow();
});

it.each([new Error('late host failure'), undefined, new DOMException('cancelled', 'AbortError')])('handles a host end rejection after destroy: %s', async failure => {
  const { root, session, binding, pointer, errors } = setup(); const callbacks: VoidFunction[] = [];
  const enqueue = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(callback => { callbacks.push(callback); });
  let reject!: (reason: unknown) => void; session.end = () => new Promise((_resolve, rejectPromise) => { reject = rejectPromise; });
  try {
    session.setTool('freehand'); pointer(root, 'pointerdown', 10, 20); pointer(root, 'pointerup', 30, 40); binding.destroy(); reject(failure); await Promise.resolve();
    expect(errors).toEqual([]);
    if (failure instanceof DOMException && failure.name === 'AbortError') expect(callbacks).toHaveLength(0);
    else { expect(callbacks).toHaveLength(1); try { callbacks[0]!(); throw new Error('Expected late failure'); } catch (error) { expect(error).toBe(failure); } }
  } finally { enqueue.mockRestore(); binding.destroy(); session.dispose(); }
});

it('does not duplicate the built-in session late-error report after pointer destruction', async () => {
  const root = document.createElement('div'); root.innerHTML = '<div data-workflow-scene></div>'; document.body.append(root); roots.push(root);
  let reject!: (reason: unknown) => void; const late = vi.fn(); const error = new Error('late commit');
  const session = createWorkflowWhiteboardSession({ onCommit: () => new Promise((_resolve, fail) => { reject = fail; }), onLateError: late }); session.setTool('freehand');
  const onError = vi.fn(); const binding = bindWorkflowWhiteboardPointer({ root, session, screenToFlowPosition: point => point, onError });
  const pointer = (name: string) => { const event = new MouseEvent(name, { bubbles: true, cancelable: true, button: 0 }); Object.defineProperty(event, 'pointerId', { value: 1 }); root.dispatchEvent(event); };
  try {
    pointer('pointerdown'); pointer('pointerup'); binding.destroy(); reject(error);
    for (let index = 0; index < 4; index++) await Promise.resolve();
    expect(late).toHaveBeenCalledOnce(); expect(late).toHaveBeenCalledWith(error); expect(onError).not.toHaveBeenCalled();
  } finally { binding.destroy(); session.dispose(); }
});

it.each(['wrapped', 'for', 'open', 'closed-marker', 'adopted'] as const)('leaves %s label with a control to its host', mode => {
  const {root,session,binding,held} = setup(); session.setTool('freehand');
  const scene = root.querySelector('[data-workflow-scene]')!; let label: HTMLLabelElement;
  if (mode === 'adopted') {
    const frame = document.createElement('iframe'); document.body.append(frame); roots.push(frame);
    label = frame.contentDocument!.createElement('label'); label.append(frame.contentDocument!.createElement('input')); scene.append(label);
  } else {
    label = document.createElement('label');
    if (mode === 'for') { const input = document.createElement('input'); input.id = 'whiteboard-label-control'; scene.append(input); label.htmlFor = input.id; }
    else label.append(document.createElement('input'));
    if (mode === 'open' || mode === 'closed-marker') { const host = document.createElement('div'); if (mode === 'closed-marker') host.dataset.noDrag = ''; scene.append(host); host.attachShadow({mode: mode === 'open' ? 'open' : 'closed'}).append(label); }
    else scene.append(label);
  }
  const text = label.appendChild(document.createElement('span')); text.textContent = 'Toggle';
  const received = vi.fn(); root.addEventListener('pointerdown', received);
  for (const pointerType of ['mouse', 'touch']) {
    const event = new MouseEvent('pointerdown', {bubbles:true, composed:true, cancelable:true, button:0}); Object.defineProperties(event,{pointerId:{value:7},pointerType:{value:pointerType}});
    text.dispatchEvent(event); expect(event.defaultPrevented).toBe(false); expect(session.getState()).toBeNull(); expect(held.size).toBe(0);
  }
  expect(received).toHaveBeenCalledTimes(2); binding.destroy();
});
it('continues drawing on an unassociated label', () => {
  const {root,session,binding,pointer} = setup(); session.setTool('freehand'); const label=document.createElement('label'); root.append(label);
  const event=pointer(label,'pointerdown',10,20); expect(event.defaultPrevented).toBe(true); expect(session.getState()?.tool).toBe('freehand'); binding.destroy();
});
it.each(['radio','tab','menuitem','spinbutton','link','menuitemcheckbox','menuitemradio','searchbox','option','gridcell','treeitem','scrollbar'])('leaves %s control pointer to the host', role => {
  const {root,session,binding,held} = setup(); session.setTool('freehand');const target=document.createElement('span');target.setAttribute('role',role);root.append(target);const host=vi.fn();target.addEventListener('pointerdown',host);
  const event=new MouseEvent('pointerdown',{bubbles:true,composed:true,cancelable:true,button:0});Object.defineProperty(event,'pointerId',{value:7});target.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(false);expect(host).toHaveBeenCalledOnce();expect(session.getState()).toBeNull();expect(held.size).toBe(0);binding.destroy();
});
it('preserves a host control with a data-node-id attribute',()=>{
 const {root,session,binding} = setup();session.setTool('freehand');const target=document.createElement('span');target.dataset.nodeId='host';target.setAttribute('role','radio');root.append(target);const event=new MouseEvent('pointerdown',{bubbles:true,composed:true,cancelable:true});Object.defineProperty(event,'pointerId',{value:7});target.dispatchEvent(event);expect(event.defaultPrevented).toBe(false);expect(session.getState()).toBeNull();binding.destroy();
});

it('leaves pointer events without an ID to the host and accepts the next gesture', async () => {
  const { root, session, binding, pointer, errors, commit, held } = setup();
  const seen: string[] = [];
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'lostpointercapture']) root.addEventListener(type, () => seen.push(type));
  session.setTool('freehand');
  try {
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'lostpointercapture']) {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }); root.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }
    expect(seen).toEqual(['pointerdown', 'pointermove', 'pointerup', 'lostpointercapture']);
    expect(session.getState()).toBeNull(); expect(held.size).toBe(0); expect(errors).toEqual([]);
    pointer(root, 'pointerdown', 30, 60); pointer(root, 'pointermove', 40, 70); pointer(root, 'pointerup', 40, 70);
    await vi.waitFor(() => expect(commit).toHaveBeenCalledOnce());
    expect(errors).toEqual([]);
  } finally { binding.destroy(); session.dispose(); }
});

it('does not cancel a pending commit for an unrelated event without a pointer ID', async () => {
  const root = document.createElement('div'); root.innerHTML = '<div data-workflow-scene></div>'; document.body.append(root); roots.push(root);
  const held = new Set<number>(); root.setPointerCapture = id => { held.add(id); }; root.hasPointerCapture = id => held.has(id); root.releasePointerCapture = id => { held.delete(id); };
  let finish!: (outcome: 'committed') => void; let signal!: AbortSignal; const errors: unknown[] = []; const outcomes: string[] = []; const seen: string[] = [];
  const session = createWorkflowWhiteboardSession({ onCommit: (_gesture, value) => { signal = value; return new Promise(resolve => { finish = resolve; }); } });
  session.subscribe(event => { if (event.type === 'end') outcomes.push(event.outcome ?? ''); });
  const binding = bindWorkflowWhiteboardPointer({ root, session, screenToFlowPosition: point => point, onError: error => errors.push(error) });
  for (const type of ['pointermove', 'pointerup', 'lostpointercapture']) root.addEventListener(type, () => seen.push(type));
  const eventWithId = (type: string) => { const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }); Object.defineProperty(event, 'pointerId', { value: 7 }); return event; };
  try {
    session.setTool('freehand'); root.dispatchEvent(eventWithId('pointerdown')); root.dispatchEvent(eventWithId('pointerup'));
    expect(signal.aborted).toBe(false); expect(held.size).toBe(0); seen.length = 0;
    for (const type of ['pointermove', 'pointerup', 'lostpointercapture']) { const event = new MouseEvent(type, { bubbles: true, cancelable: true }); root.dispatchEvent(event); expect(event.defaultPrevented).toBe(false); }
    expect(seen).toEqual(['pointermove', 'pointerup', 'lostpointercapture']); expect(signal.aborted).toBe(false); expect(errors).toEqual([]);
    finish('committed'); await vi.waitFor(() => expect(outcomes).toEqual(['committed']));
  } finally { binding.destroy(); session.dispose(); }
});
