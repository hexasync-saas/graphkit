// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { collectWorkflowBoxShadowBounds } from '../scene-box-shadow.js';

beforeEach(() => { Object.defineProperty(Element.prototype, 'currentCSSZoom', { configurable: true, get: () => 1 }); });
afterEach(() => { delete (Element.prototype as unknown as { currentCSSZoom?: number }).currentCSSZoom; vi.restoreAllMocks(); });

it('includes sharp shadow offsets and spread while ignoring inset layers', () => {
  const root = document.createElement('div'); const box = document.createElement('div'); root.append(box); document.body.append(root);
  box.style.boxShadow = 'red 25px 0px 0px 3px, blue 0px 0px 2px inset';
  vi.spyOn(box, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
  vi.spyOn(box, 'getBoundingClientRect').mockReturnValue({ left: 55, top: 20, right: 75, bottom: 40, width: 20, height: 20 } as DOMRect);
  try {
    const result = collectWorkflowBoxShadowBounds(root);
    expect(result.unresolved).toEqual([]);
    expect(result.bounds).toEqual([{ left: 77, top: 17, right: 103, bottom: 43 }]);
  } finally { root.remove(); }
});

it('reports unbounded blur and transformed shadows for host resolution', () => {
  const root = document.createElement('div'); const blur = document.createElement('div'); const scaled = document.createElement('div');
  root.append(blur, scaled); document.body.append(root); blur.style.boxShadow = 'red 2px 3px 4px'; scaled.style.boxShadow = 'red 3px 0 0'; scaled.style.transform = 'scale(2)';
  for (const element of [blur, scaled]) {
    vi.spyOn(element, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({ left: 10, top: 20, right: 30, bottom: 40, width: 20, height: 20 } as DOMRect);
  }
  try {
    const result = collectWorkflowBoxShadowBounds(root);
    expect(result.bounds).toEqual([]);
    expect(result.unresolved.map(item => item.element)).toEqual([scaled, blur]);
  } finally { root.remove(); }
});

it('captures an inset-only blur without extending bounds', () => {
  const root = document.createElement('div'); const box = document.createElement('div'); root.append(box); document.body.append(root);
  box.style.boxShadow = 'inset red 0 0 5px';
  vi.spyOn(box, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
  vi.spyOn(box, 'getBoundingClientRect').mockReturnValue({ left: 10, top: 20, right: 30, bottom: 40, width: 20, height: 20 } as DOMRect);
  try { expect(collectWorkflowBoxShadowBounds(root)).toEqual({ bounds: [], outlines: [], filters: [], unresolved: [] }); } finally { root.remove(); }
});

it('requires host resolution when actual CSS zoom cannot be verified', () => {
  delete (Element.prototype as unknown as { currentCSSZoom?: number }).currentCSSZoom;
  const root = document.createElement('div'); const box = document.createElement('div'); root.append(box); document.body.append(root);
  box.style.boxShadow = 'red 25px 0 0';
  vi.spyOn(box, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
  vi.spyOn(box, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 20, bottom: 20, width: 20, height: 20 } as DOMRect);
  try { expect(collectWorkflowBoxShadowBounds(root).unresolved.map(item => item.element)).toEqual([box]); } finally { root.remove(); }
});
