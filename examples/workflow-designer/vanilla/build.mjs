import { build } from 'esbuild';
import { mkdir, copyFile } from 'node:fs/promises';
const mode = 'vanilla';
await build({ entryPoints: [mode + '/main.js'], bundle: true, format: 'esm', platform: 'browser', target: 'es2022', outdir: mode + '/dist', define: { 'process.env.NODE_ENV': '"production"' } });
await mkdir(mode + '/dist', { recursive: true });
for (const name of ['designer.yaml', 'workflow-design.json']) await copyFile('shared/' + name, mode + '/dist/' + name);
