import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { JSDOM } from 'jsdom';
import { expect, it, vi } from 'vitest';

it('requires host confirmation before deleting nodes, edges or a selection', async () => {
  const repo = process.cwd(); const demo = resolve(repo, 'examples/playground/demo');
  const result = await build({ entryPoints: [resolve(demo, 'editor-actions.ts')], bundle: true, format: 'iife', write: false, outdir: demo, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': resolve(repo, 'packages/graphkit/styles/theme.css'), '@beehexa/graphkit': resolve(repo, 'packages/graphkit/src/index.ts') } });
  const dom = new JSDOM(await readFile(resolve(demo, 'editor-actions.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  const flush = () => new Promise((done) => setTimeout(done, 0));
  try {
    const confirmation = vi.fn(() => false); dom.window.confirm = confirmation;
    dom.window.eval(result.outputFiles.find((file) => file.path.endsWith('.js'))!.text);
    const doc = dom.window.document; const choice = doc.querySelector<HTMLSelectElement>('#menu-target')!;
    const openDelete = async (target: string) => { choice.value = target; doc.querySelector<HTMLButtonElement>('#show-menu')!.click(); const item = Array.from(doc.querySelectorAll<HTMLButtonElement>('[role=menuitem]')).find((button) => button.textContent === 'Delete')!; item.click(); await flush(); };
    await openDelete('node'); expect(doc.querySelector('#status')?.textContent).toBe('Deletion cancelled.'); expect(doc.querySelector('[data-node-id=source]')).not.toBeNull(); expect(doc.querySelector('[data-edge-id=source-target]')).not.toBeNull(); expect(confirmation).toHaveBeenCalledOnce();
    await openDelete('edge'); expect(doc.querySelector('[data-edge-id=source-target]')).not.toBeNull();
    confirmation.mockReturnValue(true); const decision=doc.querySelector<HTMLSelectElement>('#decision')!;decision.value='reject';await openDelete('edge');expect(doc.querySelector('[data-edge-id=source-target]')).not.toBeNull();decision.value='defer';await openDelete('edge');expect(doc.querySelector('[data-edge-id=source-target]')).not.toBeNull();decision.value='accept';await openDelete('edge'); expect(doc.querySelector('[data-edge-id=source-target]')).toBeNull(); expect(doc.querySelectorAll('[data-node-id]')).toHaveLength(2);
    doc.querySelector<HTMLButtonElement>('#undo')!.click();expect(doc.querySelector('[data-edge-id=source-target]')).not.toBeNull();doc.querySelector<HTMLButtonElement>('#redo')!.click();expect(doc.querySelector('[data-edge-id=source-target]')).toBeNull();confirmation.mockReturnValue(false);
    doc.querySelector<HTMLElement>('[data-node-id=source]')!.click(); doc.querySelector('[data-node-id=target]')!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, ctrlKey: true }));
    await openDelete('selection'); expect(doc.querySelectorAll('[data-node-id]')).toHaveLength(2);
    confirmation.mockReturnValue(true); await openDelete('selection'); expect(doc.querySelectorAll('[data-node-id]')).toHaveLength(0); expect(doc.querySelector('#status')?.textContent).toContain('Deleted 2 step(s)');
  } finally { dom.window.close(); }
});
