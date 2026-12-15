// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowLegend } from '../legend.js';

it('shows a decorative text mark in the branch-label example only when an edge has a label', () => {
  const host = document.createElement('div'); document.body.append(host);
  const nodes = [{ id: 'a' }, { id: 'b' }];
  const legend = createWorkflowLegend(host, { nodes, edges: [{ id: 'ab', source: 'a', target: 'b' }] }, { open: true });
  const row = () => [...host.querySelectorAll('li')].find(item => item.textContent?.includes('Branch label'));
  try {
    expect(row()).toBeUndefined();
    legend.update({ nodes, edges: [{ id: 'ab', source: 'a', target: 'b', label: 'yes' }] });
    const visual = row()!.firstElementChild!;
    expect(visual.getAttribute('aria-hidden')).toBe('true');
    const mark = visual.querySelector('line')!;
    expect(mark.getAttribute('stroke')).toBe('var(--graphkit-contrast-label, var(--graphkit-label-fg, var(--bh-diagram-edge-label-text)))');
    expect(mark.getAttribute('stroke-width')).toBe('2');
    legend.update({ nodes, edges: [{ id: 'ab', source: 'a', target: 'b', label: '' }] });
    expect(row()).toBeUndefined();
  } finally { legend.destroy(); host.remove(); }
});
