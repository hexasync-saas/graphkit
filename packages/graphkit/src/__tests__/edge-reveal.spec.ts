// @vitest-environment jsdom
// `createWorkflowEdgeReveal`, moved from the extension's profile canvas look (`createDependencyFocus`). The extension
// checks it only in a browser runner, so these cases pin the behaviour of its source, including how often it repaints.
import { afterEach, describe, expect, it } from 'vitest';
import { createWorkflowEdgeReveal } from '../edge-reveal.js';

afterEach(() => { document.head.querySelectorAll('style[data-graphkit-edge-reveal-style]').forEach(style => style.remove()); document.body.replaceChildren(); });

const setup = () => {
  const viewport = document.createElement('div'); document.body.append(viewport);
  viewport.innerHTML = '<div data-node-id="a"><span>A</span></div><div data-node-id="b">B</div><div data-node-id="c">C</div><svg><path data-edge-id="ab"></path><path data-edge-hit="ab"></path><path data-edge-id="bc"></path></svg>';
  const reveal = createWorkflowEdgeReveal(viewport);
  const styles = [...document.head.querySelectorAll<HTMLStyleElement>('style[data-graphkit-edge-reveal-style]')];
  const style = styles.at(-1)!;
  const writes = new MutationObserver(() => {}); writes.observe(style, { childList: true, characterData: true, subtree: true });
  const repaints = () => writes.takeRecords().length;
  const scope = viewport.getAttribute('data-graphkit-edge-reveal');
  const rule = (...ids: string[]) => ids.length ? `${ids.map(id => `[data-graphkit-edge-reveal="${scope}"] [data-edge-id="${id}"],[data-graphkit-edge-reveal="${scope}"] [data-edge-hit="${id}"],[data-graphkit-edge-reveal="${scope}"] [data-edge-marker="${id}"]`).join(',')}{visibility:hidden!important;pointer-events:none!important}` : '';
  const over = (selector: string, type = 'pointerover') => viewport.querySelector(selector)!.dispatchEvent(new Event(type, { bubbles: true }));
  return { viewport, reveal, style, repaints, rule, over, scope };
};
const edges = [{ id: 'ab', source: 'a', target: 'b' }, { id: 'bc', source: 'b', target: 'c' }];

describe('edge reveal', () => {
  it('hides every given edge — path, hit area and marker — within this viewport only', () => {
    const { reveal, style, rule, scope } = setup();
    expect(style.textContent).toBe('');
    reveal.setEdges(edges);
    expect(style.textContent).toBe(rule('ab', 'bc'));
    expect(scope).toMatch(/^\d+$/);
  });

  it('shows the edges of a hovered or focused node, and of selected nodes', () => {
    const { reveal, style, rule, over } = setup();
    reveal.setEdges(edges);
    over('[data-node-id="a"] span'); expect(style.textContent).toBe(rule('bc'));
    over('[data-node-id="c"]', 'focusin'); expect(style.textContent).toBe(rule('ab'));
    over('svg'); reveal.setSelected(['b']); expect(style.textContent).toBe(rule());
    reveal.setSelected([]); expect(style.textContent).toBe(rule('ab', 'bc'));
  });

  it('repaints only when the hovered node changes or a setter is called', () => {
    const { reveal, repaints, over } = setup();
    reveal.setEdges(edges); expect(repaints()).toBeGreaterThan(0);
    over('[data-node-id="a"]'); expect(repaints()).toBeGreaterThan(0);
    over('[data-node-id="a"] span'); over('[data-node-id="a"]', 'focusin');
    expect(repaints()).toBe(0);
  });

  it('escapes edge IDs in its selectors', () => {
    const { reveal, style } = setup();
    reveal.setEdges([{ id: 'say "hi"', source: 'x', target: 'y' }]);
    const escaped = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape('say "hi"') : 'say \\"hi\\"';
    expect(style.textContent).toContain(`[data-edge-id="${escaped}"]`);
  });

  it('scopes two viewports apart, and releases its stylesheet, listeners and mark on dispose', () => {
    const first = setup(); const second = setup();
    expect(first.scope).not.toBe(second.scope);
    first.reveal.setEdges(edges); first.repaints(); first.reveal.dispose();
    expect(first.style.isConnected).toBe(false); expect(first.viewport.hasAttribute('data-graphkit-edge-reveal')).toBe(false);
    first.over('[data-node-id="a"]'); expect(first.repaints()).toBe(0);
    expect(second.style.isConnected).toBe(true);
    second.reveal.dispose();
  });
});
