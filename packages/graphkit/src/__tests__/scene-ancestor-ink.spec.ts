// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { isWorkflowNonExpandingFilter, workflowAncestorInkBounds } from '../scene-ancestor-ink.js';

it.each(['blur()', 'blur(0)', 'blur(0px)', 'brightness()', 'contrast(120%) grayscale(.2)', 'hue-rotate(-.25turn) opacity(0.5)', 'saturate(1e2) /* comment */ sepia(1)', 'invert(/*x*/ 0.4)', 'hue-rotate(0)'])('accepts non-expanding filter %s', value => {
  expect(isWorkflowNonExpandingFilter(value)).toBe(true);
});

it.each(['', 'none', 'blur(0.01px)', 'blur(0%)', 'url(#filter)', 'drop-shadow(0 0 0 red)', 'brightness(calc(1))', 'brightness(1/**/2)', 'brightness(-1)', 'hue-rotate(1)', 'brightness(1e9999)', 'brightness(1)contrast(1)', 'brightness (1)', 'brightness(1', 'brightness(1) /*', 'brightness("1")', 'brightness(1); blur(2px)'])('rejects unsupported or invalid filter %s', value => {
  expect(isWorkflowNonExpandingFilter(value)).toBe(false);
});

it('measures finite outline, sharp shadows and border image outset without clipping their ink', () => {
  const element = document.createElement('div'); vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 20, 100, 50));
  const style = document.createElement('span').style;
  style.setProperty('outline-style', 'solid'); style.setProperty('outline-width', '8px'); style.setProperty('outline-offset', '2px');
  style.setProperty('box-shadow', 'rgb(255, 0, 0) 20px 0px 0px 0px, rgba(0, 0, 0, 0.5) -4px 3px 0px 2px');
  style.setProperty('border-image-source', 'url("data:image/png;base64,QQ==")'); style.setProperty('border-image-outset', '2 4px');
  for (const side of ['top', 'right', 'bottom', 'left']) style.setProperty(`border-${side}-width`, '3px');
  expect(workflowAncestorInkBounds(element, style)).toEqual([
    { left: 0, top: 10, right: 120, bottom: 80 },
    { left: 6, top: 14, right: 114, bottom: 76 },
    { left: 30, top: 20, right: 130, bottom: 70 },
    { left: 4, top: 21, right: 108, bottom: 75 },
  ]);
});

it('rejects an outward blurred shadow whose ink bounds are undefined', () => {
  const element = document.createElement('div'); const style = document.createElement('span').style;
  style.setProperty('box-shadow', 'rgb(0, 0, 0) 2px 3px 4px 0px');
  expect(() => workflowAncestorInkBounds(element, style)).toThrow(/blurred/i);
  style.setProperty('box-shadow', 'rgb(0, 0, 0) 2px 3px 4px 0px inset');
  expect(workflowAncestorInkBounds(element, style)).toEqual([]);
});

it('reads host-provided rectangle coordinates once', () => {
  const element = document.createElement('div'); const reads = { left: 0, top: 0, right: 0, bottom: 0 };
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({
    get left() { reads.left++; return 10; }, get top() { reads.top++; return 20; }, get right() { reads.right++; return 110; }, get bottom() { reads.bottom++; return 70; },
  } as DOMRect);
  const style = document.createElement('span').style; style.setProperty('outline-style', 'solid'); style.setProperty('outline-width', '2px'); style.setProperty('outline-offset', '0px');
  expect(workflowAncestorInkBounds(element, style)).toEqual([{ left: 8, top: 18, right: 112, bottom: 72 }]);
  expect(reads).toEqual({ left: 1, top: 1, right: 1, bottom: 1 });
});
