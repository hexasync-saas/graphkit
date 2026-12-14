// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasNode } from '../canvas.js';
import type { WorkflowFindOptionFactory } from '../find-control.js';

it('renders host find options and restores built-in rows on runtime replacement', () => {
  const host = document.createElement('div'); document.body.append(host); const disposed = vi.fn();
  const factory: WorkflowFindOptionFactory<WorkflowCanvasNode> = (container, context) => { container.textContent = `Custom ${context.node.label}`; return { update(next) { container.textContent = `Custom ${next.node.label}`; }, dispose: disposed }; };
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'Alpha', position: { x: 0, y: 0 } }], edges: [] }, { findRenderOption: factory });
  try {
    canvas.setFindOpen(true); const input = host.querySelector<HTMLInputElement>('[data-workflow-find] input')!;
    expect(host.querySelector('[data-workflow-find] [role=option]')?.textContent).toBe('Custom Alpha'); expect(document.activeElement).toBe(input);
    canvas.setFindRenderOption(null); expect(disposed).toHaveBeenCalledOnce(); expect(host.querySelector('[data-workflow-find] [role=option]')?.textContent).toBe('Alpha'); expect(document.activeElement).toBe(input);
    canvas.setFindRenderOption(() => ({ update() {}, dispose() {} })); expect(host.querySelector('[data-workflow-find] [role=option]')?.getAttribute('aria-label')).toBe('Alpha');
  } finally { canvas.destroy(); host.remove(); }
});
