import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { buildReadme } from '../build-readme.mjs';

function fixture(pages) {
  const docs = join(mkdtempSync(join(tmpdir(), 'build-readme-')), 'docs');
  mkdirSync(docs);
  for (const [name, content] of Object.entries(pages)) writeFileSync(join(docs, name), content);
  writeFileSync(join(docs, 'readme.json'), JSON.stringify({
    indexTitle: 'Docs',
    head: 'overview.md',
    start: ['tutorial.md'],
    layers: [{ layer: 'features', title: 'Features layer', purpose: 'One capability per page.', pages: ['layout.md', 'export.md'] }],
    tail: 'about.md',
  }));
  return join(docs, 'readme.json');
}

const pages = {
  'overview.md': '# @scope/pkg\n\nDraw graphs.\n\n## Install\n\nRun it.\n',
  'tutorial.md': '# Tutorial\n\nBuild one canvas.\n\nThen read [Export](export.md) and [its options](export.md#options).\n',
  'layout.md': '# Layout\n\nArrange nodes.\n\n| Item | Detail |\n| --- | --- |\n| Bounded context | [Layout](tutorial.md) |\n\n## Guides\n\n## Options\n',
  'export.md': '# Export\n\nSave a PNG.\n\n## Guides\n\nSee [options](#options).\n\n## Options\n\n```mermaid\nsequenceDiagram\n  participant A as App\n  A->>A: Export\n```\n',
  'about.md': '# About\n\n## Licence\n\nMIT.\n',
};

test('pages land under their FSD layer with shifted headings and a contents table', () => {
  const { readme } = buildReadme(fixture(pages));
  assert.match(readme, /^# Features layer$/m);
  assert.match(readme, /^## Layout$/m);
  assert.match(readme, /^### Guides$/m);
  assert.match(readme, /^# About$/m);
  assert.match(readme, /\| \[Export\]\(#export\) \| Save a PNG\. \| +\|/);
  assert.ok(readme.indexOf('## Layout') < readme.indexOf('## Export'));
});

test('links between pages become the anchors GitHub gives repeated headings', () => {
  const { readme } = buildReadme(fixture(pages));
  // Layout's "Options" comes first, so Export's "Options" is #options-1 in the README.
  assert.match(readme, /\[its options\]\(#options-1\)/);
  assert.match(readme, /See \[options\]\(#options-1\)/);
  assert.match(readme, /\[Export\]\(#export\)/);
});

test('Mermaid diagrams become tables because npm does not render Mermaid', () => {
  const { readme } = buildReadme(fixture(pages));
  assert.doesNotMatch(readme, /```mermaid/);
  assert.match(readme, /\| 1 \| App \| App \| Export \|/);
});

test('a link to a page outside the documentation set is refused', () => {
  assert.throws(() => buildReadme(fixture({ ...pages, 'tutorial.md': '# Tutorial\n\nSee [migration](../MIGRATION.md).\n' })), /leaves the documentation set/);
});

test('a diagram marked omit-diagram is left out because its table already follows', () => {
  const marked = { ...pages, 'layout.md': pages['layout.md'] + '\n<!-- readme: omit-diagram -->\n```mermaid\nflowchart LR\n  A[Host] --> B[Canvas]\n```\n\n| From | To |\n| --- | --- |\n| Host | Canvas |\n' };
  const { readme } = buildReadme(fixture(marked));
  assert.doesNotMatch(readme, /Condition or data/);
  assert.match(readme, /\| Host \| Canvas \|/);
});

test('a binding README links to the generated README on npm, and a stale npm anchor is reported', async () => {
  const { rewriteBinding } = await import('../build-readme.mjs');
  const { anchors, pageAnchors } = buildReadme(fixture(pages));
  const options = { packageDir: 'pkg', npmName: '@scope/pkg', anchors, docsFiles: pageAnchors, siblings: { 'pkg.react': '@scope/pkg.react' } };
  const { content, problems } = rewriteBinding('[Options](../pkg/docs/export.md#options) [React](../pkg.react/README.md)', options);
  assert.equal(content, '[Options](https://www.npmjs.com/package/@scope/pkg#options-1) [React](https://www.npmjs.com/package/@scope/pkg.react)');
  assert.deepEqual(problems, []);
  assert.equal(rewriteBinding('[Gone](https://www.npmjs.com/package/@scope/pkg#gone)', options).problems.length, 1);
});
