import {
  DESIGNER_PROFILE_LIMITS,
  defineWorkflowDesign,
  exportDesignerProfileYaml,
  prepareDesignerYamlDocumentImport,
  type DesignerDiagnostic,
} from '@beehexa/workflow-designer-core';
import { canonicalJsonBytes, createWorkflowDesignerBundleCodec } from './profileBundleCodec.js';
import {
  createProfileSampleBundleExchangeSession,
  type ProfileSampleBundleExchangeSession,
  type ProfileSampleBundleImportPreview,
} from './profileSampleBundles.js';
import type { PlaygroundProfileStudioSession } from './profileStudios.js';
import type { PlaygroundSampleStep } from './sampleWorkflowComposition.js';
import type { PlaygroundWorkspaceHistorySession, PlaygroundWorkspaceReplacementPreview } from './workspaceHistory.js';
import { profileStudioWorkspaceControls } from './workspaceSessionCoordination.js';

export const PLAYGROUND_CONFIGURATION_FILENAMES = Object.freeze(['designer.yaml', 'workflow-design.json'] as const);
export const PLAYGROUND_CONFIGURATION_MAX_FILE_BYTES = DESIGNER_PROFILE_LIMITS.maxYamlBytes;

/** Finished configuration excludes the consumer's WorkflowDefinition and every host registration. */
export interface PlaygroundConfigurationFile {
  readonly name: string;
  readonly bytes: Uint8Array;
}

/** Issued capability: activation requires this exact, uncancelled, revision-current preview. */
export interface PlaygroundConfigurationImportPreview {
  readonly profileSchemaVersion: number;
  readonly designSchemaVersion: number;
  readonly workflowPath: readonly string[];
  readonly diagnostics: readonly DesignerDiagnostic[];
}

export type PlaygroundConfigurationImportResult =
  | Readonly<{ ok: true; preview: PlaygroundConfigurationImportPreview }>
  | Readonly<{ ok: false; reason: string }>;
export type PlaygroundConfigurationActivationResult =
  | Readonly<{ ok: true }>
  | Readonly<{ ok: false; reason: string }>;

export interface PlaygroundConfigurationExchangeSession {
  readonly exportFiles: () => readonly PlaygroundConfigurationFile[];
  readonly prepareImport: (files: readonly PlaygroundConfigurationFile[]) => Promise<PlaygroundConfigurationImportResult>;
  readonly activateImport: (preview: PlaygroundConfigurationImportPreview) => Promise<PlaygroundConfigurationActivationResult>;
  readonly cancelImport: (preview: PlaygroundConfigurationImportPreview) => void;
}

/** Two files, two schema versions, one transaction. Existing sample bundle membership stays unchanged. */
export const createPlaygroundConfigurationExchangeSession = <TStep extends PlaygroundSampleStep>(options: Readonly<{
  historySession: PlaygroundWorkspaceHistorySession<TStep>;
  studioSession: PlaygroundProfileStudioSession<TStep>;
}>): PlaygroundConfigurationExchangeSession => {
  const history = options.historySession;
  const controls = profileStudioWorkspaceControls(options.studioSession);
  if (controls === null || options.studioSession.getView()?.snapshot !== history.getView().snapshot) {
    throw new TypeError('Configuration exchange requires the workspace transaction owner and its profile studio.');
  }
  const previews = new WeakMap<PlaygroundConfigurationImportPreview, Readonly<{
    exchange: ProfileSampleBundleExchangeSession;
    profilePreview: ProfileSampleBundleImportPreview;
    replacement: PlaygroundWorkspaceReplacementPreview<TStep>;
  }>>();

  return Object.freeze<PlaygroundConfigurationExchangeSession>({
    exportFiles: () => {
      const snapshot = history.getView().snapshot;
      const profile = controls.getPortableProfileSource(snapshot);
      if (profile === null) throw new TypeError('designer.yaml: accepted portable profile is unavailable.');
      const profileBytes = exportDesignerProfileYaml(profile);
      const designBytes = canonicalJsonBytes(defineWorkflowDesign(snapshot.state.design));
      // Apply the same bounded inert-document policy on both sides of the file boundary, including extensions.
      const portable = prepareDesignerYamlDocumentImport(designBytes);
      if (!portable.ok) throw new TypeError(`workflow-design.json: ${portable.diagnostics[0]?.safeMessage ?? 'nonportable design.'}`);
      return Object.freeze([
        Object.freeze({ name: PLAYGROUND_CONFIGURATION_FILENAMES[0], bytes: profileBytes }),
        Object.freeze({ name: PLAYGROUND_CONFIGURATION_FILENAMES[1], bytes: designBytes }),
      ]);
    },
    prepareImport: async files => {
      if (files.length !== 2 || PLAYGROUND_CONFIGURATION_FILENAMES.some(name => files.filter(file => file.name === name).length !== 1)) {
        return Object.freeze({ ok: false, reason: 'Select exactly two files: designer.yaml and workflow-design.json; no missing, duplicate or extra files.' });
      }
      const documents: unknown[] = [];
      for (const name of PLAYGROUND_CONFIGURATION_FILENAMES) {
        const file = files.find(file => file.name === name)!;
        if (file.bytes.byteLength > PLAYGROUND_CONFIGURATION_MAX_FILE_BYTES) {
          return Object.freeze({ ok: false, reason: `${name}: file exceeds the ${PLAYGROUND_CONFIGURATION_MAX_FILE_BYTES}-byte limit.` });
        }
        const parsed = prepareDesignerYamlDocumentImport(file.bytes);
        if (!parsed.ok) return Object.freeze({ ok: false, reason: `${name}: ${parsed.diagnostics[0]?.safeMessage ?? 'invalid inert document.'}` });
        documents.push(parsed.value);
      }
      let design;
      try {
        design = defineWorkflowDesign(documents[1]);
      } catch (error) {
        return Object.freeze({ ok: false, reason: `workflow-design.json: ${error instanceof Error ? error.message : 'invalid WorkflowDesign.'}` });
      }
      const view = history.getView();
      const snapshot = view.snapshot;
      if (design.workflowPath.length !== snapshot.state.design.workflowPath.length
        || !design.workflowPath.every((segment, index) => segment === snapshot.state.design.workflowPath[index])) {
        return Object.freeze({ ok: false, reason: 'workflow-design.json: workflowPath does not match the consumer-owned workflow. Supply its matching workflow source before importing.' });
      }
      const profile = controls.getPortableProfileSource(snapshot);
      if (profile === null) return Object.freeze({ ok: false, reason: 'designer.yaml: accepted portable profile is unavailable.' });
      const exchange = createProfileSampleBundleExchangeSession({
        initialState: { profile: profile as Readonly<Record<string, unknown>>, samples: [] }, codec: createWorkflowDesignerBundleCodec(),
      });
      // Adapt the already parsed file into the existing profile-only exchange; no new profile activation path.
      const imported = exchange.prepareImport(canonicalJsonBytes({ schemaVersion: 1, kind: 'profile-only', members: [
        { path: 'designer.yaml', section: 'profile', value: documents[0] },
      ] }));
      if (!imported.ok) return Object.freeze({ ok: false, reason: `designer.yaml: ${imported.diagnostics[0]?.safeMessage ?? 'profile refused.'}` });
      const replacement = await history.previewReplacement({ profile: imported.preview.sections.profile, workflow: snapshot.state.workflow, design });
      if (!replacement.ok) return Object.freeze({ ok: false, reason: `designer.yaml / workflow-design.json: ${replacement.diagnostics[0]?.safeMessage ?? 'configuration could not resolve against the consumer workflow.'}` });
      if (history.getView().revision !== view.revision) {
        return Object.freeze({ ok: false, reason: 'designer.yaml / workflow-design.json: workspace changed while preparing the preview. Preview the files again; last-valid state is unchanged.' });
      }
      const preview: PlaygroundConfigurationImportPreview = Object.freeze({
        profileSchemaVersion: Number(imported.preview.sections.profile!.schemaVersion),
        designSchemaVersion: design.schemaVersion,
        workflowPath: design.workflowPath,
        diagnostics: replacement.preview.diagnostics,
      });
      previews.set(preview, Object.freeze({ exchange, profilePreview: imported.preview, replacement: replacement.preview }));
      return Object.freeze({ ok: true, preview });
    },
    activateImport: async preview => {
      const record = previews.get(preview);
      if (record === undefined) return Object.freeze({ ok: false, reason: 'Configuration preview is cancelled, already used or from another workspace.' });
      previews.delete(preview);
      const activated = record.exchange.activateImport(record.profilePreview);
      if (!activated.ok) return Object.freeze({ ok: false, reason: `designer.yaml: ${activated.diagnostics[0]?.safeMessage ?? 'profile activation refused.'}` });
      // Only this existing one-model operation publishes state, including revision-gated stale-preview refusal.
      const committed = await history.replace(record.replacement);
      if (!committed.ok) return Object.freeze({ ok: false, reason: `Configuration preview is stale or unavailable: ${committed.diagnostics[0]?.safeMessage ?? 'activation refused.'} Preview the files again.` });
      return Object.freeze({ ok: true });
    },
    cancelImport: preview => { previews.delete(preview); },
  });
};
