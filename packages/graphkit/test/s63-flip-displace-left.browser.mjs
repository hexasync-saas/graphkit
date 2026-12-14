import assert from 'node:assert/strict';
import { runFixture } from './s63-harness.mjs';
// F25: LEFT push per source displace.ts (managed; CONTROLLED=1 for controlled), and the source collapsed-frame rule
// (group-frame.ts:160-163 "collapsed, it is the card alone"; lifecycle.ts:110 "a collapsed group has none").
const o = await runFixture('s63-flip-displace-left.browser.fixture.ts', process.env.CONTROLLED ? 'controlled' : ''); console.log(JSON.stringify(o));
assert.equal(o.error, undefined); assert.deepEqual(o.errors, []); assert.ok(o.outcomes.every(x => x === 'committed'), `outcomes ${o.outcomes}`);
const firstClear = (start, iv, fwd) => { let at = start; if (fwd) { iv.sort((p, q) => p[0] - q[0]); for (const [lo, hi] of iv) { if (lo >= at) break; if (hi > at) at = hi; } } else { iv.sort((p, q) => q[1] - p[1]); for (const [lo, hi] of iv) { if (hi <= at) break; if (lo < at) at = lo; } } return at; };
const sourcePush = (box, settled, gap) => { const v = [], h = []; for (const s of settled) { if (box.x < s.x + s.width + gap && s.x < box.x + box.width + gap) v.push([s.y - gap - box.height, s.y + s.height + gap]); if (box.y < s.y + s.height + gap && s.y < box.y + box.height + gap) h.push([s.x - gap - box.width, s.x + s.width + gap]); } const c = [{ x: box.x, y: firstClear(box.y, v, true) }, { x: firstClear(box.x, h, true), y: box.y }, { x: firstClear(box.x, h, false), y: box.y }, { x: box.x, y: firstClear(box.y, v, false) }]; const d = p => Math.abs(p.x - box.x) + Math.abs(p.y - box.y); let best = c[0]; for (const p of c) if (d(p) < d(best)) best = p; return best; };
const expected = sourcePush(o.before.outside, [o.expanded.g, o.before.far], 56);
assert.ok(expected.x < o.before.outside.x && expected.y === o.before.outside.y, `fixture: source rule must choose LEFT, got ${JSON.stringify(expected)}`);
assert.ok(Math.abs(o.expanded.outside.x - expected.x) <= 0.5 && Math.abs(o.expanded.outside.y - expected.y) <= 0.5, `outside ${JSON.stringify(o.expanded.outside)} vs source ${JSON.stringify(expected)}`);
assert.deepEqual(o.expanded.far, o.before.far, 'far node untouched');
assert.deepEqual(o.collapsed.outside, o.expanded.outside, 'collapse does not pull the pushed node back');
console.log(`F25 left push: outside ${o.before.outside.x} -> ${o.expanded.outside.x} = source ${expected.x}.`);
if (!process.env.SKIP_COLLAPSE_SIZE) {
  assert.deepEqual([o.collapsed.g.width, o.collapsed.g.height], [o.mounted.g.width, o.mounted.g.height], `re-collapsed group must be the card alone (${o.mounted.g.width}x${o.mounted.g.height}); rendered ${o.collapsed.g.width}x${o.collapsed.g.height}, node fields ${JSON.stringify(o.collapsed.gFields)}`);
  console.log('F25 re-collapse returns to the card size.');
}
