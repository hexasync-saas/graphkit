// @vitest-environment jsdom
import { flushSync } from 'react-dom';
import { nextTick } from 'vue';
import { describe, expect, it } from 'vitest';
import { createReactEdgeRenderer, createReactHandleRenderer, createReactNodeRenderer, createVueEdgeRenderer, createVueHandleRenderer, createVueNodeRenderer } from '../../demo/framework-renderers';
import { createWorkflowRendererRegistry, type WorkflowRendererContext } from '@beehexa/graphkit';

type Context = WorkflowRendererContext<{ label: string }>;
const context = (label: string): Context => ({ id: 'a', type: 'custom', state: { label }, geometry: {}, commands: {} });

describe('framework-hosted custom node content', () => {
  it.each([
    ['vue', createVueNodeRenderer<Context>],
    ['react', createReactNodeRenderer<Context>],
  ] as const)('%s mounts interactive content, updates without remount and disposes', async (framework, factory) => {
    const container = document.createElement('div'); document.body.append(container);
    const renderer = factory((value) => value.state.label);
    const failures: unknown[] = [];
    const registry = createWorkflowRendererRegistry<Context>((failure) => failures.push(failure));
    registry.register('node', 'custom', renderer);
    const mounted = registry.mount('node', 'custom', container, context('Before'));
    await nextTick();
    const card = container.querySelector<HTMLElement>(`[data-framework-card="${framework}"]`)!;
    expect(card.querySelector('[data-label]')?.textContent).toBe('Before');
    const button = card.querySelector<HTMLButtonElement>('button')!;
    flushSync(() => button.click());
    await nextTick();
    expect(button.textContent).toBe('Count: 1');
    mounted.update(context('After'));
    await nextTick();
    expect(container.querySelector('[data-label]')?.textContent).toBe('After');
    expect(container.querySelector('[data-framework-card]')).toBe(card);
    expect(button.textContent).toBe('Count: 1');
    mounted.dispose();
    expect(container.childElementCount).toBe(0);
    expect(failures).toEqual([]);
    container.remove();
  });
});

type RoutedContext = WorkflowRendererContext<{ label: string }, { x: number; y: number; path: string }, { requestMeasurement(): void }>;

describe('framework-hosted edge and handle content', () => {
  it.each([
    ['vue', createVueEdgeRenderer<RoutedContext>, createVueHandleRenderer<RoutedContext>],
    ['react', createReactEdgeRenderer<RoutedContext>, createReactHandleRenderer<RoutedContext>],
  ] as const)('%s updates SVG route and remeasures an interactive handle', async (framework, edgeFactory, handleFactory) => {
    let measurements = 0;
    const context = (label: string, path: string): RoutedContext => ({ id: 'e', type: 'custom', state: { label }, geometry: { x: 5, y: 8, path }, commands: { requestMeasurement: () => { measurements++; } } });
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const edgeHost = document.createElementNS('http://www.w3.org/2000/svg', 'g'); svg.append(edgeHost); document.body.append(svg);
    const handleHost = document.createElement('div'); document.body.append(handleHost);
    const registry = createWorkflowRendererRegistry<RoutedContext>(() => { throw new Error('Unexpected renderer failure'); });
    registry.register('edge', 'custom', edgeFactory((value) => value.state.label));
    registry.register('handle', 'custom', handleFactory());
    const edge = registry.mount('edge', 'custom', edgeHost, context('Before', 'M0,0 L10,10'));
    const handle = registry.mount('handle', 'custom', handleHost, context('Before', 'M0,0 L10,10'));
    await nextTick();
    const group = edgeHost.querySelector(`[data-framework-edge="${framework}"]`)!;
    expect(group.querySelector('path')?.getAttribute('d')).toBe('M0,0 L10,10');
    edge.update(context('After', 'M1,2 L30,40'));
    await nextTick();
    expect(edgeHost.querySelector(`[data-framework-edge="${framework}"]`)).toBe(group);
    expect(group.querySelector('path')?.getAttribute('d')).toBe('M1,2 L30,40');
    expect(group.querySelector('[data-edge-text]')?.textContent).toBe('After');
    const button = handleHost.querySelector<HTMLButtonElement>(`[data-framework-handle="${framework}"]`)!;
    flushSync(() => button.click()); await nextTick(); await nextTick();
    expect(button.textContent).toBe('Wide port');
    expect(measurements).toBe(1);
    edge.dispose(); handle.dispose();
    expect(edgeHost.childElementCount).toBe(0); expect(handleHost.childElementCount).toBe(0);
    svg.remove(); handleHost.remove();
  });
});

it('does not request Vue handle measurement after disposal before the next tick', async () => {
  const container = document.createElement('div'); document.body.append(container);
  let measurements = 0;
  const handle = createVueHandleRenderer<RoutedContext>()(container, {
    id: 'port', type: 'custom', state: { label: 'Port' }, geometry: { x: 0, y: 0, path: '' },
    commands: { requestMeasurement: () => { measurements++; } },
  });
  container.querySelector<HTMLButtonElement>('button')!.click();
  handle.dispose();
  const remounted = createVueHandleRenderer<RoutedContext>()(container, {
    id: 'port', type: 'custom', state: { label: 'Port' }, geometry: { x: 0, y: 0, path: '' },
    commands: { requestMeasurement: () => { measurements++; } },
  });
  await nextTick(); await nextTick();
  expect(measurements).toBe(0);
  container.querySelector<HTMLButtonElement>('button')!.click();
  await nextTick(); await nextTick();
  expect(measurements).toBe(1);
  remounted.dispose(); container.remove();
});
