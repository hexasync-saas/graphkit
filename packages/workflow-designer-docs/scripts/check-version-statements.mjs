import { readFile, readdir } from 'node:fs/promises';
import { consumerDocumentationBundle, canonicalGuidelines } from '../dist/index.js';
import { assertConsumerProductVersionStatements } from '../dist/consumerDocumentation.js';

// The same assertion guards normal assembly, the build and the release check.
const documents = process.argv[2]
  ? JSON.parse(await readFile(process.argv[2], 'utf8'))
  : [...consumerDocumentationBundle, { id: 'canonical-guidelines', content: canonicalGuidelines.content }];
if (!process.argv[2]) {
  const packages = new URL('../../', import.meta.url);
  for (const directory of await readdir(packages)) {
    if (!directory.startsWith('workflow-designer-')) continue;
    documents.push({ id: `${directory}/README.md`, content: await readFile(new URL(`${directory}/README.md`, packages), 'utf8') });
  }
}
assertConsumerProductVersionStatements(documents);
console.log(`Product cohort identity checked in ${documents.length} documentation surfaces.`);
