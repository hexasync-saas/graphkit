#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { nodeInstallPorts } from '../features/install/apply.js';
import { runCli } from './main.js';

// Bundled to dist/cli.js; the package root (skills/, package.json) is one level up.
const packageRoot = fileURLToPath(new URL('..', import.meta.url));
try {
  process.exitCode = await runCli(process.argv.slice(2), { ports: nodeInstallPorts(), packageRoot, write: text => process.stdout.write(text) });
} catch (error) {
  process.stderr.write(`workflow-designer-ai-toolkit: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
