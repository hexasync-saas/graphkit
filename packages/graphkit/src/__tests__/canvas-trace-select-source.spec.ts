// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

const graph = { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 250, y: 0 } }], edges: [{ id: 'ab', source: 'a', target: 'b' }] };

it('pins a trace on an ordinary selected-node click and clears it on pane click', () => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph, { jumps: false, traceOnSelect: true } as unknown as Parameters<typeof createWorkflowCanvas>[2]);
  try {
    const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    node.click(); expect(canvas.getSnapshot().nodes.find(item => item.id === 'a')?.selected).toBe(true);
    expect(node.getAttribute('data-traced')).toBe('true');
    host.querySelector<HTMLElement>('.graphkit-canvas')!.click();
    expect(node.getAttribute('data-traced')).toBeNull();
  } finally { canvas.destroy(); host.remove(); }
});

it('does not pin a new trace for a modified click or an uncommitted controlled selection', () => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph, { controlled: { nodes: true }, jumps: false, traceOnSelect: true } as unknown as Parameters<typeof createWorkflowCanvas>[2]);
  try {
    const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    node.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true })); expect(node.getAttribute('data-traced')).toBeNull();
    node.click(); expect(canvas.getSnapshot().nodes.find(item => item.id === 'a')?.selected).not.toBe(true); expect(node.getAttribute('data-traced')).toBeNull();
  } finally { canvas.destroy(); host.remove(); }
});

it('clears an explicitly pinned trace when the pane is clicked', () => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph, { jumps: false, traceOnSelect: true } as unknown as Parameters<typeof createWorkflowCanvas>[2]);
  try {
    canvas.trace('a', { direction: 'out', depth: 'all' }); const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    expect(node.getAttribute('data-traced')).toBe('true');
    host.querySelector<HTMLElement>('.graphkit-canvas')!.click(); expect(node.getAttribute('data-traced')).toBeNull();
  } finally { canvas.destroy(); host.remove(); }
});


// Decision 7 (user ruling): traceOnSelect defaults to true like the source (`lifecycle.ts:754` `?? true`); false opts out.
it.each([['omitted', undefined, true], ['explicit true', true, true], ['explicit false', false, false]] as const)('traceOnSelect %s: selection tracing and pane-click clearing follow the effective value', (_name, value, traces) => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, graph, { jumps: false, ...(value === undefined ? {} : { traceOnSelect: value }) } as unknown as Parameters<typeof createWorkflowCanvas>[2]);
  try {
    const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!; const pane = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    node.click(); expect(node.getAttribute('data-traced')).toBe(traces ? 'true' : null);
    pane.click(); expect(node.getAttribute('data-traced')).toBeNull();
    // A programmatic trace is cleared by a pane click only when clearing inherits an enabled traceOnSelect.
    canvas.trace('a', { direction: 'out', depth: 'all' }); pane.click();
    expect(node.getAttribute('data-traced')).toBe(traces ? null : 'true');
  } finally { canvas.destroy(); host.remove(); }
});

it('keeps explicit clearTraceOnPaneClick when traceOnSelect is false', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, graph, { jumps: false, traceOnSelect: false, clearTraceOnPaneClick: true } as unknown as Parameters<typeof createWorkflowCanvas>[2]);
  try {
    const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!; node.click(); expect(node.getAttribute('data-traced')).toBeNull();
    canvas.trace('a', { direction: 'out', depth: 'all' }); host.querySelector<HTMLElement>('.graphkit-canvas')!.click();
    expect(node.getAttribute('data-traced')).toBeNull();
  } finally { canvas.destroy(); host.remove(); }
});

it('pins a selected controlled node on an unmodified click, but not on modifier selection', () => {
  const host = document.createElement('div'); document.body.append(host);
  const selected = { ...graph, nodes: graph.nodes.map(node => ({ ...node, selected: node.id === 'a' })) };
  const canvas = createWorkflowCanvas(host, selected, { jumps: false, controlled: { nodes: true }, traceOnSelect: true } as unknown as Parameters<typeof createWorkflowCanvas>[2]);
  try {
    const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    node.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true })); expect(node.getAttribute('data-traced')).toBeNull();
    node.click(); expect(node.getAttribute('data-traced')).toBe('true');
  } finally { canvas.destroy(); host.remove(); }
});

it('retains explicit trace direction and depth after pane clear for the next selected node', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, graph, { jumps: false, traceOnSelect: true } as unknown as Parameters<typeof createWorkflowCanvas>[2]);
  try {
    canvas.trace('a', { direction: 'out', depth: 'all' });
    host.querySelector<HTMLElement>('.graphkit-canvas')!.click();
    const a = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    const b = host.querySelector<HTMLElement>('[data-node-id="b"]')!;
    b.click(); expect(b.getAttribute('data-traced')).toBe('true'); expect(a.getAttribute('data-traced')).toBe('false');
  } finally { canvas.destroy(); host.remove(); }
});

it('does not pin a deferred selection until a later click after the host commits it', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, graph, { jumps: false, controlled: { nodes: true }, traceOnSelect: true } as unknown as Parameters<typeof createWorkflowCanvas>[2]);
  try {
    const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    node.click(); expect(node.getAttribute('data-traced')).toBeNull();
    canvas.setGraph({ ...graph, nodes: graph.nodes.map(item => ({ ...item, selected: item.id === 'a' })) });
    expect(node.getAttribute('data-traced')).toBeNull(); node.click(); expect(node.getAttribute('data-traced')).toBe('true');
  } finally { canvas.destroy(); host.remove(); }
});

it('preserves depth all across clear and a later pin', () => {
  const host = document.createElement('div'); document.body.append(host);
  const chain = { nodes: [...graph.nodes, { id: 'c', label: 'C', position: { x: 500, y: 0 } }], edges: [...graph.edges, { id: 'bc', source: 'b', target: 'c' }] };
  const canvas = createWorkflowCanvas(host, chain, { jumps: false, traceOnSelect: true } as unknown as Parameters<typeof createWorkflowCanvas>[2]);
  try {
    canvas.trace('b', { direction: 'out', depth: 'all' }); host.querySelector<HTMLElement>('.graphkit-canvas')!.click();
    host.querySelector<HTMLElement>('[data-node-id="a"]')!.click();
    expect(host.querySelector('[data-node-id="c"]')?.getAttribute('data-traced')).toBe('true');
  } finally { canvas.destroy(); host.remove(); }
});

it('pins after a committed focusNode selection and keeps explicit trace options', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, graph, { jumps: false, traceOnSelect: true } as unknown as Parameters<typeof createWorkflowCanvas>[2]);
  try {
    expect(canvas.focusNode('a', { trace: { direction: 'out', depth: 'all' } })).toBe(true);
    expect(host.querySelector('[data-node-id="a"]')?.getAttribute('data-traced')).toBe('true');
    canvas.clearTrace(); canvas.focusNode('b'); expect(host.querySelector('[data-node-id="a"]')?.getAttribute('data-traced')).toBe('false');
  } finally { canvas.destroy(); host.remove(); }
});

it('pins the committed keyboard navigation target', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, graph, { jumps: false, traceOnSelect: true } as unknown as Parameters<typeof createWorkflowCanvas>[2]);
  try {
    const a = host.querySelector<HTMLElement>('[data-node-id="a"]')!; a.focus();
    a.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(canvas.getSnapshot().nodes.find(node => node.id === 'b')?.selected).toBe(true);
    expect(host.querySelector('[data-node-id="b"]')?.getAttribute('data-traced')).toBe('true');
  } finally { canvas.destroy(); host.remove(); }
});

it('does not pin focus when its viewport proposal is rejected or selection is deferred', () => {
  for (const options of [{ navigation: { controlled: true, request: () => 'reject' as const } }, { controlled: { nodes: true } }]) {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, graph, { ...options, jumps: false, traceOnSelect: true } as unknown as Parameters<typeof createWorkflowCanvas>[2]);
    try { canvas.focusNode('a'); expect(host.querySelector('[data-node-id="a"]')?.getAttribute('data-traced')).toBeNull(); }
    finally { canvas.destroy(); host.remove(); }
  }
});

it.each([false, true])('clears a manual trace on pane click independently of selection ownership (controlled=%s)', controlled => {
  const host = document.createElement('div'); document.body.append(host);
  const selected = { ...graph, nodes: graph.nodes.map(node => ({ ...node, selected: node.id === 'a' })) };
  const canvas = createWorkflowCanvas(host, selected, { jumps: false, controlled: { nodes: controlled }, traceOnSelect: false, clearTraceOnPaneClick: true });
  try {
    canvas.trace('a', { direction: 'out', depth: 1 });
    host.querySelector<HTMLElement>('.graphkit-canvas')!.click();
    expect(host.querySelector<HTMLElement>('[data-workflow-trace]')!.hidden).toBe(true);
    expect(canvas.getSelectedNodes().map(node => node.id)).toEqual(controlled ? ['a'] : []);
  } finally { canvas.destroy(); host.remove(); }
});

it('preserves a manual trace when pane clearing is explicitly disabled', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, graph, { jumps: false, traceOnSelect: true, clearTraceOnPaneClick: false });
  try {
    canvas.trace('a', { direction: 'out', depth: 1 });
    host.querySelector<HTMLElement>('.graphkit-canvas')!.click();
    expect(host.querySelector<HTMLElement>('[data-workflow-trace]')!.hidden).toBe(false);
  } finally { canvas.destroy(); host.remove(); }
});

it('leaves the trace untouched when a host prevents the pane click', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, graph, { jumps: false, clearTraceOnPaneClick: true });
  try {
    canvas.trace('a', { direction: 'out', depth: 1 });
    host.addEventListener('click', event => event.preventDefault(), { capture: true });
    host.querySelector<HTMLElement>('.graphkit-canvas')!.click();
    expect(host.querySelector<HTMLElement>('[data-workflow-trace]')!.hidden).toBe(false);
  } finally { canvas.destroy(); host.remove(); }
});

it('does not clear a replacement trace created by a selection proposal listener', () => {
  const host = document.createElement('div'); document.body.append(host);
  const selected = { ...graph, nodes: graph.nodes.map(node => ({ ...node, selected: node.id === 'a' })) };
  const canvas = createWorkflowCanvas(host, selected, { jumps: false, controlled: { nodes: true }, clearTraceOnPaneClick: true });
  const off = canvas.graphState.subscribeProposals(event => { if (event.collection === 'nodes') canvas.trace('b', { direction: 'in', depth: 1 }); });
  try {
    canvas.trace('a', { direction: 'out', depth: 1 });
    host.querySelector<HTMLElement>('.graphkit-canvas')!.click();
    expect(host.querySelector('[data-node-id="b"]')?.getAttribute('data-traced')).toBe('true');
    expect(host.querySelector('[data-workflow-trace]')?.textContent).toContain('b');
  } finally { off(); canvas.destroy(); host.remove(); }
});

it('rejects a non-boolean pane trace policy', () => {
  const host = document.createElement('div');
  expect(() => createWorkflowCanvas(host, graph, { clearTraceOnPaneClick: 'yes' } as unknown as Parameters<typeof createWorkflowCanvas>[2])).toThrow(/pane trace/i);
});
it('traces with remembered direction and depth when options are omitted', () => {
  const host = document.createElement('div'); document.body.append(host);
  const chain = { nodes: [...graph.nodes, { id: 'c', label: 'C', position: { x: 500, y: 0 } }], edges: [...graph.edges, { id: 'bc', source: 'b', target: 'c' }] };
  const canvas = createWorkflowCanvas(host, chain, { jumps: false });
  try {
    const initial = canvas.trace('b');
    expect([...initial!.nodes].sort()).toEqual(['a', 'b', 'c']);
    canvas.trace('b', { direction: 'out', depth: 'all' });
    canvas.clearTrace();
    const remembered = canvas.trace('a');
    expect([...remembered!.nodes].sort()).toEqual(['a', 'b', 'c']);
    expect(host.querySelector('[data-trace-direction="out"]')?.getAttribute('aria-pressed')).toBe('true');
    expect((host.querySelector('[data-trace-all]') as HTMLInputElement).checked).toBe(true);
  } finally { canvas.destroy(); host.remove(); }
});

it('does not replace remembered trace settings for an unknown node', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, graph, { jumps: false });
  try {
    canvas.trace('a', { direction: 'out', depth: 'all' });
    expect(canvas.trace('missing')).toBeNull();
    canvas.clearTrace();
    const result = canvas.trace('b');
    expect([...result!.nodes]).toEqual(['b']);
    expect(host.querySelector('[data-trace-direction="out"]')?.getAttribute('aria-pressed')).toBe('true');
  } finally { canvas.destroy(); host.remove(); }
});

it('keeps a newer reentrant trace and its settings when using omitted options', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, graph, { jumps: false });
  let armed = false;
  try {
    canvas.setTexts({ trace: { status: (id, count, total) => {
      if (armed) { armed = false; canvas.trace('b', { direction: 'in', depth: 'all' }); }
      return `Tracing ${id}: ${count}/${total}`;
    } } });
    canvas.trace('a', { direction: 'out', depth: 1 });
    armed = true;
    canvas.trace('a');
    expect(host.querySelector('[data-trace-direction="in"]')?.getAttribute('aria-pressed')).toBe('true');
    canvas.clearTrace();
    const result = canvas.trace('b');
    expect([...result!.nodes].sort()).toEqual(['a', 'b']);
    expect((host.querySelector('[data-trace-all]') as HTMLInputElement).checked).toBe(true);
  } finally { canvas.destroy(); host.remove(); }
});

it('traces with omitted options without proposing changes to a controlled graph', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, graph, { jumps: false, controlled: { nodes: true, edges: true } });
  const proposals: unknown[] = []; const off = canvas.graphState.subscribeProposals(event => proposals.push(event));
  try {
    const before = canvas.getSnapshot();
    expect([...canvas.trace('a')!.nodes].sort()).toEqual(['a', 'b']);
    expect(canvas.getSnapshot()).toEqual(before);
    expect(proposals).toEqual([]);
  } finally { off(); canvas.destroy(); host.remove(); }
});

it.each(['trace', 'focus'] as const)('isolates loop options passed to %s from later host mutation', operation => {
  const host = document.createElement('div'); document.body.append(host);
  const chain = { nodes: [...graph.nodes, { id: 'c', label: 'C', position: { x: 500, y: 0 } }], edges: [...graph.edges, { id: 'bc', source: 'b', target: 'c' }] };
  const canvas = createWorkflowCanvas(host, chain, { jumps: false });
  const loops = new Set(['bc']);
  try {
    const options = { direction: 'out' as const, depth: 'all' as const, loops };
    if (operation === 'trace') canvas.trace('a', options); else canvas.focusNode('a', { trace: options });
    expect(host.querySelector('[data-node-id="c"]')?.getAttribute('data-traced')).toBe('false');
    loops.clear();
    canvas.graphState.updateNode('b', { label: 'updated' });
    expect(host.querySelector('[data-node-id="c"]')?.getAttribute('data-traced')).toBe('false');
    canvas.clearTrace();
    expect(canvas.trace('a')!.nodes.has('c')).toBe(false);
  } finally { canvas.destroy(); host.remove(); }
});

it('does not overwrite a reentrant trace while copying host loop options', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, graph, { jumps: false });
  const loops = new Set<string>();
  loops[Symbol.iterator] = function () {
    canvas.trace('b', { direction: 'in', depth: 1 });
    return Set.prototype[Symbol.iterator].call(this);
  };
  try {
    expect(canvas.trace('a', { direction: 'out', depth: 'all', loops })).toBeNull();
    expect(host.querySelector('[data-workflow-trace]')?.textContent).toContain('b');
    expect(host.querySelector('[data-trace-direction="in"]')?.getAttribute('aria-pressed')).toBe('true');
  } finally { canvas.destroy(); host.remove(); }
});

it('snapshots focus trace loops before notifying selection listeners', () => {
  const host = document.createElement('div'); document.body.append(host);
  const chain = { nodes: [...graph.nodes, { id: 'c', label: 'C', position: { x: 500, y: 0 } }], edges: [...graph.edges, { id: 'bc', source: 'b', target: 'c' }] };
  const canvas = createWorkflowCanvas(host, chain, { jumps: false, controlled: { nodes: true } });
  const loops = new Set(['bc']); const off = canvas.graphState.subscribeProposals(() => loops.clear());
  try {
    expect(canvas.focusNode('a', { trace: { direction: 'out', depth: 'all', loops } })).toBe(true);
    expect(loops.size).toBe(0);
    expect(host.querySelector('[data-node-id="c"]')?.getAttribute('data-traced')).toBe('false');
  } finally { off(); canvas.destroy(); host.remove(); }
});

it('stops focus if copying its loop options reenters trace', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, graph, { jumps: false });
  const loops = new Set<string>();
  loops[Symbol.iterator] = function () {
    canvas.trace('b', { direction: 'in', depth: 1 });
    return Set.prototype[Symbol.iterator].call(this);
  };
  try {
    expect(canvas.focusNode('a', { trace: { direction: 'out', depth: 'all', loops } })).toBe(false);
    expect(host.querySelector('[data-workflow-trace]')?.textContent).toContain('b');
    expect(canvas.getSelectedNodes()).toEqual([]);
  } finally { canvas.destroy(); host.remove(); }
});

it.each(['explicit', 'selection'] as const)('preserves a newer trace from a focus listener with %s trace', mode => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, graph, { jumps: false, traceOnSelect: true });
  try {
    const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    node.addEventListener('focus', () => canvas.trace('b', { direction: 'in', depth: 'all' }), { once: true });
    expect(canvas.focusNode('a', mode === 'explicit' ? { trace: { direction: 'out', depth: 1 } } : undefined)).toBe(true);
    expect(host.querySelector('[data-workflow-trace]')?.textContent).toContain('b');
    expect(host.querySelector('[data-trace-direction="in"]')?.getAttribute('aria-pressed')).toBe('true');
  } finally { canvas.destroy(); host.remove(); }
});

it('respects a focus listener clearing an initially absent trace', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, graph, { jumps: false });
  try {
    host.querySelector<HTMLElement>('[data-node-id="a"]')!.addEventListener('focus', () => canvas.clearTrace(), { once: true });
    expect(canvas.focusNode('a', { trace: { direction: 'out', depth: 1 } })).toBe(true);
    expect(host.querySelector<HTMLElement>('[data-workflow-trace]')!.hidden).toBe(true);
  } finally { canvas.destroy(); host.remove(); }
});

it.each([false, true])('reveals hovered nodes and visible neighbors without changing trace membership (controlled=%s)', controlled => {
  const host = document.createElement('div'); document.body.append(host);
  const nodes = ['a', 'b', 'c', 'd', 'e'].map((id, index) => ({ id, label: id, position: { x: index * 250, y: 0 } }));
  const edges = [{ id: 'ab', source: 'a', target: 'b' }, { id: 'cd', source: 'c', target: 'd' }, { id: 'ce', source: 'c', target: 'e', hidden: true }];
  const canvas = createWorkflowCanvas(host, { nodes, edges }, { jumps: false, controlled: { nodes: controlled, edges: controlled } });
  const node = (id: string) => host.querySelector<HTMLElement>(`[data-node-id="${id}"]`)!;
  try {
    node('d').style.setProperty('opacity', '0.7', 'important');
    canvas.trace('a', { direction: 'out', depth: 'all' });
    expect(node('c').style.opacity).toBe('0.35');
    node('c').dispatchEvent(new Event('pointerenter'));
    expect(node('c').style.opacity).toBe('');
    expect(node('d').style.opacity).toBe('0.7');
    expect(node('d').style.getPropertyPriority('opacity')).toBe('important');
    expect(node('e').style.opacity).toBe('0.35');
    expect(node('d').dataset.traced).toBe('false');
    node('c').dispatchEvent(new Event('pointerleave'));
    expect(node('c').style.opacity).toBe('0.35');
    expect(node('d').style.opacity).toBe('0.35');
    canvas.clearTrace();
    expect(node('d').style.opacity).toBe('0.7');
    expect(node('d').style.getPropertyPriority('opacity')).toBe('important');
  } finally { canvas.destroy(); host.remove(); }
});

it('updates hovered neighbors when edge visibility changes', () => {
  const host = document.createElement('div'); document.body.append(host);
  const nodes = ['a', 'b', 'c'].map((id, index) => ({ id, label: id, position: { x: index * 250, y: 0 } }));
  const canvas = createWorkflowCanvas(host, { nodes, edges: [{ id: 'bc', source: 'b', target: 'c' }] }, { jumps: false });
  const node = (id: string) => host.querySelector<HTMLElement>(`[data-node-id="${id}"]`)!;
  try {
    canvas.trace('a', { direction: 'out', depth: 1 });
    node('b').dispatchEvent(new Event('pointerenter'));
    expect(node('c').style.opacity).toBe('');
    canvas.graphState.updateEdge('bc', { hidden: true });
    expect(node('c').style.opacity).toBe('0.35');
    canvas.graphState.updateEdge('bc', { hidden: false });
    expect(node('c').style.opacity).toBe('');
  } finally { canvas.destroy(); host.remove(); }
});
