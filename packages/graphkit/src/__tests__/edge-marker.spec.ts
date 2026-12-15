import { expect, it } from 'vitest';
import { requireWorkflowMarkerDefinitions, resolveWorkflowMarker } from '../edge-marker.js';

it('normalizes Vue Flow descriptors without mutating the host and preserves an explicit zero', () => {
  const input = { type: 'arrow' as const, color: null, width: 0, markerUnits: 'userSpaceOnUse' as const, orient: '-90deg', strokeWidth: 0 };
  const result = resolveWorkflowMarker(input, 'var(--bh-diagram-edge)');
  expect(result).toEqual({ kind: 'builtin', type: 'arrow', color: 'var(--bh-diagram-edge)', width: 0, height: 12.5, markerUnits: 'userSpaceOnUse', orient: '-90deg', strokeWidth: 0 });
  expect(input.color).toBeNull(); expect(Object.isFrozen(result)).toBe(true);
  expect(resolveWorkflowMarker({ type: 'arrowclosed', color: 'red' }, 'blue')).toMatchObject({ color: 'red', orient: 'auto-start-reverse', markerUnits: 'strokeWidth' });
});
it('treats all strings as local IDs and escapes characters without creating an external URL', () => {
  expect(resolveWorkflowMarker('arrow')).toEqual({ kind: 'reference', id: 'arrow', cssUrl: 'url("#arrow")' });
  expect(resolveWorkflowMarker('space #"%漢')).toEqual({ kind: 'reference', id: 'space #"%漢', cssUrl: 'url("#space%20%23%22%25%E6%BC%A2")' });
  expect(resolveWorkflowMarker('https://example.test/a')).toMatchObject({ kind: 'reference', cssUrl: 'url("#https%3A%2F%2Fexample.test%2Fa")' });
  expect(resolveWorkflowMarker('')).toEqual({ kind: 'none' }); expect(() => resolveWorkflowMarker('bad\nname')).toThrow(TypeError);
});
it('validates geometry and orientation before any rendering', () => {
  for (const orient of ['0', '+10.5deg', '-1rad', '.25turn', '100grad', 'auto']) expect(resolveWorkflowMarker({ type: 'arrow', orient })).toMatchObject({ orient });
  for (const orient of ['url(x)', 'NaN', '1e999', '0deg;display:none']) expect(() => resolveWorkflowMarker({ type: 'arrow', orient })).toThrow(TypeError);
  expect(() => resolveWorkflowMarker({ type: 'arrow', markerUnits: 'bad' as 'strokeWidth' })).toThrow(TypeError);
  expect(() => resolveWorkflowMarker({ type: 'arrow', width: -1 })).toThrow(TypeError);
  expect(() => resolveWorkflowMarker({ type: 'arrow', height: Infinity })).toThrow(TypeError);
  expect(() => resolveWorkflowMarker({ type: 'arrow', color: 'url(https://example.test/paint)' })).toThrow(TypeError);
  expect(() => resolveWorkflowMarker({ type: 'arrow', color: 'red;stroke:blue' })).toThrow(TypeError);
});
it('requires local references to be present in the exported scene without rewriting them', () => {
  const markers = [resolveWorkflowMarker('id with spaces'), resolveWorkflowMarker({ type: 'arrow' }), resolveWorkflowMarker('id with spaces')];
  expect(() => requireWorkflowMarkerDefinitions(markers, new Set())).toThrow(/id with spaces/);
  expect(() => requireWorkflowMarkerDefinitions(markers, new Set(['id with spaces']))).not.toThrow();
});
