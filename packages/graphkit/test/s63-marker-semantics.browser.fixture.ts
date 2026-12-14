import { createWorkflowCanvas } from '../src/canvas.js';
import { edgeMarks } from '../src/__tests__/edge-style-source.fixture.js';
// F20 browser evidence: per-state semantic marks against the verbatim source oracle (workflow-canvas 1374069 edgeMarks),
// default head size from the `flow.edge.marker` token (decision 6), source failureMarkAt placement next to the label pill,
// label centred on the router's label point, and the trace off-trace edge and legend sample.
const host = document.querySelector<HTMLElement>('#host')!; host.style.cssText = 'width:1000px;height:1000px;position:relative';
const states: { id: string; s: any }[] = [
  { id: 'plain', s: {} }, { id: 'possible', s: { possible: true } }, { id: 'context', s: { context: true } }, { id: 'both', s: { possible: true, context: true } },
  { id: 'failure', s: { failure: true } }, { id: 'failureTone', s: { failure: true, tone: 'blue' } }, { id: 'failureUnsafeTone', s: { failure: true, tone: '#336699' } },
  { id: 'reached', s: { execution: 'reached' } }, { id: 'unfinished', s: { execution: 'unfinished' } }, { id: 'failed', s: { execution: 'failed' } }, { id: 'notTaken', s: { execution: 'notTaken' } },
  { id: 'failureUnfinished', s: { failure: true, execution: 'unfinished' } }, { id: 'failureReached', s: { failure: true, execution: 'reached' } },
  { id: 'possibleFailed', s: { possible: true, context: true, execution: 'failed' } },
];
const nodes: any[] = []; const edges: any[] = [];
states.forEach(({ id, s }, i) => {
  nodes.push({ id: `${id}-a`, label: 'A', position: { x: 20, y: 20 + i * 70 }, width: 60, height: 30 }, { id: `${id}-b`, label: 'B', position: { x: 620, y: 20 + i * 70 }, width: 60, height: 30 });
  edges.push({ id, source: `${id}-a`, target: `${id}-b`, label: `L ${id}`, ...(s.failure ? { variant: 'failure' } : {}), ...(s.tone ? { tone: s.tone } : {}), ...(s.possible ? { possible: true } : {}), ...(s.context ? { context: true } : {}), ...(s.execution ? { execution: s.execution } : {}) });
});
const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
const markerOf = (path: SVGPathElement, suffix: 'start' | 'end') => {
  const ref = path.getAttribute(`marker-${suffix}`); if (!ref) return null;
  const m = document.getElementById(ref.slice(5, -1)) as SVGMarkerElement | null; if (!m) return { dangling: true };
  const shape = m.querySelector('path')!; const d = shape.getAttribute('d') ?? '';
  const pts = (d.match(/-?\d*\.?\d+/g) ?? []).length / 2;
  return { fill: shape.getAttribute('fill'), stroke: shape.getAttribute('stroke'), points: pts, closedPath: /z\s*$/i.test(d.trim()), w: Number(m.getAttribute('markerWidth')), h: Number(m.getAttribute('markerHeight')), units: m.getAttribute('markerUnits') };
};
(window as any).done = (async () => {
  try {
    await document.fonts.ready;
    const canvas = createWorkflowCanvas(host, { nodes, edges } as any, { jumps: false } as any);
    canvas.setViewport({ x: 0, y: 0, zoom: 1 }); await frame(); await frame();
    const probe = document.createElement('div'); probe.style.cssText = 'position:absolute;width:var(--bh-flow-edge-marker);height:0'; host.querySelector('.graphkit-canvas')!.append(probe);
    const token = probe.getBoundingClientRect().width; probe.remove();
    const rows = states.map(({ id, s }) => {
      const path = [...host.querySelectorAll<SVGPathElement>(`path[data-edge-id="${id}"]`)].find(p => p.getAttribute('d'))!;
      const route = canvas.getEdgeRoute(id)!;
      const text = host.querySelector<SVGTextElement>(`[data-edge-label="${id}"]`)!; const bg = host.querySelector<SVGRectElement>(`[data-edge-label-background="${id}"]`)!;
      const tb = text.getBBox(); const pill = { x: Number(bg.getAttribute('x')), y: Number(bg.getAttribute('y')), w: Number(bg.getAttribute('width')), h: Number(bg.getAttribute('height')) };
      const mark = host.querySelector<SVGGElement>(`[data-edge-failure="${id}"]`);
      const mb = mark?.getBoundingClientRect(); const sr = host.querySelector('svg')!.getBoundingClientRect();
      return { id, oracle: edgeMarks({ tone: s.tone, failure: !!s.failure, possible: s.possible, context: s.context, execution: s.execution }), start: markerOf(path, 'start'), end: markerOf(path, 'end'),
        label: { x: route.label.x, y: route.label.y, textCx: tb.x + tb.width / 2, textCy: tb.y + tb.height / 2, pillCx: pill.x + pill.w / 2, pillCy: pill.y + pill.h / 2, pillW: pill.w },
        mark: mb ? { cx: mb.x - sr.x + mb.width / 2, cy: mb.y - sr.y + mb.height / 2, size: mb.width } : null, opacity: getComputedStyle(path).opacity };
    });
    const trace = canvas.trace('plain-a'); await frame();
    const tracedOpacity = getComputedStyle([...host.querySelectorAll<SVGPathElement>('path[data-edge-id="plain"]')].find(p => p.getAttribute('d'))!).opacity;
    const offOpacity = getComputedStyle([...host.querySelectorAll<SVGPathElement>('path[data-edge-id="context"]')].find(p => p.getAttribute('d'))!).opacity;
    const legendButton = [...host.querySelectorAll<HTMLButtonElement>('button')].find(b => /legend/i.test(b.getAttribute('aria-label') ?? b.textContent ?? ''));
    legendButton?.click(); await frame();
    const legendText = [...host.querySelectorAll<HTMLElement>('*')].find(el => el.childElementCount === 0 && el.textContent === 'Off the trace');
    const row = legendText?.closest('[data-legend-row], li, div')?.parentElement ?? null;
    const sample = legendText ? [...(legendText.parentElement?.querySelectorAll<SVGPathElement>('path, line') ?? [])][0] : undefined;
    const offSample = sample ? { opacity: getComputedStyle(sample).opacity, attrOpacity: sample.getAttribute('opacity') ?? sample.style.opacity, stroke: sample.getAttribute('stroke') } : null;
    const legendHtml = legendText?.parentElement?.outerHTML.slice(0, 600);
    canvas.destroy();
    return JSON.stringify({ token, rows, traced: !!trace, tracedOpacity, offOpacity, legendFound: !!legendText, offSample, legendHtml, rowFound: !!row });
  } catch (error: any) { return JSON.stringify({ error: String(error?.stack ?? error) }); }
})();
