import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { JSDOM } from 'jsdom';
import { expect, it } from 'vitest';

it.each(['multi', 'ghost'])('records %s connection creation for undo and redo', async action => {
  const repo = process.cwd(); const demo = resolve(repo, 'examples/playground/demo');
  const result = await build({ entryPoints: [resolve(demo, 'connections.ts')], bundle: true, format: 'iife', write: false, outdir: demo, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': resolve(repo, 'packages/graphkit/styles/theme.css'), '@beehexa/graphkit': resolve(repo, 'packages/graphkit/src/index.ts') } });
  const dom = new JSDOM(await readFile(resolve(demo, 'connections.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  try {
    dom.window.eval(result.outputFiles.find(file => file.path.endsWith('.js'))!.text);
    const doc = dom.window.document; const click = (selector: string) => doc.querySelector<HTMLElement>(selector)!.click();
    click('[data-node-id="one"]'); click(`#${action}`);
    expect(doc.querySelectorAll('[data-edge-id]')).toHaveLength(1);
    click('#undo'); expect(doc.querySelectorAll('[data-edge-id]')).toHaveLength(0);
    if (action === 'ghost') expect(doc.querySelectorAll('[data-node-id^="temporary"]')).toHaveLength(0);
    click('#redo'); expect(doc.querySelectorAll('[data-edge-id]')).toHaveLength(1);
    if (action === 'ghost') expect(doc.querySelectorAll('[data-node-id^="temporary"]')).toHaveLength(1);
  } finally { dom.window.close(); }
});

it('offers opt-in parallel proximity connections while preserving the default', async () => {
  const repo = process.cwd(); const demo = resolve(repo, 'examples/playground/demo');
  const result = await build({ entryPoints: [resolve(demo, 'connections.ts')], bundle: true, format: 'iife', write: false, outdir: demo, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': resolve(repo, 'packages/graphkit/styles/theme.css'), '@beehexa/graphkit': resolve(repo, 'packages/graphkit/src/index.ts') } });
  const dom = new JSDOM(await readFile(resolve(demo, 'connections.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  try {
    dom.window.eval(result.outputFiles.find(file => file.path.endsWith('.js'))!.text);
    const doc = dom.window.document; const proximity = doc.querySelector<HTMLInputElement>('#proximity')!; const parallel = doc.querySelector<HTMLInputElement>('#proximity-parallel')!;
    expect(parallel.checked).toBe(false); expect(parallel.closest('label')?.textContent).toContain('Allow parallel nearby connections');
    proximity.checked = true; proximity.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    const move = (from: number, to: number) => {
      const node = doc.querySelector<HTMLElement>('[data-node-id="one"]')!;
      node.dispatchEvent(new dom.window.MouseEvent('pointerdown', { button: 0, bubbles: true, clientX: from }));
      node.dispatchEvent(new dom.window.MouseEvent('pointermove', { button: 0, bubbles: true, clientX: to }));
      node.dispatchEvent(new dom.window.MouseEvent('pointerup', { button: 0, bubbles: true, clientX: to }));
    };
    move(0, 10); expect(doc.querySelectorAll('[data-edge-id]').length).toBe(1);
    move(0, 10); expect(doc.querySelectorAll('[data-edge-id]').length).toBe(1);
    parallel.checked = true; parallel.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    move(0, 10); expect(doc.querySelectorAll('[data-edge-id]').length).toBe(2);
  } finally { dom.window.close(); }
});

it('confirms temporary deletion, supports undo and keeps graph on cancellation', async () => {
  const repo = process.cwd(); const demo = resolve(repo, 'examples/playground/demo');
  const result = await build({ entryPoints: [resolve(demo, 'connections.ts')], bundle: true, format: 'iife', write: false, outdir: demo, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': resolve(repo, 'packages/graphkit/styles/theme.css'), '@beehexa/graphkit': resolve(repo, 'packages/graphkit/src/index.ts') } });
  const dom = new JSDOM(await readFile(resolve(demo, 'connections.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  try {
    let allow = true; const prompts: string[] = [];
    dom.window.confirm = message => { prompts.push(message ?? ''); return allow; };
    dom.window.eval(result.outputFiles.find(file => file.path.endsWith('.js'))!.text);
    const doc = dom.window.document; const click = (selector: string) => doc.querySelector<HTMLElement>(selector)!.click();
    click('[data-node-id="one"]'); click('#ghost');
    expect(doc.querySelectorAll('[data-node-id^="temporary"]').length).toBe(1);
    click('#delete'); await new Promise(resolve => setTimeout(resolve, 0));
    expect(prompts[0]).toContain('temporary-edge'); expect(doc.querySelectorAll('[data-node-id^="temporary"]').length).toBe(0);
    click('#undo'); expect(doc.querySelectorAll('[data-node-id^="temporary"]').length).toBe(1);
    allow = false; click('#delete'); await new Promise(resolve => setTimeout(resolve, 0));
    expect(doc.querySelectorAll('[data-node-id^="temporary"]').length).toBe(1);
  } finally { dom.window.close(); }
});
