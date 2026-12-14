import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ReleaseTagError, versionFromTag } from '../releaseVersion.mjs';

test('a YYMM.DD.N tag is the version, with the day padding removed', () => {
  assert.equal(versionFromTag('2612.14.1'), '2612.14.1');
  assert.equal(versionFromTag('2612.04.2'), '2612.4.2');
  assert.equal(versionFromTag('v2612.4.3'), '2612.4.3');
});

test('a tag that is not a calendar release is refused', () => {
  for (const tag of ['', '2612.32.1', '2612.0.1', '2613.1.1', '2600.1.1', '2612.14.0', '0612.1.1', '1.2.3-beta', undefined]) {
    assert.throws(() => versionFromTag(tag), ReleaseTagError, `tag ${tag}`);
  }
});
