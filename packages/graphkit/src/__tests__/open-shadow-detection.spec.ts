// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { hasWorkflowOpenShadow } from '../open-shadow-detection.js';
it('detects open roots on the renderer or a light-DOM descendant', () => {
  const root = document.createElement('div'); const nested = document.createElement('div'); root.append(nested);
  expect(hasWorkflowOpenShadow(root)).toBe(false); nested.attachShadow({mode:'open'});
  expect(hasWorkflowOpenShadow(root)).toBe(true); expect(hasWorkflowOpenShadow(nested)).toBe(true);
});
it('does not pretend to detect a closed root', () => {
  const root = document.createElement('div'); root.attachShadow({mode:'closed'});
  expect(hasWorkflowOpenShadow(root)).toBe(false);
});
