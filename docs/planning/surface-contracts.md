# Surface Contracts

## Current product boundary — 2026-10-13

Graphkit is canonical and community-facing. MCP, AI toolkit (plugin/skills/MCP routes) and playground independently install without any extension; own Designer VSIX includes the same capabilities. Templates is unrelated. `installation-routes.md` carries installation and user-configuration ownership. Existing package names, command IDs, inert profiles, renderer semantics and storage contracts below remain binding. Dated source observations are historical, not instructions to build in the source checkout. Preserve Graphkit root MIT grants and artifact-local commercial Designer licensing without new approvals.

All current package/runtime/install paths resolve from `/config/feats/workflow-designer/graphkit`; the local SPEC/spine are authoritative, hub copies only orchestration. Templates PR18/19 are CLOSED/superseded without merge, with their Designer histories included through `a1282642` (PR18 → PR19 → snapshot, then 21 later commits). Never implement Designer in Templates or cherry-pick/merge either whole PR into its main branch. Keep native HexaSync model/compiler ownership outside Graphkit and use explicit injected adapter bindings, never copied native dependencies. Historical failed qualification does not gate this contract or automatically complete Story1.17; retired Story8.4 remains retired.


## Portable profile

`DesignerProfile` owns its schema version, metadata, active theme, themes, global tokens, built-in/custom shape records, node rules, connectivity rules, canvas defaults, and optional sample workflows. It does not own semantic workflow source or per-workflow positions and viewport state.

Canonical YAML uses stable ordering and records profile, compiler, and package versions. Import parses, migrates, validates, and previews diagnostics atomically before replacing active state. Exports may include profile only, samples only, or a complete portable bundle; framework code is never serialized.

## Classification rules

Every rule has stable ID, enabled state, priority, matcher or JSONata classifier, result, description, and source location. Simple field matchers are the default. A non-null advanced classifier result is limited to `shapeId`, `contentKey`, `styleKey`, `connectivityKey`, and `semanticRole`.

Winner order is priority, specificity, declaration order, then stable ID. Every multi-match emits a conflict diagnostic naming all matches, winner, priorities, specificity, node identity, and workflow path. Failure falls back to the unknown rectangle.

## Connectivity

A connectivity selector names source shape, target shape, or both; neither is invalid. Both-endpoint selectors are more specific than one-endpoint selectors at equal priority. A resolved connection contains one color plus edge path/stroke, marker form/placement, source-handle form, and target-handle form. The color projects unchanged to edge, marker, and both route-specific handles.

Paths include straight, orthogonal, rounded orthogonal, smooth-step, and bezier. Stroke styles include solid, dashed, dotted, and dash-dot. Markers include none, closed triangle, open chevron, diamond, circle, and bar. Handles include circle, square, diamond, pill, and triangle.

## Content registry

A neutral content context contains the exact source-step reference, resolved shape, classification, presentation, design state, workflow path, and diagnostics. Registry precedence is inline instance override, custom `contentKey`, shape content, then global fallback.

Vue exposes components and named slots; React exposes component maps and render props; vanilla exposes trusted renderer functions. Shared semantic regions are full content, left icons, right icons, eyebrow, title, description/content, badges, and footer. Full-content replacement never takes ownership of shell geometry, ports, focus, selection, diagnostics, or resize behavior.

## Playground

One state model drives Vue, React, and vanilla tabs and an optional synchronized side-by-side view. Required areas are Workbench, Workflow/Subworkflow Composer, Theme Studio, Shape Studio, Node Rule Studio, Connectivity Studio, Content Preview, Import/Export, Storage, Diagnostics, and Guidelines.

**Renderer scope corrected 2026-10-06:** under the accepted `playground-renderer-scope-decision-2026-10-05.md` Option A, the preceding sentence's three renderer modes and synchronized parity view belong to the public playground **library**, not the shipped visual app. The app remains vanilla-only and keeps its framework ban. The named areas do not establish that editing studios already exist in the app; required authoring work remains assigned in the governing epics and is not retired by this renderer-scope correction. Existing Story 7.2 owns the corresponding published-topic correction and regenerated Guidelines/MCP/VS Code Guidelines verification.

The composer authors sample workflows for design verification; it does not execute production workflow behavior. Edits are transactional with undo/redo and dirty-state visibility.

## Storage

`ProfileWorkspaceStore` is separate from the existing per-workflow `DesignStore`. IndexedDB stores profiles, drafts, recent imports, samples, and supported filesystem handles. Browser folder access uses the File System Access API when available; VS Code/Coder uses `workspace.fs`.

Folder mode supports explicit read-only/read-write selection, content-hash stale-write detection, temp-and-rename writes where available, external-change notifications, reload/conflict handling, and a persistent git/backup warning.

## MCP

Server display name is Beehexa Workflow Designer; machine ID is `beehexa-workflow-designer`; tools use `bwd_` prefixes. Baseline transport is stdio JSON-RPC. Tools cover onboarding, path explanation, validation, migration dry-run, shape/token/connectivity lookup, node and connection tracing, deterministic examples, doctor, and version/status.

Read-only resources cover schema, Guidelines, themes, rules, connectivity, registries, framework integrations, import/export, migration, and examples. Critical resource content is mirrored through text-returning tools for clients that do not expose resources.

**Support disposition — final 2026-10-06:** publish the exact measured `(client, platform, clientVersion)` evidence set, derived from evidence rows. A missing pair is manual/unverified with generated config/guidance, no automatic installation and no invented evidence ID; it is not proof an OS is unsupported. Keep runtime floors unchanged. Adding measured evidence promotes only the matching configuration. The historical seven Linux rows do not mean all Linux versions are supported or that macOS/Windows cannot work.

## VS Code extension

The independently packaged Beehexa Workflow Designer extension reuses the Beehexa logo family, prefers the workspace extension host, bundles synchronized playground and MCP artifacts, and reports their versions. Commands start/stop/open the local playground, manage the profile folder, import/export/validate/reload profiles, install/register MCP, run MCP Doctor, and open Guidelines.

Commands exist after activation. Host workflow surfaces run only after explicit adapter registration. The shipped playground binds loopback on an ephemeral port and opens through VS Code URI forwarding in remote/Coder workspaces; it is not a development server and does not fetch runtime `latest` packages.

**Consumer contract clarified 2026-10-06:** explicit registration above means the neutral public contract a consumer adapts to, scheduled under Story 5.1/CAP-14/AD-29; it is not mandatory adoption by any named internal product. AD-30's adoption/legacy-removal gate is retired in the canonical architecture companion. Release BOM compatibility and scene/visual parity under AD-33/AD-36 remain mandatory.

## Optional source adapter and distribution boundary — R1 decided 2026-10-06

The Designer's ordinary main entries accept neutral public inputs and do not reach HexaSync. The explicitly selected `@beehexa/workflow-designer-sources/hexasync` entry owns frontend/worker and vNext conversion. Its caller supplies identity/compiler/catalog bindings from the caller's own native installation; Graphkit has no HexaSync dependency or optional peer. The native engine remains outside Graphkit and retains its own compilation/registry contracts. Graphkit callers use the injected adapter contract, with no compatibility re-export or copied native compiler. The remaining source checkout's empty reverse-edge set is a one-time extraction check, never a permanent cross-repository gate.

Every Designer package, including the new AI toolkit, and the own VSIX carries its local commercial license and applicable third-party notices/source statements. The pre-existing Graphkit root MIT grant, other MIT products and previously granted rights remain unchanged. Required notices and source availability belong in local artifacts; publication and release-evidence campaigns are not development prerequisites. Neither commerciality nor support posture awaits another approval.
