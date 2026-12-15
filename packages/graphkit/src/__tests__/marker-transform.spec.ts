import { describe, expect, it } from 'vitest';
import { composeMarkerTransform, markerOutputStretch, parseMarkerIndividualTransform, parseMarkerTransform } from '../marker-transform.js';

describe('marker sampling transform', () => {
  it('composes nested 2D matrices and accounts for output axes', () => {
    const rotation = parseMarkerTransform('matrix(0, 1, -1, 0, 5, 3)')!;
    const scale = parseMarkerTransform('matrix(2, 0, 0, 3, 0, 0)')!;
    const combined = composeMarkerTransform(rotation, scale)!;
    expect(combined).toEqual({ a: 0, b: 2, c: -3, d: 0 });
    expect(markerOutputStretch(combined, 2, 1)).toBeCloseTo(6);
    expect(parseMarkerTransform('matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1)')).toBeNull();
    expect(parseMarkerTransform('matrix(1,0,0,1,Infinity,0)')).toBeNull();
  });

  it('handles skew, degenerate transforms and numerical overflow explicitly', () => {
    const skew = parseMarkerTransform('matrix(1,0,1,1,0,0)')!;
    expect(markerOutputStretch(skew, 1, 1)).toBeCloseTo((1 + Math.sqrt(5)) / 2);
    expect(markerOutputStretch({ a: 0, b: 0, c: 0, d: 0 }, 2, 3)).toBe(3);
    expect(composeMarkerTransform({ a: 1e308, b: 0, c: 0, d: 1 }, { a: 1e308, b: 0, c: 0, d: 1 })).toBeNull();
  });

  it('composes individual 2D rotate and scale, rejecting 3D values', () => {
    const individual = parseMarkerIndividualTransform('4px 3%', '30deg', '2 3')!;
    expect(individual.a).toBeCloseTo(Math.sqrt(3)); expect(individual.b).toBeCloseTo(1);
    expect(individual.c).toBeCloseTo(-1.5); expect(individual.d).toBeCloseTo(3 * Math.sqrt(3) / 2);
    expect(markerOutputStretch(individual, 1, 1)).toBeCloseTo(3);
    expect(parseMarkerIndividualTransform('1px 2px 3px', 'none', 'none')).toBeNull();
    expect(parseMarkerIndividualTransform('none', '1 0 0 30deg', 'none')).toBeNull();
    expect(parseMarkerIndividualTransform('none', 'none', '2 3 4')).toBeNull();
  });
});
