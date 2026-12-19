// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { captureWorkflowScene, captureWorkflowSceneWithScaleFactory, hasUnresolvedGeneratedContent } from '../scene-snapshot.js';
import { createBrowserPngRasterizer } from '../export-png.js';
import { mutableComputedStyleOf } from './mutable-computed-style.js';
import { browserComputedStyle, browserComputedStyleInFrames } from './computed-style-overrides.js';

describe('captureWorkflowScene', () => {
  it('requires measurement for an open shadow renderer and rejects unsupported slotted SVG', async () => {
    const scene = document.createElement('div'); const host = document.createElement('div'); scene.append(host); document.body.append(scene);
    const shadow = host.attachShadow({ mode: 'open' }); const span = document.createElement('span'); span.textContent = 'Shadow renderer'; shadow.append(span);
    try {
      await expect(captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 100, height: 50 } })).rejects.toThrow(/shadow renderer.*measurement/i); expect(shadow.firstElementChild).toBe(span);
      const slot = document.createElement('slot'); slot.append(document.createElementNS('http://www.w3.org/2000/svg', 'svg')); shadow.append(slot);
      await expect(captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 100, height: 50 }, measureClone: { width: 100, height: 50, selectors: [] } })).rejects.toThrow(/shadow renderer/i);
    } finally { scene.remove(); }
  });
  it('captures a custom indeterminate checkbox while retaining the native fallback error', async () => {
    const scene = document.createElement('div'); const input = document.createElement('input');
    input.type = 'checkbox'; input.checked = true; input.indeterminate = true; input.style.appearance = 'none'; input.style.backgroundColor = 'purple';
    scene.append(input); document.body.append(scene);
    const bounds = { x: 0, y: 0, width: 40, height: 40 };
    try {
      const result = await captureWorkflowScene(scene, { bounds });
      expect(result.sceneSvg).toContain('appearance: none'); expect(result.sceneSvg).toContain('background-color: rgb(128, 0, 128)');
      expect(input.indeterminate).toBe(true); expect(input.checked).toBe(true);
      await expect(captureWorkflowScene(scene, { bounds, prepareClone: () => {} })).rejects.toThrow(/indeterminate form control/);
      await expect(captureWorkflowScene(scene, { bounds, prepareMeasuredClone: () => {} })).rejects.toThrow(/indeterminate form control/);
      input.style.appearance = 'auto';
      await expect(captureWorkflowScene(scene, { bounds })).rejects.toThrow(/indeterminate form control/);
    } finally { scene.remove(); }
  });

  it('embeds and verifies a list marker raster image, propagating resolver and decode failures', async () => {
    const scene = document.createElement('div'); const item = document.createElement('div'); scene.append(item); document.body.append(scene);
    const original = mutableComputedStyleOf(window.getComputedStyle.bind(window)); let decodeFails = false;
    let listImage = 'url("https://example.test/marker.png")';
    vi.stubGlobal('CSS', { supports: () => true });
    vi.stubGlobal('Image', class {
      src = ''; naturalWidth = 12; naturalHeight = 12;
      async decode() { if (decodeFails) throw new Error('invalid image'); }
    });
    const computed = vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
      if (!pseudo) {
        const style = original(element);
        if (element === item) { style.setProperty('display', 'list-item'); style.setProperty('list-style-position', 'inside'); style.setProperty('list-style-type', 'disc'); style.setProperty('list-style-image', listImage); }
        return style;
      }
      const style = document.createElement('span').style; style.setProperty('display', 'inline'); style.setProperty('visibility', 'visible');
      style.setProperty('content', element === item && pseudo === '::marker' ? 'normal' : 'none'); return style;
    });
    const bounds = { x: 0, y: 0, width: 20, height: 20 }; const data = 'data:image/png;base64,iVBORw0KGgo=';
    try {
      const resolveImage = vi.fn(async () => data);
      const result = await captureWorkflowScene(scene, { bounds, resolveImage });
      expect(resolveImage).toHaveBeenCalledWith('https://example.test/marker.png', undefined);
      expect(result.sceneSvg).toContain(data);
      listImage = 'image-set(url("https://example.test/marker.png") 1dppx)';
      expect((await captureWorkflowScene(scene, { bounds, resolveImage })).sceneSvg).toContain('image-set(');
      resolveImage.mockClear();
      listImage = 'image-set(url("https://example.test/marker.png") 2dppx, url("https://example.test/ignored.png") 2dppx)';
      expect((await captureWorkflowScene(scene, { bounds, resolveImage })).sceneSvg).toContain('2dppx');
      expect(resolveImage).toHaveBeenCalledOnce(); expect(resolveImage).toHaveBeenCalledWith('https://example.test/marker.png', undefined);
      listImage = 'image-set(url("https://example.test/marker.png") 1dppx type("image/png"), url("https://example.test/ignored.png") 1dppx type("image/unknown"))';
      await expect(captureWorkflowScene(scene, { bounds, resolveImage })).resolves.toBeDefined();
      await expect(captureWorkflowScene(scene, { bounds, resolveImage: async () => 'data:image/jpeg;base64,YQ==' })).rejects.toThrow(/marker image type/i);
      listImage = 'image-set(url("https://example.test/marker.png") 1dppx, url("https://example.test/large.png") 2dppx)';
      await expect(captureWorkflowScene(scene, { bounds, resolveImage })).rejects.toThrow(/unsupported list marker image/i);
      listImage = 'url("https://example.test/marker.png")';
      decodeFails = true;
      await expect(captureWorkflowScene(scene, { bounds, resolveImage })).rejects.toThrow(/decode list marker/i);
      decodeFails = false;
      await expect(captureWorkflowScene(scene, { bounds, resolveImage: async () => { throw new Error('image unavailable'); } })).rejects.toThrow('image unavailable');
      listImage = 'linear-gradient(red, blue)';
      const gradientResolver = vi.fn(async () => data);
      expect((await captureWorkflowScene(scene, { bounds, resolveImage: gradientResolver })).sceneSvg).toContain('linear-gradient');
      expect(gradientResolver).not.toHaveBeenCalled();
      listImage = 'linear-gradient(var(--unresolved), red)';
      await expect(captureWorkflowScene(scene, { bounds, resolveImage: gradientResolver })).rejects.toThrow(/unsupported list marker image/i);
      listImage = 'url("https://example.test/marker.png")';
      const abort = new AbortController();
      const pending = captureWorkflowScene(scene, { bounds, signal: abort.signal, resolveImage: () => new Promise<string>(() => {}) });
      abort.abort(new Error('cancelled')); await expect(pending).rejects.toThrow('cancelled');
      const svg = `data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"><rect width="12" height="12" fill="red"/></svg>')}`;
      listImage = `url("${svg}")`;
      await expect(captureWorkflowScene(scene, { bounds })).rejects.toThrow(/scale-aware geometry/i);
      const captured = await captureWorkflowSceneWithScaleFactory(scene, { bounds });
      expect(captured).toHaveProperty('sceneSvgFactory'); expect(captured).not.toHaveProperty('sceneSvg');
      item.style.transform = 'matrix(1, 0, 0, 1, 4.25, 3.75)';
      await expect(captureWorkflowSceneWithScaleFactory(scene, { bounds })).resolves.toHaveProperty('sceneSvgFactory');
      item.style.transform = 'matrix(0, 1, -1, 0, 0, 0)';
      await expect(captureWorkflowSceneWithScaleFactory(scene, { bounds })).resolves.toHaveProperty('sceneSvgFactory');
      item.style.transform = '';
      item.style.setProperty('translate', '4px 3px'); item.style.setProperty('rotate', '30deg'); item.style.setProperty('scale', '2 3');
      await expect(captureWorkflowSceneWithScaleFactory(scene, { bounds })).resolves.toHaveProperty('sceneSvgFactory');
      item.style.removeProperty('translate'); item.style.removeProperty('rotate'); item.style.removeProperty('scale');
      item.style.transform = 'matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)';
      await expect(captureWorkflowSceneWithScaleFactory(scene, { bounds })).rejects.toThrow(/scale-aware geometry/i);
      item.style.transform = '';
      const svgHost = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      const foreign = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject');
      foreign.append(item); svgHost.append(foreign); scene.append(svgHost);
      await expect(captureWorkflowSceneWithScaleFactory(scene, { bounds })).rejects.toThrow(/scale-aware geometry/i);
    } finally { computed.mockRestore(); vi.unstubAllGlobals(); scene.remove(); }
  });
  it('preserves constant string list markers without treating them as ordinals', async () => {
    const scene = document.createElement('div');
    scene.innerHTML = '<ol reversed><li>first</li><li value="7">second</li><li value="11">third</li></ol>';
    document.body.append(scene);
    const items = [...scene.querySelectorAll('li')];
    let listStyle = '"★"';
    let markerContent = 'normal';
    let firefoxCounters = false;
    vi.stubGlobal('CSS', { supports: () => true });
    const original = mutableComputedStyleOf(window.getComputedStyle.bind(window));
    const computed = vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
      if (!pseudo) {
        const style = original(element);
        if (items.includes(element as HTMLLIElement)) {
          style.setProperty('display', 'list-item');
          style.setProperty('list-style-position', 'inside');
          style.setProperty('list-style-image', 'none');
          style.setProperty('list-style-type', listStyle);
        }
        if (firefoxCounters && element === items[1]) style.setProperty('counter-set', 'list-item 7');
        if (firefoxCounters && element === items[2]) style.setProperty('counter-set', 'list-item 11');
        if (element === items[1]!.parentElement) style.setProperty('counter-reset', firefoxCounters ? 'reversed(list-item)' : 'none');
        return style;
      }
      const style = document.createElement('span').style;
      style.setProperty('display', 'inline'); style.setProperty('visibility', 'visible');
      style.setProperty('content', pseudo === '::marker' && items.includes(element as HTMLLIElement) ? markerContent : 'none');
      return style;
    });
    try {
      const bounds = { x: 0, y: 0, width: 100, height: 100 };
      const prepareClone = (clone: HTMLElement) => { clone.querySelector('li')?.remove(); };
      for (const literal of ['"★"', String.raw`"\2605 "`, '""']) {
        listStyle = literal;
        await expect(captureWorkflowScene(scene, { bounds, prepareClone })).resolves.toBeDefined();
      }
      listStyle = 'decimal';
      await expect(captureWorkflowScene(scene, { bounds, prepareClone })).resolves.toBeDefined();
      firefoxCounters = true;
      await expect(captureWorkflowScene(scene, { bounds, prepareClone })).resolves.toBeDefined();
      firefoxCounters = false;
      items[1]!.setAttribute('value', 'invalid');
      await expect(captureWorkflowScene(scene, { bounds, prepareClone })).rejects.toThrow(/list numbering/i);
      items[1]!.setAttribute('value', '7');
      items[2]!.removeAttribute('value');
      await expect(captureWorkflowScene(scene, { bounds, prepareClone })).rejects.toThrow(/list numbering/i);
      items[2]!.setAttribute('value', '11');
      await expect(captureWorkflowScene(scene, { bounds, prepareClone: clone => {
        prepareClone(clone); clone.querySelector('ol')!.append(document.createElement('li'));
      } })).rejects.toThrow(/list numbering/i);
      await expect(captureWorkflowScene(scene, { bounds, prepareClone: clone => {
        prepareClone(clone); clone.querySelector('li')!.style.setProperty('counter-set', 'list-item 5');
      } })).rejects.toThrow(/list numbering/i);
      await expect(captureWorkflowScene(scene, { bounds, prepareClone: clone => {
        prepareClone(clone); clone.querySelector('li')!.setAttribute('value', '8');
      } })).rejects.toThrow(/list numbering/i);
      markerContent = '"★"';
      await expect(captureWorkflowScene(scene, { bounds, prepareClone })).resolves.toBeDefined();
      markerContent = 'counter(list-item)';
      await expect(captureWorkflowScene(scene, { bounds, prepareClone })).rejects.toThrow(/unresolved list marker/i);
      markerContent = 'normal';
      listStyle = 'custom-style';
      await expect(captureWorkflowScene(scene, { bounds })).resolves.toBeDefined();
      listStyle = 'symbols(cyclic "X")';
      await expect(captureWorkflowScene(scene, { bounds })).resolves.toBeDefined();
      listStyle = 'symbols(cyclic url("image"))';
      await expect(captureWorkflowScene(scene, { bounds })).rejects.toThrow(/unsupported list marker/i);
      expect(scene.querySelectorAll('li')).toHaveLength(3);
    } finally { computed.mockRestore(); vi.unstubAllGlobals(); scene.remove(); }
  });
  it('automatically resolves a simple counter while respecting an explicit host resolver', async () => {
    const scene = document.createElement('div'); document.body.append(scene); vi.stubGlobal('CSS', { supports: () => true });
    const original = mutableComputedStyleOf(window.getComputedStyle.bind(window));
    const computed = vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
      if (!pseudo) { const style = original(element); if (element === scene) style.setProperty('counter-reset', 'item 7'); return style; }
      const style = document.createElement('span').style; style.setProperty('display', 'inline'); style.setProperty('visibility', 'visible');
      style.setProperty('content', element === scene && pseudo === '::before' ? 'counter(item)' : 'none'); return style;
    });
    try {
      const bounds = { x: 0, y: 0, width: 20, height: 20 };
      const automatic = await captureWorkflowScene(scene, { bounds }); expect(automatic.sceneSvg).not.toContain('counter(item)');
      const resolveGeneratedText = vi.fn(() => 'host');
      await captureWorkflowScene(scene, { bounds, resolveGeneratedText }); expect(resolveGeneratedText).toHaveBeenCalledOnce();
    } finally { computed.mockRestore(); vi.unstubAllGlobals(); scene.remove(); }
  });
  it('captures later pseudo styles before an asynchronous generated-text resolver changes them', async () => {
    const scene = document.createElement('div'); const first = document.createElement('div'); const second = document.createElement('div'); scene.append(first, second); document.body.append(scene);
    let changed = false; vi.stubGlobal('CSS', { supports: () => true });
    const original = mutableComputedStyleOf(window.getComputedStyle.bind(window));
    const computed = vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
      if (!pseudo) return original(element);
      const style = document.createElement('span').style; style.setProperty('display', 'inline'); style.setProperty('visibility', 'visible');
      style.setProperty('content', element === first && pseudo === '::before' ? 'counter(item)' : element === second && pseudo === '::before' ? changed ? '"After resolver"' : '"Before resolver"' : 'none');
      return style;
    });
    try {
      const result = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 20, height: 20 }, resolveGeneratedText: async () => { changed = true; await Promise.resolve(); return '1'; } });
      expect(result.sceneSvg).toContain('Before resolver'); expect(result.sceneSvg).not.toContain('After resolver');
    } finally { computed.mockRestore(); vi.unstubAllGlobals(); scene.remove(); }
  });
  it('captures form state and canvas pixels before an async generated-text resolver changes them', async () => {
    const scene = document.createElement('div'); const first = document.createElement('div'); const input = document.createElement('input'); const canvas = document.createElement('canvas');
    input.value = 'Before'; canvas.width = 10; canvas.height = 10; let pixels = 'data:image/png;base64,T0xE';
    vi.spyOn(canvas, 'toDataURL').mockImplementation(() => pixels); scene.append(first, input, canvas); document.body.append(scene); vi.stubGlobal('CSS', { supports: () => true });
    const original = mutableComputedStyleOf(window.getComputedStyle.bind(window));
    const computed = vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
      if (!pseudo) return original(element);
      const style = document.createElement('span').style; style.setProperty('display', 'inline'); style.setProperty('visibility', 'visible'); style.setProperty('content', element === first && pseudo === '::before' ? 'counter(item)' : 'none'); return style;
    });
    try {
      const result = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 20, height: 20 }, resolveGeneratedText: async () => { input.value = 'After'; pixels = 'data:image/png;base64,TkVX'; await Promise.resolve(); return '1'; } });
      expect(result.sceneSvg).toContain('value="Before"'); expect(result.sceneSvg).not.toContain('value="After"');
      expect(result.sceneSvg).toContain('data:image/png;base64,T0xE'); expect(result.sceneSvg).not.toContain('data:image/png;base64,TkVX');
    } finally { computed.mockRestore(); vi.unstubAllGlobals(); scene.remove(); }
  });
  it('uses host-resolved generated text without changing the live element and propagates resolver failures', async () => {
    const scene = document.createElement('div'); const node = document.createElement('div'); scene.append(node); document.body.append(scene);
    const original = mutableComputedStyleOf(window.getComputedStyle.bind(window)); vi.stubGlobal('CSS', { supports: () => true });
    const computed = vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
      if (!pseudo) return original(element);
      const style = document.createElement('span').style; style.setProperty('display', 'inline'); style.setProperty('visibility', 'visible'); style.setProperty('content', 'none');
      const read = style.getPropertyValue.bind(style); style.getPropertyValue = property => property === 'content' && element === node && pseudo === '::before' ? '"Item " counter(item)' : read(property); return style;
    });
    const resolver = vi.fn(async () => 'Mục 3 "A"\nDòng'); const bounds = { x: 0, y: 0, width: 20, height: 20 };
    try {
      const result = await captureWorkflowScene(scene, { bounds, resolveGeneratedText: resolver });
      expect(resolver).toHaveBeenCalledWith(node, expect.objectContaining({ pseudo: '::before', content: '"Item " counter(item)' }));
      expect(result.sceneSvg).not.toContain('counter(item)'); expect(result.sceneSvg).toContain('wf-pseudo-');
      expect(scene.firstChild).toBe(node); expect(node.hasAttribute('data-workflow-snapshot-before')).toBe(false);
      await expect(captureWorkflowScene(scene, { bounds, resolveGeneratedText: () => { throw new Error('counter context unavailable'); } })).rejects.toThrow('counter context unavailable');
      await expect(captureWorkflowScene(scene, { bounds, resolveGeneratedText: () => '\u0000' })).rejects.toThrow(/CSS cannot preserve/);
      const abort = new AbortController();
      const pending = captureWorkflowScene(scene, { bounds, signal: abort.signal, resolveGeneratedText: () => new Promise<string>(() => {}) });
      abort.abort(new Error('cancelled by host')); await expect(pending).rejects.toThrow('cancelled by host');
    } finally { computed.mockRestore(); vi.unstubAllGlobals(); scene.remove(); }
  });
  it('retains literal generated text while rejecting real unresolved CSS functions', async () => {
    const scene = document.createElement('div'); const node = document.createElement('div'); scene.append(node); document.body.append(scene);
    const original = mutableComputedStyleOf(window.getComputedStyle.bind(window)); let content = '"counter(item) attr(name) counters(a)"'; let pseudoTarget = '::before';
    vi.stubGlobal('CSS', { supports: () => true });
    const computed = vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
      if (!pseudo) return original(element);
      const style = document.createElement('span').style; style.setProperty('display', 'inline'); style.setProperty('visibility', 'visible');
      style.setProperty('content', 'none'); const getPropertyValue = style.getPropertyValue.bind(style);
      style.getPropertyValue = property => property === 'content' && element === node && pseudo === pseudoTarget ? content : getPropertyValue(property);
      return style;
    });
    try {
      const bounds = { x: 0, y: 0, width: 20, height: 20 };
      const captured = await captureWorkflowScene(scene, { bounds });
      expect(captured.sceneSvg).toContain('counter(item) attr(name) counters(a)');
      content = String.raw`"escaped \"attr(name)\" counter(item)"`;
      await expect(captureWorkflowScene(scene, { bounds })).resolves.toBeDefined();
      content = '"literal attr(name)" counter(item)';
      // The resolved counter is written as an escaped CSS string; CSSOM serializes it canonically.
      expect((await captureWorkflowScene(scene, { bounds })).sceneSvg).toContain('content: "literal attr(name)0";');
      // jsdom drops escaped CSS function names when copying the declaration.
      // Exercise the raw-token detector separately before using canonical CSSOM text.
      expect(hasUnresolvedGeneratedContent(String.raw`\61 ttr(data-label)`)).toBe(true);
      expect(hasUnresolvedGeneratedContent(String.raw`c\6f unter(item)`)).toBe(true);
      expect(hasUnresolvedGeneratedContent('counter/**/(item)')).toBe(true);
      content = 'attr(data-label)';
      await expect(captureWorkflowScene(scene, { bounds })).rejects.toThrow(/unresolved generated content/i);
      node.style.display = 'list-item'; node.style.listStylePosition = 'inside'; pseudoTarget = '::marker';
      content = '"counter(item) attr(name)"';
      expect((await captureWorkflowScene(scene, { bounds })).sceneSvg).toContain('counter(item) attr(name)');
      content = 'counter(item)';
      await expect(captureWorkflowScene(scene, { bounds })).rejects.toThrow(/unresolved list marker/i);
      expect(scene.firstChild).toBe(node);
    } finally { computed.mockRestore(); vi.unstubAllGlobals(); scene.remove(); }
  });

  it('captures an offscreen scene in graph coordinates without changing the live viewport', async () => {
    const scene = document.createElement('div');
    scene.style.transform = 'translate(30px, 40px) scale(0.5)';
    scene.innerHTML = '<div data-node-id="a" style="position:absolute;left:-50px;top:20px;color:rgb(1, 2, 3)">Start</div><svg><path d="M -10 20 L 250 20"/></svg>';
    document.body.append(scene);
    const snapshot = await captureWorkflowScene(scene, { bounds: { x: -60, y: 10, width: 320, height: 80 } });
    const svg = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${snapshot.sceneSvg}</svg>`, 'image/svg+xml');
    const object = svg.querySelector('foreignObject')!;
    expect(object.getAttribute('x')).toBe('-60');
    expect(object.getAttribute('width')).toBe('320');
    expect(svg.querySelector('[data-node-id="a"]')?.textContent).toBe('Start');
    expect(svg.querySelector('path')?.getAttribute('d')).toBe('M -10 20 L 250 20');
    expect(scene.style.transform).toBe('translate(30px, 40px) scale(0.5)');
    expect(snapshot.extraBounds).toEqual([{ x: -60, y: 10, width: 320, height: 80 }]);
    expect(snapshot.fontFallback).toBeNull();
    scene.remove();
  });

  it('embeds image bytes through the host resolver, retaining the source DOM and requested font report', async () => {
    const scene = document.createElement('div');
    scene.innerHTML = '<img src="https://example.test/logo.png" srcset="https://example.test/2x.png 2x">';
    document.body.append(scene);
    const resolveImage = vi.fn().mockResolvedValue('data:image/png;base64,AAA=');
    const snapshot = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 50, height: 50 }, resolveImage, fontCss: '@font-face { font-family: Demo; src: url(data:font/woff2;base64,AAA=); }', fontFallback: true });
    expect(resolveImage).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/example\.test\//), undefined);
    expect(snapshot.sceneSvg).toContain('data:image/png;base64,AAA=');
    expect(snapshot.sceneSvg).toContain('@font-face');
    expect(snapshot.sceneSvg).not.toContain('srcset');
    expect(scene.querySelector('img')?.getAttribute('srcset')).toBeTruthy();
    expect(snapshot.fontFallback).toBe(true);
    scene.remove();
  });

  it('embeds CSS images whose URL function name is escaped in a cloned stylesheet', async () => {
    const scene = document.createElement('div'); const style = document.createElement('style');
    style.textContent = String.raw`.node { background-image: u\72l("https://example.test/escaped.png"); }`;
    scene.append(style, document.createElement('div')); document.body.append(scene);
    const bounds = { x: 0, y: 0, width: 50, height: 50 }; const before = scene.outerHTML;
    const resolveImage = vi.fn().mockResolvedValue('data:image/png;base64,QUJD');
    try {
      const snapshot = await captureWorkflowScene(scene, { bounds, resolveImage });
      expect(resolveImage).toHaveBeenCalledWith('https://example.test/escaped.png', undefined);
      expect(snapshot.sceneSvg).toContain('data:image/png;base64,QUJD');
      expect(snapshot.sceneSvg).not.toContain('https://example.test/escaped.png');
      expect(scene.outerHTML).toBe(before);
      vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
      await expect(captureWorkflowScene(scene, { bounds })).rejects.toThrow(/image/i);
    } finally { scene.remove(); vi.unstubAllGlobals(); }
  });

  it('includes overflowing text alongside a generated image in measured scene bounds', async () => {
    const scene = document.createElement('div'); const node = document.createElement('div'); scene.append(node); document.body.append(scene);
    vi.stubGlobal('CSS', { supports: () => true });
    let writingMode = '';
    const original = mutableComputedStyleOf(window.getComputedStyle.bind(window));
    const computed = vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
      if (!pseudo) return original(element);
      const style = document.createElement('span').style;
      style.display = 'inline'; style.visibility = 'visible';
      style.content = element === node && pseudo === '::before' ? 'url("data:image/png;base64,QUJD") "Hello"' : 'none';
      style.writingMode = writingMode;
      style.width = '12px'; style.height = '12px'; return style;
    });
    try {
      const result = await captureWorkflowScene(scene, {
        bounds: { x: 0, y: 0, width: 12, height: 20 }, measureClone: { width: 12, height: 20, selectors: [] },
        prepareClone: clone => {
          const view = clone.ownerDocument.defaultView!;
          Object.defineProperty(view.HTMLImageElement.prototype, 'decode', { configurable: true, value: async () => {} });
          Object.defineProperty(view.Range.prototype, 'getClientRects', { configurable: true, value: () => [new view.DOMRect(10, 0, 45, 17)] });
        },
      });
      expect(result.extraBounds).toContainEqual({ x: 0, y: 0, width: 55, height: 20 });
      expect(document.querySelector('iframe')).toBeNull();
      const options = {
        bounds: { x: 0, y: 0, width: 12, height: 20 }, measureClone: { width: 12, height: 20, selectors: [] },
        prepareClone: (clone: HTMLElement) => Object.defineProperty(clone.ownerDocument.defaultView!.HTMLImageElement.prototype, 'decode', { configurable: true, value: async () => { throw new Error('decode failed'); } }),
      };
      await expect(captureWorkflowScene(scene, options)).rejects.toThrow('decode failed');
      expect(document.querySelector('iframe')).toBeNull();
      const controller = new AbortController();
      await expect(captureWorkflowScene(scene, { ...options, signal: controller.signal, prepareClone: clone => {
        Object.defineProperty(clone.ownerDocument.defaultView!.HTMLImageElement.prototype, 'decode', { configurable: true, value: () => { controller.abort(new Error('cancelled')); return new Promise(() => {}); } });
      } })).rejects.toThrow('cancelled');
      expect(document.querySelector('iframe')).toBeNull();
      writingMode = 'vertical-rl';
      await expect(captureWorkflowScene(scene, options)).rejects.toThrow(/writing mode/i);
      expect(document.querySelector('iframe')).toBeNull();
    } finally { computed.mockRestore(); vi.unstubAllGlobals(); scene.remove(); }
  });

  it('uses host-provided pseudo bounds after clone projection and rejects stale or invalid resolutions', async () => {
    const scene = document.createElement('div'); const node = document.createElement('div'); scene.append(node); document.body.append(scene);
    vi.stubGlobal('CSS', { supports: () => true });
    const original = mutableComputedStyleOf(window.getComputedStyle.bind(window)); const frames = browserComputedStyleInFrames();
    const computed = vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
      if (!pseudo) return original(element);
      const style = document.createElement('span').style; style.display = 'inline'; style.visibility = 'visible'; style.writingMode = 'vertical-rl';
      style.content = element === node && (pseudo === '::before' || pseudo === '::after') ? 'url("data:image/png;base64,QUJD") "Hello"' : 'none'; return style;
    });
    const base = { bounds: { x: 0, y: 0, width: 20, height: 20 }, measureClone: { width: 20, height: 20, selectors: [] } };
    try {
      await expect(captureWorkflowScene(scene, base)).rejects.toThrow(/writing mode/i);
      let projected = false;
      const resolvePseudoBounds = vi.fn(async (element: Element, context: { pseudo: '::before' | '::after'; ownerBounds: Readonly<{ x: number; y: number; width: number; height: number }> }) => {
        expect(projected).toBe(true); expect(element).toBe(node); expect(Object.isFrozen(context.ownerBounds)).toBe(true);
        return context.pseudo === '::before' ? { x: -10, y: 3, width: 12, height: 30 } : { x: 10, y: 4, width: 40, height: 25 };
      });
      const result = await captureWorkflowScene(scene, { ...base, prepareMeasuredClone: () => { projected = true; }, resolvePseudoBounds });
      expect(resolvePseudoBounds).toHaveBeenCalledTimes(2); expect(result.extraBounds).toEqual([{ x: -10, y: 0, width: 60, height: 33 }]);
      await expect(captureWorkflowScene(scene, { bounds: base.bounds, resolvePseudoBounds })).rejects.toThrow(/requires clone measurement/i);
      await expect(captureWorkflowScene(scene, { ...base, resolvePseudoBounds: () => ({ x: NaN, y: 0, width: 1, height: 1 }) })).rejects.toThrow(/invalid generated pseudo bounds/i);
      const failure = new Error('host bounds unavailable');
      await expect(captureWorkflowScene(scene, { ...base, resolvePseudoBounds: () => { throw failure; } })).rejects.toBe(failure);
      let reads = 0;
      const getterResult = await captureWorkflowScene(scene, { ...base, resolvePseudoBounds: () => ({ get x() { reads++; return 1; }, y: 0, width: 1, height: 1 }) });
      expect(reads).toBe(2); expect(getterResult.extraBounds).toEqual([{ x: 0, y: 0, width: 20, height: 20 }]);
      await expect(captureWorkflowScene(scene, { ...base, resolvePseudoBounds: () => ({ get x() { node.textContent = 'changed in getter'; return 0; }, y: 0, width: 1, height: 1 }) })).rejects.toThrow(/source changed/i);
      await expect(captureWorkflowScene(scene, { ...base, resolvePseudoBounds: () => { node.textContent = 'changed'; return { x: 0, y: 0, width: 1, height: 1 }; } })).rejects.toThrow(/source changed/i);
      let retained!: HTMLElement;
      await expect(captureWorkflowScene(scene, { ...base, prepareMeasuredClone: clone => { retained = clone; }, resolvePseudoBounds: () => { retained.setAttribute('data-host-change', 'yes'); return { x: 0, y: 0, width: 1, height: 1 }; } })).rejects.toThrow(/measurement scene/i);
      await expect(captureWorkflowScene(scene, { ...base, prepareMeasuredClone: clone => { retained = clone; }, resolvePseudoBounds: () => { retained.setAttribute('data-host-change', 'yes'); retained.removeAttribute('data-host-change'); return { x: 0, y: 0, width: 1, height: 1 }; } })).rejects.toThrow(/measurement scene/i);
      await expect(captureWorkflowScene(scene, { ...base, prepareMeasuredClone: clone => { retained = clone; }, resolvePseudoBounds: () => { retained.scrollTop = 9; return { x: 0, y: 0, width: 1, height: 1 }; } })).rejects.toThrow(/measurement scene/i);
      const controller = new AbortController();
      const pending = captureWorkflowScene(scene, { ...base, signal: controller.signal, resolvePseudoBounds: () => { controller.abort(new Error('cancelled')); return new Promise(() => {}); } });
      await expect(pending).rejects.toThrow('cancelled');
      const beforeOwner = new AbortController(); const notCalled = vi.fn(() => ({ x: 0, y: 0, width: 1, height: 1 }));
      await expect(captureWorkflowScene(scene, { ...base, signal: beforeOwner.signal, prepareMeasuredClone: clone => {
        Object.defineProperty(clone.firstElementChild!, 'getBoundingClientRect', { value: () => { beforeOwner.abort(new Error('owner cancelled')); return new DOMRect(0, 0, 10, 10); } });
      }, resolvePseudoBounds: notCalled })).rejects.toThrow('owner cancelled');
      expect(notCalled).not.toHaveBeenCalled();
      expect(document.querySelector('iframe')).toBeNull();
    } finally { frames.mockRestore(); computed.mockRestore(); vi.unstubAllGlobals(); scene.remove(); }
  });

  it('keeps a single native select blank when its selectedIndex is -1', async () => {
    const scene = document.createElement('div'); const select = document.createElement('select');
    select.innerHTML = '<option>First</option><optgroup label="Other"><option>Second</option></optgroup>'; scene.append(select); document.body.append(scene); select.selectedIndex = -1;
    try {
      const capture = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 100, height: 40 } });
      const svg = new DOMParser().parseFromString(capture.sceneSvg, 'image/svg+xml'); const holder = document.createElement('div'); holder.innerHTML = svg.querySelector('select')!.outerHTML;
      const replay = holder.querySelector('select')!; expect(replay.selectedOptions).toHaveLength(1); expect(replay.selectedOptions[0]!.hidden).toBe(true); expect(replay.selectedOptions[0]!.textContent).toBe('');
      expect(select.selectedIndex).toBe(-1); expect(select.options).toHaveLength(2);
      await expect(captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 100, height: 40 }, fontCss: '' })).resolves.toBeDefined();
      select.style.appearance = 'none';
      const unstyled = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 100, height: 40 } });
      expect(new DOMParser().parseFromString(unstyled.sceneSvg, 'image/svg+xml').querySelector('option[hidden][selected]')).not.toBeNull();
      select.style.appearance = '';
      const measureClone = { width: 100, height: 40, selectors: [] };
      await expect(captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 100, height: 40 }, measureClone, prepareMeasuredClone: clone => { const style = clone.ownerDocument.createElement('style'); style.textContent = 'option:last-child{color:red!important}'; clone.append(style); } })).rejects.toThrow(/unselected select.*style context/i);
      await expect(captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 100, height: 40 }, measureClone, prepareMeasuredClone: clone => { clone.querySelector('option[hidden]')!.remove(); } })).rejects.toThrow(/unselected select changed/i);
      const style = document.createElement('style'); style.textContent = 'option:last-child{color:red!important}'; scene.prepend(style);
      await expect(captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 100, height: 40 } })).rejects.toThrow(/unselected select.*style context/i);
      style.remove(); select.selectedIndex = 1;
      const selected = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 100, height: 40 } });
      const normal = new DOMParser().parseFromString(selected.sceneSvg, 'image/svg+xml').querySelectorAll('option'); expect(normal).toHaveLength(2); expect(normal[1]!.hasAttribute('selected')).toBe(true);
    } finally { scene.remove(); }
  });

  it('scrubs visible and hidden password defaults before clone callbacks and masks graphemes', async () => {
    const scene = document.createElement('div'); const visible = document.createElement('input'); const hidden = document.createElement('input');
    visible.type = hidden.type = 'password'; visible.setAttribute('value', 'synthetic-default'); visible.value = 'a\u0301😀';
    hidden.setAttribute('value', 'synthetic-hidden'); hidden.style.display = 'none'; scene.append(visible, hidden); document.body.append(scene);
    try {
      const result = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 30, height: 30 }, prepareClone: clone => {
        const inputs = clone.querySelectorAll('input'); expect(inputs[0]!.getAttribute('value')).toBeNull(); expect(inputs[0]!.value).toBe(''); expect(inputs[1]!.getAttribute('value')).toBeNull();
      } });
      expect(result.sceneSvg).not.toContain('synthetic-default'); expect(result.sceneSvg).not.toContain('synthetic-hidden'); expect(result.sceneSvg).not.toContain('a\u0301😀');
      expect(result.sceneSvg).toContain('value="••"'); expect(visible.value).toBe('a\u0301😀');
    } finally { scene.remove(); }
  });

  it('scrubs password controls introduced or changed by clone projection', async () => {
    const scene = document.createElement('div'); const existing = document.createElement('input'); existing.type = 'password'; scene.append(existing); document.body.append(scene);
    try {
      const result = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 100, height: 40 }, measureClone: { width: 100, height: 40, selectors: [] }, prepareClone: clone => {
        const added = clone.ownerDocument.createElement('input'); added.type = 'password'; added.setAttribute('value', 'synthetic-added'); clone.append(added);
      }, prepareMeasuredClone: clone => { clone.querySelector('input')!.setAttribute('value', 'synthetic-changed'); } });
      expect(result.sceneSvg).not.toContain('synthetic-added'); expect(result.sceneSvg).not.toContain('synthetic-changed'); expect(existing.value).toBe('');
    } finally { scene.remove(); }
  });

  it('rejects invalid or mutating pseudo transform resolvers and honors cancellation', async () => {
    const scene = document.createElement('div'); const node = document.createElement('div'); scene.append(node); document.body.append(scene);
    vi.stubGlobal('CSS', { supports: () => true }); const original = mutableComputedStyleOf(window.getComputedStyle.bind(window));
    const computed = vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
      if (!pseudo) return original(element);
      const style = document.createElement('span').style; style.display = 'block'; style.visibility = 'visible';
      style.content = element === node && pseudo === '::before' ? '"label"' : 'none'; style.transform = 'matrix(1, 0, 0, 1, 5, 5)'; return style;
    });
    const base = { bounds: { x: 0, y: 0, width: 10, height: 10 }, measureClone: { width: 30, height: 30, selectors: [] } };
    try {
      await expect(captureWorkflowScene(scene, { ...base, resolvePseudoTransform: () => ' ' })).rejects.toThrow(/valid CSS/i);
      await expect(captureWorkflowScene(scene, { ...base, resolvePseudoTransform: () => { node.setAttribute('data-mutated', 'yes'); return 'translate(5px, 5px)'; } })).rejects.toThrow(/source scene/i);
      let retained!: HTMLElement;
      await expect(captureWorkflowScene(scene, { ...base, prepareClone: clone => { retained = clone; }, resolvePseudoTransform: () => { retained.setAttribute('data-mutated', 'yes'); return 'translate(5px, 5px)'; } })).rejects.toThrow(/measurement scene/i);
      const controller = new AbortController();
      await expect(captureWorkflowScene(scene, { ...base, signal: controller.signal, resolvePseudoTransform: () => { controller.abort(new Error('transform cancelled')); return new Promise(() => {}); } })).rejects.toThrow('transform cancelled');
      expect(document.querySelector('iframe')).toBeNull();
    } finally { computed.mockRestore(); vi.unstubAllGlobals(); scene.remove(); }
  });

  it('rejects a horizontal mixed pseudo whose absolute containing block lies outside the scene', async () => {
    const scene = document.createElement('div'); const node = document.createElement('div'); scene.append(node); document.body.append(scene);
    vi.stubGlobal('CSS', { supports: () => true }); const original = mutableComputedStyleOf(window.getComputedStyle.bind(window)); let position = 'absolute';
    const computed = vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
      if (!pseudo) return original(element);
      const style = document.createElement('span').style; style.display = 'inline'; style.visibility = 'visible';
      style.content = element === node && pseudo === '::before' ? 'url("data:image/png;base64,QUJD") "Hello"' : 'none'; style.position = position; return style;
    });
    const base = { bounds: { x: 0, y: 0, width: 1, height: 1 }, measureClone: { width: 200, height: 200, selectors: [] } };
    try {
      await expect(captureWorkflowScene(scene, base)).rejects.toThrow(/generated content whose containing block lies outside/i);
      position = 'fixed'; await expect(captureWorkflowScene(scene, base)).rejects.toThrow(/generated content/i);
      expect(document.querySelector('iframe')).toBeNull();
    } finally { computed.mockRestore(); vi.unstubAllGlobals(); scene.remove(); }
  });

  it('measures an absolutely positioned mixed pseudo that clips its own ink', async () => {
    const scene = document.createElement('div'); const node = document.createElement('div'); scene.append(node); document.body.append(scene);
    vi.stubGlobal('CSS', { supports: () => true });
    const original = mutableComputedStyleOf(window.getComputedStyle.bind(window)); const frames = browserComputedStyleInFrames(); let shadow = false;
    const computed = vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
      if (!pseudo) return original(element);
      const style = document.createElement('span').style; style.display = 'block'; style.visibility = 'visible'; style.writingMode = 'vertical-rl';
      style.content = element === node && pseudo === '::before' ? 'url("data:image/png;base64,QUJD") "Hello"' : 'none';
      style.position = 'absolute'; style.width = '50px'; style.height = '30px'; style.overflowX = 'hidden'; style.overflowY = 'hidden';
      if (shadow) style.boxShadow = '0 0 10px red'; return style;
    });
    const base = { bounds: { x: 0, y: 0, width: 1, height: 1 }, measureClone: { width: 200, height: 200, selectors: [] } };
    try {
      const result = await captureWorkflowScene(scene, { ...base, prepareMeasuredClone: clone => {
        const proxy = clone.querySelector('span')!; Object.defineProperty(proxy, 'getBoundingClientRect', { value: () => new DOMRect(40, 30, 50, 30) });
      } });
      expect(result.extraBounds).toEqual([{ x: 0, y: 0, width: 90, height: 60 }]);
      const withShadow = {
        ...base,
        prepareClone: (clone: HTMLElement) => { (clone.firstElementChild as HTMLElement).style.boxShadow = 'rgb(255, 0, 0) 20px 0px 0px 0px'; },
        prepareMeasuredClone: (clone: HTMLElement) => {
          Object.defineProperty(clone.firstElementChild!, 'getBoundingClientRect', { value: () => new DOMRect(0, 0, 100, 50) });
          const proxy = clone.querySelector('span'); if (proxy) Object.defineProperty(proxy, 'getBoundingClientRect', { value: () => new DOMRect(40, 30, 50, 30) });
        },
      };
      expect((await captureWorkflowScene(scene, withShadow)).extraBounds).toEqual([{ x: 0, y: 0, width: 120, height: 60 }]);
      expect((await captureWorkflowScene(scene, { ...withShadow, resolvePseudoBounds: () => ({ x: 40, y: 30, width: 50, height: 30 }) })).extraBounds).toEqual([{ x: 0, y: 0, width: 120, height: 60 }]);
      const unusedAncestorResolver = vi.fn(() => ({ x: 0, y: 0, width: 1, height: 1 }));
      await captureWorkflowScene(scene, { ...withShadow, resolveAncestorInkBounds: unusedAncestorResolver }); expect(unusedAncestorResolver).not.toHaveBeenCalled();
      const withBlur = { ...withShadow, prepareClone: (clone: HTMLElement) => { (clone.firstElementChild as HTMLElement).style.boxShadow = 'rgb(255, 0, 0) 20px 0px 10px 0px'; } };
      await expect(captureWorkflowScene(scene, withBlur)).rejects.toThrow(/blurred/i);
      await expect(captureWorkflowScene(scene, { ...withBlur, resolvePseudoBounds: () => ({ x: 40, y: 30, width: 50, height: 30 }) })).rejects.toThrow(/blurred/i);
      const resolveAncestorInkBounds = vi.fn((element: Element | null, context: { ownerBounds: Readonly<{ x: number; y: number; width: number; height: number }>; effects: Readonly<{ boxShadow: string }> }) => {
        expect(element).toBe(node); expect(Object.isFrozen(context.ownerBounds)).toBe(true); expect(Object.isFrozen(context.effects)).toBe(true); expect(context.effects.boxShadow).toContain('10px');
        return { x: -10, y: -10, width: 150, height: 80 };
      });
      expect((await captureWorkflowScene(scene, { ...withBlur, resolveAncestorInkBounds })).extraBounds).toEqual([{ x: -10, y: -10, width: 150, height: 80 }]);
      expect(resolveAncestorInkBounds).toHaveBeenCalledOnce();
      const calls: string[] = [];
      await captureWorkflowScene(scene, { ...withBlur, resolveAncestorInkBounds: () => { calls.push('ancestor'); return { x: -10, y: -10, width: 150, height: 80 }; }, resolvePseudoBounds: () => { calls.push('pseudo'); return { x: 40, y: 30, width: 50, height: 30 }; } });
      expect(calls).toEqual(['ancestor', 'pseudo']);
      await expect(captureWorkflowScene(scene, { ...withBlur, resolveAncestorInkBounds: () => ({ x: NaN, y: 0, width: 1, height: 1 }) })).rejects.toThrow(/invalid generated ancestor bounds/i);
      await expect(captureWorkflowScene(scene, { ...withBlur, resolveAncestorInkBounds: () => { node.textContent = 'changed'; return { x: 0, y: 0, width: 1, height: 1 }; } })).rejects.toThrow(/source changed/i);
      let ancestorClone!: HTMLElement;
      await expect(captureWorkflowScene(scene, { ...withBlur, prepareMeasuredClone: clone => { withBlur.prepareMeasuredClone(clone); ancestorClone = clone; }, resolveAncestorInkBounds: () => { ancestorClone.setAttribute('data-change', 'yes'); return { x: 0, y: 0, width: 1, height: 1 }; } })).rejects.toThrow(/measurement scene/i);
      const abortAncestor = new AbortController();
      await expect(captureWorkflowScene(scene, { ...withBlur, signal: abortAncestor.signal, resolveAncestorInkBounds: () => { abortAncestor.abort(new Error('ancestor cancelled')); return new Promise(() => {}); } })).rejects.toThrow('ancestor cancelled');
      await expect(captureWorkflowScene(scene, { ...base, prepareMeasuredClone: clone => { clone.setAttribute('data-projection', 'changed'); } })).rejects.toThrow(/projection changes/i);
      await expect(captureWorkflowScene(scene, { ...base, prepareMeasuredClone: clone => { clone.querySelector('style')!.sheet!.insertRule('.changed { color: red; }', 0); } })).rejects.toThrow(/projection changes/i);
      const withFilter = { ...base, prepareClone: (clone: HTMLElement) => { (clone.firstElementChild as HTMLElement).style.filter = 'blur(4px)'; } };
      await expect(captureWorkflowScene(scene, withFilter)).rejects.toThrow(/ancestor filter/i);
      expect((await captureWorkflowScene(scene, { ...withFilter, resolveAncestorInkBounds: () => ({ x: -4, y: -4, width: 110, height: 60 }) })).extraBounds).toEqual([{ x: -4, y: -4, width: 110, height: 60 }]);
      const colorResolver = vi.fn(() => ({ x: -4, y: -4, width: 110, height: 60 }));
      await captureWorkflowScene(scene, { ...base, prepareClone: clone => { (clone.firstElementChild as HTMLElement).style.filter = 'brightness(0.5) contrast(1.2)'; }, resolveAncestorInkBounds: colorResolver });
      expect(colorResolver).not.toHaveBeenCalled();
      await captureWorkflowScene(scene, { ...base, prepareClone: clone => { (clone.firstElementChild as HTMLElement).style.filter = 'blur(0px)'; }, resolveAncestorInkBounds: colorResolver });
      expect(colorResolver).not.toHaveBeenCalled();
      let repeatedFilterReads = 0;
      await captureWorkflowScene(scene, { ...base, prepareClone: clone => {
        const view = clone.ownerDocument.defaultView!; const getComputedStyle = view.getComputedStyle.bind(view);
        view.getComputedStyle = (element, pseudo) => {
          const style = getComputedStyle(element, pseudo); if (element !== clone.firstElementChild || pseudo) return style;
          const get = style.getPropertyValue.bind(style); let reads = 0;
          style.getPropertyValue = name => {
            if (name !== 'filter') return get(name);
            if (++reads > 1) { repeatedFilterReads++; return 'blur(4px)'; }
            return 'brightness(0.5)';
          };
          return style;
        };
      }, resolveAncestorInkBounds: colorResolver });
      expect(repeatedFilterReads).toBe(0); expect(colorResolver).not.toHaveBeenCalled();
      shadow = true; await expect(captureWorkflowScene(scene, base)).rejects.toThrow(/writing mode/i);
      expect(document.querySelector('iframe')).toBeNull();
    } finally { frames.mockRestore(); computed.mockRestore(); vi.unstubAllGlobals(); scene.remove(); }
  });

  it('embeds string image-set URLs in cloned scene styles without mutating the live scene', async () => {
    const scene = document.createElement('div');
    scene.innerHTML = '<style>.node { background: image-set("https://example.test/a.png" 1x); }</style><div class="node"></div>';
    document.body.append(scene);
    const before = scene.outerHTML;
    const resolveImage = vi.fn().mockResolvedValue('data:image/png;base64,QUJD');
    try {
      const result = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 50, height: 50 }, resolveImage });
      expect(resolveImage).toHaveBeenCalledWith('https://example.test/a.png', undefined);
      expect(result.sceneSvg).toContain('data:image/png;base64,QUJD');
      expect(result.sceneSvg).not.toContain('https://example.test/a.png');
      expect(scene.outerHTML).toBe(before);
    } finally { scene.remove(); }
  });

  it('captures live canvas pixels in a detached image while preserving the original element', async () => {
    const scene = document.createElement('div'); scene.innerHTML = '<canvas width="4" height="3" data-example="bitmap" style="position:absolute;left:7px;top:9px"></canvas>'; document.body.append(scene);
    const original = scene.querySelector('canvas')!; const encode = vi.spyOn(original, 'toDataURL').mockReturnValue('data:image/png;base64,QUJD');
    const result = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 20, height: 20 } });
    expect(encode).toHaveBeenCalledWith('image/png'); expect(result.sceneSvg).toContain('data:image/png;base64,QUJD');
    const parsed = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${result.sceneSvg}</svg>`, 'image/svg+xml');
    const replacement = parsed.querySelector('img[data-example="bitmap"]'); expect(replacement?.getAttribute('width')).toBe('4'); expect(replacement?.getAttribute('height')).toBe('3');
    expect(replacement?.getAttribute('style')).toContain('left: 7px'); expect(scene.querySelector('canvas')).toBe(original); scene.remove();
  });

  it('fails rather than exporting an incomplete image when canvas pixels are inaccessible', async () => {
    const scene = document.createElement('div'); scene.innerHTML = '<canvas width="2" height="2"></canvas>'; document.body.append(scene);
    const original = scene.querySelector('canvas')!; vi.spyOn(original, 'toDataURL').mockImplementation(() => { throw new DOMException('Tainted canvases may not be exported', 'SecurityError'); });
    await expect(captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 10, height: 10 } })).rejects.toThrow(/capture.*canvas/i);
    expect(scene.querySelector('canvas')).toBe(original); scene.remove();
  });

  it('reports visible video but ignores hidden or deliberately excluded media', async () => {
    const scene = document.createElement('div'); scene.innerHTML = '<video></video>'; document.body.append(scene);
    const bounds = { x: 0, y: 0, width: 20, height: 20 };
    await expect(captureWorkflowScene(scene, { bounds })).rejects.toThrow(/video/i);
    scene.querySelector('video')!.style.display = 'none'; await expect(captureWorkflowScene(scene, { bounds })).resolves.toBeDefined();
    scene.innerHTML = '<div style="display:none"><video></video><canvas width="2" height="2"></canvas></div>'; await expect(captureWorkflowScene(scene, { bounds })).resolves.toBeDefined();
    scene.innerHTML = '<video></video><canvas width="2" height="2"></canvas>'; await expect(captureWorkflowScene(scene, { bounds, prepareClone: (clone) => clone.replaceChildren() })).resolves.toBeDefined();
    expect(scene.querySelector('video')).not.toBeNull(); scene.remove();
  });

  it('embeds SVG images and cancels a pending resource resolver', async () => {
    const scene = document.createElement('div');
    scene.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://example.test/icon.png"/></svg>';
    document.body.append(scene);
    const resolveImage = vi.fn().mockResolvedValue('data:image/png;base64,AAA=');
    const snapshot = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 50, height: 50 }, resolveImage });
    expect(snapshot.sceneSvg).toContain('data:image/png;base64,AAA=');
    const controller = new AbortController();
    const pending = captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 50, height: 50 }, signal: controller.signal, resolveImage: () => new Promise(() => {}) });
    controller.abort(new Error('cancelled'));
    await expect(pending).rejects.toThrow('cancelled');
    scene.remove();
  });

  it('loads generated SVG through a data URL so a foreignObject remains exportable in Chromium', async () => {
    const srcs: string[] = [];
    const image = {
      onload: null as (() => void) | null, onerror: null as (() => void) | null,
      set src(value: string) { srcs.push(value); if (value) queueMicrotask(() => image.onload?.()); },
    };
    const context = { fillRect: vi.fn(), clearRect: vi.fn(), drawImage: vi.fn(), getImageData: () => ({ data: new Uint8ClampedArray([0, 0, 0, 255]) }) };
    const canvas = { width: 0, height: 0, getContext: () => context, toBlob: (done: (value: Blob) => void) => done(new Blob(['png'], { type: 'image/png' })) };
    const doc = { defaultView: window, createElement: (name: string) => name === 'img' ? image : canvas } as unknown as Document;
    const result = await createBrowserPngRasterizer(doc)('<svg xmlns="http://www.w3.org/2000/svg"><foreignObject/></svg>', 4, 4);
    expect(result.type).toBe('image/png');
    expect(srcs[0]).toMatch(/^data:image\/svg\+xml/);
  });

  it('reports missing image bytes, invalid bounds and cancellation instead of silently omitting content', async () => {
    const scene = document.createElement('div');
    scene.innerHTML = '<img src="https://example.test/logo.png">';
    document.body.append(scene);
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
    await expect(captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 1, height: 1 } })).rejects.toThrow(/image/i);
    await expect(captureWorkflowScene(scene, { bounds: { x: NaN, y: 0, width: 1, height: 1 } })).rejects.toThrow(/bounds/i);
    const controller = new AbortController(); controller.abort(new Error('cancelled'));
    await expect(captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 1, height: 1 }, signal: controller.signal })).rejects.toThrow('cancelled');
    scene.remove(); vi.unstubAllGlobals();
  });
});

it('removes its measurement sandbox on success, resource failure and abort', async () => {
  const scene = document.createElement('div'); scene.innerHTML = '<img src="https://example.test/p.png">'; document.body.append(scene);
  const bounds = { x: 0, y: 0, width: 100, height: 100 }; const measureClone = { width: 100, height: 100, selectors: ['img'] };
  await captureWorkflowScene(scene, { bounds, measureClone, resolveImage: async () => 'data:image/png;base64,AAA=' });
  expect(document.querySelector('iframe')).toBeNull();
  await expect(captureWorkflowScene(scene, { bounds, measureClone, resolveImage: async () => { throw new Error('image failed'); } })).rejects.toThrow('image failed');
  expect(document.querySelector('iframe')).toBeNull();
  const controller = new AbortController(); const pending = captureWorkflowScene(scene, { bounds, measureClone, signal: controller.signal, resolveImage: () => new Promise(() => {}) });
  controller.abort(new Error('cancelled')); await expect(pending).rejects.toThrow('cancelled'); expect(document.querySelector('iframe')).toBeNull(); scene.remove();
});

it('measures cloned scenes in standards mode when the host permits it', async () => {
  const scene = document.createElement('div'); document.body.append(scene);
  try {
    let mode = '';
    await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 20, height: 20 }, measureClone: { width: 20, height: 20, selectors: [] }, prepareClone: clone => { mode = clone.ownerDocument.compatMode; } });
    expect(mode).toBe('CSS1Compat');
  } finally { scene.remove(); }
});

it('waits for sandbox fonts before measuring and removes the isolated frame', async () => {
  const scene = document.createElement('div'); scene.textContent = 'label'; document.body.append(scene);
  let finish!: () => void; const ready = new Promise<void>(resolve => { finish = resolve; }); let finished = false;
  const pending = captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 100, height: 100 }, measureClone: { width: 100, height: 100, selectors: ['span'] }, prepareClone: clone => {
    Object.defineProperty(clone.ownerDocument, 'fonts', { configurable: true, value: { ready } });
  } }).then(result => { finished = true; return result; });
  await Promise.resolve(); expect(finished).toBe(false); expect(document.querySelector('iframe')?.getAttribute('sandbox')).toBe('allow-same-origin');
  expect(document.querySelector('iframe')?.contentDocument?.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content')).toContain("default-src 'none'");
  finish(); await pending; expect(document.querySelector('iframe')).toBeNull(); scene.remove();
});

it('rejects visible embedded frames rather than silently capturing a blank area', async () => {
  const scene = document.createElement('div'); const frame = document.createElement('iframe'); scene.append(frame); document.body.append(scene);
  await expect(captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 50, height: 50 }, measureClone: { width: 50, height: 50, selectors: ['iframe'] } })).rejects.toThrow(/embedded frames/);
  expect(document.querySelectorAll('iframe')).toHaveLength(1); scene.remove();
});

it('captures the scene before asynchronous font stylesheet validation yields', async () => {
  const scene = document.createElement('div'); scene.textContent = 'Before font validation'; document.body.append(scene);
  const pending = captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 40, height: 40 }, fontCss: '@font-face { font-family: Demo; src: url(data:font/woff2;base64,AAA=); }' });
  scene.textContent = 'After font validation';
  const captured = await pending;
  expect(captured.sceneSvg).toContain('Before font validation'); expect(captured.sceneSvg).not.toContain('After font validation'); scene.remove();
});

it('captures form state and canvas pixels from the same moment before asynchronous font stylesheet validation yields', async () => {
  const scene = document.createElement('div'); const input = document.createElement('input'); const canvas = document.createElement('canvas'); input.value = 'Before'; canvas.width = 10; canvas.height = 10;
  let pixels = 'data:image/png;base64,T0xE'; vi.spyOn(canvas, 'toDataURL').mockImplementation(() => pixels); scene.append(input, canvas); document.body.append(scene);
  try {
    const pending = captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 40, height: 40 }, fontCss: '@font-face { font-family: Demo; src: url(data:font/woff2;base64,AAA=); }' });
    input.value = 'After'; pixels = 'data:image/png;base64,TkVX';
    const captured = await pending;
    expect(captured.sceneSvg).toContain('value="Before"'); expect(captured.sceneSvg).toContain('data:image/png;base64,T0xE'); expect(captured.sceneSvg).not.toContain('data:image/png;base64,TkVX');
  } finally { scene.remove(); }
});

it('rejects host image data with a non-image MIME without mutating the live image', async () => {
  const scene = document.createElement('div'); const image = document.createElement('img'); image.src = 'https://example.test/logo.png'; scene.append(image); document.body.append(scene); const before = scene.innerHTML;
  await expect(captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 40, height: 40 }, resolveImage: async () => 'data:text/html;base64,PGh0bWw+' })).rejects.toThrow(/image data URL/i);
  expect(scene.innerHTML).toBe(before); scene.remove();
});

it('captures explicit list counters and requires host resolution when prepareClone may alter their context', async () => {
  const scene = document.createElement('ol'); const control = document.createElement('span'); control.id = 'irrelevant-control'; const node = document.createElement('li'); scene.append(control, node); document.body.append(scene);
  vi.stubGlobal('CSS', { supports: () => true }); const original = mutableComputedStyleOf(window.getComputedStyle.bind(window));
  let lateImage = false;
  const computed = vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
    if (!pseudo) { const style = original(element); if (element === scene) style.setProperty('counter-reset', 'list-item 3'); if (element === node) { style.display = 'list-item'; style.listStyleType = 'none'; style.setProperty('counter-increment', 'list-item 1'); if (lateImage) style.backgroundImage = 'url(https://example.test/image.png)'; } return style; }
    const style = document.createElement('span').style; style.display = 'inline'; style.visibility = 'visible'; style.content = element === node && pseudo === '::before' ? 'counter(list-item)' : 'none'; return style;
  });
  try {
    const bounds = { x: 0, y: 0, width: 100, height: 80 };
    expect((await captureWorkflowScene(scene, { bounds })).sceneSvg).toContain('wf-pseudo-');
    await expect(captureWorkflowScene(scene, { bounds, prepareClone: clone => { clone.style.counterReset = 'list-item 30'; } })).rejects.toThrow(/clone context changes/);
    await expect(captureWorkflowScene(scene, { bounds, prepareClone: clone => { clone.querySelector('#irrelevant-control')!.remove(); } })).resolves.toBeDefined();
    await expect(captureWorkflowScene(scene, { bounds, prepareClone: clone => { clone.querySelector('li')!.style.counterIncrement = 'list-item 3'; } })).rejects.toThrow(/clone context changes/);
    await expect(captureWorkflowScene(scene, { bounds, prepareClone: clone => { clone.append(document.createElement('style')); } })).rejects.toThrow(/clone context changes/);
    await expect(captureWorkflowScene(scene, { bounds, prepareClone: clone => { clone.querySelector('li')!.classList.add('counter-changing-selector'); } })).rejects.toThrow(/clone context changes/);
    await expect(captureWorkflowScene(scene, { bounds, fontCss: '.x::before{counter-increment:list-item 2}', prepareClone: () => {} })).rejects.toThrow(/clone context changes/);
    const measurement = { width: 100, height: 80, selectors: [] };
    await expect(captureWorkflowScene(scene, { bounds, measureClone: measurement, prepareClone: clone => clone.style.setProperty('--trigger', 'yes'), prepareMeasuredClone: clone => clone.style.setProperty('--measured', 'yes') })).resolves.toBeDefined();
    await expect(captureWorkflowScene(scene, { bounds, measureClone: measurement, prepareMeasuredClone: clone => { clone.querySelector('li')!.style.counterSet = 'list-item 60'; } })).rejects.toThrow(/clone context changes/);
    let retained: HTMLElement | undefined; lateImage = true;
    await expect(captureWorkflowScene(scene, { bounds, prepareClone: clone => { retained = clone; }, resolveImage: async () => { await Promise.resolve(); retained!.style.counterReset = 'list-item 100'; return 'data:image/png;base64,AA=='; } })).rejects.toThrow(/clone context changes/);
    lateImage = false;
    const abort = new AbortController(); abort.abort(new Error('cancelled')); await expect(captureWorkflowScene(scene, { bounds, signal: abort.signal })).rejects.toThrow('cancelled');
    const resolver = vi.fn(() => '30'); await expect(captureWorkflowScene(scene, { bounds, prepareClone: () => {}, resolveGeneratedText: resolver })).resolves.toBeDefined(); expect(resolver).toHaveBeenCalledOnce();
  } finally { computed.mockRestore(); vi.unstubAllGlobals(); scene.remove(); }
});

it('verifies list counter context inside an isolated stage and leaves it unchanged', async () => {
  const stage = document.createElement('iframe'); document.body.append(stage); const doc = stage.contentDocument!; const view = stage.contentWindow!;
  const scene = doc.createElement('ol'); const item = doc.createElement('li'); scene.append(item); doc.body.append(scene); const before = scene.outerHTML;
  Object.defineProperty(view, 'CSS', { configurable: true, value: { supports: () => true } }); const original = mutableComputedStyleOf(view.getComputedStyle.bind(view));
  const computed = vi.spyOn(view, 'getComputedStyle').mockImplementation((element, pseudo) => {
    if (!pseudo) { const style = original(element); if (element === scene) style.setProperty('counter-reset', 'list-item 3'); if (element === item) { style.display = 'list-item'; style.listStyleType = 'none'; style.setProperty('counter-increment', 'list-item 1'); } return style; }
    const style = doc.createElement('span').style; style.display = 'inline'; style.visibility = 'visible'; style.content = element === item && pseudo === '::before' ? 'counter(list-item)' : 'none'; return style;
  });
  try {
    const bounds = { x: 0, y: 0, width: 100, height: 80 };
    await expect(captureWorkflowScene(scene, { bounds, prepareClone: clone => { clone.style.opacity = '1'; } })).resolves.toBeDefined();
    await expect(captureWorkflowScene(scene, { bounds, prepareClone: clone => { clone.querySelector('li')!.remove(); } })).rejects.toThrow(/clone context changes/);
    expect(scene.outerHTML).toBe(before);
  } finally { computed.mockRestore(); stage.remove(); }
});

it('freezes picture source selection to currentSrc while leaving the live picture unchanged', async () => {
  const scene = document.createElement('div'); scene.innerHTML = '<picture><source media="(min-width: 300px)" type="image/webp" srcset="https://example.test/chosen.webp 2x" sizes="50vw"><source type="image/png" srcset="https://example.test/other.png"><img src="https://example.test/fallback.png" srcset="https://example.test/fallback2.png 2x" sizes="100vw"></picture>'; document.body.append(scene);
  const image = scene.querySelector('img')!; Object.defineProperty(image, 'currentSrc', { configurable: true, value: 'https://example.test/chosen.webp' }); const before = scene.innerHTML;
  const resolveImage = vi.fn(async () => 'data:image/webp;base64,AQ==');
  try {
    const output = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 50, height: 50 }, resolveImage });
    expect(resolveImage).toHaveBeenCalledExactlyOnceWith('https://example.test/chosen.webp', undefined);
    const parsed = new DOMParser().parseFromString(output.sceneSvg, 'image/svg+xml'); expect(parsed.querySelector('picture img')?.getAttribute('src')).toBe('data:image/webp;base64,AQ==');
    expect([...parsed.querySelectorAll('picture source')].every(source => !source.hasAttribute('srcset') && !source.hasAttribute('sizes'))).toBe(true); expect(scene.innerHTML).toBe(before);
    const controller = new AbortController(); const reason = new Error('picture cancelled'); const pending = captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 50, height: 50 }, signal: controller.signal, resolveImage: () => new Promise(() => {}) });
    await Promise.resolve(); controller.abort(reason); await expect(pending).rejects.toBe(reason); expect(scene.innerHTML).toBe(before);
  } finally { scene.remove(); }
});

it('captures same-tree external SVG use definitions and rejects missing or duplicate IDs', async () => {
  const ns = 'http://www.w3.org/2000/svg'; const definitions = document.createElementNS(ns, 'svg'); definitions.innerHTML = '<defs><g id="external-shape"><rect width="40" height="40" fill="red"/></g></defs>'; document.body.append(definitions);
  const scene = document.createElement('div'); scene.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><use href="#external-shape"/></svg>'; document.body.append(scene); const before = scene.innerHTML;
  try {
    const bounds = { x: 0, y: 0, width: 40, height: 40 }; const captured = await captureWorkflowScene(scene, { bounds }); expect(captured.sceneSvg).toContain('external-shape'); expect(captured.sceneSvg).toContain('fill="red"'); expect(scene.innerHTML).toBe(before);
    const duplicate = document.createElementNS(ns, 'rect'); duplicate.id = 'external-shape'; definitions.append(duplicate);
    await expect(captureWorkflowScene(scene, { bounds })).rejects.toThrow(/ambiguous/i); duplicate.remove(); definitions.remove();
    await expect(captureWorkflowScene(scene, { bounds })).rejects.toThrow(/missing/i);
  } finally { scene.remove(); definitions.remove(); }
});

it('resolves SVG use within its own shadow tree and reports unresolved cross-tree IDs', async () => {
  const host = document.createElement('div'); document.body.append(host); const root = host.attachShadow({ mode: 'open' }); root.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><defs><g id="shadow-icon"><rect width="20" height="20" fill="red"/></g></defs></svg><div><svg xmlns="http://www.w3.org/2000/svg"><use href="#shadow-icon"/></svg></div>';
  const scene = root.querySelector('div')!; const bounds = { x: 0, y: 0, width: 40, height: 40 };
  try {
    expect((await captureWorkflowScene(scene, { bounds })).sceneSvg).toContain('shadow-icon'); root.querySelector('#shadow-icon')!.remove();
    const external = document.createElementNS('http://www.w3.org/2000/svg', 'g'); external.id = 'shadow-icon'; document.body.append(external);
    try { await expect(captureWorkflowScene(scene, { bounds })).rejects.toThrow(/missing/i); } finally { external.remove(); }
  } finally { host.remove(); }
});

it('rejects unresolved external SVG use URLs and preserves abort reason', async () => {
  const scene = document.createElement('div'); scene.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><use href="https://example.test/sprite.svg#shape"/></svg>'; document.body.append(scene);
  try { const bounds = { x: 0, y: 0, width: 40, height: 40 }; await expect(captureWorkflowScene(scene, { bounds })).rejects.toThrow(/external SVG use/i); const controller = new AbortController(); const reason = new Error('cancel use export'); controller.abort(reason); await expect(captureWorkflowScene(scene, { bounds, signal: controller.signal })).rejects.toBe(reason); }
  finally { scene.remove(); }
});

it('preserves shared declarative SVG use definitions without freezing inherited paint', async () => {
  const defs = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); defs.innerHTML = '<defs><g id="shared-use"><rect width="40" height="40" fill="currentColor"/></g></defs>'; document.body.append(defs);
  const scene = document.createElement('div'); scene.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><use href="#shared-use" style="color:red"/><use href="#shared-use" style="color:blue"/></svg>'; document.body.append(scene);
  try {
    const capture = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 100, height: 50 } });
    const xml = new DOMParser().parseFromString(capture.sceneSvg, 'image/svg+xml'); expect(xml.querySelectorAll('#shared-use')).toHaveLength(1); expect(xml.querySelector('#shared-use rect')?.getAttribute('fill')).toBe('currentColor'); expect(scene.querySelectorAll('use')).toHaveLength(2);
  } finally { defs.remove(); scene.remove(); }
});

it('falls back to checked frozen definitions for a gradient outside the declarative SVG subset', async () => {
  const definitions = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); definitions.innerHTML = '<defs><linearGradient id="paint"><stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient><g id="gradient-icon"><rect width="40" height="40" fill="url(#paint)"/></g></defs>'; document.body.append(definitions);
  const scene = document.createElement('div'); scene.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><use href="#gradient-icon"/></svg>'; document.body.append(scene);
  try { const captured = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 40, height: 40 } }); const parsed = new DOMParser().parseFromString(captured.sceneSvg, 'image/svg+xml'); expect(parsed.querySelector('#gradient-icon')).toBeTruthy(); expect(parsed.querySelector('#paint')).toBeTruthy(); }
  finally { scene.remove(); definitions.remove(); }
});

it('rejects SVG use or definition changes made by a retained clone during async resource resolution', async () => {
  const defs = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); defs.innerHTML = '<defs><g id="async-use"><rect width="20" height="20" fill="red"/></g></defs>'; document.body.append(defs);
  const scene = document.createElement('div'); scene.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><use href="#async-use"/></svg><img src="https://example.test/a.png">'; document.body.append(scene); const before = scene.innerHTML;
  try {
    for (const kind of ['definition', 'reference', 'definition-id', 'added-use'] as const) {
      let clone: HTMLElement | undefined;
      const pending = captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 40, height: 40 }, prepareClone: value => { clone = value; }, resolveImage: async () => { await Promise.resolve();
        if (kind === 'definition') clone!.querySelector('#async-use rect')!.setAttribute('fill', 'blue');
        else if (kind === 'reference') clone!.querySelector('use')!.setAttribute('href', '#missing-use');
        else if (kind === 'definition-id') clone!.querySelector('#async-use')!.setAttribute('id', 'renamed');
        else { const added = clone!.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'use'); added.setAttribute('href', '#missing-use'); clone!.querySelector('svg')!.append(added); }
        return 'data:image/png;base64,AQ=='; } });
      await expect(pending).rejects.toThrow(/SVG use|ambiguous/i); expect(scene.innerHTML).toBe(before);
    }
  } finally { scene.remove(); defs.remove(); }
});

it('embeds managed SVG image and CSS background inside shared use targets without accepting later tampering', async () => {
  const scene = document.createElement('div'); scene.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><defs><g id="image-target"><image href="https://example.test/red.png" width="20" height="20"/></g></defs><use href="#image-target"/><use href="#image-target" x="20"/></svg>'; document.body.append(scene); const before = scene.innerHTML;
  const original = mutableComputedStyleOf(window.getComputedStyle.bind(window)); const image = scene.querySelector('image')!; let includeBackground = false;
  // jsdom serializes an inline block that holds every longhand as an invalid `all:` declaration, which the
  // integrity check would read as tampering. Leave out accent-color, which does not apply to an SVG image.
  const computed = vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => { const style = original(element, pseudo); if (!pseudo && element === image) style.removeProperty('accent-color'); if (!pseudo && element === image && includeBackground) style.setProperty('background-image', 'url("https://example.test/bg.png")'); return style; });
  try {
    const bounds = { x: 0, y: 0, width: 60, height: 40 }; const resolver = vi.fn(async () => 'data:image/png;base64,AQ=='); includeBackground = true;
    const capture = await captureWorkflowScene(scene, { bounds, resolveImage: resolver }); const xml = new DOMParser().parseFromString(capture.sceneSvg, 'image/svg+xml');
    expect(xml.querySelectorAll('#image-target')).toHaveLength(1); expect(xml.querySelector('#image-target image')?.getAttribute('href')).toBe('data:image/png;base64,AQ=='); expect(resolver).toHaveBeenCalledTimes(2); expect(scene.innerHTML).toBe(before);
    await expect(captureWorkflowScene(scene, { bounds, resolveImage: async () => { throw new Error('asset failed'); } })).rejects.toThrow('asset failed');
    const abort = new AbortController(); const reason = new Error('cancel SVG image'); const pending = captureWorkflowScene(scene, { bounds, signal: abort.signal, resolveImage: () => new Promise(() => {}) }); await Promise.resolve(); abort.abort(reason); await expect(pending).rejects.toBe(reason);
    await expect(captureWorkflowScene(scene, { bounds, resolveImage: resolver, measureClone: { width: 60, height: 40, selectors: [] }, prepareMeasuredClone: clone => { clone.querySelector('#image-target image')!.setAttribute('href', 'https://example.test/tampered.png'); } })).rejects.toThrow(/image changed/i);
    await expect(captureWorkflowScene(scene, { bounds, resolveImage: resolver, measureClone: { width: 60, height: 40, selectors: [] }, prepareMeasuredClone: clone => { (clone.querySelector('#image-target image') as SVGElement).style.backgroundImage = 'url(https://example.test/tampered.png)'; } })).rejects.toThrow(/background changed/i);
  } finally { computed.mockRestore(); scene.remove(); }
});

it('captures shared external SVG paint once and rejects asynchronous reference or definition changes', async () => {
  const source = document.createElement('div');
  source.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="shared-paint"><stop stop-color="red"/></linearGradient></defs></svg><div id="paint-scene"><svg xmlns="http://www.w3.org/2000/svg"><rect fill="url(#shared-paint)"/><circle fill="url(#shared-paint)"/></svg><img src="https://example.test/image.png"/></div>';
  document.body.append(source); const scene = source.querySelector<HTMLElement>('#paint-scene')!; const before = scene.outerHTML;
  const bounds = { x: 0, y: 0, width: 40, height: 40 }; const computed = browserComputedStyle(new Map(), window, { presentationAttributes: true });
  try {
    const capture = await captureWorkflowScene(scene, { bounds, resolveImage: async () => 'data:image/png;base64,AQ==' });
    const parsed = new DOMParser().parseFromString(capture.sceneSvg, 'image/svg+xml'); expect(parsed.querySelectorAll('#shared-paint')).toHaveLength(1); expect(scene.outerHTML).toBe(before);
    for (const kind of ['reference', 'definition'] as const) {
      let clone: HTMLElement | undefined;
      await expect(captureWorkflowScene(scene, { bounds, prepareClone: value => { clone = value; }, resolveImage: async () => { await Promise.resolve();
        if (kind === 'reference') (clone!.querySelector('rect') as SVGElement).style.fill = 'url(#missing)';
        else clone!.querySelector('#shared-paint stop')!.setAttribute('stop-color', 'blue');
        return 'data:image/png;base64,AQ==';
      } })).rejects.toThrow(/SVG|definition/i);
    }
    expect(scene.outerHTML).toBe(before);
  } finally { computed.mockRestore(); source.remove(); }
});

it('shares SVG definitions with use references and preserves missing paint fallback', async () => {
  const source = document.createElement('div'); source.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="paint-use"><stop stop-color="red"/></linearGradient><g id="shape-use"><rect fill="url(#paint-use)"/></g></defs></svg><div id="paint-use-scene"><svg xmlns="http://www.w3.org/2000/svg"><use href="#shape-use"/><circle fill="url(#paint-use)"/><rect fill="url(#missing-paint) red"/></svg></div>'; document.body.append(source);
  try { const scene = source.querySelector<HTMLElement>('#paint-use-scene')!; const capture = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 40, height: 40 } }); const parsed = new DOMParser().parseFromString(capture.sceneSvg, 'image/svg+xml'); expect(parsed.querySelectorAll('#paint-use')).toHaveLength(1); expect(capture.sceneSvg).toContain('missing-paint'); }
  finally { source.remove(); }
});

it('rejects a changed transitive SVG gradient definition during asynchronous capture', async () => {
  const source = document.createElement('div'); source.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="base-gradient"><stop stop-color="red"/></linearGradient><linearGradient id="derived-gradient" href="#base-gradient"/></defs></svg><div id="gradient-scene"><svg xmlns="http://www.w3.org/2000/svg"><rect fill="url(#derived-gradient)"/></svg><img src="https://example.test/a.png"/></div>'; document.body.append(source); let clone: HTMLElement | undefined;
  const computed = browserComputedStyle(new Map(), window, { presentationAttributes: true });
  try { await expect(captureWorkflowScene(source.querySelector<HTMLElement>('#gradient-scene')!, { bounds: { x: 0, y: 0, width: 40, height: 40 }, prepareClone: value => { clone = value; }, resolveImage: async () => { await Promise.resolve(); clone!.querySelector('#base-gradient stop')!.setAttribute('stop-color', 'blue'); return 'data:image/png;base64,AQ=='; } })).rejects.toThrow(/SVG/i); }
  finally { computed.mockRestore(); source.remove(); }
});

it('accepts explicit clone-provided SVG paint while rejecting duplicate IDs and later mutation', async () => {
  const source = document.createElement('div'); source.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="host-paint"><stop stop-color="red"/></linearGradient></defs></svg><div id="host-paint-scene"><svg xmlns="http://www.w3.org/2000/svg"><defs/><rect width="40" height="40" fill="url(#host-paint)"/></svg><img src="https://example.test/a.png"/></div>'; document.body.append(source);
  const scene = source.querySelector<HTMLElement>('#host-paint-scene')!; const before = scene.outerHTML; const bounds = { x: 0, y: 0, width: 40, height: 40 }; let clone: HTMLElement | undefined;
  const prepareClone = (value: HTMLElement) => { clone = value; const gradient = value.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'linearGradient'); gradient.id = 'host-paint'; const stop = value.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'stop'); stop.setAttribute('stop-color', 'blue'); gradient.append(stop); value.querySelector('defs')!.append(gradient); };
  const computed = browserComputedStyle(new Map(), window, { presentationAttributes: true });
  try {
    const capture = await captureWorkflowScene(scene, { bounds, prepareClone, resolveImage: async () => 'data:image/png;base64,AQ==' }); expect(capture.sceneSvg).toMatch(/stop-color="blue"/); expect(scene.outerHTML).toBe(before);
    await expect(captureWorkflowScene(scene, { bounds, prepareClone: value => { prepareClone(value); const duplicate = value.querySelector('#host-paint')!.cloneNode(true); value.querySelector('defs')!.append(duplicate); } })).rejects.toThrow(/ambiguous/i);
    await expect(captureWorkflowScene(scene, { bounds, prepareClone, resolveImage: async () => { await Promise.resolve(); clone!.querySelector('#host-paint stop')!.setAttribute('stop-color', 'green'); return 'data:image/png;base64,AQ=='; } })).rejects.toThrow(/SVG/i);
    expect(scene.outerHTML).toBe(before);
  } finally { computed.mockRestore(); source.remove(); }
});
