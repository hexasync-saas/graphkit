// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createWorkflowCanvas } from '../index';

describe('framework-neutral workflow canvas', () => {
  let host: HTMLElement;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
  });

  afterEach(() => {
    host.remove();
  });

  it('mounts the supplied nodes and directed edge as browser elements', () => {
    const canvas = createWorkflowCanvas(host, {
      nodes: [
        { id: 'source', label: 'Source', position: { x: 10, y: 20 } },
        { id: 'target', label: 'Target', position: { x: 200, y: 20 } },
      ],
      edges: [{ id: 'source-target', source: 'source', target: 'target' }],
    });

    expect(host.querySelector('[data-node-id="source"]')?.textContent).toContain('Source');
    expect(host.querySelector('[data-node-id="target"]')?.textContent).toContain('Target');
    const edge = host.querySelector('[data-edge-id="source-target"]');
    expect(edge).not.toBeNull();
    expect(edge?.namespaceURI).toBe('http://www.w3.org/2000/svg');
    canvas.destroy();
  });

  it('keeps labels as text instead of interpreting their markup', () => {
    const label = '<img src=x onerror="alert(1)">';
    const canvas = createWorkflowCanvas(host, {
      nodes: [{ id: 'unsafe-label', label, position: { x: 0, y: 0 } }],
      edges: [],
    });

    const node = host.querySelector('[data-node-id="unsafe-label"]');
    expect(node?.textContent).toContain(label);
    expect(node?.querySelector('img')).toBeNull();
    canvas.destroy();
  });

  it('renders self-loops and distinct parallel edges without dropping them', () => {
    const canvas = createWorkflowCanvas(host, {
      nodes: [
        { id: 'a', label: 'A', position: { x: 0, y: 0 } },
        { id: 'b', label: 'B', position: { x: 200, y: 0 } },
      ],
      edges: [
        { id: 'loop', source: 'a', target: 'a' },
        { id: 'first', source: 'a', target: 'b' },
        { id: 'second', source: 'a', target: 'b' },
      ],
    });

    const edges = [...host.querySelectorAll('[data-edge-id]')];
    expect(edges.map((edge) => edge.getAttribute('data-edge-id')).sort()).toEqual([
      'first', 'loop', 'second',
    ]);
    expect(edges.every((edge) => edge.namespaceURI === 'http://www.w3.org/2000/svg')).toBe(true);
    canvas.destroy();
  });

  it('destroys one canvas without removing host content or another instance', () => {
    const existing = document.createElement('p');
    existing.textContent = 'Host-owned content';
    host.append(existing);
    const otherHost = document.createElement('div');
    document.body.append(otherHost);
    const first = createWorkflowCanvas(host, {
      nodes: [{ id: 'first', label: 'First', position: { x: 0, y: 0 } }],
      edges: [],
    });
    const second = createWorkflowCanvas(otherHost, {
      nodes: [{ id: 'second', label: 'Second', position: { x: 0, y: 0 } }],
      edges: [],
    });

    first.destroy();
    expect(() => first.destroy()).not.toThrow();
    expect(host.contains(existing)).toBe(true);
    expect(host.querySelector('[data-node-id="first"]')).toBeNull();
    expect(otherHost.querySelector('[data-node-id="second"]')?.textContent).toContain('Second');

    second.destroy();
    otherHost.remove();
  });
});
