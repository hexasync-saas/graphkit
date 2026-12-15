// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createJumpControls } from '../jump-controls.js';
import { groupJumpLinks } from '../jump-links.js';

it('uses legacy edge data for labels, descriptions and swatches', () => {
  const host = document.createElement('div');
  const edge = { id: 'e', source: 'a', target: 'b', data: { label: 'Retry', variant: 'failure', tone: 'orders', certainty: 'possible', context: true, execution: 'unfinished' } };
  const controls = createJumpControls(host, { nodeId: 'a', edges: [edge], jumps: new Set(['e']), onJump: vi.fn(), edgePresentation: { tones: { orders: { stroke: 'purple' } } } });
  const button = host.querySelector<HTMLButtonElement>('[data-jump=e]')!;
  expect(button.textContent).toContain('Retry'); expect(button.getAttribute('aria-label')).toMatch(/Retry.*failure.*orders.*possible.*context.*unfinished/);
  expect(button.querySelector('svg path')?.getAttribute('stroke-width')).toBe('var(--graphkit-edge-execution-width, var(--bh-border-width-focused, 2px))');
  expect(button.querySelector('svg path')?.getAttribute('stroke')).toBe('var(--graphkit-edge-execution-unfinished, var(--bh-diagram-log-unfinished))'); expect(button.querySelector('svg path')?.getAttribute('stroke-dasharray')).toBe('var(--graphkit-edge-execution-unfinished-dash, 4 3)');
  controls.destroy();
});

it('renders all outgoing jumps, labels parallel edges distinctly and invokes navigation', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const edges = Array.from({ length: 20 }, (_, i) => ({ id: `e${i}`, source: 'a', target: 'b' }));
  const onJump = vi.fn();
  const controls = createJumpControls(host, { nodeId: 'a', edges, jumps: new Set(edges.map((edge) => edge.id)), onJump });
  const buttons = [...host.querySelectorAll<HTMLButtonElement>('[data-jump]')];
  expect(buttons).toHaveLength(20);
  expect(new Set(buttons.map((button) => button.getAttribute('aria-label'))).size).toBe(20);
  const overflow = host.querySelector<HTMLButtonElement>('[data-jump-overflow]')!;
  expect(overflow.getAttribute('aria-expanded')).toBe('false');
  expect(buttons[2]!.closest<HTMLElement>('[role="group"]')?.hidden).toBe(true);
  overflow.click(); expect(overflow.getAttribute('aria-expanded')).toBe('true');
  buttons[2]!.focus(); buttons[2]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(document.activeElement).toBe(overflow); expect(overflow.getAttribute('aria-expanded')).toBe('false'); overflow.click();
  buttons[19]!.click();
  expect(onJump).toHaveBeenCalledWith('b', 'e19');
  expect(overflow.getAttribute('aria-expanded')).toBe('false');
  controls.destroy(); host.remove();
});

it('renders shared pre-grouped links identically to the convenience API', () => {
  const edges = [{ id: 'a', source: 'first', target: 'second' }, { id: 'b', source: 'first', target: 'second' }];
  const jumps = new Set(['a', 'b']);
  const onJump = vi.fn();
  const direct = document.createElement('div'), grouped = document.createElement('div');
  const a = createJumpControls(direct, { nodeId: 'first', edges, jumps, onJump });
  const b = createJumpControls(grouped, { nodeId: 'first', edges, jumps, onJump, groups: groupJumpLinks(edges, jumps) });
  expect(grouped.innerHTML).toEqual(direct.innerHTML);
  const updatedEdges = [{ id: 'c', source: 'first', target: 'third' }];
  const updatedJumps = new Set(['c']);
  b.update({ nodeId: 'first', edges: updatedEdges, jumps: updatedJumps, onJump, groups: groupJumpLinks(updatedEdges, updatedJumps) });
  expect(grouped.querySelectorAll('[data-jump]')).toHaveLength(1);
  expect(grouped.querySelector('[data-jump="c"]')?.getAttribute('aria-label')).toBe('Jump to third, outgoing');
  expect(grouped.querySelector('[data-jump="a"]')).toBeNull();
  a.destroy(); b.destroy();
});

it('shows and localizes semantic cues for outgoing and incoming jumps', () => {
  const host = document.createElement('div'); document.body.append(host);
  const edge = { id: 'e', source: 'a', target: 'b', tone: 'orders', possible: true, context: true, execution: 'unfinished' as const, variant: 'failure' as const, selected: true };
  const options = { edges: [edge], jumps: new Set(['e']), onJump: vi.fn(), edgePresentation: { tones: { orders: { stroke: 'purple', dash: '2 2' } }, executionColors: { unfinished: 'orange' } } };
  const outgoing = createJumpControls(host, { ...options, nodeId: 'a' });
  const button = host.querySelector<HTMLButtonElement>('[data-jump="e"]')!;
  expect(button.getAttribute('aria-label')).toMatch(/failure.*outgoing.*orders.*possible.*context.*unfinished/);
  const swatch = button.querySelector<SVGElement>('[data-jump-swatch]')!;
  expect(swatch.querySelector('path')?.getAttribute('stroke')).toBe('orange');
  expect(swatch.querySelector('path')?.getAttribute('stroke-dasharray')).toBe('var(--graphkit-edge-execution-unfinished-dash, 4 3)');
  const mark = swatch.querySelector<SVGGElement>('[data-jump-failure-mark]')!;
  expect(mark.getAttribute('stroke')).toBe('var(--graphkit-edge-failure-icon, var(--bh-color-icon-danger))');
  expect(mark.querySelector('circle')?.getAttribute('fill')).toBe('var(--graphkit-label-bg, var(--bh-diagram-edge-label-bg))');
  expect(mark.querySelector('path')?.getAttribute('d')).toBe('M15 9 9 15 M9 9 15 15');
  expect(swatch.querySelector('text')).toBeNull();
  outgoing.destroy();
  const incoming = createJumpControls(host, { ...options, nodeId: 'b', texts: { describe: (item, direction) => `${direction}: ${item.execution}` } });
  host.querySelector<HTMLButtonElement>('[data-jump-counter]')!.click();
  expect(host.querySelector('[data-jump="e"]')?.getAttribute('aria-label')).toContain('incoming: unfinished');
  incoming.destroy(); host.remove();
});

it('opens an accessible counter with every source, closes on Escape and restores focus', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const edges = Array.from({ length: 12 }, (_, i) => ({ id: `e${i}`, source: `a${i}`, target: 'b' }));
  const onJump = vi.fn();
  const controls = createJumpControls(host, { nodeId: 'b', edges, jumps: new Set(edges.map((edge) => edge.id)), onJump });
  const trigger = host.querySelector<HTMLButtonElement>('[data-jump-counter]')!;
  expect(trigger.getAttribute('aria-label')).toBe('12 jumps to b');
  trigger.click();
  expect(trigger.getAttribute('aria-expanded')).toBe('true');
  const list = host.querySelector<HTMLElement>('[aria-label="12 jumps to b"][role="group"]')!;
  expect(list.hidden).toBe(false);
  const buttons = [...list.querySelectorAll('button')];
  expect(buttons).toHaveLength(12);
  buttons[11]!.focus();
  buttons[11]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(list.hidden).toBe(true);
  expect(document.activeElement).toBe(trigger);
  trigger.click();
  buttons[11]!.click();
  expect(onJump).toHaveBeenCalledWith('a11', 'e11');
  expect(list.hidden).toBe(true);
  controls.destroy(); host.remove();
});

it('delegates back, fit and reveal and cleans up without touching host content', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const existing = document.createElement('span'); host.append(existing);
  const onBack = vi.fn(), onFit = vi.fn(), onReveal = vi.fn(), onJump = vi.fn();
  const controls = createJumpControls(host, { nodeId: 'a', edges: [], jumps: new Set(), onJump, onBack, onFit, onReveal });
  const root = host.querySelector<HTMLElement>('.graphkit-jump-controls')!;
  root.dispatchEvent(new Event('pointerenter'));
  expect(onReveal).toHaveBeenCalledWith('a');
  host.querySelector<HTMLButtonElement>('[aria-label="Back"]')!.click();
  host.querySelector<HTMLButtonElement>('[aria-label="Fit view"]')!.click();
  expect(onBack).toHaveBeenCalledOnce(); expect(onFit).toHaveBeenCalledOnce();
  controls.destroy(); controls.destroy();
  expect(onReveal).toHaveBeenLastCalledWith(null);
  expect(host.contains(existing)).toBe(true);
  host.remove();
});

it('retains an open overflow and its focused edge across metadata updates', () => {
  const host = document.createElement('div'); document.body.append(host);
  const edges = Array.from({ length: 4 }, (_, i) => ({ id: `e${i}`, source: 'a', target: `b${i}` }));
  const jumps = new Set(edges.map(edge => edge.id)); const onReveal = vi.fn(); const onJump = vi.fn();
  const controls = createJumpControls(host, { nodeId: 'a', edges, jumps, onJump, onReveal });
  host.querySelector<HTMLButtonElement>('[data-jump-overflow]')!.click();
  host.querySelector<HTMLButtonElement>('[data-jump="e3"]')!.focus(); onReveal.mockClear();
  controls.update({ nodeId: 'a', edges: edges.map(edge => edge.id === 'e3' ? { ...edge, execution: 'failed' as const } : edge), jumps, onJump, onReveal });
  expect(host.querySelector('[data-jump-overflow]')?.getAttribute('aria-expanded')).toBe('true');
  expect(document.activeElement?.getAttribute('data-jump')).toBe('e3');
  expect(document.activeElement?.getAttribute('aria-label')).toContain('failed');
  expect(onReveal).not.toHaveBeenCalled();
  controls.destroy(); host.remove();
});

it('retains the incoming list, transfers focus when a link disappears, and hands reveal to a replacement callback', () => {
  const host = document.createElement('div'); document.body.append(host);
  const edges = [{ id: 'a', source: 'one', target: 'end' }, { id: 'b', source: 'two', target: 'end' }];
  const onReveal = vi.fn(); const replacement = vi.fn(); const onJump = vi.fn();
  const controls = createJumpControls(host, { nodeId: 'end', edges, jumps: new Set(['a', 'b']), onJump, onReveal });
  host.querySelector<HTMLButtonElement>('[data-jump-counter]')!.click(); host.querySelector<HTMLButtonElement>('[data-jump="b"]')!.focus();
  onReveal.mockClear();
  controls.update({ nodeId: 'end', edges: edges.slice(0, 1), jumps: new Set(['a']), onJump, onReveal: replacement });
  expect(onReveal).toHaveBeenCalledWith(null); expect(replacement).toHaveBeenCalledWith('end');
  const trigger = host.querySelector<HTMLButtonElement>('[data-jump-counter]')!;
  expect(trigger.getAttribute('aria-expanded')).toBe('true'); expect(document.activeElement).toBe(trigger);
  controls.destroy(); expect(replacement).toHaveBeenLastCalledWith(null); host.remove();
});

it('localizes navigation, family and overflow text on update while preserving open focus', () => {
  const host = document.createElement('div'); document.body.append(host);
  const edges = Array.from({ length: 3 }, (_, i) => ({ id: `e${i}`, source: 'a', target: 'b', tone: 'orders', data: { familyLabel: '  Đơn hàng  ' } }));
  const jumps = new Set(edges.map(edge => edge.id)); const onJump = vi.fn();
  const controls = createJumpControls(host, { nodeId: 'a', edges, jumps, onJump });
  expect(host.querySelector('[data-jump="e0"]')?.getAttribute('aria-label')).toContain('family Đơn hàng');
  expect(host.querySelector('[data-jump-overflow]')?.getAttribute('aria-label')).toBe('1 more jump from a');
  host.querySelector<HTMLButtonElement>('[data-jump-overflow]')!.click(); host.querySelector<HTMLButtonElement>('[data-jump="e2"]')!.focus();
  controls.update({ nodeId: 'a', edges, jumps, onJump, texts: { navigation: 'Điều hướng', more: (count, node) => `${count} nhánh từ ${node}`, jump: target => `Đến ${target}`, describe: (edge, direction) => `${direction === 'incoming' ? 'đến' : 'từ'} ${edge.familyLabel}` } });
  expect(host.querySelector('.graphkit-jump-controls')?.getAttribute('aria-label')).toBe('Điều hướng');
  expect(host.querySelector('[data-jump-overflow]')?.getAttribute('aria-label')).toBe('1 nhánh từ a');
  expect(document.activeElement?.getAttribute('data-jump')).toBe('e2');
  expect(document.activeElement?.getAttribute('aria-label')).toContain('Đến b, từ Đơn hàng');
  controls.destroy(); host.remove();
});

it.each(['open', 'closed'] as const)('preserves jump list focus across updates and closing in a %s shadow root', mode => {
  const outer = document.createElement('div'); document.body.append(outer); const shadow = outer.attachShadow({ mode }); const host = document.createElement('div'); shadow.append(host);
  const edges = Array.from({ length: 3 }, (_, i) => ({ id: `e${i}`, source: 'a', target: `b${i}` })); const jumps = new Set(edges.map(edge => edge.id));
  const onJump = vi.fn(); const onReveal = vi.fn(); const controls = createJumpControls(host, { nodeId: 'a', edges, jumps, onJump, onReveal });
  try {
    host.querySelector<HTMLButtonElement>('[data-jump-overflow]')!.click(); host.querySelector<HTMLButtonElement>('[data-jump="e2"]')!.focus(); onReveal.mockClear();
    controls.update({ nodeId: 'a', edges, jumps, onJump, onReveal, texts: { navigation: 'Điều hướng' } });
    expect(shadow.activeElement?.getAttribute('data-jump')).toBe('e2'); expect(onReveal).not.toHaveBeenCalled();
    controls.closeLists(); expect(shadow.activeElement).toBe(host.querySelector('[data-jump-overflow]'));
  } finally { controls.destroy(); outer.remove(); }
});

it('does not steal focus moved by host text callbacks during a jump control update', () => {
  const host = document.createElement('div'); const other = document.createElement('button'); document.body.append(host, other);
  const edges = [{ id: 'e', source: 'a', target: 'b' }]; const jumps = new Set(['e']); const onJump = vi.fn();
  const controls = createJumpControls(host, { nodeId: 'a', edges, jumps, onJump }); host.querySelector<HTMLButtonElement>('[data-jump="e"]')!.focus();
  controls.update({ nodeId: 'a', edges, jumps, onJump, texts: { jump: () => { other.focus(); return 'Jump'; } } }); expect(document.activeElement).toBe(other); controls.destroy(); host.remove();
});

it('keeps the newest jump options when a text callback updates reentrantly', () => {
  const host = document.createElement('div'); document.body.append(host); const edges = [{ id: 'e', source: 'a', target: 'b' }]; const jumps = new Set(['e']); const onJump = vi.fn();
  const controls = createJumpControls(host, { nodeId: 'a', edges, jumps, onJump }); host.querySelector<HTMLButtonElement>('[data-jump="e"]')!.focus(); let called = false;
  controls.update({ nodeId: 'a', edges, jumps, onJump, texts: { jump: () => { if (!called) { called = true; controls.update({ nodeId: 'a', edges, jumps, onJump, texts: { jump: () => 'Newest' } }); } return 'Stale'; } } });
  expect(host.querySelector('[data-jump="e"]')?.getAttribute('aria-label')).toContain('Newest'); expect(document.activeElement?.getAttribute('data-jump')).toBe('e'); controls.destroy(); host.remove();
});

it('retains the current jump UI and propagates failures from text callbacks', () => {
  const host = document.createElement('div'); document.body.append(host); const edges = [{ id: 'e', source: 'a', target: 'b' }]; const jumps = new Set(['e']); const onJump = vi.fn();
  const controls = createJumpControls(host, { nodeId: 'a', edges, jumps, onJump }); const before = host.querySelector<HTMLButtonElement>('[data-jump="e"]')!; before.focus();
  const error = new Error('text failed'); expect(() => controls.update({ nodeId: 'a', edges, jumps, onJump, texts: { jump: () => { throw error; } } })).toThrow(error);
  expect(host.querySelector('[data-jump="e"]')).toBe(before); expect(document.activeElement).toBe(before); controls.destroy(); host.remove();
});

it('uses the default Beehexa relation tone for jump swatches', () => {
  const host=document.createElement('div');const edge={id:'e',source:'a',target:'b',tone:'green',variant:'failure' as const};
  const controls=createJumpControls(host,{nodeId:'a',edges:[edge],jumps:new Set(['e']),onJump:vi.fn()});
  try {const line=host.querySelector('[data-jump=e] svg path')!;expect(line.getAttribute('stroke')).toBe('var(--graphkit-edge-tone-green, var(--bh-color-green-9))');expect(line.getAttribute('stroke-dasharray')).toBe('var(--graphkit-edge-tone-green-dash, 9 3 2 3)');}
  finally {controls.destroy();}
});

it('shares the Beehexa target stylesheet within a canvas and cleans it up with the last control', () => {
  const scene = document.createElement('div'); document.body.append(scene); const one = document.createElement('div'); const two = document.createElement('div'); scene.append(one, two);
  const options = {nodeId:'a', edges:[], jumps:new Set<string>(), onJump:vi.fn()};
  const first = createJumpControls(one, options); const second = createJumpControls(two, options);
  const sheets = scene.querySelectorAll<HTMLStyleElement>('[data-workflow-jump-style]'); expect(sheets).toHaveLength(1);
  expect(sheets[0]!.textContent).toContain('--bh-size-target-minimum'); expect(sheets[0]!.textContent).toContain('--bh-size-target-touch'); expect(sheets[0]!.textContent).toContain('any-pointer:coarse');
  first.destroy(); expect(scene.querySelectorAll('[data-workflow-jump-style]')).toHaveLength(1);
  second.destroy(); expect(scene.querySelectorAll('[data-workflow-jump-style]')).toHaveLength(0); scene.remove();
});

it('ignores a synchronous update from reveal cleanup while retaining destroyed-state errors', () => {
  const host = document.createElement('div'); document.body.append(host);
  let controls: ReturnType<typeof createJumpControls>;
  const options = { nodeId: 'a', edges: [], jumps: new Set<string>(), onJump() {}, onReveal(id: string | null) { if (id === null) controls.update(options); } };
  controls = createJumpControls(host, options);
  host.querySelector<HTMLElement>('.graphkit-jump-controls')!.dispatchEvent(new Event('pointerenter'));
  expect(() => controls.destroy()).not.toThrow();
  expect(() => controls.update(options)).toThrow(/destroyed/i);
  expect(host.querySelector('.graphkit-jump-controls')).toBeNull(); host.remove();
});

it('does not invoke navigation from a retained jump after destroy', () => {
  const host = document.createElement('div'); const onJump = vi.fn(); const hostListener = vi.fn();
  const controls = createJumpControls(host, { nodeId: 'a', edges: [{ id: 'e', source: 'a', target: 'b' }], jumps: new Set(['e']), onJump });
  const button = host.querySelector<HTMLButtonElement>('[data-jump=e]')!; button.addEventListener('click', hostListener);
  controls.destroy(); button.click(); expect(onJump).not.toHaveBeenCalled(); expect(hostListener).toHaveBeenCalledOnce();
});

it.each(['outgoing', 'incoming'] as const)('does not navigate a removed or retargeted %s jump after returning focus', direction => {
  for (const change of ['remove', 'retarget'] as const) {
    const host = document.createElement('div'); document.body.append(host);
    const nodeId = direction === 'outgoing' ? 'a' : 'b';
    const edge = { id: 'e', source: 'a', target: 'b' }; const jumps = new Set(['e']); const onJump = vi.fn();
    const controls = createJumpControls(host, { nodeId, edges: [edge], jumps, onJump, maxChips: 0 });
    try {
      const trigger = host.querySelector<HTMLButtonElement>(direction === 'outgoing' ? '[data-jump-overflow]' : '[data-jump-counter]')!;
      trigger.click(); const button = host.querySelector<HTMLButtonElement>('[data-jump="e"]')!; button.focus();
      trigger.addEventListener('focus', () => {
        const edges = change === 'remove' ? [] : [{ ...edge, ...(direction === 'outgoing' ? { target: 'c' } : { source: 'c' }) }];
        controls.update({ nodeId, edges, jumps, onJump, maxChips: 0, groups: groupJumpLinks(edges, jumps) });
      }, { once: true });
      button.click(); expect(onJump).not.toHaveBeenCalled();
    } finally { controls.destroy(); host.remove(); }
  }
});

it('does not navigate from a retained button removed by an update', () => {
  const host = document.createElement('div'); const onJump = vi.fn(); const edge = { id: 'e', source: 'a', target: 'b' };
  const controls = createJumpControls(host, { nodeId: 'a', edges: [edge], jumps: new Set(['e']), onJump });
  try { const button = host.querySelector<HTMLButtonElement>('[data-jump="e"]')!; controls.update({ nodeId: 'a', edges: [], jumps: new Set(), onJump }); button.click(); expect(onJump).not.toHaveBeenCalled(); }
  finally { controls.destroy(); }
});

it('allows navigation after focus causes an unrelated metadata update', () => {
  const host = document.createElement('div'); document.body.append(host); const onJump = vi.fn(); const edge = { id: 'e', source: 'a', target: 'b' }; const jumps = new Set(['e']);
  const controls = createJumpControls(host, { nodeId: 'a', edges: [edge], jumps, onJump, maxChips: 0 });
  try {
    const trigger = host.querySelector<HTMLButtonElement>('[data-jump-overflow]')!; trigger.click();
    const button = host.querySelector<HTMLButtonElement>('[data-jump="e"]')!; button.focus();
    trigger.addEventListener('focus', () => controls.update({ nodeId: 'a', edges: [{ ...edge, label: 'Updated' }], jumps, onJump, maxChips: 0 }), { once: true });
    button.click(); expect(onJump).toHaveBeenCalledOnce(); expect(onJump).toHaveBeenCalledWith('b', 'e');
  } finally { controls.destroy(); host.remove(); }
});

it('stops revalidation if a host-owned jump set destroys the control', () => {
  const host = document.createElement('div'); const edge = { id: 'e', source: 'a', target: 'b' }; const onJump = vi.fn();
  let controls: ReturnType<typeof createJumpControls>; let armed = false;
  class HostSet extends Set<string> { override has(value: string) { if (armed) controls.destroy(); return super.has(value); } }
  const jumps = new HostSet(['e']); const outgoing = new Map([['a', [edge]]]); const get = vi.spyOn(outgoing, 'get');
  controls = createJumpControls(host, { nodeId: 'a', edges: [edge], jumps, groups: { incoming: new Map(), outgoing }, onJump });
  const button = host.querySelector<HTMLButtonElement>('[data-jump="e"]')!; get.mockClear(); armed = true; button.click();
  expect(onJump).not.toHaveBeenCalled(); expect(get).not.toHaveBeenCalled();
});


it('fades a toned failure jump line while keeping its failure mark opaque', () => {
  const host = document.createElement('div'); const edge = { id: 'e', source: 'a', target: 'b', tone: 'red', variant: 'failure' as const };
  const controls = createJumpControls(host, { nodeId: 'a', edges: [edge], jumps: new Set(['e']), onJump() {} });
  try { const swatch = host.querySelector('[data-jump=e] svg')!; expect(swatch.querySelector('path')?.getAttribute('opacity')).toBe('0.55'); expect(swatch.querySelector('[data-jump-failure-mark]')?.getAttribute('opacity')).toBeNull(); } finally { controls.destroy(); }
});

it.each(['outgoing', 'incoming'] as const)('keeps the %s jump list open for host-prevented, composing and modified Escape', direction => {
  const host = document.createElement('div'); document.body.append(host);
  const edges = direction === 'outgoing' ? [{ id: 'e', source: 'a', target: 'b' }] : [{ id: 'e', source: 'b', target: 'a' }];
  const controls = createJumpControls(host, { nodeId: 'a', maxChips: 0, edges, jumps: new Set(['e']), onJump: vi.fn() });
  const trigger = host.querySelector<HTMLButtonElement>(direction === 'outgoing' ? '[data-jump-overflow]' : '[data-jump-counter]')!;
  const list = host.querySelector<HTMLElement>(`[data-jump-list="${direction}"]`)!; trigger.click(); const item = list.querySelector<HTMLButtonElement>('button')!; item.focus();
  const bubble = vi.fn(); host.addEventListener('keydown', bubble);
  const prevent = (event: KeyboardEvent) => event.preventDefault(); host.addEventListener('keydown', prevent, true);
  const key = (options: KeyboardEventInit = {}) => item.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...options }));
  try {
    key(); host.removeEventListener('keydown', prevent, true);
    for (const options of [{ isComposing: true }, { shiftKey: true }, { ctrlKey: true }, { metaKey: true }, { altKey: true }]) key(options);
    expect(list.hidden).toBe(false); expect(document.activeElement).toBe(item); expect(bubble).toHaveBeenCalledTimes(6);
    key(); expect(list.hidden).toBe(true); expect(document.activeElement).toBe(trigger); expect(bubble).toHaveBeenCalledTimes(6);
  } finally { controls.destroy(); host.remove(); }
});

it('shows a host name for the other node on outgoing and incoming chips, and its ID without one', () => {
  for (const [texts, shown] of [[{ chip: (id: string) => `Title ${id}` }, 'Title '], [undefined, '']] as const) {
    const host = document.createElement('div'); const edges = [{ id: 'out', source: 'a', target: 'b' }, { id: 'in', source: 'c', target: 'a' }];
    const controls = createJumpControls(host, { nodeId: 'a', edges, jumps: new Set(['out', 'in']), onJump: vi.fn(), texts });
    expect(host.querySelector('[data-jump=out]')?.textContent).toBe(`↳ ${shown}b`); expect(host.querySelector('[data-jump=in]')?.textContent).toBe(`${shown}c`);
    controls.destroy();
  }
});
