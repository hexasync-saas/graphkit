import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkMarkdown } from '../check-docs.mjs';

const rules = (markdown) => checkMarkdown('/virtual/page.md', markdown).map((problem) => problem.rule);

test('a page that follows the standard has no problems', () => {
  const page = [
    '# Export',
    '',
    'Short summary. It has two sentences.',
    '',
    '## Guides',
    '',
    '1. Call the method.',
    '',
    '   ```ts',
    '   // main.ts',
    '   const png = await canvas.exportPng();',
    '   ```',
    '',
    '| Option | Description |',
    '| --- | --- |',
    '| `scale` | Pixel scale |',
    '',
    '[Guides](#guides)',
  ].join('\n');
  assert.deepEqual(rules(page), []);
});

test('a wall of prose is reported even when it is wrapped over many lines', () => {
  const sentence = 'Export keeps the original scroll offsets when both layouts match exactly.';
  const wrapped = Array.from({ length: 6 }, () => sentence).join('\n');
  assert.deepEqual(rules(`# Page\n\n${wrapped}\n`).sort(), ['paragraph-length', 'paragraph-sentences']);
});

test('code blocks need a language, a file comment, no declare and short lines', () => {
  assert.deepEqual(rules('# Page\n\n```\nnpm install\n```\n'), ['code-language']);
  assert.deepEqual(rules('# Page\n\n```ts\nconst a = 1;\n```\n'), ['code-file-comment']);
  assert.deepEqual(rules('# Page\n\n```ts\n// a.ts\ndeclare const canvas: unknown;\n```\n'), ['code-declare']);
  assert.deepEqual(rules(`# Page\n\n\`\`\`ts\n// a.ts\nconst x = '${'x'.repeat(90)}';\n\`\`\`\n`), ['code-line-length']);
});

test('a broken anchor and a skipped heading level are reported', () => {
  assert.deepEqual(rules('# Page\n\n### Deep\n\n[Missing](#nowhere)\n').sort(), ['heading-skip', 'link']);
});
