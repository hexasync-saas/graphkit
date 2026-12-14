// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import {
  createWorkflowCanvas,
  type WorkflowCanvas,
  type WorkflowCanvasOptions,
} from '../canvas.js';

type FutureAccessibility = {
  showInteractiveControl?: boolean;
  disableKeyboardA11y?: boolean;
  keyboardMode?: 'beehexa' | 'vue-flow';
  ariaLabelConfig?: Record<
    string,
    string | ((position: { direction: string; x: number; y: number }) => string)
  >;
};
type FutureCanvas = WorkflowCanvas & {
  setAccessibility(update: FutureAccessibility): void;
};
function mount(accessibility: FutureAccessibility = {}, controlled = false) {
  const host = document.createElement('div');
  document.body.append(host);
  const options = {
    accessibility,
    ...(controlled ? { controlled: { nodes: true } } : {}),
  } as unknown as WorkflowCanvasOptions;
  const canvas = createWorkflowCanvas(
    host,
    {
      nodes: [
        { id: 'a', label: 'A', selected: true, position: { x: 10, y: 20 } },
      ],
      edges: [],
    },
    options,
  ) as FutureCanvas;
  return {
    host,
    canvas,
    node: host.querySelector<HTMLElement>('[data-node-id="a"]')!,
  };
}
function press(node: HTMLElement, key: string, shiftKey = false) {
  node.dispatchEvent(
    new KeyboardEvent('keydown', {
      key,
      shiftKey,
      bubbles: true,
      cancelable: true,
    }),
  );
}
const live = (host: HTMLElement) =>
  host.querySelector('[aria-live="assertive"]');
afterEach(() => document.body.replaceChildren());

it('uses the configured keyboard-enabled node description and updates it at runtime', () => {
  const { canvas, node } = mount({
    ariaLabelConfig: {
      'node.a11yDescription.keyboardDisabled':
        'Localized movement instructions',
    },
  });
  const description = () =>
    document.getElementById(node.getAttribute('aria-describedby') ?? '')
      ?.textContent;
  expect(description()).toContain('Localized movement instructions');
  canvas.setAccessibility({
    ariaLabelConfig: {
      'node.a11yDescription.keyboardDisabled': 'Updated movement instructions',
    },
  });
  expect(description()).toContain('Updated movement instructions');
  canvas.setAccessibility({ disableKeyboardA11y: true });
  expect(node.getAttribute('aria-describedby')).toBeNull();
  canvas.destroy();
});

it('announces accepted arrow and Shift+arrow movements using localized committed coordinates', () => {
  const message = ({
    direction,
    x,
    y,
  }: {
    direction: string;
    x: number;
    y: number;
  }) => `Moved ${direction} to ${x},${y}`;
  const { host, canvas, node } = mount({
    keyboardMode: 'vue-flow',
    ariaLabelConfig: { 'node.a11yDescription.ariaLiveMessage': message },
  });
  node.focus();
  press(node, 'ArrowRight');
  expect(live(host)?.textContent).toBe('Moved right to 15,20');
  press(node, 'ArrowDown', true);
  expect(live(host)?.textContent).toBe('Moved down to 15,40');
  canvas.setAccessibility({ disableKeyboardA11y: true });
  expect(live(host)).toBeNull();
  canvas.destroy();
});

it('does not announce an unaccepted controlled movement proposal', () => {
  const { host, canvas, node } = mount({ keyboardMode: 'vue-flow' }, true);
  expect(live(host)).not.toBeNull();
  node.focus();
  press(node, 'ArrowRight');
  expect(canvas.getSnapshot().nodes[0]!.position.x).toBe(10);
  expect(live(host)?.textContent).toBe('');
  canvas.destroy();
});

it('exposes an opt-in localized interaction toggle synchronized with all three flags', () => {
  const { host, canvas } = mount({
    showInteractiveControl: true,
    ariaLabelConfig: { 'controls.interactive.ariaLabel': 'Bật tắt tương tác' },
  });
  const button = host.querySelector<HTMLButtonElement>(
    'button[aria-label="Bật tắt tương tác"]',
  )!;
  expect(button).toBeTruthy();
  expect(button.getAttribute('aria-pressed')).toBe('true');
  button.click();
  expect(canvas.interaction.get()).toEqual({
    nodesDraggable: false,
    nodesConnectable: false,
    elementsSelectable: false,
  });
  expect(button.getAttribute('aria-pressed')).toBe('false');
  canvas.interaction.setFlags({ nodesConnectable: true });
  expect(button.getAttribute('aria-pressed')).toBe('true');
  button.click();
  expect(canvas.interaction.get()).toEqual({
    nodesDraggable: false,
    nodesConnectable: false,
    elementsSelectable: false,
  });
  canvas.setAccessibility({
    ariaLabelConfig: { 'controls.interactive.ariaLabel': 'Tương tác' },
  });
  expect(button.getAttribute('aria-label')).toBe('Tương tác');
  button.click();
  expect(canvas.interaction.get()).toEqual({
    nodesDraggable: true,
    nodesConnectable: true,
    elementsSelectable: true,
  });
  canvas.setAccessibility({ showInteractiveControl: false });
  expect(button.hidden || !button.isConnected).toBe(true);
  canvas.destroy();
});

it('interaction toggle operates with controlled graph state without committing graph changes', () => {
  const { host, canvas } = mount(
    {
      showInteractiveControl: true,
      ariaLabelConfig: {
        'controls.interactive.ariaLabel': 'Toggle interactions',
      },
    },
    true,
  );
  const button = host.querySelector<HTMLButtonElement>(
    'button[aria-label="Toggle interactions"]',
  )!;
  expect(button).toBeTruthy();
  button.click();
  expect(canvas.interaction.get()).toEqual({
    nodesDraggable: false,
    nodesConnectable: false,
    elementsSelectable: false,
  });
  expect(canvas.getSnapshot().nodes[0]!.selected).toBe(true);
  canvas.destroy();
});
