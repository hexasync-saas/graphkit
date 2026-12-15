// @vitest-environment jsdom
// F5 (round 3): a shared wrap <style> removed by the host while users remain is restored by the next acquire.
import { expect, it } from 'vitest';
import { acquireWorkflowNodeCardWrapStyle } from '../node-card-wrap-style.js';

it('re-adds a removed shared wrap style on the next acquire and keeps one element per root', () => {
  const first = document.createElement('div'); const second = document.createElement('div'); document.body.append(first, second);
  const releaseFirst = acquireWorkflowNodeCardWrapStyle(first);
  const styles = () => document.head.querySelectorAll('[data-workflow-node-card-wrap-style]');
  expect(styles()).toHaveLength(1);
  styles()[0]!.remove();
  const releaseSecond = acquireWorkflowNodeCardWrapStyle(second);
  expect(styles()).toHaveLength(1);
  releaseFirst(); expect(styles()).toHaveLength(1);
  releaseSecond(); expect(styles()).toHaveLength(0);
  first.remove(); second.remove();
});
