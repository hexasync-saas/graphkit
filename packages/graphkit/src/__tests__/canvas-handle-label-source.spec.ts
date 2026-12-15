// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it('uses source-configured handle labels verbatim and honors callback precedence at runtime', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, handles: [
    { id: null, kind: 'source', side: 'right' }, { id: 'input', kind: 'target', side: 'left' },
  ] }], edges: [] }, { accessibility: { ariaLabelConfig: { 'handle.ariaLabel': 'Điểm kết nối' } } });
  const label = (kind: string) => host.querySelector(`[data-handle-kind="${kind}"]`)!.getAttribute('aria-label');
  try {
    expect(label('source')).toBe('Điểm kết nối'); expect(label('target')).toBe('Điểm kết nối');
    canvas.setAccessibility({ ariaLabelConfig: { 'handle.ariaLabel': 'Cổng cập nhật' } });
    expect(label('source')).toBe('Cổng cập nhật'); expect(label('target')).toBe('Cổng cập nhật');
    canvas.setTexts({ accessibility: { handle: (kind, id) => `Host ${kind} ${id ?? 'none'}` } });
    expect(label('source')).toBe('Host source none'); expect(label('target')).toBe('Host target input');
    canvas.setAccessibility({ ariaLabelConfig: { 'handle.ariaLabel': 'Khác' } }); expect(label('target')).toBe('Host target input');
    canvas.setTexts({}); expect(label('source')).toBe('Khác');
    canvas.setAccessibility({ ariaLabelConfig: { 'handle.ariaLabel': undefined } });
    expect(label('source')).toBe('source handle default'); expect(label('target')).toBe('target handle input');
  } finally { canvas.destroy(); host.remove(); }
});
