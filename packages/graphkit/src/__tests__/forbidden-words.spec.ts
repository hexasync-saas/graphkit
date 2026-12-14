// @vitest-environment node
// graphkit is a general-purpose library: the shipped source and styles carry no product or business
// vocabulary, no editor-host API and none of the retired prefixes. A host supplies its own names,
// tones and renderers (MIGRATION.md lists every renamed public name).
import { readdirSync, readFileSync, type Dirent } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
/** Every published package of the repository (AD-2): the core and its framework bindings. */
const packagesRoot = resolve(packageRoot, '..');
const packageDirs = readdirSync(packagesRoot, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => join(packagesRoot, entry.name));

/** Business words, matched as whole words after splitting camelCase, kebab-case and snake_case. */
const FORBIDDEN_WORDS = new Set(['task', 'tasks', 'puller', 'pullers', 'pusher', 'pushers', 'webhook', 'webhooks', 'connector', 'connectors', 'hexasync', 'vscode', 'profile', 'profiles']);
/** Joined forms that word splitting would separate. */
const FORBIDDEN_JOINED = ['pushstep', 'hexasync', 'vscode'];
/** Literal prefixes and names that must not appear at all. */
const FORBIDDEN_LITERALS = ['--bh-flow-category-', '--wf-', '--workflow-', 'hexasync-workflow-', 'acquireVsCodeApi', 'data-connector-', 'VS Code'];
/** Retired built-in tone names: a host supplies them through `tones`. */
const RETIRED_TONES = ['crimson', 'teal', 'magenta', 'purple'];
/** Platform names that contain a forbidden word but carry no business meaning. */
const ALLOWED_TOKENS = new Set(['queueMicrotask', 'microtask', 'microtasks']);

const words = (token: string): string[] => token
  .split(/[^A-Za-z0-9]+/)
  .flatMap(part => part.split(/(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/))
  .filter(Boolean)
  .map(word => word.toLowerCase());

/** Every forbidden use in one text, as `word` or `literal` findings. */
function findForbidden(text: string): string[] {
  const found: string[] = [];
  for (const literal of FORBIDDEN_LITERALS) if (text.includes(literal)) found.push(literal);
  for (const token of text.match(/[A-Za-z][A-Za-z0-9_-]*/g) ?? []) {
    if (ALLOWED_TOKENS.has(token)) continue;
    const lower = token.toLowerCase();
    for (const joined of FORBIDDEN_JOINED) if (lower.replace(/[-_]/g, '').includes(joined)) found.push(token);
    for (const word of words(token)) if (FORBIDDEN_WORDS.has(word)) found.push(token);
    for (const word of words(token)) if (RETIRED_TONES.includes(word)) found.push(token);
  }
  return [...new Set(found)];
}

const shippedFiles = (dir: string, extensions: readonly string[]): string[] => {
  let entries: Dirent[];
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  return entries.flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : shippedFiles(path, extensions);
    if (/\.(spec|test)\.tsx?$/.test(entry.name)) return [];
    return extensions.some(extension => entry.name.endsWith(extension)) ? [path] : [];
  });
};

describe('forbidden vocabulary', () => {
  it('detects each forbidden form, so the sweep below cannot pass vacuously', () => {
    expect(findForbidden('dataset.connectorRole')).toContain('connectorRole');
    expect(findForbidden('const TaskFlow = 1')).toContain('TaskFlow');
    expect(findForbidden("tone: 'pushStep'")).toContain('pushStep');
    expect(findForbidden('createVsCodeHostBridge')).toContain('createVsCodeHostBridge');
    expect(findForbidden('.hexasync-workflow-canvas {}')).toContain('hexasync-workflow-');
    expect(findForbidden('color: var(--wf-chrome-bg)')).toContain('--wf-');
    expect(findForbidden('var(--bh-flow-category-task-border)')).toContain('--bh-flow-category-');
    expect(findForbidden("tone: 'teal'")).toContain('teal');
    expect(findForbidden('profile_pusher webhookId')).toEqual(expect.arrayContaining(['profile_pusher', 'webhookId']));
    expect(findForbidden('queueMicrotask(() => invalidateAll())')).toEqual([]);
  });

  it('finds none in the shipped source and styles of every package', () => {
    const files = packageDirs.flatMap(dir => [...shippedFiles(join(dir, 'src'), ['.ts', '.tsx', '.vue']), ...shippedFiles(join(dir, 'styles'), ['.css'])]);
    expect(files.length).toBeGreaterThan(150);
    expect(files.some(file => file.endsWith('canvas.ts'))).toBe(true);
    expect(files.some(file => file.endsWith('theme.css'))).toBe(true);
    // The bindings are swept too, so a binding cannot carry the vocabulary the core keeps out.
    for (const binding of ['graphkit.vue', 'graphkit.react']) expect(files.some(file => relative(packagesRoot, file).startsWith(`${binding}/src/`))).toBe(true);
    expect(files.some(file => file.endsWith('.tsx'))).toBe(true);
    const offenders = files.flatMap(file => findForbidden(readFileSync(file, 'utf8')).map(word => `${relative(packagesRoot, file)}: ${word}`));
    expect(offenders).toEqual([]);
  });
});
