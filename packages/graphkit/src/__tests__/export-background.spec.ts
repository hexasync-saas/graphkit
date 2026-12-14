// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { workflowExportBackground } from '../export-background.js';

it('uses the nearest opaque ancestor, including a closed shadow host', () => {
  const host = document.createElement('div'); host.style.background = 'rgb(10, 20, 30)'; document.body.append(host);
  const shadow = host.attachShadow({ mode: 'closed' }); const root = document.createElement('div'); root.style.background = 'transparent'; shadow.append(root);
  expect(workflowExportBackground(root)).toBe('rgb(10, 20, 30)'); const solid = document.createElement('div'); solid.style.background = 'rgb(40, 50, 60)'; shadow.append(solid); expect(workflowExportBackground(solid)).toBe('rgb(40, 50, 60)'); host.remove();
});
it('composites partial alpha from the furthest relevant ancestor and propagates unsupported canvas', () => {
  const parent = document.createElement('div'); parent.style.background = 'rgb(0, 0, 200)'; const root = document.createElement('div'); root.style.background = 'rgba(200, 0, 0, 0.5)'; parent.append(root); document.body.append(parent);
  const fills: string[] = []; const context = { fillStyle: '', clearRect() {}, fillRect() { fills.push(this.fillStyle); }, getImageData() { return { data: new Uint8ClampedArray([100, 0, 100, 255]) }; } };
  const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
  expect(workflowExportBackground(root)).toBe('rgba(100, 0, 100, 1)'); expect(fills).toEqual(['rgb(0, 0, 200)', 'rgba(200, 0, 0, 0.5)']);
  getContext.mockReturnValue(null); expect(() => workflowExportBackground(root)).toThrow(/composite/); getContext.mockRestore(); parent.remove();
});
