import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { createWorkflowNodeCardRenderer } from '../node-card.js';
import type { WorkflowCanvasRendererContext, WorkflowCanvasNode } from '../canvas.js';

function context(node: WorkflowCanvasNode): WorkflowCanvasRendererContext {
  return { id: node.id, type: 'card', state: node, geometry: { x: 0, y: 0, width: 240, height: 80 }, commands: { selectNode() {}, requestMeasurement() {} } };
}

describe('node card renderer', () => {
  it('uses the terminal pill presentation across shape changes, overview and export', () => {
    const dom = new JSDOM('<div id="host"></div>'); const host = dom.window.document.querySelector<HTMLElement>('#host')!;
    const card = createWorkflowNodeCardRenderer({ look: () => ({ title: 'Done', kindLabel: 'Task', subtitle: 'Extra', caption: 'Caption', icon: '◆', logos: [{ src: '/a.svg', alt: 'Source' }], indicators: [{ label: 'Repeat' }], execution: { state: 'ranOk', label: 'Succeeded', icon: '✓' }, ariaLabel: 'Terminal', a11yNodeId: 'terminal-id' }) });
    const node: WorkflowCanvasNode = { id: 'a', label: 'A', shape: 'stadium', position: { x: 0, y: 0 } };
    const handle = card.factory(host, context(node)); const root = host.firstElementChild as HTMLElement;
    const rows = root.querySelector<HTMLElement>('[data-card-rows]')!; const overview = root.querySelector<HTMLElement>('[data-card-overview]')!;
    expect(rows.textContent).toContain('Done'); expect(rows.textContent).not.toContain('Succeeded'); expect(rows.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Succeeded');
    for (const hidden of ['Task', 'Extra', 'Caption', 'Repeat']) expect(rows.textContent).not.toContain(hidden);
    expect(rows.querySelector('img')).toBeNull(); expect(overview.querySelector('[data-card-field="icon"]')).toBeNull();
    expect(root.getAttribute('aria-label')).toContain('Terminal'); expect(root.getAttribute('aria-label')).toContain('Succeeded'); expect(root.dataset.bhNodeId).toBe('terminal-id');
    card.setZoom(.5); expect(root.dataset.detail).toBe('overview'); expect(overview.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Succeeded');
    card.setExporting(true); expect(root.dataset.detail).toBe('full'); expect(rows.textContent).not.toContain('Extra'); card.setExporting(false);
    handle.update(context({ ...node, shape: 'rect' })); expect(rows.textContent).toContain('Extra'); expect(rows.querySelector('img')).not.toBeNull(); expect(overview.querySelector('[data-card-field="icon"]')).not.toBeNull();
    handle.update(context(node)); expect(rows.textContent).not.toContain('Extra'); expect(rows.querySelector('img')).toBeNull(); expect(overview.querySelector('[data-card-field="icon"]')).toBeNull();
    handle.dispose(); expect(host.childNodes).toHaveLength(0); dom.window.close();
  });
  it('updates execution markers and retains a visible label when no icon is available', () => {
    const dom = new JSDOM('<div id="host"></div>'); const host = dom.window.document.querySelector<HTMLElement>('#host')!;
    let label = 'Completed'; let glyph: string | undefined = '✓';
    const card = createWorkflowNodeCardRenderer({ look: () => ({ execution: { state: 'ranOk', label, icon: glyph } }) });
    const handle = card.factory(host, context({ id: 'a', label: 'A', position: { x: 0, y: 0 } }));
    const rows = host.querySelector<HTMLElement>('[data-card-rows]')!; const marker = () => rows.querySelector<HTMLElement>('[role="img"]');
    expect(marker()?.title).toBe('Completed'); expect(marker()?.getAttribute('aria-label')).toBe('Completed'); expect(rows.textContent).not.toContain('Completed');
    label = 'Finished'; card.refresh(); expect(marker()?.title).toBe('Finished'); expect(marker()?.getAttribute('aria-label')).toBe('Finished');
    glyph = undefined; card.refresh(); expect(marker()).toBeNull(); expect(rows.textContent).toContain('Finished');
    glyph = '✓'; card.refresh(); expect(marker()?.getAttribute('aria-label')).toBe('Finished'); expect(rows.textContent).not.toContain('Finished');
    handle.dispose(); dom.window.close();
  });
  it('applies host semantic badge tones in full and overview views and safely falls back', () => {
    const dom = new JSDOM('<div id="host"></div>'); const host = dom.window.document.querySelector<HTMLElement>('#host')!;
    let tone = 'special'; const card = createWorkflowNodeCardRenderer({ look: () => ({ title: 'Node', icon: '◆', tone }), tones: { special: { background: 'rgb(1, 2, 3)', color: 'rgb(4, 5, 6)' } } });
    const handle = card.factory(host, context({ id: 'a', label: 'A', position: { x: 0, y: 0 } })); const root = host.firstElementChild!;
    const icons = () => [...root.querySelectorAll<HTMLElement>('[data-card-field="icon"]')];
    expect(root.getAttribute('data-card-tone')).toBe('special'); expect(icons()).toHaveLength(2);
    for (const icon of icons()) { expect(icon.style.background).toBe('rgb(1, 2, 3)'); expect(icon.style.color).toBe('rgb(4, 5, 6)'); expect(icon.getAttribute('aria-hidden')).toBe('true'); }
    card.setZoom(.5); expect(root.getAttribute('data-detail')).toBe('overview');
    tone = 'success'; card.refresh(); expect(root.getAttribute('data-card-tone')).toBe('success');
    tone = 'bad);color:red'; card.refresh(); expect(root.hasAttribute('data-card-tone')).toBe(false); expect(icons().every(icon => !icon.style.color.includes('red'))).toBe(true);
    handle.dispose(); dom.window.close();
  });
  it('uses safe source tone variables with Beehexa fallbacks without changing palette precedence', () => {
    const dom = new JSDOM('<div id="host"></div>'); const host = dom.window.document.querySelector<HTMLElement>('#host')!;
    let tone = 'vendor'; const card = createWorkflowNodeCardRenderer({ look: () => ({ icon: 'X', tone }) });
    const handle = card.factory(host, context({ id: 'a', label: 'A', position: { x: 0, y: 0 } }));
    try {
      const icon = () => host.querySelector<HTMLElement>('[data-card-rows] [data-card-field=icon]')!;
      expect(icon().style.background).toContain('--graphkit-tone-vendor-bg'); expect(icon().style.color).toContain('--graphkit-tone-vendor-fg');
      tone = 'blue'; card.refresh(); expect(icon().style.background).toContain('--bh-color-blue-3');
      tone = 'bad);color:red'; card.refresh(); expect(icon().style.background).not.toContain('--graphkit-tone-bad');
    } finally { handle.dispose(); dom.window.close(); }
  });
  it('updates host accessibility metadata without changing graph identity or the accessible name', () => {
    const dom = new JSDOM('<div id="host"></div>'); const host = dom.window.document.querySelector<HTMLElement>('#host')!;
    let accessibilityId: string | undefined = 'task:1';
    const card = createWorkflowNodeCardRenderer({ look: () => ({ title: 'Task', ariaLabel: 'Task details', a11yNodeId: accessibilityId }) });
    const node = { id: 'graph-node', label: 'A', position: { x: 0, y: 0 } }; const handle = card.factory(host, context(node)); const root = host.firstElementChild!;
    expect(root.getAttribute('data-bh-node-id')).toBe('task:1'); expect(root.getAttribute('aria-label')).toBe('Task details');
    accessibilityId = ''; card.refresh(); expect(root.getAttribute('data-bh-node-id')).toBe('');
    accessibilityId = 'task:2'; handle.update(context(node)); expect(root.getAttribute('data-bh-node-id')).toBe('task:2');
    accessibilityId = undefined; card.refresh(); expect(root.hasAttribute('data-bh-node-id')).toBe(false); expect(root.getAttribute('aria-label')).toBe('Task details');
    expect(host.firstElementChild).toBe(root); handle.dispose();
    const invalid = createWorkflowNodeCardRenderer({ look: () => ({ a11yNodeId: 1 as unknown as string }) });
    expect(() => invalid.factory(host, context(node))).toThrow(/accessibility ID/); expect(host.childNodes).toHaveLength(0); dom.window.close();
  });
  it('renders localized host data, semantic execution state and accessible logo fallback', () => {
    const dom = new JSDOM('<div id="host"></div>'); const host = dom.window.document.querySelector<HTMLElement>('#host')!;
    const card = createWorkflowNodeCardRenderer({ look: () => ({ title: 'Đồng bộ đơn hàng', subtitle: 'Mô tả dài', kindLabel: 'Tác vụ', caption: 'Nguồn', icon: '◆', logos: [{ src: '/missing.svg', alt: 'Cửa hàng nguồn', role: 'source' }], indicators: [{ label: 'Lặp lại' }], execution: { state: 'unfinished', label: 'Đang xử lý' } }) });
    const handle = card.factory(host, context({ id: 'a', label: 'A', position: { x: 0, y: 0 } })); const root = host.firstElementChild!;
    expect(root.getAttribute('aria-label')).toContain('Đang xử lý'); expect(root.getAttribute('aria-label')).toContain('Cửa hàng nguồn'); expect(root.getAttribute('data-execution-state')).toBe('unfinished');
    expect(host.textContent).toContain('Đồng bộ đơn hàng'); expect(host.textContent).toContain('Lặp lại');
    const image = host.querySelector<HTMLImageElement>('img')!; expect(image.alt).toBe('Cửa hàng nguồn'); expect(image.dataset.logoRole).toBe('source');
    image.dispatchEvent(new dom.window.Event('error')); expect(image.hidden).toBe(true); expect(host.querySelector<HTMLElement>('[data-logo-fallback]')!.hidden).toBe(false);
    handle.dispose(); expect(host.childNodes).toHaveLength(0); dom.window.close();
  });
  it('keeps the full rows in layout at overview and forces full detail during export', () => {
    const dom = new JSDOM('<div id="host"></div>'); const host = dom.window.document.querySelector<HTMLElement>('#host')!;
    const card = createWorkflowNodeCardRenderer({ look: () => ({ subtitle: 'Detail', execution: { state: 'ranFailed', label: 'Failed' } }) });
    const handle = card.factory(host, context({ id: 'a', label: 'A', position: { x: 0, y: 0 } })); const root = host.firstElementChild as HTMLElement; const rows = root.querySelector<HTMLElement>('[data-card-rows]')!;
    card.setZoom(0.59); expect(root.dataset.detail).toBe('overview'); expect(rows.style.visibility).toBe('hidden'); expect(rows.isConnected).toBe(true); expect(root.querySelector('[data-card-overview]')!.textContent).toContain('Failed');
    card.setExporting(true); expect(root.dataset.detail).toBe('full'); expect(rows.style.visibility).toBe(''); card.setExporting(false); expect(root.dataset.detail).toBe('overview');
    card.setZoom(0.6); expect(root.dataset.detail).toBe('full'); expect(() => card.setZoom(0)).toThrow(); handle.dispose(); card.setZoom(1); dom.window.close();
  });
  it('updates presentation and node data without replacing the card root', () => {
    const dom = new JSDOM('<div id="host"></div>'); const host = dom.window.document.querySelector<HTMLElement>('#host')!;
    let caption = 'First'; const card = createWorkflowNodeCardRenderer({ look: node => ({ title: node.label, caption }) });
    const handle = card.factory(host, context({ id: 'a', label: 'A', position: { x: 0, y: 0 } })); const root = host.firstElementChild;
    caption = 'Second'; card.refresh(); expect(host.textContent).toContain('Second');
    handle.update(context({ id: 'a', label: 'B', position: { x: 0, y: 0 } })); expect(host.firstElementChild).toBe(root); expect(root!.getAttribute('aria-label')).toContain('B');
    handle.dispose(); card.refresh(); dom.window.close();
  });
  it('keeps long localized identity and kind text available without ellipsis in full and overview views', () => {
    const dom = new JSDOM('<div id="host"></div>'); const host = dom.window.document.querySelector<HTMLElement>('#host')!;
    const title = 'Đồng bộ đơn hàng với tên rất dài và không mất thông tin'; const kind = 'Tác vụ tích hợp quan trọng';
    const card = createWorkflowNodeCardRenderer({ look: () => ({ title, kindLabel: kind }) });
    const handle = card.factory(host, context({ id: 'a', label: 'A', position: { x: 0, y: 0 } }));
    const titles = [...host.querySelectorAll<HTMLElement>('[data-card-field="title"]')];
    expect(titles).toHaveLength(2);
    for (const item of titles) { expect(item.textContent).toBe(title); expect(item.dataset.cardWrap).toBe('anywhere'); expect(item.style.whiteSpace).toBe(''); expect(item.style.textOverflow).not.toBe('ellipsis'); }
    // Decision 11: wrapping comes from the canvas stylesheet's zero-specificity :where([data-card-wrap]) rules, not inline styles.
    expect(host.querySelector<HTMLElement>('[data-card-field="kind"]')?.dataset.cardWrap).toBe('anywhere');
    card.setZoom(.5); expect(host.querySelector<HTMLElement>('[data-workflow-node-card]')?.getAttribute('aria-label')).toContain(title);
    handle.dispose(); dom.window.close();
  });
  it('uses the shape outline padding and expands block padding from measured content without reducing font size', () => {
    const dom = new JSDOM('<div id="host"></div>'); const host = dom.window.document.querySelector<HTMLElement>('#host')!;
    const card = createWorkflowNodeCardRenderer({ look: () => ({ title: 'Long title' }) });
    const diamond: WorkflowCanvasNode = { id: 'a', label: 'A', shape: 'diamond', position: { x: 0, y: 0 } };
    const handle = card.factory(host, context(diamond)); const root = host.querySelector<HTMLElement>('[data-workflow-node-card]')!; const rows = host.querySelector<HTMLElement>('[data-card-rows]')!;
    Object.defineProperty(rows, 'offsetHeight', { configurable: true, value: 100 }); card.refresh();
    expect(root.style.paddingLeft).toBe('64px'); expect(root.style.paddingRight).toBe('64px'); expect(root.style.paddingTop).toBe('50px'); expect(root.style.paddingBottom).toBe('50px');
    expect(root.style.transform).toBe(''); expect(host.querySelector<HTMLElement>('[data-card-overview]')?.style.paddingLeft).toBe('64px');
    handle.update(context({ ...diamond, shape: 'rect' })); expect(root.style.paddingLeft).toBe('0px'); expect(root.style.paddingTop).toBe('0px');
    handle.dispose(); dom.window.close();
  });
  it('refreshes padding only for the requested card IDs, including after a renderer is reassigned', () => {
    const dom = new JSDOM('<div id="host"></div>'); const host = dom.window.document.querySelector<HTMLElement>('#host')!;
    const card = createWorkflowNodeCardRenderer({ look: () => ({ title: 'Title' }) });
    const node = (id: string): WorkflowCanvasNode => ({ id, label: id, shape: 'diamond', position: { x: 0, y: 0 } });
    const first = card.factory(host, context(node('a'))); const second = card.factory(host, context(node('b')));
    const roots = host.querySelectorAll<HTMLElement>('[data-workflow-node-card]'); const rows = host.querySelectorAll<HTMLElement>('[data-card-rows]');
    Object.defineProperty(rows[0], 'offsetHeight', { configurable: true, value: 100 });
    Object.defineProperty(rows[1], 'offsetHeight', { configurable: true, value: 80 });
    card.refreshShapePadding(['a', 'a', 'missing']);
    expect(roots[0]!.style.paddingTop).toBe('50px'); expect(roots[1]!.style.paddingTop).toBe('0px');
    first.update(context(node('c')));
    Object.defineProperty(rows[0], 'offsetHeight', { configurable: true, value: 120 });
    card.refreshShapePadding(['a']); expect(roots[0]!.style.paddingTop).toBe('50px');
    card.refreshShapePadding(['c', 'b']); expect(roots[0]!.style.paddingTop).toBe('60px'); expect(roots[1]!.style.paddingTop).toBe('40px');
    first.dispose(); second.dispose(); expect(() => card.refreshShapePadding(['c', 'b'])).not.toThrow(); dom.window.close();
  });
});

describe('node card icon renderer', () => {
  it('mounts role-specific icons, updates existing instances and disposes them with the card', () => {
    const dom = new JSDOM('<div id="host"></div>'); const host = dom.window.document.querySelector<HTMLElement>('#host')!;
    const calls: string[] = []; let showIndicator = true;
    const card = createWorkflowNodeCardRenderer({
      look: node => ({title:node.label, icon:'step', execution:{state:'ranOk',label:'Completed',icon:'ok'}, indicators:showIndicator ? [{label:'Repeated',icon:'repeat'}] : []}),
      renderIcon(container, value) {
        const key = `${value.role}:${value.compact}:${value.indicatorIndex ?? ''}`; calls.push(`mount:${key}`);
        const svg = dom.window.document.createElementNS('http://www.w3.org/2000/svg','svg'); container.append(svg);
        return {update(next) { calls.push(`update:${key}:${next.node.label}`); }, dispose() { calls.push(`dispose:${key}`); }};
      },
    });
    const node = {id:'a',label:'First',position:{x:0,y:0}}; const handle = card.factory(host,context(node));
    expect(host.querySelectorAll('[data-card-icon] svg')).toHaveLength(5);
    expect([...host.querySelectorAll('[data-card-icon]')].every(element => element.getAttribute('aria-hidden') === 'true')).toBe(true);
    expect(host.querySelector('[data-card-rows] [role="img"]')?.getAttribute('aria-label')).toBe('Completed');
    expect(host.querySelector('[data-card-rows] [role="img"] [data-card-icon="execution"] svg')).not.toBeNull();
    expect(host.firstElementChild?.getAttribute('aria-label')).toContain('Repeated');
    const original = host.querySelector('[data-card-icon=main]'); showIndicator = false; handle.update(context({...node,label:'Second'}));
    expect(host.querySelector('[data-card-icon=main]')).toBe(original); expect(calls).toContain('update:main:false::Second'); expect(calls).toContain('dispose:indicator:false:0');
    card.setZoom(.5); expect((host.firstElementChild as HTMLElement).dataset.detail).toBe('overview'); card.setExporting(true); expect((host.firstElementChild as HTMLElement).dataset.detail).toBe('full');
    handle.dispose(); expect(calls.filter(call => call.startsWith('dispose:'))).toHaveLength(5); expect(host.children).toHaveLength(0); dom.window.close();
  });
  it('uses glyph fallback and cleans newly mounted icons when a later factory throws', () => {
    const dom = new JSDOM('<div id="host"></div>'); const host = dom.window.document.querySelector<HTMLElement>('#host')!; const disposed: string[] = [];
    const fallback = createWorkflowNodeCardRenderer({look:()=>({icon:'◇'}),renderIcon:()=>null}); const node = {id:'a',label:'A',position:{x:0,y:0}};
    const handle = fallback.factory(host,context(node)); expect(host.querySelector('[data-card-field=icon]')?.textContent).toBe('◇'); handle.dispose();
    const failing = createWorkflowNodeCardRenderer({look:()=>({icon:'◇',execution:{state:'ranOk',label:'Done'}}),renderIcon(_container, icon) {
      if (icon.role === 'execution') throw new Error('icon failed');
      return {update(){},dispose(){disposed.push(icon.role);}};
    }});
    expect(()=>failing.factory(host,context(node))).toThrow('icon failed'); expect(disposed).toEqual(['main']); expect(host.children).toHaveLength(0); dom.window.close();
  });
  it('rejects recursive refresh without corrupting or leaking the mounted card', () => {
    const dom = new JSDOM('<div id="host"></div>'); const host = dom.window.document.querySelector<HTMLElement>('#host')!; let nested = false; let disposed = 0;
    const card = createWorkflowNodeCardRenderer({look:()=>({icon:'◇'}),renderIcon(){return {update(){if (!nested) {nested=true;card.refresh();}},dispose(){disposed++;}};}});
    const handle = card.factory(host,context({id:'a',label:'A',position:{x:0,y:0}})); expect(()=>card.refresh()).toThrow(/Reentrant/);
    expect(host.querySelectorAll('[data-card-icon]')).toHaveLength(2); handle.dispose(); expect(disposed).toBe(2); dom.window.close();
  });
});

it.each([
  ['blue','blue'],['red','red'],['green','green'],
  ['yellow','yellow'],
])('uses Beehexa generic %s tone with its paired %s palette tokens', (tone, hue) => {
  const dom=new JSDOM('<div id="host"></div>');const host=dom.window.document.querySelector<HTMLElement>('#host')!;
  const card=createWorkflowNodeCardRenderer({look:()=>({icon:'◆',tone})});const handle=card.factory(host,context({id:'a',label:'A',position:{x:0,y:0}}));
  for(const icon of host.querySelectorAll<HTMLElement>('[data-card-field=icon]')) {
    expect(icon.style.color).toBe(`var(--graphkit-tone-${tone}-fg, var(--graphkit-contrast-tone, var(--bh-color-${hue}-11)))`);
    expect(icon.style.background).toBe(`var(--graphkit-tone-${tone}-bg, var(--bh-color-${hue}-3))`);
  }
  handle.dispose();dom.window.close();
});

it.each(['crimson','teal','magenta','purple'])('keeps the retired %s tone neutral unless the host supplies it', tone => {
  const dom=new JSDOM('<div id="host"></div>');const host=dom.window.document.querySelector<HTMLElement>('#host')!;
  const card=createWorkflowNodeCardRenderer({look:()=>({icon:'◆',tone})});const handle=card.factory(host,context({id:'a',label:'A',position:{x:0,y:0}}));
  for(const icon of host.querySelectorAll<HTMLElement>('[data-card-field=icon]')) {
    expect(icon.style.color).toBe(`var(--graphkit-tone-${tone}-fg, var(--graphkit-contrast-tone, var(--bh-color-icon)))`);
    expect(icon.style.background).toBe(`var(--graphkit-tone-${tone}-bg, var(--bh-color-background-neutral-subtle))`);
  }
  handle.dispose();dom.window.close();
});

it('lets a host override a generic tone and keeps unknown tones neutral', () => {
  const dom=new JSDOM('<div id="host"></div>');const host=dom.window.document.querySelector<HTMLElement>('#host')!;let tone='blue';
  const card=createWorkflowNodeCardRenderer({look:()=>({icon:'◆',tone}),tones:{blue:{background:'rgb(1, 2, 3)',color:'rgb(4, 5, 6)'}}});
  const handle=card.factory(host,context({id:'a',label:'A',position:{x:0,y:0}}));
  let icon=host.querySelector<HTMLElement>('[data-card-field=icon]')!;expect(icon.style.background).toBe('rgb(1, 2, 3)');expect(icon.style.color).toBe('rgb(4, 5, 6)');
  tone='unknown';card.refresh();icon=host.querySelector<HTMLElement>('[data-card-field=icon]')!;expect(icon.style.background).toBe('var(--graphkit-tone-unknown-bg, var(--bh-color-background-neutral-subtle))');expect(icon.style.color).toBe('var(--graphkit-tone-unknown-fg, var(--graphkit-contrast-tone, var(--bh-color-icon)))');
  handle.dispose();dom.window.close();
});
