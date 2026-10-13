import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

import * as modelApi from '@beehexa/workflow-designer-model';
import * as profileApi from '@beehexa/workflow-designer-profile';

type Row = Readonly<Record<string, unknown>>;

const packageRoot = resolve(process.cwd(), 'packages/workflow-designer-core');
const modelRoot = resolve(process.cwd(), 'packages/workflow-designer-model');
const profileRoot = resolve(process.cwd(), 'packages/workflow-designer-profile');

const publicEntry = resolve(packageRoot, 'src/index.ts');
const readJson = (path: string): Row => JSON.parse(readFileSync(path, 'utf8')) as Row;
const row = (value: unknown): Row => value as Row;

// Dynamic by design: RED scaffolds must collect before the package implementation exists.
const loadCore = () => import(/* @vite-ignore */ pathToFileURL(publicEntry).href);

const runtimeFamilies = {
  definitionAndNormalization: [
    'defineWorkflow',
    'normalizeWorkflowInput',
    'diagnosticIdentity',
  ],
  routing: [
    'deriveWorkflowRouting',
    'deriveStandardNextRoutes',
    'computeEdgeRouting',
  ],
  sceneLayoutAndNavigation: [
    'computeInitialLayout',
    'computeWorkflowNavigation',
    'computeEdgeReadability',
  ],
  presentationAndDesign: [
    'bootstrapPresentationResolver',
    'applyPresentationEdit',
    'defineWorkflowDesign',
  ],
  stores: [
    'createMemoryDesignStore',
    'createHostDesignStore',
    'createIndexedDbDesignStore',
  ],
  interactions: [
    'defineWorkflowInteractionHandlers',
    'deriveWorkflowInteractionAvailability',
  ],
  registries: [
    'bootstrapNodeRenderingRegistry',
    'bootstrapVisualResourceRegistry',
    'createNodeRenderContext',
  ],
  diagnostics: [
    'WorkflowInputError',
    'InitialLayoutError',
    'DesignStoreError',
  ],
  facade: [
    'createWorkflowDesignerFacade',
    'WorkflowDesignerDisposedError',
  ],
} as const satisfies Readonly<Record<string, readonly (keyof typeof modelApi)[]>>;

const restoreGlobal = (name: string, descriptor: PropertyDescriptor | undefined): void => {
  if (descriptor === undefined) {
    Reflect.deleteProperty(globalThis, name);
    return;
  }
  Object.defineProperty(globalThis, name, descriptor);
};

describe('Story 6.1 — published headless core entrypoint', () => {
  it('reexports the complete model and profile runtime surfaces plus the canonical compiler (AC2)', async () => {
    const coreApi = await loadCore();
    expect(profileApi).not.toHaveProperty('validateDesignerNodeRuleDeclarations');
    expect(coreApi).not.toHaveProperty('validateDesignerNodeRuleDeclarations');

    for (const [family, names] of Object.entries(runtimeFamilies)) {
      for (const name of names) {
        expect(coreApi[name], `${family}.${name} is public`).toBeDefined();
        expect(coreApi[name], `${family}.${name} preserves identity`).toBe(modelApi[name]);
      }
    }
    for (const name of [
      'DESIGNER_THEME_VOCABULARY_VERSION',
      'DESIGNER_SEMANTIC_TOKEN_KEYS',
      'DESIGNER_THEME_STYLE_PROPERTIES',
      'DESIGNER_THEME_STYLE_REGIONS',
      'DESIGNER_BUILT_IN_THEMES',
      'DESIGNER_SHAPE_DIMENSION_MIN',
      'DESIGNER_SHAPE_DIMENSION_MAX',
      'DESIGNER_SHAPE_GEOMETRY_KINDS',
      'DESIGNER_NODE_RULE_MATCH_FIELDS',
      'DESIGNER_NODE_RULE_RESULT_FIELDS',
      'DESIGNER_NODE_RULE_PRECEDENCE',
      'isDesignerShapeDimension',
      'resolveBuiltInDesignerTheme',
    ] as const) {
      expect(coreApi[name], `profile.${name} is public`).toBe(profileApi[name]);
    }
  });

  it('keeps representative public types mutually assignable without wrapper contracts (AC2, AC5)', () => {
    const consumerRoot = mkdtempSync(resolve(tmpdir(), 'hexasync-core-consumer-'));
    const modelArchive = resolve(consumerRoot, 'model.tgz');
    const profileArchive = resolve(consumerRoot, 'profile.tgz');
    const coreArchive = resolve(consumerRoot, 'core.tgz');
    const consumerPath = resolve(consumerRoot, 'consumer.ts');

    try {
      execFileSync('yarn', [
        'workspace',
        '@beehexa/workflow-designer-model',
        'build',
      ], { cwd: process.cwd(), stdio: 'pipe' });
      execFileSync('yarn', [
        'workspace',
        '@beehexa/workflow-designer-profile',
        'build',
      ], { cwd: process.cwd(), stdio: 'pipe' });
      execFileSync('yarn', [
        'workspace',
        '@beehexa/workflow-designer-core',
        'build',
      ], { cwd: process.cwd(), stdio: 'pipe' });
      execFileSync('yarn', [
        'workspace',
        '@beehexa/workflow-designer-model',
        'pack',
        '--out',
        modelArchive,
      ], { cwd: process.cwd(), stdio: 'pipe' });
      execFileSync('yarn', [
        'workspace',
        '@beehexa/workflow-designer-profile',
        'pack',
        '--out',
        profileArchive,
      ], { cwd: process.cwd(), stdio: 'pipe' });
      execFileSync('yarn', [
        'workspace',
        '@beehexa/workflow-designer-core',
        'pack',
        '--out',
        coreArchive,
      ], { cwd: process.cwd(), stdio: 'pipe' });
      writeFileSync(resolve(consumerRoot, 'package.json'), JSON.stringify({
        name: 'external-core-atdd-consumer',
        private: true,
        type: 'module',
        dependencies: {
          '@beehexa/workflow-designer-core': 'file:./core.tgz',
          '@beehexa/workflow-designer-model': 'file:./model.tgz',
          '@beehexa/workflow-designer-profile': 'file:./profile.tgz',
        },
      }));
      execFileSync('npm', [
        'install',
        '--ignore-scripts',
        '--no-audit',
        '--no-fund',
      ], { cwd: consumerRoot, stdio: 'pipe' });

      const installedCoreRoot = resolve(
        consumerRoot,
        'node_modules/@beehexa/workflow-designer-core',
      );
      expect(row(readJson(resolve(installedCoreRoot, 'package.json')).dependencies)).toEqual({
        '@beehexa/workflow-designer-model': readJson(resolve(modelRoot, 'package.json')).version,
        '@beehexa/workflow-designer-profile': readJson(resolve(profileRoot, 'package.json')).version,
        jsonata: '2.2.2',
      });

      writeFileSync(consumerPath, `
        import {
          applyPresentationEdit as coreApplyPresentationEdit,
          constrainWorkflowRendererShapeSize as coreConstrainWorkflowRendererShapeSize,
          compile as coreCompile,
          DESIGNER_SHAPE_GEOMETRY_KINDS as coreShapeKinds,
          DESIGNER_SHAPE_DIMENSION_MAX as coreShapeDimensionMax,
          DESIGNER_SHAPE_DIMENSION_MIN as coreShapeDimensionMin,
          resolveDesignerShape as coreResolveDesignerShape,
          DesignerThemeInheritanceError as CoreDesignerThemeInheritanceError,
          DESIGNER_PROFILE_LIMITS as coreDesignerLimits,
          RULE_INPUT_SNAPSHOT_SCHEMA_VERSION,
          RULE_INPUT_SNAPSHOT_EXTENSION_FIELDS,
          RULE_INPUT_SNAPSHOT_WORKFLOW_FIELDS,
          createRuleInputSnapshot,
          resolveDesignerTheme as coreResolveDesignerTheme,
          activateDesignerProfileImport as coreActivateDesignerProfileImport,
          exportDesignerProfileYaml as coreExportDesignerProfileYaml,
          prepareDesignerProfileYamlImport as corePrepareDesignerProfileYamlImport,
          normalizeWorkflowInput as coreNormalizeWorkflowInput,
          isDesignerThemeDashArray as coreIsDesignerThemeDashArray,
          isDesignerThemeFontFamily as coreIsDesignerThemeFontFamily,
          isDesignerThemePaint as coreIsDesignerThemePaint,
          type DesignStore as CoreDesignStore,
          type DesignerProfile as CoreDesignerProfile,
          type CompiledDesignerNodeRuleDeclaration as CoreCompiledDesignerNodeRuleDeclaration,
          type CompiledDesignerNodeRuleDeclarations as CoreCompiledDesignerNodeRuleDeclarations,
          type DesignerNodeClassification as CoreDesignerNodeClassification,
          type DesignerNodeRuleDeclaration as CoreDesignerNodeRuleDeclaration,
          type DesignerNodeRuleDeclarations as CoreDesignerNodeRuleDeclarations,
          type DesignerNodeRuleMatcher as CoreDesignerNodeRuleMatcher,
          type DesignerNodeRuleProvenance as CoreDesignerNodeRuleProvenance,
          type DesignerProfileImportFailure as CoreDesignerProfileImportFailure,
          type DesignerProfileImportPreview as CoreDesignerProfileImportPreview,
          type DesignerProfileImportResult as CoreDesignerProfileImportResult,
          type DesignerProfileImportSuccess as CoreDesignerProfileImportSuccess,
          type DesignerShapeDeclaration as CoreDesignerShapeDeclaration,
          type DesignerShapeDeclarations as CoreDesignerShapeDeclarations,
          type DesignerShapeGeometryKind as CoreDesignerShapeGeometryKind,
          type DesignerShapeSizing as CoreDesignerShapeSizing,
          type RuleInputSnapshot as CoreRuleInputSnapshot,
          type RuleInputSnapshotFailure as CoreRuleInputSnapshotFailure,
          type RuleInputSnapshotResult as CoreRuleInputSnapshotResult,
          type RuleInputSnapshotValueState as CoreRuleInputSnapshotValueState,
          type RuleInputSnapshotWorkflowScope as CoreRuleInputSnapshotWorkflowScope,
          type WorkflowRendererNodeClassification as CoreWorkflowRendererNodeClassification,
          type WorkflowRendererNode as CoreWorkflowRendererNode,
          type WorkflowRendererNodeRuleProvenance as CoreWorkflowRendererNodeRuleProvenance,
          type WorkflowRendererShapeResizeConstraint as CoreWorkflowRendererShapeResizeConstraint,
          type WorkflowRendererShape as CoreWorkflowRendererShape,
          type WorkflowDesign as CoreWorkflowDesign,
          type WorkflowInput as CoreWorkflowInput,
          type WorkflowNavigationRequest as CoreWorkflowNavigationRequest,
          type WorkflowPresentationState as CoreWorkflowPresentationState,
          type ResolvedDesignerTheme as CoreResolvedDesignerTheme,
          type BuiltInDesignerThemeId as CoreBuiltInDesignerThemeId,
          type DesignerSemanticTokenKey as CoreDesignerSemanticTokenKey,
          type DesignerThemeDeclaration as CoreDesignerThemeDeclaration,
          type DesignerThemeDeclarations as CoreDesignerThemeDeclarations,
          type DesignerThemeStyle as CoreDesignerThemeStyle,
          type DesignerThemeDashArray as CoreDesignerThemeDashArray,
          type DesignerThemeFontFamily as CoreDesignerThemeFontFamily,
          type DesignerThemePaint as CoreDesignerThemePaint,
          type DesignerThemeStyles as CoreDesignerThemeStyles,
          type DesignerThemeStyleProperty as CoreDesignerThemeStyleProperty,
          type DesignerThemeStyleRegion as CoreDesignerThemeStyleRegion,
          type DesignerThemeTokenOverrides as CoreDesignerThemeTokenOverrides,
          type DesignerThemeTokenValue as CoreDesignerThemeTokenValue,
          type DesignerThemeTokens as CoreDesignerThemeTokens,
          type DesignerThemeInheritanceErrorCode as CoreDesignerThemeInheritanceErrorCode,
        } from '@beehexa/workflow-designer-core';
        import {
          DESIGNER_SHAPE_GEOMETRY_KINDS as profileShapeKinds,
          DESIGNER_SHAPE_DIMENSION_MAX as profileShapeDimensionMax,
          DESIGNER_SHAPE_DIMENSION_MIN as profileShapeDimensionMin,
          activateDesignerProfileImport as profileActivateDesignerProfileImport,
          exportDesignerProfileYaml as profileExportDesignerProfileYaml,
          DesignerThemeInheritanceError as ProfileDesignerThemeInheritanceError,
          resolveDesignerTheme as profileResolveDesignerTheme,
          prepareDesignerProfileYamlImport as profilePrepareDesignerProfileYamlImport,
          isDesignerThemeDashArray as profileIsDesignerThemeDashArray,
          isDesignerThemeFontFamily as profileIsDesignerThemeFontFamily,
          isDesignerThemePaint as profileIsDesignerThemePaint,
          type DesignerProfile as ProfileDesignerProfile,
          type DesignerProfileImportFailure as ProfileDesignerProfileImportFailure,
          type DesignerProfileImportPreview as ProfileDesignerProfileImportPreview,
          type DesignerProfileImportResult as ProfileDesignerProfileImportResult,
          type CompiledDesignerNodeRuleDeclaration as ProfileCompiledDesignerNodeRuleDeclaration,
          type CompiledDesignerNodeRuleDeclarations as ProfileCompiledDesignerNodeRuleDeclarations,
          type DesignerNodeClassification as ProfileDesignerNodeClassification,
          type DesignerNodeRuleDeclaration as ProfileDesignerNodeRuleDeclaration,
          type DesignerNodeRuleDeclarations as ProfileDesignerNodeRuleDeclarations,
          type DesignerNodeRuleMatcher as ProfileDesignerNodeRuleMatcher,
          type DesignerNodeRuleProvenance as ProfileDesignerNodeRuleProvenance,
          type DesignerProfileImportSuccess as ProfileDesignerProfileImportSuccess,
          type DesignerShapeDeclaration as ProfileDesignerShapeDeclaration,
          type DesignerShapeDeclarations as ProfileDesignerShapeDeclarations,
          type DesignerShapeGeometryKind as ProfileDesignerShapeGeometryKind,
          type DesignerShapeSizing as ProfileDesignerShapeSizing,
          type ResolvedDesignerTheme as ProfileResolvedDesignerTheme,
          type BuiltInDesignerThemeId as ProfileBuiltInDesignerThemeId,
          type DesignerSemanticTokenKey as ProfileDesignerSemanticTokenKey,
          type DesignerThemeDeclaration as ProfileDesignerThemeDeclaration,
          type DesignerThemeDeclarations as ProfileDesignerThemeDeclarations,
          type DesignerThemeStyle as ProfileDesignerThemeStyle,
          type DesignerThemeDashArray as ProfileDesignerThemeDashArray,
          type DesignerThemeFontFamily as ProfileDesignerThemeFontFamily,
          type DesignerThemePaint as ProfileDesignerThemePaint,
          type DesignerThemeStyles as ProfileDesignerThemeStyles,
          type DesignerThemeStyleProperty as ProfileDesignerThemeStyleProperty,
          type DesignerThemeStyleRegion as ProfileDesignerThemeStyleRegion,
          type DesignerThemeTokenOverrides as ProfileDesignerThemeTokenOverrides,
          type DesignerThemeTokenValue as ProfileDesignerThemeTokenValue,
          type DesignerThemeTokens as ProfileDesignerThemeTokens,
          type DesignerThemeInheritanceErrorCode as ProfileDesignerThemeInheritanceErrorCode,
        } from '@beehexa/workflow-designer-profile';
        import {
          applyPresentationEdit as modelApplyPresentationEdit,
          normalizeWorkflowInput as modelNormalizeWorkflowInput,
          type DesignStore as ModelDesignStore,
          type WorkflowDesign as ModelWorkflowDesign,
          type WorkflowInput as ModelWorkflowInput,
          type WorkflowNavigationRequest as ModelWorkflowNavigationRequest,
          type WorkflowPresentationState as ModelWorkflowPresentationState,
        } from '@beehexa/workflow-designer-model';

        declare const coreInput: CoreWorkflowInput;
        declare const modelInput: ModelWorkflowInput;
        declare const coreDesign: CoreWorkflowDesign;
        declare const modelDesign: ModelWorkflowDesign;
        declare const coreNavigation: CoreWorkflowNavigationRequest;
        declare const modelNavigation: ModelWorkflowNavigationRequest;
        declare const corePresentation: CoreWorkflowPresentationState;
        declare const modelPresentation: ModelWorkflowPresentationState;
        declare const coreStore: CoreDesignStore;
        declare const modelStore: ModelDesignStore;
        declare const coreYamlFailure: CoreDesignerProfileImportFailure;
        declare const coreYamlPreview: CoreDesignerProfileImportPreview;
        declare const coreYamlResult: CoreDesignerProfileImportResult;
        declare const coreYamlSuccess: CoreDesignerProfileImportSuccess;
        declare const profileYamlFailure: ProfileDesignerProfileImportFailure;
        declare const profileYamlPreview: ProfileDesignerProfileImportPreview;
        declare const profileYamlResult: ProfileDesignerProfileImportResult;
        declare const profileYamlSuccess: ProfileDesignerProfileImportSuccess;
        declare const coreTheme: CoreResolvedDesignerTheme;
        declare const profileTheme: ProfileResolvedDesignerTheme;

        type CoreThemeTypes = readonly [
          CoreBuiltInDesignerThemeId,
          CoreDesignerSemanticTokenKey,
          CoreDesignerThemeDeclaration,
          CoreDesignerThemeDeclarations,
          CoreDesignerThemeStyle,
          CoreDesignerThemeDashArray,
          CoreDesignerThemeFontFamily,
          CoreDesignerThemePaint,
          CoreDesignerThemeStyles,
          CoreDesignerThemeStyleProperty,
          CoreDesignerThemeStyleRegion,
          CoreDesignerThemeTokenOverrides,
          CoreDesignerThemeTokenValue,
          CoreDesignerThemeTokens,
          CoreResolvedDesignerTheme,
        ];
        type ProfileThemeTypes = readonly [
          ProfileBuiltInDesignerThemeId,
          ProfileDesignerSemanticTokenKey,
          ProfileDesignerThemeDeclaration,
          ProfileDesignerThemeDeclarations,
          ProfileDesignerThemeStyle,
          ProfileDesignerThemeDashArray,
          ProfileDesignerThemeFontFamily,
          ProfileDesignerThemePaint,
          ProfileDesignerThemeStyles,
          ProfileDesignerThemeStyleProperty,
          ProfileDesignerThemeStyleRegion,
          ProfileDesignerThemeTokenOverrides,
          ProfileDesignerThemeTokenValue,
          ProfileDesignerThemeTokens,
          ProfileResolvedDesignerTheme,
        ];
        const themeTypesMatch: CoreThemeTypes extends ProfileThemeTypes
          ? ProfileThemeTypes extends CoreThemeTypes ? true : never
          : never = true;
        type CoreShapeTypes = readonly [
          CoreDesignerShapeDeclaration,
          CoreDesignerShapeDeclarations,
          CoreDesignerShapeGeometryKind,
          CoreDesignerShapeSizing,
        ];
        type ProfileShapeTypes = readonly [
          ProfileDesignerShapeDeclaration,
          ProfileDesignerShapeDeclarations,
          ProfileDesignerShapeGeometryKind,
          ProfileDesignerShapeSizing,
        ];
        const shapeTypesMatch: CoreShapeTypes extends ProfileShapeTypes
          ? ProfileShapeTypes extends CoreShapeTypes ? true : never
          : never = true;
        type CoreNodeRuleTypes = readonly [
          CoreDesignerNodeClassification,
          CoreDesignerNodeRuleDeclaration,
          CoreDesignerNodeRuleDeclarations,
          CoreCompiledDesignerNodeRuleDeclaration,
          CoreCompiledDesignerNodeRuleDeclarations,
          CoreDesignerNodeRuleMatcher,
          CoreDesignerNodeRuleProvenance,
        ];
        type ProfileNodeRuleTypes = readonly [
          ProfileDesignerNodeClassification,
          ProfileDesignerNodeRuleDeclaration,
          ProfileDesignerNodeRuleDeclarations,
          ProfileCompiledDesignerNodeRuleDeclaration,
          ProfileCompiledDesignerNodeRuleDeclarations,
          ProfileDesignerNodeRuleMatcher,
          ProfileDesignerNodeRuleProvenance,
        ];
        const nodeRuleTypesMatch: CoreNodeRuleTypes extends ProfileNodeRuleTypes
          ? ProfileNodeRuleTypes extends CoreNodeRuleTypes ? true : never
          : never = true;
        const closedNodeMatcher: CoreDesignerNodeRuleMatcher = {
          type: 'TASK',
          provider: 'hexasync',
          rootStep: true,
        };
        const unknownNodeMatcher: CoreDesignerNodeRuleMatcher = {
          // @ts-expect-error Simple matchers expose only approved source-step fields.
          metadata: 'customer-a',
        };
        const nodeClassification: CoreDesignerNodeClassification = {
          shapeId: 'action',
          contentKey: 'task-card',
          styleKey: 'task-style',
          connectivityKey: 'task-flow',
          semanticRole: 'action',
        };
        const unknownNodeClassification: CoreDesignerNodeClassification = {
          shapeId: 'action',
          // @ts-expect-error Classifications expose only the five inert result keys.
          rendererComponent: 'TaskCard',
        };
        const nodeRuleDeclaration: CoreDesignerNodeRuleDeclaration = {
          id: 'task',
          enabled: true,
          priority: 10,
          matcher: closedNodeMatcher,
          result: nodeClassification,
          description: 'Classify task steps',
        };
        const nodeRuleDeclarations: CoreDesignerNodeRuleDeclarations = [nodeRuleDeclaration];
        const rendererNodeClassification: CoreWorkflowRendererNodeClassification = nodeClassification;
        const rendererNodeClassificationRequired: {} extends Pick<
          CoreWorkflowRendererNode,
          'classification'
        > ? never : true = true;
        const rendererNodeWithoutClassification = {} as Omit<
          CoreWorkflowRendererNode,
          'classification'
        >;
        // @ts-expect-error Renderer nodes require a classification at compile time.
        const invalidRendererNode: CoreWorkflowRendererNode =
          rendererNodeWithoutClassification;
        const nodeRuleProvenance: CoreDesignerNodeRuleProvenance = {
          ruleId: 'task',
          matcherKind: 'simple',
          priority: 10,
          specificity: 3,
          outcome: 'matched',
          declarationIndex: 0,
        };
        const rendererNodeRuleProvenance: CoreWorkflowRendererNodeRuleProvenance =
          nodeRuleProvenance;
        const absentSnapshotValue: CoreRuleInputSnapshotValueState = { state: 'absent' };
        const ruleInputSnapshot: CoreRuleInputSnapshot = {
          schemaVersion: RULE_INPUT_SNAPSHOT_SCHEMA_VERSION,
          workflowPath: ['classification-preview'],
          workflowSourceIdentity: 'classification-preview',
          workflowFields: {
            id: { state: 'present', value: 'classification-preview' },
            key: absentSnapshotValue,
            name: { state: 'present', value: 'Classification preview' },
            routingFamily: absentSnapshotValue,
            entryStepIdentity: absentSnapshotValue,
          },
          sourceIdentity: 'start',
          fields: {
            id: { state: 'present', value: 'start' },
            key: absentSnapshotValue,
            type: { state: 'present', value: 'TASK' },
            displayType: absentSnapshotValue,
            provider: { state: 'present', value: 'hexasync' },
            next: absentSnapshotValue,
            rootStep: { state: 'present', value: true },
          },
          extensions: {
            name: absentSnapshotValue,
            data: absentSnapshotValue,
            input: absentSnapshotValue,
            inputs: absentSnapshotValue,
            metadata: absentSnapshotValue,
            true: absentSnapshotValue,
            false: absentSnapshotValue,
            cases: absentSnapshotValue,
            onFailure: absentSnapshotValue,
            onCancelled: absentSnapshotValue,
          },
        };
        const snapshotWorkflow = {
          id: 'classification-preview',
          name: 'Classification preview',
          steps: [],
        };
        const snapshotScope: CoreRuleInputSnapshotWorkflowScope = {
          source: snapshotWorkflow,
          sourceIdentity: 'classification-preview',
          path: ['classification-preview'],
        };
        const snapshotResult: CoreRuleInputSnapshotResult =
          createRuleInputSnapshot({ id: 'start' }, 'start', snapshotScope);
        const snapshotFailureCode: CoreRuleInputSnapshotFailure['code'] =
          'DESIGNER_RULE_INPUT_REFLECTION_FAILED';
        const closedShapes: CoreDesignerShapeDeclarations = {
          default: {
            geometry: 'rectangle',
            sizing: {
              mode: 'resizable',
              initialWidth: 240,
              initialHeight: 96,
              minWidth: 180,
              maxWidth: 320,
            },
          },
          unknown: {
            geometry: 'rectangle',
            sizing: { mode: 'fixed', width: 260, height: 76 },
          },
          action: {
            geometry: 'hexagon',
            sizing: { mode: 'fixed', width: 260, height: 76 },
          },
        };
        const resolvedStandaloneShape: CoreWorkflowRendererShape = coreResolveDesignerShape(
          'default',
          closedShapes.default!,
          { width: 100, height: 120 },
        );
        const equalAxisConstraint: CoreWorkflowRendererShapeResizeConstraint = 'equal-axis';
        const constrainedStandaloneSize = coreConstrainWorkflowRendererShapeSize(
          {
            ...resolvedStandaloneShape,
            kind: 'circle',
            resize: {
              minWidth: 80,
              minHeight: 80,
              maxWidth: 160,
              maxHeight: 160,
              constraint: equalAxisConstraint,
            },
          },
          { width: 90, height: 200 },
        );
        if (
          resolvedStandaloneShape.kind !== 'rectangle'
          || constrainedStandaloneSize.width !== 160
          || constrainedStandaloneSize.height !== 160
        ) {
          throw new Error('Packed shape sizing contract diverged');
        }
        if (JSON.stringify(coreShapeKinds) !== JSON.stringify(profileShapeKinds)) {
          throw new Error('Core and profile shape vocabularies diverged');
        }
        if (
          coreShapeDimensionMin !== 1
          || coreShapeDimensionMax !== 1_000_000
          || coreShapeDimensionMin !== profileShapeDimensionMin
          || coreShapeDimensionMax !== profileShapeDimensionMax
        ) {
          throw new Error('Core and profile shape dimension ranges diverged');
        }
        // styles is a required member of ResolvedDesignerTheme: the resolver always emits it (the
        // frozen empty record when the inheritance chain authored no style regions), so a reader never
        // branches on its presence. A hand-built theme has to supply it too.
        const futureCustomTheme: CoreResolvedDesignerTheme = {
          id: 'brand.custom',
          tokens: coreTheme.tokens,
          styles: coreTheme.styles,
        };
        const paintCandidate: string = 'rgb(12, 34, 56)';
        if (!coreIsDesignerThemePaint(paintCandidate)) throw new Error('Expected safe paint');
        const corePaint: CoreDesignerThemePaint = paintCandidate;
        const fontCandidate: string = 'Inter, system-ui, sans-serif';
        if (!profileIsDesignerThemeFontFamily(fontCandidate)) throw new Error('Expected safe font');
        const profileFont: ProfileDesignerThemeFontFamily = fontCandidate;
        const dashCandidate: string = '6, 4';
        if (!coreIsDesignerThemeDashArray(dashCandidate)) throw new Error('Expected safe dash');
        const coreDash: CoreDesignerThemeDashArray = dashCandidate;
        const profilePaintGuard: typeof coreIsDesignerThemePaint = profileIsDesignerThemePaint;
        const coreFontGuard: typeof profileIsDesignerThemeFontFamily = coreIsDesignerThemeFontFamily;
        const profileDashGuard: typeof coreIsDesignerThemeDashArray = profileIsDesignerThemeDashArray;
        const closedThemes: CoreDesignerProfile['themes'] = {
          custom: {
            parentId: 'light',
            tokens: {
              'connection.strokeWidth': 3,
              'focus.ringStyle': 'dashed',
            },
            styles: { node: { borderWidth: 2 } },
          },
        };
        const missingThemeParent: CoreDesignerProfile['themes'] = {
          // @ts-expect-error Custom themes require exactly one parentId.
          custom: { tokens: { 'node.radius': 12 } },
        };
        const arrayThemeParent: CoreDesignerProfile['themes'] = {
          custom: {
            // @ts-expect-error The typed contract rejects runtime multiple-parent arrays.
            parentId: ['light', 'dark'],
          },
        };
        const numericThemeParent: CoreDesignerProfile['themes'] = {
          custom: {
            // @ts-expect-error Theme parentId is a required string.
            parentId: 7,
          },
        };
        const coreInheritanceCodes: readonly CoreDesignerThemeInheritanceErrorCode[] = [
          'DESIGNER_PROFILE_THEME_PARENT_MISSING',
          'DESIGNER_PROFILE_THEME_PARENT_MULTIPLE',
          'DESIGNER_PROFILE_THEME_INHERITANCE_CYCLE',
        ];
        const profileInheritanceCodes: readonly ProfileDesignerThemeInheritanceErrorCode[] =
          coreInheritanceCodes;
        const coreCodesFromProfile: readonly CoreDesignerThemeInheritanceErrorCode[] =
          profileInheritanceCodes;
        // @ts-expect-error Inheritance codes exclude unrelated profile validation failures.
        const unrelatedInheritanceCode: CoreDesignerThemeInheritanceErrorCode = 'DESIGNER_PROFILE_INVALID_INPUT';
        const profileThemes: ProfileDesignerProfile['themes'] = closedThemes;
        const profileThemeResolver: typeof profileResolveDesignerTheme = coreResolveDesignerTheme;
        const coreThemeResolver: typeof coreResolveDesignerTheme = profileResolveDesignerTheme;
        const profileInheritanceErrorClass: typeof ProfileDesignerThemeInheritanceError =
          CoreDesignerThemeInheritanceError;
        const coreInheritanceErrorClass: typeof CoreDesignerThemeInheritanceError =
          ProfileDesignerThemeInheritanceError;
        const resolvedCustomTheme = coreResolveDesignerTheme('custom', closedThemes);
        const customActiveProfile: CoreDesignerProfile = {
          schemaVersion: 1,
          metadata: { id: 'packed-custom', name: 'Packed custom theme' },
          activeThemeId: 'custom',
          themes: closedThemes,
          tokens: {},
          shapes: {},
          nodeRules: [],
          connectivityRules: [],
          canvas: {},
          sampleWorkflows: [],
        };
        const unknownThemeToken: CoreDesignerProfile['themes'] = {
          custom: {
            parentId: 'light',
            tokens: {
              // @ts-expect-error DesignerProfile themes reject unknown semantic tokens.
              'unknown.token': '#ffffff',
            },
          },
        };
        const wrongThemeTokenType: CoreDesignerProfile['themes'] = {
          custom: {
            parentId: 'light',
            tokens: {
              // @ts-expect-error Numeric semantic tokens cannot receive strings.
              'connection.strokeWidth': 'wide',
            },
          },
        };
        const wrongThemeTokenEnum: CoreDesignerProfile['themes'] = {
          custom: {
            parentId: 'light',
            tokens: {
              // @ts-expect-error Closed semantic-token enums reject arbitrary strings.
              'focus.ringStyle': 'sparkle',
            },
          },
        };
        const extraThemeField: CoreDesignerProfile['themes'] = {
          custom: {
            parentId: 'light',
            // @ts-expect-error Theme declarations are closed.
            extra: true,
          },
        };
        const unknownThemeRegion: CoreDesignerProfile['themes'] = {
          custom: {
            parentId: 'light',
            styles: {
              // @ts-expect-error Theme style regions are closed.
              '.node:hover': { color: '#ffffff' },
            },
          },
        };
        const unknownThemeProperty: CoreDesignerProfile['themes'] = {
          custom: {
            parentId: 'light',
            styles: {
              node: {
                // @ts-expect-error Theme style properties are closed.
                position: 'fixed',
              },
            },
          },
        };
        const booleanThemeValue: CoreDesignerProfile['themes'] = {
          custom: {
            parentId: 'light',
            styles: {
              node: {
                // @ts-expect-error Style value types match their runtime grammar.
                opacity: true,
              },
            },
          },
        };
        const wrongThemeEnum: CoreDesignerProfile['themes'] = {
          custom: {
            parentId: 'light',
            styles: {
              node: {
                // @ts-expect-error Closed style enums reject arbitrary strings.
                borderStyle: 'groove',
              },
            },
          },
        };
        const wrongFontStyleEnum: CoreDesignerProfile['themes'] = {
          custom: {
            parentId: 'light',
            styles: {
              node: {
                // @ts-expect-error Closed fontStyle enum rejects arbitrary strings.
                fontStyle: 'slanted',
              },
            },
          },
        };
        const wrongFontWeightEnum: CoreDesignerProfile['themes'] = {
          custom: {
            parentId: 'light',
            styles: {
              node: {
                // @ts-expect-error Closed fontWeight enum rejects arbitrary strings.
                fontWeight: 'semibold',
              },
            },
          },
        };
        const wrongLineCapEnum: CoreDesignerProfile['themes'] = {
          custom: {
            parentId: 'light',
            styles: {
              connection: {
                // @ts-expect-error Closed strokeLineCap enum rejects arbitrary strings.
                strokeLineCap: 'flat',
              },
            },
          },
        };
        const wrongLineJoinEnum: CoreDesignerProfile['themes'] = {
          custom: {
            parentId: 'light',
            styles: {
              connection: {
                // @ts-expect-error Closed strokeLineJoin enum rejects arbitrary strings.
                strokeLineJoin: 'curve',
              },
            },
          },
        };
        const wrongTextDecorationEnum: CoreDesignerProfile['themes'] = {
          custom: {
            parentId: 'light',
            styles: {
              nodeTitle: {
                // @ts-expect-error Closed textDecoration enum rejects arbitrary strings.
                textDecoration: 'blink',
              },
            },
          },
        };
        const wrongTextTransformEnum: CoreDesignerProfile['themes'] = {
          custom: {
            parentId: 'light',
            styles: {
              nodeTitle: {
                // @ts-expect-error Closed textTransform enum rejects arbitrary strings.
                textTransform: 'small-caps',
              },
            },
          },
        };
        const unsafePaintType: CoreDesignerProfile['themes'] = {
          custom: {
            parentId: 'light',
            styles: {
              node: {
                // @ts-expect-error Paint strings use the safe public literal grammar.
                color: 'red',
              },
            },
          },
        };
        const unsafeFontType: CoreDesignerProfile['themes'] = {
          custom: {
            parentId: 'light',
            styles: {
              node: {
                // @ts-expect-error Font-family strings require runtime narrowing to the safe brand.
                fontFamily: 'url(evil)',
              },
            },
          },
        };
        const unsafeDashType: CoreDesignerProfile['themes'] = {
          custom: {
            parentId: 'light',
            styles: {
              connection: {
                // @ts-expect-error Dash strings require runtime narrowing to the safe brand.
                strokeDashArray: '6 nope',
              },
            },
          },
        };
        const malformedHashType: CoreDesignerProfile['themes'] = {
          custom: {
            parentId: 'light',
            styles: {
              node: {
                // @ts-expect-error Paint strings require validated narrowing, including hash shape.
                color: '#12',
              },
            },
          },
        };
        void profileThemes;
        void unknownThemeToken;
        void wrongThemeTokenType;
        void wrongThemeTokenEnum;
        void extraThemeField;
        void unknownThemeRegion;
        void unknownThemeProperty;
        void booleanThemeValue;
        void wrongThemeEnum;
        void wrongFontStyleEnum;
        void wrongFontWeightEnum;
        void wrongLineCapEnum;
        void wrongLineJoinEnum;
        void wrongTextDecorationEnum;
        void wrongTextTransformEnum;
        void unsafePaintType;
        void unsafeFontType;
        void unsafeDashType;
        void malformedHashType;
        void corePaint;
        void profileFont;
        void coreDash;
        void profilePaintGuard;
        void coreFontGuard;
        void profileDashGuard;
        void profileThemeResolver;
        void coreThemeResolver;
        void profileInheritanceErrorClass;
        void coreInheritanceErrorClass;
        void resolvedCustomTheme;
        void customActiveProfile;
        void missingThemeParent;
        void arrayThemeParent;
        void numericThemeParent;
        void coreInheritanceCodes;
        void profileInheritanceCodes;
        void coreCodesFromProfile;
        void unrelatedInheritanceCode;

        const modelInputFromCore: ModelWorkflowInput = coreInput;
        const coreInputFromModel: CoreWorkflowInput = modelInput;
        const modelDesignFromCore: ModelWorkflowDesign = coreDesign;
        const coreDesignFromModel: CoreWorkflowDesign = modelDesign;
        const modelNavigationFromCore: ModelWorkflowNavigationRequest = coreNavigation;
        const coreNavigationFromModel: CoreWorkflowNavigationRequest = modelNavigation;
        const modelPresentationFromCore: ModelWorkflowPresentationState = corePresentation;
        const corePresentationFromModel: CoreWorkflowPresentationState = modelPresentation;
        const modelStoreFromCore: ModelDesignStore = coreStore;
        const coreStoreFromModel: CoreDesignStore = modelStore;
        const profileYamlFailureFromCore: ProfileDesignerProfileImportFailure = coreYamlFailure;
        const coreYamlFailureFromProfile: CoreDesignerProfileImportFailure = profileYamlFailure;
        const profileYamlPreviewFromCore: ProfileDesignerProfileImportPreview = coreYamlPreview;
        const coreYamlPreviewFromProfile: CoreDesignerProfileImportPreview = profileYamlPreview;
        const profileYamlResultFromCore: ProfileDesignerProfileImportResult = coreYamlResult;
        const coreYamlResultFromProfile: CoreDesignerProfileImportResult = profileYamlResult;
        const profileYamlSuccessFromCore: ProfileDesignerProfileImportSuccess = coreYamlSuccess;
        const coreYamlSuccessFromProfile: CoreDesignerProfileImportSuccess = profileYamlSuccess;
        const profileThemeFromCore: ProfileResolvedDesignerTheme = coreTheme;
        const coreThemeFromProfile: CoreResolvedDesignerTheme = profileTheme;
        const modelNormalizer: typeof modelNormalizeWorkflowInput = coreNormalizeWorkflowInput;
        const coreNormalizer: typeof coreNormalizeWorkflowInput = modelNormalizeWorkflowInput;
        const modelEditor: typeof modelApplyPresentationEdit = coreApplyPresentationEdit;
        const coreEditor: typeof coreApplyPresentationEdit = modelApplyPresentationEdit;
        const profileExporter: typeof profileExportDesignerProfileYaml = coreExportDesignerProfileYaml;
        const coreExporter: typeof coreExportDesignerProfileYaml = profileExportDesignerProfileYaml;
        const profileImporter: typeof profilePrepareDesignerProfileYamlImport =
          corePrepareDesignerProfileYamlImport;
        const coreImporter: typeof corePrepareDesignerProfileYamlImport =
          profilePrepareDesignerProfileYamlImport;
        const profileActivator: typeof profileActivateDesignerProfileImport =
          coreActivateDesignerProfileImport;
        const coreActivator: typeof coreActivateDesignerProfileImport =
          profileActivateDesignerProfileImport;
        const compiled = await coreCompile({
          profile: {
            schemaVersion: 1,
            metadata: { id: 'packed', name: 'Packed consumer' },
            activeThemeId: 'light',
            themes: {},
            tokens: {},
            shapes: closedShapes,
            nodeRules: [{
              id: 'root-action',
              enabled: true,
              priority: 10,
              matcher: { rootStep: true },
              result: {
                shapeId: 'action',
                contentKey: 'root-card',
                styleKey: 'root-style',
                connectivityKey: 'root-flow',
                semanticRole: 'entry',
              },
              description: 'Classify the packed root step',
            }],
            connectivityRules: [],
            canvas: {},
            sampleWorkflows: [],
          },
          workflow: {
            id: 'packed-workflow',
            name: 'Packed workflow',
            steps: [{ id: 'start', rootStep: true }],
          },
          design: {
            schemaVersion: 1,
            workflowPath: ['packed-workflow'],
            nodes: {},
            edges: {},
          },
          registrations: [{
            hostId: 'packed-host',
            routeId: 'packed-route',
            protocolVersion: 1,
            adapter: { id: 'packed-adapter', protocolVersion: 1, capabilities: [] },
          }],
        });
        const canonicalProfileYaml = coreExportDesignerProfileYaml({
          schemaVersion: 1,
          metadata: { id: 'packed', name: 'Packed consumer' },
          activeThemeId: 'light',
          themes: {},
          tokens: {},
          shapes: closedShapes,
          nodeRules: [],
          connectivityRules: [],
          canvas: {},
          sampleWorkflows: [],
        });
        const preparedProfile = corePrepareDesignerProfileYamlImport(canonicalProfileYaml);
        if (!preparedProfile.ok) throw new Error('Installed YAML contract rejected valid input');
        const activatedProfile = coreActivateDesignerProfileImport(
          preparedProfile.preview.profile,
          preparedProfile.preview,
        );
        if (activatedProfile !== preparedProfile.preview.profile) {
          throw new Error('Installed activation contract replaced the validated snapshot');
        }
        if (!compiled.ok) throw new Error('Installed compiler contract rejected valid input');
        const resolvedSceneTheme: CoreResolvedDesignerTheme = compiled.scene.theme;
        const resolvedSceneShape: CoreWorkflowRendererShape | undefined =
          compiled.scene.nodes[0]?.shape;
        if (
          resolvedSceneShape?.id !== 'action'
          || resolvedSceneShape.kind !== 'hexagon'
          || resolvedStandaloneShape.size.width !== 180
          || compiled.scene.nodes[0]?.classification.contentKey !== 'root-card'
        ) {
          throw new Error('Installed shape and classification contracts did not resolve declared policy');
        }

        if (
          RULE_INPUT_SNAPSHOT_SCHEMA_VERSION !== 1
          || RULE_INPUT_SNAPSHOT_WORKFLOW_FIELDS.join(',') !==
            'id,key,name,routingFamily,entryStepIdentity'
          || RULE_INPUT_SNAPSHOT_EXTENSION_FIELDS.length !== 10
          || RULE_INPUT_SNAPSHOT_EXTENSION_FIELDS.join(',') !==
            'name,data,input,inputs,metadata,true,false,cases,onFailure,onCancelled'
          || coreDesignerLimits.schemaVersion !== 1
          || coreDesignerLimits.maxJsonataRules !== 256
          || coreDesignerLimits.maxExpressionBytes !== 16 * 1024
          || coreDesignerLimits.maxTotalExpressionBytes !== 256 * 1024
          || coreDesignerLimits.maxRuleInputSnapshotBytes !== 256 * 1024
          || coreDesignerLimits.maxRuleInputSnapshotDepth !== 16
          || coreDesignerLimits.maxRuleInputSnapshotItems !== 4_096
          || coreDesignerLimits.maxClassificationOperations !== 65_536
          || coreDesignerLimits.maxClassificationAllocations !== 65_536
          || coreDesignerLimits.maxConnectivityOperations !== 65_536
          || coreDesignerLimits.maxConnectivityTraceAllocations !== 32_768
          || coreDesignerLimits.maxDiagnosticDetailReferences !== 16_384
          || !snapshotResult.ok
          || snapshotFailureCode !== 'DESIGNER_RULE_INPUT_REFLECTION_FAILED'
        ) {
          throw new Error('Installed rule input snapshot contract is incomplete');
        }
        void [
          modelInputFromCore, coreInputFromModel, modelDesignFromCore, coreDesignFromModel,
          modelNavigationFromCore, coreNavigationFromModel,
          modelPresentationFromCore, corePresentationFromModel,
          modelStoreFromCore, coreStoreFromModel,
          modelNormalizer, coreNormalizer, modelEditor, coreEditor,
          profileExporter, coreExporter, profileImporter, coreImporter, profileActivator, coreActivator,
          profileYamlFailureFromCore, coreYamlFailureFromProfile,
          profileYamlPreviewFromCore, coreYamlPreviewFromProfile,
          profileYamlResultFromCore, coreYamlResultFromProfile,
          profileYamlSuccessFromCore, coreYamlSuccessFromProfile,
          profileThemeFromCore, coreThemeFromProfile, resolvedSceneTheme, futureCustomTheme, themeTypesMatch,
          shapeTypesMatch, nodeRuleTypesMatch, closedNodeMatcher, unknownNodeMatcher,
          nodeClassification, unknownNodeClassification, rendererNodeClassification,
          rendererNodeClassificationRequired, invalidRendererNode,
          nodeRuleDeclaration, nodeRuleDeclarations, nodeRuleProvenance,
          rendererNodeRuleProvenance, ruleInputSnapshot,
          resolvedSceneShape, resolvedStandaloneShape, coreShapeKinds, profileShapeKinds,
          compiled.scene, canonicalProfileYaml, activatedProfile,
        ];
      `);
      execFileSync(process.execPath, [
        resolve(process.cwd(), 'node_modules/typescript/bin/tsc'),
        '--noEmit',
        '--strict',
        '--skipLibCheck',
        '--target', 'ESNext',
        '--module', 'NodeNext',
        '--moduleResolution', 'NodeNext',
        consumerPath,
      ], { cwd: consumerRoot, stdio: 'pipe' });
      const runtimeOutput = execFileSync(process.execPath, [
        '--input-type=module',
        '--eval',
        `
          // Dynamic by design: exercise the installed tarball through package-name resolution.
          const core = await import('@beehexa/workflow-designer-core');
          const profile = await import('@beehexa/workflow-designer-profile');
          const normalized = core.normalizeWorkflowInput({
            schemaVersion: 1,
            workflowRef: { namespace: 'atdd', projectScope: 'packed', id: 'workflow' },
            revision: '1',
            nodes: [],
            edges: [],
          });
          const packedProfile = {
            schemaVersion: 1,
            metadata: { id: 'packed', name: 'Packed consumer' },
            activeThemeId: 'packed',
            themes: {
              packed: {
                parentId: 'light',
                tokens: { 'connection.strokeWidth': 3 },
                styles: { node: { borderStyle: 'double' } },
              },
            },
            tokens: {},
            shapes: {
              default: {
                geometry: 'rectangle',
                sizing: { mode: 'fixed', width: 260, height: 76 },
              },
              unknown: {
                geometry: 'rectangle',
                sizing: { mode: 'fixed', width: 260, height: 76 },
              },
              action: {
                geometry: 'hexagon',
                sizing: { mode: 'fixed', width: 260, height: 76 },
              },
            },
            nodeRules: [{
              id: 'packed-jsonata',
              enabled: true,
              priority: 100,
              classifier: {
                language: 'jsonata',
                expression: 'fields.rootStep.value = true ? {"shapeId":"action","semanticRole":"packed-jsonata"} : null',
              },
              description: 'Execute JSONata from the installed core tarball',
            }],
            connectivityRules: [],
            canvas: {},
            sampleWorkflows: [],
          };
          const compiled = await core.compile({
            profile: packedProfile,
            workflow: {
              id: 'packed-workflow',
              name: 'Packed workflow',
              steps: [{ id: 'start', rootStep: true }],
            },
            design: {
              schemaVersion: 1,
              workflowPath: ['packed-workflow'],
              nodes: {},
              edges: {},
            },
            registrations: [{
              hostId: 'packed-host',
              routeId: 'packed-route',
              protocolVersion: 1,
              adapter: { id: 'packed-adapter', protocolVersion: 1, capabilities: [] },
            }],
          });
          let evaluatorSubpathRejected = false;
          try {
            // Dynamic by design: only package-name resolution can prove the subpath is not exported.
            await import('@beehexa/workflow-designer-profile/internal/jsonata-evaluator');
          } catch (error) {
            evaluatorSubpathRejected = error?.code === 'ERR_PACKAGE_PATH_NOT_EXPORTED';
          }
          const resolvedDark = profile.resolveBuiltInDesignerTheme('dark');
          profile.assertBuiltInDesignerThemeId('light');
          const validatedDeclarations = profile.validateDesignerThemeDeclarations(packedProfile.themes);
          const resolvedPacked = profile.resolveDesignerTheme('packed', validatedDeclarations);
          let inheritanceError;
          try {
            core.resolveDesignerTheme('broken', {
              broken: { parentId: 'missing-base' },
            });
          } catch (error) {
            inheritanceError = error;
          }
          const portablePackedProfile = JSON.parse(JSON.stringify(packedProfile));
          const canonicalYaml = core.exportDesignerProfileYaml(portablePackedProfile);
          const preparedProfile = core.prepareDesignerProfileYamlImport(canonicalYaml);
          if (!preparedProfile.ok) throw new Error('Installed YAML contract rejected valid input');
          const activatedProfile = core.activateDesignerProfileImport(
            portablePackedProfile,
            preparedProfile.preview,
          );
          const reexportedYaml = core.exportDesignerProfileYaml(activatedProfile);
          const yamlStable = canonicalYaml.length === reexportedYaml.length
            && canonicalYaml.every((byte, index) => byte === reexportedYaml[index]);
          process.stdout.write(JSON.stringify({
            normalizedOk: normalized.ok,
            compiledOk: compiled.ok,
            compiledNodes: compiled.scene?.nodes.length,
            compiledDiagnostics: compiled.ok ? compiled.scene.diagnostics : compiled.diagnostics,
            yamlActivatedExactSnapshot: activatedProfile === preparedProfile.preview.profile,
            yamlStable,
            compiledThemeId: compiled.scene?.theme.id,
            compiledShapeId: compiled.scene?.nodes[0]?.classification.shapeId,
            compiledSemanticRole: compiled.scene?.nodes[0]?.classification.semanticRole,
            evaluatorSubpathRejected,
            darkThemeAnchor: resolvedDark.tokens['canvas.background'],
            resolvedCustomAnchor: resolvedPacked.tokens['connection.strokeWidth'],
            inheritanceError: inheritanceError instanceof profile.DesignerThemeInheritanceError
              ? {
                  code: inheritanceError.code,
                  path: inheritanceError.path,
                  involvedThemeIds: inheritanceError.involvedThemeIds,
                  inheritancePath: inheritanceError.inheritancePath,
                  arraysFrozen: Object.isFrozen(inheritanceError.involvedThemeIds)
                    && Object.isFrozen(inheritanceError.inheritancePath),
                }
              : null,
            themeApiIdentity: core.DESIGNER_BUILT_IN_THEMES === profile.DESIGNER_BUILT_IN_THEMES,
            vocabularyVersion: core.DESIGNER_THEME_VOCABULARY_VERSION,
            builtInIds: profile.BUILT_IN_DESIGNER_THEME_IDS.join('|'),
            semanticKeys: core.DESIGNER_SEMANTIC_TOKEN_KEYS.join('|'),
            styleProperties: profile.DESIGNER_THEME_STYLE_PROPERTIES.join('|'),
            styleRegions: core.DESIGNER_THEME_STYLE_REGIONS.join('|'),
            helpersAgree: core.isBuiltInDesignerThemeId('dark')
              && !profile.isBuiltInDesignerThemeId('custom')
              && core.isDesignerSemanticTokenKey('connection.marker.fill')
              && !profile.isDesignerSemanticTokenKey('unknown.token'),
            validatedDeclarationKeys: Object.keys(validatedDeclarations).join('|'),
            compiledThemeFrozen: Object.isFrozen(compiled.scene?.theme)
              && Object.isFrozen(compiled.scene?.theme.tokens),
            resolvedDarkFrozen: Object.isFrozen(resolvedDark) && Object.isFrozen(resolvedDark.tokens),
            registriesFrozen: Object.isFrozen(profile.DESIGNER_BUILT_IN_THEMES)
              && Object.isFrozen(profile.DESIGNER_BUILT_IN_THEMES.light)
              && Object.isFrozen(profile.DESIGNER_BUILT_IN_THEMES.light.tokens)
              && Object.isFrozen(profile.DESIGNER_BUILT_IN_THEMES.dark)
              && Object.isFrozen(profile.DESIGNER_BUILT_IN_THEMES.dark.tokens),
            namedRuntimeIdentity: core.DESIGNER_SEMANTIC_TOKEN_KEYS
                === profile.DESIGNER_SEMANTIC_TOKEN_KEYS
              && core.DESIGNER_THEME_STYLE_PROPERTIES
                === profile.DESIGNER_THEME_STYLE_PROPERTIES
              && core.DESIGNER_THEME_STYLE_REGIONS === profile.DESIGNER_THEME_STYLE_REGIONS
              && core.resolveBuiltInDesignerTheme === profile.resolveBuiltInDesignerTheme
              && core.resolveDesignerTheme === profile.resolveDesignerTheme
              && core.DesignerThemeInheritanceError === profile.DesignerThemeInheritanceError
              && core.isDesignerThemePaint === profile.isDesignerThemePaint
              && core.isDesignerThemeFontFamily === profile.isDesignerThemeFontFamily
              && core.isDesignerThemeDashArray === profile.isDesignerThemeDashArray,
            themeValueGuards: core.isDesignerThemePaint('rgb(12, 34, 56)')
              && profile.isDesignerThemePaint('#abc')
              && !core.isDesignerThemePaint('#12')
              && !profile.isDesignerThemePaint('CurrentColor')
              && core.isDesignerThemeFontFamily('Inter, system-ui, sans-serif')
              && !profile.isDesignerThemeFontFamily('url(evil)')
              && core.isDesignerThemeDashArray('6, 4')
              && !profile.isDesignerThemeDashArray('6,,4'),
          }));
        `,
      ], {
        cwd: consumerRoot,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      // The installed program above emits this JSON object; retain diagnostics on failure.
      const { compiledDiagnostics, ...consumerResult } = row(JSON.parse(runtimeOutput));
      expect(consumerResult, JSON.stringify(compiledDiagnostics)).toEqual({
        normalizedOk: true,
        compiledOk: true,
        compiledNodes: 1,
        compiledThemeId: 'packed',
        compiledShapeId: 'action',
        compiledSemanticRole: 'packed-jsonata',
        evaluatorSubpathRejected: true,
        darkThemeAnchor: '#0b1020',
        resolvedCustomAnchor: 3,
        inheritanceError: {
          code: 'DESIGNER_PROFILE_THEME_PARENT_MISSING',
          path: '$["themes"]["broken"]["parentId"]',
          involvedThemeIds: ['broken', 'missing-base'],
          inheritancePath: ['broken', 'missing-base'],
          arraysFrozen: true,
        },
        themeApiIdentity: true,
        vocabularyVersion: 1,
        builtInIds: 'light|dark',
        semanticKeys: [
          'canvas.background', 'canvas.grid.dot', 'canvas.minimap.background',
          'canvas.controls.background', 'canvas.controls.border', 'canvas.controls.icon',
          'node.background', 'node.border', 'node.shadow', 'node.radius',
          'node.leadingIcon.background', 'node.leadingIcon.foreground',
          'node.trailingIcon.background', 'node.trailingIcon.foreground',
          'node.eyebrow.text', 'node.title.text', 'node.body.text',
          'node.badge.background', 'node.badge.text',
          'typography.fontFamily', 'typography.fontSize', 'typography.fontWeight',
          'typography.lineHeight', 'connection.stroke', 'connection.strokeWidth',
          'connection.label.background', 'connection.label.text', 'connection.marker.fill',
          'handle.background', 'handle.border', 'selection.outline', 'focus.outline',
          'focus.ringStyle', 'resize.handle.background', 'resize.handle.border',
          'diagnostic.warning.background', 'diagnostic.warning.border', 'diagnostic.warning.text',
          'diagnostic.error.background', 'diagnostic.error.border', 'diagnostic.error.text',
          'diagnostic.conflict.background', 'diagnostic.conflict.border', 'diagnostic.conflict.text',
        ].join('|'),
        styleProperties: [
          'backgroundColor', 'borderColor', 'borderStyle', 'borderWidth', 'color',
          'fontFamily', 'fontSize', 'fontStyle', 'fontWeight', 'lineHeight', 'opacity',
          'shadowBlur', 'shadowColor', 'shadowOffsetX', 'shadowOffsetY', 'strokeColor',
          'strokeDashArray', 'strokeLineCap', 'strokeLineJoin', 'strokeWidth',
          'textDecoration', 'textTransform',
        ].join('|'),
        styleRegions: [
          'canvas', 'canvasGrid', 'minimap', 'controls', 'node', 'nodeLeadingIcon',
          'nodeEyebrow', 'nodeTitle', 'nodeBody', 'nodeTrailingIcon', 'nodeBadge',
          'nodePort', 'nodeResizeHandle', 'connection', 'connectionLabel',
          'connectionMarker', 'selection', 'focus', 'diagnosticWarning',
          'diagnosticError', 'diagnosticConflict',
        ].join('|'),
        helpersAgree: true,
        validatedDeclarationKeys: 'packed',
        compiledThemeFrozen: true,
        resolvedDarkFrozen: true,
        registriesFrozen: true,
        namedRuntimeIdentity: true,
        themeValueGuards: true,
        yamlActivatedExactSnapshot: true,
        yamlStable: true,
      });
    } finally {
      rmSync(consumerRoot, { recursive: true, force: true });
    }
  }, 180_000);


  it('imports in Node without consulting browser globals or starting background work (AC4)', () => {
    const output = execFileSync(process.execPath, [
      '--input-type=module',
      '--eval',
      `
        for (const name of ['window', 'document', 'indexedDB']) {
          Object.defineProperty(globalThis, name, {
            configurable: true,
            get: () => { throw new Error(\`import accessed \${name}\`); },
          });
        }
        for (const name of ['setTimeout', 'setInterval', 'queueMicrotask']) {
          Object.defineProperty(globalThis, name, {
            configurable: true,
            value: () => { throw new Error(\`import scheduled \${name}\`); },
          });
        }
        // Dynamic by design: a fresh Node process must exercise package-root resolution.
        const imported = await import('@beehexa/workflow-designer-core');
        if (typeof imported.defineWorkflow !== 'function') {
          throw new Error('core public surface did not load');
        }
        process.stdout.write('ok');
      `,
    ], {
      cwd: process.cwd(),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    expect(output).toBe('ok');
  });

  it('runs design, memory-store, and facade operations entirely through core (AC4)', async () => {
    const coreApi = await loadCore();
    const design = coreApi.defineWorkflowDesign({
      schemaVersion: 1,
      workflowPath: ['root'],
      nodes: {},
      edges: {},
    });
    const store = coreApi.createMemoryDesignStore();
    await store.save(['root'], design);
    const loaded = await store.load(['root']);

    expect(loaded).toEqual(design);
    expect(loaded).not.toBe(design);

    const facade = coreApi.createWorkflowDesignerFacade({
      initialDesign: loaded!,
      topology: { nodes: [], edges: [], workflows: [] },
      layoutRequest: {} as never,
      navigationRequest: {} as never,
      handlers: coreApi.defineWorkflowInteractionHandlers({}),
      capabilities: {
        moveNode: false,
        resizeNode: false,
        editWaypoints: false,
        editNodeStyle: false,
        editEdgeStyle: false,
        collapseWorkflow: false,
      },
    });
    expect(facade.getCurrentDesign()).toEqual(loaded);
    expect(facade.resetDesign()).toEqual(design);
    facade.dispose();
    await store.close();
  });

  it('keeps IndexedDB lookup lazy and reports unavailability only on an operation (AC4)', async () => {
    const coreApi = await loadCore();
    const priorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
    let reads = 0;
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      get: () => {
        reads += 1;
        return undefined;
      },
    });

    try {
      const store = coreApi.createIndexedDbDesignStore();
      expect(reads).toBe(0);

      await expect(store.load(['root'])).rejects.toMatchObject({
        name: 'DesignStoreError',
        code: 'DESIGN_STORE_INDEXEDDB_UNAVAILABLE',
        operation: 'load',
      });
      expect(reads).toBe(1);
      await store.close();
    } finally {
      restoreGlobal('indexedDB', priorDescriptor);
    }
  });

  it('supports package-name runtime imports as a clean external consumer (AC5)', () => {
    const output = execFileSync(process.execPath, [
      '--input-type=module',
      '--eval',
      `
        // Dynamic by design: this scenario verifies a package-name import boundary.
        const core = await import('@beehexa/workflow-designer-core');
        const normalized = core.normalizeWorkflowInput({
          schemaVersion: 1,
          workflowRef: { namespace: 'atdd', projectScope: 'consumer', id: 'workflow' },
          revision: '1',
          nodes: [],
          edges: [],
        });
        process.stdout.write(JSON.stringify({ ok: normalized.ok }));
      `,
    ], {
      cwd: process.cwd(),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    expect(JSON.parse(output)).toEqual({ ok: true });
  });

  it('adds no default export, CommonJS branch, framework surface, or renderer peer (AC6)', async () => {
    const manifest = readJson(resolve(packageRoot, 'package.json'));
    const coreApi = await loadCore();
    const exportNames = Object.keys(coreApi);
    const peerNames = Object.keys(row(manifest.peerDependencies ?? {}));

    expect(exportNames).not.toContain('default');
    expect(exportNames.filter(name => /(?:vue|react|vscode|template|playground)/i.test(name)))
      .toEqual([]);
    expect(peerNames).toEqual([]);
    expect(row(row(manifest.exports)['.']).require).toBeUndefined();
    expect(manifest.module).toBeUndefined();
    expect(manifest.browser).toBeUndefined();
  });
});
