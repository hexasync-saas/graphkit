import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const executable = process.env.CHROMIUM_PATH;
if (!executable) throw new Error('Set CHROMIUM_PATH.');
const fractional = process.argv.includes('--fractional');
const positionStyle = process.argv.includes('--position-style');
const originStyle = process.argv.includes('--origin-position-style');
const selection = process.argv.includes('--selection');
const alignment = process.argv.includes('--alignment');
const snapExtent = process.argv.includes('--snap-extent');
const nearSnapExtent = process.argv.includes('--near-snap-extent');
const stableSnapSize = process.argv.includes('--stable-snap-size');
const multiSnap = process.argv.includes('--multi-snap');
// Non-unit zoom (verified 0.35-1.5) exercises the scaled rendered-extent check. Run with --snap-extent.
const snapZoom = process.argv.find(arg => arg.startsWith('--snap-zoom='))?.slice('--snap-zoom='.length);
const snapPan = process.argv.includes('--snap-pan');
const snapOrigin = process.argv.includes('--snap-origin');
const snapChild = process.argv.includes('--snap-child');
const controlled = process.argv.includes('--controlled');
const feedbackCycle = process.argv.includes('--feedback-cycle');
const replaceNode = process.argv.includes('--replace-node');
const bundle = await build({
  entryPoints: [fileURLToPath(new URL('./culling-fit-invalidation.browser.fixture.ts', import.meta.url))],
  bundle: true, write: false, format: 'iife',
});
const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:300px;height:200px"></div><script>${bundle.outputFiles[0].text}</script></body></html>`;

const profile = await mkdtemp(join(tmpdir(), 'workflow-culling-fit-'));
const { promise: result, resolve: receive } = Promise.withResolvers();
const server = createServer((request, response) => {
  if (request.method === 'POST' && request.url === '/result') {
    let body = '';
    request.setEncoding('utf8');
    request.on('data', chunk => { body += chunk; });
    request.on('end', () => { response.writeHead(204).end(); receive(body); });
    return;
  }
  response.writeHead(200, { 'content-type': 'text/html' }).end(html);
});
let chrome;
try {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const page = new URL(`http://127.0.0.1:${server.address().port}/`);
  if (fractional) page.searchParams.set('fractional', '');
  if (controlled) page.searchParams.set('controlled', '');
  if (positionStyle) page.searchParams.set('position-style', '');
  if (originStyle) page.searchParams.set('origin-position-style', '');
  if (selection) page.searchParams.set('selection', '');
  if (alignment) page.searchParams.set('alignment', '');
  if (snapExtent) page.searchParams.set('snap-extent', '');
  if (nearSnapExtent) page.searchParams.set('near-snap-extent', '');
  if (stableSnapSize) page.searchParams.set('stable-snap-size', '');
  if (multiSnap) page.searchParams.set('multi-snap', '');
  if (snapZoom) page.searchParams.set('snap-zoom', snapZoom);
  if (snapPan) page.searchParams.set('snap-pan', '');
  if (snapOrigin) page.searchParams.set('snap-origin', '');
  if (snapChild) page.searchParams.set('snap-child', '');
  if (feedbackCycle) page.searchParams.set('feedback-cycle', '');
  if (replaceNode) page.searchParams.set('replace-node', '');
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', `--user-data-dir=${profile}`, page.href], { stdio: 'ignore' });
  const exited = new Promise((_, reject) => {
    chrome.once('error', reject);
    chrome.once('exit', (code, signal) => reject(new Error(`Chromium exited before the test completed (${code ?? signal}).`)));
  });
  const timeout = new Promise((_, reject) => AbortSignal.timeout(15000).addEventListener('abort', () => reject(new Error('The Chromium fixture did not report a result.')), { once: true }));
  const geometry = JSON.parse(await Promise.race([result, exited, timeout]));
  assert.equal(geometry.error, undefined);
  if (snapExtent) {
    const expectedPosition = stableSnapSize ? 99 : 95;
    const extentRight = nearSnapExtent ? 599.656125 : 600;
    assert.ok(geometry.previewRight <= extentRight, `Snap moved a rendered node outside its extent: ${JSON.stringify(geometry)}`);
    assert.equal(geometry.previewLeft, expectedPosition);
    assert.equal(geometry.guideX, stableSnapSize ? '99' : undefined);
    // Graph positions are parent-relative (child) or origin-anchored (origin).
    const local = snapChild ? -10 : snapOrigin ? geometry.originOffset : 0;
    assert.equal(geometry.progress?.position, expectedPosition + local);
    assert.ok(Math.abs(geometry.progress?.width - geometry.renderedWidth) < 0.001);
    assert.equal(geometry.proposalPosition, expectedPosition + local);
    assert.equal(geometry.graphPosition, controlled ? (snapChild ? -10 : snapOrigin ? 0 : 0) : expectedPosition + local);
    if (!controlled) assert.equal(geometry.graphAbsoluteX, expectedPosition);
    if (multiSnap) {
      assert.equal(geometry.peerPreviewLeft, `${expectedPosition + 10}px`);
      assert.equal(geometry.progress?.peerPosition, expectedPosition + 10);
      assert.equal(geometry.peerProposalPosition, expectedPosition + 10);
      assert.equal(geometry.peerGraphPosition, controlled ? 10 : expectedPosition + 10);
    }
  }
  if (feedbackCycle) assert.equal(new Set(geometry.positions.slice(2)).size, 1, `Stationary drag geometry oscillates: ${JSON.stringify(geometry.positions)}`);
  assert.equal(geometry.fitted, true);
  assert.equal(geometry.graphWidth, replaceNode ? 700 : 500, 'Measurement does not change host-owned graph dimensions.');
  if (feedbackCycle) assert.ok(geometry.width === 500 || geometry.width === 700);
  else assert.equal(geometry.width, positionStyle || originStyle || replaceNode ? 700 : fractional ? 500 : 900);
  if (fractional && !positionStyle && !originStyle && !replaceNode) assert.ok(geometry.renderedWidth > 500 && geometry.renderedWidth < 500.5);
  if (positionStyle || originStyle) assert.ok(Math.abs(geometry.absoluteWidth - geometry.renderedWidth) < 0.001, `Drag geometry is stale ${JSON.stringify(geometry)}`);
  const expectedZoom = geometry.paneWidth * 0.9 / geometry.renderedWidth;
  // The child mode adds a group frame, so Fit no longer frames one node.
  if (!selection && !alignment && !snapChild) assert.ok(Math.abs(geometry.zoom - expectedZoom) < 0.000001, `Fit used stale geometry ${JSON.stringify(geometry)}`);
  // Only --origin-position-style places an edge on the target: origin [0.5,0] dragged to x=100 renders
  // The drag preview is pointer-driven (decision 8): rendered left -250 (placed before the 500.4px rule) + 100 = -150
  // (selector 'left: -150px'), widened to 700.2, so right = 550.2, within tolerance of target left 550.
  // --position-style spans 100..800.2 (centre 450.1) vs target 550..600 (centre 575): no edge/centre within the 5px
  // tolerance, and without either flag there is no drag, so source helper-line behaviour is no guide.
  if (alignment && !snapExtent) {
    if (originStyle) assert.equal(Number(geometry.guideX), 550, `A visible aligned edge needs a guide ${JSON.stringify(geometry)}`);
    else assert.equal(geometry.guideX, undefined, `No edge is aligned, so no guide may be shown ${JSON.stringify(geometry)}`);
  }
  if (selection) {
    assert.ok(geometry.selection, 'A multi-node selection overlay must be rendered.');
    assert.ok(Math.abs(geometry.selection.left - geometry.selection.expectedLeft) < 0.1 && Math.abs(geometry.selection.right - geometry.selection.expectedRight) < 0.1, `Selection does not match rendered nodes ${JSON.stringify(geometry.selection)}`);
  }
  assert.ok(geometry.left >= 0 && geometry.right <= geometry.paneWidth);
} finally {
  if (chrome?.pid && chrome.exitCode === null && chrome.signalCode === null) {
    const terminated = new Promise(resolve => chrome.once('exit', resolve));
    chrome.kill();
    await terminated;
  }
  server.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 3 });
}
