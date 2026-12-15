// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it('includes hidden graph nodes in find results as the source find control does', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'visible', label: 'Visible', position: { x: 0, y: 0 } },
    { id: 'hidden', label: 'Hidden', position: { x: 200, y: 0 }, hidden: true },
  ], edges: [] });
  try {
    expect(canvas.search('hidden').map(node => node.id)).toEqual(['hidden']);
    canvas.setFindOpen(true); const input = host.querySelector<HTMLInputElement>('[data-workflow-find] input')!;
    input.value = 'hidden'; input.dispatchEvent(new Event('input', { bubbles: true }));
    expect([...host.querySelectorAll('[data-workflow-find] [role="option"]')].some(row => row.textContent?.includes('Hidden'))).toBe(true);
  } finally { canvas.destroy(); host.remove(); }
});
