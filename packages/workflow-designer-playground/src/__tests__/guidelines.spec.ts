import { describe, expect, test } from 'vitest';
import { canonicalGuidelines } from '@beehexa/workflow-designer-docs';
import {
  CONTENT_SLOT_ORDER,
  DESIGNER_NODE_RULE_MATCH_FIELDS,
} from '@beehexa/workflow-designer-core';
import {
  PLAYGROUND_GUIDELINES,
  PLAYGROUND_WORKSPACE_DESTINATIONS,
} from '../index.js';

describe('playground Guidelines exposure', () => {
  test('publishes the exact immutable canonical projection through the existing package boundary', () => {
    expect(PLAYGROUND_GUIDELINES).toBe(canonicalGuidelines);
    expect(PLAYGROUND_GUIDELINES.topicDocuments.map(topic => topic.id)).toEqual([
      'onboarding',
      'playground',
      'import-export',
      'host-integration',
      'customization',
      'node-rules',
      'connectivity',
      'storage',
      'inline-content',
    ]);
    expect(Object.isFrozen(PLAYGROUND_GUIDELINES)).toBe(true);
    expect(Object.isFrozen(PLAYGROUND_GUIDELINES.topicDocuments)).toBe(true);
  });

  test('keeps documented destination and renderer values aligned with public playground contracts', () => {
    const topic = PLAYGROUND_GUIDELINES.topicDocuments.find(candidate => candidate.id === 'playground')!;
    const destination = topic.fields.find(field => field.path === '$.initialDestination')!;
    const renderer = topic.fields.find(field => field.path === '$.rendererMode')!;

    expect(destination.defaultValue).toBe('workbench');
    expect(destination.meaning).toContain('mountPlaygroundWorkspace');
    expect(destination.examples).toEqual(
      PLAYGROUND_WORKSPACE_DESTINATIONS.map(candidate => candidate.id),
    );
    expect(renderer.defaultValue).toBeNull();
    expect(renderer.meaning).toContain('createPlaygroundSession(...).activate(mode)');
    expect(renderer.examples).toEqual(['react', 'vue', 'vanilla', null]);
  });
  /**
   * ⛔ DRIFT GUARDS, not decoration.
   *
   * Each of these three claims was WRONG in `topicRecords.ts` and wrong for long enough to reach
   * the canonical Guidelines, the MCP knowledge base and the IntelliSense descriptions at once —
   * `leading`/`trailing`/`overlay` for slot keys that have never existed, and a canvas layout
   * `direction: 'left-to-right'` the only layout engine does not accept. They were wrong because
   * nothing compared the prose to the constant. These tests are that comparison; without them the
   * corrections are just today's spelling.
   */
  test('keeps the documented content slot keys identical to the published slot order', () => {
    const topic = PLAYGROUND_GUIDELINES.topicDocuments.find(candidate => candidate.id === 'inline-content')!;
    const slots = topic.fields.find(field => field.path === '$.content.<contentKey>.slots')!;

    for (const slot of CONTENT_SLOT_ORDER) expect(slots.meaning).toContain(slot);
    // The prose must deny the three names that never existed, rather than merely omit them —
    // omission is how `leading`/`trailing`/`overlay` survived as plausible-looking guidance.
    expect(slots.meaning).toContain('There is no leading, trailing or overlay slot');

    const structured = slots.examples.at(-1) as Readonly<Record<string, unknown>>;
    expect(Object.keys(structured).sort())
      .toEqual(CONTENT_SLOT_ORDER.filter(slot => slot !== 'full-content').slice().sort());

    // Every slot key named by any inline-content example must be a published slot.
    const published = new Set<string>(CONTENT_SLOT_ORDER);
    const registration = topic.fields.find(field => field.path === '$.content.<contentKey>')!;
    for (const example of registration.examples) {
      const slotRecord = (example as Readonly<Record<string, unknown>>).slots as
        Readonly<Record<string, unknown>>;
      for (const key of Object.keys(slotRecord)) expect(published.has(key)).toBe(true);
    }
  });

  test('publishes the type-resolution chain against the real matcher vocabulary', () => {
    const topic = PLAYGROUND_GUIDELINES.topicDocuments.find(candidate => candidate.id === 'node-rules')!;
    const chain = topic.fields.find(field => field.path === '$.typeResolutionChain')!;
    const declared = chain.defaultValue as Readonly<Record<string, readonly string[]>>;

    expect(declared.stepFields).toEqual(DESIGNER_NODE_RULE_MATCH_FIELDS);
    expect(declared.connectivitySelectorFields).toEqual(['sourceShapeId', 'targetShapeId']);
    expect(chain.meaning).toContain('NO fixed node-type or edge-type enum');
    for (const openString of ['shapeId', 'semanticRole', 'contentKey', 'styleKey', 'connectivityKey']) {
      expect(declared.authorDefinedStrings).toContain(openString);
    }
  });
});
