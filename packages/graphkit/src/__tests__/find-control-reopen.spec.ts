// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowFind } from '../find-control.js';

afterEach(() => document.body.replaceChildren());
it.each(['type and close', 'type and pick'])('focuses the input and starts from the first result when reopened after %s', how => {
  const before = document.createElement('button'); const host = document.createElement('div'); document.body.append(before, host); before.focus();
  const onPreview = vi.fn(); const find = createWorkflowFind(host, { nodes: [{ id: 'start' }, { id: 'alpha' }, { id: 'beta' }], onPick: vi.fn(), onPreview });
  const input = host.querySelector<HTMLInputElement>('input')!; const rows = () => [...host.querySelectorAll<HTMLElement>('[role=option]')];
  find.setOpen(true); expect(document.activeElement).toBe(input);
  input.value = 'alpha'; input.dispatchEvent(new Event('input', { bubbles: true })); expect(rows()).toHaveLength(1);
  if (how === 'type and pick') rows()[0]!.click(); find.setOpen(false); before.focus(); onPreview.mockClear();
  find.setOpen(true); expect(document.activeElement).toBe(input); expect(input.value).toBe('');
  expect(rows().map(row => row.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']); expect(onPreview).not.toHaveBeenCalled();
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); find.destroy();
});
it('still leaves the focus alone when the host closes Find while it opens', () => {
  const before = document.createElement('button'); const host = document.createElement('div'); document.body.append(before, host); before.focus(); let veto = false;
  const find = createWorkflowFind(host, { nodes: [{ id: 'a' }, { id: 'b' }], onPick: vi.fn(), onOpenChange: open => { if (open && veto) find.setOpen(false); } });
  const input = host.querySelector<HTMLInputElement>('input')!;
  find.setOpen(true); input.value = 'b'; input.dispatchEvent(new Event('input', { bubbles: true })); find.setOpen(false); before.focus();
  veto = true; find.setOpen(true); expect(document.activeElement).toBe(before); find.destroy();
});
