import Ajv2020 from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import {
  DESIGNER_DIAGNOSTIC_CATALOG,
  DESIGNER_DIAGNOSTIC_PRESENTATION_ORDER,
  DESIGNER_PROFILE_JSON_SCHEMA,
  compileDesignerProfile,
  type DesignerDiagnosticTopicId,
} from '../index.js';

const validProfile = () => ({
  schemaVersion: 1,
  metadata: { id: 'schema-parity', name: 'Schema parity' },
  activeThemeId: 'brand',
  themes: {
    brand: {
      parentId: 'light',
      tokens: { 'node.radius': 8, 'node.background': '#ffffff' },
      styles: { node: { backgroundColor: '#ffffff', borderWidth: 1 } },
    },
  },
  fallbackContentKey: 'default-node',
  tokens: { product: { accent: '#2563eb' } },
  shapes: {
    default: {
      geometry: 'rectangle',
      sizing: { mode: 'fixed', width: 200, height: 80 },
      contentKey: 'default-node',
    },
    unknown: {
      geometry: 'rectangle',
      sizing: { mode: 'fixed', width: 200, height: 80 },
      contentKey: 'default-node',
    },
    card: {
      geometry: 'rectangle',
      sizing: { mode: 'fixed', width: 240, height: 96 },
      contentKey: 'default-node',
    },
  },
  nodeRules: [{
    id: 'task-card',
    enabled: true,
    priority: 10,
    matcher: { type: 'TASK' },
    result: { shapeId: 'card', contentKey: 'default-node' },
  }],
  connectivityRules: [{
    id: 'card-to-card',
    enabled: true,
    priority: 10,
    selector: { sourceShapeId: 'card', targetShapeId: 'card' },
    appearance: {
      color: '#2563eb',
      edge: { path: 'orthogonal', stroke: 'solid' },
      marker: { form: 'closed-triangle', placement: 'end' },
      sourceHandle: { form: 'circle' },
      targetHandle: { form: 'circle' },
    },
  }],
  canvas: { grid: { enabled: true } },
  sampleWorkflows: [{ id: 'sample' }],
});


const rejectsCompilation = (value: unknown): boolean => {
  try {
    compileDesignerProfile(value);
    return false;
  } catch {
    return true;
  }
};

describe('DESIGNER_PROFILE_JSON_SCHEMA', () => {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  const validate = ajv.compile(DESIGNER_PROFILE_JSON_SCHEMA);

  it('is the deeply immutable public schema and accepts a profile accepted by the compiler', () => {
    const profile = validProfile();
    expect(validate(profile), JSON.stringify(validate.errors)).toBe(true);
    expect(() => compileDesignerProfile(profile)).not.toThrow();
    expect(Object.isFrozen(DESIGNER_PROFILE_JSON_SCHEMA)).toBe(true);
    expect(Object.isFrozen(DESIGNER_PROFILE_JSON_SCHEMA.$defs)).toBe(true);
  });
  it('documents the runtime fontWeight domain without narrowing the structural schema', () => {
    for (const value of [1, 500, 1000, 'normal', 'bold', 'bolder', 'lighter']) {
      const profile = validProfile();
      (profile.themes.brand.styles.node as Record<string, unknown>).fontWeight = value;
      expect(validate(profile), `${value}: ${JSON.stringify(validate.errors)}`).toBe(true);
      expect(compileDesignerProfile(profile).themes.brand?.styles?.node?.fontWeight).toBe(value);
    }
    for (const value of [0, 1001, '500', 'heavy']) {
      const profile = validProfile();
      (profile.themes.brand.styles.node as Record<string, unknown>).fontWeight = value;
      expect(validate(profile), `${value}: ${JSON.stringify(validate.errors)}`).toBe(true);
      expect(() => compileDesignerProfile(profile), String(value)).toThrow();
    }
  });


  it.each([
    ['unknown root field', (profile: Record<string, unknown>) => { profile['unsafe'] = true; }],
    ['unknown metadata field', (profile: Record<string, unknown>) => {
      const metadata = profile['metadata'] as Record<string, unknown>;
      metadata['unsafe'] = true;
    }],
    ['unsupported shape geometry', (profile: Record<string, unknown>) => {
      const shapes = profile['shapes'] as Record<string, Record<string, unknown>>;
      shapes['card']!['geometry'] = 'octagon';
    }],
    ['unknown node result field', (profile: Record<string, unknown>) => {
      const rules = profile['nodeRules'] as Array<{ result: Record<string, unknown> }>;
      rules[0]!.result['unsafe'] = true;
    }],
    ['unsupported connectivity path', (profile: Record<string, unknown>) => {
      const rules = profile['connectivityRules'] as Array<{
        appearance: { edge: Record<string, unknown> };
      }>;
      rules[0]!.appearance.edge['path'] = 'unsafe';
    }],
  ])('rejects %s in both schema and compiler', (_label, mutate) => {
    const profile = structuredClone(validProfile()) as unknown as Record<string, unknown>;
    mutate(profile);
    expect(validate(profile)).toBe(false);
    expect(rejectsCompilation(profile)).toBe(true);
  });

  /**
   * ⛔ PARITY IN BOTH DIRECTIONS, WHICH THE FIVE CASES ABOVE DO NOT TEST.
   *
   * Those five are all "both reject". Two sources of truth describing one shape can diverge the other
   * way just as easily, and did: measured against ajv and `compileDesignerProfile` directly, the schema
   * REJECTED an unknown matcher field and a non-scalar matcher value that the compiler deliberately
   * admits as `invalidMatcher` warnings and that `exportDesignerProfileYaml` re-emits verbatim — so a
   * host that pre-validated an exported profile called a valid profile invalid. And it ACCEPTED an empty
   * matcher, an endpoint-less connectivity selector, and a fractional `priority`, each of which the
   * compiler throws on — so "schema says valid" was followed by a thrown
   * `DesignerProfileValidationError`. This table asserts the verdicts AGREE, whatever they are; a
   * one-sided change to either file now reddens here.
   *
   * Cross-reference checks are deliberately excluded: the schema's own docblock assigns
   * `activeThemeId` resolution and the required `shapes.default`/`shapes.unknown` entries to
   * `compileDesignerProfile`, and that carve-out is a documented contract, not a divergence.
   */
  it.each([
    ['an unknown matcher field', (profile: Record<string, unknown>) => {
      const rules = profile['nodeRules'] as Array<{ matcher: Record<string, unknown> }>;
      rules[0]!.matcher['colour'] = 'red';
    }],
    ['a non-scalar matcher value', (profile: Record<string, unknown>) => {
      const rules = profile['nodeRules'] as Array<{ matcher: Record<string, unknown> }>;
      rules[0]!.matcher['type'] = ['TASK'];
    }],
    ['an empty matcher', (profile: Record<string, unknown>) => {
      const rules = profile['nodeRules'] as Array<{ matcher: Record<string, unknown> }>;
      rules[0]!.matcher = {};
    }],
    ['an endpoint-less connectivity selector', (profile: Record<string, unknown>) => {
      const rules = profile['connectivityRules'] as Array<{ selector: Record<string, unknown> }>;
      rules[0]!.selector = {};
    }],
    ['a fractional node-rule priority', (profile: Record<string, unknown>) => {
      const rules = profile['nodeRules'] as Array<{ priority: number }>;
      rules[0]!.priority = 1.5;
    }],
    ['a fractional connectivity-rule priority', (profile: Record<string, unknown>) => {
      const rules = profile['connectivityRules'] as Array<{ priority: number }>;
      rules[0]!.priority = 2.5;
    }],
  ])('agrees with the compiler about %s', (_label, mutate) => {
    const profile = structuredClone(validProfile()) as unknown as Record<string, unknown>;
    mutate(profile);
    const schemaAccepts = validate(profile) as boolean;
    const compilerAccepts = !rejectsCompilation(profile);
    expect(
      { schemaAccepts, compilerAccepts },
      JSON.stringify(validate.errors),
    ).toEqual({ schemaAccepts: compilerAccepts, compilerAccepts });
  });
});

/**
 * ⛔ A REAL GATE OVER TWO INDEPENDENT LISTS.
 *
 * `DESIGNER_DIAGNOSTIC_CATALOG` (hand-written, in `workflow-designer-model`) declares which codes exist
 * and which documentation topic each belongs to. `DESIGNER_DIAGNOSTIC_PRESENTATION_ORDER` (hand-written,
 * in `designerProfile.ts`) declares the order `compareDesignerDiagnostics` presents them in, and ranks
 * anything missing from it at a flat `10_000` — so an omission is invisible until a user loses the
 * diagnostic that named their mistake to `maxDiagnostics` truncation. 39 codes were omitted that way.
 *
 * The one existing catalog test (`workflow-designer-docs`' `canonicalGuidelines.spec.ts`) compares the
 * catalog against `topic.relatedDiagnosticCodes`, which is COMPUTED FROM THE CATALOG — it cannot fail
 * for any catalog content. This compares the catalog against something that is not derived from it.
 */
describe('designer diagnostic presentation order', () => {
  const compilerTopics = new Set<DesignerDiagnosticTopicId>([
    'customization',
    'import-export',
    'node-rules',
    'connectivity',
    'inline-content',
  ]);

  it('ranks every catalogued designer-owned code the compiler pipeline can present', () => {
    // Model-owned codes (ROUTING_*, *_LAYOUT_*, EDGE_*) reach a designer diagnostic only inside the
    // DESIGNER_MODEL_DIAGNOSTIC envelope, which carries its own rank; the DESIGNER_ prefix is exactly
    // the set this module presents directly.
    const unranked = DESIGNER_DIAGNOSTIC_CATALOG
      .filter(entry => compilerTopics.has(entry.topicId) && entry.code.startsWith('DESIGNER_'))
      .map(entry => entry.code)
      .filter(code => DESIGNER_DIAGNOSTIC_PRESENTATION_ORDER[code] === undefined);
    expect(unranked).toEqual([]);
  });

  it('ranks no code the catalogue does not declare, and never ties two codes', () => {
    const declared = new Set<string>(DESIGNER_DIAGNOSTIC_CATALOG.map(entry => entry.code));
    const ranked = Object.keys(DESIGNER_DIAGNOSTIC_PRESENTATION_ORDER);
    expect(ranked.filter(code => !declared.has(code))).toEqual([]);
    const ranks = ranked.map(code => DESIGNER_DIAGNOSTIC_PRESENTATION_ORDER[code]);
    expect(new Set(ranks).size).toBe(ranks.length);
  });

  it('declares each catalogue code exactly once', () => {
    const codes: readonly string[] = DESIGNER_DIAGNOSTIC_CATALOG.map(entry => entry.code);
    expect(new Set(codes).size).toBe(codes.length);
  });
});
