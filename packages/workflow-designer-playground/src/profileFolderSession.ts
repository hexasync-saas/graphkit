/**
 * The profile-folder half of this package, as an export subpath of its own.
 *
 * ⛔ WHY A SUBPATH EXISTS AT ALL, AND IT IS A MEASURED REASON (AD-38 cold-activation work).
 * `@beehexa/workflow-designer-vscode` consumes exactly four factories from this package —
 * `createWorkspaceFsProfileFolderAdapter`, `createWorkspaceFsProfileFolderAtomicPublicationPort`,
 * `createProfileFolderAtomicSaveSession` and `createProfileSampleBundleExchangeSession` — plus their
 * types. Taken through `index.js` they cost 2.26 MiB in that extension's bundle, because the barrel
 * also re-exports the React and Vue renderer adapters and the cross-framework fixture runner, which pull
 * `@beehexa/workflow-designer-vue` and `@beehexa/workflow-designer-react`, and through them `vue`,
 * `@vue-flow/core`, `react-dom` and `@xyflow/react`. Taken through THIS module the same four factories cost 271 KB, and the extension
 * host — which renders nothing — stops carrying two rendering frameworks it cannot use.
 *
 * ⛔ IT IS A RE-EXPORT, NOT A SECOND DEFINITION. Every symbol below is the one `index.ts` publishes,
 * from the same module, so there is no second copy of the folder reader, the atomic save session or
 * the sample-bundle exchange to drift against the barrel.
 *
 * ⚠️ RENDERER-FREE IS THE WHOLE POINT. A re-export added here that reaches a per-framework adapter
 * module, `workflowFixtures.ts`, `index.ts` or either renderer package restores the 2.26 MiB;
 * `yarn check:consumer-entries` fails naming this entry and the import chain.
 */
export * from './profileFolderWorkspace.js';
export * from './profileFolderAdapters.js';
export * from './atomicFolderWorkspaceSave.js';
export * from './profileFolderAtomicPublicationAdapters.js';
export * from './profileSampleBundles.js';
export * from './profileBundleCodec.js';
