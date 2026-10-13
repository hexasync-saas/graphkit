/**
 * Everything the playground publishes that needs no rendering framework: the session and parity contracts,
 * the studios, the workspace, history, persistence, profile-folder and sample-bundle sessions, navigation and
 * the Guidelines projection.
 *
 * ⛔ FRAMEWORK-FREE IS THE WHOLE POINT (Story 9.3). `./react`, `./vue` and `./vanilla` each publish this
 * surface plus their own renderer adapters, so a Vue application never bundles React and vice versa. A
 * re-export added here that reaches `react`, `vue`, a renderer package, `./workflowFixtures.js` or
 * `./index.js` puts a framework into every per-framework entry; `yarn check:consumer-entries` (and
 * `test/consumerEntryFrameworks.atdd.spec.ts`) fails naming the entry and the import chain.
 */
export * from './playgroundSession.js';
export * from './sampleWorkflowComposition.js';
export * from './canvasAuthoring.js';
export * from './themeAuthoring.js';
export * from './shapeAuthoring.js';
export * from './nodeRuleAuthoring.js';
export * from './connectivityRuleAuthoring.js';
export * from './profileStudios.js';
export * from './playgroundWorkspace.js';
export * from './workspaceHistory.js';
export * from './localWorkspacePersistence.js';
export * from './profileFolderAdapters.js';
export * from './atomicFolderWorkspaceSave.js';
export * from './profileFolderAtomicPublicationAdapters.js';
export * from './profileSampleBundles.js';
export * from './profileBundleCodec.js';
export * from './configurationExchange.js';
export * from './accessiblePlaygroundNavigation.js';
export * from './guidelines.js';
