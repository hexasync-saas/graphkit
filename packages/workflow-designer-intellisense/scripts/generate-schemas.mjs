/**
 * Emits the bundled Draft 2020-12 schema files FROM the canonical profile schema.
 *
 * ⛔ GENERATED, NEVER AUTHORED. `DESIGNER_PROFILE_JSON_SCHEMA` is the one machine-readable
 * description of the DesignerProfile/v1 contract, and the MCP server already serves exactly that
 * object at `bwd://schema/designer-profile`. A hand-written second copy is the defect Story 4.4's
 * "no second implementation of a canonical contract" rule forbids: it would drift from the compiler
 * the first time a limit moved, and the drift would surface as false diagnostics on valid files —
 * the one failure mode an IntelliSense pack must not have.
 *
 * ⛔ AND IT RUNS AT BUILD TIME, IN NODE. The extension never imports the profile package: a barrel
 * import for the schema constant is how 1.96 MB of rendering frameworks reached a bundle once
 * already. The emitted files are ASSETS, read at runtime through `vscode.workspace.fs`.
 *
 * `--write` emits; `--check` fails when an emitted file differs from what this generator produces,
 * so a hand edit is a build failure rather than a silent divergence. `scripts/build.mjs` in the
 * extension package runs `--check` alongside `generate-icon.mjs --check`.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const packageRoot = new URL('../', import.meta.url);
const repositoryRoot = new URL('../../../', import.meta.url);

const profileEntry = new URL('packages/workflow-designer-profile/dist/index.js', repositoryRoot);
let DESIGNER_PROFILE_JSON_SCHEMA;
let DESIGNER_PROFILE_AUTHORING_VOCABULARY;
try {
  ({
    DESIGNER_PROFILE_JSON_SCHEMA,
    DESIGNER_PROFILE_AUTHORING_VOCABULARY,
  } = await import(profileEntry.href));
} catch (error) {
  // The BUILT entry, because that is the artefact the cohort ships — the same rule
  // `generate-release-cohort.mjs` follows for the parity corpus.
  throw new Error(
    `${fileURLToPath(profileEntry)} could not be imported — run \`yarn build:packages\` first. `
    + `(${error?.message ?? error})`,
  );
}
if (DESIGNER_PROFILE_JSON_SCHEMA?.$id !== 'bwd://schema/designer-profile') {
  throw new Error('The profile package exported no canonical DESIGNER_PROFILE_JSON_SCHEMA.');
}
if (!Array.isArray(DESIGNER_PROFILE_AUTHORING_VOCABULARY)) {
  throw new Error('The profile package exported no canonical authoring-vocabulary IR.');
}

const schemaRecord = (value, projection, path) => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(
      `${projection} vocabulary parity mismatch at ${path}/schema: expected an object.`,
    );
  }
  return value;
};
const schemaRows = (properties, projection, path, grouped = false) =>
  Object.entries(schemaRecord(properties, projection, path)).map(([key, value]) => {
    const schema = schemaRecord(value, projection, `${path}.${key}`);
    return {
      vocabulary: schema['x-designer-vocabulary'],
      key,
      valueType: schema['x-designer-value-type'],
      description: schema.description,
      group: grouped ? (key.split('.')[0] ?? key) : null,
    };
  });
const assertVocabularyProjection = (expected, actual, projection) => {
  const fields = ['vocabulary', 'key', 'valueType', 'description', 'group'];
  const rowCount = Math.max(expected.length, actual.length);
  for (let index = 0; index < rowCount; index += 1) {
    const expectedEntry = expected[index];
    const actualEntry = actual[index];
    const location = expectedEntry === undefined
      ? `${actualEntry.vocabulary}/${actualEntry.key}`
      : `${expectedEntry.vocabulary}/${expectedEntry.key}`;
    if (expectedEntry === undefined || actualEntry === undefined) {
      throw new Error(
        `${projection} vocabulary parity mismatch at ${location}/key: `
        + `${expectedEntry === undefined ? 'unexpected' : 'missing'} entry.`,
      );
    }
    for (const field of fields) {
      if (expectedEntry[field] !== actualEntry[field]) {
        throw new Error(
          `${projection} vocabulary parity mismatch at ${location}/${field}: `
          + `expected ${JSON.stringify(expectedEntry[field])}, `
          + `received ${JSON.stringify(actualEntry[field])}.`,
        );
      }
    }
  }
};
const projectSchemaVocabulary = (schema, projection) => {
  const defs = schemaRecord(schema, projection, '$').$defs;
  const themeDeclaration = schemaRecord(
    schemaRecord(defs, projection, '$.$defs').themeDeclaration,
    projection,
    '$.$defs.themeDeclaration',
  );
  const themeProperties = schemaRecord(
    themeDeclaration.properties,
    projection,
    '$.$defs.themeDeclaration.properties',
  );
  const tokens = schemaRecord(themeProperties.tokens, projection, 'tokens');
  const styles = schemaRecord(themeProperties.styles, projection, 'styles');
  const styleRegions = schemaRecord(styles.properties, projection, 'styles.properties');
  const regionRows = schemaRows(
    styleRegions,
    projection,
    'styles.properties',
  );
  const expectedPropertyRows = DESIGNER_PROFILE_AUTHORING_VOCABULARY.filter(
    entry => entry.vocabulary === 'theme-style-property',
  );
  let propertyRows = [];
  for (const region of regionRows) {
    const regionSchema = schemaRecord(
      styleRegions[region.key],
      projection,
      `styles.properties.${region.key}`,
    );
    const currentPropertyRows = schemaRows(
      regionSchema.properties,
      projection,
      `styles.properties.${region.key}.properties`,
    );
    assertVocabularyProjection(
      expectedPropertyRows,
      currentPropertyRows,
      `${projection} region ${region.key}`,
    );
    if (propertyRows.length === 0) propertyRows = currentPropertyRows;
  }
  const nodeMatcher = schemaRecord(
    schemaRecord(defs, projection, '$.$defs').nodeMatcher,
    projection,
    '$.$defs.nodeMatcher',
  );
  return [
    ...schemaRows(tokens.properties, projection, 'tokens.properties', true),
    ...regionRows,
    ...propertyRows,
    ...schemaRows(
      nodeMatcher.properties,
      projection,
      '$.$defs.nodeMatcher.properties',
    ),
  ];
};

assertVocabularyProjection(
  DESIGNER_PROFILE_AUTHORING_VOCABULARY,
  projectSchemaVocabulary(DESIGNER_PROFILE_JSON_SCHEMA, 'canonical profile schema'),
  'canonical profile schema',
);

/**
 * The sample-workflow document schema, PROJECTED out of the profile contract.
 *
 * `sampleWorkflows` declares `items: { $ref: '#/$defs/jsonObject' }` — that is the contract's own
 * statement of what one sample document is, and it is the only statement there is. So the projection
 * lifts `$defs.jsonObject` to the document root and carries `$defs.jsonValue` with it, because
 * `jsonObject` refers to it. Nothing is invented: no required keys, no `additionalProperties: false`,
 * no property vocabulary. A sample is an unconstrained JSON object with the profile's own size
 * limits, and claiming more would produce errors on valid samples.
 */
const sampleWorkflowSchema = () => {
  const defs = DESIGNER_PROFILE_JSON_SCHEMA.$defs;
  const { jsonObject, jsonValue } = defs ?? {};
  if (jsonObject === undefined || jsonValue === undefined) {
    throw new Error('The profile schema no longer declares $defs.jsonObject / $defs.jsonValue.');
  }
  const items = DESIGNER_PROFILE_JSON_SCHEMA.properties?.sampleWorkflows?.items;
  if (items?.$ref !== '#/$defs/jsonObject') {
    throw new Error(
      'sampleWorkflows no longer declares `items: { $ref: "#/$defs/jsonObject" }`, so the sample '
      + 'document shape is no longer derivable — it must be re-derived, not guessed.',
    );
  }
  return {
    $schema: DESIGNER_PROFILE_JSON_SCHEMA.$schema,
    $id: 'bwd://schema/sample-workflow',
    title: 'Beehexa Workflow Designer Sample Workflow',
    description:
      'The declared item shape of DesignerProfile/v1 `sampleWorkflows`, projected to a document '
      + 'root. Generated from DESIGNER_PROFILE_JSON_SCHEMA; do not edit.',
    ...jsonObject,
    $defs: { jsonValue, jsonObject },
  };
};

/**
 * ⛔ `JSON.stringify(…, null, 2)`, and byte-equal to the MCP resource's object. The profile schema
 * file is the SAME object `bwd://schema/designer-profile` serves, so a reader who diffs the two can
 * only find whitespace.
 */
const serialise = (value) => `${JSON.stringify(value, null, 2)}\n`;

const profileTarget = new URL(
  'assets/intellisense/designer-profile.schema.json',
  packageRoot,
);
const targets = [
  [
    profileTarget,
    serialise(DESIGNER_PROFILE_JSON_SCHEMA),
  ],
  [
    new URL('assets/intellisense/sample-workflow.schema.json', packageRoot),
    serialise(sampleWorkflowSchema()),
  ],
];

const mode = process.argv.includes('--write')
  ? 'write'
  : process.argv.includes('--check') ? 'check' : undefined;
if (mode === undefined) throw new Error('Use --write or --check.');
if (mode === 'check') {
  let installedProfileSchema;
  try {
    installedProfileSchema = JSON.parse(await readFile(profileTarget, 'utf8'));
  } catch (error) {
    throw new Error(
      `${fileURLToPath(profileTarget)} could not be read for semantic vocabulary parity. `
      + `(${error?.message ?? error})`,
    );
  }
  assertVocabularyProjection(
    DESIGNER_PROFILE_AUTHORING_VOCABULARY,
    projectSchemaVocabulary(installedProfileSchema, 'installed IntelliSense schema'),
    'installed IntelliSense schema',
  );
}

for (const [target, expected] of targets) {
  if (mode === 'write') {
    await mkdir(new URL('./', target), { recursive: true });
    await writeFile(target, expected, 'utf8');
    continue;
  }
  let actual;
  try {
    actual = await readFile(target, 'utf8');
  } catch {
    actual = undefined;
  }
  if (actual !== expected) {
    throw new Error(`${fileURLToPath(target)} is stale. Run yarn workspace @beehexa/workflow-designer-intellisense schemas:write.`);
  }
}
console.log(`Workflow Designer IntelliSense schemas ${mode === 'write' ? 'written' : 'verified'} (${targets.length} file(s)).`);
