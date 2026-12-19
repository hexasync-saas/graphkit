// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { snapshotWorkflowSvgUseCss } from '../svg-use-css-safety.js';

it('batches simple positive selectors and ignores unmatchable anchored control rules', () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.innerHTML = '<defs><g class="shape"><rect data-paint="a:b"/></g></defs><use class="host"/>'; document.body.append(svg);
  const style = document.createElement('style'); style.textContent = '.canvas [data-control]:hover { color: red } :is(g.shape, rect[data-paint="a:b"]) { fill: red } .host rect { stroke: blue }'; document.head.append(style);
  try { const snapshot = snapshotWorkflowSvgUseCss(document)!; expect(snapshot).toBeDefined(); expect(snapshot.matched.has(svg.querySelector('g')!)).toBe(true); expect(snapshot.matched.has(svg.querySelector('rect')!)).toBe(true); expect(snapshot.unchanged()).toBe(true); }
  finally { style.remove(); svg.remove(); }
});

it.each(['g.shape:last-child', 'g.shape:not(.other)', 'g.shape:has(rect)'])('rejects unproven selector %s', selector => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.innerHTML = '<g class="shape"><rect/></g>'; document.body.append(svg);
  const style = document.createElement('style'); style.textContent = `${selector}{fill:red}`; document.head.append(style);
  try { expect(snapshotWorkflowSvgUseCss(document)).toBeUndefined(); } finally { style.remove(); svg.remove(); }
});

it('detects stylesheet CSSOM and media changes without requiring a DOM mutation', () => {
  const style = document.createElement('style'); style.textContent = 'rect { fill: red }'; document.head.append(style);
  try { const first = snapshotWorkflowSvgUseCss(document)!; expect(first.unchanged()).toBe(true); style.sheet!.insertRule('g { fill: blue }'); expect(first.unchanged()).toBe(false); const second = snapshotWorkflowSvgUseCss(document)!; style.sheet!.disabled = true; expect(second.unchanged()).toBe(false); }
  finally { style.remove(); }
});

it('does not certify a pending stylesheet link', () => {
  const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = 'https://example.test/missing.css'; document.head.append(link);
  try { expect(snapshotWorkflowSvgUseCss(document)).toBeUndefined(); } finally { link.remove(); }
});

it('rejects namespaced selectors it cannot prove', () => {
  const style = document.createElement('style'); style.textContent = 'rect { fill: red }'; document.head.append(style);
  try { // An undeclared prefix such as svg|rect is invalid CSS and ignored; |rect (no namespace) stays namespaced.
    const rule = style.sheet!.cssRules[0] as CSSStyleRule; rule.selectorText = '|rect'; expect(rule.selectorText).toBe('|rect'); expect(snapshotWorkflowSvgUseCss(document)).toBeUndefined(); } finally { style.remove(); }
});

it('rejects CSSOM selectors with unresolved escapes', () => {
  const style = document.createElement('style'); style.textContent = 'rect { fill: red }'; document.head.append(style);
  try { // CSSOM serializes r\65 ct as rect; a class starting with a digit keeps its escape.
    const rule = style.sheet!.cssRules[0] as CSSStyleRule; rule.selectorText = String.raw`.\31 23`; expect(rule.selectorText).toBe(String.raw`.\31 23`); expect(snapshotWorkflowSvgUseCss(document)).toBeUndefined(); } finally { style.remove(); }
});

it('does not treat universal font-feature rules as shape selectors when raw geometry is font-independent', () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.innerHTML = '<g id="shape"><rect width="40" height="40"/></g>'; document.body.append(svg);
  const style = document.createElement('style'); style.textContent = '*, ::before, ::after { font-feature-settings: normal !important; }'; document.head.append(style);
  try { const snapshot = snapshotWorkflowSvgUseCss(document)!; expect(snapshot).toBeDefined(); expect(snapshot.matched.has(svg.querySelector('#shape')!)).toBe(false); }
  finally { style.remove(); svg.remove(); }
});
