import assert from 'node:assert/strict';
import { runFixture } from './s63-harness.mjs';
// F26: CONTROLLED=1 runs the same sequence on a controlled-nodes canvas updated through setGraph.
const o = await runFixture('s63-route-invalidation.browser.fixture.ts', process.env.CONTROLLED ? 'controlled' : ''); console.log(JSON.stringify(o));
assert.equal(o.error, undefined);
const s = Object.fromEntries(o.states.map(x => [x.tag, x]));
for (const x of o.states) { assert.ok(x.route, `${x.tag}: route exists`); assert.equal(x.d, x.route, `${x.tag}: rendered d equals current route`); assert.equal(x.clears, true, `${x.tag}: rendered path clears every non-endpoint box`); }
assert.notEqual(s['initial-blocked'].route, o.free, 'blocked route detours');
assert.equal(s.added.route, s['initial-blocked'].route, 'add restores the same detour');
assert.equal(s['moved-away'].route, o.free, 'moving the obstacle away invalidates the detour');
assert.notEqual(s['moved-back'].route, o.free, 'moving back re-routes');
assert.equal(s['shrunk-clear'].route, o.free, 'resize off the corridor invalidates the detour');
assert.notEqual(s['resized-blocking'].route, o.free, 'resize into the corridor re-routes');
assert.notEqual(s['grown-over-detour'].route, s['resized-blocking'].route, 'growing over the current detour re-routes');
console.log('F26 route invalidation: move, resize, add and remove re-route.');
