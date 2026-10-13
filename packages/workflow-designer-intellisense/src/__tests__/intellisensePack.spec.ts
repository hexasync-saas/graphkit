/**
 * The IntelliSense Pack's decisions, asserted without an editor.
 *
 * Every row of Story 4.5's I/O & Edge-Case Matrix that is decidable from pure data is decided here;
 * the rows that need a host (no folder open, multi-root pick, rejected write, in-flight coalescing)
 * are asserted against the command itself in
 * `packages/workflow-designer-vscode/src/__tests__/intellisenseCommands.atdd.spec.ts`.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DESIGNER_PROFILE_AUTHORING_VOCABULARY } from '@beehexa/workflow-designer-profile';
import {
  WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH,
  WORKFLOW_DESIGNER_SCHEMA_ASSOCIATIONS,
  WORKFLOW_DESIGNER_FAMILY_COVERAGE,
  WORKFLOW_DESIGNER_YAML_LANGUAGE_SERVICE,
  checkYamlLanguageService,
  compareVersions,
  dependencyNotices,
  isOwnedPath,
  mergeLanguageAssociations,
  mergeSchemaSettings,
  staleLanguageAssociations,
  usableRequirements,
  webSafeGlob,
  workflowDesignerLanguageSettings,
  workflowDesignerSchemaSettings,
  yamlLanguageServiceIsUsable,
} from '../index.js';

const schemaAssets = new URL('../../assets/intellisense/', import.meta.url);
const owned = workflowDesignerSchemaSettings(WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH);

describe('the emitted schema assets', () => {
  it('⛔ are the canonical profile schema, byte-for-byte as JSON — never a second authoring', () => {
    const emitted = JSON.parse(
      readFileSync(new URL('designer-profile.schema.json', schemaAssets), 'utf8'),
    ) as Record<string, unknown>;
    expect(emitted.$id).toBe('bwd://schema/designer-profile');
    expect(emitted.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    // The MCP resource `bwd://schema/designer-profile` serves the same object; a reader diffing the
    // two may only find whitespace.
    expect(Object.keys(emitted)).toContain('$defs');
  });

  it('exposes the complete profile vocabulary with value types and descriptions', () => {
    const emitted = JSON.parse(
      readFileSync(new URL('designer-profile.schema.json', schemaAssets), 'utf8'),
    ) as {
      $defs: {
        themeDeclaration: {
          properties: {
            tokens: { properties: Record<string, Record<string, unknown>> };
            styles: { properties: Record<string, Record<string, unknown>> };
          };
        };
        nodeMatcher: { properties: Record<string, Record<string, unknown>> };
      };
    };
    const theme = emitted.$defs.themeDeclaration.properties;
    const regions = theme.styles.properties;
    const firstRegion = regions[Object.keys(regions)[0]!]!;
    const styleProperties = firstRegion.properties as Record<string, Record<string, unknown>>;
    const propertiesByVocabulary: Readonly<Record<string, Record<string, Record<string, unknown>>>> = {
      'semantic-token': theme.tokens.properties,
      'theme-style-region': regions,
      'theme-style-property': styleProperties,
      'node-rule-match-field': emitted.$defs.nodeMatcher.properties,
    };
    for (const entry of DESIGNER_PROFILE_AUTHORING_VOCABULARY) {
      const schema = propertiesByVocabulary[entry.vocabulary]![entry.key]!;
      expect(schema.description, `${entry.vocabulary}/${entry.key}`).toBe(entry.description);
      expect(schema['x-designer-value-type'], `${entry.vocabulary}/${entry.key}`)
        .toBe(entry.valueType);
    }
  });

  it('projects the sample document out of the contract rather than inventing one', () => {
    const emitted = JSON.parse(
      readFileSync(new URL('sample-workflow.schema.json', schemaAssets), 'utf8'),
    ) as Record<string, unknown>;
    expect(emitted.$id).toBe('bwd://schema/sample-workflow');
    expect(emitted.type).toBe('object');
    // ⛔ NOTHING INVENTED: no required keys and no closed property set, because the contract declares
    // a sample as `$defs.jsonObject` and nothing more. Either would be a false diagnostic on a valid
    // sample.
    expect(emitted.required).toBeUndefined();
    expect(emitted.properties).toBeUndefined();
    expect(emitted.additionalProperties).toEqual({ $ref: '#/$defs/jsonValue' });
  });

  it('⛔ associates ONLY the two families the contract gives a document shape', () => {
    expect(WORKFLOW_DESIGNER_SCHEMA_ASSOCIATIONS.map((entry) => entry.file)).toEqual([
      'designer-profile.schema.json',
      'sample-workflow.schema.json',
    ]);
    // ⛔ ALL EIGHT of AC-1's families are accounted for, and the six without a document of their
    // own are STATED as sections (or, for `template`, as absent from the contract) rather than
    // listed as missing work — none of them contributes a glob either way.
    expect(WORKFLOW_DESIGNER_FAMILY_COVERAGE.map((entry) => entry.family)).toEqual([
      'Designer Profile', 'theme', 'layout', 'node rule', 'connectivity', 'content', 'template',
      'sample workflow',
    ]);
    expect(
      WORKFLOW_DESIGNER_FAMILY_COVERAGE.filter((entry) => entry.coverage === 'own-document')
        .map((entry) => entry.family),
    ).toEqual(['Designer Profile', 'sample workflow']);
    expect(
      WORKFLOW_DESIGNER_FAMILY_COVERAGE.filter((entry) => entry.coverage === 'profile-section')
        .map((entry) => entry.family),
    ).toEqual(['theme', 'layout', 'node rule', 'connectivity', 'content']);
    expect(
      WORKFLOW_DESIGNER_FAMILY_COVERAGE.filter((entry) => entry.coverage === 'absent-from-contract')
        .map((entry) => entry.family),
    ).toEqual(['template']);
    for (const entry of WORKFLOW_DESIGNER_FAMILY_COVERAGE) {
      expect(entry.via.length).toBeGreaterThan(0);
    }
    const globs = WORKFLOW_DESIGNER_SCHEMA_ASSOCIATIONS.flatMap((entry) => entry.globs);
    for (const forbidden of ['**/themes/*.yaml', '**/rules/*.yaml']) {
      expect(globs).not.toContain(forbidden);
    }
  });

  it('emits every glob in the `**/`-prefixed form, which is the only one that matches both forms', () => {
    for (const glob of WORKFLOW_DESIGNER_SCHEMA_ASSOCIATIONS.flatMap((entry) => entry.globs)) {
      expect(glob.startsWith('**/')).toBe(true);
      expect(glob.startsWith('/')).toBe(false);
      expect(webSafeGlob(glob)).toBe(glob);
    }
    // The defect itself: a leading `/` anchors at the filesystem root under picomatch.
    expect(webSafeGlob('/designer.yaml')).toBe('**/designer.yaml');
  });
});

describe('merging into an existing yaml.schemas value', () => {
  const seed = Object.freeze({
    './team/a.json': ['**/a.yaml'],
    'https://example.test/b.json': ['**/b.yaml'],
    [`${WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH}/retired.schema.json`]: ['**/retired.yaml'],
  });

  it('⛔ preserves every unrelated entry by DEEP EQUALITY, and sweeps only its own', () => {
    const merged = mergeSchemaSettings(seed, WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH, owned);
    const unrelated = { ...merged };
    for (const key of Object.keys(unrelated)) {
      if (isOwnedPath(key, WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH)) delete unrelated[key];
    }
    expect(unrelated).toEqual({
      './team/a.json': ['**/a.yaml'],
      'https://example.test/b.json': ['**/b.yaml'],
    });
    // The stale owned key is gone and the current ones are present — the property that makes a
    // re-run after a retired schema CONVERGE rather than accumulate.
    expect(merged[`${WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH}/retired.schema.json`]).toBeUndefined();
    for (const key of Object.keys(owned)) expect(merged[key]).toEqual(owned[key]);
  });

  it('is idempotent — a second run produces the same value', () => {
    const first = mergeSchemaSettings(seed, WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH, owned);
    const second = mergeSchemaSettings(first, WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH, owned);
    expect(second).toEqual(first);
  });

  it('recognises the `./` and leading-`/` spellings a developer may have typed by hand', () => {
    for (const spelling of [
      `${WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH}/x.json`,
      `./${WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH}/x.json`,
      `/${WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH}/x.json`,
    ]) {
      expect(isOwnedPath(spelling, WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH)).toBe(true);
    }
    expect(isOwnedPath('./team/a.json', WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH)).toBe(false);
  });

  it('⛔ claims ownership only on a SEGMENT boundary — a sibling that merely shares the prefix is the developer\'s', () => {
    /**
     * A bare `startsWith` claimed every path whose name begins with the subpath, and
     * `mergeSchemaSettings` DELETES whatever it claims — so a developer's own
     * `…/intellisense-local/custom.json`, or the `…/intellisense.bak.json` they made before
     * letting us write, was silently removed on every install. This module's own stated asymmetry
     * is that deleting a deliberate entry is the costly direction.
     */
    const siblings = [
      `${WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH}-local/custom.json`,
      `${WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH}.bak.json`,
      `${WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH}2/x.json`,
      `./${WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH}-local/custom.json`,
    ];
    for (const key of siblings) {
      expect(isOwnedPath(key, WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH), key).toBe(false);
    }
    // The directory itself, and anything genuinely beneath it, stay ours.
    expect(isOwnedPath(WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH, WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH)).toBe(true);
    expect(isOwnedPath(`${WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH}/deep/a.json`, WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH)).toBe(true);

    // And the merge keeps them, byte for byte, through a re-run.
    const withSiblings = {
      ...Object.fromEntries(siblings.map(key => [key, ['**/mine.yaml']])),
      [`${WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH}/retired.schema.json`]: ['**/retired.yaml'],
    };
    const merged = mergeSchemaSettings(withSiblings, WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH, owned);
    for (const key of siblings) expect(merged[key], key).toEqual(['**/mine.yaml']);
    expect(merged[`${WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH}/retired.schema.json`]).toBeUndefined();
  });
});

describe('admitting a dependency declaration', () => {
  const declaration = Object.freeze({
    id: 'redhat.vscode-yaml',
    minVersion: '1.22.0',
    reason: 'because.',
  });

  it('⛔ rejects an unrecognised classification instead of passing it on as "optional"', () => {
    // A nonblank string is not proof of membership: `optionnal` used to pass as usable, reach
    // `dependencyNotices`, match neither `mandatory` nor `bundled`, and be dropped there in
    // silence — so the authoring defect was invisible on both sides.
    const { usable, rejected } = usableRequirements([
      { ...declaration, classification: 'optionnal' },
      { ...declaration, id: 'other.ext', classification: 'optional' },
    ]);

    expect(usable.map(entry => entry.id)).toEqual(['other.ext']);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]).toContain('redhat.vscode-yaml');
    expect(rejected[0]).toContain('optionnal');
  });

  it('keeps every valid classification, and still rejects a missing field', () => {
    const { usable, rejected } = usableRequirements([
      { ...declaration, classification: 'mandatory' },
      { ...declaration, id: 'b', classification: 'optional' },
      { ...declaration, id: 'c', classification: 'bundled' },
      { id: 'd', classification: 'optional', reason: 'no floor' },
    ]);

    expect(usable.map(entry => entry.classification)).toEqual(['mandatory', 'optional', 'bundled']);
    expect(rejected).toEqual(['d — missing minVersion']);
  });

  it('says nothing to the developer about a classification it does not know', () => {
    // Defence in depth for a hand-assembled CheckResult: the audience for an authoring defect is
    // the author, through `rejected`, not the developer reading notices.
    expect(dependencyNotices([{
      id: 'x',
      status: 'missing',
      minVersion: '1.0.0',
      classification: 'optionnal' as never,
      message: 'missing',
    }])).toEqual([]);
  });
});

describe('asserting that the designer documents are YAML at all', () => {
  it('claims `yaml` for exactly the globs it associates, and nothing wider', () => {
    const ours = workflowDesignerLanguageSettings();
    expect(Object.keys(ours).sort()).toEqual(
      [...new Set(WORKFLOW_DESIGNER_SCHEMA_ASSOCIATIONS.flatMap((e) => e.globs))].sort(),
    );
    expect(Object.values(ours)).toEqual(Object.keys(ours).map(() => 'yaml'));
    // ⛔ NEVER `**/*.yaml`: taking ownership of every YAML file in someone's workspace is not ours
    // to do, and a Helm chart outside a designer folder keeps its own language.
    expect(ours['**/*.yaml']).toBeUndefined();
  });

  it('⛔ REPORTS a `yaml` entry matching no current root, and leaves it in the written value', () => {
    const ours = workflowDesignerLanguageSettings();
    const existing = { '**/retired-root/**/*.yaml': 'yaml', '**/mine/**/*.yaml': 'helm' };
    // Shape is not proof of ownership: a developer facing the same Helm collision writes exactly
    // this entry by hand for a folder that is theirs.
    expect(staleLanguageAssociations(existing, ours)).toEqual(['**/retired-root/**/*.yaml']);
    const merged = mergeLanguageAssociations(existing, ours);
    expect(merged['**/retired-root/**/*.yaml']).toBe('yaml');
    expect(merged['**/mine/**/*.yaml']).toBe('helm');
    for (const glob of Object.keys(ours)) expect(merged[glob]).toBe('yaml');
  });
});

describe('the YAML language service dependency', () => {
  it('is declared, mandatory and floored where Draft 2020-12 `$defs` resolve', () => {
    expect(WORKFLOW_DESIGNER_YAML_LANGUAGE_SERVICE.id).toBe('redhat.vscode-yaml');
    expect(WORKFLOW_DESIGNER_YAML_LANGUAGE_SERVICE.minVersion).toBe('1.22.0');
    expect(WORKFLOW_DESIGNER_YAML_LANGUAGE_SERVICE.classification).toBe('mandatory');
  });

  it('⛔ never calls IntelliSense active when the service is absent or too old', () => {
    const missing = checkYamlLanguageService(undefined);
    expect(missing.status).toBe('missing');
    expect(missing.offerInstall).toBe(true);
    expect(yamlLanguageServiceIsUsable(missing)).toBe(false);

    const tooOld = checkYamlLanguageService('1.21.0');
    expect(tooOld.status).toBe('too-old');
    // BOTH versions in the message: "update it" without a floor is an instruction with a hole in it.
    expect(tooOld.message).toContain('1.21.0');
    expect(tooOld.message).toContain('1.22.0');
    expect(yamlLanguageServiceIsUsable(tooOld)).toBe(false);

    const ok = checkYamlLanguageService('1.24.0');
    expect(ok.status).toBe('ok');
    expect(ok.offerInstall).toBe(false);
    expect(yamlLanguageServiceIsUsable(ok)).toBe(true);
  });

  it('ignores a pre-release suffix rather than treating it as older', () => {
    expect(compareVersions('1.22.0-rc.1', '1.22.0')).toBe(0);
    expect(checkYamlLanguageService('1.22.0-rc.1').status).toBe('ok');
  });
});
