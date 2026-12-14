// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it('resolves node events to the owned wrapper even when host content has a node ID', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 } },
    { id: 'b', label: 'B', position: { x: 300, y: 0 } },
  ], edges: [] });
  const click = vi.fn(); const context = vi.fn();
  canvas.on('nodeClick', click); canvas.on('nodeContextMenu', context);
  try {
    const node = [...host.querySelectorAll<HTMLElement>('[data-node-id]')].find(item => item.dataset.nodeId === 'a')!;
    const child = document.createElement('span'); child.dataset.nodeId = 'b'; node.append(child);
    child.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    child.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, composed: true }));
    expect(click).toHaveBeenCalledOnce(); expect(click.mock.calls[0]![0].target.node.id).toBe('a');
    expect(context).toHaveBeenCalledOnce(); expect(context.mock.calls[0]![0].target.node.id).toBe('a');
    const shadowHost = document.createElement('span'); node.append(shadowHost);
    const shadow = shadowHost.attachShadow({ mode: 'open' }); const inner = document.createElement('span'); inner.dataset.nodeId = 'b'; shadow.append(inner);
    inner.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(click).toHaveBeenCalledTimes(2); expect(click.mock.calls[1]![0].target.node.id).toBe('a');
    const button = document.createElement('button'); const buttonChild = document.createElement('span'); buttonChild.dataset.nodeId = 'b'; button.append(buttonChild); node.append(button);
    buttonChild.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(click).toHaveBeenCalledTimes(2);
    const nestedRoot = document.createElement('div'); nestedRoot.className = 'graphkit-canvas'; nestedRoot.append(document.createElement('span')); node.append(nestedRoot);
    nestedRoot.firstElementChild!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(click).toHaveBeenCalledTimes(2);
  } finally { canvas.destroy(); host.remove(); }
});
