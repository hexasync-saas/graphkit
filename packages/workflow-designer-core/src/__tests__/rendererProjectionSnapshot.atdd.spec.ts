import { describe, expect, test } from 'vitest';
import { createOwnedRendererPoint } from '@beehexa/workflow-designer-model/internal/renderer-point';
import { createRendererProjectionSnapshot } from '../rendererProjectionSnapshot.js';

const nested = (value: unknown, layers: number): unknown => {
  for (let index = 0; index < layers; index++) value = Object.freeze({ child: value });
  return value;
};

describe('renderer point ownership preserves structural projection admission', () => {
  test('owned points match ordinary exact geometry while signed zero and extra fields remain distinct', () => {
    const snapshot = createRendererProjectionSnapshot();
    const negative = snapshot(createOwnedRendererPoint(-0, 3));
    expect(negative).toBe(snapshot(Object.freeze({ x: -0, y: 3 })));
    expect(negative).not.toBe(snapshot(createOwnedRendererPoint(0, 3)));
    expect(negative).not.toBe(snapshot(Object.freeze({ x: -0, y: 3, extra: 1 })));
    const hidden = Object.defineProperty({ y: 3 }, 'x', { value: -0, enumerable: false });
    expect(snapshot(Object.freeze(hidden))).not.toBe(negative);
  });

  test('a frozen point-shaped caller record does not confer immutability on borrowed descendants', () => {
    const snapshot = createRendererProjectionSnapshot();
    const child = { coordinate: 1 };
    const borrowed = Object.freeze({ x: child, y: 3 });
    const before = snapshot(borrowed);
    expect(snapshot.isImmutable(borrowed)).toBe(false);
    child.coordinate = 2;
    expect(snapshot(borrowed)).not.toBe(before);
    const otherBorrowed = Object.freeze({ x: { coordinate: 2 }, y: 3 });
    expect(snapshot(otherBorrowed)).toBe(snapshot(borrowed));
    expect(snapshot.canReuse(borrowed, otherBorrowed)).toBe(false);
    let getterReads = 0;
    const accessor = Object.freeze({ get x() { getterReads++; return 1; }, y: 3 });
    expect(snapshot(accessor)).toBeUndefined();
    expect(getterReads).toBe(0);
    expect(snapshot(Object.freeze({ x: 1, y: 3, [Symbol('extra')]: 4 }))).toBeUndefined();
  });

  test('producer points preserve the ordinary scalar depth boundary and non-finite refusal', () => {
    const snapshot = createRendererProjectionSnapshot();
    expect(snapshot(nested(createOwnedRendererPoint(1, 2), 63)))
      .toBe(snapshot(nested(Object.freeze({ x: 1, y: 2 }), 63)));
    expect(snapshot(nested(createOwnedRendererPoint(1, 2), 64))).toBeUndefined();
    expect(snapshot(nested(Object.freeze({ x: 1, y: 2 }), 64))).toBeUndefined();
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(snapshot(createOwnedRendererPoint(value, 2))).toBeUndefined();
      expect(snapshot(createOwnedRendererPoint(1, value))).toBeUndefined();
    }
  });

  test('new owned vertices still consume both scalar charges at the exact admission limit', () => {
    const points = Array.from({ length: 66667 }, (_, index) => createOwnedRendererPoint(index, index));
    expect(createRendererProjectionSnapshot()(points.slice(0, 66666))).toEqual(expect.any(String));
    expect(createRendererProjectionSnapshot()(points)).toBeUndefined();
  });

  test('cached immutable aliases retain exact aggregate scalar and depth admission', () => {
    const snapshot = createRendererProjectionSnapshot();
    const point = Object.freeze({ x: 1, y: 2 });
    snapshot(point);
    const exact = Array(66666).fill(point);
    expect(snapshot(exact)).toEqual(expect.any(String));
    expect(snapshot([...exact, point])).toBeUndefined();
    expect(snapshot(nested(point, 63))).toEqual(expect.any(String));
    expect(snapshot(nested(point, 64))).toBeUndefined();
    const owner = {};
    expect(snapshot([nested(point, 63)], owner)).toBeUndefined();
    expect(snapshot([nested(point, 62)], owner)).toEqual(expect.any(String));
    expect(snapshot([nested(point, 63)], owner)).toBeUndefined();
  });
});
