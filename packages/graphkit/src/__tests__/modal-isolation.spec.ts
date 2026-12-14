// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { syncModalIsolation, type ModalEntry } from '../modal-isolation.js';
afterEach(() => { syncModalIsolation(document, []); document.body.replaceChildren(); });
it('isolates through a shadow host and restores the parent modal when the nested modal closes', () => {
  const background = document.createElement('button'); const host = document.createElement('div'); document.body.append(background, host); const shadow = host.attachShadow({ mode: 'open' });
  const sibling = document.createElement('button'); const outer = document.createElement('div'); shadow.append(sibling, outer); const inner = document.createElement('div'); outer.append(inner);
  const parent: ModalEntry = { returnFocus: null, backdrop: outer, scope: document.body }; const child: ModalEntry = { returnFocus: null, backdrop: inner, scope: document.body };
  syncModalIsolation(document, [parent]); expect(background.hasAttribute('inert')).toBe(true); expect(sibling.hasAttribute('inert')).toBe(true); expect(outer.hasAttribute('inert')).toBe(false);
  syncModalIsolation(document, [parent, child]); expect(inner.hasAttribute('inert')).toBe(false); expect(outer.hasAttribute('inert')).toBe(false);
  syncModalIsolation(document, [parent]); expect(background.hasAttribute('inert')).toBe(true); syncModalIsolation(document, []); expect(background.hasAttribute('inert')).toBe(false); expect(sibling.hasAttribute('inert')).toBe(false);
});

it('preserves host changes to isolation attributes while open', () => {
  const background = document.createElement('div'); background.setAttribute('aria-hidden', 'false'); const backdrop = document.createElement('div'); document.body.append(background, backdrop);
  const entry: ModalEntry = { returnFocus: null, backdrop, scope: document.body }; syncModalIsolation(document, [entry]);
  background.removeAttribute('inert'); background.setAttribute('aria-hidden', 'host-change'); syncModalIsolation(document, []);
  expect(background.hasAttribute('inert')).toBe(false); expect(background.getAttribute('aria-hidden')).toBe('host-change');
});
