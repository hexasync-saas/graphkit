// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { hasMarkerImageSignature, selectUnambiguousMarkerImage, type VerifiedMarkerImageMime } from '../marker-image-set.js';

describe('selectUnambiguousMarkerImage', () => {
  it('keeps a single candidate at its native density and selects the first duplicate', () => {
    expect(selectUnambiguousMarkerImage('url("a.png")')).toEqual({ source: 'url("a.png")', density: null });
    expect(selectUnambiguousMarkerImage('image-set(url("a.png") 2dppx)')).toEqual({ source: 'url("a.png")', density: 2 });
    expect(selectUnambiguousMarkerImage('image-set(url("a.png") 1dppx, url("b.png") 1.0dppx)')).toEqual({ source: 'url("a.png")', density: 1 });
    expect(selectUnambiguousMarkerImage('image-set(url("a.png") 1dppx type("image/png"), url("b") 1dppx type("image/unknown"))')).toEqual({ source: 'url("a.png")', density: 1, expectedMime: 'image/png' });
    for (const mime of ['image/jpeg', 'image/gif', 'image/webp']) expect(selectUnambiguousMarkerImage(`image-set(url("a") 1dppx type("${mime}"))`)).toEqual({ source: 'url("a")', density: 1, expectedMime: mime });
  });

  it('checks PNG, JPEG, GIF and WebP signatures against the declared type', () => {
    const signatures: [VerifiedMarkerImageMime, string][] = [
      ['image/png', '\x89PNG\r\n\x1a\n'], ['image/jpeg', '\xff\xd8\xff'],
      ['image/gif', 'GIF89a'], ['image/webp', 'RIFFxxxxWEBP'],
    ];
    for (const [mime, signature] of signatures) {
      expect(hasMarkerImageSignature(document, `data:${mime};base64,${btoa(signature)}`, mime)).toBe(true);
      expect(hasMarkerImageSignature(document, `data:${mime};base64,${btoa('not-an-image')}`, mime)).toBe(false);
    }
    expect(hasMarkerImageSignature(document, `data:image/jpeg;base64,${btoa('\xff\xd8\xff')}`, 'image/png')).toBe(false);
  });

  it('rejects ambiguous resolutions, types, malformed values and nonpositive density', () => {
    for (const value of [
      'image-set(url("a.png") 1dppx, url("b.png") 2dppx)',
      'image-set(url("a.png") type("image/png") 1dppx)',
      'image-set(url("a") 1dppx type("image/unknown"), url("b.png") 1dppx type("image/png"))',
      'image-set(url("a.png") 0dppx)', 'image-set(url("a.png") 1dppx,)',
      'image-set(linear-gradient(red, blue) 1dppx)',
    ]) expect(selectUnambiguousMarkerImage(value)).toBeNull();
  });
});
