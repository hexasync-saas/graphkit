// @vitest-environment node
import { expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { createWorkflowKeyPress } from '../key-press.js';

it('imports without browser globals and accepts an explicit window for a generic target', () => {
  expect(() => createWorkflowKeyPress('a')).toThrow(/browser document or element target/i);
  const dom = new JSDOM('<body></body>'); const view = dom.window; const target = new view.EventTarget();
  expect(() => createWorkflowKeyPress('a', { target })).toThrow(/browser window/i);
  const observer = createWorkflowKeyPress('a', { target, window: view as unknown as Window });
  target.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'a', code: 'KeyA' })); expect(observer.get()).toBe(true);
  observer.destroy(); dom.window.close();
});
