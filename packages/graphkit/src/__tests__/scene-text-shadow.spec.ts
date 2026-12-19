// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { collectWorkflowClippedTextShadows } from '../scene-text-shadow.js';
import { browserComputedStyle } from './computed-style-overrides.js';

it('bounds visible inherited text shadow by a verified clip', () => {
  const root = document.createElement('div'); const clip = document.createElement('div'); const parent = document.createElement('div'); const text = document.createElement('span');
  clip.style.cssText = 'display:block;position:relative;overflow-x:hidden;overflow-y:hidden'; parent.style.cssText = 'visibility:hidden;text-shadow:25px 0 4px red'; text.style.visibility = 'visible'; text.style.textShadow = '25px 0 4px red'; text.textContent = 'visible';
  parent.append(text); clip.append(parent); root.append(clip); document.body.append(root);
  vi.spyOn(clip, 'getBoundingClientRect').mockReturnValue({ left: 40, top: 10, right: 110, bottom: 50, width: 70, height: 40 } as DOMRect);
  const range = { selectNode: vi.fn(), getClientRects: () => [{}], detach: vi.fn() };
  const createRange = vi.spyOn(document, 'createRange').mockReturnValue(range as unknown as Range);
  const originals = new WeakMap<Element, Element>(); originals.set(text, text); const computed = browserComputedStyle();
  try {
    const result = collectWorkflowClippedTextShadows(root, originals, () => undefined, () => false);
    expect(result.items.map(item => item.copy)).toEqual([text]);
    expect(result.clips.map(rect => [rect.left, rect.right])).toEqual([[40, 110]]);
  } finally { computed.mockRestore(); createRange.mockRestore(); root.remove(); }
});

it('leaves an unbounded text shadow unchanged', () => {
  const root = document.createElement('div'); const text = document.createElement('span'); text.style.textShadow = '30px 0 4px red'; text.textContent = 'label';
  root.append(text); document.body.append(root);
  const range = { selectNode: vi.fn(), getClientRects: () => [{}], detach: vi.fn() };
  const createRange = vi.spyOn(document, 'createRange').mockReturnValue(range as unknown as Range);
  const originals = new WeakMap<Element, Element>(); originals.set(text, text);
  try { expect(collectWorkflowClippedTextShadows(root, originals, () => undefined, () => false).items).toEqual([]); }
  finally { createRange.mockRestore(); root.remove(); }
});
