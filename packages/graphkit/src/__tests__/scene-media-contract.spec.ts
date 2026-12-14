// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { captureWorkflowScene, type WorkflowSceneCaptureOptions } from '../scene-snapshot.js';

const bounds = { x: 0, y: 0, width: 100, height: 100 };
const data = 'data:image/png;base64,QUJD';

it('captures current form control state instead of initial markup without mutating the live controls', async () => {
  const scene = document.createElement('div');
  scene.innerHTML = '<input value="old"><input type="checkbox" checked><textarea>old</textarea><select><option selected>First</option><option>Second</option></select>';
  const [text, checkbox] = scene.querySelectorAll('input');
  text!.value = 'current & text'; checkbox!.checked = false;
  scene.querySelector('textarea')!.value = 'current text area';
  scene.querySelector('select')!.selectedIndex = 1;
  document.body.append(scene); const before = scene.outerHTML;
  try {
    const captured = await captureWorkflowScene(scene, { bounds });
    const parsed = new DOMParser().parseFromString(captured.sceneSvg, 'image/svg+xml');
    expect(parsed.querySelector('input:not([type])')?.getAttribute('value')).toBe('current & text');
    expect(parsed.querySelector('input[type="checkbox"]')?.hasAttribute('checked')).toBe(false);
    expect(parsed.querySelector('textarea')?.textContent).toBe('current text area');
    expect(parsed.querySelectorAll('option')[0]?.hasAttribute('selected')).toBe(false);
    expect(parsed.querySelectorAll('option')[1]?.hasAttribute('selected')).toBe(true);
    expect(scene.outerHTML).toBe(before); expect(text!.value).toBe('current & text');
  } finally { scene.remove(); }
});

it('does not serialize a password and reports an indeterminate checkbox rather than exporting its wrong state', async () => {
  const scene = document.createElement('div'); scene.innerHTML = '<input type="password"><input type="checkbox">'; document.body.append(scene);
  const [password, checkbox] = scene.querySelectorAll('input'); password!.value = 'secret';
  try {
    const captured = await captureWorkflowScene(scene, { bounds });
    expect(captured.sceneSvg).not.toContain('secret');
    expect(new DOMParser().parseFromString(captured.sceneSvg, 'image/svg+xml').querySelector('input')?.getAttribute('value')).toBe('••••••');
    checkbox!.indeterminate = true;
    await expect(captureWorkflowScene(scene, { bounds })).rejects.toThrow(/indeterminate/);
  } finally { scene.remove(); }
});

it('embeds a CSS background image with the host image resolver without touching the source', async () => {
  const scene = document.createElement('div'); const content = document.createElement('div'); content.style.backgroundImage = 'url("https://example.test/bg.png")'; scene.append(content); document.body.append(scene);
  const original = scene.outerHTML; const resolveImage = vi.fn(async () => data);
  const capture = await captureWorkflowScene(scene, { bounds, resolveImage });
  expect(resolveImage).toHaveBeenCalledWith('https://example.test/bg.png', undefined); expect(capture.sceneSvg).toContain(data); expect(scene.outerHTML).toBe(original); scene.remove();
});

it('resolves a visible video frame to an embedded still image without changing playback', async () => {
  const scene = document.createElement('div'); const video = document.createElement('video'); video.style.width = '40px'; video.style.height = '30px'; scene.append(video); document.body.append(scene);
  const resolveMediaSnapshot = vi.fn(async () => data); const before = scene.outerHTML;
  const capture = await captureWorkflowScene(scene, { bounds, resolveMediaSnapshot } as WorkflowSceneCaptureOptions);
  expect(resolveMediaSnapshot).toHaveBeenCalledWith(video, expect.objectContaining({ kind: 'video' })); expect(capture.sceneSvg).toContain(data); expect(capture.sceneSvg).not.toContain('<video'); expect(scene.outerHTML).toBe(before); scene.remove();
});

it('lets the host supply a cross-origin iframe image while keeping the live frame unchanged', async () => {
  const scene = document.createElement('div'); const frame = document.createElement('iframe'); frame.src = 'https://example.test/embedded'; scene.append(frame); document.body.append(scene);
  const resolveMediaSnapshot = vi.fn(async () => data); const before = scene.outerHTML;
  const capture = await captureWorkflowScene(scene, { bounds, resolveMediaSnapshot } as WorkflowSceneCaptureOptions);
  expect(resolveMediaSnapshot).toHaveBeenCalledWith(frame, expect.objectContaining({ kind: 'iframe' })); expect(capture.sceneSvg).toContain(data); expect(capture.sceneSvg).not.toContain('<iframe'); expect(scene.outerHTML).toBe(before); scene.remove();
});

it('ignores background images in hidden or excluded content', async () => {
  const scene = document.createElement('div'); scene.innerHTML = '<div style="display:none;background-image:url(https://example.test/image.png)"></div>'; document.body.append(scene);
  const resolveImage = vi.fn(async () => data); await expect(captureWorkflowScene(scene, { bounds, resolveImage })).resolves.toBeDefined(); expect(resolveImage).not.toHaveBeenCalled();
  scene.firstElementChild?.removeAttribute('style'); (scene.firstElementChild as HTMLElement).style.backgroundImage = 'url(https://example.test/image.png)';
  await expect(captureWorkflowScene(scene, { bounds, resolveImage, prepareClone: clone => clone.replaceChildren() })).resolves.toBeDefined(); expect(resolveImage).not.toHaveBeenCalled(); scene.remove();
});

it('aborts a pending media resolver and removes the snapshot frame', async () => {
  const scene = document.createElement('div'); const video = document.createElement('video'); scene.append(video); document.body.append(scene); const controller = new AbortController();
  const resolveMediaSnapshot = vi.fn(() => new Promise<string>(() => {}));
  const pending = captureWorkflowScene(scene, { bounds, signal: controller.signal, resolveMediaSnapshot, measureClone: { width: 100, height: 100, selectors: ['video'] } } as WorkflowSceneCaptureOptions);
  controller.abort(new Error('cancelled')); await expect(pending).rejects.toThrow('cancelled'); expect(document.querySelector('iframe')).toBeNull(); expect(scene.querySelector('video')).toBe(video); scene.remove();
});

it('captures an origin-clean ready video frame without invoking a host resolver', async () => {
  const scene = document.createElement('div'); const video = document.createElement('video'); scene.append(video); document.body.append(scene);
  Object.defineProperties(video, { readyState: { value: 2 }, videoWidth: { value: 20 }, videoHeight: { value: 10 } });
  const drawImage = vi.fn(); const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
  const toDataURL = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(data);
  try { const capture = await captureWorkflowScene(scene, { bounds }); expect(drawImage).toHaveBeenCalledWith(video, 0, 0); expect(capture.sceneSvg).toContain(data); expect(scene.querySelector('video')).toBe(video); }
  finally { getContext.mockRestore(); toDataURL.mockRestore(); scene.remove(); }
});

it('reports tainted video and rejects invalid media resolver results', async () => {
  const scene = document.createElement('div'); const video = document.createElement('video'); scene.append(video); document.body.append(scene);
  Object.defineProperties(video, { readyState: { value: 2 }, videoWidth: { value: 20 }, videoHeight: { value: 10 } });
  const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: () => {} } as unknown as CanvasRenderingContext2D);
  const toDataURL = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(() => { throw new DOMException('Tainted', 'SecurityError'); });
  try {
    await expect(captureWorkflowScene(scene, { bounds })).rejects.toThrow(/video/);
    await expect(captureWorkflowScene(scene, { bounds, resolveMediaSnapshot: async () => 'https://example.test/not-embedded.png' })).rejects.toThrow(/data URL/);
  } finally { getContext.mockRestore(); toDataURL.mockRestore(); scene.remove(); }
});

it('retains a local CSS mask fragment without fetching it', async () => {
  const scene=document.createElement('div');scene.style.maskImage='url(#local-mask)';document.body.append(scene);const resolveImage=vi.fn(async()=>{throw new Error('unexpected fetch');});
  try {const capture=await captureWorkflowScene(scene,{bounds,resolveImage});expect(capture.sceneSvg).toContain('#local-mask');expect(resolveImage).not.toHaveBeenCalled();} finally {scene.remove();}
});
