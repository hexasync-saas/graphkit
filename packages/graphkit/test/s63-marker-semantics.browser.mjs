import assert from 'node:assert/strict';
import { runFixture } from './s63-harness.mjs';
// F20 (WP-F): semantic marks per state vs the source oracle, token head size, label and failure-mark placement, off-trace sample.
const o = await runFixture('s63-marker-semantics.browser.fixture.ts'); console.log(JSON.stringify(o));
assert.equal(o.error, undefined); assert.ok(o.token > 0, 'flow.edge.marker token resolves');
const near = (a, b, eps, m) => assert.ok(Math.abs(a - b) <= eps, `${m}: ${a} vs ${b}`);
for (const r of o.rows) {
  const at = r.id;
  // start: source `diamond` = hollow 4-point closed shape at the source end; null = no start marker.
  if (r.oracle.start === 'diamond') { assert.ok(r.start && !r.start.dangling, `${at}: start marker`); assert.equal(r.start.fill, 'none', `${at}: hollow diamond`); assert.equal(r.start.points, 4); assert.equal(r.start.closedPath, true); }
  else assert.equal(r.start, null, `${at}: no start marker`);
  // end: source `open` = unfilled open chevron, `closed` = filled closed triangle.
  assert.ok(r.end && !r.end.dangling, `${at}: end marker`);
  if (r.oracle.end === 'open') { assert.equal(r.end.fill, 'none', `${at}: open head unfilled`); assert.equal(r.end.closedPath, false, `${at}: open head not closed`); }
  else { assert.notEqual(r.end.fill, 'none', `${at}: closed head filled`); assert.equal(r.end.fill, r.end.stroke, `${at}: fill = ink`); assert.equal(r.end.closedPath, true); }
  // decision 6: default heads follow the flow.edge.marker token in graph units.
  for (const m of [r.start, r.end]) if (m) { assert.equal(m.w, o.token, `${at}: head width = token`); assert.equal(m.h, o.token); assert.equal(m.units, 'userSpaceOnUse'); }
  // failure mark presence and source failureMarkAt placement (size 16, gap 4, left of the pill, same row).
  assert.equal(!!r.mark, r.oracle.failure, `${at}: failure mark presence`);
  if (r.mark) { near(r.mark.cx, r.label.x - r.label.pillW / 2 - 4 - 8, 0.5, `${at}: mark x`); near(r.mark.cy, r.label.y, 0.5, `${at}: mark row`); near(r.mark.size, 20 * 16 / 24, 0.1, `${at}: lucide circle r10 in a 16-unit icon`); }
  // label: pill and text centred on the router label point.
  near(r.label.pillCx, r.label.x, 0.5, `${at}: pill x`); near(r.label.pillCy, r.label.y, 0.5, `${at}: pill y`); near(r.label.textCx, r.label.x, 1, `${at}: text x`); near(r.label.textCy, r.label.y, 1, `${at}: text y`);
}
assert.equal(o.traced, true); assert.equal(o.tracedOpacity, '1', 'on-trace edge full opacity'); assert.equal(o.offOpacity, '0.18', 'off-trace edge dimmed 0.18 (source dimmed opacity)');
// Intentional divergence "Off-trace legend sample" (STATUS section 3): source uses color-mix with no opacity; vanilla uses presentation opacity 0.18.
assert.equal(o.legendFound, true); assert.equal(o.offSample.opacity, '0.18', 'off-trace legend sample: vanilla divergence, opacity 0.18');
console.log(`F20 marker semantics: ${o.rows.length} states match the source oracle; token head ${o.token}px; labels and failure marks placed per source.`);
