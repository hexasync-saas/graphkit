/**
 * Which emitted schema file describes which documents — the whole association decision, as data.
 *
 * ⛔ TWO ENTRIES, AND THAT IS COMPLETE COVERAGE RATHER THAN AN OMISSION. Story 4.5's AC-1 names
 * eight file families; the canonical contract gives exactly two of them a DOCUMENT of their own —
 * `designer.yaml` (the complete `DESIGNER_PROFILE_JSON_SCHEMA`) and `samples/<id>.yaml` (the
 * declared item shape of `sampleWorkflows`). The other six are not missing documents, they are
 * SECTIONS of `designer.yaml` (or, for `template`, absent from the contract altogether), so the
 * `**\/designer.yaml` association already gives five of them completion, hover and diagnostics at
 * their real location. `WORKFLOW_DESIGNER_FAMILY_COVERAGE` below states that per family, with the
 * `$ref` each one is reached through.
 *
 * `rules/` and `themes/` exist in `CANONICAL_ROOT_DIRECTORIES` as ADMITTED PATH SHAPES only
 * (`profileFolderWorkspace.ts:7-11, 62-68` is a segment-safety check, not a content check). Nothing
 * in the repository writes, parses or validates a file under them: the bundle codec rejects any
 * member that is not `designer.yaml` or `samples/<id>.yaml` (`profileSampleBundles.ts:1068-1077`),
 * the folder adapters carry the bytes without decoding them, and there is no `designer.yaml` — and
 * therefore no profile folder — committed anywhere in the repository. The only `themes/*.yaml` and
 * `rules/*.yaml` that exist are in-memory spec fixtures, and they CONTRADICT EACH OTHER
 * (`profileFolderAdapters.atdd.spec.ts:168-172` is a flat colour map `canvas: "#f8fafc"`;
 * `profileFolderBridge.atdd.spec.ts:93-94` is a wrapper key over a sequence `themes:\n  - id: light`).
 * Two incompatible shapes coexist for one path precisely because no code reads them.
 *
 * So there is no root shape to derive and nothing waiting to be associated. Associating a glob with
 * an INVENTED root shape is not a cautious guess, it is the specific failure this module exists to
 * prevent: `yaml-language-server` would report errors on files that are valid, and a developer
 * cannot tell a schema that is wrong from a file that is wrong. The table stays ADDITIVE — if a
 * standalone family document is ever specified, it is one frozen row here plus one emitter in
 * `scripts/generate-schemas.mjs`, with no change to the merge, the command, the settings shape or
 * either entry point.
 *
 * Every glob goes through `webSafeGlob`, which is non-negotiable: a leading `/` anchors at the
 * filesystem root under picomatch and matches an absolute path but NOT a `file://` URI, so whether
 * an association worked depended on which form the language server happened to hand the matcher.
 */
import { webSafeGlob } from './settingsMerge.js';

/**
 * Where the pack installs its schema files inside a workspace folder, and therefore the prefix that
 * decides OWNERSHIP in `isOwnedPath`.
 *
 * A subpath rather than a filename list, so a schema this pack retires is still recognised as ours
 * and swept on the next run instead of accumulating.
 */
export const WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH = '.beehexa/workflow-designer/intellisense';

export interface WorkflowDesignerSchemaAssociation {
  /** The emitted file name, relative to `WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH`. */
  readonly file: string;
  /** `yaml.schemas` globs, already `webSafeGlob`-normalised. */
  readonly globs: readonly string[];
  /** The canonical document this schema describes. Shown verbatim; never inferred from the file name. */
  readonly describes: string;
}

export const WORKFLOW_DESIGNER_SCHEMA_ASSOCIATIONS: readonly WorkflowDesignerSchemaAssociation[] =
  Object.freeze([
    Object.freeze({
      file: 'designer-profile.schema.json',
      globs: Object.freeze(['**/designer.yaml'].map(webSafeGlob)),
      describes:
        'The Designer Profile document — the whole DesignerProfile/v1 contract, including its theme, '
        + 'shape, node-rule, connectivity, canvas and token SECTIONS.',
    }),
    Object.freeze({
      file: 'sample-workflow.schema.json',
      globs: Object.freeze(['**/samples/*.yaml', '**/samples/*.yml'].map(webSafeGlob)),
      describes: 'A sample workflow document, as carried by the profile’s sampleWorkflows items.',
    }),
  ]);

/**
 * Where each of AC-1's eight families actually lives, for all eight — the coverage statement, as
 * data, reported by the command and recorded in the release evidence.
 *
 * ⛔ THIS IS NOT A LIST OF MISSING WORK. A developer who opens `themes/daylight.yaml` and sees no
 * completion needs to be able to find out why, and the answer is that a theme is a property of
 * `designer.yaml` under `themes`, where it IS schema-backed — not that an association was skipped.
 * `withoutGlobs` in the sibling's `AssociationSet` exists for the same reason: say it, do not
 * leave it to be inferred.
 */
export type WorkflowDesignerFamilyCoverage =
  /** The family is a document of its own and this pack associates a schema with it. */
  | 'own-document'
  /** The family is a section of `designer.yaml`, already covered by the profile association. */
  | 'profile-section'
  /** The contract does not describe the family at all — nothing produces or consumes one. */
  | 'absent-from-contract';

export const WORKFLOW_DESIGNER_FAMILY_COVERAGE: readonly Readonly<{
  family: string;
  coverage: WorkflowDesignerFamilyCoverage;
  /** Where the family is schema-backed, or why it is not. Shown verbatim. */
  via: string;
}>[] = Object.freeze([
  Object.freeze({
    family: 'Designer Profile',
    coverage: 'own-document' as const,
    via: 'designer-profile.schema.json on **/designer.yaml — the whole DesignerProfile/v1 contract.',
  }),
  Object.freeze({
    family: 'theme',
    coverage: 'profile-section' as const,
    via:
      'designer.yaml#/properties/themes, whose values are $defs.themeDeclaration. themes/*.yaml is '
      + 'an admitted path shape with no producer, parser or declared root shape.',
  }),
  Object.freeze({
    family: 'layout',
    coverage: 'profile-section' as const,
    via:
      'designer.yaml#/properties/canvas ($defs.jsonObject) — the portable canvas layout. There is '
      + 'no layout document and no layout directory; "layout" is otherwise only a diagnostic phase '
      + 'name.',
  }),
  Object.freeze({
    family: 'node rule',
    coverage: 'profile-section' as const,
    via:
      'designer.yaml#/properties/nodeRules, items $defs.nodeRule (the two-branch oneOf). rules/*.yaml '
      + 'is an admitted path shape with no producer, parser or declared root shape.',
  }),
  Object.freeze({
    family: 'connectivity',
    coverage: 'profile-section' as const,
    via: 'designer.yaml#/properties/connectivityRules, items $defs.connectivityRule.',
  }),
  Object.freeze({
    family: 'content',
    coverage: 'profile-section' as const,
    via:
      'designer.yaml#/$defs/shapeDeclaration/properties/contentKey, plus the contentKey result field '
      + 'of a node rule. A content key is a field, never a file.',
  }),
  Object.freeze({
    family: 'template',
    coverage: 'absent-from-contract' as const,
    via:
      'No property, $def, directory, producer or consumer anywhere in the DesignerProfile contract. '
      + 'Nothing exists to describe; a schema here would describe an invented file.',
  }),
  Object.freeze({
    family: 'sample workflow',
    coverage: 'own-document' as const,
    via: 'sample-workflow.schema.json on **/samples/*.{yaml,yml} — the sampleWorkflows item shape.',
  }),
]);

/**
 * The `yaml.schemas` fragment this pack owns, keyed by workspace-relative schema path.
 *
 * @param installedSubpath  where the schema files were written, relative to the workspace. Passed
 *   in rather than imported, because in a MULTI-ROOT workspace it carries the chosen folder's name
 *   as a prefix — `ConfigurationTarget.Workspace` writes to the `.code-workspace` file, and
 *   `yaml-language-server` resolves a bare relative path against the FIRST folder.
 */
export function workflowDesignerSchemaSettings(
  installedSubpath: string,
): Record<string, string[]> {
  const schemas: Record<string, string[]> = {};
  for (const entry of WORKFLOW_DESIGNER_SCHEMA_ASSOCIATIONS) {
    schemas[`${installedSubpath}/${entry.file}`] = [...entry.globs];
  }
  return schemas;
}

/**
 * `files.associations` entries asserting that the designer's own documents are YAML.
 *
 * ⛔ WITHOUT THIS, AC-1 FAILS SILENTLY. VS Code resolves a document's LANGUAGE before any schema is
 * consulted, and `yaml.schemas` binds only to documents whose language is `yaml`. The Kubernetes
 * extension registers `**\/templates/**\/*.yaml` as the `helm` language, so a workspace with a
 * `templates/` folder opens every file as `helm`: schemas installed, globs matching, and not one
 * description shown.
 *
 * Scoped to the globs this pack actually associates rather than to `**\/*.yaml` — taking ownership
 * of every YAML file in someone's workspace is not ours to do.
 */
export function workflowDesignerLanguageSettings(): Record<string, string> {
  const associations: Record<string, string> = {};
  for (const entry of WORKFLOW_DESIGNER_SCHEMA_ASSOCIATIONS) {
    for (const glob of entry.globs) associations[glob] = 'yaml';
  }
  return associations;
}
