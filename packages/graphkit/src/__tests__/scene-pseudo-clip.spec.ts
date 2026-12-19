// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { mutableComputedStyleOf } from './mutable-computed-style.js';
import { clippedPseudoFilterSafe, clippedPseudoInsetWithinBorderBox, clippedPseudoPolygonWithinBorderBox, clippedPseudoRoundShapeWithinBorderBox, collectWorkflowPseudoClipBounds, collectWorkflowPseudoClipBoundsEach } from '../scene-pseudo-clip.js';

it('preserves each clipping proof when another pseudo has no bounded ancestor', () => {
  const root = document.createElement('div'); const clip = document.createElement('div'); const clipped = document.createElement('div'); const free = document.createElement('div'); root.append(clip, free); clip.append(clipped); document.body.append(root);
  const original = mutableComputedStyleOf(window.getComputedStyle.bind(window));
  const computed = vi.spyOn(window, 'getComputedStyle').mockImplementation(element => { const style = original(element); if (element === clip) { style.display = 'block'; style.overflowX = 'hidden'; style.overflowY = 'hidden'; } return style; });
  const rect = { left: 0, top: 0, right: 60, bottom: 40, width: 60, height: 40, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
  vi.spyOn(clip, 'getBoundingClientRect').mockReturnValue(rect);
  const items = [{ copy: clipped, style: 'position:static' }, { copy: free, style: 'position:static' }];
  try { expect(collectWorkflowPseudoClipBoundsEach(root, items, () => undefined)).toEqual([rect, undefined]); expect(collectWorkflowPseudoClipBounds(root, items, () => undefined)).toBeUndefined(); }
  finally { computed.mockRestore(); root.remove(); }
});

it('bounds closest-side circles and ellipses with centers inside the border box', () => {
  for (const value of ['circle()', 'ellipse()', 'circle(closest-side)', 'ellipse(closest-side closest-side)', 'circle(at 30% 70%)', 'circle(closest-side at 0px 100%)', 'ellipse(at 30% 70%)', 'ellipse(closest-side closest-side at 50% 50%)', 'ellipse(20% 25% at 30% 70%)', 'ellipse(50% 50%)', 'ellipse(+20% +25% at +30% +70%)', 'ellipse(20.25% 29.75% at 30.25% 70.25%)', 'ellipse(49.99999999999999999% 50%)']) expect(clippedPseudoRoundShapeWithinBorderBox(value), value).toBe(true);
  for (const value of ['circle(farthest-side at 50% 50%)', 'ellipse(farthest-side closest-side at 50% 50%)', 'circle(20px at 50% 50%)', 'circle(at -1% 50%)', 'ellipse(at 100.00000000000000001% 0%)', 'circle(at 0% 0%) border-box', 'circle(at calc(1%) 0%)', 'ellipse(31% 25% at 30% 70%)', 'ellipse(20% 31% at 30% 70%)', 'ellipse(50.00000000000000001% 50%)', 'ellipse(20.25000000000000001% 29.75% at 20.25% 70.25%)', 'ellipse(20% 29.75000000000000001% at 30.25% 70.25%)', 'ellipse(-1% 25% at 30% 70%)', 'ellipse(999999999999999999999999% 0%)', 'url(#clip)']) expect(clippedPseudoRoundShapeWithinBorderBox(value), value).toBe(false);
  expect(clippedPseudoRoundShapeWithinBorderBox('circle(at 30px 20px)', { width: 60, height: 40 })).toBe(true);
  expect(clippedPseudoRoundShapeWithinBorderBox('ellipse(at 59px 39px)', { width: 60, height: 40 })).toBe(true);
  expect(clippedPseudoRoundShapeWithinBorderBox('circle(at 60px 20px)', { width: 60, height: 40 })).toBe(false);
  expect(clippedPseudoRoundShapeWithinBorderBox('ellipse(at 30px 41px)', { width: 60, height: 40 })).toBe(false);
});

it('accepts polygons only when each vertex is within the border box', () => {
  for (const value of ['polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)', 'polygon(evenodd, 0px 0px, 100% 100%, 100% 0%, 0% 100%)', 'polygon(nonzero, 10% 20%, 40% 30%, 50% 90%)']) expect(clippedPseudoPolygonWithinBorderBox(value), value).toBe(true);
  for (const value of ['polygon(-1% 0%, 100% 0%, 0% 100%)', 'polygon(0% 0%, 101% 0%, 0% 100%)', 'polygon(0% 0%, 100.00000000000000001% 0%, 0% 100%)', 'polygon(1px 0%, 100% 0%, 0% 100%)', 'polygon(0% 0%, 100% 0%)', 'polygon(0% 0%, calc(50% + 1px) 0%, 0% 100%)', 'polygon(0% 0%, 100% 0%, 0% 100%) border-box', 'url(#clip)']) expect(clippedPseudoPolygonWithinBorderBox(value), value).toBe(false);
});

it('accepts only nonnegative insets whose border box contains the clip', () => {
  for (const value of ['inset(0px)', 'inset(10px 15px 5px 20px round 12px)', 'inset(10% 20px round 20px 30% / 5px 10px)']) expect(clippedPseudoInsetWithinBorderBox(value), value).toBe(true);
  for (const value of ['inset(-1px)', 'inset(0px -1%)', 'inset(0px round -1px)', 'inset(calc(1px - 2px))', 'inset(0px) border-box', 'url(#clip)', 'inset(0px round 1px / 2px / 3px)']) expect(clippedPseudoInsetWithinBorderBox(value), value).toBe(false);
});

it('returns the enclosing clip rect and rejects paths with unsafe geometry', () => {
  const root = document.createElement('div'); const clip = document.createElement('div'); const owner = document.createElement('div'); root.append(clip); clip.append(owner); document.body.append(root);
  const original = mutableComputedStyleOf(window.getComputedStyle.bind(window)); let mode: 'safe' | 'transform' | 'absolute' | 'scroll' | 'none' | 'paint' | 'margin' | 'zoom' = 'safe';
  const computed = vi.spyOn(window, 'getComputedStyle').mockImplementation(element => {
    const style = original(element); style.position = element === clip ? 'absolute' : element === owner && mode === 'absolute' ? 'absolute' : 'static';
    if (element === clip) { style.display = 'block'; style.overflowX = mode === 'none' || mode === 'paint' ? 'visible' : 'hidden'; style.overflowY = mode === 'none' || mode === 'paint' ? 'visible' : 'hidden'; style.setProperty('contain', mode === 'paint' ? 'paint' : 'none'); style.setProperty('overflow-clip-margin', mode === 'margin' ? '4px' : '0px'); style.setProperty('zoom', mode === 'zoom' ? '2' : '1'); }
    // jsdom's CSS parser can omit the zoom property; explicitly model the
    // computed browser value so the unsafe-geometry branch is exercised.
    if (element === clip && mode === 'zoom') { const get = style.getPropertyValue.bind(style); style.getPropertyValue = name => name === 'zoom' ? '2' : get(name); }
    if (element === owner && mode === 'transform') style.transform = 'rotate(10deg)';
    return style;
  });
  const rect = { left: 50, top: 60, right: 130, bottom: 100, width: 80, height: 40, x: 50, y: 60, toJSON: () => ({}) } as DOMRect;
  vi.spyOn(clip, 'getBoundingClientRect').mockReturnValue(rect);
  const item = [{ copy: owner, style: 'position: static; transform: none; filter: none' }];
  const scroll = (element: Element) => element === owner && mode === 'scroll' ? { left: 1, top: 0 } : { left: 0, top: 0 };
  try {
    expect(collectWorkflowPseudoClipBounds(root, item, scroll)).toEqual([rect]);
    mode = 'paint'; expect(collectWorkflowPseudoClipBounds(root, item, scroll)).toEqual([rect]);
    for (mode of ['transform', 'absolute', 'scroll', 'none', 'margin', 'zoom'] as const) expect(collectWorkflowPseudoClipBounds(root, item, scroll), mode).toBeUndefined();
    mode = 'safe';
    expect(collectWorkflowPseudoClipBounds(root, [{ copy: owner, style: 'position: fixed' }], scroll)).toBeUndefined();
  } finally { computed.mockRestore(); root.remove(); }
});

it('accepts an absolute pseudo only when its containing block is inside the clip', () => {
  const root = document.createElement('div'); const clip = document.createElement('div'); const owner = document.createElement('div');
  root.append(clip); clip.append(owner); document.body.append(root);
  const original = mutableComputedStyleOf(window.getComputedStyle.bind(window)); let positioned: Element = clip; let paintContained = false; let ancestorBlur = false; let ancestorShadow = false; let clipPath = '';
  const computed = vi.spyOn(window, 'getComputedStyle').mockImplementation(element => {
    const style = original(element); style.position = element === positioned ? 'relative' : 'static';
    if (element === clip) { style.display = 'block'; style.overflowX = clipPath ? 'visible' : 'hidden'; style.overflowY = clipPath ? 'visible' : 'hidden'; for (const side of ['top', 'right', 'bottom', 'left']) { style.setProperty(`border-${side}-width`, '5px'); style.setProperty(`padding-${side}`, '4px'); } if (clipPath) style.setProperty('clip-path', clipPath); if (paintContained) style.setProperty('contain', 'paint'); if (ancestorBlur) style.filter = 'blur(8px)'; if (ancestorShadow) style.boxShadow = '0 0 10px red'; }
    return style;
  });
  const rect = { left: 0, top: 0, right: 60, bottom: 40, width: 60, height: 40, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
  vi.spyOn(clip, 'getBoundingClientRect').mockReturnValue(rect);
  const items = [{ copy: owner, style: 'position:absolute;transform:none;filter:none' }];
  try {
    expect(collectWorkflowPseudoClipBounds(root, items, () => undefined)).toEqual([rect]);
    const blurred = [{ copy: owner, style: 'position:absolute;filter:blur(8px)' }];
    expect(collectWorkflowPseudoClipBounds(root, blurred, () => undefined)).toEqual([rect]);
    const shadow = [{ copy: owner, style: 'position:absolute;filter:drop-shadow(rgb(255, 0, 0) 4px -5px 6px)' }];
    expect(collectWorkflowPseudoClipBounds(root, shadow, () => undefined)).toEqual([rect]);
    const alphaShadow = [{ copy: owner, style: 'position:absolute;filter:drop-shadow(rgba(255, 0, 0, 0.4) 4px 5px 6px)' }];
    expect(collectWorkflowPseudoClipBounds(root, alphaShadow, () => undefined)).toEqual([rect]);
    const boxShadow = [{ copy: owner, style: 'position:absolute;filter:blur(8px);box-shadow:0 0 10px red' }];
    expect(collectWorkflowPseudoClipBounds(root, boxShadow, () => undefined)).toEqual([rect]);
    expect(collectWorkflowPseudoClipBounds(root, [{ copy: owner, style: 'position:static;filter:blur(8px)' }], () => undefined)).toEqual([rect]);
    for (const filter of ['blur(2px) contrast(1)', 'drop-shadow(rgb(255, 0, 0) 4px 5px 6px) contrast(1.4) blur(8px)', 'opacity(.5) brightness(1.2)']) expect(collectWorkflowPseudoClipBounds(root, [{ copy: owner, style: `position:absolute;filter:${filter}` }], () => undefined), filter).toEqual([rect]);
    for (const filter of ['url(#filter)', 'blur(-1px)', 'blur(calc(2px))', 'blur(2px) url(#filter)', 'drop-shadow(rgb(255, 0, 0) 4px 5px 6px) garbage(1)', 'drop-shadow(color(bogus 1 2 3) 1px 2px 3px)', 'drop-shadow(color(display-p3 var(--x) 0 0) 1px 2px 3px)', 'drop-shadow(color(display-p3 1 0 0) 1px 2px 3px) url(#x)', 'blur(1px)contrast(1)', 'blur(1px) /*', 'drop-shadow(rgb(1, 2, 3) 1px 2px 3px', 'blur("1px")']) expect(clippedPseudoFilterSafe(filter), filter).toBe(false);
    expect(clippedPseudoFilterSafe('drop-shadow(color(display-p3 0.8 0.2 0.1 / 0.4) 4px 5px 6px)', undefined)).toBe(true);
    expect(clippedPseudoFilterSafe('blur(2px) drop-shadow(oklch(0.7 0.1 70) 4px 5px 6px)', undefined)).toBe(true);
    expect(collectWorkflowPseudoClipBounds(root, [{ copy: owner, style: 'position:absolute;filter:blur(8px);transform:scale(2)' }], () => undefined)).toBeUndefined();
    ancestorBlur = true; expect(collectWorkflowPseudoClipBounds(root, blurred, () => undefined)).toBeUndefined(); ancestorBlur = false;
    ancestorShadow = true; expect(collectWorkflowPseudoClipBounds(root, boxShadow, () => undefined)).toBeUndefined(); ancestorShadow = false;
    clipPath = 'inset(0px)'; expect(collectWorkflowPseudoClipBounds(root, blurred, () => undefined)).toEqual([rect]);
    clipPath = 'inset(10px 15px 5px 20px round 12px)'; expect(collectWorkflowPseudoClipBounds(root, blurred, () => undefined)).toEqual([rect]);
    clipPath = 'polygon(evenodd, 0% 0%, 100% 100%, 100% 0%, 0% 100%)'; expect(collectWorkflowPseudoClipBounds(root, blurred, () => undefined)).toEqual([rect]);
    clipPath = 'circle(at 30% 70%)'; expect(collectWorkflowPseudoClipBounds(root, blurred, () => undefined)).toEqual([rect]);
    clipPath = 'ellipse(at 30% 70%)'; expect(collectWorkflowPseudoClipBounds(root, blurred, () => undefined)).toEqual([rect]);
    clipPath = 'ellipse(20% 25% at 30% 70%)'; expect(collectWorkflowPseudoClipBounds(root, blurred, () => undefined)).toEqual([rect]);
    clipPath = 'circle()'; expect(collectWorkflowPseudoClipBounds(root, blurred, () => undefined)).toEqual([rect]);
    clipPath = 'ellipse(at 30px 20px)'; expect(collectWorkflowPseudoClipBounds(root, blurred, () => undefined)).toEqual([rect]);
    clipPath = 'ellipse(at 30px 45px)'; expect(collectWorkflowPseudoClipBounds(root, blurred, () => undefined)).toBeUndefined();
    for (clipPath of ['inset(0px) border-box', 'inset(10%) padding-box', 'polygon(0% 0%, 100% 0%, 0% 100%) content-box', 'ellipse(at 50% 50%) padding-box', 'ellipse(20% 30%) content-box', 'padding-box', 'content-box']) expect(collectWorkflowPseudoClipBounds(root, blurred, () => undefined), clipPath).toEqual([rect]);
    for (clipPath of ['ellipse(at 49px 29px) padding-box', 'circle(at 30px 20px) content-box']) expect(collectWorkflowPseudoClipBounds(root, blurred, () => undefined), clipPath).toEqual([rect]);
    for (clipPath of ['ellipse(at 50px 20px) padding-box', 'circle(at 42px 20px) content-box', 'circle(at 30px 23px) content-box', 'inset(-1px) padding-box', 'url(#outside) content-box', 'margin-box']) expect(collectWorkflowPseudoClipBounds(root, blurred, () => undefined), clipPath).toBeUndefined();
    positioned = root; expect(collectWorkflowPseudoClipBounds(root, blurred, () => undefined)).toBeUndefined(); positioned = clip;
    for (clipPath of ['inset(-5px)', 'url(#outside)', 'polygon(-1% 0%, 100% 0%, 0% 100%)', 'circle(farthest-side at 50% 50%)']) expect(collectWorkflowPseudoClipBounds(root, blurred, () => undefined), clipPath).toBeUndefined();
    clipPath = '';
    positioned = owner; expect(collectWorkflowPseudoClipBounds(root, items, () => undefined)).toEqual([rect]);
    positioned = root; expect(collectWorkflowPseudoClipBounds(root, items, () => undefined)).toBeUndefined();
    expect(collectWorkflowPseudoClipBounds(root, blurred, () => undefined)).toBeUndefined();
    expect(collectWorkflowPseudoClipBounds(root, shadow, () => undefined)).toBeUndefined();
    expect(collectWorkflowPseudoClipBounds(root, alphaShadow, () => undefined)).toBeUndefined();
    expect(collectWorkflowPseudoClipBounds(root, boxShadow, () => undefined)).toBeUndefined();
    paintContained = true; expect(collectWorkflowPseudoClipBounds(root, items, () => undefined)).toEqual([rect]);
  } finally { computed.mockRestore(); root.remove(); }
});
