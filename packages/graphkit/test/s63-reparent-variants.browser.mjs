import assert from 'node:assert/strict';
import { runFixture } from './s63-harness.mjs';
// F36: MODE=collapse|resize|controlled (default: all three, sequentially).
for (const mode of process.env.MODE ? [process.env.MODE] : ['collapse', 'resize', 'controlled']) {
  const o = await runFixture('s63-reparent-variants.browser.fixture.ts', `mode=${mode}`); console.log(JSON.stringify(o));
  assert.equal(o.error, undefined);
  for (const k of ['reparent', 'undo', 'redo']) assert.equal(o[k], 'committed', `${mode} ${k}`);
  assert.equal(o.commit, true, `${mode} commit`); assert.equal(o.parentAfter, 'target'); assert.equal(o.parentAfterRedo, 'target');
  assert.deepEqual(o.after, o.before, `${mode}: screen anchor after reparent`); assert.deepEqual(o.afterUndo, o.before, `${mode}: after undo`); assert.deepEqual(o.afterRedo, o.before, `${mode}: after redo`);
  assert.equal(o.snapshotAfterUndo, true, `${mode}: undo restores exact snapshot`);
  for (const k of ['vpAfter', 'vpAfterUndo', 'vpAfterRedo']) assert.equal(o[k], true, `${mode}: viewport unchanged ${k}`);
  if (mode === 'collapse') { assert.equal(o.childHiddenBefore, true); assert.equal(o.childHiddenAfter, true, 'collapsed child stays hidden'); assert.equal(o.expandedAfter, false); }
  if (mode === 'resize') { assert.deepEqual(o.targetAfterUndo, o.targetBefore, 'undo restores target size'); assert.deepEqual(o.targetAfterRedo, o.targetAfter, 'redo reapplies resize'); assert.notDeepEqual(o.targetAfter, o.targetBefore); }
  if (mode === 'controlled') assert.equal(o.proposals, 0, 'reparent/undo/redo issue no viewport proposal');
  console.log(`F36 reparent ${mode}: anchor, undo and redo hold.`);
}
