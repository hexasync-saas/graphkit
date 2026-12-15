import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { JSDOM } from 'jsdom';
import { expect, it } from 'vitest';

it('treats a host element with a copied edge attribute as pane content', async () => {
  const repo = process.cwd(); const demo = resolve(repo, 'examples/playground/demo');
  const bundle = await build({ entryPoints: [resolve(demo, 'editor-actions.ts')], bundle: true, format: 'iife', write: false, outdir: demo, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': resolve(repo, 'packages/graphkit/styles/theme.css'), '@beehexa/graphkit': resolve(repo, 'packages/graphkit/src/index.ts') } });
  const dom = new JSDOM(await readFile(resolve(demo, 'editor-actions.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  try {
    dom.window.eval(bundle.outputFiles.find(file => file.path.endsWith('.js'))!.text);
    const doc = dom.window.document; const fake = doc.createElement('span'); fake.dataset.edgeHit = 'source-target'; doc.querySelector('[data-workflow-scene]')!.append(fake);
    const event = new dom.window.MouseEvent('drop', { bubbles: true, cancelable: true, clientX: 250, clientY: 100 });
    Object.defineProperty(event, 'dataTransfer', { value: { types: ['application/x-graphkit-node+json'], getData: () => JSON.stringify({ version: 1, type: 'step' }) } });
    fake.dispatchEvent(event); await new Promise(resolve => setTimeout(resolve, 0));
    expect(event.defaultPrevented).toBe(true); expect(doc.querySelectorAll('[data-node-id]')).toHaveLength(3); expect(doc.querySelectorAll('[data-edge-id]')).toHaveLength(1);
  } finally { dom.window.close(); }
});

it('splits an edge on typed drop only after host acceptance', async () => {
  const repo = process.cwd(); const demo = resolve(repo, 'examples/playground/demo');
  const bundle = await build({ entryPoints: [resolve(demo, 'editor-actions.ts')], bundle: true, format: 'iife', write: false, outdir: demo, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': resolve(repo, 'packages/graphkit/styles/theme.css'), '@beehexa/graphkit': resolve(repo, 'packages/graphkit/src/index.ts') } });
  const dom = new JSDOM(await readFile(resolve(demo, 'editor-actions.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  try {
    dom.window.eval(bundle.outputFiles.find(file => file.path.endsWith('.js'))!.text);
    const doc = dom.window.document; const flush = () => new Promise(resolve => setTimeout(resolve, 0));
    const drop = async () => {
      const hit = doc.querySelector('[data-edge-hit="source-target"]')!;
      const event = new dom.window.MouseEvent('drop', { bubbles: true, cancelable: true, clientX: 250, clientY: 100 });
      Object.defineProperty(event, 'dataTransfer', { value: { types: ['application/x-graphkit-node+json'], getData: () => JSON.stringify({ version: 1, type: 'step' }) } });
      hit.dispatchEvent(event); await flush();
    };
    const decision = doc.querySelector<HTMLSelectElement>('#decision')!;
    // A host control cannot claim the canvas edge hit path by copying its attribute.
    const fake = doc.createElement('button'); fake.dataset.edgeHit = 'source-target'; doc.querySelector('[data-workflow-scene]')!.append(fake);
    const hostDrop = new dom.window.MouseEvent('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(hostDrop, 'dataTransfer', { value: { types: ['application/x-graphkit-node+json'], getData: () => JSON.stringify({ version: 1, type: 'step' }) } });
    fake.dispatchEvent(hostDrop); await flush(); expect(hostDrop.defaultPrevented).toBe(false); expect(doc.querySelector('#status')?.textContent).toBe('Ready.'); fake.remove();
    decision.value = 'reject'; await drop();
    expect(doc.querySelectorAll('[data-node-id]')).toHaveLength(2);
    decision.value = 'defer'; await drop();
    expect(doc.querySelectorAll('[data-node-id]')).toHaveLength(2); expect(doc.querySelector('#status')?.textContent).toContain('proposed');
    decision.value = 'accept'; await drop();
    expect(doc.querySelectorAll('[data-node-id]')).toHaveLength(3);
    expect(doc.querySelectorAll('[data-edge-id]')).toHaveLength(2);
    expect(doc.querySelector('[data-node-id^=external-]')?.getAttribute('aria-label')).toContain('Incoming: Source. Outgoing: Target.');
    expect(doc.querySelector('#status')?.textContent).toContain('inserted');
    doc.querySelector<HTMLButtonElement>('#undo')!.click();expect(doc.querySelectorAll('[data-node-id]')).toHaveLength(2);expect(doc.querySelectorAll('[data-edge-id]')).toHaveLength(1);
    doc.querySelector<HTMLButtonElement>('#redo')!.click();expect(doc.querySelectorAll('[data-node-id]')).toHaveLength(3);expect(doc.querySelectorAll('[data-edge-id]')).toHaveLength(2);
  } finally { dom.window.close(); }
});

it('offers keyboard buttons to insert an existing selected step on a selected edge', async () => {
  const repo = process.cwd(); const demo = resolve(repo, 'examples/playground/demo');
  const bundle = await build({ entryPoints: [resolve(demo, 'editor-actions.ts')], bundle: true, format: 'iife', write: false, outdir: demo, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': resolve(repo, 'packages/graphkit/styles/theme.css'), '@beehexa/graphkit': resolve(repo, 'packages/graphkit/src/index.ts') } });
  const dom = new JSDOM(await readFile(resolve(demo, 'editor-actions.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  try {
    dom.window.eval(bundle.outputFiles.find(file => file.path.endsWith('.js'))!.text); const doc = dom.window.document;
    doc.querySelector<HTMLButtonElement>('#add-step')!.click(); await new Promise(resolve => setTimeout(resolve, 0));
    doc.querySelector<HTMLElement>('[data-node-id^="external-"]')!.click();
    doc.querySelector('[data-edge-hit="source-target"]')!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, ctrlKey: true }));
    doc.querySelector<HTMLButtonElement>('#insert-existing')!.click();
    expect(doc.querySelector('#status')?.textContent).toBe('Step inserted on connection.'); expect(doc.querySelectorAll('[data-node-id]')).toHaveLength(3); expect(doc.querySelectorAll('[data-edge-id]')).toHaveLength(2);
    expect(doc.querySelector('[data-node-id^=external-]')?.getAttribute('aria-label')).toContain('Incoming: Source. Outgoing: Target.');
    doc.querySelector<HTMLButtonElement>('#undo')!.click();expect(doc.querySelectorAll('[data-node-id]')).toHaveLength(3);expect(doc.querySelectorAll('[data-edge-id]')).toHaveLength(1);
    doc.querySelector<HTMLButtonElement>('#redo')!.click();expect(doc.querySelectorAll('[data-edge-id]')).toHaveLength(2);
  } finally { dom.window.close(); }
});
