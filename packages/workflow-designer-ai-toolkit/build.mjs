import { build } from 'esbuild';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { generateSkills, generateManifests } from './src/content.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
await mkdir(join(root, 'dist'), { recursive: true });
await build({
  entryPoints: [join(root, 'src/cli/bin.ts')], outfile: join(root, 'dist/cli.js'),
  bundle: true, platform: 'node', format: 'esm', target: 'node20', legalComments: 'eof',
  banner: { js: "import { createRequire as __toolkitRequire } from 'node:module'; const require = __toolkitRequire(import.meta.url);" },
});
await chmod(join(root, 'dist/cli.js'), 0o755);
const docs = await import(pathToFileURL(join(root, '../workflow-designer-docs/dist/index.js')).href);
await generateSkills(root, docs);
await generateManifests(root, manifest.version);
const files = docs.consumerDocumentationBundle.map(doc => ({ id: doc.id, uri: doc.uri, sha256: createHash('sha256').update(doc.content).digest('hex') }));
await writeFile(join(root, 'dist/knowledge-sources.json'), JSON.stringify(files, null, 2) + '\n');
console.log(`[workflow-designer-ai-toolkit] Built independent CLI, canonical skills, and client plugins (${files.length} source documents).`);
