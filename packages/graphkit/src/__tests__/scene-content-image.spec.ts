// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { captureWorkflowScene } from '../scene-snapshot.js';

beforeEach(() => vi.stubGlobal('Image', class { src = ''; async decode() {} }));
afterEach(() => vi.unstubAllGlobals());

it('embeds a light DOM element replacement while preserving its source children', async () => {
  const scene = document.createElement('div'); const icon = document.createElement('div');
  icon.style.setProperty('content', 'url("https://example.test/replacement.png")');
  icon.textContent = 'retained source child'; const hiddenImage = document.createElement('img');
  hiddenImage.src = 'https://example.test/hidden.png'; icon.append(hiddenImage); scene.append(icon); document.body.append(scene);
  const data = 'data:image/png;base64,iVBORw0KGgo=';
  const resolveImage = vi.fn(async () => data);
  try {
    const result = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 20, height: 20 }, resolveImage });
    expect(resolveImage).toHaveBeenCalledWith('https://example.test/replacement.png', undefined);
    expect(resolveImage).toHaveBeenCalledTimes(1);
    expect(result.sceneSvg).toContain(data);
    expect(result.sceneSvg).not.toContain('replacement.png');
    expect(icon.textContent).toBe('retained source child');
  } finally { scene.remove(); }
});

it('does not resolve children hidden by a gradient replacement', async () => {
  const scene = document.createElement('div'); const icon = document.createElement('div'); const child = document.createElement('img');
  icon.style.setProperty('content', 'linear-gradient(red, blue)'); child.src = 'https://example.test/hidden.png';
  icon.append(child); scene.append(icon); document.body.append(scene);
  const resolveImage = vi.fn(async () => { throw new Error('hidden image was requested'); });
  try {
    const result = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 20, height: 20 }, resolveImage });
    expect(result.sceneSvg).toContain('linear-gradient'); expect(resolveImage).not.toHaveBeenCalled();
  } finally { scene.remove(); }
});

it('does not resolve visible descendants of a hidden replaced element', async () => {
  const scene = document.createElement('div'); const icon = document.createElement('div'); const child = document.createElement('img');
  icon.style.visibility = 'hidden'; icon.style.setProperty('content', 'url("https://example.test/hidden-parent.png")');
  child.style.visibility = 'visible'; child.src = 'https://example.test/hidden-child.png';
  icon.append(child); scene.append(icon); document.body.append(scene);
  const resolveImage = vi.fn(async () => { throw new Error('hidden image was requested'); });
  try {
    await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 20, height: 20 }, resolveImage });
    expect(resolveImage).not.toHaveBeenCalled();
  } finally { scene.remove(); }
});

it('rejects when projection makes an unresolved hidden replacement visible', async () => {
  const scene = document.createElement('div'); const icon = document.createElement('div');
  icon.className = 'replacement'; icon.style.visibility = 'hidden';
  icon.style.setProperty('content', 'url("https://example.test/hidden-parent.png")');
  scene.append(icon); document.body.append(scene);
  try {
    await expect(captureWorkflowScene(scene, {
      bounds: { x: 0, y: 0, width: 20, height: 20 },
      measureClone: { width: 20, height: 20, selectors: [] },
      prepareMeasuredClone: clone => { clone.querySelector<HTMLElement>('.replacement')!.style.visibility = 'visible'; },
    })).rejects.toThrow(/CSS image resource changed/);
  } finally { scene.remove(); }
});

it.each(['add', 'change'])('rejects a %s of unresolved replacement content during projection', async action => {
  const scene = document.createElement('div'); const icon = document.createElement('div');
  icon.className = 'replacement'; scene.append(icon); document.body.append(scene);
  try {
    await expect(captureWorkflowScene(scene, {
      bounds: { x: 0, y: 0, width: 20, height: 20 }, measureClone: { width: 20, height: 20, selectors: [] },
      prepareMeasuredClone: clone => {
        const target = action === 'add' ? clone.appendChild(document.createElement('div')) : clone.querySelector<HTMLElement>('.replacement')!;
        target.style.setProperty('content', 'url("https://example.test/new.png")');
      },
    })).rejects.toThrow(/CSS image resource changed/);
  } finally { scene.remove(); }
});

it('retains visible children of a display:contents element', async () => {
  const scene = document.createElement('div'); const wrapper = document.createElement('div'); const child = document.createElement('img');
  wrapper.style.display = 'contents'; wrapper.style.setProperty('content', 'url("https://example.test/ignored.png")');
  child.src = 'https://example.test/visible.png'; wrapper.append(child); scene.append(wrapper); document.body.append(scene);
  const resolveImage = vi.fn(async () => 'data:image/png;base64,iVBORw0KGgo=');
  try {
    await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 20, height: 20 }, resolveImage });
    expect(resolveImage).toHaveBeenCalledOnce();
    expect(resolveImage).toHaveBeenCalledWith('https://example.test/visible.png', undefined);
  } finally { scene.remove(); }
});

it('embeds image content resources without resolving an overridden source', async () => {
  const scene = document.createElement('div');
  const image = document.createElement('img');
  image.src = 'https://example.test/unavailable.png';
  image.style.setProperty('content', 'url("https://example.test/replacement.png")');
  scene.append(image); document.body.append(scene);
  const data = 'data:image/png;base64,iVBORw0KGgo=';
  const resolveImage = vi.fn(async () => data);
  try {
    const result = await captureWorkflowScene(scene, {
      bounds: { x: 0, y: 0, width: 20, height: 20 }, resolveImage,
      prepareClone: clone => clone.querySelector('img')!.style.setProperty('content', 'url("https://example.test/replacement.png")', 'important'),
    });
    expect(resolveImage).toHaveBeenCalledTimes(1);
    expect(resolveImage).toHaveBeenCalledWith('https://example.test/replacement.png', undefined);
    expect(result.sceneSvg).toContain(data);
    expect(result.sceneSvg).not.toContain('unavailable.png');
    expect(image.src).toBe('https://example.test/unavailable.png');
  } finally { scene.remove(); }
});

it.each(['img', 'div'])('cancels a pending %s content resolver without mutating the source', async tag => {
  const scene = document.createElement('div'); const image = document.createElement(tag);
  image.style.setProperty('content', 'url("https://example.test/replacement.png")');
  scene.append(image); document.body.append(scene);
  const controller = new AbortController();
  try {
    const pending = captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 20, height: 20 }, signal: controller.signal, resolveImage: () => new Promise<string>(() => {}) });
    controller.abort(new Error('cancelled'));
    await expect(pending).rejects.toThrow('cancelled');
    expect(image.style.content).toContain('replacement.png');
  } finally { scene.remove(); }
});

it('rejects an inline CSS image that the source document cannot load', async () => {
  vi.stubGlobal('Image', class { src = ''; async decode() { throw new Error('blocked'); } });
  const scene = document.createElement('div'); const image = document.createElement('img');
  image.style.setProperty('content', 'url("data:image/png;base64,iVBORw0KGgo=")');
  scene.append(image); document.body.append(scene);
  try {
    await expect(captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 20, height: 20 } })).rejects.toThrow(/Cannot verify a CSS content image/);
  } finally { scene.remove(); }
});

it.each(['img', 'div'])('rejects a cloned %s content change made while resolving its image', async tag => {
  const scene = document.createElement('div'); const image = document.createElement(tag);
  image.style.setProperty('content', 'url("https://example.test/a.png")');
  scene.append(image); document.body.append(scene);
  let clonedImage: HTMLElement | undefined;
  try {
    await expect(captureWorkflowScene(scene, {
      bounds: { x: 0, y: 0, width: 20, height: 20 },
      prepareClone: clone => { clonedImage = clone.querySelector(tag)! as HTMLElement; },
      resolveImage: async () => {
        clonedImage!.style.setProperty('content', 'url("https://example.test/b.png")');
        return 'data:image/png;base64,iVBORw0KGgo=';
      },
    })).rejects.toThrow(/CSS image resource changed/);
    expect(image.style.content).toContain('/a.png');
  } finally { scene.remove(); }
});
