import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const created = [];
process.on('exit', () => created.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

/** Writes `{ 'relative/path': string | object }` under a fresh temporary directory and returns it. */
export function tree(files) {
  const root = mkdtempSync(join(tmpdir(), 'graphkit-script-spec-'));
  created.push(root);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), typeof content === 'string' ? content : `${JSON.stringify(content, null, 2)}\n`);
  }
  return root;
}

export const BEEHEXA = 'https://www.beehexa.com/';

/** A packed-style manifest that passes every payload check. */
export function packedManifest(name, version, extra = {}) {
  return {
    name,
    version,
    license: 'SEE LICENSE IN LICENSE',
    author: { name: 'Beehexa Corp', url: BEEHEXA },
    homepage: BEEHEXA,
    bugs: { url: BEEHEXA },
    repository: { type: 'git', url: BEEHEXA },
    type: 'module',
    main: './dist/index.js',
    types: './dist/index.d.ts',
    exports: { '.': { types: './dist/index.d.ts', default: './dist/index.js' }, './package.json': './package.json' },
    publishConfig: { access: 'public', provenance: false },
    ...extra,
  };
}
