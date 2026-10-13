# `@beehexa/workflow-designer-playground`

An installable, local-first design tool and embeddable session library. The standalone browser app hosts
the existing transactional workspace and live vanilla renderer; it does not require VS Code or a vendor checkout.

## Package facts

<!-- package-reference-version:start -->
- **Manifest version:** `2608.20.17`
- **Release cohort:** `playground@2608.20.17`
- **Buyer range:** `^2608.20.17`
- **Version scheme:** `yymm.dd.count` (year/month, day 1–31, positive daily count; npm segments unpadded). Committed manifests are floors, not authoritative release stamps; do not hand-reconcile split floors.
- **Range semantics:** A caret uses the package version for resolution, permits later versions in the same numeric `yymm` major and excludes the next month; it does not assert API stability or cohort uniformity.
- **Support/evidence identity:** cohort BOM `sha256:bb78ff3b1e8e8bfa1186630583ab7088fa02814f120f9188cc674dfba0212d3f` plus the per-component table in [the package reference](bwd://docs/package-selection-reference). Quote package name/version for resolution instead. Sources is outside BOM membership.
- **Entry stability:** `.` — **stable**<br>`./packageVersion` — **stable**<br>`./profileFolderSession` — **stable**<br>`./react` — **stable**<br>`./vue` — **stable**<br>`./vanilla` — **stable**<br>`./application` — **experimental**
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
- **Executable:** `workflow-designer-playground` → `bin/workflow-designer-playground.mjs`
- **Shipped application:** `dist/application.js`, `dist/application.html`, `dist/application.css`; included by the `dist` manifest entry. The `bin` entry supplies the launcher; README, licences, notices and corresponding-source material have their own inclusion entries.
- **Framework library peers:** `@vue-flow/core@^1.47.0`, `@xyflow/react@^12.11.6`, `react@^19.0.0`, `react-dom@^19.0.0`, `vue@^3.5.0` are optional at package installation; install the peers for the library entry you use. The standalone executable does not load them.

Normal archives bundle first-party runtime code and declarations; no sibling archive or workspace link is needed. Framework peer types remain external rather than copying third-party declaration namespaces. Typechecking the combined `.` library entry requires both frameworks and their usual TypeScript types; framework-specific entries require their respective peers.

## Choosing and installing

Run the standalone tool below, embed its library surface, or choose the dedicated extension for a VS Code
host. [Installation](#install-and-run-outside-the-vendor-repository) and [finished configuration](#finished-configuration-two-files-two-version-contracts) are available in this README.

Import the entry that matches your renderer. `./vue` carries no React; `./react` carries no Vue; `./vanilla` carries no rendering framework. `.` carries both React and Vue. `./profileFolderSession` is the renderer-free folder API. These are ES modules with TypeScript declarations. An embedded Vue host must import `@vue-flow/core/dist/style.css`, and an embedded React host must import `@xyflow/react/dist/style.css` and load emitted CSS; omission silently breaks native canvas positioning. The standalone app already bundles its required styles.

The stable `.` mount/session surface and renderer-free `./profileFolderSession` are an embeddable library/headless session contract, not a requirement to build an application from this package. The dedicated VS Code extension owns its shipped extension-host playground app. This package additionally supplies the standalone authoring application and experimental `./application` entry described below; choose those intentionally, not as a substitute for the framework renderer entrypoints.

No registry publication is claimed. The supported standalone local route uses one normally packed
Playground archive; an external consumer needs neither this source checkout nor VS Code.

This Workflow Designer package is distinct from the separately published `@beehexa/hexasync-workflow-*` and `@beehexa/hexasync-template-*` product families.

## Install and run outside the vendor repository

Prerequisites: Node 22 with npm and a modern browser. From the Graphkit checkout, the supplier creates
the normal archive (its lifecycle builds the JavaScript application and public declaration closure):

```sh
yarn workspace @beehexa/workflow-designer-playground pack --out /absolute/path/playground.tgz
```

In an independent consumer directory:

```sh
mkdir my-design-tool
cd my-design-tool
npm init -y
npm install --no-audit --no-fund /absolute/path/playground.tgz
./node_modules/.bin/workflow-designer-playground
```

On Windows, run `node_modules\\.bin\\workflow-designer-playground.cmd`. The executable opens your default
browser and prints its `http://127.0.0.1:<port>/` URL. If this machine has no default browser launcher,
open that URL manually. Stop the server with Ctrl+C. `--port 43192` selects a port; the default `0` lets
the OS choose a free one. `--no-open` serves without opening a browser (automation/headless hosts).
`--help` lists these options; there is deliberately no network-interface/host option.

In **Theme Studio**, enter a new theme ID and press **Create theme**; then edit `node.background value`.
The new theme becomes active, the live canvas changes, and **Undo/Redo** restores the edits through the
same history as every other studio. Shape, Node Rule and Connectivity Studios author the profile;
Workflow Composer supplies workflow/design controls. The canvas is the live preview. Browser-only
JSONata classification keeps Core's existing `DESIGNER_JSONATA_RUNTIME_UNAVAILABLE` refusal — this
server supplies no evaluator/backend. Changes live in this tab: reload/close discards them unless you
download the two configuration files below. Storage remains explicitly not implemented.


The historical external smoke used an eight-tarball dependency-closure route. Graphkit now bundles
the standalone application and library JavaScript/declarations in its normal Playground archive;
the archive retains only the published JSONata worker runtime dependency. Rendering-framework peers
are optional and needed only when embedding their corresponding library entries. Startup serves
three prebuilt local assets without package lookup, CDN request or runtime download.

### Server choice and operational envelope (AD-31)

**Chosen:** a shipped executable-launched local static server using Node built-ins. The existing esbuild
toolchain bundles the same workspace runtime at package build/prepack time; consumers need no bundler or
configuration. It binds **127.0.0.1 only**, checks Host, allows only shipped asset paths and GET/HEAD, and
has no backend API. CSP disallows browser connections. This is a local development design tool, not a
deployment server.

**Rejected:** a documented shipped shell requiring the team to run Vite/webpack. It would add a consumer
build/configuration step and tool dependency before authoring, when the package can already ship its
complete browser application. No runtime dependency fetch is needed with the chosen approach.

## Finished configuration: two files, two version contracts

Open **Import/Export** in the standalone design UI. **Download designer.yaml** produces the current
`DesignerProfile` as canonical UTF-8 YAML using `exportDesignerProfileYaml`; its independent
`schemaVersion` is `DESIGNER_PROFILE_SCHEMA_VERSION` (currently **1**). **Download workflow-design.json**
produces the current `WorkflowDesign` as deterministic code-point-key-ordered UTF-8 JSON; its independent
`schemaVersion` is `WORKFLOW_DESIGN_SCHEMA_VERSION` (currently **1**). It carries node positions/sizes,
edge waypoints/styles, nested workflow presentation, viewport and inert extensions. Neither version
is a package version or release-cohort identity; neither artifact embeds or versions the other.

**Decision: two files.** Download buttons are separate so browsers need not authorize automatic multiple
downloads. Keep both together and select exactly `designer.yaml` and `workflow-design.json` in the
paired upload control. The UI validates both and resolves them against the application's existing
workflow, shows an inert preview, then **Activate configuration** publishes both as one undoable history
replacement. **Cancel import**, malformed/missing/extra files, unsupported versions, mismatched workflow
paths and stale previews leave last-valid state and history unchanged. Each file is limited to
`DESIGNER_PROFILE_LIMITS.maxYamlBytes` (2 MiB), before browser read; both reuse the Profile owner's bounded
UTF-8/YAML 1.2 document parser (JSON is its subset). Native File/Blob input/download facilities suffice;
this route needs no directory picker, VS Code API, Node bridge or backend.

**Rejected: one containing bundle.** The existing command-palette profile/sample exchange format carries
`samples/<id>.yaml` fixtures with workflow definitions; relabelling it as finished configuration would
falsely claim it excludes workflow source. A new container adds unnecessary versioning and packaging.
Those commands retain their separate profile-only/samples-only/complete contracts and still work.

The two-file configuration route does **not** generate or carry framework components, host callbacks,
executable content, registrations, or the consumer's current `WorkflowDefinition` source. The consumer
must supply the same workflow identities/structure and trusted host registrations/components. Profile
`sampleWorkflows` is retained inert profile data, not the current consumer workflow source. Editing workflow
structure in the Composer does not export it through this route. Selection, transient focus and undo history
are session state, not configuration. Re-import the pair in an app with that matching workflow to render
the same resolved design; use the public framework-free
`createPlaygroundConfigurationExchangeSession({ historySession, studioSession })` for paired preview,
activation and cancellation when embedding. Ordinary consumer rendering still uses the existing compiler
and the chosen renderer; no new parser or runtime is required.


## Profile folders in plain Vite or webpack applications

Use `@beehexa/workflow-designer-playground/profileFolderSession`, the renderer-free browser folder
entry, from an ordinary installed Vite or webpack application. It needs neither VS Code nor a Node/HTTP
filesystem bridge. The folder carries `designer.yaml`, direct `samples/<safe-id>.yaml`, opaque `rules/`
and `themes/` members, and adapter-private revision/staging state. This is an embedding API, not standalone-app
Import/Export or Storage UI.

Required host facilities: a secure context (HTTPS or trustworthy localhost), Web Crypto
`crypto.subtle.digest`, a native `showDirectoryPicker`, directory enumeration and explicit read/readwrite
permission APIs. Saving additionally needs `getFileHandle`, `getDirectoryHandle`, `removeEntry` and
file handles with `createWritable` streams supporting `write` and `close`. Invoke folder opening and
permission-requesting saves from a user gesture. Read permission does not authorize writes.

```js
import {
  createBrowserProfileFolderAdapter,
  createBrowserProfileFolderAtomicSaveSession,
  canonicalizeProfileFolderWorkspaceFiles,
} from '@beehexa/workflow-designer-playground/profileFolderSession';

const reader = createBrowserProfileFolderAdapter();
const opened = await reader.open({ lastValid: currentWorkspace }); // user gesture
if (opened.ok) {
  const session = await createBrowserProfileFolderAtomicSaveSession({
    loaded: opened.active, handle: opened.handle,
  });
  // Keep every loaded member; atomic save treats the candidate as the whole folder.
  const candidate = await canonicalizeProfileFolderWorkspaceFiles(
    editedMembers,
    (algorithm, bytes) => crypto.subtle.digest(algorithm, Uint8Array.from(bytes)),
  );
  const saved = await session.save(candidate.files); // user gesture if permission is needed
  // Inspect saved.status, diagnostics and actions before replacing accepted UI state.
  session.dispose();
}
```

Never pass a partial member set to save: omission authorizes deletion. Missing picker/insecure context
returns `DESIGNER_PROFILE_FOLDER_UNSUPPORTED` / `DESIGNER_PROFILE_FOLDER_INSECURE_CONTEXT`;
missing directory write methods returns `DESIGNER_PROFILE_FOLDER_WRITE_UNSUPPORTED`, and denied write
permission returns `DESIGNER_PROFILE_FOLDER_WRITE_PERMISSION_DENIED`. Missing Web Crypto returns
`DESIGNER_PROFILE_FOLDER_HASH_FAILED`. Refusals retain the last-valid folder; surface their named
diagnostics rather than replacing it with an empty state.

Clean local npm-tarball installations were exercised with Vite and webpack in real Chromium: native
folder chooser, explicit read/write consent, handwritten YAML sample parsing, complete four-member
read/save, byte-identical reread, manifest revision `1`, and preserved opaque binary members. No registry
publication is claimed. Webpack reports existing dynamic-import warnings for Core's optional Node
JSONata runtime; they do not prevent this browser folder path from working.


## One workspace transaction owner

Open the profile studio and sample workflow composition sessions, then construct one
`createPlaygroundWorkspaceHistorySession({ profileStudioSession, compositionSession })` and pass it as
`historySession` to `mountPlaygroundWorkspace`. The mounted sessions must belong to that history owner.
Theme, Shape, Node Rule and Connectivity Studio commands, Workflow Composer/canvas commands and Undo/Redo
join the same ordered queue. Each accepted edit records one undo entry; refused and unchanged authoring
commands record none. A queued command is planned against the latest accepted state, and submitted
command data is owned rather than retained by reference.

While coordinated, the sessions' public `applyProfile` and `apply` methods also go through that history.
Candidate compilation does not publish intermediate editor state: both session projections adopt the
accepted immutable snapshot before settlement notifications. Replacement still requires a successful,
current `previewReplacement` capability from the same owner and is one undoable transaction.

The `Workspace state` status shows unsaved changes in every destination, including the compact toolbar.
`markClean()` sets the saved baseline without discarding history. Content Preview is a read-only
projection of the current workflow level's labels, classification, shape, content resolution, connection
appearance/trace and resolved theme; the persistent canvas renders the content below it. Diagnostics
shows the accepted scene's ordered compiler diagnostics with code, severity, safe message and source/target
context, or an explicit empty state. Both update on edits, replacement and Undo/Redo without manual refresh.

## Package selection contract

- **Exports:** `.`, `./packageVersion`, `./profileFolderSession`, `./react`, `./vue`, `./vanilla`, `./application`
- **Direct Workflow Designer dependencies:** `@beehexa/workflow-designer-core@workspace:*`, `@beehexa/workflow-designer-docs@workspace:*`, `@beehexa/workflow-designer-react@workspace:*`, `@beehexa/workflow-designer-vanilla@workspace:*`, `@beehexa/workflow-designer-vue@workspace:*`
- **Graph position / direct edges:** Composition/session branch; directly depends on Core, Docs, React, vanilla, and Vue
- **Role:** Low-level extension point
- **Domain neutrality:** source-neutral; optional source adapters require explicit consumer bindings and do not install HexaSync engines or catalogues.

The dependency summary is Model → Profile → Core → adapters → Playground/Docs/MCP/IntelliSense → extension; this is a branching layer guide, not a claim that every package depends on every previous package. The direct edges above are authoritative. Source-manifest `workspace:*` ranges identify sibling packages; normal packing rewrites them to supplied versions. Read the installed manifest for the actual resolution ranges.

[Canonical Guidelines](#canonical-workflow-designer-guidelines) · [Package selection](#package-selection-contract)

## Canonical Workflow Designer Guidelines

Choose exactly one starting renderer: `@beehexa/workflow-designer-vue` for Vue, `@beehexa/workflow-designer-react` for React, or `@beehexa/workflow-designer-vanilla` for plain DOM. Core is the renderer-neutral/headless start; MCP and VS Code are host-specific starts. Model, Profile, Sources, Docs, IntelliSense and Playground are low-level extension points, not additional framework entrypoints. Public internal subpaths do not make a whole package internal.

[Installation](#install-and-run-outside-the-vendor-repository) and [package facts](#package-facts) in this README are usable without a checkout. Preserve the supplied lockfile, qualify upgrades, keep workflow source separate from profile/design configuration and import only supported entries. The optional installed MCP resource `bwd://docs/package-selection-reference` and installed Docs bundle provide the fuller canonical reference; neither is required to read this README.

These are a different, separately published product: `@beehexa/hexasync-workflow-profile-flow`, `@beehexa/hexasync-workflow-vue`, `@beehexa/hexasync-workflow-react`, `@beehexa/hexasync-workflow-vanilla`, `@beehexa/hexasync-workflow-playground`, and the `@beehexa/hexasync-template-*` family. Do not substitute them for Workflow Designer packages.

