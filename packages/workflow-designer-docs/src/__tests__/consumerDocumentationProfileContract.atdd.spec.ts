import { readFileSync } from 'node:fs';
import {
  DESIGNER_PROFILE_JSON_SCHEMA,
  DESIGNER_PROFILE_LIMITS,
  type DesignerProfile,
} from '@beehexa/workflow-designer-profile';
import { describe, expect, test } from 'vitest';
import { consumerDocumentationBundle } from '../index.js';

type SchemaRecord = Readonly<{
  properties: Readonly<Record<keyof DesignerProfile, unknown>>;
  required: readonly (keyof DesignerProfile)[];
  $defs: Readonly<Record<string, unknown>>;
}>;

type TableRow = readonly string[];

const CANONICAL_SCHEMA_PROPERTY_KEYS = [
  'schemaVersion',
  'metadata',
  'activeThemeId',
  'fallbackContentKey',
  'themes',
  'tokens',
  'shapes',
  'nodeRules',
  'connectivityRules',
  'canvas',
  'sampleWorkflows',
] as const satisfies readonly (keyof DesignerProfile)[];
type ExactKeySet<Left, Right> =
  [Exclude<Left, Right>, Exclude<Right, Left>] extends [never, never] ? true : false;
const designerProfileAndCanonicalSchemaKeysAreExact: ExactKeySet<
  keyof DesignerProfile,
  typeof CANONICAL_SCHEMA_PROPERTY_KEYS[number]
> = true;

const canonicalSchema = DESIGNER_PROFILE_JSON_SCHEMA as SchemaRecord;
const emittedSchema = JSON.parse(readFileSync(
  new URL('../../../workflow-designer-intellisense/assets/intellisense/designer-profile.schema.json', import.meta.url),
  'utf8',
)) as SchemaRecord;
const document = consumerDocumentationBundle.find(entry => entry.id === 'designer-profile-contract');
if (!document) throw new Error('The designer-profile-contract document is missing.');

const normalized = (value: unknown): unknown => JSON.parse(JSON.stringify(value)) as unknown;
const requiredRows = (schema: SchemaRecord): readonly (readonly string[])[] => {
  const required = new Set<string>(schema.required);
  return Object.keys(schema.properties).map(key => [
    key,
    required.has(key) ? 'required' : 'optional',
  ]);
};
const markdownCodeContents = (markdown: string): readonly string[] => [
  ...[...markdown.matchAll(/```[^\n]*\n([\s\S]*?)```/g)].map(match => match[1] ?? ''),
  ...[...markdown.matchAll(/`([^`\n]+)`/g)].map(match => match[1] ?? ''),
];


const parseRows = (lines: readonly string[]): readonly TableRow[] => {
  const rows: string[][] = [];
  for (const line of lines) {
    if (!line.startsWith('| ')) break;
    rows.push(line.slice(1, -1).split('|').map(cell => cell.trim().replace(/^`|`$/g, '')));
  }
  return rows;
};

const rowsAfter = (heading: string): readonly TableRow[] => {
  const tail = document.content.split(`${heading}\n`)[1];
  if (!tail) throw new Error(`Missing section: ${heading}`);
  const lines = tail.split('\n');
  const firstRow = lines.findIndex(line => line.startsWith('| '));
  if (firstRow < 0) throw new Error(`Missing table after: ${heading}`);
  return parseRows(lines.slice(firstRow + 2));
};

describe('Story 6.9 Designer Profile contract documentation (ATDD)', () => {
  test('[P0] keeps the container rows and requiredness aligned with both schema authorities', () => {
    const rows = rowsAfter('## Document container');
    const documented = rows.map(row => row.slice(0, 2));

    expect(designerProfileAndCanonicalSchemaKeysAreExact).toBe(true);
    expect(Object.keys(canonicalSchema.properties)).toEqual(CANONICAL_SCHEMA_PROPERTY_KEYS);
    expect(documented).toEqual(requiredRows(canonicalSchema));
    expect(documented).toEqual(requiredRows(emittedSchema));
    expect(rows).toHaveLength(11);
    expect(rows.filter(row => row[1] === 'optional').map(row => row[0])).toEqual(['fallbackContentKey']);
  });

  test('[P0] keeps all definition names and values aligned with both schema authorities', () => {
    const documented = rowsAfter('## JSON Schema definitions').map(row => row[0]);
    expect(documented).toEqual(Object.keys(canonicalSchema.$defs));
    expect(documented).toEqual(Object.keys(emittedSchema.$defs));
    expect(normalized(canonicalSchema.$defs)).toEqual(normalized(emittedSchema.$defs));
    expect(documented).toHaveLength(9);
  });

  test('[P0] publishes every exact frozen public limit without exposing the conceptual label as code', () => {
    const rows = rowsAfter('## Public limits');
    expect(rows.map(row => [row[0], Number(row[1])])).toEqual(Object.entries(DESIGNER_PROFILE_LIMITS));
    expect(rows).toHaveLength(Object.keys(DESIGNER_PROFILE_LIMITS).length);
    expect(new Set(rows.map(row => row[0])).size).toBe(rows.length);
    expect(document.content).toContain('DesignerLimits/v1 is only a conceptual contract label; it is not an importable identifier');
    expect(markdownCodeContents(document.content).filter(code => code.includes('DesignerLimits/v1'))).toEqual([]);
    expect(document.content).toContain('`DESIGNER_PROFILE_LIMITS`');
  });
});
