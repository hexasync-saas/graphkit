import { JSDOM } from 'jsdom';
import { describe, expect, it, vi } from 'vitest';
import { createWorkflowDetailPanel } from '../detail-panel.js';

describe('host detail panel', () => {
  it('leaves Escape to editable and opted-out content, including an open shadow editor', () => {
    const dom = new JSDOM('<div id="host"></div>'); const doc = dom.window.document;
    const host = doc.querySelector<HTMLElement>('#host')!; const changed = vi.fn();
    const panel = createWorkflowDetailPanel(host, { onNodeChange: changed, mount(container) {
      container.innerHTML = '<input><textarea></textarea><select><option>one</option></select><div contenteditable="true"><span></span></div><div role="textbox"><span></span></div><div role="combobox"><span></span></div><div data-workflow-no-keys><span></span></div><div class="nokey"><span></span></div><div id="shadow-host"></div>';
      container.querySelector('#shadow-host')!.attachShadow({ mode: 'open' }).innerHTML = '<input>';
      return { update() {}, destroy() {} };
    } });
    panel.select('node'); changed.mockClear();
    const content = host.querySelector<HTMLElement>('[data-workflow-detail-content]')!;
    const editors = [content.querySelector('input')!, content.querySelector('textarea')!, content.querySelector('select')!, ...content.querySelectorAll('span'), content.querySelector('#shadow-host')!.shadowRoot!.querySelector('input')!];
    for (const editor of editors) {
      const event = new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true });
      editor.dispatchEvent(event); expect(event.defaultPrevented).toBe(false); expect(panel.getNode()).toBe('node');
    }
    const composing = new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, isComposing: true, cancelable: true });
    host.querySelector('section')!.dispatchEvent(composing); expect(panel.getNode()).toBe('node');
    const prevented = new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }); prevented.preventDefault();
    host.querySelector('section')!.dispatchEvent(prevented); expect(panel.getNode()).toBe('node');
    const close = host.querySelector<HTMLButtonElement>('button')!; close.focus();
    const escape = new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }); close.dispatchEvent(escape);
    expect(escape.defaultPrevented).toBe(true); expect(panel.getNode()).toBeNull(); expect(changed).toHaveBeenCalledOnce();
    panel.destroy(); dom.window.close();
  });
  it('mounts once, updates, localizes, closes and restores focus', () => {
    const dom = new JSDOM('<button id="trigger">Open</button><div id="host"></div>'); const doc = dom.window.document;
    const trigger = doc.querySelector<HTMLButtonElement>('#trigger')!; const host = doc.querySelector<HTMLElement>('#host')!;
    const update = vi.fn(); const destroy = vi.fn(); const mount = vi.fn((container: HTMLElement, node: { id: string }) => { container.textContent = node.id; return { update, destroy }; }); const changed = vi.fn();
    const panel = createWorkflowDetailPanel(host, { mount, onNodeChange: changed, focusOnOpen: true });
    trigger.focus(); panel.select({ id: 'a' }); const region = host.querySelector<HTMLElement>('section')!;
    expect(region.hidden).toBe(false); expect(doc.activeElement).toBe(region.querySelector('button'));
    panel.select({ id: 'b' }); expect(mount).toHaveBeenCalledTimes(1); expect(update).toHaveBeenCalledWith({ id: 'b' });
    panel.setTexts({ title: 'Chi tiết', close: 'Đóng' }); expect(region.getAttribute('aria-label')).toBe('Chi tiết'); expect(region.querySelector('button')!.getAttribute('aria-label')).toBe('Đóng');
    region.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(panel.getNode()).toBeNull(); expect(destroy).toHaveBeenCalledTimes(1); expect(doc.activeElement).toBe(trigger); expect(changed).toHaveBeenLastCalledWith(null);
    panel.destroy(); panel.destroy(); expect(host.children).toHaveLength(0); dom.window.close();
  });
  it('keeps controlled state until host sync and does not steal external focus', () => {
    const dom = new JSDOM('<button id="trigger">Open</button><button id="other">Other</button><div id="host"></div>'); const doc = dom.window.document;
    const host = doc.querySelector<HTMLElement>('#host')!; const request = vi.fn(); const dispose = vi.fn();
    const panel = createWorkflowDetailPanel(host, { controlled: true, onNodeChange: request, mount: () => ({ update: vi.fn(), destroy: dispose }) });
    doc.querySelector<HTMLButtonElement>('#trigger')!.focus(); panel.select('a'); expect(panel.getNode()).toBeNull(); expect(request).toHaveBeenLastCalledWith('a');
    panel.sync('a'); host.querySelector<HTMLButtonElement>('button')!.click(); expect(panel.getNode()).toBe('a'); expect(request).toHaveBeenLastCalledWith(null);
    doc.querySelector<HTMLButtonElement>('#other')!.focus(); panel.sync(null); expect(doc.activeElement?.id).toBe('other'); expect(dispose).toHaveBeenCalledTimes(1);
    panel.destroy(); dom.window.close();
  });
  it('cleans up a failed mount and permits a later selection', () => {
    const dom = new JSDOM('<div id="host"></div>'); const host = dom.window.document.querySelector<HTMLElement>('#host')!; let fail = true;
    const panel = createWorkflowDetailPanel(host, { mount: container => { container.textContent = 'content'; if (fail) throw Error('mount'); return { update() {}, destroy() {} }; } });
    expect(() => panel.select('a')).toThrow('mount'); expect(host.querySelector('section')!.hidden).toBe(true); expect(host.querySelector('[data-workflow-detail-content]')!.textContent).toBe('');
    fail = false; panel.select('b'); expect(panel.getNode()).toBe('b'); panel.destroy(); dom.window.close();
  });
});

it('preserves a reentrant close during renderer update and can reopen afterwards', () => {
  const dom = new JSDOM('<button id="before">Before</button><div id="host"></div>'); const doc = dom.window.document; const host = doc.querySelector<HTMLElement>('#host')!;
  let panel!: ReturnType<typeof createWorkflowDetailPanel<string>>; let mounts = 0; const disposed = vi.fn();
  panel = createWorkflowDetailPanel(host, { mount(container, node) { mounts++; container.textContent = node; return { update(next) { if (next === 'close') panel.sync(null); else container.textContent = next; }, destroy: disposed }; } });
  panel.sync('a'); panel.sync('close'); expect(panel.getNode()).toBeNull(); expect(host.querySelector('section')!.hidden).toBe(true); expect(disposed).toHaveBeenCalledTimes(1);
  panel.sync('b'); expect(panel.getNode()).toBe('b'); expect(host.textContent).toContain('b'); expect(mounts).toBe(2); panel.destroy(); dom.window.close();
});
it('does not clear a replacement renderer opened by a closing renderer', () => {
  const dom = new JSDOM('<div id="host"></div>'); const host = dom.window.document.querySelector<HTMLElement>('#host')!;
  let panel!: ReturnType<typeof createWorkflowDetailPanel<string>>; const disposed: string[] = [];
  panel = createWorkflowDetailPanel(host, { mount(container, node) { container.textContent = node; return { update() {}, destroy() { disposed.push(node); if (node === 'a') panel.sync('b'); } }; } });
  panel.sync('a'); panel.sync(null); expect(panel.getNode()).toBe('b'); expect(host.textContent).toContain('b'); expect(disposed).toEqual(['a']); panel.destroy(); expect(disposed).toEqual(['a', 'b']); dom.window.close();
});
it('disposes a superseded renderer and preserves the newer mount', () => {
  const dom = new JSDOM('<div id="host"></div>'); const host = dom.window.document.querySelector<HTMLElement>('#host')!;
  let panel!: ReturnType<typeof createWorkflowDetailPanel<string>>; const disposed: string[] = [];
  panel = createWorkflowDetailPanel(host, { mount(container, node) { if (node === 'a') panel.sync('b'); container.textContent = node; return { update() {}, destroy() { disposed.push(node); } }; } });
  panel.sync('a'); expect(panel.getNode()).toBe('b'); expect(host.querySelector('[data-workflow-detail-content]')!.textContent).toBe('b'); expect(disposed).toEqual(['a']); panel.destroy(); expect(disposed).toEqual(['a', 'b']); dom.window.close();
});
it('does not reopen from a renderer destroy callback when the panel itself is being disposed', () => {
  const dom = new JSDOM('<div id="host"></div>'); const host = dom.window.document.querySelector<HTMLElement>('#host')!;
  let panel!: ReturnType<typeof createWorkflowDetailPanel<string>>; let mounts = 0;
  panel = createWorkflowDetailPanel(host, { mount() { mounts++; return { update() {}, destroy() { panel.sync('replacement'); } }; } });
  panel.sync('a'); panel.destroy(); expect(mounts).toBe(1); expect(host.children).toHaveLength(0); dom.window.close();
});

it.each(['open', 'closed'] as const)('restores detail focus inside a %s shadow root and preserves external focus', mode => {
  const dom = new JSDOM('<div id="outer"></div>'); const doc = dom.window.document; const shadow = doc.querySelector<HTMLElement>('#outer')!.attachShadow({ mode });
  const trigger = doc.createElement('button'); const other = doc.createElement('button'); const host = doc.createElement('div'); shadow.append(trigger, other, host);
  const panel = createWorkflowDetailPanel(host, { focusOnOpen: true, mount: () => ({ update() {}, destroy() {} }) });
  try {
    trigger.focus(); panel.select('a'); expect(shadow.activeElement).toBe(host.querySelector('button')); panel.select(null); expect(shadow.activeElement).toBe(trigger);
    panel.select('a'); other.focus(); panel.select(null); expect(shadow.activeElement).toBe(other);
  } finally { panel.destroy(); dom.window.close(); }
});

it('does not steal focus when the detail renderer moves it during disposal', () => {
  const dom = new JSDOM('<button id="trigger"></button><div id="host"></div><button id="other"></button>'); const doc = dom.window.document;
  const trigger = doc.querySelector<HTMLButtonElement>('#trigger')!; const other = doc.querySelector<HTMLButtonElement>('#other')!; const host = doc.querySelector<HTMLElement>('#host')!;
  const panel = createWorkflowDetailPanel(host, { focusOnOpen: true, mount: () => ({ update() {}, destroy() { other.focus(); } }) });
  try { trigger.focus(); panel.select('a'); panel.select(null); expect(doc.activeElement).toBe(other); } finally { panel.destroy(); dom.window.close(); }
});

it('renders node-specific header and disposes icon mounts while respecting controlled selection', () => {
  const dom=new JSDOM('<div id="host"></div>');const host=dom.window.document.querySelector<HTMLElement>('#host')!;const dispose=vi.fn();const requested=vi.fn();
  const panel=createWorkflowDetailPanel<{id:string}>(host,{controlled:true,onNodeChange:requested,mount:()=>({update(){},destroy(){}}),
    headerLook: node=>({title:`Title ${node.id}`,kindLabel:'Task',icon:'◇',tone:'blue'}),
    headerIcon:(container,node)=>{if(node.id==='b')return null;container.textContent=`icon ${node.id}`;return {dispose};},
  });
  try {
    panel.select({id:'a'});expect(panel.getNode()).toBeNull();expect(requested).toHaveBeenCalledWith({id:'a'});
    panel.sync({id:'a'});expect(host.querySelector('strong')?.textContent).toBe('Title a');expect(host.querySelector('[data-workflow-detail-kind]')?.textContent).toBe('Task');
    const icon=host.querySelector<HTMLElement>('[data-workflow-detail-icon]')!;expect(icon.getAttribute('aria-hidden')).toBe('true');expect(icon.textContent).toBe('icon a');
    const close=host.querySelector<HTMLButtonElement>('button')!;expect(close.style.width).toBe('var(--bh-size-target-touch)');expect(host.querySelector('section')?.getAttribute('aria-label')).toBe('Details');
    panel.sync({id:'b'});expect(dispose).toHaveBeenCalledTimes(1);expect(icon.textContent).toBe('◇');expect(host.querySelector('strong')?.textContent).toBe('Title b');
    panel.sync(null);expect(host.querySelector('section')?.hidden).toBe(true);
  } finally {panel.destroy();dom.window.close();}
});

it('keeps a reentrant newer heading and disposes a superseded icon', () => {
  const dom=new JSDOM('<div id="host"></div>');const host=dom.window.document.querySelector<HTMLElement>('#host')!;const disposed:string[]=[];let once=true;
  let panel:ReturnType<typeof createWorkflowDetailPanel<{id:string}>>;
  panel=createWorkflowDetailPanel(host,{mount:()=>({update(){},destroy(){}}),headerLook:node=>({title:node.id}),headerIcon:(container,node)=>{
    if(node.id==='a'&&once){once=false;panel.sync({id:'b'});}container.textContent=node.id;return {dispose(){disposed.push(node.id);}};
  }});
  try {panel.sync({id:'a'});expect(panel.getNode()?.id).toBe('b');expect(host.querySelector('strong')?.textContent).toBe('b');expect(disposed).toEqual(['a']);}
  finally {panel.destroy();expect(disposed).toEqual(['a','b']);dom.window.close();}
});

it('cleans an already-mounted form if the initial header icon factory fails', () => {
  const dom=new JSDOM('<div id="host"></div>');const host=dom.window.document.querySelector<HTMLElement>('#host')!;const destroy=vi.fn();
  expect(()=>createWorkflowDetailPanel(host,{initialNode:{id:'a'},mount:()=>({update(){},destroy}),headerIcon:()=>{throw new Error('header failed');}})).toThrow('header failed');
  expect(destroy).toHaveBeenCalledOnce();expect(host.childElementCount).toBe(0);dom.window.close();
});

it('retains a newer header when an icon custom element re-enters on connection', () => {
  const dom=new JSDOM('<div id="host"></div>');const host=dom.window.document.querySelector<HTMLElement>('#host')!;const disposed:string[]=[];let once=true;
  let panel:ReturnType<typeof createWorkflowDetailPanel<{id:string}>>;
  dom.window.customElements.define('header-reentrant-icon',class extends dom.window.HTMLElement {connectedCallback(){if(once){once=false;panel.sync({id:'b'});}}});
  panel=createWorkflowDetailPanel(host,{mount:()=>({update(){},destroy(){}}),headerLook:node=>({title:node.id}),headerIcon:(container,node)=>{
    if(node.id==='a')container.append(dom.window.document.createElement('header-reentrant-icon'));else container.textContent='B icon';
    return {dispose(){disposed.push(node.id);}};
  }});
  try {panel.sync({id:'a'});expect(panel.getNode()?.id).toBe('b');expect(host.querySelector('strong')?.textContent).toBe('b');expect(host.querySelector('[data-workflow-detail-icon]')?.textContent).toBe('B icon');expect(disposed).toEqual(['a']);}
  finally {panel.destroy();expect(disposed).toEqual(['a','b']);dom.window.close();}
});

it('remounts keyed forms for a new identity but updates the existing form for the same identity', () => {
  const dom=new JSDOM('<div id="host"></div>');const host=dom.window.document.querySelector<HTMLElement>('#host')!;const disposed:string[]=[];const updates:string[]=[];
  const panel=createWorkflowDetailPanel<{id:string;value:string}>(host,{nodeKey:node=>node.id,mount(container,node){const input=dom.window.document.createElement('input');input.value=node.value;container.append(input);return {update(next){updates.push(next.value);},destroy(){disposed.push(node.id);}};}});
  try {
    panel.sync({id:'a',value:'A'});const first=host.querySelector<HTMLInputElement>('input')!;first.value='unsaved A';first.focus();
    panel.sync({id:'a',value:'A updated'});expect(host.querySelector('input')).toBe(first);expect(updates).toEqual(['A updated']);
    panel.sync({id:'b',value:'B'});const second=host.querySelector<HTMLInputElement>('input')!;expect(second).not.toBe(first);expect(second.value).toBe('B');expect(disposed).toEqual(['a']);expect(dom.window.document.activeElement).toBe(host.querySelector('button'));
  } finally {panel.destroy();expect(disposed).toEqual(['a','b']);dom.window.close();}
});

it('keeps the current keyed form if the next form fails to mount', () => {
  const dom=new JSDOM('<div id="host"></div>');const host=dom.window.document.querySelector<HTMLElement>('#host')!;const disposed:string[]=[];
  const panel=createWorkflowDetailPanel<{id:string}>(host,{nodeKey:node=>node.id,mount(container,node){if(node.id==='b')throw new Error('mount failed');container.textContent=node.id;return {update(){},destroy(){disposed.push(node.id);}};}});
  try {panel.sync({id:'a'});expect(()=>panel.sync({id:'b'})).toThrow('mount failed');expect(panel.getNode()?.id).toBe('a');expect(host.querySelector('[data-workflow-detail-content]')?.textContent).toBe('a');expect(disposed).toEqual([]);}
  finally {panel.destroy();expect(disposed).toEqual(['a']);dom.window.close();}
});

it('keeps a newer keyed form when the staged mount re-enters selection', () => {
  const dom=new JSDOM('<div id="host"></div>');const host=dom.window.document.querySelector<HTMLElement>('#host')!;const disposed:string[]=[];let panel:ReturnType<typeof createWorkflowDetailPanel<{id:string}>>;
  panel=createWorkflowDetailPanel(host,{nodeKey:node=>node.id,mount(container,node){if(node.id==='b')panel.sync({id:'c'});container.textContent=node.id;return {update(){},destroy(){disposed.push(node.id);}};}});
  try {panel.sync({id:'a'});panel.sync({id:'b'});expect(panel.getNode()?.id).toBe('c');expect(host.querySelector('[data-workflow-detail-content]')?.textContent).toBe('c');expect(disposed).toEqual(['a','b']);}
  finally {panel.destroy();expect(disposed).toEqual(['a','b','c']);dom.window.close();}
});

it('reports a failed old-form cleanup while keeping the new keyed header and form consistent', () => {
  const dom=new JSDOM('<div id="host"></div>');const host=dom.window.document.querySelector<HTMLElement>('#host')!;
  const panel=createWorkflowDetailPanel<{id:string}>(host,{nodeKey:node=>node.id,headerLook:node=>({title:node.id}),mount(container,node){container.textContent=node.id;return {update(){},destroy(){if(node.id==='a')throw new Error('cleanup failed');}};}});
  try {panel.sync({id:'a'});expect(()=>panel.sync({id:'b'})).toThrow('cleanup failed');expect(panel.getNode()?.id).toBe('b');expect(host.querySelector('strong')?.textContent).toBe('b');expect(host.querySelector('[data-workflow-detail-content]')?.textContent).toBe('b');}
  finally {panel.destroy();dom.window.close();}
});

it('lets the current keyed form close and ignores close callbacks retained by older forms', () => {
  const dom=new JSDOM('<div id="host"></div>');const host=dom.window.document.querySelector<HTMLElement>('#host')!;const closes=new Map<string,()=>void>();const changes:string[]=[];
  const panel=createWorkflowDetailPanel<{id:string}>(host,{nodeKey:node=>node.id,onNodeChange:node=>changes.push(node?.id??'closed'),mount(_container,node,form){closes.set(node.id,form.close);return {update(){},destroy(){form.close();}};}});
  try {
    panel.sync({id:'a'});panel.sync({id:'b'});expect(panel.getNode()?.id).toBe('b');expect(changes).toEqual([]);
    closes.get('a')!();expect(panel.getNode()?.id).toBe('b');expect(changes).toEqual([]);
    closes.get('b')!();expect(panel.getNode()).toBeNull();expect(changes).toEqual(['closed']);
  } finally {panel.destroy();dom.window.close();}
});

it('proposes controlled closure without closing until host sync, including requests during mount', () => {
  const dom=new JSDOM('<div id="host"></div>');const host=dom.window.document.querySelector<HTMLElement>('#host')!;const changed=vi.fn();let close:()=>void=()=>{};
  const panel=createWorkflowDetailPanel<{id:string}>(host,{controlled:true,nodeKey:node=>node.id,onNodeChange:changed,mount(_container,_node,form){close=form.close;form.close();return {update(){},destroy(){}};}});
  try {panel.sync({id:'a'});expect(panel.getNode()?.id).toBe('a');expect(changed).toHaveBeenCalledTimes(1);expect(changed).toHaveBeenLastCalledWith(null);close();expect(changed).toHaveBeenCalledTimes(2);expect(panel.getNode()?.id).toBe('a');panel.sync(null);close();expect(changed).toHaveBeenCalledTimes(2);}
  finally {panel.destroy();dom.window.close();}
});

it('honors an uncontrolled close request made while the form is mounting', () => {
  const dom=new JSDOM('<div id="host"></div>');const host=dom.window.document.querySelector<HTMLElement>('#host')!;const destroyed=vi.fn();const changed=vi.fn();
  const panel=createWorkflowDetailPanel<{id:string}>(host,{onNodeChange:changed,mount(_container,_node,form){form.close();return {update(){},destroy:destroyed};}});
  try {panel.sync({id:'a'});expect(panel.getNode()).toBeNull();expect(destroyed).toHaveBeenCalledOnce();expect(changed).toHaveBeenCalledOnce();expect(changed).toHaveBeenCalledWith(null);}
  finally {panel.destroy();dom.window.close();}
});

it('does not emit a stale open notification when a form closes itself during mount', () => {
  const dom=new JSDOM('<div id="host"></div>');const host=dom.window.document.querySelector<HTMLElement>('#host')!;const changed=vi.fn();
  const panel=createWorkflowDetailPanel<{id:string}>(host,{onNodeChange:changed,mount(_container,_node,form){form.close();return {update(){},destroy(){}};}});
  try {panel.select({id:'a'});expect(panel.getNode()).toBeNull();expect(changed.mock.calls).toEqual([[null]]);}
  finally {panel.destroy();dom.window.close();}
});

it('allows wheel scrolling and browser zoom inside host-rendered detail content', () => {
  const dom=new JSDOM('<div id="host"></div>');const doc=dom.window.document;const host=doc.querySelector<HTMLElement>('#host')!;let bubbled=0;host.addEventListener('wheel',()=>bubbled++);
  const panel=createWorkflowDetailPanel(host,{mount(container){container.innerHTML='<div data-scroll>content</div>';return {update(){},destroy(){}};}});
  try {panel.select({id:'a'});const scroll=host.querySelector<HTMLElement>('[data-scroll]')!;for(const ctrlKey of [false,true]) {const event=new dom.window.WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:30,ctrlKey});scroll.dispatchEvent(event);expect(event.defaultPrevented).toBe(false);} expect(bubbled).toBe(0);}
  finally {panel.destroy();dom.window.close();}
});

it('wraps a long detail header while preserving its host-rendered form', () => {
  const dom=new JSDOM('<div id="host"></div>');const host=dom.window.document.querySelector<HTMLElement>('#host')!;
  const panel=createWorkflowDetailPanel(host,{headerLook:()=>({title:'alongunbrokenheadertitle',kindLabel:'alongunbrokenkind'}),mount(container){container.innerHTML='<input value="retained">';return {update(){},destroy(){}};}});
  try {panel.select({id:'a'});const root=host.querySelector<HTMLElement>('[data-workflow-detail-panel]')!;const title=root.querySelector<HTMLElement>('strong')!;
    expect(root.style.maxWidth).toBe('100%');expect(title.style.overflowWrap).toBe('anywhere');expect((root.querySelector('[data-workflow-detail-content] input') as HTMLInputElement).value).toBe('retained');
  } finally {panel.destroy();dom.window.close();}
});

it('keeps a reentrantly reopened form when its surface close hook opens another node', () => {
  const dom = new JSDOM('<div id="host"></div>'); const host = dom.window.document.querySelector<HTMLElement>('#host')!; const destroyed: string[] = []; let reopened = false;
  let panel!: ReturnType<typeof createWorkflowDetailPanel<string>>;
  panel = createWorkflowDetailPanel(host, { mount(container, node) { container.textContent = node; return { update(next) { container.textContent = next; }, destroy() { destroyed.push(node); } }; } }, { onVisibilityChange(open) { if (!open && !reopened) { reopened = true; panel.select('b'); } } });
  panel.select('a'); panel.select(null); expect(panel.getNode()).toBe('b'); expect(host.textContent).toContain('b'); expect(destroyed).toEqual(['a']); panel.destroy(); expect(destroyed).toEqual(['a', 'b']); dom.window.close();
});

it('focuses the first usable visible detail control and falls back to the panel', () => {
  const dom = new JSDOM('<div id="host"></div>'); const doc = dom.window.document; const host = doc.querySelector<HTMLElement>('#host')!;
  const panel = createWorkflowDetailPanel(host, { mount(container) { container.innerHTML = '<button style="visibility:hidden">Hidden</button><fieldset disabled><button tabindex="0">Disabled</button></fieldset><div inert><button>Inert</button></div><button id="visible">Visible</button>'; return { update() {}, destroy() {} }; } });
  try {
    panel.select('node'); for (const element of host.querySelectorAll<HTMLElement>('[data-workflow-detail-content] button')) element.getClientRects = () => [{ width: 20, height: 20 }] as unknown as DOMRectList;
    expect(panel.focusContent()).toBe(true); expect(doc.activeElement?.id).toBe('visible');
    host.querySelector<HTMLElement>('#visible')!.remove(); expect(panel.focusContent()).toBe(true); expect(doc.activeElement).toBe(host.querySelector('[data-workflow-detail-panel]'));
  } finally { panel.destroy(); dom.window.close(); }
});

it('does not override focus redirected by a host focus callback or reopen a closed panel', () => {
  const dom = new JSDOM('<div id="host"></div><button id="outside">Outside</button>'); const doc = dom.window.document; const host = doc.querySelector<HTMLElement>('#host')!; const outside = doc.querySelector<HTMLButtonElement>('#outside')!;
  const panel = createWorkflowDetailPanel(host, { mount(container) { container.innerHTML = '<button id="first">First</button><button id="second">Second</button>'; return { update() {}, destroy() {} }; } });
  try {
    panel.select('node'); const first = host.querySelector<HTMLButtonElement>('#first')!; const second = host.querySelector<HTMLButtonElement>('#second')!; first.getClientRects = second.getClientRects = () => [{ width: 20, height: 20 }] as unknown as DOMRectList;
    outside.focus(); first.addEventListener('focus', () => outside.focus(), { once: true }); expect(panel.focusContent()).toBe(false); expect(doc.activeElement).toBe(outside);
    first.addEventListener('focus', () => panel.select(null), { once: true }); expect(panel.focusContent()).toBe(false); expect(panel.getNode()).toBeNull();
  } finally { panel.destroy(); dom.window.close(); }
});

it('focuses the first usable control in composed open-shadow and slot order', () => {
  const dom = new JSDOM('<div id="host"></div>'); const doc = dom.window.document; const host = doc.querySelector<HTMLElement>('#host')!;
  const panel = createWorkflowDetailPanel(host, { mount(container) {
    const custom = doc.createElement('div'); custom.innerHTML = '<button id="slotted" slot="entry">Slotted</button><button id="unassigned" slot="other">Unassigned</button>';
    custom.attachShadow({ mode: 'open' }).innerHTML = '<button id="first">First</button><slot name="entry"></slot><button id="after">After</button>'; container.append(custom); return { update() {}, destroy() {} };
  } });
  try {
    panel.select('node'); const custom = host.querySelector('[data-workflow-detail-content] > div > div')!; const slotted = custom.querySelector<HTMLButtonElement>('#slotted')!; const shadow = custom.shadowRoot!;
    for (const element of [slotted, ...shadow.querySelectorAll<HTMLElement>('button')]) element.getClientRects = () => [{ width: 20, height: 20 }] as unknown as DOMRectList;
    expect(panel.focusContent()).toBe(true); expect(shadow.activeElement?.id).toBe('first');
  } finally { panel.destroy(); dom.window.close(); }
});
