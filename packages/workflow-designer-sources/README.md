# Workflow Designer Sources

`@beehexa/workflow-designer-sources` is the optional source-dialect adapter package for Graphkit. Its root entry is neutral; choosing a generic workflow never imports or installs a HexaSync engine. The experimental `/hexasync` entry projects consumer-owned source documents and canonical compiler results into the existing renderer-independent Workflow Designer contracts.

## Explicit source bindings

Graphkit owns the projection, not another product's compiler or stage catalogue. The `/hexasync` entry has no HexaSync dependencies or peers. All external semantics are supplied explicitly:

- `adaptVnextWorkflowDefinition({ workflow, metadata, bindings })` requires `bindings.identitySegment`.
- `projectVnextWorkflowInput({ workflowRef, revision, workflow, registrySnapshot, bindings })` requires both `bindings.identitySegment` and `bindings.compileVnextWorkflowGraph`.
- `adaptWorkerWorkflowDefinitions({ collection, component, bindings })` requires `bindings.stagesPresent`.
- `adaptFrontendWorkflowDefinitions({ surface, document, bindings })` requires `bindings.workflowsPresent` and `bindings.FRONTEND_WORKFLOW_TITLES`.

The exported structural types describe the results used by the projection. Consumers can pass their actual engine/compiler/catalogue implementations without Graphkit importing them. Missing bindings are programming errors; there is no hidden loader, guessed source dialect, automatic dependency installation, or fallback compiler.

```ts
import {
  projectVnextWorkflowInput,
  type HexasyncCompilerBindings,
} from '@beehexa/workflow-designer-sources/hexasync';

// `sourceCompiler` and `sourceIdentity` belong to the integrating application.
const bindings: HexasyncCompilerBindings = {
  identitySegment: sourceIdentity.identitySegment,
  compileVnextWorkflowGraph: sourceCompiler.compileVnextWorkflowGraph,
};
const input = projectVnextWorkflowInput({
  workflowRef, revision, workflow: authoredDocument, registrySnapshot, bindings,
});
```

Projection preserves authored source object identity, rebases canonical node/route IDs into neutral identities, retains compiler diagnostics, and handles nested subprocess scopes without recursing through cyclic source collections.

## Runnable local example

After `yarn build:packages`, run from the Graphkit root:

```sh
node --experimental-strip-types examples/workflow-designer/optional-source-adapter.ts
```

That example supplies an explicit structural fixture compiler inside this repository. It does not read a sibling checkout or claim to implement a HexaSync backend compiler.

## Compatibility

The public package name, neutral root entry, and experimental `/hexasync` export remain unchanged. Extraction changes the experimental adapter input contract: existing callers must now pass the explicit `bindings` field. Core, framework adapters, MCP, playground, and the dedicated extension do not require this optional entry.

Package-local `LICENSE` governs this package. Prior MIT grants and third-party rights remain intact.
