import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { repo } from './paths';
import { serveDirectory } from './static-server';

// The examples follow the operating system's colour scheme, so the dark capture switches the emulated scheme. The
// default look has no colour of its own: the design tokens switch, and the canvas follows them.
async function captureDark(page: Page, path: string) {
  const surface = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const light = await surface();
  await page.emulateMedia({ colorScheme: 'dark' });
  expect(await surface()).not.toBe(light);
  await page.screenshot({ path });
}

test('the vanilla example renders the packed graphkit: five nodes, five routed edges', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const server = await serveDirectory(join(repo, 'examples/vanilla/dist'));
  try {
    await page.goto(`${server.origin}/`);
    const canvas = page.locator('.graphkit-canvas');
    await expect(canvas).toBeVisible();
    await expect(canvas.locator('[data-node-id]')).toHaveCount(5);
    await expect(canvas.locator('[data-node-id="backorder"]')).toContainText('Create backorder');
    await expect(canvas.locator('path[data-edge-id]')).toHaveCount(5);
    for (const id of ['check-reserve', 'check-backorder']) await expect(canvas.locator(`path[data-edge-id="${id}"]`)).toHaveAttribute('d', /^M/);
    await page.screenshot({ path: testInfo.outputPath('vanilla.png') });
    await captureDark(page, testInfo.outputPath('vanilla-dark.png'));
    expect(errors).toEqual([]);
  } finally {
    await server.close();
  }
});

for (const framework of ['vue', 'react'] as const) {
  test(`the ${framework} example renders the packed graphkit and graphkit.${framework}: five nodes, five routed edges, one ${framework} node`, async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    // Framework warnings and errors (for example a React commit-phase warning) fail the test. A missing resource is
    // reported by URL instead; the browser's automatic favicon request is not part of the example.
    page.on('console', message => { if ((message.type() === 'error' || message.type() === 'warning') && !message.text().startsWith('Failed to load resource')) errors.push(message.text()); });
    page.on('response', response => { if (response.status() >= 400 && new URL(response.url()).pathname !== '/favicon.ico') errors.push(`${response.status()} ${response.url()}`); });
    const server = await serveDirectory(join(repo, `examples/${framework}/dist`));
    try {
      await page.goto(`${server.origin}/`);
      const canvas = page.locator('#graph > .graphkit-canvas');
      await expect(canvas).toBeVisible();
      await expect(canvas.locator('[data-node-id]')).toHaveCount(5);
      await expect(canvas.locator('[data-node-id="backorder"]')).toContainText('Create backorder');
      await expect(canvas.locator(`[data-node-id="notify"] [data-example-card="${framework}"]`)).toContainText('Notify customer');
      await expect(canvas.locator('path[data-edge-id]')).toHaveCount(5);
      for (const id of ['check-reserve', 'check-backorder', 'reserve-notify']) await expect(canvas.locator(`path[data-edge-id="${id}"]`)).toHaveAttribute('d', /^M/);
      await expect(page.locator('#status')).toHaveText('5 nodes, 5 edges');
      await page.screenshot({ path: testInfo.outputPath(`${framework}.png`) });
      await captureDark(page, testInfo.outputPath(`${framework}-dark.png`));
      expect(errors).toEqual([]);
    } finally {
      await server.close();
    }
  });
}

test('the playground start page renders its three nodes and four edges', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const server = await serveDirectory(join(repo, 'examples/playground/demo'));
  try {
    await page.goto(`${server.origin}/`);
    const canvas = page.locator('#canvas .graphkit-canvas');
    await expect(canvas).toBeVisible();
    await expect(canvas.locator('[data-node-id]')).toHaveCount(3);
    for (const [id, label] of [['fetch', 'Fetch orders'], ['transform', 'Transform order'], ['save', 'Save step data']]) await expect(canvas.locator(`[data-node-id="${id}"]`)).toContainText(label);
    await expect(canvas.locator('path[data-edge-id]')).toHaveCount(4);
    await page.screenshot({ path: testInfo.outputPath('playground.png'), fullPage: true });
    // The playground pins its theme on the root element, so the dark capture uses its own theme switch.
    await page.locator('#theme').selectOption('dark');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.screenshot({ path: testInfo.outputPath('playground-dark.png'), fullPage: true });
    expect(errors).toEqual([]);
  } finally {
    await server.close();
  }
});
