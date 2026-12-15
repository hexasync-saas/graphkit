// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createSvgMarkerSceneFactory, normalizeSvgMarkerData, validateStaticMarkerSvg } from '../svg-marker-scene.js';

const svgData = (body: string) => `data:image/svg+xml;base64,${btoa(`<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12">${body}</svg>`)}`;
const source = '<foreignObject xmlns="http://www.w3.org/2000/svg"><div xmlns="http://www.w3.org/1999/xhtml" data-workflow-svg-marker="1" style="list-style-image:none"/></foreignObject>';

describe('scale-aware SVG marker scene', () => {
  it('accepts static HSL paint and rejects dynamic color functions', () => {
    expect(() => validateStaticMarkerSvg(document, svgData('<defs><linearGradient id="g"><stop offset="0" stop-color="hsla(120, 100%, 50%, .5)"/></linearGradient></defs><rect fill="hsl(20, 80%, 50%)" stroke="hsla(200, 90%, 60%, .5)"/><circle style="fill:hsl(30, 90%, 50%);stroke:hsla(0, 100%, 50%, .5)"/>'))).not.toThrow();
    for (const fill of ['hsl(var(--h), 100%, 50%)', 'hsl(0,100%,50%) url(https://example.test/a)']) expect(() => validateStaticMarkerSvg(document, svgData(`<rect fill="${fill}"/>`))).toThrow(/SVG/i);
  });
  it('accepts static RGB presentation attributes and still rejects dynamic or external paint', () => {
    expect(() => validateStaticMarkerSvg(document, svgData('<defs><linearGradient id="g"><stop offset="0" stop-color="rgba(20, 30, 40, .5)"/></linearGradient></defs><rect fill="rgb(1, 2, 3)" stroke="rgba(4, 5, 6, .5)"/><circle fill="url(#g)"/>'))).not.toThrow();
    for (const fill of ['rgb(var(--x), 0, 0)', 'url(https://example.test/a)', 'rgb(1,2,3) url(https://example.test/a)']) expect(() => validateStaticMarkerSvg(document, svgData(`<rect fill="${fill}"/>`))).toThrow(/SVG/i);
  });
  it('normalizes UTF-8 encoded SVG data without treating fragments as content', () => {
    const xml = '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"><rect fill="#fff"/></svg>';
    const expected = `data:image/svg+xml;base64,${btoa(xml)}`;
    expect(normalizeSvgMarkerData(document, `data:image/svg+xml,${encodeURIComponent(xml)}`)).toBe(expected);
    expect(normalizeSvgMarkerData(document, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`)).toBe(expected);
    expect(() => normalizeSvgMarkerData(document, 'data:image/svg+xml,%3Csvg%3E#fragment')).toThrow(/unsupported SVG/i);
    expect(() => normalizeSvgMarkerData(document, 'data:image/svg+xml,%ff')).toThrow(/decode SVG/i);
  });
  it('accepts static self-contained shapes and rejects active or external SVG content', () => {
    expect(() => validateStaticMarkerSvg(document, svgData('<path d="M 0 0 L 12 12" stroke="red"/>'))).not.toThrow();
    expect(() => validateStaticMarkerSvg(document, svgData('<g transform="translate(2 2) rotate(15 4 4)"><path d="M 0 0 L 12 12"/></g>'))).not.toThrow();
    expect(() => validateStaticMarkerSvg(document, svgData('<path d="M 0 0 L 12 12" style="fill:none;stroke:rgb(255,0,0);stroke-width:1"/>'))).not.toThrow();
    expect(() => validateStaticMarkerSvg(document, svgData('<path style="fill:var(--color)"/>'))).toThrow(/unsupported SVG/i);
    expect(() => validateStaticMarkerSvg(document, svgData('<path style="animation:blink 1s"/>'))).toThrow(/unsupported SVG/i);
    expect(() => validateStaticMarkerSvg(document, svgData('<g transform="translate(var(--x))"><path d="M 0 0"/></g>'))).toThrow(/unsupported SVG/i);
    const declared = `data:image/svg+xml;base64,${btoa('<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"/>')}`;
    expect(() => validateStaticMarkerSvg(document, declared)).not.toThrow();
    expect(() => validateStaticMarkerSvg(document, svgData('<!-- design tool --><rect width="12" height="12"/>'))).not.toThrow();
    expect(() => validateStaticMarkerSvg(document, svgData('<title id="name">Red &amp; blue</title><desc>Icon &#x2713;</desc><rect width="12" height="12"/>'))).not.toThrow();
    expect(() => validateStaticMarkerSvg(document, svgData('<title><script/></title>'))).toThrow(/unsupported SVG/i);
    expect(() => validateStaticMarkerSvg(document, svgData('<title>&custom;</title>'))).toThrow(/unsupported SVG/i);
    expect(() => validateStaticMarkerSvg(document, svgData('<!-- invalid -- comment --><rect/>'))).toThrow(/unsupported SVG/i);
    const doctype = `data:image/svg+xml;base64,${btoa('<!DOCTYPE svg><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"/>')}`;
    expect(() => validateStaticMarkerSvg(document, doctype)).toThrow(/unsupported SVG/i);
    const unsafeDeclaration = `data:image/svg+xml;base64,${btoa('<?xml-stylesheet href="https://example.test/x"?><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"/>')}`;
    expect(() => validateStaticMarkerSvg(document, unsafeDeclaration)).toThrow(/unsupported SVG/i);
    for (const body of ['<script/>', '<image href="https://example.test/a.png"/>', '<animate attributeName="x"/>', '<path style="fill:url(https://example.test/a)"/>']) {
      expect(() => validateStaticMarkerSvg(document, svgData(body))).toThrow(/unsupported SVG list marker/i);
    }
    const fractional = `data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg" width="12.5" height="12"/>')}`;
    expect(() => validateStaticMarkerSvg(document, fractional)).toThrow(/intrinsic dimensions/i);
  });

  it('preserves only unambiguous same-document gradients', () => {
    const gradient = '<defs><linearGradient id="g"><stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient></defs>';
    expect(() => validateStaticMarkerSvg(document, svgData(`${gradient}<rect width="12" height="12" fill="url(#g)"/>`))).not.toThrow();
    expect(() => validateStaticMarkerSvg(document, svgData(`${gradient}<path style="fill:url(#g)"/>`))).not.toThrow();
    expect(() => validateStaticMarkerSvg(document, svgData('<defs><linearGradient id="base"><stop offset="0" stop-color="red"/></linearGradient><linearGradient id="g" href="#base"/></defs><rect fill="url(#g)"/>'))).not.toThrow();
    for (const body of [
      '<rect fill="url(https://example.test/g)"/>', '<rect fill="url(#missing)"/>',
      '<g id="g"/><rect fill="url(#g)"/>', `${gradient}<g id="g"/><rect fill="url(#g)"/>`,
      '<defs><linearGradient id="g" href="https://example.test/g"/></defs><rect fill="url(#g)"/>',
      '<defs><linearGradient id="a" href="#b"/><linearGradient id="b" href="#a"/></defs><rect fill="url(#a)"/>',
      '<defs><linearGradient id="g" href="#missing"/></defs><rect fill="url(#g)"/>',
    ]) expect(() => validateStaticMarkerSvg(document, svgData(body))).toThrow(/SVG/i);
  });

  it('accepts acyclic local shape, group and symbol references and rejects cycles', () => {
    const shape = '<defs><path id="p" d="M 0 0 L 12 12"/></defs>';
    expect(() => validateStaticMarkerSvg(document, svgData(`${shape}<use href="#p"/>`))).not.toThrow();
    expect(() => validateStaticMarkerSvg(document, svgData(`${shape}<use xmlns:xlink="http://www.w3.org/1999/xlink" xlink:href="#p"/>`))).not.toThrow();
    expect(() => validateStaticMarkerSvg(document, svgData('<defs><symbol id="p" viewBox="0 0 12 12"><path d="M 0 0 L 12 12"/></symbol></defs><use href="#p"/>'))).not.toThrow();
    expect(() => validateStaticMarkerSvg(document, svgData('<g id="p"><path/></g><use href="#p"/>'))).not.toThrow();
    for (const body of ['<use href="https://example.test/icon.svg#p"/>', '<use id="p" href="#p"/>', '<use href="#missing"/>', '<g id="p"><use href="#p"/></g>', '<g id="a"><use href="#b"/></g><g id="b"><use href="#a"/></g>']) {
      expect(() => validateStaticMarkerSvg(document, svgData(body))).toThrow(/SVG/i);
    }
  });

  it('preserves intrinsic geometry at fractional and unequal output scales', async () => {
    const decode = vi.fn(async () => {});
    let naturalHeight = 12;
    vi.stubGlobal('Image', class { src = ''; naturalWidth = 12; get naturalHeight() { return naturalHeight; } decode = decode; });
    const drawImage = vi.fn();
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
    const toDataURL = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,YQ==');
    try {
      const factory = createSvgMarkerSceneFactory(document, source, [{ token: '1', data: svgData('<rect width="12" height="12" fill="red"/>'), width: 12, height: 12 }]);
      const rendered = await factory({ pixelWidth: 200, pixelHeight: 200, scaleX: 2, scaleY: 2 });
      expect(rendered).toEqual(expect.objectContaining({ markerImageResampled: false }));
      expect(rendered).toEqual(expect.objectContaining({ svg: expect.stringContaining('2dppx') }));
      expect(rendered).toEqual(expect.objectContaining({ svg: expect.stringContaining('data:image/png;base64,YQ==') }));
      expect(rendered).not.toEqual(expect.objectContaining({ svg: expect.stringContaining('data-workflow-svg-marker') }));
      expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 24, 24);
      await factory({ pixelWidth: 200, pixelHeight: 200, scaleX: 2, scaleY: 2 }); expect(decode).toHaveBeenCalledTimes(1);
      const fractional = await factory({ pixelWidth: 150, pixelHeight: 150, scaleX: 1.5, scaleY: 1.5 });
      expect(fractional).toEqual(expect.objectContaining({ svg: expect.stringContaining('1.5dppx'), markerImageResampled: false })); expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 18, 18);
      const resampled = await factory({ pixelWidth: 170, pixelHeight: 170, scaleX: 1.7, scaleY: 1.7 });
      expect(resampled).toEqual(expect.objectContaining({ svg: expect.stringContaining('1.75dppx'), markerImageResampled: true })); expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 21, 21);
      const unequal = await factory({ pixelWidth: 101, pixelHeight: 100, scaleX: 1.01, scaleY: 1 });
      expect(unequal).toEqual(expect.objectContaining({ markerImageResampled: true }));
      const enlarged = createSvgMarkerSceneFactory(document, source, [{ token: '1', data: svgData('<rect width="12" height="12"/>'), width: 12, height: 12, transform: { a: 2, b: 0, c: 0, d: 2 } }]);
      expect(await enlarged({ pixelWidth: 170, pixelHeight: 170, scaleX: 1.7, scaleY: 1.7 })).toEqual(expect.objectContaining({ markerImageResampled: true }));
      expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 41, 41);
      naturalHeight = 10;
      const rectangleSvg = `data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg" width="12" height="10"><rect width="12" height="10"/></svg>')}`;
      const rectangular = createSvgMarkerSceneFactory(document, source, [{ token: '1', data: rectangleSvg, width: 12, height: 10 }]);
      const result = await rectangular({ pixelWidth: 170, pixelHeight: 170, scaleX: 1.7, scaleY: 1.7 });
      expect(result).toEqual(expect.objectContaining({ svg: expect.stringContaining('2dppx'), markerImageResampled: true }));
      expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 24, 20);
    } finally { getContext.mockRestore(); toDataURL.mockRestore(); vi.unstubAllGlobals(); }
  });

  it('cancels a pending marker decode without reporting a completed scene', async () => {
    vi.stubGlobal('Image', class { src = ''; naturalWidth = 12; naturalHeight = 12; decode() { return new Promise<void>(() => {}); } });
    try {
      const factory = createSvgMarkerSceneFactory(document, source, [{ token: '1', data: svgData('<rect width="12" height="12"/>'), width: 12, height: 12 }]);
      const controller = new AbortController(); const failure = new Error('cancelled');
      const pending = factory({ pixelWidth: 100, pixelHeight: 100, scaleX: 1, scaleY: 1, signal: controller.signal });
      controller.abort(failure); await expect(pending).rejects.toBe(failure);
    } finally { vi.unstubAllGlobals(); }
  });
});
