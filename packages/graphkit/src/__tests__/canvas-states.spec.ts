// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWorkflowCanvasStatus, type WorkflowCanvasStatus } from '../canvas-states.js';

const base: WorkflowCanvasStatus = { loading: false, nodeCount: 0, layoutPending: false, firstLayoutComplete: false, layoutFailure: null };
afterEach(() => { vi.useRealTimers(); document.body.replaceChildren(); });
function fixture(initial: WorkflowCanvasStatus = base, options: Partial<Parameters<typeof createWorkflowCanvasStatus>[2]> = {}) {
  const host = document.createElement('div'); document.body.append(host); const onRetry = options.onRetry ?? vi.fn(); const onError = options.onError ?? vi.fn();
  const control = createWorkflowCanvasStatus(host, initial, { onRetry, onError, ...options }); return { host, control, onRetry, onError };
}
describe('host-owned canvas states', () => {
  it('keeps retry identity and focus across async rendering and transfers focus when its alert closes', async () => {
    const canvas = document.createElement('div'); canvas.className = 'graphkit-canvas'; canvas.tabIndex = 0;
    const host = document.createElement('div'); canvas.append(host); document.body.append(canvas);
    let finish!: () => void; const onRetry = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    const failed = { ...base, nodeCount: 2, layoutFailure: 'fallback' as const };
    const control = createWorkflowCanvasStatus(host, failed, { onRetry, onError() {} });
    const button = host.querySelector<HTMLButtonElement>('[role=alert] button')!; button.focus(); button.click();
    expect(host.querySelector('[role=alert] button')).toBe(button); expect(button.disabled).toBe(true); expect(document.activeElement).toBe(button);
    control.setTexts({ retry: 'Thử lại' }); expect(host.querySelector('[role=alert] button')).toBe(button); expect(document.activeElement).toBe(button);
    finish(); await Promise.resolve(); expect(button.disabled).toBe(false); expect(document.activeElement).toBe(button);
    control.update({ ...failed, layoutFailure: null }); expect(document.activeElement).toBe(canvas);
    control.update(failed); button.focus(); control.destroy(); expect(document.activeElement).toBe(canvas); canvas.remove();
  });
  it('does not reclaim focus after the user moves elsewhere while retrying', async () => {
    let finish!: () => void; const other = document.createElement('button'); document.body.append(other);
    const { host, control } = fixture({ ...base, nodeCount: 1, layoutFailure: 'error' }, { onRetry: () => new Promise<void>(resolve => { finish = resolve; }) });
    const button = host.querySelector<HTMLButtonElement>('[role=alert] button')!; button.focus(); button.click(); other.focus();
    finish(); await Promise.resolve(); expect(document.activeElement).toBe(other); expect(button.disabled).toBe(false); control.destroy();
  });
  it('prioritizes loading over empty and localizes both without inferring failure', () => {
    const { host, control } = fixture({ ...base, loading: true }, { texts: { loading: 'Đang tải', emptyTitle: 'Không có dữ liệu', emptyText: '' } });
    expect(host.querySelector('[role=status]')?.textContent).toBe('Đang tải'); expect(host.querySelector('[role=alert]')).toBeNull();
    control.update(base); expect(host.querySelector('[data-canvas-empty]')?.textContent).toBe('Không có dữ liệu'); expect(host.querySelector('[data-canvas-empty] p')).toBeNull();
    control.setTexts({ emptyTitle: 'Rỗng' }); expect(host.querySelector('[data-canvas-empty]')?.textContent).toContain('Rỗng'); control.destroy();
  });
  it('covers the graph during loading without intercepting pointer input, then removes the cover', () => {
    const {host,control}=fixture({...base,loading:true,nodeCount:2});
    try {
      const loading=host.querySelector<HTMLElement>('[data-canvas-loading]')!;
      expect(loading.style.position).toBe('absolute');expect(loading.style.inset).toBe('0px');expect(loading.style.background).toBe('var(--graphkit-bg, var(--bh-diagram-canvas))');expect(loading.style.pointerEvents).toBe('none');
      const parts=[...loading.querySelectorAll<HTMLElement>('[data-canvas-skeleton-part]')];expect(parts.map(part=>part.dataset.canvasSkeletonPart)).toEqual(['node','link','node','link','node']);
      expect(parts.every(part=>part.style.backgroundColor==='var(--graphkit-skeleton, var(--bh-color-skeleton))')).toBe(true);
      control.update({...base,nodeCount:2,firstLayoutComplete:true});expect(host.querySelector('[data-canvas-loading]')).toBeNull();
      control.update(base);expect(host.querySelector('[data-canvas-empty]')).not.toBeNull();expect(host.querySelector('[data-canvas-loading]')).toBeNull();
    } finally {control.destroy();}
  });
  it('delays the first layout indicator and cancels stale timers and disposal', () => {
    vi.useFakeTimers(); const pending = { ...base, nodeCount: 4, layoutPending: true }; const { host, control } = fixture(pending);
    expect(host.querySelector('[data-canvas-loading]')).toBeNull(); vi.advanceTimersByTime(149); expect(host.querySelector('[data-canvas-loading]')).toBeNull();
    control.update({ ...pending, nodeCount: 5 }); vi.advanceTimersByTime(1); expect(host.querySelector('[data-canvas-loading]')?.textContent).toBe('Laying out 5 nodes…');
    expect([...host.querySelectorAll<HTMLElement>('[data-canvas-skeleton-part]')].map(part=>part.dataset.canvasSkeletonPart)).toEqual(['node','link','node','link','node']);
    control.update({ ...pending, firstLayoutComplete: true }); expect(host.querySelector('[data-canvas-loading]')).toBeNull();
    control.update(pending); control.destroy(); vi.runAllTimers(); expect(host.children).toHaveLength(0);
  });
  it('counts pending time while the graph is empty and shows the skeleton when nodes arrive', () => {
    vi.useFakeTimers(); const pending = { ...base, layoutPending: true }; const { host, control } = fixture(pending);
    try {
      vi.advanceTimersByTime(150); expect(host.querySelector('[data-canvas-empty]')).not.toBeNull(); expect(host.querySelector('[data-canvas-loading]')).toBeNull();
      control.update({ ...pending, nodeCount: 2 }); expect(host.querySelector('[data-canvas-loading]')?.textContent).toBe('Laying out 2 nodes…');
      control.update({ ...pending, nodeCount: 0 }); expect(host.querySelector('[data-canvas-empty]')).not.toBeNull();
    } finally { control.destroy(); }
  });
  it('does not restore a stale skeleton when the layout text callback ends pending', () => {
    vi.useFakeTimers(); let control: ReturnType<typeof createWorkflowCanvasStatus>;
    const result = fixture({ ...base, nodeCount: 1, layoutPending: true }, { texts: { layingOut: () => { control.update({ ...base, nodeCount: 1 }); return 'Laying out'; } } }); control = result.control;
    try { vi.advanceTimersByTime(150); expect(result.host.querySelector('[data-canvas-loading]')).toBeNull(); }
    finally { control.destroy(); }
  });
  it('does not restore content when the layout text callback destroys the status', () => {
    vi.useFakeTimers(); let control: ReturnType<typeof createWorkflowCanvasStatus>;
    const result = fixture({ ...base, nodeCount: 1, layoutPending: true }, { texts: { layingOut: () => { control.destroy(); return 'Laying out'; } } }); control = result.control;
    vi.advanceTimersByTime(150); expect(result.host.children).toHaveLength(0);
  });
  it('shows explicit fallback and retains it until the host clears it', async () => {
    let finish!: () => void; const onRetry = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    const failed = { ...base, nodeCount: 2, firstLayoutComplete: true, layoutFailure: 'fallback' as const };
    const { host, control } = fixture(failed, { onRetry, texts: { retry: 'Thử lại', layoutFallback: 'Dùng lưới' } });
    const button = () => host.querySelector<HTMLButtonElement>('[role=alert] button')!;
    expect(host.querySelector('[role=alert]')?.textContent).toContain('Dùng lưới'); button().click(); expect(onRetry).toHaveBeenCalledOnce(); expect(button().disabled).toBe(true); button().click(); expect(onRetry).toHaveBeenCalledOnce();
    finish(); await Promise.resolve(); expect(button().disabled).toBe(false); expect(host.querySelector('[role=alert]')).not.toBeNull();
    control.update({ ...failed, layoutPending: true }); expect(button().disabled).toBe(true); control.update({ ...failed, layoutPending: false, layoutFailure: null }); expect(host.querySelector('[role=alert]')).toBeNull(); control.destroy();
  });
  it('reports synchronous and asynchronous retry errors without claiming layout success', async () => {
    const failure = new Error('offline'); const onError = vi.fn(); const onRetry = vi.fn<() => void | Promise<void>>().mockImplementationOnce(() => { throw failure; }).mockRejectedValueOnce(failure);
    const { host, control } = fixture({ ...base, nodeCount: 1, layoutFailure: 'error' }, { onRetry, onError });
    host.querySelector<HTMLButtonElement>('button')!.click(); expect(onError).toHaveBeenCalledWith(failure); expect(host.querySelector('[role=alert]')).not.toBeNull();
    host.querySelector<HTMLButtonElement>('button')!.click(); await Promise.resolve(); expect(onError).toHaveBeenCalledTimes(2); expect(host.querySelector('[role=alert]')).not.toBeNull(); control.destroy();
  });
  it('ignores late retry rejection after destroy and validates input', async () => {
    let reject!: (error: Error) => void; const onError = vi.fn(); const { host, control } = fixture({ ...base, nodeCount: 1, layoutFailure: 'error' }, { onError, onRetry: () => new Promise<void>((_resolve, fail) => { reject = fail; }) });
    host.querySelector<HTMLButtonElement>('button')!.click(); control.destroy(); control.destroy(); reject(new Error('late')); await Promise.resolve(); expect(onError).not.toHaveBeenCalled(); expect(host.children).toHaveLength(0);
    expect(() => control.update(base)).toThrow(/disposed/); expect(() => fixture({ ...base, nodeCount: -1 })).toThrow(TypeError);
  });
});

it.each(['open', 'closed'] as const)('returns focus when a layout alert closes in a %s shadow root', (mode) => {
  const wrapper = document.createElement('div'); document.body.append(wrapper);
  const shadow = wrapper.attachShadow({mode}); const fallback = document.createElement('button'); const host = document.createElement('div'); shadow.append(fallback, host);
  const failed = { ...base, nodeCount: 2, layoutFailure: 'error' as const };
  const control = createWorkflowCanvasStatus(host, failed, {onRetry: () => {}, onError: () => {}, focusFallback: () => fallback});
  const button = host.querySelector<HTMLButtonElement>('[role=alert] button')!; button.focus();
  control.update({...failed, layoutFailure: null}); expect(shadow.activeElement).toBe(fallback);
  control.update(failed); button.focus(); control.destroy(); expect(shadow.activeElement).toBe(fallback);
  wrapper.remove();
});

it('styles Retry with Beehexa touch, focus, hover and disabled roles without remounting', () => {
  const host=document.createElement('div');document.body.append(host);const failed={...base,nodeCount:2,layoutFailure:'error' as const};
  const control=createWorkflowCanvasStatus(host,failed,{onRetry(){},onError(){}});
  try {
    const button=host.querySelector<HTMLButtonElement>('[role=alert] button')!;
    expect(button.style.minWidth).toBe('var(--bh-size-target-touch)');expect(button.style.minHeight).toBe('var(--bh-size-target-touch)');
    button.dispatchEvent(new MouseEvent('mouseenter'));expect(button.style.background).toBe('var(--bh-color-surface-overlay-hover)');
    vi.spyOn(button,'matches').mockReturnValue(true);button.focus();expect(button.style.outline).toContain('--bh-color-border-focus');
    control.update({...failed,layoutPending:true});expect(host.querySelector('[role=alert] button')).toBe(button);expect(button.disabled).toBe(true);expect(button.style.color).toBe('var(--bh-color-text-disabled)');
    control.update(failed);expect(button.disabled).toBe(false);expect(button.style.color).toBe('var(--bh-diagram-node-title)');
  } finally {control.destroy();host.remove();}
});

it('keeps a long localized alert scrollable and does not pass its wheel to the canvas', () => {
  const {host, control} = fixture({...base,nodeCount:1,layoutFailure:'error'}, {texts:{layoutError:'Không thể bố trí quy trình. Vui lòng thử lại.',retry:'Thử lại'}});
  try {
    const alert = host.querySelector<HTMLElement>('[role=alert]')!; const button = alert.querySelector<HTMLButtonElement>('button')!;
    expect(alert.style.maxHeight).toContain('100%'); expect(alert.style.overflow).toBe('auto'); expect(alert.style.overflowWrap).toBe('anywhere');
    expect(button.style.position).toBe('sticky'); expect(button.textContent).toBe('Thử lại');
    Object.defineProperties(alert,{scrollHeight:{value:200},clientHeight:{value:60}}); const bubble = vi.fn(); host.addEventListener('wheel',bubble);
    const scroll = new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:10}); alert.dispatchEvent(scroll);
    expect(scroll.defaultPrevented).toBe(false); expect(bubble).not.toHaveBeenCalled();
    const zoom = new WheelEvent('wheel',{bubbles:true,cancelable:true,ctrlKey:true}); alert.dispatchEvent(zoom); expect(bubble).toHaveBeenCalledOnce();
  } finally {control.destroy();}
});
