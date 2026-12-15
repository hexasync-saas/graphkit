// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import {
  createWorkflowCanvas,
  type WorkflowCanvas,
  type WorkflowCanvasOptions,
} from '../canvas.js';

type Accessibility = {
  nodesFocusable?: boolean;
  edgesFocusable?: boolean;
  disableKeyboardA11y?: boolean;
  ariaLabelConfig?: { 'node.a11yDescription.default'?: string; 'edge.a11yDescription.default'?: string };
};
type Canvas = WorkflowCanvas & {
  setAccessibility(options: Accessibility): void;
};
const initial = () => ({
  nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, focusable: false },
    { id: 'b', label: 'B', position: { x: 250, y: 0 }, focusable: true },
    { id: 'c', label: 'C', position: { x: 500, y: 0 } },
  ],
  edges: [
    { id: 'ab', source: 'a', target: 'b', focusable: false },
    { id: 'bc', source: 'b', target: 'c', focusable: true },
  ],
});
function mount(policy: Accessibility = {}) {
  const host = document.createElement('div');
  document.body.append(host);
  const canvas = createWorkflowCanvas(host, initial(), {
    accessibility: policy,
  } as WorkflowCanvasOptions) as Canvas;
  return { host, canvas };
}
afterEach(() => document.body.replaceChildren());

it('uses roving node focus and per-item overrides of global focusability', () => {
  const { host, canvas } = mount({
    nodesFocusable: false,
    edgesFocusable: false,
  });
  const a = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
  const b = host.querySelector<HTMLElement>('[data-node-id="b"]')!;
  const c = host.querySelector<HTMLElement>('[data-node-id="c"]')!;
  expect(a.tabIndex).toBe(-1);
  expect(c.tabIndex).toBe(-1);
  expect(b.tabIndex).toBe(0);
  const ab = host.querySelector('[data-edge-hit="ab"]')!;
  const bc = host.querySelector('[data-edge-hit="bc"]')!;
  expect(ab.getAttribute('tabindex')).not.toBe('0');
  expect(bc.getAttribute('tabindex')).toBe('0');
  canvas.destroy();
});

it('updates focusability at runtime and returns focus safely when the focused item becomes ineligible', () => {
  const { host, canvas } = mount();
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  const b = host.querySelector<HTMLElement>('[data-node-id="b"]')!;
  b.focus();
  expect(document.activeElement).toBe(b);
  canvas.setAccessibility({ nodesFocusable: false, edgesFocusable: false });
  // An explicit item override remains focusable.
  expect(document.activeElement).toBe(b);
  canvas.graphState.updateNode('b', { focusable: false } as never);
  expect(document.activeElement).toBe(root);
  canvas.setAccessibility({ nodesFocusable: true, edgesFocusable: true });
  expect(host.querySelector<HTMLElement>('[data-node-id="c"]')!.tabIndex).toBe(
    0,
  );
  canvas.destroy();
});

it('disables element keyboard selection without affecting mouse selection and reenables it at runtime', () => {
  const { host, canvas } = mount({ disableKeyboardA11y: true });
  const node = host.querySelector<HTMLElement>('[data-node-id="b"]')!;
  node.focus();
  node.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
  expect(canvas.getSnapshot().nodes[1]!.selected).not.toBe(true);
  node.click();
  expect(canvas.getSnapshot().nodes[1]!.selected).toBe(true);
  canvas.graphState.resetSelectedElements();
  canvas.setAccessibility({ disableKeyboardA11y: false });
  node.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
  expect(canvas.getSnapshot().nodes[1]!.selected).toBe(true);
  canvas.destroy();
});

it('keeps custom input keyboard interaction when element keyboard accessibility is disabled', () => {
  const { host, canvas } = mount({ disableKeyboardA11y: true });
  const node = host.querySelector<HTMLElement>('[data-node-id="b"]')!;
  const input = document.createElement('input');
  node.append(input);
  input.focus();
  let delivered = false;
  input.addEventListener('keydown', () => {
    delivered = true;
  });
  const event = new KeyboardEvent('keydown', {
    key: ' ',
    bubbles: true,
    cancelable: true,
  });
  input.dispatchEvent(event);
  expect(delivered).toBe(true);
  expect(event.defaultPrevented).toBe(false);
  expect(canvas.getSnapshot().nodes[1]!.selected).not.toBe(true);
  canvas.destroy();
});

it('applies runtime localized accessible descriptions and removes keyboard instructions when disabled', () => {
  const { host, canvas } = mount();
  const options = {
    ariaLabelConfig: {
      'node.a11yDescription.default': 'Chọn bước bằng phím cách.',
      'edge.a11yDescription.default': 'Chọn kết nối bằng phím cách.',
    },
  };
  canvas.setAccessibility(options);
  const node = host.querySelector<HTMLElement>('[data-node-id="b"]')!;
  const edge = host.querySelector<SVGElement>('[data-edge-hit="bc"]')!;
  const text = (element: Element) => element.getAttribute('aria-describedby')?.split(/\s+/).map(id => document.getElementById(id)?.textContent).join(' ');
  expect(text(node)).toContain('Chọn bước bằng phím cách.');
  expect(text(edge)).toContain('Chọn kết nối bằng phím cách.');
  canvas.setAccessibility({ disableKeyboardA11y: true });
  expect(text(node) ?? '').not.toContain('Chọn bước bằng phím cách.');
  expect(text(edge) ?? '').not.toContain('Chọn kết nối bằng phím cách.');
  canvas.destroy();
});

it('opts into source-style arrow movement without changing Beehexa default', () => {
  const { host, canvas } = mount({ keyboardMode: 'vue-flow' } as Accessibility);
  canvas.graphState.updateNode('b', { selected: true });
  const node = host.querySelector<HTMLElement>('[data-node-id="b"]')!;
  node.focus();
  node.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  expect(canvas.getSnapshot().nodes[1]!.position.x).toBe(255);
  canvas.setAccessibility({ disableKeyboardA11y: true });
  node.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  expect(canvas.getSnapshot().nodes[1]!.position.x).toBe(255);
  canvas.destroy();
});

it('omits only the built-in selection instruction for nonselectable nodes as policy changes', () => {
  const { host, canvas } = mount();
  const node = () => host.querySelector<HTMLElement>('[data-node-id="b"]')!;
  const description = () => document.getElementById(node().getAttribute('aria-describedby') ?? '')?.textContent;
  try {
    expect(description()).toBe('Press space to select a node.');
    canvas.graphState.updateNode('b', { selectable: false });
    expect(node().getAttribute('aria-disabled')).toBe('true');
    expect(node().getAttribute('aria-describedby')).toBeNull();
    canvas.graphState.updateNode('b', { selectable: undefined });
    expect(description()).toBe('Press space to select a node.');
    canvas.interaction.setFlags({ elementsSelectable: false });
    expect(node().getAttribute('aria-disabled')).toBe('true');
    expect(node().getAttribute('aria-describedby')).toBeNull();
    canvas.graphState.updateNode('b', { selectable: true });
    expect(node().getAttribute('aria-disabled')).toBe('false');
    expect(description()).toBe('Press space to select a node.');
    canvas.graphState.updateNode('b', { selectable: undefined });
    expect(node().getAttribute('aria-describedby')).toBeNull();
    canvas.interaction.setFlags({ elementsSelectable: true });
    expect(description()).toBe('Press space to select a node.');
  } finally { canvas.destroy(); }
});

it('retains a host-provided node description for nonselectable nodes', () => {
  const { host, canvas } = mount();
  const node = () => host.querySelector<HTMLElement>('[data-node-id="b"]')!;
  const description = () => document.getElementById(node().getAttribute('aria-describedby') ?? '')?.textContent;
  try {
    canvas.graphState.updateNode('b', { selectable: false });
    expect(node().getAttribute('aria-describedby')).toBeNull();
    canvas.setAccessibility({ ariaLabelConfig: { 'node.a11yDescription.default': 'Custom workflow instructions' } });
    expect(description()).toBe('Custom workflow instructions');
    canvas.interaction.setFlags({ elementsSelectable: false });
    expect(description()).toBe('Custom workflow instructions');
    canvas.setAccessibility({ disableKeyboardA11y: true });
    expect(node().getAttribute('aria-describedby')).toBeNull();
    canvas.setAccessibility({ disableKeyboardA11y: false });
    expect(description()).toBe('Custom workflow instructions');
  } finally { canvas.destroy(); }
});
