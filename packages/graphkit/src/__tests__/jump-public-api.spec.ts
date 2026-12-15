import { expect, test } from 'vitest';
import * as publicApi from '../index.js';
import * as jumps from '../jump-links.js';
import type { JumpEdge, JumpViewport } from '../index.js';

test('the jump barrel preserves its public API without exposing internal snapshot classification', () => {
  const exports = ['mainArrows', 'JUMP_DRAW_BACK', 'gapBetween', 'decideJumps', 'decideClearness', 'classifyJumps', 'groupJumpLinks', 'revealedJumpLinks', 'jumpViewport', 'fitJumpViewport', 'createJumpHistory'] as const;
  for (const name of exports) expect(publicApi[name]).toBe(jumps[name]);
  expect('classifyJumpsFromSnapshot' in publicApi).toBe(false);
  const edge: JumpEdge = { id: 'e', source: 'a', target: 'b' };
  const viewport: JumpViewport = { x: 0, y: 0, zoom: 1 };
  expect(publicApi.groupJumpLinks([edge], new Set(['e'])).outgoing.get('a')).toEqual([edge]);
  expect(publicApi.createJumpHistory().peek()).toBeUndefined();
  expect(viewport.zoom).toBe(1);
});
