// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { capturedPathHit, captureNativeLine, isHitProbeRecord } from '../captured-line-clip.js';

it('certifies only integer lines matching native endpoints', () => {
  const length = vi.fn(() => 300);
  const point = vi.fn((at: number) => at === 0 ? { x: 100, y: 120 } : { x: 400, y: 120 });
  const path = { getTotalLength: length, getPointAtLength: point } as unknown as SVGPathElement;
  expect(captureNativeLine('M100 120 L400 120', path)).toEqual({ x1: 100, y1: 120, x2: 400, y2: 120 });
  expect(captureNativeLine('M100.1 120 L400.1 120', path)).toBeUndefined();
  expect(captureNativeLine('M100 120 L401 120', path)).toBeUndefined();
  expect(captureNativeLine('M100 120 C200 120 300 120 400 120', path)).toBeUndefined();
  length.mockImplementation(() => { throw new Error('native geometry unavailable'); });
  expect(captureNativeLine('M100 120 L400 120', path)).toBeUndefined();
});

it('compares finite floating products exactly, including rounding and subnormals', async () => {
  const { compareFloatProduct } = await import('../captured-line-clip.js');
  expect(compareFloatProduct(1.5, 2, 3)).toBe(0);
  expect(compareFloatProduct(0.1, 3, 0.3)).toBeGreaterThan(0);
  expect(compareFloatProduct(-0.1, 3, -0.3)).toBeLessThan(0);
  expect(compareFloatProduct(Number.MIN_VALUE, 1, Number.MIN_VALUE)).toBe(0);
  expect(compareFloatProduct(Number.MIN_VALUE, 0.5, 0)).toBeGreaterThan(0);
  expect(compareFloatProduct(-Number.MIN_VALUE, 0.5, 0)).toBeLessThan(0);
  expect(compareFloatProduct(Number.MAX_VALUE, 2, Number.MAX_VALUE)).toBeGreaterThan(0);
  expect(compareFloatProduct(-Number.MAX_VALUE, 2, -Number.MAX_VALUE)).toBeLessThan(0);
  expect(compareFloatProduct(-0, Number.MAX_VALUE, 0)).toBe(0);
  expect(() => compareFloatProduct(Infinity, 1, 0)).toThrow(TypeError);
});

it('considers default and view-box polygon clips but skips other reference boxes', async () => {
  const { excludesTranslatedLineHit } = await import('../captured-line-clip.js');
  const getComputedStyle = vi.fn(() => { throw new Error('stop after clip eligibility'); });
  const element = { ownerSVGElement: { getIntersectionList: () => [] }, ownerDocument: { defaultView: { getComputedStyle } } } as unknown as SVGPathElement;
  const options = {
    saved: { x1: 0, y1: 0, x2: 10, y2: 0 }, element,
    style: { clipPath: '', strokeDasharray: 'none', pointerEvents: 'stroke', stroke: 'black', opacity: '1' } as CSSStyleDeclaration,
    scene: {} as HTMLElement, hitRoot: {} as Document, matrix: {} as DOMMatrix, clientX: 0, clientY: 0,
  };
  options.style.clipPath = 'polygon(evenodd, 0px 0px, 10px 0px, 10px 10px)';
  expect(excludesTranslatedLineHit(options)).toBe(false);
  expect(getComputedStyle).toHaveBeenCalledTimes(1);
  options.style.clipPath += ' view-box';
  expect(excludesTranslatedLineHit(options)).toBe(false);
  expect(getComputedStyle).toHaveBeenCalledTimes(2);
  options.style.clipPath = 'polygon(0px 0px, 10px 0px, 10px 10px) fill-box';
  expect(excludesTranslatedLineHit(options)).toBe(false);
  options.style.clipPath = 'url(#clip)';
  expect(excludesTranslatedLineHit(options)).toBe(false);
  expect(getComputedStyle).toHaveBeenCalledTimes(2);
});

it('treats only childList records made entirely of registered probes as probe records', async () => {
  const { markHitProbe, isHitProbeRecord } = await import('../captured-line-clip.js');
  const probe = markHitProbe({} as Node); const other = {} as Node;
  const record = (type: string, added: Node[], removed: Node[] = []) => ({ type, addedNodes: added, removedNodes: removed }) as unknown as MutationRecord;
  expect(isHitProbeRecord(record('childList', [probe]))).toBe(true);
  expect(isHitProbeRecord(record('childList', [], [probe]))).toBe(true);
  expect(isHitProbeRecord(record('childList', [probe, other]))).toBe(false);
  expect(isHitProbeRecord(record('childList', [], []))).toBe(false);
  expect(isHitProbeRecord(record('characterData', [probe]))).toBe(false);
});

// capturedPathHit needs the engine for decisions; here only its undecided paths and cleanup.
it('never turns an undecidable engine answer into a decision and leaves no probe behind', () => {
  const doc = document.implementation.createHTMLDocument(''); const scene = doc.createElement('div'); doc.body.append(scene);
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg'); scene.append(svg);
  const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('d', 'M0 0 C10 10 20 10 30 0'); svg.append(path);
  const options = { path: 'M0 40 C10 50 20 50 30 40', element: path, scene, hitRoot: doc, clientX: 5, clientY: 5 };
  expect(capturedPathHit(options)).toBeUndefined();
  path.style.strokeDasharray = '4 2';
  const added: MutationRecord[] = []; const observer = new MutationObserver(records => added.push(...records)); observer.observe(svg, { childList: true });
  // Without layout the engine reports no hit stack containing the scene: undecided, never an exclusion.
  (doc as unknown as { elementsFromPoint: () => Element[] }).elementsFromPoint = () => [];
  expect(capturedPathHit(options)).toBeUndefined();
  expect(svg.querySelectorAll('path')).toHaveLength(1);
  added.push(...observer.takeRecords()); observer.disconnect();
  // Any probe that was inserted is registered as a hit probe, so canvas observers ignore it.
  expect(added.every(isHitProbeRecord)).toBe(true);
});
