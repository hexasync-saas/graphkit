// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { mountWorkflowViewerActions } from '../viewer-actions.js';

it('adds only supplied actions to existing controls, preserves focus and accepts runtime localization', async () => {
  const host=document.createElement('div'); document.body.append(host); const existing=document.createElement('button'); existing.textContent='Existing'; host.append(existing);
  const reset=vi.fn(); const relayout=vi.fn(); const fullscreen=vi.fn();
  const actions=mountWorkflowViewerActions(host,{resetView:reset,relayout,fullscreen});
  const get=(id:string)=>host.querySelector<HTMLButtonElement>(`[data-workflow-viewer-action="${id}"]`)!;
  expect(host.querySelectorAll('button')).toHaveLength(4); expect(get('exportPng')).toBeNull();
  actions.setLayoutPending(true); expect(get('resetView').disabled).toBe(true); expect(get('relayout').disabled).toBe(true);
  actions.setLayoutPending(false); get('resetView').click(); get('relayout').click(); expect(reset).toHaveBeenCalledTimes(1); expect(relayout).toHaveBeenCalledTimes(1);
  const toggle=get('fullscreen'); toggle.focus(); toggle.click(); expect(fullscreen).toHaveBeenCalledWith(true);
  actions.setFullscreen(true); actions.setTexts({exitFullscreen:'Thoát toàn màn hình'});
  expect(toggle.getAttribute('aria-label')).toBe('Thoát toàn màn hình'); expect(toggle.getAttribute('aria-pressed')).toBe('true'); expect(document.activeElement).toBe(toggle);
  await Promise.resolve(); actions.destroy(); expect(host.contains(existing)).toBe(true); expect(host.querySelectorAll('button')).toHaveLength(1); host.remove();
});

it('reports export failures and prevents duplicate actions while pending without fabricating success', async () => {
  const host=document.createElement('div'); document.body.append(host); let reject!: (error:Error)=>void;
  const exportPng=vi.fn(()=>new Promise<void>((_,fail)=>{reject=fail;})); const onError=vi.fn();
  const actions=mountWorkflowViewerActions(host,{exportPng,onError,texts:{failed:action=>`Lỗi ${action}`}});
  const button=host.querySelector('button')!; button.click(); button.click();
  expect(exportPng).toHaveBeenCalledTimes(1); expect(button.disabled).toBe(true); expect(button.getAttribute('aria-busy')).toBe('true');
  const error=new Error('raster failed'); reject(error); await new Promise(resolve=>setTimeout(resolve,0));
  expect(onError).toHaveBeenCalledWith(error,'exportPng'); expect(host.querySelector('[role=alert]')?.textContent).toBe('Lỗi Export PNG'); expect(button.disabled).toBe(false);
  actions.destroy(); host.remove();
});

it('uses replaceable host buttons and ignores completion after destroy', async () => {
  const host=document.createElement('div'); document.body.append(host); let reject!: (error:Error)=>void;
  const onError=vi.fn(); const button=document.createElement('button'); button.innerHTML='<span>Icon</span>';
  const actions=mountWorkflowViewerActions(host,{exportPng:()=>new Promise<void>((_,fail)=>{reject=fail;}),onError,createButton:()=>button});
  expect(button.innerHTML).toBe('<span>Icon</span>'); button.click(); actions.destroy(); reject(new Error('late')); await new Promise(resolve=>setTimeout(resolve,0));
  expect(onError).not.toHaveBeenCalled(); expect(host.childElementCount).toBe(0); host.remove();
});

it('mounts a dock extension once, updates state and disposes on replacement', () => {
  const canvas = document.createElement('div'); canvas.className = 'graphkit-canvas'; canvas.tabIndex = 0; const host = document.createElement('div'); canvas.append(host); document.body.append(canvas);
  const updates = vi.fn(); const dispose = vi.fn(); const factory = vi.fn((slot: HTMLElement) => { const button = document.createElement('button'); button.textContent = 'Custom'; slot.append(button); return { update: updates, dispose }; });
  const actions = mountWorkflowViewerActions(host, { resetView() {}, dockRenderer: factory });
  const button = host.querySelector<HTMLButtonElement>('[data-workflow-dock-extension] button')!; button.focus(); actions.setLayoutPending(true); expect(updates).toHaveBeenLastCalledWith({ fullscreenActive: false, layoutPending: true }); expect(document.activeElement).toBe(button); expect(factory).toHaveBeenCalledOnce();
  actions.setDockRenderer(null); expect(dispose).toHaveBeenCalledOnce(); expect(document.activeElement).toBe(canvas); actions.destroy(); canvas.remove();
});

it('mounts custom control slots beside their anchors and hides them with the shared policy', () => {
  const canvas = document.createElement('div'); canvas.className = 'graphkit-canvas'; canvas.tabIndex = 0;
  const host = document.createElement('div'); canvas.append(host); document.body.append(canvas);
  const zoomIn = document.createElement('button'), zoomOut = document.createElement('button'), fitView = document.createElement('button'), interactive = document.createElement('button');
  host.append(zoomIn, zoomOut, fitView, interactive); const dispose = vi.fn();
  const actions = mountWorkflowViewerActions(host, { controlSlotAnchors: { top: zoomIn, zoomIn, zoomOut, fitView, interactive }, dockRenderer(_slot, _context, slots) {
    for (const name of ['top', 'zoomIn', 'zoomOut', 'fitView', 'interactive'] as const) { const button = document.createElement('button'); button.textContent = name; slots![name].append(button); }
    return { update() {}, dispose };
  } });
  try {
    expect([...host.children].slice(0, 9).map(element => element.getAttribute('data-workflow-dock-control-slot') ?? (element === zoomIn ? 'zoomIn-button' : element === zoomOut ? 'zoomOut-button' : element === fitView ? 'fitView-button' : 'interactive-button'))).toEqual(['top', 'zoomIn', 'zoomIn-button', 'zoomOut', 'zoomOut-button', 'fitView', 'fitView-button', 'interactive', 'interactive-button']);
    const customZoom = host.querySelector<HTMLButtonElement>('[data-workflow-dock-control-slot=zoomIn] button')!; customZoom.focus();
    actions.setControlSlotVisibility({ showZoom: false, showFitView: true, showInteractive: true });
    expect(customZoom.parentElement?.style.display).toBe('none'); expect(document.activeElement).toBe(canvas);
    expect(host.querySelector<HTMLElement>('[data-workflow-dock-control-slot=top]')!.style.display).toBe('contents');
    actions.setControlSlotVisibility({ showZoom: true, showFitView: false, showInteractive: false });
    expect(customZoom.parentElement?.style.display).toBe('contents'); expect(host.querySelector<HTMLElement>('[data-workflow-dock-control-slot=fitView]')!.style.display).toBe('none');
    actions.setDockRenderer(null); expect(dispose).toHaveBeenCalledOnce(); expect(host.querySelector('[data-workflow-dock-control-slot]')).toBeNull();
  } finally { actions.destroy(); canvas.remove(); }
});

it('disposes stale detached control slots if the host replaces the renderer reentrantly', () => {
  const host = document.createElement('div'); document.body.append(host); const anchor = document.createElement('button'); host.append(anchor);
  const disposeStale = vi.fn(); const disposeCurrent = vi.fn();
  const actions = mountWorkflowViewerActions(host, { controlSlotAnchors: { top: anchor, zoomIn: anchor, zoomOut: anchor, fitView: anchor, interactive: anchor } });
  try {
    actions.setDockRenderer((_slot, _context, slots) => { slots!.zoomIn.textContent = 'stale'; actions.setDockRenderer((_current, _state, next) => { next!.zoomIn.textContent = 'current'; return { update() {}, dispose: disposeCurrent }; }); return { update() {}, dispose: disposeStale }; });
    expect(host.querySelector('[data-workflow-dock-control-slot=zoomIn]')?.textContent).toBe('current'); expect(disposeStale).toHaveBeenCalledOnce();
  } finally { actions.destroy(); expect(disposeCurrent).toHaveBeenCalledOnce(); host.remove(); }
});

it('applies initial control slot visibility before connecting custom content', () => {
  const host = document.createElement('div'); document.body.append(host); const anchor = document.createElement('button'); host.append(anchor);
  let observed = ''; const tag = `dock-slot-probe-${Math.random().toString(36).slice(2)}`;
  customElements.define(tag, class extends HTMLElement { connectedCallback() { observed = this.parentElement!.style.display; } });
  const actions = mountWorkflowViewerActions(host, { controlSlotAnchors: { top: anchor, zoomIn: anchor, zoomOut: anchor, fitView: anchor, interactive: anchor }, controlSlotVisibility: { showZoom: false, showFitView: true, showInteractive: true }, dockRenderer(_slot, _context, slots) { slots!.zoomIn.append(document.createElement(tag)); return { update() {}, dispose() {} }; } });
  try { expect(observed).toBe('none'); } finally { actions.destroy(); host.remove(); }
});

it('keeps the latest renderer when connecting a control slot reenters mounting', () => {
  const host = document.createElement('div'); document.body.append(host); const anchor = document.createElement('button'); host.append(anchor);
  const actions = mountWorkflowViewerActions(host, { controlSlotAnchors: { top: anchor, zoomIn: anchor, zoomOut: anchor, fitView: anchor, interactive: anchor } });
  const stale = vi.fn(); const current = vi.fn(); const tag = `dock-reentry-${Math.random().toString(36).slice(2)}`;
  customElements.define(tag, class extends HTMLElement { connectedCallback() { actions.setDockRenderer((_slot, _context, slots) => { slots!.zoomIn.textContent = 'current'; return { update() {}, dispose: current }; }); } });
  try {
    actions.setDockRenderer((_slot, _context, slots) => { slots!.top.append(document.createElement(tag)); return { update() {}, dispose: stale }; });
    expect(host.querySelectorAll('[data-workflow-dock-control-slot=zoomIn]')).toHaveLength(1); expect(host.querySelector('[data-workflow-dock-control-slot=zoomIn]')?.textContent).toBe('current'); expect(stale).toHaveBeenCalledOnce();
  } finally { actions.destroy(); expect(current).toHaveBeenCalledOnce(); host.remove(); }
});

it('keeps the newest dock extension when a renderer mounts reentrantly', () => {
  const host = document.createElement('div'); document.body.append(host); const disposeStale = vi.fn(); const disposeCurrent = vi.fn(); const actions = mountWorkflowViewerActions(host, {});
  actions.setDockRenderer(slot => { actions.setDockRenderer(current => { current.textContent = 'Current'; return { update() {}, dispose: disposeCurrent }; }); slot.textContent = 'Stale'; return { update() {}, dispose: disposeStale }; });
  expect(host.querySelector('[data-workflow-dock-extension]')?.textContent).toBe('Current'); expect(disposeStale).toHaveBeenCalledOnce(); actions.destroy(); expect(disposeCurrent).toHaveBeenCalledOnce(); host.remove();
});

it('removes the dock and built-in controls even when host disposal throws', () => {
  const host = document.createElement('div'); document.body.append(host); const error = new Error('dock cleanup failed');
  const actions = mountWorkflowViewerActions(host, { resetView() {}, dockRenderer(slot) { slot.textContent = 'Custom'; return { update() {}, dispose() { throw error; } }; } });
  expect(() => actions.destroy()).toThrow(error); expect(host.querySelector('[data-workflow-dock-extension]')).toBeNull(); expect(host.querySelector('[data-workflow-viewer-action]')).toBeNull(); host.remove();
});

it('shares Beehexa target and focus styles without replacing host button content or styles', () => {
  const a=document.createElement('div');const b=document.createElement('div');document.body.append(a,b);
  const custom=(_action:unknown, doc:Document) => {const button=doc.createElement('button');button.textContent='Custom';button.style.color='purple';return button;};
  const first=mountWorkflowViewerActions(a,{resetView(){},createButton:custom});const second=mountWorkflowViewerActions(b,{resetView(){}});
  const styles=document.head.querySelectorAll<HTMLStyleElement>('[data-workflow-viewer-style]'); expect(styles).toHaveLength(1);
  expect(styles[0]!.textContent).toContain('--bh-size-target-minimum');expect(styles[0]!.textContent).toContain('--bh-size-target-touch');expect(styles[0]!.textContent).toContain(':focus-visible');
  expect(first.getButton('resetView')?.textContent).toBe('Custom');expect(first.getButton('resetView')?.style.color).toBe('purple');
  first.destroy();expect(document.head.querySelectorAll('[data-workflow-viewer-style]')).toHaveLength(1);
  second.destroy();expect(document.head.querySelectorAll('[data-workflow-viewer-style]')).toHaveLength(0);a.remove();b.remove();
});

it('clears busy and reports renderer update errors without invoking the action', async () => {
  const host=document.createElement('div');document.body.append(host);const failure=new Error('renderer update');let fail=false;
  const reset=vi.fn();const onError=vi.fn();const actions=mountWorkflowViewerActions(host,{resetView:reset,onError,dockRenderer:()=>({update(){if(fail)throw failure;},dispose(){}})});
  try {
    const button=actions.getButton('resetView')!;fail=true;button.click();await Promise.resolve();
    expect(reset).not.toHaveBeenCalled();expect(button.disabled).toBe(false);expect(button.hasAttribute('aria-busy')).toBe(false);
    expect(onError).toHaveBeenCalledOnce();expect(onError.mock.calls[0]![0]).toBeInstanceOf(AggregateError);
    fail=false;button.click();await Promise.resolve();await Promise.resolve();expect(reset).toHaveBeenCalledOnce();expect(button.disabled).toBe(false);
  } finally {actions.destroy();host.remove();}
});
it('does not invoke an action when a renderer update destroys its controller', async () => {
  const host=document.createElement('div');document.body.append(host);const reset=vi.fn();let destroy=false;
  let actions:ReturnType<typeof mountWorkflowViewerActions>;
  actions=mountWorkflowViewerActions(host,{resetView:reset,dockRenderer:()=>({update(){if(destroy)actions.destroy();},dispose(){}})});
  try {destroy=true;actions.getButton('resetView')!.click();await Promise.resolve();expect(reset).not.toHaveBeenCalled();expect(host.querySelector('button')).toBeNull();}
  finally {actions.destroy();host.remove();}
});
