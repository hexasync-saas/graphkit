// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); });
const graph = () => ({ nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }], edges: [] });
it('toggles find, shortcuts and legend and updates their accessible state', () => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph());
  const find = host.querySelector<HTMLButtonElement>('button[aria-label="Find a node"]')!; const help = host.querySelector<HTMLButtonElement>('button[aria-label="Keyboard shortcuts"]')!; const legend = host.querySelector<HTMLButtonElement>('button[aria-label="Legend"]')!;
  expect(find.getAttribute('aria-expanded')).toBe('false'); find.click(); expect(find.getAttribute('aria-expanded')).toBe('true'); find.click(); expect(find.getAttribute('aria-expanded')).toBe('false');
  help.click(); expect(help.getAttribute('aria-expanded')).toBe('true'); canvas.setHelpOpen(false); expect(help.getAttribute('aria-expanded')).toBe('false');
  legend.click(); expect(legend.getAttribute('aria-pressed')).toBe('true'); legend.click(); expect(legend.getAttribute('aria-pressed')).toBe('false'); canvas.destroy();
});
it('downloads workflow.png by default and releases the object URL on destroy', async () => {
  const originalCreate = Object.getOwnPropertyDescriptor(URL, 'createObjectURL'); const originalRevoke = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
  const create = vi.fn(() => 'blob:test'); const revoke = vi.fn(); Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: create }); Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revoke });
  let clickedAnchor: HTMLAnchorElement | undefined; const clicks = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { clickedAnchor = this; });
  try {
    const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph()); vi.spyOn(canvas, 'exportPng').mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
    host.querySelector<HTMLButtonElement>('[aria-label="Export PNG"]')!.click(); await Promise.resolve(); await Promise.resolve(); expect(create).toHaveBeenCalledOnce(); expect(clicks).toHaveBeenCalledOnce();
    const anchor = clickedAnchor!; expect(anchor.download).toBe('workflow.png'); expect(anchor.href).toBe('blob:test'); canvas.destroy(); expect(revoke).toHaveBeenCalledWith('blob:test');
  } finally { if (originalCreate) Object.defineProperty(URL, 'createObjectURL', originalCreate); else Reflect.deleteProperty(URL, 'createObjectURL'); if (originalRevoke) Object.defineProperty(URL, 'revokeObjectURL', originalRevoke); else Reflect.deleteProperty(URL, 'revokeObjectURL'); }
});
it('searches card title, subtitle, caption and kind and refreshes results when the look changes', () => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'Fallback', position: { x: 0, y: 0 }, cardLook: { title: 'Read', subtitle: 'Invoice', caption: 'Source', kindLabel: 'Process' } }], edges: [] });
  canvas.setFindOpen(true); const input = host.querySelector<HTMLInputElement>('[data-workflow-find] input')!;
  for (const query of ['Read', 'Invoice', 'Source', 'Process']) { input.value = query; input.dispatchEvent(new Event('input', { bubbles: true })); expect(host.querySelector('[role="option"]')?.textContent).toContain('Read'); expect(canvas.search(query).map(node => node.id)).toEqual(['a']); }
  canvas.graphState.updateNode('a', { cardLook: { title: 'Lire', kindLabel: 'Étape' } }); input.value = 'Étape'; input.dispatchEvent(new Event('input', { bubbles: true })); expect(host.querySelector('[role="option"]')?.textContent).toContain('Lire'); expect(canvas.search('Read')).toEqual([]); canvas.destroy();
});
it('passes export options and reports to the host override, and can hide only export', async () => {
  const report = vi.fn(); const onReport = vi.fn(); const onExport = vi.fn(); const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, graph(), { viewerActions: { onExport, onExportReport: report, exportOptions: { scale: 2, onReport } } });
  const expected = { requestedScale: 2, effectiveScale: 1.5, fontFallback: false, labelBoundsVerified: null }; const blob = new Blob(['png'], { type: 'image/png' });
  const exporting = vi.spyOn(canvas, 'exportPng').mockImplementation(async settings => { expect(settings?.scale).toBe(2); settings?.onReport?.(expected); return blob; });
  host.querySelector<HTMLButtonElement>('[aria-label="Export PNG"]')!.click(); await Promise.resolve(); await Promise.resolve(); expect(exporting).toHaveBeenCalledOnce(); expect(onReport).toHaveBeenCalledWith(expected); expect(report).toHaveBeenCalledWith(expected); expect(onExport).toHaveBeenCalledWith(blob); canvas.destroy();
  const hiddenHost = document.createElement('div'); document.body.append(hiddenHost); const hidden = createWorkflowCanvas(hiddenHost, graph(), { viewerActions: { exportButton: false, onExport } }); expect(hiddenHost.querySelector('[aria-label="Export PNG"]')).toBeNull(); expect(hiddenHost.querySelector('[aria-label="Reset view"]')).not.toBeNull(); hidden.destroy();
});
it('runs the default layout through a host transaction and reports committed positions', async () => {
  const host = document.createElement('div'); document.body.append(host); const outcomes: string[] = []; const transaction = vi.fn((run: () => 'committed' | 'proposed' | 'cancelled') => run());
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 400, y: 400 } }, { id: 'b', label: 'B', position: { x: 400, y: 400 } }], edges: [{ id: 'e', source: 'a', target: 'b' }] }, { viewerActions: { layoutTransaction: transaction, onLayoutOutcome: outcome => outcomes.push(outcome) } });
  const before = canvas.getSnapshot(); host.querySelector<HTMLButtonElement>('[aria-label="Auto layout"]')!.click(); await vi.waitFor(() => expect(outcomes).toEqual(['committed'])); expect(transaction).toHaveBeenCalledOnce(); expect(canvas.getSnapshot().nodes.map(node => node.position)).not.toEqual(before.nodes.map(node => node.position)); canvas.destroy();
});
it('proposes default layout to a controlled host without committing it', async () => {
  const host = document.createElement('div'); document.body.append(host); const outcomes: string[] = []; const onChange = vi.fn();
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 400, y: 400 } }, { id: 'b', label: 'B', position: { x: 400, y: 400 } }], edges: [{ id: 'e', source: 'a', target: 'b' }] }, { controlled: { nodes: true }, onChange, viewerActions: { onLayoutOutcome: outcome => outcomes.push(outcome) } });
  const before = canvas.getSnapshot(); host.querySelector<HTMLButtonElement>('[aria-label="Auto layout"]')!.click(); await vi.waitFor(() => expect(outcomes).toEqual(['proposed'])); expect(onChange).toHaveBeenCalled(); expect(canvas.getSnapshot()).toEqual(before); canvas.destroy();
});
