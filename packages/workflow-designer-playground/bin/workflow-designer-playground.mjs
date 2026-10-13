#!/usr/bin/env node
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';

const usage = 'Usage: workflow-designer-playground [--port 0..65535] [--no-open]';
const assets = new Map([
  ['/', ['application.html', 'text/html; charset=utf-8']],
  ['/application.html', ['application.html', 'text/html; charset=utf-8']],
  ['/application.js', ['application.js', 'text/javascript; charset=utf-8']],
  ['/application.css', ['application.css', 'text/css; charset=utf-8']],
]);

async function main() {
  let port = 0, open = true;
  const args = process.argv.slice(2);
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === '--no-open') open = false;
    else if (args[index] === '--port' && /^\d+$/u.test(args[index + 1] ?? '')) {
      port = Number(args[++index]);
      if (!Number.isInteger(port) || port > 65535) throw new Error(usage);
    } else if (args[index] === '--help') { console.log(usage); return; }
    else throw new Error(usage);
  }
  // Read once before listening: a missing shipped asset is a startup failure, not a broken browser page.
  const contents = new Map();
  for (const [path, [file, type]] of assets) {
    contents.set(path, { bytes: await readFile(new URL(`../dist/${file}`, import.meta.url)), type });
  }
  const server = createServer((request, response) => {
    // An explicit Host allowlist also prevents DNS rebinding to this loopback-only tool.
    if (request.headers.host !== `127.0.0.1:${server.address().port}`) {
      response.writeHead(403).end('Forbidden'); return;
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end('Method not allowed'); return;
    }
    const asset = contents.get(request.url?.split('?')[0]);
    if (!asset) { response.writeHead(404).end('Not found'); return; }
    response.writeHead(200, {
      'Content-Type': asset.type,
      'Content-Length': asset.bytes.length,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'self'; connect-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    });
    response.end(request.method === 'HEAD' ? undefined : asset.bytes);
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
  const url = `http://127.0.0.1:${server.address().port}/`;
  console.log(`Workflow Designer Playground: ${url}`);
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
  if (open) {
    const command = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'rundll32' : 'xdg-open';
    const commandArgs = process.platform === 'win32' ? ['url.dll,FileProtocolHandler', url] : [url];
    const opener = spawn(command, commandArgs, { stdio: 'ignore' });
    const explain = () => console.error(`Could not open the default browser. Open ${url} manually.`);
    opener.once('error', explain);
    opener.once('exit', code => { if (code !== 0) explain(); });
  }
}
main().catch(cause => { console.error(cause instanceof Error ? cause.message : String(cause)); process.exitCode = 1; });
