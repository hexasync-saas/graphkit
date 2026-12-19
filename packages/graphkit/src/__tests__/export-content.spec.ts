// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { hasWorkflowExportOverlayContent } from '../export-content.js';
import { mutableComputedStyleOf } from './mutable-computed-style.js';
afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); });
const box = (element: HTMLElement) => vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 100, bottom: 30, width: 100, height: 30, toJSON() {} });
it('distinguishes empty, hidden and painted overlays', () => {
  const original = mutableComputedStyleOf(window.getComputedStyle.bind(window)); vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => pseudo ? { content: 'none', display: 'inline', visibility: 'visible' } as CSSStyleDeclaration : original(element));
  const overlay = document.createElement('div'); document.body.append(overlay); box(overlay);
  expect(hasWorkflowExportOverlayContent(overlay)).toBe(false);
  const painted = document.createElement('div'); painted.style.backgroundColor = 'rgb(20, 30, 40)'; overlay.append(painted); box(painted);
  expect(hasWorkflowExportOverlayContent(overlay)).toBe(true);
  painted.style.display = 'none'; expect(hasWorkflowExportOverlayContent(overlay)).toBe(false);
});
it('finds visible children below a visibility-hidden container', () => {
  const original = window.getComputedStyle.bind(window); vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => pseudo ? { content: 'none', display: 'inline', visibility: 'visible' } as CSSStyleDeclaration : original(element));
  const overlay = document.createElement('div'); overlay.style.visibility = 'hidden'; const child = document.createElement('div'); child.style.visibility = 'visible'; child.style.backgroundColor = 'rgb(20, 30, 40)'; overlay.append(child); document.body.append(overlay); box(overlay); box(child);
  expect(hasWorkflowExportOverlayContent(overlay)).toBe(true);
});

it('does not classify unknown host-rendered elements as empty', () => {
  const original = window.getComputedStyle.bind(window); vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => pseudo ? { content: 'none', display: 'inline', visibility: 'visible' } as CSSStyleDeclaration : original(element));
  const overlay = document.createElement('div'); const custom = document.createElement('host-rendered-visual'); overlay.append(custom); document.body.append(overlay); box(overlay);
  custom.attachShadow({ mode: 'closed' });
  expect(hasWorkflowExportOverlayContent(overlay)).toBe(true);
});
