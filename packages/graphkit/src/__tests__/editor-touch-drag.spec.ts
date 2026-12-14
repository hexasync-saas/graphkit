import { JSDOM } from 'jsdom';
import { describe, expect, it, vi } from 'vitest';
import { installWorkflowEditorInteractions } from '../editor-interactions.js';

function fixture() {
  const dom = new JSDOM('<div id="palette"></div><div id="root" class="graphkit-canvas"><svg><path data-edge-hit="ab"></path></svg></div>', { pretendToBeVisual: true });
  const doc = dom.window.document; const source = doc.querySelector<HTMLElement>('#palette')!; const root = doc.querySelector<HTMLElement>('#root')!; const onDrop = vi.fn(() => 'committed' as const); const onError = vi.fn();
  const editor = installWorkflowEditorInteractions({ root, canvas: { getSelectedNodes: () => [], screenToFlowPosition: point => ({ x: (point.x - 10) / 2, y: (point.y - 20) / 2 }) }, actions: () => [], onDrop, onError });
  const pointer = (type: string, x: number, y: number, pointerType = 'touch') => { const event = new dom.window.MouseEvent(type, { bubbles: true, composed: true, cancelable: true, clientX: x, clientY: y }); Object.defineProperties(event, { pointerId: { value: 7 }, pointerType: { value: pointerType }, isPrimary: { value: true } }); return event; };
  const finish = () => new Promise<void>(resolve => dom.window.setTimeout(resolve, 5));
  return { dom, doc, source, root, editor, onDrop, onError, pointer, finish };
}

describe('external touch drag', () => {
  it('ignores a touch-source pointerdown without ID and accepts a later valid drag', async () => {
    const f = fixture(); const preview = vi.fn(); const dispose = f.editor.bindTouchSource(f.source, { payload: () => ({ version: 1, type: 'task' }), onPreview: preview });
    try {
      const down = new f.dom.window.MouseEvent('pointerdown', { bubbles: true, cancelable: true }); Object.defineProperty(down, 'pointerType', { value: 'touch' });
      f.source.dispatchEvent(down); f.doc.dispatchEvent(new f.dom.window.MouseEvent('pointermove', { bubbles: true, clientX: 20, clientY: 30 })); f.root.dispatchEvent(new f.dom.window.MouseEvent('pointerup', { bubbles: true, clientX: 30, clientY: 60 })); await f.finish();
      expect(down.defaultPrevented).toBe(false); expect(preview).not.toHaveBeenCalled(); expect(f.onDrop).not.toHaveBeenCalled(); expect(f.onError).not.toHaveBeenCalled();
      f.source.dispatchEvent(f.pointer('pointerdown', 0, 0)); f.doc.dispatchEvent(f.pointer('pointermove', 20, 30)); f.root.dispatchEvent(f.pointer('pointerup', 30, 60)); await f.finish();
      expect(f.onDrop).toHaveBeenCalledOnce(); expect(f.onError).not.toHaveBeenCalled();
    } finally { dispose(); f.editor.destroy(); f.dom.window.close(); }
  });
  it('previews a touch drag and drops on an edge using flow coordinates', async () => {
    const f = fixture(); const preview = vi.fn(); const dispose = f.editor.bindTouchSource(f.source, { payload: () => ({ version: 1, type: 'task' }), onPreview: preview });
    try {
      f.source.dispatchEvent(f.pointer('pointerdown', 0, 0)); f.doc.dispatchEvent(f.pointer('pointermove', 20, 30)); f.root.querySelector('path')!.dispatchEvent(f.pointer('pointerup', 30, 60)); await f.finish();
      expect(preview.mock.calls).toEqual([[{ x: 20, y: 30 }], [null]]); expect(f.onDrop).toHaveBeenCalledWith({ version: 1, type: 'task' }, { x: 10, y: 20 }, 'ab');
      expect(f.onError).not.toHaveBeenCalled();
    } finally { dispose(); f.editor.destroy(); f.dom.window.close(); }
  });
  it.each(['light', 'open', 'closed'] as const)('does not drop a palette touch onto an editable control in %s DOM', async mode => {
    const f = fixture(); const host = f.doc.createElement('div'); f.root.append(host); if (mode === 'closed') host.dataset.noDrag = '';
    const tree = mode === 'light' ? host : host.attachShadow({ mode }); const input = f.doc.createElement('textarea'); tree.append(input);
    const preview = vi.fn(); const propagated = vi.fn(); f.root.addEventListener('pointerup', propagated);
    const dispose = f.editor.bindTouchSource(f.source, { payload: () => ({ version: 1, type: 'task' }), onPreview: preview });
    try { f.source.dispatchEvent(f.pointer('pointerdown', 0, 0)); f.doc.dispatchEvent(f.pointer('pointermove', 20, 30)); input.dispatchEvent(f.pointer('pointerup', 30, 60)); await f.finish(); expect(f.onDrop).not.toHaveBeenCalled(); expect(preview).toHaveBeenLastCalledWith(null); expect(propagated).toHaveBeenCalledOnce(); }
    finally { dispose(); f.editor.destroy(); f.dom.window.close(); }
  });
  it('does not start a touch drag when the host prevents pointerdown', async () => {
    const f = fixture(); const preview = vi.fn(); const propagated = vi.fn();
    f.doc.addEventListener('pointerdown', event => event.preventDefault(), { capture: true }); f.source.addEventListener('pointerdown', propagated);
    const dispose = f.editor.bindTouchSource(f.source, { payload: () => ({ version: 1, type: 'task' }), onPreview: preview });
    try { const down = f.pointer('pointerdown', 0, 0); f.source.dispatchEvent(down); f.doc.dispatchEvent(f.pointer('pointermove', 20, 30)); f.root.dispatchEvent(f.pointer('pointerup', 30, 60)); await f.finish(); expect(down.defaultPrevented).toBe(true); expect(propagated).toHaveBeenCalledOnce(); expect(preview).not.toHaveBeenCalled(); expect(f.onDrop).not.toHaveBeenCalled(); }
    finally { dispose(); f.editor.destroy(); f.dom.window.close(); }
  });
  it('does not begin preview when a later source listener prevents pointerdown', async () => {
    const f = fixture(); const preview = vi.fn(); const dispose = f.editor.bindTouchSource(f.source, { payload: () => ({ version: 1, type: 'task' }), onPreview: preview });
    f.source.addEventListener('pointerdown', event => event.preventDefault());
    try { const down = f.pointer('pointerdown', 0, 0); f.source.dispatchEvent(down); f.doc.dispatchEvent(f.pointer('pointermove', 20, 30)); f.root.dispatchEvent(f.pointer('pointerup', 30, 60)); await f.finish(); expect(down.defaultPrevented).toBe(true); expect(preview).not.toHaveBeenCalled(); expect(f.onDrop).not.toHaveBeenCalled(); }
    finally { dispose(); f.editor.destroy(); f.dom.window.close(); }
  });
  it('clears the preview without dropping when the host prevents pointerup after capture', async () => {
    const f = fixture(); const target = f.doc.createElement('div'); f.root.append(target); const preview = vi.fn(); const propagated = vi.fn();
    target.addEventListener('pointerup', event => event.preventDefault()); f.root.addEventListener('pointerup', propagated);
    const dispose = f.editor.bindTouchSource(f.source, { payload: () => ({ version: 1, type: 'task' }), onPreview: preview });
    try { f.source.dispatchEvent(f.pointer('pointerdown', 0, 0)); f.doc.dispatchEvent(f.pointer('pointermove', 20, 30)); const up = f.pointer('pointerup', 30, 60); target.dispatchEvent(up); await f.finish(); expect(up.defaultPrevented).toBe(true); expect(propagated).toHaveBeenCalledOnce(); expect(preview).toHaveBeenLastCalledWith(null); expect(f.onDrop).not.toHaveBeenCalled(); }
    finally { dispose(); f.editor.destroy(); f.dom.window.close(); }
  });
  it.each(['pointercancel', 'lostpointercapture', 'blur', 'dispose'] as const)('cancels a touch drag on %s', async action => {
    const f = fixture(); const preview = vi.fn(); const dispose = f.editor.bindTouchSource(f.source, { payload: () => ({ version: 1, type: 'task' }), onPreview: preview });
    try {
      f.source.dispatchEvent(f.pointer('pointerdown', 0, 0));
      if (action === 'lostpointercapture') f.source.dispatchEvent(f.pointer('lostpointercapture', 0, 0));
      else { f.doc.dispatchEvent(f.pointer('pointermove', 20, 30)); if (action === 'blur') f.dom.window.dispatchEvent(new f.dom.window.Event('blur')); else if (action === 'dispose') dispose(); else f.doc.dispatchEvent(f.pointer('pointercancel', 20, 30)); }
      f.root.dispatchEvent(f.pointer('pointerup', 30, 60)); await f.finish(); expect(f.onDrop).not.toHaveBeenCalled();
      if (action !== 'lostpointercapture') expect(preview).toHaveBeenLastCalledWith(null);
    } finally { dispose(); f.editor.destroy(); f.dom.window.close(); }
  });
  it('leaves mouse gestures alone', async () => {
    const f = fixture(); const preview = vi.fn(); const dispose = f.editor.bindTouchSource(f.source, { payload: () => ({ version: 1, type: 'task' }), onPreview: preview });
    try {
      f.source.dispatchEvent(f.pointer('pointerdown', 0, 0, 'mouse')); f.doc.dispatchEvent(f.pointer('pointermove', 20, 30, 'mouse')); f.root.dispatchEvent(f.pointer('pointerup', 30, 60, 'mouse')); await f.finish();
      expect(f.onDrop).not.toHaveBeenCalled(); expect(preview).not.toHaveBeenCalled();
    } finally { dispose(); f.editor.destroy(); f.dom.window.close(); }
  });
  it('does not drop into an outer canvas when touch ends inside an installed nested closed-shadow canvas', async () => {
    const f = fixture(); const mount = f.doc.createElement('div'); f.root.append(mount); const nested = f.doc.createElement('div'); nested.className = 'graphkit-canvas'; mount.attachShadow({ mode: 'closed' }).append(nested);
    const inner = installWorkflowEditorInteractions({ root: nested, canvas: { getSelectedNodes: () => [], screenToFlowPosition: point => point }, actions: () => [], onDrop: () => 'committed', onError: f.onError });
    const dispose = f.editor.bindTouchSource(f.source, { payload: () => ({ version: 1, type: 'task' }) });
    try { f.source.dispatchEvent(f.pointer('pointerdown', 0, 0)); f.doc.dispatchEvent(f.pointer('pointermove', 20, 30)); nested.dispatchEvent(f.pointer('pointerup', 30, 60)); await f.finish(); expect(f.onDrop).not.toHaveBeenCalled(); }
    finally { dispose(); inner.destroy(); f.editor.destroy(); f.dom.window.close(); }
  });
  it('delivers one drop to the innermost canvas when both bind the same palette source', async () => {
    const f = fixture(); const mount = f.doc.createElement('div'); f.root.append(mount); const nested = f.doc.createElement('div'); nested.className = 'graphkit-canvas'; mount.attachShadow({ mode: 'closed' }).append(nested); const innerDrop = vi.fn(() => 'committed' as const);
    const inner = installWorkflowEditorInteractions({ root: nested, canvas: { getSelectedNodes: () => [], screenToFlowPosition: point => point }, actions: () => [], onDrop: innerDrop, onError: f.onError });
    const a = inner.bindTouchSource(f.source, { payload: () => ({ version: 1, type: 'inner' }) }); const b = f.editor.bindTouchSource(f.source, { payload: () => ({ version: 1, type: 'outer' }) });
    try { f.source.dispatchEvent(f.pointer('pointerdown', 0, 0)); f.doc.dispatchEvent(f.pointer('pointermove', 20, 30)); nested.dispatchEvent(f.pointer('pointerup', 30, 60)); await f.finish(); expect(innerDrop).toHaveBeenCalledOnce(); expect(innerDrop).toHaveBeenCalledWith({ version: 1, type: 'inner' }, { x: 30, y: 60 }); expect(f.onDrop).not.toHaveBeenCalled(); }
    finally { a(); b(); inner.destroy(); f.editor.destroy(); f.dom.window.close(); }
  });
  it('does not drop when a preview callback disposes its binding', async () => {
    const f = fixture(); let dispose = () => {}; dispose = f.editor.bindTouchSource(f.source, { payload: () => ({ version: 1, type: 'task' }), onPreview: point => { if (point) dispose(); } });
    try { f.source.dispatchEvent(f.pointer('pointerdown', 0, 0)); f.doc.dispatchEvent(f.pointer('pointermove', 20, 30)); f.root.dispatchEvent(f.pointer('pointerup', 30, 60)); await f.finish(); expect(f.onDrop).not.toHaveBeenCalled(); }
    finally { dispose(); f.editor.destroy(); f.dom.window.close(); }
  });
  it('cancels a pending touch drag when its source is removed', async () => {
    const f = fixture(); const preview = vi.fn(); const dispose = f.editor.bindTouchSource(f.source, { payload: () => ({ version: 1, type: 'task' }), onPreview: preview });
    try { f.source.dispatchEvent(f.pointer('pointerdown', 0, 0)); f.doc.dispatchEvent(f.pointer('pointermove', 20, 30)); f.source.remove(); await Promise.resolve(); f.root.dispatchEvent(f.pointer('pointerup', 30, 60)); await f.finish(); expect(f.onDrop).not.toHaveBeenCalled(); expect(preview).toHaveBeenLastCalledWith(null); }
    finally { dispose(); f.editor.destroy(); f.dom.window.close(); }
  });
  it.each(['source', 'root'] as const)('does not drop when the payload callback removes the %s', async which => {
    const f = fixture(); const dispose = f.editor.bindTouchSource(f.source, { payload: () => { (which === 'source' ? f.source : f.root).remove(); return { version: 1, type: 'task' }; } });
    try { f.source.dispatchEvent(f.pointer('pointerdown', 0, 0)); f.doc.dispatchEvent(f.pointer('pointermove', 20, 30)); f.root.dispatchEvent(f.pointer('pointerup', 30, 60)); await f.finish(); expect(f.onDrop).not.toHaveBeenCalled(); }
    finally { dispose(); f.editor.destroy(); f.dom.window.close(); }
  });
  it('uses one binding for a source/root pair and hands subsequent gestures to the next binding after disposal', async () => {
    const f = fixture(); const a = f.editor.bindTouchSource(f.source, { payload: () => ({ version: 1, type: 'first' }) }); const b = f.editor.bindTouchSource(f.source, { payload: () => ({ version: 1, type: 'second' }) });
    const gesture = async () => { f.source.dispatchEvent(f.pointer('pointerdown', 0, 0)); f.doc.dispatchEvent(f.pointer('pointermove', 20, 30)); f.root.dispatchEvent(f.pointer('pointerup', 30, 60)); await f.finish(); };
    try { await gesture(); expect(f.onDrop).toHaveBeenCalledTimes(1); expect(f.onDrop).toHaveBeenNthCalledWith(1, { version: 1, type: 'first' }, { x: 10, y: 20 }); a(); await gesture(); expect(f.onDrop).toHaveBeenCalledTimes(2); expect(f.onDrop).toHaveBeenNthCalledWith(2, { version: 1, type: 'second' }, { x: 10, y: 20 }); }
    finally { a(); b(); f.editor.destroy(); f.dom.window.close(); }
  });
});
