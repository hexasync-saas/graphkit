// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasNode } from '../canvas.js';

it('updates host node attributes and event listeners while preserving canvas-owned attributes', () => {
  const host = document.createElement('div'); document.body.append(host);
  const first = vi.fn(); const second = vi.fn();
  const node = { id: 'a', label: 'A', position: { x: 0, y: 0 }, ariaRole: 'group', domAttributes: { 'data-host-id': 'one', 'aria-description': 'Host description', onKeyup: first } } as WorkflowCanvasNode;
  const canvas = createWorkflowCanvas(host, { nodes: [node], edges: [] });
  try {
    const element = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    expect(element.getAttribute('role')).toBe('group');
    expect(element.getAttribute('data-host-id')).toBe('one');
    expect(element.getAttribute('aria-description')).toBe('Host description');
    element.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true })); expect(first).toHaveBeenCalledOnce();
    canvas.trace('a', { direction: 'out', depth: 1 }); expect(element.getAttribute('aria-description')).toBe('Included in trace');
    canvas.clearTrace(); expect(element.getAttribute('aria-description')).toBe('Host description');
    canvas.setGraph({ nodes: [{ ...node, ariaRole: undefined, domAttributes: { 'data-host-id': 'two', onKeyup: second } } as WorkflowCanvasNode], edges: [] });
    expect(element.getAttribute('role')).toBe('option'); expect(element.getAttribute('data-host-id')).toBe('two'); expect(element.hasAttribute('aria-description')).toBe(false);
    element.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true })); expect(first).toHaveBeenCalledOnce(); expect(second).toHaveBeenCalledOnce();
    canvas.destroy(); element.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true })); expect(second).toHaveBeenCalledOnce();
  } finally { canvas.destroy(); host.remove(); }
});

it('removes listeners when a node disappears, including in controlled graphs', () => {
  const host = document.createElement('div'); document.body.append(host); const handler = vi.fn();
  const node = { id: 'a', label: 'A', position: { x: 0, y: 0 }, domAttributes: { onKeyup: handler } } as WorkflowCanvasNode;
  const canvas = createWorkflowCanvas(host, { nodes: [node], edges: [] }, { controlled: { nodes: true } });
  try {
    const element = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    canvas.setGraph({ nodes: [], edges: [] }); element.dispatchEvent(new KeyboardEvent('keyup')); expect(handler).not.toHaveBeenCalled();
  } finally { canvas.destroy(); host.remove(); }
});

it.each([{ 'data-node-id': 'other' }, { onclick: 'alert(1)' }, { onClick: () => {} }, { style: 'display:none' }])('rejects reserved or unsafe attributes', attributes => {
  const host = document.createElement('div'); document.body.append(host);
  try { expect(() => createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, domAttributes: attributes } as WorkflowCanvasNode], edges: [] })).toThrow(/Unsupported node DOM/); }
  finally { host.remove(); }
});

it('rejects invalid attributes before setGraph or graph-state commits', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, domAttributes: { 'data-host': 'old' } }], edges: [] });
  try {
    const element = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    const bad = { ...canvas.getSnapshot().nodes[0]!, domAttributes: { 'data-node-id': 'other' } };
    expect(() => canvas.setGraph({ nodes: [bad], edges: [] })).toThrow(/Unsupported node DOM attribute/);
    expect(() => canvas.graphState.updateNode('a', { domAttributes: { onclick: 'alert(1)' } })).toThrow(/Unsupported node DOM event/);
    expect(canvas.getSnapshot().nodes[0]?.domAttributes).toEqual({ 'data-host': 'old' });
    expect(element.dataset.nodeId).toBe('a'); expect(element.dataset.host).toBe('old');
  } finally { canvas.destroy(); host.remove(); }
});

it('replaces a listener during dispatch without restoring the old one', () => {
  const host = document.createElement('div'); document.body.append(host); const next = vi.fn();
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }], edges: [] });
  const previous = vi.fn(() => canvas.graphState.updateNode('a', { domAttributes: { onKeyup: next, 'aria-description': 'updated' } }));
  try {
    canvas.graphState.updateNode('a', { domAttributes: { onKeyup: previous } });
    const element = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    element.dispatchEvent(new KeyboardEvent('keyup')); element.dispatchEvent(new KeyboardEvent('keyup'));
    expect(previous).toHaveBeenCalledOnce(); expect(next).toHaveBeenCalledOnce();
    canvas.trace('a', { direction: 'out', depth: 1 }); canvas.clearTrace(); expect(element.getAttribute('aria-description')).toBe('updated');
  } finally { canvas.destroy(); host.remove(); }
});

it('supports capture, once and passive event modifiers without exposing reserved events', () => {
  const host = document.createElement('div'); document.body.append(host); const calls: string[] = [];
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, domAttributes: { onKeyupCaptureOnce: () => calls.push('capture'), onKeyupPassive: () => calls.push('bubble') } }], edges: [] });
  try {
    const element = host.querySelector<HTMLElement>('[data-node-id="a"]')!; const child = element.querySelector('span')!;
    child.addEventListener('keyup', () => calls.push('target'));
    child.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true })); child.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
    expect(calls).toEqual(['capture', 'target', 'bubble', 'target', 'bubble']);
    canvas.graphState.updateNode('a', { domAttributes: { onKeyupCaptureOnce: () => calls.push('replacement') } });
    child.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true })); expect(calls).not.toContain('replacement');
    canvas.graphState.updateNode('a', { domAttributes: {} }); canvas.graphState.updateNode('a', { domAttributes: { onKeyupCaptureOnce: () => calls.push('replacement') } });
    child.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true })); expect(calls.filter(value => value === 'replacement')).toHaveLength(1);
    expect(() => canvas.graphState.updateNode('a', { domAttributes: { onClickCapture: () => {} } })).toThrow(/Unsupported node DOM event/);
  } finally { canvas.destroy(); host.remove(); }
});

it('dispatches listener arrays in order and preserves explicitly named custom events', () => {
  const host = document.createElement('div'); document.body.append(host); const calls: string[] = [];
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, domAttributes: { 'on:CustomEvent': [() => calls.push('first'), (event: Event) => { calls.push('second'); event.stopImmediatePropagation(); }, () => calls.push('third')] } }], edges: [] });
  try {
    const element = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    element.dispatchEvent(new Event('customevent')); expect(calls).toEqual([]);
    element.dispatchEvent(new Event('CustomEvent')); expect(calls).toEqual(['first', 'second']);
    expect(() => canvas.graphState.updateNode('a', { domAttributes: { 'on:clickCapture': [() => {}] } })).toThrow(/Unsupported node DOM event/);
  } finally { canvas.destroy(); host.remove(); }
});
