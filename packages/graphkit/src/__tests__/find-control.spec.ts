// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowFind } from '../find-control.js';

afterEach(() => document.body.replaceChildren());
it('reveals the new active result after a query or graph update without undoing manual scrolling on unchanged updates', () => {
  const host = document.createElement('div'); document.body.append(host);
  const nodes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]; const onPick = vi.fn();
  const find = createWorkflowFind(host, { nodes, onPick }); find.setOpen(true);
  const input = host.querySelector<HTMLInputElement>('input')!; const list = host.querySelector<HTMLElement>('[role=listbox]')!;
  Object.defineProperties(list, { offsetHeight: { value: 100 }, clientHeight: { value: 100 }, clientTop: { value: 0 } });
  const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return (this === list ? { top: 0, bottom: 100, height: 100 } : { top: -50, bottom: -30, height: 20 }) as DOMRect;
  });
  list.scrollTop = 100; input.value = 'a'; input.dispatchEvent(new Event('input', { bubbles: true })); expect(list.scrollTop).toBe(50);
  list.scrollTop = 100; find.update({ nodes, onPick }); expect(list.scrollTop).toBe(100);
  find.update({ nodes: [{ id: 'ax' }], onPick }); expect(list.scrollTop).toBe(50);
  rect.mockRestore(); find.destroy();
});
it('reveals the active result by scrolling only its list', () => {
  const host = document.createElement('div'); document.body.append(host);
  const find = createWorkflowFind(host, { nodes: [{ id: 'a' }, { id: 'b' }], onPick: vi.fn() }); find.setOpen(true);
  const list = host.querySelector<HTMLElement>('[role=listbox]')!;
  const row = host.querySelectorAll<HTMLElement>('[role=option]')[1]!;
  Object.defineProperties(list, { offsetHeight: { value: 100 }, clientHeight: { value: 100 }, clientTop: { value: 0 } });
  vi.spyOn(list, 'getBoundingClientRect').mockReturnValue({ top: 0, bottom: 200, height: 200 } as DOMRect);
  vi.spyOn(row, 'getBoundingClientRect').mockReturnValue({ top: 220, bottom: 260 } as DOMRect);
  const scrollIntoView = vi.fn(); row.scrollIntoView = scrollIntoView;
  host.querySelector<HTMLInputElement>('input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  expect(list.scrollTop).toBe(30); expect(scrollIntoView).not.toHaveBeenCalled();
  find.destroy();
});
it('keeps pointed preview aligned with the active result through graph changes', () => {
  const host = document.createElement('div'); document.body.append(host);
  const first = vi.fn(); const second = vi.fn(); const onPick = vi.fn();
  const nodes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const find = createWorkflowFind(host, { nodes, onPreview: first, onPick }); find.setOpen(true);
  const input = host.querySelector<HTMLInputElement>('input')!;
  expect(first).not.toHaveBeenCalled();
  host.querySelectorAll<HTMLElement>('[role="option"]')[1]!.dispatchEvent(new Event('pointerenter'));
  expect(first).toHaveBeenLastCalledWith('b');
  find.update({ nodes: [nodes[2]!, nodes[1]!, nodes[0]!], onPreview: first, onPick });
  expect(first).toHaveBeenCalledTimes(1);
  find.update({ nodes: [nodes[2]!, nodes[0]!], onPreview: first, onPick });
  expect(first).toHaveBeenLastCalledWith('a');
  find.update({ nodes: [], onPreview: first, onPick }); expect(first).toHaveBeenLastCalledWith(null);
  find.update({ nodes: [nodes[2]!], onPreview: first, onPick }); expect(first).toHaveBeenLastCalledWith('c');
  find.update({ nodes: [nodes[0]!], onPreview: second, onPick });
  expect(first).toHaveBeenLastCalledWith(null); expect(second).toHaveBeenLastCalledWith('a');
  host.querySelector('[role="listbox"]')!.dispatchEvent(new Event('pointerleave'));
  find.update({ nodes: [nodes[1]!], onPreview: second, onPick }); expect(second).toHaveBeenLastCalledWith(null);
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); expect(second).toHaveBeenLastCalledWith('b');
  input.value = 'a'; input.dispatchEvent(new Event('input', { bubbles: true })); expect(second).toHaveBeenLastCalledWith(null);
  expect(onPick).not.toHaveBeenCalled(); expect(document.activeElement).toBe(input); find.destroy();
});
it('ranks all results, previews keyboard movement and focuses only on selection', () => {
  const before = document.createElement('button'); const host = document.createElement('div'); document.body.append(before, host); before.focus();
  const nodes = [{ id: 'other', text: 'alpha detail' }, { id: 'alpha', text: 'Start' }, { id: 'xalpha', text: 'Step' }, ...Array.from({ length: 15 }, (_, i) => ({ id: `alpha-${i}`, text: 'Step' }))];
  const onPreview = vi.fn(); const onPick = vi.fn();
  const find = createWorkflowFind(host, { nodes, text: node => node.text, onPreview, onPick }); find.setOpen(true);
  const input = host.querySelector<HTMLInputElement>('input')!; expect(document.activeElement).toBe(input);
  input.value = 'ALPHA'; input.dispatchEvent(new Event('input', { bubbles: true }));
  const rows = [...host.querySelectorAll<HTMLElement>('[role="option"]')]; expect(rows).toHaveLength(18);
  expect(rows[0]!.textContent).toContain('Start'); expect(rows.at(-1)!.textContent).toContain('alpha detail');
  expect(onPreview).not.toHaveBeenCalled();
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  expect(onPreview).toHaveBeenLastCalledWith('alpha-0'); expect(onPick).not.toHaveBeenCalled();
  expect(input.getAttribute('aria-activedescendant')).toBe(rows[1]!.id);
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  expect(onPick).toHaveBeenCalledWith(nodes[3]); expect(onPreview).toHaveBeenLastCalledWith(null); expect(document.activeElement).toBe(before);
  find.destroy();
});
it('updates results and locale, respects composition, and restores focus on Escape', () => {
  const before = document.createElement('button'); const host = document.createElement('div'); document.body.append(before, host); before.focus();
  const onPreview = vi.fn(); const onPick = vi.fn(); const node = { id: 'a', label: 'Alpha' };
  const find = createWorkflowFind(host, { nodes: [node], text: n => n.label, onPreview, onPick }); find.setOpen(true);
  const input = host.querySelector<HTMLInputElement>('input')!;
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true })); expect(onPick).not.toHaveBeenCalled();
  host.querySelector<HTMLElement>('[role="option"]')!.dispatchEvent(new Event('pointerenter')); expect(onPreview).toHaveBeenLastCalledWith('a');
  find.update({ nodes: [], text: n => n.label, onPreview, onPick, texts: { label: 'Tìm bước', noMatch: 'Không có kết quả' } });
  expect(onPreview).toHaveBeenLastCalledWith(null); expect(host.textContent).toContain('Không có kết quả'); expect(host.querySelector('label')?.textContent).toBe('Tìm bước');
  expect(input.hasAttribute('aria-activedescendant')).toBe(false);
  expect(input.getAttribute('aria-expanded')).toBe('false'); expect(host.querySelector<HTMLElement>('[role="listbox"]')?.hidden).toBe(true);
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); expect(document.activeElement).toBe(before);
  find.destroy();
});
it('offers a localizable close button and restores focus without choosing a node', () => {
  const before = document.createElement('button'); const host = document.createElement('div'); document.body.append(before, host); before.focus();
  const onPick = vi.fn(); const find = createWorkflowFind(host, { nodes: [{ id: 'a' }], onPick, texts: { close: 'Đóng tìm kiếm' } });
  find.setOpen(true);
  const input = host.querySelector<HTMLInputElement>('input')!;
  expect(input.getAttribute('aria-expanded')).toBe('true'); expect(input.autocomplete).toBe('off'); expect(input.spellcheck).toBe(false);
  const close = host.querySelector<HTMLButtonElement>('[data-find-close]')!;
  expect(close.getAttribute('aria-label')).toBe('Đóng tìm kiếm'); expect(close.title).toBe('Đóng tìm kiếm');
  close.focus(); close.click(); expect(document.activeElement).toBe(before); expect(input.getAttribute('aria-expanded')).toBe('false'); expect(onPick).not.toHaveBeenCalled();
  find.setOpen(true); close.focus(); close.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); expect(document.activeElement).toBe(before);
  find.destroy();
});
it('does not steal focus from a host that focuses the result, and clears preview on destroy', () => {
  const host = document.createElement('div'); const target = document.createElement('button'); document.body.append(host, target);
  const preview = vi.fn(); const find = createWorkflowFind(host, { nodes: [{ id: 'a' }], onPreview: preview, onPick: () => target.focus() });
  find.setOpen(true); host.querySelector<HTMLElement>('[role="option"]')!.dispatchEvent(new Event('pointerenter'));
  host.querySelector<HTMLElement>('[role="option"]')!.click(); expect(document.activeElement).toBe(target);
  find.setOpen(true); host.querySelector<HTMLElement>('[role="option"]')!.dispatchEvent(new Event('pointerenter')); find.destroy(); expect(preview).toHaveBeenLastCalledWith(null);
});

it.each(['close', 'query', 'new pick', 'destroy'] as const)('ignores a rejected stale async pick after %s', async action => {
  const host = document.createElement('div'); document.body.append(host);
  const failures: Array<(error: Error) => void> = []; const onPickError = vi.fn();
  const find = createWorkflowFind(host, { nodes: [{ id: 'a' }, { id: 'b' }], onPick: () => new Promise<void>((_resolve, reject) => failures.push(reject)), onPickError });
  find.setOpen(true); const input = host.querySelector<HTMLInputElement>('input')!; const enter = () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  enter();
  if (action === 'close') find.setOpen(false);
  if (action === 'query') { input.value = 'b'; input.dispatchEvent(new Event('input', { bubbles: true })); }
  if (action === 'new pick') enter();
  if (action === 'destroy') find.destroy();
  failures[0]!(new Error('stale')); await Promise.resolve(); await Promise.resolve();
  expect(onPickError).not.toHaveBeenCalled(); if (action !== 'destroy') find.destroy();
});
it('reports the error of the active async pick through the current callback', async () => {
  const host = document.createElement('div'); document.body.append(host); let reject!: (error: Error) => void; const onPickError = vi.fn();
  const find = createWorkflowFind(host, { nodes: [{ id: 'a' }], onPick: () => new Promise<void>((_resolve, fail) => { reject = fail; }), onPickError }); find.setOpen(true);
  host.querySelector<HTMLInputElement>('input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  const error = new Error('active'); reject(error); await Promise.resolve(); await Promise.resolve();
  expect(onPickError).toHaveBeenCalledWith(error); find.destroy();
});

it.each(['keyboard', 'pointer'] as const)('invalidates an async pick when the active result changes by %s', async method => {
  const host = document.createElement('div'); document.body.append(host);
  let finish!: () => void; let current!: () => boolean; const committed = vi.fn();
  const find = createWorkflowFind(host, { nodes: [{ id: 'a' }, { id: 'b' }], onPick() {}, onPickWithContext: async (_node, context) => {
    current = context.isCurrent; await new Promise<void>(resolve => { finish = resolve; }); if (context.isCurrent()) committed();
  } });
  try {
    find.setOpen(true); const input = host.querySelector<HTMLInputElement>('input')!;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); expect(current()).toBe(true);
    if (method === 'keyboard') input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    else host.querySelectorAll<HTMLElement>('[role="option"]')[1]!.dispatchEvent(new Event('pointerenter'));
    expect(current()).toBe(false); finish(); await Promise.resolve(); await Promise.resolve();
    expect(committed).not.toHaveBeenCalled(); expect(host.querySelector<HTMLElement>('[data-workflow-find]')!.hidden).toBe(false);
    expect(document.activeElement).toBe(input);
  } finally { find.destroy(); host.remove(); }
});

it.each(['open', 'closed'] as const)('restores prior focus on Escape in a %s shadow root while retaining async pick focus', async mode => {
  const outer = document.createElement('div'); document.body.append(outer); const shadow = outer.attachShadow({ mode });
  const before = document.createElement('button'); const selected = document.createElement('button'); const host = document.createElement('div'); shadow.append(before, selected, host);
  let resolve!: () => void; const find = createWorkflowFind(host, { nodes: [{ id: 'a' }], onPick: () => new Promise<void>(done => { resolve = done; }) });
  before.focus(); find.setOpen(true); const input = host.querySelector<HTMLInputElement>('input')!;
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); expect(shadow.activeElement).toBe(before);
  find.setOpen(true); input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); selected.focus(); resolve(); await Promise.resolve(); await Promise.resolve();
  expect(shadow.activeElement).toBe(selected); expect(host.querySelector<HTMLElement>('[data-workflow-find]')!.hidden).toBe(true); find.destroy();
});

it('does not override a focus move or reopen requested by a preview-clear callback', () => {
  const host = document.createElement('div'); const before = document.createElement('button'); const elsewhere = document.createElement('button'); document.body.append(before, host, elsewhere);
  let reopen = false; const find = createWorkflowFind(host, { nodes: [{ id: 'a' }], onPick() {}, onPreview(id) { if (id === null) { elsewhere.focus(); if (reopen) find.setOpen(true); } } });
  before.focus(); find.setOpen(true); host.querySelector<HTMLElement>('[role=option]')!.dispatchEvent(new Event('pointerenter')); find.setOpen(false); expect(document.activeElement).toBe(elsewhere);
  find.setOpen(true); host.querySelector<HTMLElement>('[role=option]')!.dispatchEvent(new Event('pointerenter')); reopen = true; find.setOpen(false);
  expect(host.querySelector<HTMLElement>('[data-workflow-find]')!.hidden).toBe(false); expect(document.activeElement).toBe(host.querySelector('input')); reopen = false; find.destroy();
});

it('reports find visibility for host toggle state without repeating unchanged requests', () => {
  const host = document.createElement('div'); document.body.append(host); const onOpenChange = vi.fn();
  const find = createWorkflowFind(host, { nodes: [{ id: 'a' }], onPick() {}, onOpenChange });
  expect(find.isOpen()).toBe(false); find.setOpen(true); find.setOpen(true); expect(find.isOpen()).toBe(true); expect(onOpenChange.mock.calls).toEqual([[true]]);
  host.querySelector<HTMLInputElement>('input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); expect(find.isOpen()).toBe(false); expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
  find.setOpen(true); host.querySelector<HTMLButtonElement>('[data-find-close]')!.click(); expect(onOpenChange.mock.calls).toEqual([[true], [false], [true], [false]]); find.destroy();
});

it('preserves reentrant host visibility decisions when notifying find changes', () => {
  const host = document.createElement('div'); document.body.append(host); const changes: boolean[] = []; let find: ReturnType<typeof createWorkflowFind<{ id: string }>>;
  find = createWorkflowFind<{ id: string }>(host, { nodes: [], onPick() {}, onOpenChange(open) { changes.push(open); if (open) find.setOpen(false); } });
  find.setOpen(true); expect(changes).toEqual([true, false]); expect(find.isOpen()).toBe(false); expect(host.querySelector<HTMLElement>('[data-workflow-find]')!.hidden).toBe(true); find.destroy();
});

it('mounts custom find options by identity, updates active state, and disposes removed rows', () => {
  const host = document.createElement('div'); document.body.append(host); const mounted: string[] = []; const updated: string[] = []; const disposed: string[] = []; const picked = vi.fn();
  const nodes = [{ id: 'a' }, { id: 'b' }]; const renderOption = (container: HTMLElement, context: { node: { id: string }; active: boolean }) => { mounted.push(context.node.id); container.textContent = `custom ${context.node.id}`; return { update(next: typeof context) { updated.push(`${next.node.id}:${next.active}`); }, dispose() { disposed.push(context.node.id); } }; };
  const find = createWorkflowFind(host, { nodes, onPick: picked, renderOption });
  try {
    find.setOpen(true); const input = host.querySelector<HTMLInputElement>('input')!; expect(host.querySelector('[role=option]')?.textContent).toBe('custom a');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); expect(updated).toContain('b:true'); expect(input.getAttribute('aria-activedescendant')).toBe(host.querySelectorAll('[role=option]')[1]?.id);
    find.update({ nodes: [nodes[1]!], onPick: picked, renderOption }); expect(mounted).toEqual(['a', 'b']); expect(disposed).toEqual(['a']);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); expect(picked).toHaveBeenCalledWith(nodes[1]); expect(disposed).toEqual(['a', 'b']);
  } finally { find.destroy(); }
});

it('disposes a stale custom find option and keeps a nested host update', () => {
  const host = document.createElement('div'); document.body.append(host); const disposed = vi.fn(); const picked = vi.fn(); let changed = false; let find: ReturnType<typeof createWorkflowFind<{ id: string }>>;
  const renderOption = (container: HTMLElement, context: { node: { id: string }; active: boolean }) => { container.textContent = context.node.id; if (!changed) { changed = true; find.update({ nodes: [{ id: 'b' }], onPick: picked, renderOption }); } return { update() {}, dispose: disposed }; };
  find = createWorkflowFind(host, { nodes: [{ id: 'a' }], onPick: picked, renderOption });
  try { find.setOpen(true); expect(host.querySelector('[role=option]')?.textContent).toBe('b'); expect(disposed).toHaveBeenCalledTimes(1); } finally { find.destroy(); }
  expect(disposed).toHaveBeenCalledTimes(2);
});

it('cleans all find option instances and clears preview when one disposal fails', () => {
  const host = document.createElement('div'); document.body.append(host); const preview = vi.fn(); const disposed: string[] = []; const error = new Error('dispose failed');
  const find = createWorkflowFind(host, { nodes: [{ id: 'a' }, { id: 'b' }], onPick() {}, onPreview: preview, renderOption(_container, context) { return { update() {}, dispose() { disposed.push(context.node.id); if (context.node.id === 'a') throw error; } }; } });
  find.setOpen(true); host.querySelector<HTMLElement>('[role=option]')!.dispatchEvent(new Event('pointerenter'));
  expect(() => find.destroy()).toThrow(); expect(disposed).toEqual(['a', 'b']); expect(preview).toHaveBeenLastCalledWith(null); expect(host.querySelector('[data-workflow-find]')).toBeNull();
});

it('clears find preview and restores focus even if option disposal fails on close', () => {
  const host = document.createElement('div'); const before = document.createElement('button'); document.body.append(before, host); const preview = vi.fn();
  const find = createWorkflowFind(host, { nodes: [{ id: 'a' }], onPick() {}, onPreview: preview, renderOption() { return { update() {}, dispose() { throw new Error('dispose failed'); } }; } });
  before.focus(); find.setOpen(true); host.querySelector<HTMLElement>('[role=option]')!.dispatchEvent(new Event('pointerenter'));
  expect(() => find.setOpen(false)).toThrow(); expect(preview).toHaveBeenLastCalledWith(null); expect(document.activeElement).toBe(before); expect(find.isOpen()).toBe(false); find.destroy();
});

it('shares Beehexa mouse and touch target styles for search controls and results', () => {
  const a=document.createElement('div'); const b=document.createElement('div'); document.body.append(a,b);
  const options={nodes:[{id:'a'}],onPick:() => {}};
  const first=createWorkflowFind(a,options); const second=createWorkflowFind(b,options);
  const styles=document.head.querySelectorAll<HTMLStyleElement>('[data-workflow-find-style]'); expect(styles).toHaveLength(1);
  expect(styles[0]!.textContent).toContain('--bh-size-target-minimum'); expect(styles[0]!.textContent).toContain('--bh-size-target-touch'); expect(styles[0]!.textContent).toContain('any-pointer:coarse');
  first.setOpen(true); const input=a.querySelector<HTMLInputElement>('input[type=search]')!; expect(input.getAttribute('role')).toBe('combobox'); expect(a.querySelector('[role=option]')).not.toBeNull();
  first.destroy(); expect(document.head.querySelectorAll('[data-workflow-find-style]')).toHaveLength(1);
  second.destroy(); expect(document.head.querySelectorAll('[data-workflow-find-style]')).toHaveLength(0); a.remove();b.remove();
});

it('keeps wheel input inside Find while leaving native result scrolling available', () => {
  const host=document.createElement('div');document.body.append(host);const canvasWheel=vi.fn();host.addEventListener('wheel',canvasWheel);
  const find=createWorkflowFind(host,{nodes:[{id:'a'}],onPick() {}});
  try {find.setOpen(true);const list=host.querySelector<HTMLElement>('[role=listbox]')!;const event=new WheelEvent('wheel',{deltaY:30,bubbles:true,cancelable:true});list.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);expect(canvasWheel).not.toHaveBeenCalled();
  } finally {find.destroy();host.remove();}
});

it('does not resurrect an async find pick when graph updates remove and re-add its result', async () => {
  const host = document.createElement('div'); document.body.append(host); let finish!: () => void; let current!: () => boolean; const committed = vi.fn();
  const node = { id: 'a' }; const onPick = () => {}; const onPickWithContext = async (_node: { id: string }, context: { isCurrent(): boolean }) => { current = context.isCurrent; await new Promise<void>(resolve => { finish = resolve; }); if (context.isCurrent()) committed(); };
  const find = createWorkflowFind(host, { nodes: [node], onPick, onPickWithContext });
  try {
    find.setOpen(true); host.querySelector<HTMLInputElement>('input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    find.update({ nodes: [{ ...node }], onPick, onPickWithContext }); expect(current()).toBe(true);
    find.update({ nodes: [{ id: 'b' }], onPick, onPickWithContext }); expect(current()).toBe(false);
    find.update({ nodes: [node], onPick, onPickWithContext }); expect(current()).toBe(false);
    finish(); await Promise.resolve(); await Promise.resolve(); expect(committed).not.toHaveBeenCalled(); expect(find.isOpen()).toBe(true);
  } finally { find.destroy(); host.remove(); }
});

it('invalidates a pending clicked result even when the active row stays unchanged', async () => {
  const host = document.createElement('div'); document.body.append(host); let finish!: () => void; let current!: () => boolean;
  const onPick = () => {}; const onPickWithContext = async (_node: { id: string }, context: { isCurrent(): boolean }) => { current = context.isCurrent; await new Promise<void>(resolve => { finish = resolve; }); };
  const a = { id: 'a' }, b = { id: 'b' }; const find = createWorkflowFind(host, { nodes: [a, b], onPick, onPickWithContext });
  try { find.setOpen(true); host.querySelectorAll<HTMLElement>('[role=option]')[1]!.click(); expect(current()).toBe(true);
    find.update({ nodes: [a], onPick, onPickWithContext }); find.update({ nodes: [a, b], onPick, onPickWithContext }); expect(current()).toBe(false);
    finish(); await Promise.resolve(); await Promise.resolve(); expect(find.isOpen()).toBe(true);
  } finally { find.destroy(); host.remove(); }
});
it('invalidates an asynchronous pick if its result becomes unavailable, including after it becomes available again', async () => {
  const host=document.createElement('div');document.body.append(host);let resolve!:()=>void;let current!:()=>boolean;const commit=vi.fn();
  const onPick=()=>{};const onPickWithContext=async (_node:{id:string},context:{isCurrent():boolean})=>{current=context.isCurrent;await new Promise<void>(done=>{resolve=done});if(context.isCurrent())commit();};
  const find=createWorkflowFind(host,{nodes:[{id:'a'}],onPick,onPickWithContext,isUnavailable:()=>false});find.setOpen(true);
  const input=host.querySelector<HTMLInputElement>('input[type=search]')!;input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));expect(current()).toBe(true);
  find.update({nodes:[{id:'a'}],onPick,onPickWithContext,isUnavailable:()=>true});expect(current()).toBe(false);
  find.update({nodes:[{id:'a'}],onPick,onPickWithContext,isUnavailable:()=>false});expect(current()).toBe(false);resolve();await Promise.resolve();await Promise.resolve();expect(commit).not.toHaveBeenCalled();expect(find.isOpen()).toBe(true);find.destroy();host.remove();
});
it('keeps an active pick through same-ID updates and discards stale unavailable results from reentrant callbacks', async () => {
  const host=document.createElement('div');document.body.append(host);let finish!:()=>void;let current!:()=>boolean;const onPick=()=>{};
  const onPickWithContext=async (_node:{id:string;label:string},context:{isCurrent():boolean})=>{current=context.isCurrent;await new Promise<void>(done=>{finish=done});return false;};
  const node={id:'a',label:'old'};const available={nodes:[node],onPick,onPickWithContext,isUnavailable:()=>false};const find=createWorkflowFind(host,available);find.setOpen(true);
  host.querySelector<HTMLInputElement>('input[type=search]')!.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
  find.update({...available,nodes:[{id:'a',label:'new'}]});expect(current()).toBe(true);
  let reentered=false;find.update({...available,isUnavailable:()=>{if(!reentered){reentered=true;find.update({...available,nodes:[{id:'a',label:'latest'}]});}return true;}});
  expect(current()).toBe(true);expect(host.querySelector('[role=option]')?.getAttribute('aria-disabled')).toBeNull();finish();await Promise.resolve();await Promise.resolve();expect(find.isOpen()).toBe(true);find.destroy();host.remove();
});

it.each(['destroy', 'close', 'replace'] as const)('does not pick a stale result when availability callback performs %s', action => {
  const host = document.createElement('div'); document.body.append(host); const onPick = vi.fn(); let armed = false;
  const initial = { id: 'same', value: 1 }; const replacement = { id: 'same', value: 2 };
  const options = { nodes: [initial], onPick, isUnavailable: () => { if (!armed) return false; armed = false; if (action === 'destroy') find.destroy(); else if (action === 'close') find.setOpen(false); else find.update({ nodes: [replacement], onPick }); return false; } };
  const find = createWorkflowFind(host, options); find.setOpen(true); const row = host.querySelector<HTMLElement>('[role=option]')!; armed = true; row.click();
  expect(onPick).not.toHaveBeenCalled(); if (action === 'replace') { host.querySelector<HTMLElement>('[role=option]')!.click(); expect(onPick).toHaveBeenCalledWith(replacement); } find.destroy();
});

it.each(['destroy', 'close', 'update'] as const)('stops stale search callbacks when text performs %s', action => {
  const host = document.createElement('div'); document.body.append(host); const calls: string[] = []; let armed = false;
  const options = { nodes: [{ id: 'a' }, { id: 'b' }], text: (node: { id: string }) => { if (armed) { calls.push(`text:${node.id}`); armed = false; if (action === 'destroy') find.destroy(); else if (action === 'close') find.setOpen(false); else find.update({ nodes: [{ id: 'c' }], onPick() {} }); } return 'foo'; }, detail: (node: { id: string }) => { if (!armed && calls.length) calls.push(`detail:${node.id}`); return ''; }, onPick() {} };
  const find = createWorkflowFind(host, options); find.setOpen(true); armed = true; const input = host.querySelector<HTMLInputElement>('input')!; input.value = 'foo'; input.dispatchEvent(new Event('input'));
  expect(calls).toEqual(['text:a']); find.destroy();
});

it('disposes a renderer returned after its factory destroys Find without running later callbacks', () => {
  const host = document.createElement('div'); document.body.append(host); const dispose = vi.fn(); const detail = vi.fn(); let armed = false;
  const find = createWorkflowFind(host, { nodes: [{ id: 'a' }], renderOption: () => { if (armed) find.destroy(); return { update() {}, dispose }; }, detail, onPick() {} });
  armed = true; find.setOpen(true); expect(dispose).toHaveBeenCalledOnce(); expect(detail).not.toHaveBeenCalled(); find.destroy();
});

it('does not call row detail after text closes the control during rendering', () => {
  const host = document.createElement('div'); document.body.append(host); const detail = vi.fn(); let armed = false;
  const find = createWorkflowFind(host, { nodes: [{ id: 'a' }], text: () => { if (armed) find.setOpen(false); return 'name'; }, detail, onPick() {} });
  armed = true; find.setOpen(true); expect(detail).not.toHaveBeenCalled(); expect(find.isOpen()).toBe(false); find.destroy();
});

it('does not render later rows after availability callback closes Find', () => {
  const host = document.createElement('div'); document.body.append(host); const calls: string[] = []; let armed = false;
  const find = createWorkflowFind(host, { nodes: [{ id: 'a' }, { id: 'b' }], text: node => { calls.push(node.id); return node.id; }, isUnavailable: () => { if (armed) find.setOpen(false); return false; }, onPick() {} });
  armed = true; find.setOpen(true); expect(calls).toEqual(['a']); find.destroy();
});

it('cleans options, clears preview and restores focus when the close callback throws', () => {
  const host = document.createElement('div'); const before = document.createElement('button'); document.body.append(before, host); before.focus();
  const failure = new Error('close failed'); const preview = vi.fn(); const dispose = vi.fn();
  const find = createWorkflowFind(host, { nodes: [{ id: 'a' }], onPick() {}, onPreview: preview, onOpenChange(open) { if (!open) throw failure; }, renderOption() { return { update() {}, dispose }; } });
  try {
    find.setOpen(true); host.querySelector<HTMLElement>('[role="option"]')!.dispatchEvent(new Event('pointerenter'));
    expect(preview).toHaveBeenLastCalledWith('a');
    expect(() => find.setOpen(false)).toThrow(failure);
    expect(dispose).toHaveBeenCalledOnce(); expect(preview).toHaveBeenLastCalledWith(null); expect(document.activeElement).toBe(before); expect(find.isOpen()).toBe(false);
  } finally { find.destroy(); before.remove(); host.remove(); }
});

it('reports both close and option cleanup failures, including undefined', () => {
  const host = document.createElement('div'); document.body.append(host); const disposeFailure = new Error('dispose failed'); const preview = vi.fn();
  const find = createWorkflowFind(host, { nodes: [{ id: 'a' }], onPick() {}, onPreview: preview, onOpenChange(open) { if (!open) throw undefined; }, renderOption() { return { update() {}, dispose() { throw disposeFailure; } }; } });
  try {
    find.setOpen(true); host.querySelector<HTMLElement>('[role="option"]')!.dispatchEvent(new Event('pointerenter'));
    let failure: unknown; try { find.setOpen(false); } catch (error) { failure = error; }
    expect(failure).toBeInstanceOf(AggregateError); expect((failure as AggregateError).errors[0]).toBeUndefined(); expect((failure as AggregateError).errors[1]).toBeInstanceOf(AggregateError); expect(preview).toHaveBeenLastCalledWith(null);
  } finally { find.destroy(); host.remove(); }
});

it('preserves a reentrant reopen even when the preceding close callback throws', () => {
  const host = document.createElement('div'); document.body.append(host); const error = new Error('close failed'); let find: ReturnType<typeof createWorkflowFind<{ id: string }>>;
  find = createWorkflowFind(host, { nodes: [{ id: 'a' }], onPick() {}, onOpenChange(open) { if (!open) { find.setOpen(true); throw error; } } });
  try { find.setOpen(true); expect(() => find.setOpen(false)).toThrow(error); expect(find.isOpen()).toBe(true); expect(host.querySelector('[role="option"]')).not.toBeNull(); }
  finally { expect(() => find.destroy()).toThrow(error); host.remove(); }
});

it('waits for a pick thenable read once with its original receiver', async () => {
  const host = document.createElement('div'); document.body.append(host); let reads = 0; let finish!: (value: boolean) => void; let receiver: unknown;
  const thenable = Object.defineProperty({}, 'then', { get() { reads++; return reads === 1 ? function (this: unknown, resolve: (value: boolean) => void) { receiver = this; finish = resolve; } : undefined; } });
  const find = createWorkflowFind(host, { nodes: [{ id: 'a' }], onPick: (() => thenable) as never });
  try {
    find.setOpen(true); host.querySelector<HTMLInputElement>('input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
    expect(find.isOpen()).toBe(true); expect(receiver).toBe(thenable); expect(reads).toBe(1);
    finish(false); await Promise.resolve(); await Promise.resolve(); expect(find.isOpen()).toBe(true);
  } finally { find.destroy(); host.remove(); }
});
it.each([false, true])('reports a throwing then getter only while the pick is current (closed: %s)', async closed => {
  const host = document.createElement('div'); document.body.append(host); const error = new Error('then getter'); const onPickError = vi.fn(); const report = vi.fn((event: ErrorEvent) => event.preventDefault()); window.addEventListener('error', report);
  const thenable = Object.defineProperty({}, 'then', { get() { if (closed) find.setOpen(false); throw error; } });
  const find = createWorkflowFind(host, { nodes: [{ id: 'a' }], onPick: (() => thenable) as never, onPickError });
  try {
    find.setOpen(true); host.querySelector<HTMLInputElement>('input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(onPickError).not.toHaveBeenCalled(); await Promise.resolve(); await Promise.resolve();
    if (closed) expect(onPickError).not.toHaveBeenCalled(); else expect(onPickError).toHaveBeenCalledWith(error);
    expect(report).not.toHaveBeenCalled();
  } finally { find.destroy(); host.remove(); window.removeEventListener('error', report); }
});

it('ignores a thenable rejection after reentrant closure without invoking it synchronously', async () => {
  const host = document.createElement('div'); document.body.append(host); const onPickError = vi.fn(); let called = false;
  const thenable = { then(_resolve: unknown, reject: (error: unknown) => void) { called = true; find.setOpen(false); reject(new Error('stale')); } };
  const find = createWorkflowFind(host, { nodes: [{ id: 'a' }], onPick: (() => thenable) as never, onPickError });
  try {
    find.setOpen(true); host.querySelector<HTMLInputElement>('input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(called).toBe(false); await vi.waitFor(() => expect(called).toBe(true)); await Promise.resolve();
    expect(find.isOpen()).toBe(false); expect(onPickError).not.toHaveBeenCalled();
  } finally { find.destroy(); host.remove(); }
});

it.each([
  ['an object with Promise.prototype', () => Object.create(Promise.prototype)],
  ['a proxy around a Promise', () => new Proxy(Promise.resolve(), {})],
  ['a Promise proxy whose prototype cannot be read', () => new Proxy(Promise.resolve(), { getPrototypeOf() { throw new Error('opaque'); } })],
])('reports an invalid Promise receiver for %s asynchronously', async (_name, makeResult) => {
  const host = document.createElement('div'); document.body.append(host); const onPickError = vi.fn();
  const find = createWorkflowFind(host, { nodes: [{ id: 'a' }], onPick: (() => makeResult()) as never, onPickError });
  try {
    find.setOpen(true); host.querySelector<HTMLInputElement>('input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(onPickError).not.toHaveBeenCalled(); await vi.waitFor(() => expect(onPickError).toHaveBeenCalledOnce());
    expect(onPickError.mock.calls[0][0]).toBeInstanceOf(TypeError); expect(find.isOpen()).toBe(true);
  } finally { find.destroy(); host.remove(); }
});


it('leaves modified and previously handled shortcuts to the search input and host', () => {
  const host = document.createElement('div'); document.body.append(host); const picked = vi.fn(); const preview = vi.fn(); const bubbled = vi.fn();
  const find = createWorkflowFind(host, {nodes:[{id:'a'},{id:'b'}],onPick:picked,onPreview:preview}); find.setOpen(true);
  const input = host.querySelector<HTMLInputElement>('input')!; host.addEventListener('keydown', bubbled);
  try {
    for (const modifiers of [{ctrlKey:true},{metaKey:true},{altKey:true},{shiftKey:true}]) for (const key of ['Enter','Escape','ArrowDown']) {
      const event = new KeyboardEvent('keydown', {key, ...modifiers, bubbles:true, cancelable:true}); input.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false); expect(find.isOpen()).toBe(true);
    }
    const handled = new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}); handled.preventDefault(); input.dispatchEvent(handled);
    expect(find.isOpen()).toBe(true); expect(picked).not.toHaveBeenCalled(); expect(preview).not.toHaveBeenCalled(); expect(bubbled).toHaveBeenCalledTimes(13);
  } finally {find.destroy();}
});

it('keeps the active custom result mounted when pointer enters it again', () => {
  const host = document.createElement('div'); document.body.append(host); const onPick = vi.fn(); const update = vi.fn();
  const find = createWorkflowFind(host, { nodes: [{ id: 'a' }, { id: 'b' }], onPick, renderOption(container, context) { container.textContent = context.node.id; return { update, dispose() {} }; } });
  try {
    find.setOpen(true); host.querySelectorAll<HTMLElement>('[role="option"]')[1]!.dispatchEvent(new Event('pointerenter'));
    const active = host.querySelectorAll<HTMLElement>('[role="option"]')[1]!; const updates = update.mock.calls.length;
    active.dispatchEvent(new Event('pointerenter')); expect(host.querySelectorAll('[role="option"]')[1]).toBe(active); expect(update).toHaveBeenCalledTimes(updates);
    active.click(); expect(onPick).toHaveBeenCalledOnce(); expect(onPick).toHaveBeenCalledWith({ id: 'b' });
  } finally { find.destroy(); host.remove(); }
});

it('moves active selection between actual result rows when option content has nested roles', () => {
  const host=document.createElement('div'); document.body.append(host);
  const find=createWorkflowFind(host,{nodes:[{id:'a'},{id:'b'},{id:'c'}],onPick(){},renderOption(container,context){ const nested=document.createElement('span'); nested.setAttribute('role','option'); nested.textContent=context.node.id; container.append(nested); return {update(){},dispose(){}}; }});
  try {
    find.setOpen(true);
    const input=host.querySelector<HTMLInputElement>('input')!;
    const rows=[...host.querySelector<HTMLElement>('[role=listbox]')!.children];
    input.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));
    const current=[...host.querySelector<HTMLElement>('[role=listbox]')!.children];
    expect(current.map(row=>row.getAttribute('aria-selected'))).toEqual(['false','true','false']);
    expect(input.getAttribute('aria-activedescendant')).toBe(current[1]!.id);
    expect(rows).toHaveLength(3);
  } finally {find.destroy();}
});

it('can retry preview after a host preview callback throws', () => {
  const host=document.createElement('div'); document.body.append(host);
  let calls=0; const failure=new Error('preview failed');
  const find=createWorkflowFind(host,{nodes:[{id:'a'}],onPick(){},onPreview(id){if(id==='a' && ++calls===1) throw failure;}});
  const swallow=(event:ErrorEvent)=>{ if(event.error===failure) event.preventDefault(); };
  window.addEventListener('error',swallow);
  try {
    find.setOpen(true); const row=host.querySelector<HTMLElement>('[role=option]')!;
    row.dispatchEvent(new Event('pointerenter')); row.dispatchEvent(new Event('pointerenter'));
    expect(calls).toBe(2);
  } finally {window.removeEventListener('error',swallow);find.destroy();}
});

it('keeps a newer reentrant preview if an older preview callback throws', () => {
  const host=document.createElement('div'); document.body.append(host);
  const calls:(string|null)[]=[]; const failure=new Error('older preview failed');
  const find=createWorkflowFind(host,{nodes:[{id:'a'},{id:'b'}],onPick(){},onPreview(id){calls.push(id);if(id==='a'){host.querySelectorAll<HTMLElement>('[role=option]')[1]!.dispatchEvent(new Event('pointerenter'));throw failure;}}});
  const swallow=(event:ErrorEvent)=>{if(event.error===failure)event.preventDefault();};window.addEventListener('error',swallow);
  try {find.setOpen(true);const rows=host.querySelectorAll<HTMLElement>('[role=option]');rows[0]!.dispatchEvent(new Event('pointerenter'));rows[1]!.dispatchEvent(new Event('pointerenter'));expect(calls).toEqual(['a','b']);}
  finally {window.removeEventListener('error',swallow);find.destroy();}
});

it('retries after a preview-clear callback fails on close', () => {
  const host=document.createElement('div'); document.body.append(host); const calls:(string|null)[]=[]; let fail=true;
  const find=createWorkflowFind(host,{nodes:[{id:'a'}],onPick(){},onPreview(id){calls.push(id);if(id===null&&fail){fail=false;throw new Error('clear failed');}}});
  try {find.setOpen(true);host.querySelector<HTMLElement>('[role=option]')!.dispatchEvent(new Event('pointerenter'));expect(()=>find.setOpen(false)).toThrow('clear failed');find.setOpen(true);host.querySelector<HTMLElement>('[role=option]')!.dispatchEvent(new Event('pointerenter'));expect(calls).toEqual(['a',null,'a']);}
  finally {find.destroy();}
});
