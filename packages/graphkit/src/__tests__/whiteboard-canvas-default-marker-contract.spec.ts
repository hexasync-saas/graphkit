// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
import { WORKFLOW_DEFAULT_END_MARKER } from '../whiteboard-oriented-marker-hit.js';

it('describes the default end arrow the canvas renders, so the eraser model cannot drift from it', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b' }] }, { jumps: false });
  try {
    const path = host.querySelector<SVGPathElement>('[data-edge-id=e]')!;
    const marker = document.getElementById(path.getAttribute('marker-end')!.match(/#([^)]*)/)![1]!)!;
    const shape = marker.querySelector('path')!;
    const { viewBox, path: d, refX, refY, orient, markerUnits, outlineWidth, defaultSize } = WORKFLOW_DEFAULT_END_MARKER;
    expect({
      viewBox: marker.getAttribute('viewBox'), refX: marker.getAttribute('refX'), refY: marker.getAttribute('refY'), orient: marker.getAttribute('orient'),
      markerUnits: marker.getAttribute('markerUnits'), markerWidth: marker.getAttribute('markerWidth'), markerHeight: marker.getAttribute('markerHeight'),
      preserveAspectRatio: marker.getAttribute('preserveAspectRatio'), children: marker.childElementCount, d: shape.getAttribute('d'), outlined: !!shape.getAttribute('stroke') && shape.getAttribute('stroke') !== 'none', strokeWidth: shape.getAttribute('stroke-width'),
      join: shape.getAttribute('stroke-linejoin'), miterLimit: shape.getAttribute('stroke-miterlimit'), filled: !!shape.getAttribute('fill') && shape.getAttribute('fill') !== 'none',
    }).toEqual({
      viewBox: viewBox.join(' '), refX: String(refX), refY: String(refY), orient, markerUnits, markerWidth: String(defaultSize), markerHeight: String(defaultSize),
      preserveAspectRatio: null, children: 1, d, outlined: true, strokeWidth: String(outlineWidth), join: null, miterLimit: null, filled: true,
    });
  } finally { canvas.destroy(); host.remove(); }
});
