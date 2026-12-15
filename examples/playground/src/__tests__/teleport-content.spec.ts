// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { moveDemoNodeContent } from '../../demo/teleport-content.js';

it('retains the same focused content while moving between hosts', () => {
  const first = document.createElement('div'); const second = document.createElement('div'); const content = document.createElement('div'); const input = document.createElement('input');
  document.body.append(first, second); first.append(content); content.append(input); input.focus();
  try { moveDemoNodeContent(content, second); expect(second.firstChild).toBe(content); expect(document.activeElement).toBe(input); }
  finally { first.remove(); second.remove(); }
});

it('does not steal focus if the host moves it elsewhere during fallback', () => {
  const first = document.createElement('div'); const second = document.createElement('div'); const content = document.createElement('div'); const input = document.createElement('input'); const other = document.createElement('input');
  document.body.append(first, second, other); first.append(content); content.append(input); input.focus(); const append = second.append.bind(second); second.append = (...nodes) => { other.focus(); append(...nodes); };
  try { moveDemoNodeContent(content, second); expect(document.activeElement).toBe(other); }
  finally { first.remove(); second.remove(); other.remove(); }
});
