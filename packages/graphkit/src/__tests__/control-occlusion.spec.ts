// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowControlOcclusion, type WorkflowControlOccluder } from '../control-occlusion.js';

const group: WorkflowControlOccluder = { id:'g',x:0,y:0,width:100,height:80,zIndex:0 };
const child: WorkflowControlOccluder = { id:'c',parentId:'g',x:10,y:10,width:80,height:60,zIndex:1 };
const block: WorkflowControlOccluder = { id:'b',x:20,y:20,width:40,height:40,zIndex:2,hitShape:'diamond' };
const spec = {ownerId:'g',kind:'group-toggle' as const,bounds:{x:0,y:0,width:100,height:80},zIndex:50};
// CSSOM serializes path() data canonically ("M 40 20 L 60 40"), as browsers do; compare paths in that form.
const canonicalPath = (data: string) => { const style = document.createElement('span').style; style.clipPath = `path("${data}")`; return /^path\("(.*)"\)$/.exec(style.clipPath)![1]!; };

it('queries live control bounds after moves, removal and remount without exposing the stored spec', () => {
  const scene = document.createElement('div'); document.body.append(scene);
  const manager = createWorkflowControlOcclusion(scene); manager.setNodes([group]);
  const first = document.createElement('button'); manager.mount('first', first, spec);
  const query = (x: number) => manager.queryControls({ x, y: 1, width: 1, height: 1 });
  const captured = query(1); expect(captured.map(item => item.key)).toEqual(['first']);
  captured[0]!.spec.bounds.x = 900; expect(query(1)[0]!.spec.bounds.x).toBe(0);
  manager.update('first', { ...spec, bounds: { x: 200, y: 0, width: 100, height: 80 } });
  expect(query(1)).toEqual([]); expect(query(201).map(item => item.key)).toEqual(['first']);
  manager.remove('first'); expect(query(201)).toEqual([]);
  const replacement = document.createElement('button'); manager.mount('first', replacement, spec);
  expect(query(1)[0]!.element).toBe(replacement);
  manager.destroy(); expect(() => query(1)).toThrow(/disposed/); scene.remove();
});

it('projects detached control geometry against the captured occluders without mutating live controls', () => {
  const scene = document.createElement('div'); document.body.append(scene);
  const manager = createWorkflowControlOcclusion(scene); manager.setNodes([group, child, block]);
  const button = document.createElement('button'); manager.mount('toggle', button, spec);
  const captured = manager.snapshotProjection();
  const actualClip = button.closest<HTMLElement>('[data-workflow-occluder]')!;
  const expectedPath = actualClip.style.clipPath;
  expect(captured(spec)).toHaveLength(1);
  expect(expectedPath).toContain(canonicalPath(captured(spec)[0]!));
  manager.setNodes([group, child, { ...block, x: 200 }]);
  expect(captured(spec)).toHaveLength(1);
  expect(manager.snapshotProjection()(spec)).toHaveLength(0);
  expect(button.isConnected).toBe(true);
  manager.destroy(); scene.remove();
});

it('clips against unrelated painted outlines but not the group descendant, and updates only affected controls', () => {
  const scene = document.createElement('div'); document.body.append(scene);
  const manager = createWorkflowControlOcclusion(scene); manager.setNodes([group,child,block]);
  const first = document.createElement('button'), second = document.createElement('button');
  manager.mount('first',first,spec); manager.mount('second',second,{...spec,bounds:{x:300,y:300,width:10,height:10}});
  const anchor = scene.querySelector<HTMLElement>('[data-workflow-clipped-control=first]')!;
  const clip = anchor.querySelector<HTMLElement>('[data-workflow-occluder=b]')!;
  expect(anchor.querySelector('[data-workflow-occluder=c]')).toBeNull(); expect(clip.style.clipPath).toContain(canonicalPath('M40,20 L60,40 L40,60 L20,40 Z'));
  const secondAnchor = scene.querySelector<HTMLElement>('[data-workflow-clipped-control=second]')!;
  manager.setNodes([group,child,{...block,x:25}]); expect(anchor.querySelector('[data-workflow-occluder=b]')).toBe(clip);
  expect(second.parentElement).toBe(secondAnchor); expect(clip.style.clipPath).toContain(canonicalPath('M45,20 L65,40 L45,60 L25,40 Z'));
  manager.setNodes([group,child,{...block,x:200}]); expect(anchor.querySelector('[data-workflow-occluder=b]')).toBeNull();
  expect(first.isConnected).toBe(true); expect(manager.remove('first')).toBe(true); expect(first.isConnected).toBe(false);
  manager.destroy(); expect(scene.children).toHaveLength(0); scene.remove();
});

it('keeps identity and focus while deferring clip reparenting until a captured gesture ends', async () => {
  const scene = document.createElement('div'); const fallback = document.createElement('button'); document.body.append(scene, fallback);
  const manager = createWorkflowControlOcclusion(scene, {focusFallback:()=>fallback}); manager.setNodes([group,child]);
  const button = document.createElement('button'); manager.mount('toggle',button,spec); button.focus();
  const down = new MouseEvent('pointerdown',{bubbles:true}); Object.defineProperty(down,'pointerId',{value:7}); button.dispatchEvent(down);
  manager.setNodes([group,child,block]); manager.update('toggle',{...spec,bounds:{...spec.bounds,x:4}});
  expect(document.activeElement).toBe(button); expect(button.parentElement?.dataset.workflowClippedControl).toBe('toggle');
  expect(button.parentElement?.style.left).toBe('4px'); expect(()=>manager.remove('toggle')).toThrow(/active/);
  const up = new MouseEvent('pointerup',{bubbles:true}); Object.defineProperty(up,'pointerId',{value:7}); document.dispatchEvent(up); await Promise.resolve();
  expect(button.closest('[data-workflow-occluder=b]')).not.toBeNull(); expect(document.activeElement).toBe(button);
  manager.setNodes([child,block]); expect(document.activeElement).toBe(fallback); expect(scene.querySelector<HTMLElement>('[data-workflow-clipped-control=toggle]')!.hidden).toBe(true);
  manager.destroy(); scene.remove(); fallback.remove();
});

it('cleans all controls when focus fallback re-enters destroy or throws', () => {
  const scene = document.createElement('div'); const fallback = document.createElement('button'); document.body.append(scene,fallback);
  let manager: ReturnType<typeof createWorkflowControlOcclusion>;
  manager = createWorkflowControlOcclusion(scene,{focusFallback:()=>{manager.destroy(); return fallback;}}); manager.setNodes([group]);
  const a = document.createElement('button'), b = document.createElement('button'); manager.mount('a',a,spec); manager.mount('b',b,spec); a.focus();
  expect(manager.remove('a')).toBe(true); expect(scene.children).toHaveLength(0); expect(()=>manager.destroy()).not.toThrow();
  const throwing = createWorkflowControlOcclusion(scene,{focusFallback:()=>{throw new Error('focus failed');}}); throwing.setNodes([group]);
  const c = document.createElement('button'), d = document.createElement('button'); throwing.mount('c',c,spec); throwing.mount('d',d,spec); c.focus();
  expect(()=>throwing.destroy()).toThrow(/cleanup failed/); expect(scene.children).toHaveLength(0); scene.remove(); fallback.remove();
});

it('clips higher edge hit polygons and equal-level host hit regions without confusing node IDs', async () => {
  const scene=document.createElement('div');document.body.append(scene);const manager=createWorkflowControlOcclusion(scene);manager.setNodes([group]);
  const button=document.createElement('button');manager.mount('toggle',button,spec);
  const edge={id:'g',kind:'edge' as const,zIndex:1,polygon:[{x:10,y:10},{x:90,y:10},{x:90,y:20},{x:10,y:20}]};
  const overlay={id:'g',kind:'overlay' as const,zIndex:0,polygon:[{x:30,y:20},{x:50,y:20},{x:50,y:40},{x:30,y:40}]};
  manager.setExternalOccluders([edge,overlay]);
  expect(button.closest('[data-workflow-occluder-kind=edge]')).not.toBeNull();expect(button.closest('[data-workflow-occluder-kind=overlay]')).not.toBeNull();
  expect(()=>manager.setExternalOccluders([{...edge,polygon:[{x:NaN,y:0},{x:1,y:0},{x:1,y:1}]}])).toThrow();
  expect(button.closest('[data-workflow-occluder-kind=edge]')).not.toBeNull();
  manager.setExternalOccluders([{...edge,zIndex:0}]);expect(button.closest('[data-workflow-occluder-kind=edge]')).toBeNull();expect(button.closest('[data-workflow-occluder-kind=overlay]')).toBeNull();
  manager.destroy();scene.remove();
});

it('reports unresolved native geometry without inventing a bounding-box blocker', () => {
  const scene=document.createElement('div');document.body.append(scene);const manager=createWorkflowControlOcclusion(scene);manager.setNodes([group]);
  const button=document.createElement('button');manager.mount('toggle',button,spec);
  const unknown={id:'curved',kind:'edge' as const,zIndex:5,unresolvedReason:'Curved stroke outline unavailable'};
  manager.setExternalOccluders([unknown]);expect(manager.getUnresolvedOccluders()).toEqual([unknown]);expect(button.closest('[data-workflow-occluder-kind=edge]')).toBeNull();
  const copy=manager.getUnresolvedOccluders();copy[0]!.unresolvedReason='changed';expect(manager.getUnresolvedOccluders()).toEqual([unknown]);
  expect(()=>manager.setExternalOccluders([unknown,unknown])).toThrow(/duplicate/i);expect(manager.getUnresolvedOccluders()).toEqual([unknown]);
  manager.setExternalOccluders([]);expect(manager.getUnresolvedOccluders()).toEqual([]);manager.destroy();scene.remove();
});

it('cancels only the requested owner and maintains its index through owner updates and remounts', () => {
  const scene = document.createElement('div'); document.body.append(scene);
  const other: WorkflowControlOccluder = { id: 'other', x: 150, y: 0, width: 80, height: 80, zIndex: 0 };
  const manager = createWorkflowControlOcclusion(scene); manager.setNodes([group, other]);
  const first = document.createElement('button'); const second = document.createElement('button'); const third = document.createElement('button');
  manager.mount('a', first, spec); manager.mount('b', second, { ...spec, ownerId: 'other' }); manager.mount('c', third, spec);
  const down = (button: HTMLElement, id: number) => { const event = new MouseEvent('pointerdown', { bubbles: true }); Object.defineProperty(event, 'pointerId', { value: id }); button.dispatchEvent(event); };
  down(first, 1); down(second, 2); down(third, 3);
  manager.cancelOwnerPointers('g');
  expect(manager.remove('a')).toBe(true); expect(manager.remove('c')).toBe(true); expect(() => manager.remove('b')).toThrow(/active/);
  manager.update('b', { ...spec, ownerId: 'g' });
  manager.cancelOwnerPointers('other'); expect(() => manager.remove('b')).toThrow(/active/);
  manager.cancelOwnerPointers('g'); expect(manager.remove('b')).toBe(true);
  const remounted = document.createElement('button'); manager.mount('b', remounted, { ...spec, ownerId: 'other' }); down(remounted, 4);
  manager.cancelOwnerPointers('g'); expect(() => manager.remove('b')).toThrow(/active/);
  manager.cancelOwnerPointers('other'); expect(manager.remove('b')).toBe(true);
  manager.destroy(); scene.remove();
});

it('retains live insertion order when a focus callback reassigns a pending control', () => {
  const scene = document.createElement('div'); const fallback = document.createElement('button'); document.body.append(scene, fallback);
  const other: WorkflowControlOccluder = { id: 'other', x: 150, y: 0, width: 80, height: 80, zIndex: 0 };
  const a = document.createElement('button'); const b = document.createElement('button'); const c = document.createElement('button'); const added = document.createElement('button');
  a.textContent = 'a'; b.textContent = 'b'; c.textContent = 'c';
  const focused: string[] = [];
  let manager: ReturnType<typeof createWorkflowControlOcclusion>;
  manager = createWorkflowControlOcclusion(scene, { focusFallback: () => {
    focused.push((document.activeElement as HTMLElement)?.textContent ?? '');
    if (focused.length === 1) {
      manager.update('b', { ...spec, ownerId: 'g' });
      manager.mount('added', added, spec);
      const event = new MouseEvent('pointerdown', { bubbles: true }); Object.defineProperty(event, 'pointerId', { value: 4 }); added.dispatchEvent(event);
      manager.update('added', { ...spec, bounds: { ...spec.bounds, x: 2 } });
      return b;
    }
    if (focused.length === 2) return c;
    return fallback;
  } });
  manager.setNodes([group, other]); manager.mount('a', a, spec); manager.mount('b', b, { ...spec, ownerId: 'other' }); manager.mount('c', c, spec);
  const down = (button: HTMLElement, id: number) => { const event = new MouseEvent('pointerdown', { bubbles: true }); Object.defineProperty(event, 'pointerId', { value: id }); button.dispatchEvent(event); };
  down(a, 1); down(b, 2); down(c, 3); a.focus();
  manager.setNodes([]); manager.cancelOwnerPointers('g');
  expect(focused).toEqual(['a', 'b', 'c']);
  expect(document.activeElement).toBe(fallback);
  expect(manager.remove('a')).toBe(true); expect(manager.remove('b')).toBe(true); expect(manager.remove('c')).toBe(true); expect(manager.remove('added')).toBe(true);
  manager.destroy(); scene.remove(); fallback.remove();
});

it('keeps owner cancellation consistent if a host spec getter reenters update', () => {
  const scene = document.createElement('div'); document.body.append(scene);
  const other: WorkflowControlOccluder = { id: 'other', x: 150, y: 0, width: 80, height: 80, zIndex: 0 };
  const manager = createWorkflowControlOcclusion(scene); manager.setNodes([group, other]);
  const button = document.createElement('button'); manager.mount('a', button, spec);
  const down = new MouseEvent('pointerdown', { bubbles: true }); Object.defineProperty(down, 'pointerId', { value: 1 }); button.dispatchEvent(down);
  let reads = 0;
  manager.update('a', { ...spec, get bounds() {
    if (++reads === 3) manager.update('a', { ...spec, ownerId: 'other' });
    return { ...spec.bounds, x: 2 };
  } });
  expect(reads).toBeGreaterThanOrEqual(3);
  manager.cancelOwnerPointers('other'); expect(() => manager.remove('a')).toThrow(/active/);
  manager.cancelOwnerPointers('g'); expect(manager.remove('a')).toBe(true);
  manager.destroy(); scene.remove();
});

it.each(['key', 'element'] as const)('rejects a reentrant custom element mount with the same %s without orphaning controls', (conflict) => {
  const scene = document.createElement('div'); const outside = document.createElement('div'); document.body.append(scene, outside);
  const manager = createWorkflowControlOcclusion(scene); manager.setNodes([group]);
  const nested = document.createElement('button'); outside.append(nested);
  const errors: unknown[] = []; let armed = true;
  const name = `workflow-occlusion-reenter-${conflict}`;
  class ReentrantControl extends HTMLElement {
    connectedCallback() {
      if (!armed) return; armed = false;
      try { manager.mount(conflict === 'key' ? 'same' : 'other', conflict === 'key' ? nested : this, spec); }
      catch (error) { errors.push(error); }
    }
  }
  customElements.define(name, ReentrantControl);
  const element = document.createElement(name); manager.mount('same', element, spec);
  expect(errors).toHaveLength(1); expect(String(errors[0])).toMatch(/duplicate|mounted/i);
  expect(scene.querySelectorAll('[data-workflow-clipped-control]')).toHaveLength(1);
  expect(nested.parentElement).toBe(outside); expect(element.closest('[data-workflow-clipped-control]')?.getAttribute('data-workflow-clipped-control')).toBe('same');
  expect(manager.remove('same')).toBe(true); expect(scene.children).toHaveLength(0);
  manager.destroy(); scene.remove(); outside.remove();
});

it('allows a distinct nested custom-element mount and keeps both entries removable', () => {
  const scene = document.createElement('div'); document.body.append(scene);
  const manager = createWorkflowControlOcclusion(scene); manager.setNodes([group]);
  const nested = document.createElement('button'); let armed = true;
  class ReentrantDistinct extends HTMLElement {
    connectedCallback() { if (armed) { armed = false; manager.mount('inner', nested, spec); } }
  }
  customElements.define('workflow-occlusion-reenter-distinct', ReentrantDistinct);
  const element = document.createElement('workflow-occlusion-reenter-distinct'); manager.mount('outer', element, spec);
  expect(scene.querySelectorAll('[data-workflow-clipped-control]')).toHaveLength(2);
  expect(manager.remove('outer')).toBe(true); expect(manager.remove('inner')).toBe(true);
  manager.destroy(); expect(scene.children).toHaveLength(0); scene.remove();
});

it('restores original DOM position, pointer style and focus when mounting fails after DOM insertion', () => {
  const scene = document.createElement('div'); const previous = document.createElement('div'); const next = document.createElement('span');
  const button = document.createElement('button'); button.style.setProperty('pointer-events', 'none', 'important'); const initialPriority = button.style.getPropertyPriority('pointer-events'); previous.append(button, next); document.body.append(scene, previous); button.focus();
  const manager = createWorkflowControlOcclusion(scene); manager.setNodes([group]);
  const failure = new Error('listener setup failed'); const add = button.addEventListener;
  button.addEventListener = (() => { throw failure; }) as typeof button.addEventListener;
  try { expect(() => manager.mount('a', button, spec)).toThrow(failure); }
  finally { button.addEventListener = add; }
  expect(button.parentNode).toBe(previous); expect(button.nextSibling).toBe(next);
  expect(button.style.getPropertyValue('pointer-events')).toBe('none'); expect(button.style.getPropertyPriority('pointer-events')).toBe(initialPriority);
  expect(document.activeElement).toBe(button); expect(scene.children).toHaveLength(0);
  expect(() => manager.mount('a', button, spec)).not.toThrow(); expect(manager.remove('a')).toBe(true);
  manager.destroy(); scene.remove(); previous.remove();
});

it('reserves the key before host spec getters can reenter mount', () => {
  const scene = document.createElement('div'); document.body.append(scene);
  const manager = createWorkflowControlOcclusion(scene); manager.setNodes([group]);
  const element = document.createElement('button'); const nested = document.createElement('button'); let attempted = false; const errors: unknown[] = [];
  const input = { ...spec, get ownerId() {
    if (!attempted) { attempted = true; try { manager.mount('same', nested, spec); } catch (error) { errors.push(error); } }
    return 'g';
  } };
  manager.mount('same', element, input);
  expect(errors).toHaveLength(1); expect(String(errors[0])).toMatch(/duplicate/);
  expect(scene.querySelectorAll('[data-workflow-clipped-control]')).toHaveLength(1);
  expect(manager.remove('same')).toBe(true); manager.destroy(); scene.remove();
});

it('rolls back a custom-element mount when a connected callback destroys the manager', () => {
  const scene = document.createElement('div'); const previous = document.createElement('div'); const next = document.createElement('span'); document.body.append(scene, previous);
  const manager = createWorkflowControlOcclusion(scene); manager.setNodes([group]); let armed = false;
  class DestroyOnConnect extends HTMLElement { connectedCallback() { if (armed) { armed = false; manager.destroy(); } } }
  customElements.define('workflow-occlusion-destroy-on-connect', DestroyOnConnect);
  const element = document.createElement('workflow-occlusion-destroy-on-connect'); previous.append(element, next); armed = true;
  expect(() => manager.mount('a', element, spec)).toThrow(/disposed/i);
  expect(element.parentNode).toBe(previous); expect(element.nextSibling).toBe(next); expect(scene.children).toHaveLength(0);
  expect(() => manager.destroy()).not.toThrow(); scene.remove(); previous.remove();
});

it('does not take back an element explicitly moved by a host callback during failed mount', () => {
  const scene = document.createElement('div'); const previous = document.createElement('div'); const external = document.createElement('div'); document.body.append(scene, previous, external);
  const button = document.createElement('button'); previous.append(button);
  const manager = createWorkflowControlOcclusion(scene); manager.setNodes([group]); const originalAdd = button.addEventListener;
  const failure = new Error('host moved control');
  button.addEventListener = (() => { external.append(button); button.style.pointerEvents = 'all'; throw failure; }) as typeof button.addEventListener;
  try { expect(() => manager.mount('a', button, spec)).toThrow(failure); } finally { button.addEventListener = originalAdd; }
  expect(button.parentNode).toBe(external); expect(button.style.pointerEvents).toBe('all'); expect(scene.children).toHaveLength(0);
  manager.destroy(); scene.remove(); previous.remove(); external.remove();
});

it('removes a partially appended anchor when the parent append operation throws', () => {
  const scene = document.createElement('div'); const previous = document.createElement('div'); document.body.append(scene, previous);
  const button = document.createElement('button'); previous.append(button);
  const manager = createWorkflowControlOcclusion(scene); manager.setNodes([group]);
  const failure = new Error('parent append failed'); const originalAppend = scene.append;
  scene.append = function (...items: (Node | string)[]) { originalAppend.apply(this, items); throw failure; };
  try { expect(() => manager.mount('a', button, spec)).toThrow(failure); } finally { scene.append = originalAppend; }
  expect(button.parentNode).toBe(previous); expect(scene.children).toHaveLength(0);
  expect(() => manager.mount('a', button, spec)).not.toThrow(); manager.destroy(); scene.remove(); previous.remove();
});

it('reports cleanup failures with the original mount error and continues restoring the control', () => {
  const scene = document.createElement('div'); const previous = document.createElement('div'); document.body.append(scene, previous);
  const button = document.createElement('button'); previous.append(button);
  const manager = createWorkflowControlOcclusion(scene); manager.setNodes([group]);
  const failure = new Error('registration failed'); const cleanupFailure = new Error('capture release failed'); const originalAdd = button.addEventListener;
  button.hasPointerCapture = () => true; button.releasePointerCapture = () => { throw cleanupFailure; };
  button.addEventListener = function (this: HTMLButtonElement, type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) {
    originalAdd.call(this, type, listener, options);
    const down = new MouseEvent('pointerdown', { bubbles: true }); Object.defineProperty(down, 'pointerId', { value: 7 }); this.dispatchEvent(down);
    throw failure;
  } as typeof button.addEventListener;
  let thrown: unknown;
  try { manager.mount('a', button, spec); } catch (error) { thrown = error; } finally { button.addEventListener = originalAdd; }
  expect(thrown).toBeInstanceOf(AggregateError); expect((thrown as AggregateError).errors).toEqual([failure, cleanupFailure]);
  expect(button.parentNode).toBe(previous); expect(scene.children).toHaveLength(0);
  expect(() => manager.mount('a', button, spec)).not.toThrow(); manager.destroy(); scene.remove(); previous.remove();
});

it('honors host relocation performed while releasing capture during failed mount', () => {
  const scene = document.createElement('div'); const previous = document.createElement('div'); const external = document.createElement('div'); document.body.append(scene, previous, external);
  const button = document.createElement('button'); previous.append(button); const manager = createWorkflowControlOcclusion(scene); manager.setNodes([group]);
  const failure = new Error('registration failed'); const originalAdd = button.addEventListener;
  button.hasPointerCapture = () => true;
  button.releasePointerCapture = () => { external.append(button); button.style.pointerEvents = 'all'; };
  button.addEventListener = function (this: HTMLButtonElement, type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) {
    originalAdd.call(this, type, listener, options);
    const down = new MouseEvent('pointerdown', { bubbles: true }); Object.defineProperty(down, 'pointerId', { value: 7 }); this.dispatchEvent(down); throw failure;
  } as typeof button.addEventListener;
  try { expect(() => manager.mount('a', button, spec)).toThrow(failure); } finally { button.addEventListener = originalAdd; }
  expect(button.parentNode).toBe(external); expect(button.style.pointerEvents).toBe('all'); expect(scene.children).toHaveLength(0);
  manager.destroy(); scene.remove(); previous.remove(); external.remove();
});

it('does not report mount success when a custom element moves itself elsewhere on connect', () => {
  const scene = document.createElement('div'); const previous = document.createElement('div'); const external = document.createElement('div'); document.body.append(scene, previous, external);
  const manager = createWorkflowControlOcclusion(scene); manager.setNodes([group]); let armed = false;
  class MoveOnConnect extends HTMLElement { connectedCallback() { if (armed) { armed = false; external.append(this); } } }
  customElements.define('workflow-occlusion-move-on-connect', MoveOnConnect);
  const element = document.createElement('workflow-occlusion-move-on-connect'); previous.append(element); armed = true;
  expect(() => manager.mount('a', element, spec)).toThrow(/moved during mount/i);
  expect(element.parentNode).toBe(external); expect(scene.children).toHaveLength(0); expect(manager.remove('a')).toBe(false);
  expect(() => manager.mount('a', element, spec)).not.toThrow(); expect(manager.remove('a')).toBe(true);
  manager.destroy(); scene.remove(); previous.remove(); external.remove();
});

it('preserves an independent nested mount if an outer spec getter throws', () => {
  const scene = document.createElement('div'); document.body.append(scene);
  const manager = createWorkflowControlOcclusion(scene); manager.setNodes([group]);
  const outer = document.createElement('button'); const inner = document.createElement('button'); const failure = new Error('outer spec failed'); let attempted = false;
  const input = { ...spec, get ownerId() {
    if (!attempted) { attempted = true; manager.mount('inner', inner, spec); throw failure; }
    return 'g';
  } };
  expect(() => manager.mount('outer', outer, input)).toThrow(failure);
  expect(inner.isConnected).toBe(true); expect(scene.querySelectorAll('[data-workflow-clipped-control]')).toHaveLength(1);
  expect(() => manager.mount('outer', outer, spec)).not.toThrow();
  expect(manager.remove('inner')).toBe(true); expect(manager.remove('outer')).toBe(true);
  manager.destroy(); scene.remove();
});

it.each(['open', 'closed'] as const)('preserves and releases control focus inside a %s shadow root', (mode) => {
  const host = document.createElement('div'); document.body.append(host);
  const shadow = host.attachShadow({mode}); const scene = document.createElement('div'); const fallback = document.createElement('button'); shadow.append(scene, fallback);
  const manager = createWorkflowControlOcclusion(scene, {focusFallback: () => fallback}); manager.setNodes([group]);
  const button = document.createElement('button'); scene.append(button); button.focus(); manager.mount('toggle', button, spec);
  expect(shadow.activeElement).toBe(button);
  manager.setNodes([group, block]); expect(shadow.activeElement).toBe(button);
  manager.setNodes([block]); expect(shadow.activeElement).toBe(fallback);
  manager.destroy(); host.remove();
});
