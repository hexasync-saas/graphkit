# `@beehexa/workflow-designer-vanilla`

The framework-free browser DOM and SVG renderer adapter. It is the one Workflow Designer consumer entrypoint to choose for a plain-DOM host; it still requires browser DOM primitives and is not a headless renderer.

## Package facts

<!-- package-reference-version:start -->
- **Manifest version:** `2608.20.17`
- **Release cohort:** `rendererVanilla@2608.20.17`
- **Buyer range:** `^2608.20.17`
- **Version scheme:** `yymm.dd.count` (year/month, day 1–31, positive daily count; npm segments unpadded). Committed manifests are floors, not authoritative release stamps; do not hand-reconcile split floors.
- **Range semantics:** A caret uses the package version for resolution, permits later versions in the same numeric `yymm` major and excludes the next month; it does not assert API stability or cohort uniformity.
- **Support/evidence identity:** cohort BOM `sha256:bb78ff3b1e8e8bfa1186630583ab7088fa02814f120f9188cc674dfba0212d3f` plus the per-component table in [the package reference](bwd://docs/package-selection-reference). Quote package name/version for resolution instead. Sources is outside BOM membership.
- **Entry stability:** `.` — **stable**<br>`./packageVersion` — **stable**
- **API/support policy:** unenumerated paths and explicitly internal entries are unsupported; stable APIs receive at least 180 calendar days of deprecation notice in artifact README/reference/CHANGELOG (and TypeScript `@deprecated` where applicable). Calendar-major changes do not authorize breaks. [Buyer API/support policy](bwd://docs/package-selection-reference) states migration limits, security exceptions and licence/contract coverage.
- **Support boundary:** exact measured host/client/version/platform configurations only; unmeasured is manual/UNVERIFIED, not certification or blanket denial. Compatibility and engine floors are not measurement. Contact https://www.beehexa.com/ or your written agreement’s support channel; no SLA or support entitlement is created by the artifact licence.

## API stability, deprecation and support policy

The Exports column enumerates every declared package export entry with its reviewed stability class, also shipped as `workflowDesignerApiStability` in each artifact manifest. A class covers the documented API and types at that entry, not every incidental implementation symbol or deep file. Anything not enumerated is internal and unsupported. Entries explicitly classified `internal` exist for product composition only and are unsupported for external integrations even when Node can resolve them.

- **stable**: documented contracts are maintained; incompatible changes require the notice and migration policy below.
- **experimental**: opt-in, no compatibility or minimum deprecation-notice guarantee; changes are identified in the artifact changelog.
- **deprecated**: still usable under the prior stable contract until its published removal date; migrate using the stated replacement.
- **internal**: no external compatibility or support commitment. Import only the public entries you need, not artifact deep paths.

### Deprecation and breaking changes

For a stable API, give at least **180 calendar days** from the first shipped notice before removal or an incompatible documented-contract change. The consumer signal is a dated artifact-local README/API-reference notice and CHANGELOG entry identifying the package, entry or symbol, affected cohort `bomHash`, replacement, migration steps and earliest removal date; deprecated TypeScript APIs also carry `@deprecated` in shipped declarations. No runtime telemetry or warning delivery is promised. Read these artifacts before upgrading. No APIs are declared deprecated by this policy alone.

A planned breaking-change release may remove deprecated APIs or change documented signatures, behavior or protocol/schema contracts only after that notice, explicit migration guidance and declared compatibility negotiation/version changes where applicable. It may not silently redefine an unchanged protocol/schema, remove before the announced date, overwrite a prior artifact, withdraw previously granted licence rights, weaken security boundaries, or label unmeasured configurations supported. Urgent security fixes may disable unsafe behavior immediately with a security/changelog notice and mitigation; this exception is not permission for unrelated API removal.

The package scheme remains `yymm.dd.count`, not conventional semantic API versioning. Its numeric major is a calendar month: a month rollover is neither a promise nor authorization for an API break, and same-month caret eligibility does not guarantee compatibility. Breaking intent must be explicit in the notice regardless of the numeric segment. Pin a lockfile, review migration notes and qualify upgrades. Package versions select dependencies; support and evidence identify the cohort `bomHash` plus per-component/protocol table. A changed built cohort must have its newly generated BOM; a package version cannot substitute for it, and an old evidence row is not a new cohort measurement.

### Buyer support boundary

Ask Beehexa for documented public-API integration guidance, reproducible defects on measured configurations, diagnostic interpretation, migration/deprecation guidance, licence authorization and third-party notice/source-delivery questions. Start through **https://www.beehexa.com/** (official commercial/contact channel), or the support channel expressly named in your written commercial agreement. Include cohort `bomHash`, component/package versions, host/client version, platform and redacted reproduction/diagnostics; never send credentials or private workflow payloads unnecessarily.

Paid response times, SLA, maintenance term, warranties, custom work and remedies exist only if your written commercial agreement grants them. The artifact-local commercial LICENSE covers prospective Beehexa-owned Designer material and reserves use/redistribution rights to that authorization; it does not itself grant support entitlements. Previously granted MIT rights and the separate MIT HexaSync products remain intact. Third-party components retain their own licences/notices/source obligations and do not supply Beehexa support or warranty. The commercial agreement and applicable licence govern their respective material and commitments; this policy creates no extra contractual rights.

Out of scope absent an express contract: unsupported internal/deep imports, experimental compatibility guarantees, workflow/business-engine execution, consumer business writeback, customer code/infrastructure administration, arbitrary third-party clients or undocumented custom integrations, universal platform/browser certification and registry/Marketplace availability. Unmeasured configurations may receive manual guidance and requests for reproducible evidence; absence of a measurement is neither certification nor a blanket refusal of help.

### Compatible is not measured-supported

Only exact measured host/client/version/platform configurations are supported to the extent their recorded evidence proves. See [Host capabilities and limitations](bwd://docs/vscode-intellisense-mcp) for measured host observations and the exact client/version/platform rows and evidence IDs. Do not combine unrelated host and client rows into a newly certified configuration. Manifest engine floors and successful protocol negotiation describe eligibility/compatibility, not measured support. Measurements retain their dated provenance; locally installed candidate smoke proves the paths exercised, not a fresh third-party client qualification.

For a known supported MCP profile, an unmeasured version/platform returns **manual / UNVERIFIED** with safe generated configuration, informational `DESIGNER_MCP_CLIENT_VERSION_UNTESTED` and `DESIGNER_MCP_CLIENT_MANUAL_CONFIGURATION_REQUIRED`, and no evidence ID. Automatic installation refuses manual results without writing. The existing manual profiles likewise offer unverified guidance. Unknown or explicitly unsupported profiles and unsafe/non-package launch descriptors remain refused by their existing guards. Protocol, credential, workspace, size and atomic-install protections are unchanged. Windows/macOS or an unlisted version are not blanket-denied merely for missing evidence.
<!-- package-reference-version:end -->

ES modules (`type: module`), with TypeScript declarations. Use a browser bundler for mounted adapters; Node 22 is used for local installation and examples.

## Install

Receive untouched local Yarn-packed renderer and sibling archives from the supplier. In your application's `package.json`, set `resolutions` for `@beehexa/workflow-designer-core`, `@beehexa/workflow-designer-model`, `@beehexa/workflow-designer-profile` and `@beehexa/workflow-designer-vanilla` to their respective `file:./artifacts/workflow-designer-<name>.tgz` paths.

```sh
yarn add ./artifacts/workflow-designer-vanilla.tgz
```

Normal `yarn pack` generates code/licensing and converts workspace ranges; install its untouched bytes with local sibling resolutions. No framework, registry publication, vendor checkout or workspace link is required.

## Peer requirements

No peer dependencies. This is intentional: vanilla mounts through the DOM, not Vue/React graph runtimes. Its absence of framework peers is checked against installed consumers rather than treated as a missing declaration.

### Renderer installation parity

| Renderer | Required peers | Framework-free consumer |
|---|---|---|
| Vue | `vue ^3.5.0`, `@vue-flow/core ^1.47.0` | No |
| React | `react ^19.0.0`, `react-dom ^19.0.0`, `@xyflow/react ^12.11.6` | No |
| Vanilla | None; `peerDependencies` intentionally absent | Yes; Vue/React/graph runtimes must remain absent |

All three normal local Yarn archive consumers independently typecheck, build and render the same compiled-workflow quickstart. Qualification rejects unmet peers, wrong-family installed names/imports and unresolved workspace specifiers with named diagnostics. Vue/React still require their documented graph CSS.

## Minimum mount

Supply `designer.yaml` and `workflow-design.json` exported from the design UI, together with your independently owned matching `workflow.json`. Profile/design each have their own `schemaVersion: 1`; neither carries the workflow, framework components or callbacks. Create a sized container: `<div id="app" style="width:100%;height:720px"></div>`.

Save the complete public Core setup below beside the three files as `configuration.js`; serve profile/design beside emitted JavaScript. `createWorkflowDesignerFacade` replaces the handwritten stub. Layout/navigation are legitimate public requests; presentation capabilities are disabled.

```js
import { compile, defineWorkflowDesign, prepareDesignerYamlDocumentImport, createWorkflowDesignerFacade, defineWorkflowInteractionHandlers } from '@beehexa/workflow-designer-core';
import workflow from './workflow.json' with { type: 'json' };
const load = async name => {
  const response = await fetch(new URL(name, import.meta.url));
  if (!response.ok) throw new Error(name + ': ' + response.status);
  const parsed = prepareDesignerYamlDocumentImport(new Uint8Array(await response.arrayBuffer()));
  if (!parsed.ok) throw new Error(name + ': ' + parsed.diagnostics[0].safeMessage);
  return parsed.value;
};
const design = defineWorkflowDesign(await load('./workflow-design.json'));
const result = await compile({ profile: await load('./designer.yaml'), workflow, design, registrations: [] });
if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
const scene = result.scene, handlers = defineWorkflowInteractionHandlers({});
const designer = createWorkflowDesignerFacade({
  initialDesign: design, handlers,
  topology: { nodes: scene.nodes.map(n => ({ workflowPath: n.workflowPath, nodeId: n.id })), edges: scene.routes.map(e => ({ workflowPath: e.workflowPath, edgeId: e.id })), workflows: [] },
  layoutRequest: {
    scene: { workflowPath: scene.workflowPath, workflows: [{ workflowPath: scene.workflowPath, entryStepIdentity: 'start' }], groups: [], nodes: scene.nodes.map(n => ({ id: n.id, workflowPath: n.workflowPath, size: n.bounds })), routes: scene.routes },
    options: { direction: 'right', horizontalGap: 80, verticalGap: 40, workflowPadding: 24, groupPadding: 16, maxOperations: 100000 },
  },
  navigationRequest: { scene, viewport: design.viewport, selection: scene.selection, diagnostics: [], preferences: scene.preferences,
    semanticZoom: { overviewBelow: 0.3, detailAt: 0.75 }, options: { maxOperations: 100000, maxOverscan: 128 } },
  capabilities: { moveNode: false, resizeNode: false, editWaypoints: false, editNodeStyle: false, editEdgeStyle: false, collapseWorkflow: false },
});
export { workflow, scene, designer, handlers };

```

Vanilla needs no graph-library stylesheet; the renderer supplies DOM/SVG styles.

```js
import { createVanillaWorkflowRenderer } from '@beehexa/workflow-designer-vanilla';
import { workflow, scene, designer, handlers } from './configuration.js';
const renderer = createVanillaWorkflowRenderer({ container: document.getElementById('app'), workflow, scene, designer, handlers });
window.addEventListener('pagehide', () => { renderer.dispose(); designer.dispose(); }, { once: true });

```

No workflow execution, backend or business action is enabled. Choose only this renderer, not the other frameworks. Dispose the renderer/application and facade when the mount leaves the host.

## Local navigation

[Install](#install) · [Peer requirements](#peer-requirements) · [Package facts](#package-facts)

This Designer package is distinct from HexaSync workflow/template products.

## Package selection contract

- **Exports:** `.`, `./packageVersion`
- **Direct Workflow Designer dependencies:** `@beehexa/workflow-designer-core@workspace:*`, `@beehexa/workflow-designer-model@workspace:*`
- **Graph position / direct edges:** Renderer adapter; directly depends on Core and Model
- **Role:** Consumer entrypoint
- **Domain neutrality:** Qualified neutral: no required product-specific package dependency or business-domain contract; host-supplied workflow semantics stay outside Designer.

The dependency summary is Model → Profile → Core → adapters → Playground/Docs/MCP/IntelliSense → extension; this is a branching layer guide, not a claim that every package depends on every previous package. The direct edges above are authoritative. Source-manifest `workspace:*` ranges identify sibling packages; normal packing rewrites them to supplied versions. Read the installed manifest for the actual resolution ranges.

[Canonical Guidelines](#canonical-workflow-designer-guidelines) · [Package selection](#package-selection-contract)

## Canonical Workflow Designer Guidelines

Choose exactly one starting renderer: `@beehexa/workflow-designer-vue` for Vue, `@beehexa/workflow-designer-react` for React, or `@beehexa/workflow-designer-vanilla` for plain DOM. Core is the renderer-neutral/headless start; MCP and VS Code are host-specific starts. Model, Profile, Sources, Docs, IntelliSense and Playground are low-level extension points, not additional framework entrypoints. Public internal subpaths do not make a whole package internal.

[Installation](#install) and [package facts](#package-facts) in this README are usable without a checkout. Preserve the supplied lockfile, qualify upgrades, keep workflow source separate from profile/design configuration and import only supported entries. The optional installed MCP resource `bwd://docs/package-selection-reference` and installed Docs bundle provide the fuller canonical reference; neither is required to read this README.

These are a different, separately published product: `@beehexa/hexasync-workflow-profile-flow`, `@beehexa/hexasync-workflow-vue`, `@beehexa/hexasync-workflow-react`, `@beehexa/hexasync-workflow-vanilla`, `@beehexa/hexasync-workflow-playground`, and the `@beehexa/hexasync-template-*` family. Do not substitute them for Workflow Designer packages.

