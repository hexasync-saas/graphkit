---
title: Workflow Designer Product Requirements
status: approved
updated: 2026-10-13
change_source: sprint-change-proposal-2026-10-13-graphkit.md
product_root: /config/feats/workflow-designer/graphkit
targetRepository: /config/feats/workflow-designer/graphkit
targetBranch: feats/workflow-designer
---

# Workflow Designer Product Requirements

## Product boundary

**Governing boundary 2026-10-13:** Graphkit is the standalone Workflow Designer product for community consumers. Canonical product root is `/config/feats/workflow-designer/graphkit`; all Designer package/build/test/docs/QA assets live there. Independent MCP, AI toolkit/plugin/skills and playground require no IDE or extension. The own Designer extension includes those capabilities; HexaSync Templates is unrelated and never a prerequisite. Public `@beehexa/workflow-designer-*` names and command IDs stay stable.

Product-local `docs/planning/SPEC.md` plus its companions is the complete current contract; ideation-hub is orchestration/history, never a runtime/test input. Preserve existing completed capabilities and exact retirements. Community audience does not silently relicense extracted commercial artifacts or revoke Graphkit's pre-existing root MIT grant. No approval question is reopened.

Functional/schema/local package correctness remains required, including actual installed MCP/tool and playground behavior. Do not manufacture provenance/evidence/production/performance-review machinery or restore withdrawn publication/PR/merge/deploy tasks. Earlier source paths/version measurements below are historical.

Templates [PR18](https://github.com/hexasync-saas/hexasync-templates-vscode-ext/pull/18) and [PR19](https://github.com/hexasync-saas/hexasync-templates-vscode-ext/pull/19) are CLOSED and superseded, not merged. PR18 precedes PR19; PR19 precedes extraction snapshot `a1282642`, which includes 21 subsequent commits. Their Designer feature histories are already included in the twelve extracted packages; Graphkit adds a thirteenth AI toolkit. No whole-PR cherry-pick, Templates/main merge or further Designer implementation belongs in Templates. Native compiler/model changes stay in HexaSync's own product, with explicit caller-owned injection into the optional Graphkit adapter and no copied dependencies. Templates-only CI/publishing wrappers are excluded intentionally, not lost runtime features.

PR18 latency/host/calibration failures and old Story1.17 results remain historical, non-gating observations; do not relabel failed evidence or automatically complete a story from extraction. Former Story8.4's exact retired identity stays retired, never done or reopened.


Workflow Designer is a reusable library for drawing and arranging workflows. A host supplies a parent workflow with steps and optional sub-workflows. The designer derives visible nodes and routes, renders them, owns presentation state, and exposes that state and user interactions to the host.

The library does not model Pullers, Pushers, Profiles, Templates, Dashboard entities, Core API resources, or arbitrary domain relationships. A host may obtain a workflow from any of those sources, but it maps only the workflow tree into this contract.

> **Development-scope note 2026-10-11 (user Jazz).** Deploy, registry publication (npm), VS Code
> Marketplace listing, GitHub Release assets, PR creation/merge, default-branch landing, review-approval
> workflows and production rollout are not delivery requirements of the current development task. Where
> this PRD or its epics speak of published or installed artifacts, the requirement is satisfied by
> consumer-local behavior proved with locally packed artifacts (`npm pack` tarballs, the locally built
> VSIX). Commercial licence artifacts remain product content. See `epics.md` Epic 8 and sprint-status
> action item `scope-change-2026-10-11-development-only`. Prior text is retained as history.

### Documentation production boundary

Consumer documentation describes the public behavior implemented by the Workflow Designer packages, playground, extension, and MCP server at the reviewed commit. Documentation work may author, index, package, and serve documents through the existing MCP knowledge surface. It does not create product behavior, host support, probe evidence, browser applications, or standalone sample codebases merely to make a statement or example true.

Documentation accuracy is established by reading the current source, public APIs, schemas, manifests, and implemented behavior, followed by technical review. Existing parse, link, and type checks may be reused when they directly validate the document. If the implementation does not support a proposed claim, the document states the limitation or omits the claim; the documentation story does not implement the missing feature.

## Users and journeys

- Application developers embed the Vue, React, or vanilla renderer and pass a workflow tree.
- Workflow users navigate parent and nested workflows, inspect nodes, and edit presentation when enabled.
- Host applications register only the interactions they support, such as opening a drawer on node click.
- Host applications may use the default local store or persist a design snapshot in their own server or extension storage.
- Community agent users install standalone MCP, local plugin bundle or generated skills without an IDE.
- Community design users run the standalone playground and export portable profiles/workflow designs without an extension.
- VS Code users optionally install the own Graphkit VSIX with toolkit, MCP and playground included.

## MVP input

### Workflow definition

A workflow has:

- id or key, with id preferred and key as fallback;
- name;
- steps;
- optional subWorkflows.

A step has:

- id or key, with id preferred and key as fallback;
- name;
- optional type, displayType, or provider discriminator;
- routing fields used by a supported routing reader;
- arbitrary source fields preserved for custom rendering and host callbacks.

The input is readonly. The designer derives an internal scene but does not require the host to prebuild nodes, edges, ports, groups, revisions, aliases, provenance, or diagnostics.

Arbitrary source fields remain available through the exact readonly workflow and step references passed to trusted host renderers and callbacks. Library-owned readers and headless algorithms inspect only their declared own-data fields and bounded array indices. Unrelated fields are opaque: core does not enumerate, clone, freeze, serialize, fingerprint, or persist them. This known-field projection is an implementation-safety boundary, not a neutral graph DTO and not a requirement that the host copy or normalize all of its source data.

Ordinary own-data records and bounded dense arrays are the supported core-data shapes. Known accessors are rejected without invoking their getter; inherited known fields are treated as absent. Transparent Proxies and exotic objects are unsupported, are not proactively detected with `structuredClone`, and carry no promise that their traps are side-effect-free. Reflection failures, including failures from revoked Proxies, are translated to stable structured diagnostics rather than escaping as raw runtime exceptions.

The model package exposes `defineWorkflow(workflow)` as an optional identity-preserving TypeScript authoring helper. It returns the same object and keeps narrow host-defined step fields; it performs no validation, normalization, routing, persistence, or business action. A host can also pass a structurally compatible workflow directly to the later designer facade.

### Parent and sub-workflows

Sub-workflows use the same contract recursively. Each rendered workflow has a deterministic workflow path made from the resolved identity of each workflow from root to leaf. Duplicate or missing identities produce diagnostics instead of unstable generated identities.

### Routing behavior

The designer derives routes without evaluating runtime expressions.

| Family | Ordinary routing | Conditional routing |
|---|---|---|
| Legacy worker | next | IF and SWITCH read data, then input |
| Dashboard frontend workflow | next, including nested conditional next | IF and SWITCH read metadata; onCancelled is a separate route |
| hexasync.workflows | next, including inline routeKey/routes | IF reads true/false; SWITCH reads cases including the default key; onFailure is separate |

The designer may auto-detect a family from stable discriminators. A workflow-level routing reader override resolves ambiguous inputs. The library reports missing targets, duplicate identities, mixed syntax, and unsupported route shapes.

The presence of an inputs field is preserved as source data but is not a legacy runtime routing fallback unless an explicit custom reader is registered.

## Visual design state

The designer owns presentation values that are not part of workflow execution:

- node position and size;
- port placement;
- edge waypoints and styles;
- collapsed or expanded nested-workflow state;
- viewport;
- renderer-specific presentation extensions.

The public facade provides:

- getCurrentDesign(): returns the current serializable design snapshot;
- applyDesign(design): validates and applies a compatible snapshot;
- resetDesign(): restores derived/default presentation.

A design snapshot contains a schema version, workflow path, per-node and per-edge presentation, viewport, and optional extensions. It contains no required business entity, profile, or overlay-profile metadata.

`applyDesign` is atomic. Malformed snapshots, schema-version mismatch, or workflow-path mismatch are rejected without changing current state. A valid snapshot may be partially applied only for topology drift: matching identities apply, stale identities are ignored with diagnostics, and current identities absent from the snapshot retain current/default design. Older/newer versions require explicit migration outside `applyDesign`.

## Persistence

One logical design is stored per workflow path:

    _hx:workflow-designer:{workflow-id-or-key}[:{nested-id-or-key}]

The canonical identity is the workflow-path array. The default physical key appends `JSON.stringify(workflowPath)` to the prefix, for example `_hx:workflow-designer:["puller-42","beforePullSteps"]`. The adapter rejects an empty path and non-string/blank segments without coercion. JSON array encoding preserves segment boundaries, so delimiter characters inside IDs cannot collide. A host may add tenant, user, workspace, or environment scope outside the workflow path when shared storage requires it.

Persistence is a port, not a fixed backend:

    load(workflowPath)
    save(workflowPath, design)
    delete(workflowPath)

The browser package may provide an IndexedDB adapter. VS Code, memory, and server-backed adapters implement the same port. The host can also ignore the store and call getCurrentDesign/applyDesign directly.

## Interaction and customization

Custom node rendering receives the readonly workflow path, exact readonly source step, derived route information, and current design state. The host can register components, icons, shapes, and presentation rules.

Parent-registered components, callbacks, and resource resolvers are trusted host code, not sandboxed plugins. Workflow values remain data: default renderers use escaped text and never turn workflow fields into templates, executable code, dynamic imports, raw HTML/SVG, or network requests. Icons/resources are stable references resolved by a trusted host registry; unknown references fall back accessibly. Remote URLs, data URLs, raw markup, and arbitrary file/command schemes are denied by default and require an explicit host policy outside core.

Supported interaction hooks include ready/get-designer, node click, node double-click, node drag, node resize, edge click, design change, diagnostic, and error. Framework packages expose them in native form:

- Vue emits and component refs;
- React callbacks and refs;
- vanilla DOM callbacks and getDesigner.

No registered business-action handler means no business action. Internal visual edits may still update design state when editing is enabled. Ordinary callbacks receive the source step already provided by the host; a payload allowlist is not part of this component contract.

## Layout and rendering

The core derives a stable internal graph and supports deterministic initial layout, collision-free ports, obstacle-aware edges, separated parallel edges, and readable crossings. Applying automatic layout must not overwrite positions explicitly restored from a design snapshot unless the host requests relayout.

Crossing treatments are renderer-neutral geometry, not repair hints. Their emitted endpoints must be finite, remain on the selected segment in its authored direction, reproduce the canonical local/absolute frame, retain a non-zero representable span, and report an actual size no greater than the requested maximum. Geometry that cannot satisfy every postcondition produces a stable precision diagnostic and no invalid treatment instruction.

The renderer must support keyboard navigation, focus visibility, zoom/pan, reduced motion, high contrast, and diagnostics that are available without relying only on color.

## Package entrypoints

The current public entrypoints below retain the dedicated `@beehexa/workflow-designer-*` namespace. Historical source commit `c30edff` separated them from the different HexaSync renderer family; `@beehexa/hexasync-workflow-*` is not this product. Current installation is proved with local Graphkit archives, not a publication claim. Standalone tool routes are specified by the current installation companion.

- Headless processing: `@beehexa/workflow-designer-core`.
- Vue: `@beehexa/workflow-designer-vue`.
- React: `@beehexa/workflow-designer-react`.
- Vanilla: `@beehexa/workflow-designer-vanilla`.
- Direct model, scene, or layout imports are for low-level extensions and integrations.

There is no umbrella package in v1. UI consumers start from their renderer package; headless consumers start from core.

## Non-functional requirements

- Deterministic output for equivalent workflow and design inputs.
- No mutation of host workflow or step objects.
- Compatible get/apply design round-trip across Vue, React, and vanilla renderers.
- Framework runtime dependencies remain peer dependencies of their renderer package.
- Generic packages have no dependency on HexaSync product-domain repositories.
- Malformed routing yields diagnostics and partial safe rendering rather than arbitrary execution.
- Public snapshots and callbacks are strongly typed and versioned where serialized.
- Library-controlled known-field reads, bounded-index validation, indexing, sorting, geometry, comparison, materialization, diagnostics, and output finalization are covered by deterministic operation accounting. Independent fixed ceilings limit routes, labels, aggregate points, path depth, crossings, instructions, diagnostics, and output objects; a caller-supplied operation budget cannot disable them.
- Every caller-sized allocation reserves operation cost and output-object capacity before allocation. Supported array lengths are checked through their own data descriptor before index traversal or proportional allocation.
- Core never claims to bound work performed inside hostile Proxy traps or trusted host callbacks.
- Release fixtures cover T1 (100 nodes/200 routes/depth 4), T2 (500/1,000/depth 8), and T3 stress (2,000/4,000/depth 12).
- On an idle recorded runner, p95 core work is at most 50 ms/250 ms and first usable browser render at most 1 s/3 s for T1/T2; T3 is bounded-resilience rather than a latency SLA.
- Twenty T2 mount/apply/dispose cycles retain less than 10 MiB after collection where supported.
- Published consumer entries are qualified against their actual packed/built dependency and asset closures outside workspace aliases and repository ancestors: supported exports, owned/peer boundaries, framework/domain isolation, runtime identity compatibility and advertised behavior must be proved. Artifact bytes are attributed observations, not arbitrary caps or numeric growth ratchets; see the approved 2026-10-07 package/bundle-governance correction (historical reference: `../../sprint-change-proposal-2026-10-07-package-bundle-governance.md`).
- JavaScript syntax and browser runtime compatibility are separate contracts. Shipped browser artifacts use the declared `chrome102` build floor unless a later approved compatibility decision changes it. Every browser output is checked from its emitted dependency graph for APIs unavailable at that floor; a syntax-only esbuild target is not compatibility proof. Product browser matrices may additionally qualify exact Chromium, Firefox, WebKit, VS Code floor, and current-stable hosts without weakening the artifact floor.

## Out of scope for v1

- A general-purpose graph database or relationship explorer.
- Profile/task relationship projection.
- Server synchronization, collaboration, conflict resolution, or mandatory compare-and-swap.
- Evaluation of workflow conditions.
- Editing or saving the host business object.
- Universal event envelopes, telemetry export, or callback payload allowlists.
- Automatic migration after a host renames workflow or step identities.
- An umbrella package.

## Success measures

The MVP is accepted when:

1. A host renders a recursive workflow without prebuilding graph primitives.
2. All three verified routing families produce expected routes and diagnostics.
3. Custom renderers and registered callbacks receive the exact readonly source step.
4. Position, size, edge, nested state, and viewport survive getCurrentDesign/applyDesign.
5. Local and host-provided stores can persist the same WorkflowDesign schema.
6. Vue, React, and vanilla expose equivalent capabilities.
7. A consumer can install only its recommended entrypoint without product-domain dependencies.
8. Canonical-boundary, exact-budget, hard-ceiling, reflection-failure, and floating-point representability fixtures pass without enumerating unrelated host fields.
