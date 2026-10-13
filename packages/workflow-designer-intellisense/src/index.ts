/**
 * `@beehexa/workflow-designer-intellisense` — the Workflow Designer IntelliSense Pack's core.
 *
 * `hexasync.layer: "core"`: decisions only. The schema FILES are generated into `assets/intellisense`
 * by `scripts/generate-schemas.mjs` from `DESIGNER_PROFILE_JSON_SCHEMA` and are read at runtime as
 * assets — they are never imported as JS, so not one schema byte enters an extension bundle.
 *
 * ⛔ THE VERSION CONSTANT IS NOT RE-EXPORTED HERE, and that omission is load-bearing. The cohort
 * reads it through the leaf `./packageVersion` export subpath; a barrel import for a single string
 * is how 1.96 MB of rendering frameworks reached an extension bundle once already.
 */
export {
  isOwnedPath,
  mergeLanguageAssociations,
  mergeSchemaSettings,
  scopeGlob,
  staleLanguageAssociations,
  webSafeGlob,
} from './settingsMerge.js';
export {
  WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH,
  WORKFLOW_DESIGNER_SCHEMA_ASSOCIATIONS,
  WORKFLOW_DESIGNER_FAMILY_COVERAGE,
  workflowDesignerLanguageSettings,
  workflowDesignerSchemaSettings,
  type WorkflowDesignerFamilyCoverage,
  type WorkflowDesignerSchemaAssociation,
} from './associationTable.js';
export {
  CLASSIFICATIONS,
  WORKFLOW_DESIGNER_YAML_LANGUAGE_SERVICE,
  checkAll,
  checkRequirement,
  checkYamlLanguageService,
  compareVersions,
  dependencyNotices,
  usableRequirements,
  yamlLanguageServiceIsUsable,
  type CheckResult,
  type CheckStatus,
  type Classification,
  type DependencyNotice,
  type RequiredExtension,
  type YamlLanguageServiceStatus,
} from './yamlLanguageService.js';
