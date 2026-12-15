import { JSDOM } from 'jsdom';
import { expect, it } from 'vitest';
import { createWorkflowNodeCardRenderer, type WorkflowNodeCardLook } from '../node-card.js';
import type { WorkflowCanvasRendererContext, WorkflowCanvasNode } from '../canvas.js';
const node: WorkflowCanvasNode = { id: 'a', label: 'A', position: { x: 0, y: 0 } };
const context: WorkflowCanvasRendererContext = { id: 'a', type: 'card', state: node, geometry: { x: 0, y: 0, width: 240, height: 80 }, commands: { selectNode() {}, requestMeasurement() {} } };
it('retains unchanged logo elements and fallback across updates and duplicate reordering', () => {
  const dom = new JSDOM('<div id="host"></div>', { url: 'https://example.test' }); const host = dom.window.document.querySelector<HTMLElement>('#host')!;
  let logos: NonNullable<WorkflowNodeCardLook['logos']> = [{ src: '/logo.png', alt: 'Source', role: 'source' }, { src: '/logo.png', alt: 'Destination', role: 'destination' }];
  const card = createWorkflowNodeCardRenderer({ look: () => ({ title: 'A', logos }) }); const handle = card.factory(host, context);
  try {
    const first = [...host.querySelectorAll<HTMLImageElement>('img')]; first[0]!.dispatchEvent(new dom.window.Event('error')); const fallback = first[0]!.nextElementSibling as HTMLElement; expect(fallback.hidden).toBe(false);
    handle.update(context); expect(host.querySelectorAll('img')[0] === first[0] && host.querySelectorAll('img')[1] === first[1]).toBe(true); expect(fallback.hidden).toBe(false);
    logos = [logos[1]!, logos[0]!]; card.refresh(); expect(host.querySelectorAll('img')[0] === first[1] && host.querySelectorAll('img')[1] === first[0]).toBe(true); expect(fallback.hidden).toBe(false);
    first[0]!.dispatchEvent(new dom.window.Event('load')); expect(first[0]!.hidden).toBe(false); expect(fallback.hidden).toBe(true);
    logos = [{ src: '/new.png', alt: 'Source', role: 'source' }]; card.refresh(); const replacement = host.querySelector<HTMLImageElement>('img')!; expect(replacement).not.toBe(first[0]);
    first[0]!.dispatchEvent(new dom.window.Event('error')); expect((replacement.nextElementSibling as HTMLElement).hidden).toBe(true);
  } finally { handle.dispose(); dom.window.close(); }
});

it('keeps the committed logo when an icon update fails before card replacement', () => {
  const dom = new JSDOM('<div id="host"></div>', { url: 'https://example.test' }); const host = dom.window.document.querySelector<HTMLElement>('#host')!; let fail = false;
  const card = createWorkflowNodeCardRenderer({ look: () => ({ title: 'A', icon: 'I', logos: [{ src: '/logo.png', alt: 'Logo' }] }), renderIcon: (_container, initial) => ({ update() { if (fail && initial.compact) throw new Error('icon failed'); }, dispose() {} }) });
  const handle = card.factory(host, context); const image = host.querySelector<HTMLImageElement>('img')!; image.dispatchEvent(new dom.window.Event('error'));
  try { fail = true; expect(() => card.refresh()).toThrow('icon failed'); expect(host.querySelector('img') === image).toBe(true); expect((image.nextElementSibling as HTMLElement).hidden).toBe(false); fail = false; card.refresh(); expect(host.querySelector('img') === image).toBe(true); }
  finally { handle.dispose(); dom.window.close(); }
});

it('replaces relative logos when the document base changes and retains absolute logos', () => {
  const dom = new JSDOM('<base href="https://example.test/one/"><div id="host"></div>', { url: 'https://example.test/' });
  const document = dom.window.document; const host = document.querySelector<HTMLElement>('#host')!;
  const card = createWorkflowNodeCardRenderer({ look: () => ({ title: 'A', logos: [{ src: 'logo.png', alt: 'Relative' }, { src: 'https://example.test/static.png', alt: 'Absolute' }] }) });
  const handle = card.factory(host, context);
  try {
    const [relative, absolute] = [...host.querySelectorAll<HTMLImageElement>('img')];
    document.querySelector('base')!.href = 'https://example.test/two/';
    card.refresh();
    const images = host.querySelectorAll<HTMLImageElement>('img');
    expect(images[0]).not.toBe(relative);
    expect(images[0]!.src).toBe('https://example.test/two/logo.png');
    expect(images[1]).toBe(absolute);
  } finally { handle.dispose(); dom.window.close(); }
});
