import { readFileSync } from 'node:fs';
import { consumerDocumentationBundle } from '@beehexa/workflow-designer-docs';
import {
  DESIGNER_INTELLISENSE_LANGUAGE_SERVICE_UNAVAILABLE,
  DESIGNER_INTELLISENSE_WRITE_FAILED,
} from '../intellisenseCommandContracts.js';
import { describe, expect, test } from 'vitest';
import {
  WORKFLOW_DESIGNER_FAMILY_COVERAGE,
  WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH,
  WORKFLOW_DESIGNER_SCHEMA_ASSOCIATIONS,
  WORKFLOW_DESIGNER_YAML_LANGUAGE_SERVICE,
  checkYamlLanguageService,
  isOwnedPath,
  mergeLanguageAssociations,
  mergeSchemaSettings,
  workflowDesignerLanguageSettings,
  workflowDesignerSchemaSettings,
  yamlLanguageServiceIsUsable,
} from '@beehexa/workflow-designer-intellisense';

const chapter = consumerDocumentationBundle.find(({ id }) => id === 'vscode-intellisense-mcp');
if (chapter === undefined) throw new Error('The vscode-intellisense-mcp document is missing.');

const schemaAssets = new URL('../../../workflow-designer-intellisense/assets/intellisense/', import.meta.url);
const profileSchema = JSON.parse(
  readFileSync(new URL('designer-profile.schema.json', schemaAssets), 'utf8'),
) as {
  $schema: string;
  $id: string;
  description?: string;
  properties: Readonly<Record<string, { readonly $ref?: string }>>;
};
const sampleSchema = JSON.parse(
  readFileSync(new URL('sample-workflow.schema.json', schemaAssets), 'utf8'),
) as {
  $schema: string;
  $id: string;
  description?: string;
  required?: readonly string[];
  properties?: Readonly<Record<string, unknown>>;
};

const codeValues = (cell: string): readonly string[] =>
  [...cell.matchAll(/`([^`]+)`/g)].map(match => match[1]!);
const oneCodeValue = (cell: string): string => {
  const values = codeValues(cell);
  return values.length === 1 ? values[0]! : `invalid:${values.join(',')}`;
};
const table = (markdown: string, heading: string): readonly (readonly string[])[] => {
  const start = markdown.indexOf(`${heading}\n`);
  if (start < 0) return [];
  const lines = markdown.slice(start + heading.length + 1).split('\n');
  const first = lines.findIndex(line => line.startsWith('|'));
  if (first < 0) return [];
  const rows: string[][] = [];
  for (const line of lines.slice(first + 2)) {
    if (!line.startsWith('|')) break;
    rows.push(line.slice(1, -1).split('|').map(cell => cell.trim()));
  }
  return rows;
};
const equalRecords = (actual: unknown, expected: unknown): boolean =>
  JSON.stringify(actual) === JSON.stringify(expected);

type SchemaRecord = Readonly<{
  file: string;
  path: string;
  globs: readonly string[];
  draft: string;
  id: string;
}>;
const parseSchemaRecords = (markdown: string): readonly SchemaRecord[] =>
  table(markdown, '## IntelliSense schema associations').map(row => ({
    file: oneCodeValue(row[0] ?? ''),
    path: oneCodeValue(row[1] ?? ''),
    globs: codeValues(row[2] ?? ''),
    draft: oneCodeValue(row[3] ?? ''),
    id: oneCodeValue(row[4] ?? ''),
  }));
const expectedSchemaRecords: readonly SchemaRecord[] =
  WORKFLOW_DESIGNER_SCHEMA_ASSOCIATIONS.map(association => {
    const emitted = association.file === 'designer-profile.schema.json' ? profileSchema : sampleSchema;
    return {
      file: association.file,
      path: `${WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH}/${association.file}`,
      globs: association.globs,
      draft: emitted.$schema,
      id: emitted.$id,
    };
  });

type CoverageRecord = Readonly<{ family: string; coverage: string; via: string }>;
const parseCoverageRecords = (markdown: string): readonly CoverageRecord[] =>
  table(markdown, '## Eight-family schema coverage').map(row => ({
    family: row[0] ?? '',
    coverage: oneCodeValue(row[1] ?? ''),
    via: oneCodeValue(row[2] ?? ''),
  }));

type CapabilityRecord = Readonly<{
  family: string;
  location: string;
  completion: string;
  hover: string;
  diagnostics: string;
  ctrlSpace: string;
}>;
const parseCapabilityRecords = (markdown: string): readonly CapabilityRecord[] =>
  table(markdown, '## Per-family editor capabilities').map(row => ({
    family: row[0] ?? '',
    location: oneCodeValue(row[1] ?? ''),
    completion: oneCodeValue(row[2] ?? ''),
    hover: oneCodeValue(row[3] ?? ''),
    diagnostics: oneCodeValue(row[4] ?? ''),
    ctrlSpace: oneCodeValue(row[5] ?? ''),
  }));
const routeFromCoverage = (family: string): string => {
  const via = WORKFLOW_DESIGNER_FAMILY_COVERAGE.find(entry => entry.family === family)?.via ?? '';
  return via.match(/^([^ ,]+)/)?.[1] ?? '';
};
const profileGlob = WORKFLOW_DESIGNER_SCHEMA_ASSOCIATIONS.find(
  association => association.file === 'designer-profile.schema.json',
)?.globs[0];
const sampleGlobs = WORKFLOW_DESIGNER_SCHEMA_ASSOCIATIONS.find(
  association => association.file === 'sample-workflow.schema.json',
)?.globs;
if (profileGlob === undefined || sampleGlobs === undefined) {
  throw new Error('The two Workflow Designer schema associations are incomplete.');
}
const openLayout = profileSchema.properties.canvas?.$ref === '#/$defs/jsonObject';
const openSample = sampleSchema.properties === undefined && sampleSchema.required === undefined;
const expectedCapabilityRecords: readonly CapabilityRecord[] =
  WORKFLOW_DESIGNER_FAMILY_COVERAGE.map(entry => {
    if (entry.coverage === 'absent-from-contract') {
      return {
        family: entry.family,
        location: 'absent',
        completion: 'none',
        hover: 'none',
        diagnostics: 'none',
        ctrlSpace: 'none',
      };
    }
    const openObject = (entry.family === 'layout' && openLayout)
      || (entry.family === 'sample workflow' && openSample);
    const location = entry.family === 'Designer Profile'
      ? `association:${profileGlob}`
      : entry.family === 'sample workflow'
        ? `association:${sampleGlobs.join(',')}`
        : `profile-section:${routeFromCoverage(entry.family)}`;
    const completion = openObject
      ? 'open-object:few-or-no-named-fields'
      : entry.family === 'content' ? 'declared-field-only' : 'declared-fields';
    return {
      family: entry.family,
      location,
      completion,
      hover: profileSchema.description !== undefined && sampleSchema.description !== undefined
        ? 'schema-descriptions-only'
        : 'none',
      diagnostics: openObject ? 'schema-backed-open-object' : 'schema-backed',
      ctrlSpace: `vs-code-trigger+yaml-service${openObject ? ':few-or-no-named-fields' : ''}`,
    };
  });

const expectedSettingsRecords = [
  ['Physical schema directory in selected folder', WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH, WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH],
  ['`yaml.schemas` key prefix', WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH, `<selected-folder-name>/${WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH}`],
  ['Owned schema-key scope', 'Exact prefix or descendants only', 'Exact selected-folder-prefixed path or descendants only'],
  ['Stale-key removal and convergence', 'Scoped to the unprefixed owned path', "Scoped to the selected folder's prefixed owned path"],
  ['Association-glob scope', 'Unscoped; workspace-wide', 'Unscoped; workspace-wide'],
  ['Unrelated `yaml.schemas` values', 'Retained unchanged', 'Retained unchanged, including other folder prefixes'],
  ['`files.associations` merge', 'Retain unrelated entries; set current globs to `yaml`', 'Retain unrelated entries; set current globs to `yaml`'],
] as const;
const parseSettingsRecords = (markdown: string): readonly (readonly string[])[] =>
  table(markdown, '## IntelliSense settings ownership')
    .map(row => row.map(cell => {
      const values = codeValues(cell);
      return values.length === 1 && cell === `\`${values[0]}\`` ? values[0]! : cell;
    }));

const expectedStandaloneRecords = [
  ['theme', 'themes/*.yaml', 'none', 'none', 'none', 'none', 'none', 'designer.yaml#/properties/themes', 'none', 'possible'],
  ['node rule', 'rules/*.yaml', 'none', 'none', 'none', 'none', 'none', 'designer.yaml#/properties/nodeRules', 'none', 'possible'],
] as const;
const parseStandaloneRecords = (markdown: string): readonly (readonly string[])[] =>
  table(markdown, '## Why standalone theme and rule files get none')
    .map(row => row.map(cell => codeValues(cell).length === 1 ? codeValues(cell)[0]! : cell));

const expectedServiceRecords = [
  ['missing', 'rejected:unregistered-configuration', 'not-completed', 'inactive', DESIGNER_INTELLISENSE_WRITE_FAILED],
  ['present:<1.22.0', 'accepted', 'installed', 'inactive', DESIGNER_INTELLISENSE_LANGUAGE_SERVICE_UNAVAILABLE],
  ['present:>=1.22.0', 'accepted', 'installed', 'active', 'none'],
] as const;
const parseServiceRecords = (markdown: string): readonly (readonly string[])[] =>
  table(markdown, '## Installed versus active').map(row => row.map(oneCodeValue));

const expectedSemanticFacts = [
  ['schema-document-count', '2'],
  ['coverage-aggregate', '2/5/1'],
  ['template-support', 'absent'],
  ['sample-required-root-fields', 'none'],
  ['completion-richness', 'schema-shape-limited'],
  ['manual-trigger-owner', 'vscode'],
  ['schema-completion-provider', `${WORKFLOW_DESIGNER_YAML_LANGUAGE_SERVICE.id}>=${WORKFLOW_DESIGNER_YAML_LANGUAGE_SERVICE.minVersion}`],
  ['unrelated-yaml.schemas', 'retained'],
  ['standalone-generic-yaml-syntax', 'possible'],
  ['standalone-workflow-designer-schema-intelligence', 'absent'],
] as const;
const parseSemanticFacts = (markdown: string): readonly (readonly string[])[] =>
  table(markdown, '## IntelliSense semantic facts').map(row => row.map(oneCodeValue));

const validateSemanticRecords = (markdown: string): readonly string[] => {
  const errors: string[] = [];
  const checks = [
    ['schemas', parseSchemaRecords(markdown), expectedSchemaRecords],
    ['coverage', parseCoverageRecords(markdown), WORKFLOW_DESIGNER_FAMILY_COVERAGE],
    ['capabilities', parseCapabilityRecords(markdown), expectedCapabilityRecords],
    ['settings', parseSettingsRecords(markdown), expectedSettingsRecords],
    ['standalone', parseStandaloneRecords(markdown), expectedStandaloneRecords],
    ['service', parseServiceRecords(markdown), expectedServiceRecords],
    ['semantic-facts', parseSemanticFacts(markdown), expectedSemanticFacts],
  ] as const;
  for (const [name, actual, expected] of checks) {
    if (!equalRecords(actual, expected)) errors.push(name);
  }
  return errors;
};

describe('Story 6.22 IntelliSense consumer documentation (ATDD)', () => {
  test('[P0] parses complete schema, coverage, capability, and exclusion records from authorities', () => {
    expect(validateSemanticRecords(chapter.content)).toEqual([]);
    expect(sampleSchema.required).toBeUndefined();
    expect(sampleSchema.properties).toBeUndefined();
    expect(profileSchema.properties.canvas?.$ref).toBe('#/$defs/jsonObject');
  });

  test('[P0] settings ownership is selected-prefix-scoped, additive, YAML-forcing, and convergent', () => {
    const selectedPrefix = `frontend/${WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH}`;
    const ours = workflowDesignerSchemaSettings(selectedPrefix);
    const selectedStale = `${selectedPrefix}/retired.schema.json`;
    const otherFolder = `backend/${WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH}/retired.schema.json`;
    const unscoped = `${WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH}/retired.schema.json`;
    const sibling = `${selectedPrefix}-local/custom.schema.json`;
    const existing = {
      './team/schema.json': ['**/team.yaml'],
      [selectedStale]: ['**/old.yaml'],
      [otherFolder]: ['**/backend.yaml'],
      [unscoped]: ['**/unscoped.yaml'],
      [sibling]: ['**/custom.yaml'],
    };
    const first = mergeSchemaSettings(existing, selectedPrefix, ours);
    expect(first).toMatchObject({
      './team/schema.json': ['**/team.yaml'],
      [otherFolder]: ['**/backend.yaml'],
      [unscoped]: ['**/unscoped.yaml'],
      [sibling]: ['**/custom.yaml'],
      ...ours,
    });
    expect(first[selectedStale]).toBeUndefined();
    expect(isOwnedPath(otherFolder, selectedPrefix)).toBe(false);
    expect(isOwnedPath(unscoped, selectedPrefix)).toBe(false);
    expect(isOwnedPath(sibling, selectedPrefix)).toBe(false);
    expect(mergeSchemaSettings(first, selectedPrefix, ours)).toEqual(first);

    const languages = workflowDesignerLanguageSettings();
    expect(Object.keys(languages)).toEqual(WORKFLOW_DESIGNER_SCHEMA_ASSOCIATIONS.flatMap(
      association => association.globs,
    ));
    expect(mergeLanguageAssociations({ '**/other/*.yaml': 'helm' }, languages)).toEqual({
      '**/other/*.yaml': 'helm',
      ...languages,
    });
  });

  test('[P0] installed versus active distinguishes real-host missing and too-old outcomes', () => {
    expect(WORKFLOW_DESIGNER_YAML_LANGUAGE_SERVICE).toEqual({
      id: 'redhat.vscode-yaml',
      minVersion: '1.22.0',
      classification: 'mandatory',
      reason: expect.any(String),
    });
    expect(checkYamlLanguageService(undefined).status).toBe('missing');
    expect(yamlLanguageServiceIsUsable(checkYamlLanguageService(undefined))).toBe(false);
    expect(checkYamlLanguageService('1.21.9').status).toBe('too-old');
    expect(yamlLanguageServiceIsUsable(checkYamlLanguageService('1.21.9'))).toBe(false);
    expect(yamlLanguageServiceIsUsable(checkYamlLanguageService('1.22.0'))).toBe(true);
    expect(parseServiceRecords(chapter.content)).toEqual(expectedServiceRecords);
  });

  test('[P0] rejects genuinely additive semantic contradictions', () => {
    const addFact = (text: string, fact: string, value: string): string =>
      text.replace(
        '| `standalone-workflow-designer-schema-intelligence` | `absent` |',
        `| \`standalone-workflow-designer-schema-intelligence\` | \`absent\` |\n| \`${fact}\` | \`${value}\` |`,
      );
    const mutations = [
      (text: string) => text.replace('`**/designer.yaml` | `https://json-schema.org', '`**/designer.yaml`, `**/themes/*.yaml` | `https://json-schema.org'),
      (text: string) => text.replace('`**/designer.yaml` | `https://json-schema.org', '`**/designer.yaml`, `**/rules/*.yaml` | `https://json-schema.org'),
      (text: string) => text.replace('`**/designer.yaml` | `https://json-schema.org', '`**/designer.yaml`, `**/designer.yml` | `https://json-schema.org'),
      (text: string) => addFact(text, 'schema-document-count', '8'),
      (text: string) => text.replace('| template | `absent` | `none`', '| template | `absent`, `profile-section:designer.yaml#/properties/templates` | `none`, `declared-fields`'),
      (text: string) => addFact(text, 'sample-required-root-fields', 'id,workflow,design'),
      (text: string) => text.replace('| layout | `profile-section:designer.yaml#/properties/canvas` | `open-object:few-or-no-named-fields`', '| layout | `profile-section:designer.yaml#/properties/canvas` | `open-object:few-or-no-named-fields`, `unconditional-rich`'),
      (text: string) => text.replace('| theme | `profile-section:designer.yaml#/properties/themes`', '| theme | `profile-section:designer.yaml#/properties/themes`, `standalone:themes/*.yaml`'),
      (text: string) => text.replace('| theme | `profile-section:designer.yaml#/properties/themes` | `declared-fields` | `schema-descriptions-only`', '| theme | `profile-section:designer.yaml#/properties/themes` | `declared-fields` | `schema-descriptions-only`, `unconditional-rich-hover`'),
      (text: string) => text.replace('| template | `absent` | `none` | `none` | `none`', '| template | `absent` | `none` | `none` | `none`, `schema-backed`'),
      (text: string) => text.replace('| Designer Profile | `association:**/designer.yaml` | `declared-fields` | `schema-descriptions-only` | `schema-backed` | `vs-code-trigger+yaml-service`', '| Designer Profile | `association:**/designer.yaml` | `declared-fields` | `schema-descriptions-only` | `schema-backed` | `vs-code-trigger+yaml-service`, `without-service`'),
      (text: string) => addFact(text, 'unrelated-yaml.schemas', 'deleted'),
      (text: string) => addFact(text, 'standalone-workflow-designer-schema-intelligence', 'generic-yaml-diagnostics'),
      (text: string) => text.replace('| `missing` | `rejected:unregistered-configuration` | `not-completed` | `inactive` | `DESIGNER_INTELLISENSE_WRITE_FAILED` |', '| `missing` | `rejected:unregistered-configuration` | `not-completed` | `inactive` | `DESIGNER_INTELLISENSE_WRITE_FAILED` |\n| `missing` | `accepted` | `installed` | `inactive` | `DESIGNER_INTELLISENSE_LANGUAGE_SERVICE_UNAVAILABLE` |'),
    ];
    for (const mutate of mutations) {
      const changed = mutate(chapter.content);
      expect(changed).not.toBe(chapter.content);
      expect(validateSemanticRecords(changed)).not.toEqual([]);
    }
  });
});
