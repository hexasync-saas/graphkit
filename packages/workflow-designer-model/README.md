# `@beehexa/workflow-designer-model`

Framework-neutral workflow and design data contracts plus structural normalization. Start here only when extending the lowest-level data model; application renderers should start with Core or one matching framework adapter.

## Package facts

<!-- package-reference-version:start -->
- **Manifest version:** `2608.7.4`
- **Release cohort:** `core@2608.7.4`
- **Buyer range:** `^2608.7.4`
- **Version scheme:** `yymm.dd.count` (year/month, day 1–31, positive daily count; npm segments unpadded). Committed manifests are floors, not authoritative release stamps; do not hand-reconcile split floors.
- **Range semantics:** A caret uses the package version for resolution, permits later versions in the same numeric `yymm` major and excludes the next month; it does not assert API stability or cohort uniformity.
- **Support/evidence identity:** cohort BOM `sha256:bb78ff3b1e8e8bfa1186630583ab7088fa02814f120f9188cc674dfba0212d3f` plus the per-component table in [the package reference](bwd://docs/package-selection-reference). Quote package name/version for resolution instead. Sources is outside BOM membership.
- **Entry stability:** `.` — **stable**<br>`./internal/release-identity` — **internal**<br>`./internal/scoped-routing` — **internal**<br>`./internal/workflow-design` — **internal**<br>`./internal/renderer-design-commit` — **internal**<br>`./internal/initial-layout` — **internal**<br>`./internal/edge-readability` — **internal**<br>`./internal/renderer-point` — **internal**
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

Receive this local archive and the designer dependency archives from the supplier; install together. No registry publication or vendor checkout/workspace link is required.

```sh
npm install --ignore-scripts ./artifacts/workflow-designer-model.tgz
```

Include all supplied sibling archives in the same install so npm does not look for them in a registry. Archive filenames above are local handoff names, not published version claims.

## Peer requirements

No peer dependencies.

## Minimum use (no canvas mount)

This is a low-level/headless API, not a renderer. Choose a renderer separately for a canvas.

```js
import { defineWorkflowDesign } from '@beehexa/workflow-designer-model';
const design = defineWorkflowDesign({ schemaVersion: 1, workflowPath: ['my-workflow'], nodes: {}, edges: {} });
```

## Host integration contract

`createHostRegistrationRegistry<TContext>()` owns exact consumer-supplied host/route tuples.
Protocol `HOST_REGISTRATION_PROTOCOL_VERSION` is `1`; registration and adapter protocols must match
activation, whose frozen identity must be acknowledged exactly. `register()` returns a disposable
owner, not authority; `activate()` returns a revocable lease. `lookup()` exposes metadata only.
Duplicate route claims revoke the first owner rather than silently choosing either owner.
Dispose that successful owner before registering the chosen replacement. Lease disposal removes only
lease authority; owner disposal also removes metadata; registry disposal permanently shuts it down.

Capabilities are unique opaque names (consumers version their own names), not built-in permissions.
Only active actions whose `requiredCapability` is declared appear. Consumer adapters alone own
step forms and semantic writeback; Designer never writes consumer workflow sources. Playground's
own profile/design authoring is not semantic writeback. No consumer adoption gates product release;
BOM compatibility and scene/visual parity remain binding.

The installed Docs bundle's `embedding-vanilla` chapter includes the complete copyable TypeScript
registration and recovery for `DESIGNER_HOST_REGISTRATION_INVALID`, `MISSING`, `DUPLICATE`,
`PROTOCOL_INCOMPATIBLE`, `HANDSHAKE_FAILED`, and `INACTIVE` (all with the same full prefix).
The installed MCP resource `bwd://docs/embedding-vanilla` serves that chapter without a checkout.

## Local navigation

[Install](#install) · [Peer requirements](#peer-requirements) · [Package facts](#package-facts) · [Host integration contract](#host-integration-contract)

This Designer package is distinct from HexaSync workflow/template products.

## Package selection contract

- **Exports:** `.`, `./internal/release-identity`, `./internal/scoped-routing`, `./internal/workflow-design`, `./internal/renderer-design-commit`, `./internal/initial-layout`, `./internal/edge-readability`, `./internal/renderer-point`
- **Direct Workflow Designer dependencies:** none
- **Graph position / direct edges:** Root contract layer; no direct Workflow Designer dependency
- **Role:** Low-level extension point
- **Domain neutrality:** Qualified neutral: no required product-specific package dependency or business-domain contract; host-supplied workflow semantics stay outside Designer.

The dependency summary is Model → Profile → Core → adapters → Playground/Docs/MCP/IntelliSense → extension; this is a branching layer guide, not a claim that every package depends on every previous package. The direct edges above are authoritative. Source-manifest `workspace:*` ranges identify sibling packages; normal packing rewrites them to supplied versions. Read the installed manifest for the actual resolution ranges.

[Canonical Guidelines](#canonical-workflow-designer-guidelines) · [Package selection](#package-selection-contract)

## Canonical Workflow Designer Guidelines

Choose exactly one starting renderer: `@beehexa/workflow-designer-vue` for Vue, `@beehexa/workflow-designer-react` for React, or `@beehexa/workflow-designer-vanilla` for plain DOM. Core is the renderer-neutral/headless start; MCP and VS Code are host-specific starts. Model, Profile, Sources, Docs, IntelliSense and Playground are low-level extension points, not additional framework entrypoints. Public internal subpaths do not make a whole package internal.

[Installation](#install) and [package facts](#package-facts) in this README are usable without a checkout. Preserve the supplied lockfile, qualify upgrades, keep workflow source separate from profile/design configuration and import only supported entries. The optional installed MCP resource `bwd://docs/package-selection-reference` and installed Docs bundle provide the fuller canonical reference; neither is required to read this README.

These are a different, separately published product: `@beehexa/hexasync-workflow-profile-flow`, `@beehexa/hexasync-workflow-vue`, `@beehexa/hexasync-workflow-react`, `@beehexa/hexasync-workflow-vanilla`, `@beehexa/hexasync-workflow-playground`, and the `@beehexa/hexasync-template-*` family. Do not substitute them for Workflow Designer packages.

