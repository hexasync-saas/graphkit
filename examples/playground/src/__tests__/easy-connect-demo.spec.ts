import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { JSDOM } from 'jsdom';
import { expect, it } from 'vitest';

it('provides body connection, a drag strip and keyboard access with controlled acceptance', async () => {
  const repo = process.cwd(); const demo = resolve(repo, 'examples/playground/demo');
  const bundle = await build({ entryPoints: [resolve(demo, 'easy-connect.ts')], bundle: true, format: 'iife', write: false, outdir: demo, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': resolve(repo, 'packages/graphkit/styles/theme.css'), '@beehexa/graphkit': resolve(repo, 'packages/graphkit/src/index.ts') } });
  const dom = new JSDOM(await readFile(resolve(demo, 'easy-connect.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  try {
    dom.window.eval(bundle.outputFiles.find(file => file.path.endsWith('.js'))!.text); const doc = dom.window.document;
    const handle = (node: string, kind: string) => doc.querySelector<HTMLElement>(`[data-node-id="${node}"] [data-handle-kind="${kind}"]`)!;
    const source = handle('one', 'source'); const target = handle('two', 'target'); expect(source.style.width).toBe('100%'); expect(source.style.top).toBe('18px'); expect(source.getAttribute('role')).toBe('button');
    source.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); expect(source.style.pointerEvents).toBe('none');
    target.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); expect(source.style.pointerEvents).toBe('auto'); expect(doc.querySelectorAll('[data-edge-id]')).toHaveLength(1);
    doc.querySelector<HTMLSelectElement>('#decision')!.value = 'defer'; handle('two', 'source').dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); handle('three', 'target').dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); expect(doc.querySelectorAll('[data-edge-id]')).toHaveLength(1);
  } finally { dom.window.close(); }
});
