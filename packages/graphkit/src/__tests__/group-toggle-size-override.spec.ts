// @vitest-environment jsdom
// Owner ruling (Story 6.3, Decision 1): the group toggle defaults to the Beehexa size-and-density
// foundation (--bh-size-target-minimum, 24 px screen target at every zoom) and a consumer can
// override that size with CSS. jsdom has no CSS layout, so the rendered toggle box is mocked from
// the custom property the consumer set on the host, which is what the browser cascade produces.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
import { createWorkflowGroupHeader } from '../group-header.js';

afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); });

const tokenSize = (element: HTMLElement) => {
  for (let item: HTMLElement | null = element; item; item = item.parentElement) {
    const value = Number.parseFloat(item.style.getPropertyValue('--bh-size-target-minimum')); if (Number.isFinite(value)) return value;
  }
  return 24; // @beehexa/design-tokens: --bh-size-target-minimum: 24px
};
function geometry() {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function(this: HTMLElement) { if (this.dataset.groupToggle !== undefined) return tokenSize(this); if (this.hasAttribute('data-workflow-group-header')) return 124; if (this.hasAttribute('data-workflow-group-card')) return 100; return Number.parseFloat(this.style.width) || 100; });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function(this: HTMLElement) { if (this.dataset.groupToggle !== undefined) return tokenSize(this); return Number.parseFloat(this.style.height) || 40; });
}
const settle = async () => { for (let i = 0; i < 4; i++) await new Promise(r => setTimeout(r, 20)); };
const mount = (consumerSize?: string) => {
  geometry(); const host = document.createElement('div'); if (consumerSize) host.style.setProperty('--bh-size-target-minimum', consumerSize); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'g', label: 'Group', position: { x: 0, y: 0 }, width: 300, height: 200, group: { expanded: true }, cardLook: { title: 'Group' } }, { id: 'c', label: 'Child', position: { x: 20, y: 80 }, parentId: 'g', width: 80, height: 40 }], edges: [] });
  const space = () => host.querySelector<HTMLElement>('[data-workflow-group-header]')!.lastElementChild as HTMLElement;
  return { canvas, space };
};

it('defaults the reserved header toggle space to the Beehexa minimum target token', () => {
  const { header } = createWorkflowGroupHeader(document, () => {});
  const space = header.lastElementChild as HTMLElement;
  expect(space.style.width).toBe('var(--bh-size-target-minimum, 1.5rem)'); expect(space.style.height).toBe('var(--bh-size-target-minimum, 1.5rem)');
});

it('styles the canvas toggle from the Beehexa target tokens so a consumer can override them', () => {
  const source = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../canvas.ts'), 'utf8');
  expect(source).toContain('.graphkit-canvas [data-group-toggle] { width:var(--bh-size-target-minimum, 1.5rem); height:var(--bh-size-target-minimum, 1.5rem);');
  expect(source).toContain('.graphkit-canvas [data-group-toggle] { width:var(--bh-size-target-touch, 2.75rem); height:var(--bh-size-target-touch, 2.75rem); }');
});

it.each([0.5, 0.7, 1, 1.5])('reserves the 24 px default screen target at zoom %s', async zoom => {
  const { canvas, space } = mount(); canvas.setViewport({ x: 0, y: 0, zoom }); await settle();
  expect(Number.parseFloat(space().style.width) * zoom).toBeCloseTo(24, 3); expect(Number.parseFloat(space().style.height) * zoom).toBeCloseTo(24, 3); canvas.destroy();
});

it.each([0.5, 0.7, 1, 1.5])('reserves a consumer-overridden 40 px screen target at zoom %s', async zoom => {
  const { canvas, space } = mount('40px'); canvas.setViewport({ x: 0, y: 0, zoom }); await settle();
  expect(Number.parseFloat(space().style.width) * zoom).toBeCloseTo(40, 3); expect(Number.parseFloat(space().style.height) * zoom).toBeCloseTo(40, 3); canvas.destroy();
});
