import Ajv2020 from 'ajv/dist/2020.js';
import {
  DESIGNER_PROFILE_JSON_SCHEMA,
  prepareDesignerProfileYamlImport,
} from '@beehexa/workflow-designer-profile';
import { describe, expect, test } from 'vitest';
import {
  CANONICAL_PROFILE_EXAMPLE_IDS,
  canonicalDiagnosticCatalog,
  canonicalProfileExamples,
  canonicalTopicDocuments,
} from '../index.js';

/**
 * ⛔ THE FIRST THING IN THIS REPOSITORY THAT CHECKS AN EXAMPLE AGAINST THE PUBLISHED SCHEMA.
 *
 * Story 3.3 proved every canonical example `compileDesignerProfile`s and survives a YAML round trip,
 * which is a COMPILER claim. `bwd://schema/designer-profile` serves `DESIGNER_PROFILE_JSON_SCHEMA` to
 * AI clients as the authority on the document shape, and nothing compared the two — so a schema that
 * drifted from the compiler (a property added to one and not the other, a tightened `enum`, a changed
 * `required`) would have been invisible, and every example the Knowledge Base calls "validated" would
 * have been validated against the wrong thing.
 *
 * ⚠️ ajv is a **devDependency only**. `workflow-designer-docs` declares no `hexasync.host`, so
 * `scripts/check-web-bundle.mjs` scans the whole of its `src/` — a runtime ajv import here would be a
 * browser-bundle input. It enters through `__tests__/` and nowhere else.
 */
const ajv = new Ajv2020({ allErrors: true, strict: false });
const validate = ajv.compile(DESIGNER_PROFILE_JSON_SCHEMA);

const resolvePointer = (pointer: string): unknown => {
  if (!pointer.startsWith('/')) return undefined;
  let node: unknown = DESIGNER_PROFILE_JSON_SCHEMA;
  for (const rawSegment of pointer.slice(1).split('/')) {
    const segment = rawSegment.replaceAll('~1', '/').replaceAll('~0', '~');
    if (node === null || typeof node !== 'object') return undefined;
    node = (node as Record<string, unknown>)[segment];
  }
  return node;
};

const explain = (owner: string): string =>
  `${owner}: ${JSON.stringify(validate.errors, null, 2)}`;

describe('canonical profile examples validate against the published Designer Profile JSON Schema', () => {
  test.each([...CANONICAL_PROFILE_EXAMPLE_IDS])('%s', exampleId => {
    const example = canonicalProfileExamples.find(candidate => candidate.id === exampleId);
    // A new id without a definition fails here rather than silently publishing nine of ten.
    expect(example, `no canonical example is defined for id ${exampleId}`).toBeDefined();

    expect(validate(example!.source), explain(`${exampleId}.source`)).toBe(true);

    const imported = prepareDesignerProfileYamlImport(
      new TextEncoder().encode(example!.canonicalYaml),
    );
    expect(imported.ok, `${exampleId}.canonicalYaml must re-import clean`).toBe(true);
    expect(imported.diagnostics).toEqual([]);
    expect(validate(imported.preview!.profile), explain(`${exampleId}.canonicalYaml`)).toBe(true);

    expect(example!.schemaPaths.length).toBeGreaterThan(0);
    for (const pointer of example!.schemaPaths) {
      expect(resolvePointer(pointer), `${exampleId} schemaPath ${pointer}`).toBeDefined();
    }
  });

  test('every example carries catalog-backed diagnostics and resolvable topic links', () => {
    const catalogCodes = new Set(canonicalDiagnosticCatalog.map(entry => entry.code));
    const topicIds = new Set(canonicalTopicDocuments.map(topic => topic.id));
    ;
    for (const example of canonicalProfileExamples) {
      expect(example.relatedDiagnosticCodes.length, example.id).toBeGreaterThan(0);
      for (const code of example.relatedDiagnosticCodes) {
        expect(catalogCodes.has(code), `${example.id} -> ${code}`).toBe(true);
      }
      for (const topicId of [...example.topicIds, ...example.relatedTopicIds]) {
        expect(topicIds.has(topicId), `${example.id} -> ${topicId}`).toBe(true);
      }
      /**
       * ⛔ The two lists are DISJOINT, because consumers render them as one.
       *
       * The MCP recipe prompt concatenates `topicIds` and `relatedTopicIds` into a single
       * "Related topics" list, so a topic that was both a source of the example and a relation of
       * another source was printed twice in the body a client reads — true of four of the ten
       * canonical examples. Subtracting at the source is what keeps every consumer right instead
       * of asking each one to de-duplicate.
       */
      const overlap = example.relatedTopicIds.filter(topicId => example.topicIds.includes(topicId));
      expect(overlap, `${example.id} lists a source topic as a relation`).toEqual([]);
      const rendered = [...example.topicIds, ...example.relatedTopicIds];
      expect(new Set(rendered).size, `${example.id} rendered topic list`).toBe(rendered.length);
    }
  });
});
