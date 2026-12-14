import { describe, expect, it, vi } from 'vitest';
import { exportWorkflowPng, PngCanvasCapacityError } from '../export-png.js';

const graph = {
  nodes: [{ id: 'a', x: -50, y: 10, width: 40, height: 30, label: '<Start>' }, { id: 'b', x: 200, y: 110, width: 40, height: 30, label: 'End' }],
  edges: [{ id: 'e', path: 'M -10 25 C 20 -100 200 -100 200 125', bounds: { x: -10, y: -100, width: 210, height: 225 } }],
  theme: { background: '#fff', nodeFill: '#fff', nodeBorder: '#333', nodeText: '#111', edge: '#333', font: '16px sans-serif' },
};

describe('PNG export', () => {
  it('passes complete graph bounds and escaped graph content to the host rasterizer', async () => {
    const output = new Blob(['png'], { type: 'image/png' });
    const rasterize = vi.fn().mockResolvedValue(output);
    expect(await exportWorkflowPng(graph, { rasterize })).toBe(output);
    const [svg, width, height] = rasterize.mock.calls[0]!;
    expect(width).toBe(676); // (-50 - 24) to (240 + 24), at scale 2
    expect(height).toBe(576); // (-100 - 24) to (140 + 24), at scale 2
    expect(svg).toContain('viewBox="-74 -124 338 288"');
    expect(svg).toContain('&lt;Start&gt;');
    expect(svg).toContain(graph.edges[0]!.path);
    expect(svg).toContain('End');
  });

  it('rejects an empty graph instead of reporting a blank image as success', async () => {
    const rasterize = vi.fn().mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
    await expect(exportWorkflowPng({ ...graph, nodes: [], edges: [] }, { rasterize })).rejects.toThrow(/empty/i);
    expect(rasterize).not.toHaveBeenCalled();
  });

  it('renders host-provided complete SVG scene and reports scale', async () => {
    const rasterize = vi.fn().mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
    const onReport = vi.fn();
    await exportWorkflowPng({ ...graph, sceneSvg: '<g data-custom="card"><circle r="5"/></g>' }, { rasterize, scale: 1.5, onReport });
    const svg = rasterize.mock.calls[0]![0] as string;
    expect(svg).toContain('<g data-custom="card"><circle r="5"/></g>');
    expect(svg).not.toContain('&lt;Start&gt;');
    expect(svg).not.toContain('<marker id="arrow"');
    expect(onReport).toHaveBeenCalledWith({ requestedScale: 1.5, effectiveScale: 1.5, fontFallback: null, labelBoundsVerified: null });
  });

  it('retries browser capacity failures at a lower scale and reports the actual result', async () => {
    const rasterize = vi.fn().mockRejectedValueOnce(new PngCanvasCapacityError()).mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
    const onReport = vi.fn();
    await exportWorkflowPng({ ...graph, fontFallback: true }, { rasterize, scale: 2, onReport });
    expect(rasterize).toHaveBeenCalledTimes(2);
    expect(rasterize.mock.calls[1]![1]).toBeLessThan(rasterize.mock.calls[0]![1]);
    expect(onReport).toHaveBeenCalledWith(expect.objectContaining({ requestedScale: 2, effectiveScale: expect.any(Number), fontFallback: true }));
    expect(onReport.mock.calls[0]![0].effectiveScale).toBeLessThan(2);
  });

  it('rebuilds a scale-aware scene for each capacity retry', async () => {
    const factory = vi.fn(({ pixelWidth }: { pixelWidth: number }) => ({ svg: `<g data-pixels="${pixelWidth}"/>`, markerImageResampled: pixelWidth < 676 }));
    const rasterize = vi.fn().mockRejectedValueOnce(new PngCanvasCapacityError()).mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
    const onReport = vi.fn();
    await exportWorkflowPng({ ...graph, sceneSvg: '<g id="fallback"/>', sceneSvgFactory: factory }, { rasterize, onReport });
    expect(factory).toHaveBeenCalledTimes(2);
    for (let index = 0; index < 2; index++) {
      const context = factory.mock.calls[index]![0];
      expect(rasterize.mock.calls[index]![0]).toContain(`data-pixels="${context.pixelWidth}"`);
      expect(rasterize.mock.calls[index]![0]).not.toContain('id="fallback"');
      expect(context.pixelWidth).toBe(rasterize.mock.calls[index]![1]);
    }
    expect(factory.mock.calls[1]![0].pixelWidth).toBeLessThan(factory.mock.calls[0]![0].pixelWidth);
    expect(onReport).toHaveBeenCalledOnce();
    expect(onReport).toHaveBeenCalledWith(expect.objectContaining({ labelBoundsVerified: null, markerImageResampled: true }));
  });

  it('propagates scene factory failures and cancels a pending factory', async () => {
    const rasterize = vi.fn(async () => new Blob(['png'], { type: 'image/png' })); const failure = new Error('scene failed');
    await expect(exportWorkflowPng({ ...graph, sceneSvgFactory: () => { throw failure; } }, { rasterize })).rejects.toBe(failure);
    expect(rasterize).not.toHaveBeenCalled();
    const controller = new AbortController();
    const pending = exportWorkflowPng({ ...graph, sceneSvgFactory: () => new Promise<string>(() => {}) }, { rasterize, signal: controller.signal });
    controller.abort(new Error('factory cancelled'));
    await expect(pending).rejects.toThrow('factory cancelled'); expect(rasterize).not.toHaveBeenCalled();
  });

  it('preserves a host-verified absence of font fallback', async () => {
    const rasterize = vi.fn().mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
    const onReport = vi.fn();
    await exportWorkflowPng({ ...graph, fontFallback: false }, { rasterize, onReport });
    expect(onReport).toHaveBeenCalledWith(expect.objectContaining({ fontFallback: false }));
  });

  it('stops retrying when even one pixel cannot be allocated', async () => {
    const rasterize = vi.fn().mockRejectedValue(new PngCanvasCapacityError());
    await expect(exportWorkflowPng(graph, { rasterize, scale: 0.001 })).rejects.toThrow(/capacity/i);
    expect(rasterize).toHaveBeenCalledTimes(1);
  });

  it('includes custom scene details outside node and edge bounds', async () => {
    const rasterize = vi.fn().mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
    await exportWorkflowPng({ ...graph, extraBounds: [{ x: -200, y: 0, width: 10, height: 10 }] }, { rasterize });
    expect(rasterize.mock.calls[0]![0]).toContain('viewBox="-224 -124 488 288"');
  });

  it('rejects promptly on cancellation during rasterization', async () => {
    const controller = new AbortController();
    const rasterize = vi.fn(() => new Promise<Blob>(() => {}));
    const result = exportWorkflowPng(graph, { rasterize, signal: controller.signal });
    controller.abort(new Error('cancelled by host'));
    await expect(result).rejects.toThrow('cancelled by host');
  });

  it('rejects unsupported format and invalid geometry', async () => {
    const rasterize = vi.fn();
    await expect(exportWorkflowPng(graph, { rasterize, format: 'svg' as 'png' })).rejects.toThrow(/png/i);
    await expect(exportWorkflowPng(graph, { rasterize, scale: 0 })).rejects.toThrow(/scale/i);
    await expect(exportWorkflowPng({ ...graph, edges: [{ ...graph.edges[0]!, bounds: { x: NaN, y: 0, width: 1, height: 1 } }] }, { rasterize })).rejects.toThrow(/bounds/i);
    expect(rasterize).not.toHaveBeenCalled();
  });

  it('propagates rasterizer failures and rejects non-PNG output', async () => {
    const failure = new Error('browser canvas unavailable');
    await expect(exportWorkflowPng(graph, { rasterize: async () => { throw failure; } })).rejects.toBe(failure);
    await expect(exportWorkflowPng(graph, { rasterize: async () => new Blob(['x'], { type: 'image/jpeg' }) })).rejects.toThrow(/png/i);
  });
});

it('includes host-measured fallback label bounds and reports whether every label was measured', async () => {
  const rasterize = vi.fn(async (_svg: string, _width: number, _height: number) => new Blob(['png'], { type: 'image/png' })); const report = vi.fn();
  const input = { nodes: [{ id: 'n', label: 'A long label', x: 0, y: 0, width: 10, height: 10 }], edges: [], theme: graph.theme };
  const measureNodeLabel = vi.fn(() => ({ x: 8, y: -5, width: 500, height: 20 })); await exportWorkflowPng(input, { rasterize, measureNodeLabel, onReport: report });
  expect(measureNodeLabel).toHaveBeenCalledOnce(); expect(rasterize.mock.calls[0]![0]).toContain('viewBox="-24 -29 556 68"'); expect(report).toHaveBeenCalledWith(expect.objectContaining({ labelBoundsVerified: true }));
  report.mockClear(); await exportWorkflowPng(input, { rasterize, onReport: report }); expect(report).toHaveBeenCalledWith(expect.objectContaining({ labelBoundsVerified: false }));
  report.mockClear(); await exportWorkflowPng({ ...input, nodes: [{ ...input.nodes[0]!, labelBounds: { x: 8, y: -5, width: 500, height: 20 } }] }, { rasterize, onReport: report }); expect(report).toHaveBeenCalledWith(expect.objectContaining({ labelBoundsVerified: true }));
});
it('aborts a pending host label measurement and propagates measurement errors', async () => {
  const input = { nodes: [{ id: 'n', label: 'Label', x: 0, y: 0, width: 10, height: 10 }], edges: [], theme: graph.theme }; const rasterize = vi.fn(async () => new Blob(['png'], { type: 'image/png' }));
  const controller = new AbortController(); const waiting = exportWorkflowPng(input, { rasterize, signal: controller.signal, measureNodeLabel: () => new Promise(() => {}) }); const cancelled = new Error('cancelled'); controller.abort(cancelled); await expect(waiting).rejects.toBe(cancelled); expect(rasterize).not.toHaveBeenCalled();
  const failure = new Error('measurement failed'); await expect(exportWorkflowPng(input, { rasterize, measureNodeLabel: () => { throw failure; } })).rejects.toBe(failure); expect(rasterize).not.toHaveBeenCalled();
  await expect(exportWorkflowPng(input, { rasterize, measureNodeLabel: () => ({ x: NaN, y: 0, width: 1, height: 1 }) })).rejects.toThrow(/bounds/i);
});

it('exports edge-only and bounded scene-only content without inventing nodes', async () => {
  const rasterize = vi.fn(async (_svg: string, _width: number, _height: number) => new Blob(['png'], {type:'image/png'}));
  const edge = {id:'edge', path:'M 0 0 L 40 20', bounds:{x:0,y:0,width:40,height:20}};
  await exportWorkflowPng({nodes:[], edges:[edge], theme:graph.theme}, {rasterize});
  expect(rasterize.mock.calls[0]![0]).toContain('M 0 0 L 40 20');
  await exportWorkflowPng({nodes:[], edges:[], extraBounds:[{x:0,y:0,width:20,height:10}], sceneSvg:'<circle r="4" />', theme:graph.theme}, {rasterize});
  expect(rasterize.mock.calls[1]![0]).toContain('<circle r="4" />');
  await expect(exportWorkflowPng({nodes:[], edges:[], extraBounds:[{x:0,y:0,width:20,height:10}], theme:graph.theme}, {rasterize})).rejects.toThrow(/empty/i);
  expect(rasterize).toHaveBeenCalledTimes(2);
});
