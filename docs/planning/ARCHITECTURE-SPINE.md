---
name: Beehexa Workflow Designer Product
type: architecture-spine
purpose: build-substrate
altitude: feature
paradigm: Functional Core / Imperative Shell with Hexagonal Ports
scope: Independent Graphkit product; portable profile, playground, MCP, AI toolkit, optional own extension and public consumer integration
status: final
closure: blocker-resolved-2026-10-05
created: 2026-09-25
updated: 2026-10-13
product_root: /config/feats/workflow-designer/graphkit
targetRepository: /config/feats/workflow-designer/graphkit
targetBranch: feats/workflow-designer
historical_code_of_record:
  repo: /config/feats/workflow-designer/hexasync-templates-vscode-ext
  head: 033e426
supersedes: architecture-workflow-designer-2026-09-18
binds: [CAP-1, CAP-2, CAP-3, CAP-4, CAP-5, CAP-6, CAP-7, CAP-8, CAP-9, CAP-10, CAP-13, CAP-14, CAP-15, CAP-16, CAP-17]
withdrawn: [CAP-11, CAP-12]
sources:
  - SPEC.md
companions:
  - surface-contracts.md
  - visual-contract.md
  - security-and-compatibility.md
  - rollout-matrix.md
  - installation-routes.md
---

# Architecture Spine — Beehexa Workflow Designer Product

## Canonical product correction — 2026-10-13

Derived from appended architecture memory under the user's approved separation. Graphkit is the standalone product repository, serving community consumers. Current product packages, scripts, QA, documentation and runtime assets are Graphkit-owned; the normative structural seed below names Graphkit paths. Immutable source-version observations are explicitly historical, not current execution instructions. `graphkit/docs/planning/ARCHITECTURE-SPINE.md` is the self-contained product-local contract; hub content is orchestration/history only.

MCP, AI toolkit and playground install independently of any IDE. The own Designer extension is optional and includes those capabilities; the unrelated HexaSync Templates extension is never required. Existing public package names and command IDs remain unchanged. Preserve existing completed stories including 9.12; migration/toolkit/install stories do not become done without actual parent functional smoke.

This correction amends AD-18, AD-28 and AD-38 immediately, adds stable AD-41–43, and supersedes any old production/provenance/performance-review prescription. Existing core/profile safety, capacity, diagnostics and schema contracts remain binding. Functional/schema/local package correctness is the completion bar. No provenance/evidence machinery, production/performance campaigns, reviewer approval, publication, PR/merge or deployment tasks. Graphkit root's pre-existing MIT grant and artifact-local commercial Designer licenses remain distinct and preserved.

Templates [PR18](https://github.com/hexasync-saas/hexasync-templates-vscode-ext/pull/18) and [PR19](https://github.com/hexasync-saas/hexasync-templates-vscode-ext/pull/19) are CLOSED/superseded without merge or branch deletion. PR18 is an ancestor of PR19; PR19 is an ancestor of extraction snapshot `a1282642`, followed by 21 later commits. Their Designer feature histories are included in the twelve extracted packages; the AI toolkit is Graphkit's thirteenth package. Never cherry-pick/move either whole PR into Templates/main or resume Designer development there. Templates-only CI/publishing wrappers were intentionally excluded, not missing runtime features. Native compiler/model work remains owned by HexaSync's native product and is injected into Graphkit's optional source adapter, never copied.

PR18's retained latency/host/calibration failures remain historical failures, non-gating current development. Extraction/PR closure does not automatically complete old Story1.17; preserve its exact status/history. Former Story8.4 remains retired under its exact key, never done or reopened.


## Status and Closure

**Final.** The one open High finding in `reviews/review-closure.md` (historical reference: `reviews/review-closure.md`) — Rubric H2, "AD-35 names bounded dimensions but supplies no numeric ceilings" — is **resolved as of 2026-10-05**. `DESIGNER_PROFILE_LIMITS` in `workflow-designer-profile/src/designerProfile.ts` at `033e426` is a frozen record of `schemaVersion` plus **twenty-one** numeric ceilings, and AD-35 now enumerates **all twenty-one**, each verified byte-exact against that record. The seven that an earlier revision of this section omitted — `maxStringLength`, `maxClassificationOperations`, `maxClassificationAllocations`, `maxConnectivityOperations`, `maxConnectivityTraceAllocations`, `maxDiagnosticDetailReferences` and `maxSampleWorkflows` — are exactly the allocation and output ceilings H2 demanded, so their omission was the unclosed part of the finding rather than a detail. **Closure review was never re-run**; the resolution is recorded here and, dated, in the closure document itself, so the two no longer disagree.

Implementation observations remain measured at repo `hexasync-templates-vscode-ext`, branch `feats/workflow-designer`, HEAD `033e426`; they do not claim that scheduled contracts are implemented. The 2026-10-06 normative correction below applies the governing product model already accepted on 2026-10-05.

## Changelog

| Date | Event | Absorbed here? |
| --- | --- | --- |
| 2026-09-25 | Spine created against the 2026-09-18 parent. | — |
| 2026-09-30 | Epic 5 correction (`sprint-change-proposal-2026-09-30.md`): mandatory first adoption retargeted from `dashboard-v2`/`control-center` to `workflows-automation` flow and connector preview. | **Silently absorbed** — AD-18 `WAUTO`, the AD-30 aggregate gate, and CAP-12 were edited without a changelog entry. Now recorded. |
| 2026-09-30 | IntelliSense Pack, MCP Knowledge Base, and playground operating-model proposal (`sprint-change-proposal-2026-09-30-intellisense-mcp-playground.md`). | **Not absorbed**. The three named surfaces reached the epics but never reached this spine. AD-39 closes the IntelliSense half; the MCP and playground halves are carried by Epics 6 and 7. |
| 2026-10-01 | Epic 4 restructure. | **Not absorbed**. Recorded only in `implementation-artifacts/sprint-status.yaml` and story artifact `4-1-install-the-dedicated-workflow-designer-extension.md`; this spine was not updated. |
| 2026-10-05 | commit `c30edff` — the designer given its own package identity. **Seven** designer packages carried the `@beehexa/hexasync-workflow-*` prefix and were renamed to `@beehexa/workflow-designer-*`: `-core`, `-model`, `-profile`, `-playground`, `-react`, `-vanilla`, `-vue`. `-docs`, `-mcp` and `-intellisense` already had designer names; `beehexa-workflow-designer-vscode` was renamed to `workflow-designer-vscode`; `workflow-designer-sources` was **created**, not renamed, to invert the designer → HexaSync arrow. The result is **twelve** `workflow-designer-*` packages at `033e426`. The five `hexasync-workflow-*` packages were restored byte-identical to `origin/main`. | **Absorbed 2026-10-05** — Structural Seed, AD-18 graph, package topology. |
| 2026-10-05 | commit `a9d96dc` — the HexaSync VS Code extension decoupled from the designer in full; the `packages/*` HexaSync → designer edge set pinned as an equality at one argued pair. | **Absorbed 2026-10-05** — AD-18 edge deleted and governed by the AD; CAP-11 withdrawn. |
| 2026-10-05 | commit `033e426` — code and tests gated against reading BMAD documents. This is the code of record. | Recorded. |
| 2026-10-05 | Epics 6 (Consumer Documentation & Adoption) and 7 (MCP Knowledge Base Completeness) created; playground-renderer-scope and install-and-distribution decisions accepted; this refresh. | **Absorbed 2026-10-05** — AD-27, AD-39, the MCP `bomHash` known deviation pointing at Story 7.1, the playground scope and install-route citations. |
| 2026-10-06 | Final planning audit correction applies the accepted 2026-10-05 external-consumer product model to this canonical SPEC companion now, not at future Story 9.16. | AD-29 scheduled under Story 5.1/CAP-14; AD-30 and CAP-12 retired; named-consumer migration gates removed. AD-33, AD-36, BOM and parity remain mandatory release contracts. |
| 2026-10-06 | R1 decided under explicit user authority; commercial decision remains final. | AD-18 now requires zero HexaSync → Designer edges, including root, and moves Designer-specific vNext conversion to an optional `workflow-designer-sources/hexasync` adapter. This is an implementation obligation, not implemented code or a renewed approval gate. |
| 2026-10-09 | Story 9.1 implemented the R1 package-boundary decision. | `workflow-designer-sources/hexasync` now owns all HexaSync conversion, generic main entries have no HexaSync reachability, and the native engine has no Designer dependency or conversion compatibility export. |
| 2026-10-11 | Development-only scope change (user Jazz): deploy, npm/Marketplace/GitHub Release publication, PR merge/default-branch landing, review-approval workflows and production rollout removed from the development task. | Stories 8.4, 8.5, 8.9 and 8.12 retired; artifact qualification (AD-38 rule 4, clean packed/extracted consumers) is proved on locally packed tarballs and the locally built VSIX. No AD is weakened; commercial licence artifacts remain binding product content. |
| 2026-10-12 | Story 9.16 publishes the implemented generic integration contract and reconciles the exact governing dates. | AD-29 **planned-and-scheduled under reframed FR29** (Epic 5.1 implementation, 9.16 documentation); AD-30 adoption record/state machine/CAP-12 legacy-removed rule **[RETIRED 2026-10-05]** under approved product model, historically applied by the October 6 audit. AD-33/36 **binding and unaffected**. |

## Design Paradigm

A functional core compiles inert `DesignerProfile`, recursive `WorkflowDefinition`, optional `WorkflowDesign`, and trusted registry metadata into immutable resolutions and `RendererScene`. Imperative shells own framework rendering, browser/VS Code storage, MCP transport, local service lifecycle, and host integration. Hexagonal ports keep storage, content rendering, documentation delivery, and host registration replaceable without moving policy out of the core.

```mermaid
flowchart LR
  W[WorkflowDefinition] --> C[Profile compiler]
  D[WorkflowDesign] --> C
  P[DesignerProfile] --> C
  C --> S[Immutable RendererScene]
  S --> V[Vue adapter]
  S --> R[React adapter]
  S --> N[Vanilla adapter]
  REG[Trusted content registries] --> V
  REG --> R
  REG --> N
  ST[ProfileWorkspaceStore ports] --> APP[Playground shell]
  APP --> C
  DOC[Canonical topic model] --> APP
  DOC --> MCP[MCP shell]
  EXT[VS Code orchestration shell] --> APP
  EXT --> MCP
```

## Core Contracts

*Provenance:* these contracts were inherited from `architecture-workflow-designer-2026-09-18` and absorbed 2026-10-05 as first-class statements. `architecture-workflow-designer-2026-09-18` is retired (`status: superseded`) and is no longer an inheritance source; nothing below dangles on it. Every fact is stated as true at `033e426`.

### Public model

Input objects stay readonly and retain their identity; custom renderers and callbacks receive the exact source step, never a lossy mapped copy. `defineWorkflow` is an optional framework-free authoring helper that returns the exact input object with its narrow inferred type and does not clone, freeze, validate, normalize, resolve identity, derive routes, or construct graph primitives.

`WorkflowStep` is **seven optional fields and no index signature** (`workflow-designer-model/src/workflowDefinition.ts`):

    interface WorkflowStep {
      readonly id?: string
      readonly key?: string
      readonly type?: string
      readonly displayType?: string
      readonly provider?: string
      readonly next?: unknown
      readonly rootStep?: boolean
    }

The dialect fields the parent listed on the base model are not fictional and were not dropped: they live on as core's frozen `RULE_INPUT_SNAPSHOT_EXTENSION_FIELDS` — `name`, `data`, `input`, `inputs`, `metadata`, `true`, `false`, `cases`, `onFailure`, `onCancelled` — which is exactly AD-34's bounded extension namespace. The base model does not claim them universally; the snapshot admits them by name. Structural TypeScript extension remains supported without an index signature. `sprint-change-proposal-2026-09-23.md` ordered this narrowing and it never reached the parent.

### Canonical input projection

Exact source retention and safe core interpretation are separate contracts. Core retains original workflow/step references for trusted host renderers and callbacks while each built-in reader or headless algorithm projects only the fields its own schema declares: a declared property is read through a guarded own-property descriptor, inherited properties are absent and accessors are rejected without invoking the getter; plain own-data records and bounded dense arrays are supported with the own-data `length` descriptor validated against the field-specific ceiling before index inspection or proportional allocation, and holes and indexed accessors are invalid; unknown record and array properties including unrelated string and symbol keys are opaque and never enumerated; core does not apply `Reflect.ownKeys`, spread, generic deep clone/freeze, `JSON.stringify`, or `structuredClone` to arbitrary caller input; transparent Proxies and exotic objects are outside the supported contract and every reflection primitive is guarded so a revoked or explosive value becomes a stable structured input diagnostic with the original exception retained as `cause`; host-registered readers, components, callbacks, and resolvers are trusted host code outside the core operation budget.

### Identity

The identity resolver uses `id`, then `key`. A `WorkflowPath` is the ordered list of resolved workflow identities from root to the active nested workflow; internal element identities include the workflow path plus the resolved step identity. The canonical path is the array itself, encoded collision-free as `JSON.stringify([...workflowPath])` after rejecting an empty path or any non-string/blank segment without coercion, trimming, or Unicode normalization. The default physical key is `_hx:workflow-designer:["root-id","child:key"]`. A decoder parses and revalidates the array and rejects non-canonical input; a host adapter may prefix scope outside this key and a file adapter may encode or hash the complete key but must not join raw segments.

**Missing identity has two mechanisms, not one**. The parent recorded only the diagnostic half. Both are binding: `workflow-designer-model/src/workflowInputError.ts` **fail-fast throws** for unreadable or malformed input, before any diagnostic can be produced, and `workflow-designer-model/src/workflowIdentity.ts` emits `WORKFLOW_IDENTITY_MISSING` and `STEP_IDENTITY_MISSING` diagnostics for readable input whose identity is absent. Duplicate identity within one workflow stays an ambiguity diagnostic. The fail-fast boundary is a precondition on readability; the diagnostic contract applies only past it.

### Derived scene, events, and host actions

The derived scene is immutable. Core defines typed callback contexts — ready/get-designer, node click and double-click, node drag and resize, edge click, design change, diagnostic and error — and renderer packages map them into native framework conventions; a context carries workflow path, exact source workflow or step, derived route/design context, and native event information when relevant. There is no universal event envelope and no payload allowlist. If a host registers no business callback, no host business action occurs. Custom renderers may declare visual actions; the host decides whether they are available and what they do. Diagnostics are deterministic and available to both UI and host. Automatic layout never overwrites applied design without an explicit request.

### Design state and facade

    interface WorkflowDesign {
      readonly schemaVersion: number
      readonly workflowPath: readonly string[]
      readonly nodes: Readonly<Record<string, NodeDesign>>
      readonly edges: Readonly<Record<string, EdgeDesign>>
      readonly workflows?: Readonly<Record<string, NestedWorkflowDesign>>
      readonly viewport?: ViewportDesign
      readonly extensions?: Readonly<Record<string, unknown>>
    }

`NodeDesign` covers position, size, ports, style, and optional renderer data; `EdgeDesign` covers waypoints and presentation; `NestedWorkflowDesign` covers collapse/expansion and optional viewport. `WorkflowDesign` contains presentation only. The facade owns the active state (`workflow-designer-model/src/workflowDesignerFacade.ts`):

    getCurrentDesign: () => WorkflowDesign
    applyDesign: (design: unknown) => ApplyDesignResult
    resetDesign: () => WorkflowDesign
    relayout: () => InitialLayoutResult
    focus: (target: WorkflowNavigationIdentity) => WorkflowNavigationResult

The facade also exposes `navigate`, `getInteractionAvailability` and `dispose`; the five above are the design-state surface. `relayout()` takes no options and `resetDesign()` returns the design; the parent's `relayout(options?)`/`resetDesign(): void` signatures were drift. `focus` **returns** a `WorkflowNavigationResult` — it does not return `void`; it is `navigate` with the navigation key omitted and the focus target substituted into the selection. `applyDesign`'s parameter is **`unknown`, not `WorkflowDesign`**, and that is load-bearing: the facade is a trust boundary over host-supplied and storage-round-tripped snapshots, so `applyDesign` runs the incoming value through `defineWorkflowDesign` itself rather than relying on a caller's type claim. `applyDesign` validates the entire snapshot before mutation: schema version and workflow path must match exactly, and older/newer versions and path mismatches are rejected atomically with explicit migration kept outside `applyDesign`. Invalid geometry or extension data rejects the operation without changing current state. A structurally valid snapshot is topology-tolerant — matching node, edge, and nested-workflow entries apply, stale identities are ignored and reported deterministically, current identities absent from the snapshot keep current/default design, and unknown extension namespaces apply only when registered. The result is `applied`, `partially-applied`, or `rejected`; after success `getCurrentDesign()` returns the normalized complete current snapshot. The source workflow is never changed. `DesignStore` stays a three-method port (`load`/`save`/`delete` by workflow path) with memory, IndexedDB, VS Code, and host adapters; no overlay profile, reconciliation engine, collaboration protocol, or mandatory CAS belongs in the v1 core.

### Custom-renderer and resource security

Workflow values are untrusted data. Default rendering uses text, never workflow-selected templates, raw HTML APIs, condition execution, `eval`, or dynamic imports. Components, vanilla lifecycle functions, resource resolvers, and handlers registered by the parent are trusted application code with the parent's privileges and are not a sandbox boundary. Workflow-authored icon/resource values are inert stable references and core performs no fetch; a trusted host registry resolves a reference to a framework-native component or approved local resource and an unknown reference produces an accessible fallback. V1 denies raw HTML/SVG strings, remote/data/file/command URLs, CSS imports/URLs, event attributes, and workflow-selected modules by default. Any opt-in URL/inline-image adapter enforces scheme, origin, MIME, and byte limits with a real parser/sanitizer; regex rewriting alone is not a guarantee. VS Code additionally uses `asWebviewUri`, constrained `localResourceRoots`, and a `default-src 'none'` CSP.

### Capacity and compatibility release contract

Graph-size tiers are reproducible fixtures over the whole recursive tree: T1 = 100 nodes/200 routes/depth 4, T2 = 500/1,000/depth 8, T3 stress = 2,000/4,000/depth 12. All twenty-one profile capacities and inherited compiler/operation/allocation limits retain exact/next deterministic boundary coverage; T3 remains bounded and complete without overflow or data loss. Developer CI uses the tiers for functional/capacity behavior, not timing. It preserves compile/unit/type, JSONata security, artifact/package-content, ownership, licence, archive-integrity and clean packed/extracted consumer checks, then runs one functional extension smoke with one already-installed VS Code executable and one Chromium/Playwright functional browser pass. Performance, real-environment, compatibility and cross-platform qualification belong to external testers and do not block developer build completion.

### Package topology

Framework runtimes are peer dependencies. `workflow-designer-core` owns public model, identity, readers, compiler, scene, layout contracts, design state, facade, and store port; `-vue`, `-react`, and `-vanilla` own their framework projection, callbacks, registries, refs, and optional browser store wiring. Lower-level `-model` and `-profile` packages exist but are not the recommended UI entrypoint. Generic packages cannot import Dashboard, Core API, profiles, templates, or product-domain models. Package names are no longer `@beehexa/hexasync-workflow-*` — see the Structural Seed warning.

## Invariants & Rules

### Invariants 1–13

1. The host supplies workflows; the designer does not discover business entities.
2. The host never has to prebuild graph primitives for supported syntax.
3. Source workflows and steps are never mutated.
4. `id` wins over `key` everywhere.
5. Routing readers derive routes but never execute conditions.
6. `WorkflowDesign` is presentation-only and serializable.
7. `getCurrentDesign`/`applyDesign` behave equivalently across renderers.
8. Unregistered business events have no business effect.
9. Automatic layout does not overwrite applied design without an explicit request.
10. Diagnostics are deterministic and available to both UI and host.
11. Core interprets only declared known fields; unrelated source extensions remain opaque and exact source references remain available to trusted host code.
12. Transparent Proxies/exotics are unsupported, reflection failures are structured, and no speculative full traversal is used for Proxy detection.
13. Library-controlled caller-sized work is metered and hard-bounded before allocation; emitted treatment geometry is representable and segment-safe.

### AD-16 — Functional Core / Imperative Shell with Hexagonal Ports [ADOPTED]

- **Binds:** All capabilities and product units.
- **Prevents:** Renderer, storage, MCP, extension, and host units independently reimplementing profile or rule semantics.
- **Rule:** A pure profile compiler combines inert profile, workflow input, optional design, and trusted registration metadata into immutable resolutions and scene; I/O and framework behavior stay in ports and shells.

### AD-17 — Three distinct state contracts [ADOPTED]

- **Binds:** CAP-1, CAP-2, CAP-6, CAP-7.
- **Prevents:** Portable policy, workflow semantics, and instance layout becoming one incompatible persistence shape.
- **Rule:** `WorkflowDefinition` owns semantics, `WorkflowDesign` owns per-workflow instance presentation, and `DesignerProfile` owns portable visual policy; none embeds or versions another.

### AD-18 — One-way package dependency graph [ADOPTED]

- **Binds:** CAP-1 through CAP-13.
- **Prevents:** Circular packages, playground-only private behavior, and a HexaSync package depending on the designer line.
- **Rule (R1 decided 2026-10-06; Graphkit cutover 2026-10-13):** Neutral model/profile packages depend only downward; core consumes them; renderer adapters depend on core and peer frameworks; aggregate shells use public contracts. Generic Graphkit entries never depend on HexaSync. The explicitly selected `@beehexa/workflow-designer-sources/hexasync` adapter owns Designer conversion (`projectVnextWorkflowInput`, `adaptVnextWorkflowDefinition` and conversion types) and requires caller-supplied native identity/compiler/catalog bindings. Graphkit declares no HexaSync dependency or peer. Native `compileVnextWorkflowGraph`, `compileVnextRegistrySnapshot`, native model and registry contracts remain in HexaSync's own product. Its packages/extension must not depend on Designer; no copied native compiler, fallback, compatibility export or permanent source-checkout gate.
- **Functional boundary:** Graphkit build/tests and packed public entries use only Graphkit-owned packages plus declared third-party dependencies. The source repository's one-time extraction check verifies its remaining HexaSync extension/packages have no Designer edge; it is not a permanent cross-repository release or review gate.
- **Measured disposition (Story 9.1, 2026-10-09):** the engine retains only native `compileVnextWorkflowGraph`/`compileVnextRegistrySnapshot` behavior and has no Designer manifest or source edge. `projectVnextWorkflowInput`, `adaptVnextWorkflowDefinition`, their public types and every worker/frontend adapter are available only from `workflow-designer-sources/hexasync`. The playground main invokes only a caller-supplied adapter and otherwise accepts the generic dialect or rejects an unsupported dialect actionably.
- **No replacement entanglement:** Consumers supply real native identity/compiler/catalog functions through the optional adapter's documented structural bindings. Graphkit owns the conversion, not a copied native compiler, hidden import, fallback or compatibility re-export.
- **Optional installation contract — amended 2026-10-13:** `/hexasync` has no HexaSync dependencies or peers. Its input requires caller-owned identity/compiler/catalog bindings as appropriate; a HexaSync application obtains those from its own installed native packages. Generic Graphkit installation and tests need no domain repository. The experimental adapter signature changes are documented in its package changelog and every Graphkit-owned caller is migrated.
- **Current repository boundary — amended 2026-10-13:** Every Designer package and its tests/build assets live in Graphkit; the source checkout is no ongoing dependency. Toolkit and own extension are aggregate shells consuming existing public semantics. No generic install requires Templates. The exactly-empty reverse-edge result in the source is one-time extraction acceptance, not a future cross-repository build/test gate.

```mermaid
flowchart TD
  PROFILE[workflow-designer-profile] -->|depends on| MODEL[workflow-designer-model]
  CORE[workflow-designer-core] -->|depends on| MODEL
  CORE -->|depends on| PROFILE
  VUE[workflow-designer-vue] -->|depends on| CORE
  REACT[workflow-designer-react] -->|depends on| CORE
  VANILLA[workflow-designer-vanilla] -->|depends on| CORE
  SOURCES[Optional workflow-designer-sources/hexasync adapter] -->|depends on| MODEL
  FIXTURE[Optional HexaSync consumer] -->|injects native identity/compiler/catalog bindings| SOURCES
  DOCS[workflow-designer-docs] -->|depends on| PROFILE
  INTEL[workflow-designer-intellisense] -->|depends on| PROFILE
  PLAY[workflow-designer-playground] -->|depends on| CORE
  PLAY -->|depends on| VUE
  PLAY -->|depends on| REACT
  PLAY -->|depends on| VANILLA
  PLAY -->|depends on| DOCS
  MCP[workflow-designer-mcp] -->|depends on| PROFILE
  MCP -->|depends on| CORE
  MCP -->|depends on| DOCS
  EXT[workflow-designer-vscode] -->|depends on| PLAY
  EXT -->|depends on| CORE
  EXT -->|depends on| PROFILE
  EXT -->|depends on| VUE
  EXT -->|depends on| REACT
  EXT -->|depends on| VANILLA
  EXT -->|depends on| INTEL
  EXT -->|depends on| DOCS
  EXT -->|depends on| MCP
  CONSUMER[Optional consumer application] -->|public contract, not required adoption| VUE
  CONSUMER -->|public contract, not required adoption| VANILLA
  CONSUMER -->|public contract, not required adoption| REACT
  TOOLKIT[workflow-designer-ai-toolkit] -->|generated knowledge and bundled runtime| DOCS
  TOOLKIT -->|bundled stdio runtime| MCP
  EXT -->|bundled toolkit assets| TOOLKIT
```

### AD-19 — Canonical profile compiler is the sole resolver [ADOPTED]

- **Binds:** CAP-1, CAP-2, CAP-3, CAP-4, CAP-6, CAP-13.
- **Prevents:** Vue, React, vanilla, MCP, or hosts selecting different rule winners or styles.
- **Rule:** `workflow-designer-profile` alone parses, migrates, validates, normalizes, and preserves each rule's source declaration index in a versioned `CompiledProfileInput`. Core exposes one public `compile` contract — `async compile<TStep>(input: DesignerCompileInput<TStep>): Promise<DesignerCompileResult<TStep>>` over `{ profile, workflow, design, registrations }` — and resolves to the immutable scene plus complete ordered diagnostics. `DesignerCompileInput.design` is **required**, not optional: `compile` throws a `TypeError` when `design.nodes` is not an own data record, and again per entry when a node entry is not one. A missing or synthetic design is a caller defect, not a diagnostic. No consumer reconstructs rule order from maps/IDs or re-resolves profile semantics.

### AD-20 — Inert portable configuration boundary [ADOPTED]

- **Binds:** CAP-1, CAP-2, CAP-5, CAP-7.
- **Prevents:** Imported YAML executing application code or depending on renderer internals.
- **Rule:** Profiles contain versioned data, semantic tokens, approved style properties, registry keys, and bounded expressions only; component code, raw CSS blocks, HTML, callbacks, modules, and host class implementations stay outside YAML.

### AD-21 — Deterministic rule algebra [ADOPTED]

- **Binds:** CAP-3, CAP-4, CAP-13.
- **Prevents:** Units resolving overlapping node or connection rules differently.
- **Rule:** Priority is the first key. At equal priority, node simple-match specificity is the count of matched declared own-data fields, JSONata specificity is zero, and connection specificity is two endpoints before one; remaining ties use source declaration index then stable rule ID. Every multi-match is diagnostic and invalid evaluation uses a stable fallback.

### AD-22 — JSONata is an isolated classifier

- **Binds:** CAP-3, CAP-13.
- **Prevents:** Expressions gaining host privileges or stalling UI/server execution.
- **Rule:** Advanced classification uses core's exact `jsonata@2.2.2` runtime dependency and shared `DESIGNER_PROFILE_LIMITS`; profile owns declaration validation only, and no evaluator subpath is exported. While `jsonata#833` remains open, source admission rejects picture-form/chained `$toMillis`, denied aliases/higher-order/partial calls, custom `function`/`λ` declarations, and newly disclosed unbounded built-ins while preserving parsed conditional `? :` expressions. The built-in runtime is Node-only: a disposable worker outside UI/extension-host event loops receives no secrets, filesystem, network, environment, host functions, bridges, external binary, or custom allocation capabilities. The parent enforces 250 ms/T1, 1 s/T2, or 5 s/T3 through startup, evaluation, successful termination, and reaping; V8 managed heap is capped at 48 MiB old plus 16 MiB young while snapshot and transported output bytes are bounded separately. Browser/no-Node hosts fail closed with `DESIGNER_JSONATA_RUNTIME_UNAVAILABLE`, never main-thread evaluation. Aggregate output uses a compact truncation marker so core reconstructs exact output-limit failures from original evaluation/rule/declaration coordinates.

### AD-23 — Connection appearance resolves atomically [ADOPTED]

- **Binds:** CAP-4.
- **Prevents:** Edge, marker, and route handles disagreeing on connection identity or color.
- **Rule:** One `ResolvedConnectionAppearance` owns one color and every edge, marker, source-handle, and target-handle form; route-specific ports consume it without independent color resolution.

### AD-24 — Content code is a trusted registry port [ADOPTED]

- **Binds:** CAP-5.
- **Prevents:** Shape classification serializing framework code or full-content overrides taking designer mechanics.
- **Rule:** A public readonly versioned `ContentContext` carries exact `sourceStep`, resolved shape/classification/presentation, design state, workflow path, and diagnostics. Resolution order is inline node override, custom content key, shape content key, then global fallback. Every adapter projects the same fields and lifecycle without recomputation; missing/throwing registrations emit catalog diagnostics. Full-content replaces only the interior while shell, ports, selection, diagnostics, accessibility, and resizing remain designer-owned.

### AD-25 — Profile workspace persistence uses optimistic concurrency

- **Binds:** CAP-1, CAP-7.
- **Prevents:** `DesignStore` and multi-file profile workspaces sharing incompatible saves or silently overwriting AI edits.
- **Rule:** A `ProfileWorkspaceStore` separate from `DesignStore` saves a versioned `WorkspaceSnapshot { revision, files[path].hash }`. Paths and canonical hash bytes are fixed by the profile package; stores compare the complete loaded snapshot before writing, stage every member, publish the manifest/revision as commit point, recover abandoned staging, and never direct-overwrite after stale comparison. IndexedDB is cross-browser default. Selected-directory mode is feature-detected Chromium-only, permission-revalidated, and correctness relies on hash comparison before each write; observation is best-effort with explicit refresh/polling fallback. VS Code uses `workspace.fs`.

### AD-26 — Canonical documentation model and authoring boundary [ADOPTED, CORRECTED 2026-10-09]

- **Binds:** CAP-8, CAP-10, CAP-13.
- **Prevents:** Consumer documents drifting from implemented public contracts, and documentation work expanding into a second product or qualification programme.
- **Rule:** Source code and public contracts are authoritative for implemented behavior. Authored topic records and documents are the canonical publication source for consumer prose. A technical review of the current source, APIs, schemas, manifests, and behavior establishes semantic accuracy. Generation and parity checks establish only that publication surfaces received the same authored content; they do not prove that the content is true.
- **Implementation boundary:** Documentation work may author documents, add stable document identifiers and minimal classification metadata, include documents in the existing MCP index, and make indexed documents readable through the existing MCP transport. It may reuse existing parse, link, and type checks. It must not create or rebuild designer, renderer, playground, extension, host-support, probe/capture, browser-viewer, registration, release-status, IntelliSense, or standalone sample-application behavior merely to make documentation prose or an example true. Missing behavior is documented as a limitation or omitted and remains separate product work.

### AD-27 — Text-only MCP baseline [ADOPTED]

- **Binds:** CAP-8, CAP-10, CAP-13.
- **Prevents:** Clients rejecting rich or unknown result parts.
- **Rule:** The dedicated stdio server negotiates **three** protocol revisions — `2025-06-18`, `2025-03-26`, `2024-11-05` — with spec-compliant fallback: a recognized revision is echoed back, so a `2024-11-05` client gets a `2024-11-05` session. **Nothing is refused**. `negotiateWorkflowDesignerMcpProtocolVersion` (`workflow-designer-mcp/src/protocolVersion.ts`) returns the preferred revision for anything else — unknown, future, non-string or malformed — and never throws, and `stdioTransport.ts` **rewrites** the `initialize` request's `protocolVersion` to that negotiated value rather than erroring, so the SDK's echo and this package's declared list are the same string by construction and the response can never name a revision outside the list. An unrecognized revision is therefore answered with the preferred revision, not rejected; a client that cannot speak it discovers that from the echoed value. It is not one fixed revision; `WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION` is the server's preferred revision, not its only one, and a hard rejection of the older revisions would leave conformant clients unable to open a session at all. The server returns one text content part for baseline tools. Machine-readable tools use a versioned JSON text envelope; explanatory tools use Markdown text. Domain failures are successful tool results with `isError: true`; JSON-RPC errors are reserved for protocol/transport failures. Resource URIs, MIME types, declared capabilities, initialization, shutdown, and the `bwd_*` tool catalog are fixed by public schemas and shared conformance fixtures. Richer content requires a named certified client profile.

### AD-28 — Dedicated extension owns orchestration, not semantics [ADOPTED]

- **Binds:** CAP-9. *(Previously also CAP-11, withdrawn 2026-10-05.)*
- **Prevents:** The extension becoming a second compiler or fetching mismatched runtime-latest packages.
- **Rule:** Cohort identity is the release **`bomHash`**, not a version string: the cohort is deliberately not version-uniform (`-profile`/`-core`/`-model` at `2608.7.4`, every other designer package at `2608.20.17`), which AD-36 permits because the BOM is keyed by component role rather than by package name. The workspace extension bundles one release cohort of playground assets, MCP Knowledge Base assets, Guidelines assets, and IntelliSense Pack schemas, reports its BOM hash, and delegates semantics to public packages. It binds remote `127.0.0.1` on an ephemeral port, resolves the localhost URI with `vscode.env.asExternalUri` or opens it with `vscode.env.openExternal`, treats the returned URI as opaque, and never binds to or assumes the forwarded authority is loopback.
- **Runtime ownership:** The Designer MCP package is the sole production SDK owner within the Designer release cohort and its reachable runtime closure. Unrelated independently packaged template MCP products and QA-only declarations are not Designer runtime owners. Other Designer production SDK owners, incorrectly externalized owned runtime and incompatible duplicate singleton execution fail. Core retains ownership of pinned Node JSONata, including its dependency resolution from final packed/staged entries; a repository-installed dependency is not packaged proof.
- **Current bundle contract — amended 2026-10-13:** Own extension additionally bundles the Designer AI toolkit's generated skills/references and independent installer/server capabilities. Standalone toolkit, MCP and playground never require this extension, and the VSIX never requires Templates or downloads another runtime product.

### AD-29 — Public consumer registration contract [PLANNED AND SCHEDULED — reframed FR29; Stories 5.1 and 9.16]

- **Binds:** CAP-9, CAP-14. *(CAP-11 and CAP-12 retired; their named-consumer adoption gates do not survive.)*
- **Prevents:** A global default-off flag making installation and surface ownership ambiguous, or a named consumer requiring a privileged integration port.
- **Status at `033e426`:** not implemented. The exported extension API is narrower: `Object.freeze({ apiVersion: 1, commandIds, capabilities, versionStatus })` (`workflow-designer-vscode/src/activation.ts`). There is no host ID, route ID, registration result, duplicate rejection, or lookup. **Re-graded 2026-10-06:** the public contract is scheduled implementation work under Story 5.1, not deferred internal adoption and not a claim of delivery.
- **Current implementation/documentation:** the existing Epic 5.1 public Model registry at canonical product baseline `9bff946ae46de2051a7f2113c77d1c3c78e03c74` implements this boundary; the extension exports `hostRegistrations`. Story 9.16 publishes the generic consumer contract in the existing vanilla embedding chapter and hosting topic, with installed TypeScript/renderer proof. “Planned-and-scheduled” is the regrade of the formerly deferred obligation, not a claim that the now-built registry remains absent. Reframed FR29 has no named-consumer adoption requirement. Protocol is 1; capabilities are opaque consumer-versioned names, with no separate numeric capability-version field.
- **Rule:** A public `HostRegistration` contract fixes consumer-supplied host ID, route ID, adapter capability/protocol version, registration result, duplicate rejection, lifetime/disposal, activation handshake, and lookup. VS Code cross-extension discovery uses `extensions.getExtension(id).activate()` and its exported API; in-process web consumers use the same neutral contract directly. Unsupported or unregistered versions emit catalog diagnostics. No named internal consumer must register or migrate before the library can ship; consumer-owned rollback and legacy removal remain outside this product's completion gates.

### AD-30 — Adoption requires executing host code [RETIRED 2026-10-05]

- **Binds:** None currently. Formerly CAP-12 and also CAP-11; both capabilities are retired from the product contract.
- **Prevents:** A historical named-consumer adoption obligation being mistaken for a current library capability or release gate.
- **Dated ground:** the approved 2026-10-05 governing product model in `SPEC.md` and `../../sprint-change-proposal-2026-10-05-product-model.md` §§2.1–2.3 makes the designer an external-consumer commercial library/design tool, retires CAP-11/CAP-12, keeps and schedules Story 5.1 and supersedes FR29/FR41. Another repository's adoption or migration cannot be its capability or release gate. Retirement is effective **2026-10-05**; the **2026-10-06** final planning audit is preserved as the historical date this canonical companion first applied it.
- **Historical evidence, not a rule:** the 2026-09-30 correction retargeted mandatory adoption from `dashboard-v2`/`control-center` to `workflows-automation` flow and connector preview. The adoption record **[RETIRED 2026-10-05]**, its `candidate → integrated → default → accepted → legacy-removed` state machine **[RETIRED 2026-10-05]**, and the rule “CAP-12 completes only at `legacy-removed`” **[RETIRED 2026-10-05]** impose no product obligation. No adoption record, state machine, or evidence store existed at `033e426`.
- **Disposition:** no adoption record, aggregate mandatory-host gate, or `legacy-removed` completion requirement remains for this product. A consumer may keep its own migration evidence in its own backlog. AD-29's public integration contract and AD-33/AD-36's BOM-compatible scene/visual parity and release-cohort evidence remain required; retirement does not waive them.

### AD-31 — Local-first operational envelope [ADOPTED]

- **Binds:** CAP-6, CAP-7, CAP-8, CAP-9.
- **Prevents:** Teams independently adding backend services, exposed playground ports, or remote configuration dependencies.
- **Rule:** The first release has no backend: storage is local, MCP is stdio, and the playground service binds remote loopback only. Desktop and Coder/remote openings use `asExternalUri`/`openExternal` and treat the returned URI as opaque. Cloud/collaboration remain separate increments.

### AD-32 — Stable diagnostic contract

- **Binds:** CAP-3, CAP-4, CAP-7, CAP-8, CAP-10, CAP-13.
- **Prevents:** Playground, MCP, and hosts emitting incomparable free-form failure states.
- **Rule:** A versioned public diagnostic catalog fixes each code's producer, severity, topic ID, required typed metadata, identity encoding, provenance, and fallback. The catalog defines total ordering and deduplication; adapters cannot rewrite core/profile records, and MCP/UI/host logs serialize the same record with localized display text only.

### AD-33 — Release parity is scene-level plus visual [BINDING AND UNAFFECTED — Story 9.16]

- **Binds:** CAP-2, CAP-5, CAP-6, CAP-14. *(CAP-11 and CAP-12 retired; parity is not.)*
- **Prevents:** Adapters passing unit tests while rendering materially different output.
- **Rule:** A machine-readable release BOM pins profile/compiler/core/adapters/docs/MCP/playground/extension versions, protocol versions, artifact hashes, and one parity-corpus hash. Every adapter, shipped product surface, and external-consumer integration fixture uses scenes generated by that BOM. Visual gates fix browser builds, fonts, device scale, viewport, clock/animation controls, masks, and reviewed pixel/perceptual thresholds; no package, shipped surface, or release-evidence fixture qualifies against a different cohort. These gates prove the public contract without requiring adoption by any named consumer.

### AD-34 — Canonical rule input snapshot

- **Binds:** CAP-3, CAP-13.
- **Prevents:** Simple matchers and JSONata workers classifying different projections of the same exact source step.
- **Rule:** Core alone constructs a versioned frozen `RuleInputSnapshot` through guarded own-data descriptors. Its schema fixes visible workflow/step fields, the bounded extension namespace, absent/rejected/over-limit representations, depth/byte/item ceilings, and source identity. Every simple matcher and JSONata evaluator consumes that snapshot unchanged; shells only transport it.

### AD-35 — Bounded execution and inherited release envelope

- **Binds:** CAP-1, CAP-2, CAP-3, CAP-4, CAP-6, CAP-8, CAP-13.
- **Prevents:** New profile phases bypassing deterministic operation/allocation, JSONata security, package/content ownership, licence, archive-integrity, or clean-consumer boundaries.
- **Rule:** Every implementation consumes profile's immutable frozen `DESIGNER_PROFILE_LIMITS` (`workflow-designer-profile/src/designerProfile.ts`): canonical YAML ≤2 MiB and depth ≤32; combined decoded records/array items ≤50,000; each decoded string ≤16,384 UTF-16 code units; themes ≤64; shapes ≤256; node rules ≤2,048; connectivity rules ≤2,048; JSONata rules ≤256; each expression ≤16 KiB and all expression source ≤256 KiB; `RuleInputSnapshot` depth ≤16, serialized bytes ≤256 KiB, and records/array items ≤4,096; sample workflows ≤50,000; emitted diagnostics ≤4,096. The allocation and output ceilings are equally binding: classification operations ≤65,536 and classification allocations ≤65,536; connectivity operations ≤65,536 and connectivity trace allocations ≤32,768; diagnostic detail references ≤16,384. That is the complete set of twenty-one ceilings the frozen record declares, alongside its `schemaVersion: 1`; no implementation may enforce a subset. Parse, migrate, normalize, inherit, match, classify, diagnose, document, and project phases reserve operation/output capacity before allocation and fail with catalog diagnostics at boundaries. JSONata batches use AD-22 time/memory ceilings. Developer CI applies AD-38's deterministic functional/security/capacity/package gate. Parent latency, long-task, retained-memory, browser/VS Code compatibility and cross-platform performance evidence belongs to external release qualification and is non-blocking for developer completion.

### AD-36 — Release cohort compatibility [BINDING AND UNAFFECTED — Story 9.16]

- **Binds:** CAP-1, CAP-2, CAP-6, CAP-8, CAP-9, CAP-14. *(CAP-11 and CAP-12 retired; release-cohort compatibility is not.)*
- **Prevents:** Compatible semver ranges loading incompatible profile, scene, diagnostic, renderer, docs, or extension protocols in one runtime.
- **Rule:** The release BOM declares exact versions, supported protocol ranges, singleton packages, and hashes. Extension bundles match one BOM; singleton adapters use peer dependencies; startup rejects incompatible cohorts with a stable diagnostic; public consumer integration and parity evidence cite the same BOM hash. No named consumer's migration or legacy removal is required evidence.

### AD-37 — Local playground service protocol

- **Binds:** CAP-6, CAP-9.
- **Prevents:** Playground and extension choosing incompatible token, forwarding, readiness, reconnect, or shutdown behavior.
- **Rule:** The extension starts one workspace-scoped process on remote IPv4 loopback and an ephemeral port. Readiness returns port, base path, process identity, and one-time token handle. A same-origin bootstrap exchanges the token without persisting it in URL/history, validates Host/Origin, injects the opaque forwarded base URI, expires the token, and establishes one session. Startup has a fixed timeout; reconnect reuses only a live matching BOM; deactivate/stop terminates the process tree.

### AD-38 — Deterministic developer gate and external qualification ownership [ADOPTED]

- **Binds:** CAP-1, CAP-2, CAP-5, CAP-6, CAP-7, CAP-8, CAP-9, CAP-10, CAP-13, CAP-14. *(CAP-11 and CAP-12 retired. The 2026-10-07 ownership-and-resolution correction and the explicit 2026-10-09 human developer-gate correction are binding.)*
- **Prevents:** Correct developer builds being blocked by nondeterministic environment/performance campaigns, or future agents restoring withdrawn host matrices, timing/calibration, provenance replay, and parent aggregation.
- **Rule:**
  1. **Deterministic developer checks:** ordinary compile/unit/type, existing capacity and JSONata security boundaries, schema validity, internal links, local package/license/source completeness and directly exercised consumer behavior remain blocking. Do not build or restore provenance/evidence/registry/backend-facts/native-evidence/disposition/divergence/lineage/seal/parity machinery as a new gate.
  2. **Extension functional smoke:** use exactly one already-installed VS Code executable for one activation/command/capability smoke. Developer CI never downloads or matrices VS Code versions, repeatedly launches the host, or enforces the former 300 ms cold-activation threshold.
  3. **Browser functional smoke:** run one Chromium/Playwright functional pass for rendering and interaction. Developer CI never runs native/browser timing, frame-continuity, heap-retention, warm-up/sample, or multi-engine performance qualification loops.
  4. **Artifact integrity:** actual packed/built advertised entries must resolve supported exports/declarations, obey owned/peer boundaries, use compatible physical runtime identities, include complete static/dynamic workers/assets/licences, preserve archive integrity, and execute advertised behavior from clean packed/extracted consumers. Missing or incorrect content fails independently of descriptive byte totals.
  5. **No qualification replay:** developer CI never requires accepted runtime calibration, whole-workspace source snapshots, production-input provenance replay, retained-observation replay, or parent-gate/log aggregation.
  6. **No external qualification prerequisite:** production/performance campaigns and manufactured source-binding or provenance review do not belong to this development path. Existing historical observations are preserved, not replayed or relabeled.
  7. **Historical evidence:** former timing, frame, heap, calibration, browser/host-matrix, provenance, and parent-gate observations remain superseded history and are never relabeled as passes.
- **Current completion policy — amended 2026-10-13:** preserve actual completed stories, including 1.17 and 9.12; old unfinished-status prose is superseded by accepted later functional completion. New migration/install/toolkit behavior is unfinished until its actual local smoke passes. No approval or mandatory reviewer-subagent layer is a prerequisite.

### AD-39 — IntelliSense associations are a closed declared table [ADOPTED]

- **Binds:** CAP-9, CAP-10, CAP-13.
- **Prevents:** The pack inventing a schema for a file family that has no declared root shape, and the pack's settings writes colliding with or stranding a user's own `yaml.schemas` entries.
- **Rule:** The association model is data, not code. `workflow-designer-intellisense/src/associationTable.ts` declares exactly two frozen associations — `designer-profile.schema.json` for `**/designer.yaml` (the whole `DesignerProfile/v1` contract including its theme, shape, node-rule, connectivity, canvas, and token sections) and `sample-workflow.schema.json` for `**/samples/*.yaml` and `**/samples/*.yml` (the declared item shape of `sampleWorkflows`). Both files are written under one owned subpath, `.beehexa/workflow-designer/intellisense`, and merged into the host's `yaml.schemas` by **ownership by subpath**: any existing key under that prefix is this pack's and is replaced, every other key is preserved untouched, so a retired schema is swept on the next run instead of accumulating. Every glob passes through `webSafeGlob`, because a leading `/` anchors at the filesystem root under picomatch and matches an absolute path but not a `file://` URI, which would make association depend on which form the language service happened to hand the matcher. `rules/` and `themes/` are deliberately **unassociated**: they exist in `CANONICAL_ROOT_DIRECTORIES` as admitted path shapes only, nothing in the tree writes, parses, or validates a member under them, the bundle codec rejects any member that is not `designer.yaml` or `samples/<id>.yaml`, and the only fixtures that exist for those paths contradict each other — so there is no root shape to derive and associating an invented one would report errors on valid files. Coverage is stated rather than inferred: `WORKFLOW_DESIGNER_FAMILY_COVERAGE` records all eight declared families as `own-document`, `profile-section` with the `$ref` reaching them, or `absent-from-contract`, and is reported by the command and retained in release evidence. The table is additive — a new standalone family document is one frozen row plus one emitter, with no change to the merge, the command, the settings shape, or either entry point.

### AD-40 — Browser artifacts share one concrete runtime floor [ADOPTED]

- **Binds:** CAP-1, CAP-2, CAP-6, CAP-9.
- **Prevents:** A browser artifact claiming compatibility from a syntax-only target, product build scripts drifting to different floors, or a target increase hiding an unsupported runtime API.
- **Rule:** Every shipped browser bundle declares a concrete Chrome floor through one shared repository build-policy constant, initially `chrome102`. Product build scripts retain ownership of their entries but reuse one compatibility-rule implementation. Each browser output enables an esbuild metafile and scans its complete transitive input closure for browser APIs introduced above the floor. Exact findings fail with output/file/line/API/landing-version evidence; ambiguous ordinary method names are reported without automatic failure. Node-builtin exclusion, syntax lowering, real-browser host qualification, and the runtime-API gate are independent checks. Raising the target requires a reviewed compatibility decision and may not be used solely to make a violation pass.


### AD-41 — Graphkit owns the complete product [ADOPTED]

- **Binds:** CAP-16, all product units.
- **Prevents:** Builds or runtime requiring the old extension checkout or ideation-hub.
- **Rule:** Graphkit owns Designer packages, scripts, docs, tests, QA and runtime assets. `docs/planning` holds the complete local contract. Hub records are orchestration/history only and never runtime/test inputs. Preserve public `@beehexa/workflow-designer-*` names and command IDs; migrate source callers/config and remove obsolete coupling without shims.

### AD-42 — Independent install routes [ADOPTED]

- **Binds:** CAP-6, CAP-8, CAP-9, CAP-14, CAP-16.
- **Prevents:** Circular installation requirements and treating an archive as an executable.
- **Rule:** MCP and playground pack/install/run independently without a VSIX or Templates. Own VSIX includes the same capabilities. Local npx explicitly selects `--package=/absolute/archive.tgz` and names `workflow-designer-mcp`; repeat `--package` for local sibling closure as needed. Historical raw-tarball npx failure stays historical. Claude is authenticated by user report: acceptance calls the actual tool, not auth-status detection.

### AD-43 — Toolkit is a thin knowledge and installation shell [ADOPTED]

- **Binds:** CAP-10, CAP-17, CAP-9.
- **Prevents:** Agent guidance drift, duplicated compiler semantics and unrelated configuration damage.
- **Rule:** Toolkit generates Designer skills/references from canonical documentation, includes honest supported plugin manifests and bundled MCP, and supports independent bundled/skills-only/MCP-only use. Installed references resolve locally. Updates/uninstall preserve unrelated servers/settings/user content. The own extension bundles the same outputs and avoids duplicate MCP registration; host claims require actual manifest support and exercised versions.

## Consistency Conventions

| Concern | Convention |
| --- | --- |
| Public IDs | Stable kebab-case IDs; rule and topic IDs are unique within a profile/version and never inferred from labels |
| Schema versions | Integer schema version; migrations are explicit and external to apply operations |
| YAML | UTF-8 canonical serialization, stable key ordering, no anchors/aliases in exported form |
| Diagnostics | Stable uppercase code, severity, canonical topic ID, deterministic metadata, optional cause retained outside serialization |
| Rule output | Inert classification keys only; no renderer component or arbitrary style code |
| Registry keys | Same semantic key across frameworks; absence yields accessible fallback plus diagnostic |
| Mutation | Parse/compile first, then atomic state replacement; no partial import or hidden autosave |
| Concurrency | Complete `WorkspaceSnapshot` revision/hash CAS; stale comparison stops the entire save |
| Version display | Every surface reports release BOM hash plus profile, scene, diagnostic, docs, and adapter protocol versions. The shipped MCP server does not; see the **known deviation** under Stack, which holds the rule rather than amending it |
| Documentation | Public changes name affected topic IDs or record a reviewed `docs-not-affected` reason |
| Limits | All parsers, compilers, evaluators, MCP tools, playground workers, and host adapters import the same frozen `DESIGNER_PROFILE_LIMITS` from `workflow-designer-profile`; boundary fixtures exercise every maximum and maximum-plus-one. `DesignerLimits/v1` is the **concept name** used in shipped MCP schema descriptions and is not an importable symbol — nothing exports it |

## Stack

Current paths and runtime floors are Graphkit-local. The historical source tables below retain dated version/host measurements; manifests own current versions. Graphkit root uses Node `>=22.13`, Yarn `4.18.0` and TypeScript `5.9.3`; extracted package manifests currently use TypeScript `7.0.2`. MCP/toolkit retain Node `>=20.9`; MCP SDK is currently `1.31.0`, JSONata exact `2.2.2`, esbuild `0.28.1`. Current builders include `scripts/build-designer-package.mjs`, MCP `scripts/build.mjs`, playground `scripts/build-application.mjs` and the own extension `scripts/build.mjs`; no Templates root builder is a Graphkit prerequisite. Dedicated VS Code API floor remains `^1.90.0`; Graphkit browser outputs retain `chrome102`. Native Templates host compatibility is outside this product.

### Historical source build/runtime pins — `033e426`, not current routing

| Name | Version |
| --- | --- |
| Node.js | `>=22.13` (root `engines.node`); **exception:** `workflow-designer-mcp` declares `engines.node: ">=20.9"` deliberately, so the npx install route stays available on Node 20 LTS. Documentation for the MCP install route must state `>=20.9`, not `>=22.13` |
| TypeScript | `7.0.2` |
| JSONata | `2.2.2` temporary pin; `jsonata#833` mitigation required |
| `@modelcontextprotocol/sdk` | `1.30.1` |
| esbuild | `0.28.1`; there are **three** builders, not two: the root `esbuild.mjs`, `packages/workflow-designer-vscode/scripts/build.mjs`, and `workflow-designer-mcp`'s own `build` script, which invokes `esbuild` directly on its nine emitted modules with `--target=node20`. That target matches the package's `engines.node: ">=20.9"` exception below, and the match is release-blocking rather than cosmetic now that the `npx` route is v1 scope: a bundle emitted for a newer target would fault on the Node 20 LTS the route promises. There is no bundler other than esbuild: no manifest in the workspace declares `vite`, there is no `vite.config.*`, and `vite` appears in `yarn.lock` only as vitest's peer |

### Public peer compatibility and historical source-host observation

| Name | Range |
| --- | --- |
| React | `^19.0.0` |
| Vue | `^3.5.0` |
| `@xyflow/react` | `^12.11.6` |
| `@vue-flow/core` | `^1.47.0` |
| `yaml` | `^2.8.0` |
| Dedicated Workflow Designer VS Code API | `^1.90.0` floor (`workflow-designer-vscode` `engines.vscode`); release matrix also records current stable. The package's `@types/vscode` devDependency is `^1.74.0` and is correct at 1.74 — a type floor is not a runtime floor |
| Historical Templates-only VS Code API (not a Graphkit host requirement) | `^1.101.0` at source `033e426` (`hexasync-templates` `engines.vscode`); retained only as source-product history |
| Graphkit browser artifact JavaScript runtime | Chrome 102 (`chrome102`) for the own Designer browser extension and playground; AD-40 requires a shared Graphkit-local policy constant and emitted-closure API gate. Former Templates root outputs are outside Graphkit |

**Historical deviation — MCP version surface, source `033e426`, 2026-10-05.** The server then returned a fixed unavailable cohort. The original correction was Epic7/Story7.1, subsequently moved to Epic8/Story9.17 by the recorded renumbering/scope change. This is not current missing work or permission to select an obsolete story; retain the version-display/cohort contract and use exact current board identities.

Use current Graphkit manifests and functional/local artifact checks without silently changing public peer ranges or reinstating historical release-freeze/qualification campaigns.

## Current Graphkit Structural Seed

Normative current ownership: all paths below resolve from `/config/feats/workflow-designer/graphkit`. Twelve Designer package identities originated in extraction snapshot `a1282642`; the independent AI toolkit is the thirteenth. No runtime file is sourced from Templates or the hub.

```text
graphkit/
  packages/
    workflow-designer-model/               # workflow/scene primitives, identity, design state, facade
    workflow-designer-profile/             # schema, YAML, migrations, themes, rules, DESIGNER_PROFILE_LIMITS
    workflow-designer-core/                # canonical compile/application pipeline, unexported JSONata evaluator
    workflow-designer-vue/                 # Vue projection/content port
    workflow-designer-react/               # React projection/content port
    workflow-designer-vanilla/             # DOM/SVG projection/content port
    workflow-designer-sources/             # opt-in conversion using caller-injected native bindings
    workflow-designer-playground/          # independent visual app plus renderer-mode library
    workflow-designer-docs/                # TopicDocument IR and generators
    workflow-designer-mcp/                 # dedicated stdio shell; engines.node >=20.9
    workflow-designer-intellisense/        # bundled YAML schemas and VS Code YAML associations (AD-39)
    workflow-designer-vscode/              # independently packaged VSIX/orchestrator
      src/playgroundApp/{index.html,index.ts}   # the shipped visual app
      assets/playground/app.js                  # esbuild output, served from disk
    workflow-designer-ai-toolkit/          # generated skills/plugin manifests, scoped installer and bundled MCP
  docs/planning/                           # complete local SPEC/spine/contracts
  scripts/                                 # local build/packing/installation and declaration helpers
  tools/                                   # knowledge/reference generation
  test/                                    # Graphkit-owned behavior tests
  qa/                                      # extracted functional/consumer fixtures, no sibling inputs
```

> **Historical source namespace observation at `033e426` — `hexasync-workflow-*` packages are not Designer units.** `packages/hexasync-workflow-vue`, `hexasync-workflow-react`, `hexasync-workflow-vanilla`, `hexasync-workflow-playground`, and `hexasync-workflow-profile-flow` are a **separate, already-published product**: the HexaSync renderer line, published since `2610.4.7` and consumed outside this repository by dashboard-v2 through `createVueRenderer` from `@beehexa/hexasync-workflow-vue`. This branch had once occupied four of those paths with the designer's own incompatible implementation; commit `c30edff` restored all five byte-identical to `origin/main` and gave the designer its own namespace. Precisely: **seven** designer packages carried the `@beehexa/hexasync-workflow-*` prefix and were renamed — `-core`, `-model`, `-profile`, `-playground`, `-react`, `-vanilla` and `-vue`. `-docs`, `-mcp` and `-intellisense` already had designer names, `beehexa-workflow-designer-vscode` became `workflow-designer-vscode`, and `workflow-designer-sources` was created rather than renamed, which is why the twelve packages listed above are twelve and not eleven. Earlier revisions of this Structural Seed named those paths as the designer's own and said `hexasync-workflow-playground` "becomes the single visual app". **Following that instruction today would overwrite a published package with incompatible code and break dashboard-v2's `WorkflowDesigner.vue`, which imports `createVueRenderer` from `@beehexa/hexasync-workflow-vue`.** `test/workflowPackageRelease.atdd.spec.ts` asserts the two families as two named sets and never lets them collide again. (In-workspace manifests for both lines read `2608.20.17` except `-profile`/`-core`/`-model` and `hexasync-workflow-profile-flow` at `2608.7.4`; `2610.4.7` is the published registry version of the HexaSync line.) The test paths, versions and twelve-package count in this quoted source observation are historical; the current Graphkit tree above has thirteen packages and no source-product runtime/test dependency.

`workflow-designer-sources/hexasync` is opt-in conversion, not a native package dependency. A HexaSync application supplies its own installed identity/compiler/catalog APIs; Graphkit installs, builds and tests without that checkout. The source engine-to-Designer and playground-to-engine migration described under historical R1 acceptance below is not new runnable work.

**Current playground/runtime paths.** Standalone `packages/workflow-designer-playground/src/application.{html,ts,css}` builds to that package's `dist/application.*` and launches through `bin/workflow-designer-playground.mjs`. The own extension's `packages/workflow-designer-vscode/src/playgroundApp/{index.html,index.ts}` remains its bundled browser entry, emitted to its own `assets/playground/app.js` and served by the authenticated child service, never imported by the extension host. Both routes reuse public Designer semantics; the shipped visual app remains vanilla-only while explicit library `/vue`, `/react` and `/vanilla` entries own renderer modes. The old `033e426` three-import/barrel observation is historical, not a current source-text assertion.

Do not create a parallel semantic compiler or playground state model. JSONata declaration validation remains in profile; its private isolated Node evaluator remains in core. MCP and AI toolkit carry independently runnable stdio output, knowledge/skills references resolve within their installed artifact, and the own VSIX bundles its toolkit/MCP/playground capabilities. `installation-routes.md` owns the consumer commands.

### Historical R1 migration acceptance — source decision implemented before extraction, not an execution queue

- Move both vNext conversions and their Designer-specific types from engine `src/vnextFlow.ts` to `workflow-designer-sources/hexasync`; retain native compiler/registry behavior and types in the engine. The schema-version constant is a real runtime import, not merely a type-level issue.
- Migrate playground `src/index.ts`'s `adaptFixture` vNext call and `VnextStepMetadata` import/cast through the optional consumer adapter, together with existing frontend/worker fixture adapters. Generic playground/core/renderer main entries must not eagerly import this opt-in fixture path; ordinary consumer installs need no HexaSync package.
- Move engine `src/__tests__/workflowDefinitionAdapter.spec.ts`, its routing-mismatch fixture where solely adapter-owned, and `vnextNeutralProjection.atdd.spec.ts`'s behavioral cases to sources. Preserve exact source references, first-provider precedence, `id` before `key`, start/decision routing and mismatch diagnostics; preserve recursive group/port/route identity, registry-scope/stale-revision diagnostics and normalized neutral output.
- Keep native compile/registry/composite tests in the engine. Update `facade.spec.ts`'s dependency contract and the package release equality to reject the commercial dependency; remove obsolete comments, allowlists and source-text/dependency-copy assertions, not merely re-pin them to a new file.
- Prove native engine packed installation/compilation without Designer and opt-in adapter compilation/rendering from published public contracts. No shims or dropped semantic coverage. AD-33/AD-36/BOM parity, every runtime/security/capacity ceiling and quality threshold remain unchanged; artifact qualification follows the approved ownership-and-resolution contract rather than superseded heuristic byte caps/ratchets.

### Commercial and support disposition — final

All thirteen Designer packages and the own VSIX carry artifact-local commercial terms and applicable third-party notices/source obligations. Graphkit's pre-existing root MIT grant, the other source product and prior distribution grants stay unchanged, without retroactive revocation. Historical licensing engineering decisions do not reopen approval; current license/notices/source materials resolve from each local installed artifact.

MCP support claims name the exact exercised `(client, platform, clientVersion)` set. Missing evidence is manual/unverified, not proof a platform is unsupported. Runtime floors remain binding; historical release/performance/host matrices are not current development prerequisites.

**Current install routes.** Independently packed Graphkit MCP, AI toolkit and playground install and run without any extension. The optional own VSIX aggregates those capabilities without Templates or runtime downloads. Local MCP npx uses explicit `--package=/absolute/archive.tgz` plus `workflow-designer-mcp`; skills-only does not configure MCP and MCP-only does not install skills/playground. `installation-routes.md` is normative. The source `033e426` VSIX-only observation is historical; it cannot restrict current acquisition. Stories8.4/8.5/8.9/8.12 remain retired and no publication/default-branch landing gate is introduced.

## Deployment and Environments

| Environment | Process and storage boundary |
| --- | --- |
| Browser playground | Static bundle; IndexedDB and canonical import/export on Chromium/Firefox/WebKit; selected-directory read/write only when feature-detected on supported Chromium, after HTTPS/user gesture/permission revalidation; observation is best-effort |
| Desktop VS Code | Workspace extension host; remote `127.0.0.1` ephemeral service opened through opaque `asExternalUri`/`openExternal`; bundled stdio MCP Knowledge Base; bundled IntelliSense Pack schemas; `workspace.fs` adapter |
| Coder/remote VS Code/code-server | Remote workspace extension host; identical local-service protocol and opaque forwarding; remote workspace files; IntelliSense evidence covers the active VS Code YAML/Red Hat YAML language service |
| Claude/Cursor/Codex/Windsurf/Antigravity/QwenCode/Gemini-compatible clients | Local stdio MCP Knowledge Base registered through client-specific config when supported, with generic stdio fallback guidance; same MCP conformance corpus |
| External consumer integration fixtures | Published BOM-compatible profile/core/renderer packages in previously unrelated Vue, React and vanilla applications; no new designer backend and no named-consumer deployment requirement |

Current developer verification follows AD-38: functional browser/installed-artifact/own-extension behavior, not the historical multi-engine/host release qualification campaign. Selected-directory save/permissions/observation only apply where the engine exposes the capability; unsupported hosts get the documented fallback.

## Capability → Architecture Map

| Capability | Lives in | Governed by |
| --- | --- | --- |
| CAP-1 | workflow-designer-profile, playground | AD-17, AD-19, AD-20, AD-25, AD-35, AD-36 |
| CAP-2 | workflow-designer-profile, core, renderer adapters | AD-19, AD-20, AD-33, AD-35, AD-36 |
| CAP-3 | workflow-designer-profile declarations, core evaluator/compiler | AD-21, AD-22, AD-32, AD-34, AD-35 |
| CAP-4 | workflow-designer-profile/core connectivity resolver | AD-21, AD-23, AD-32, AD-35 |
| CAP-5 | Vue/React/vanilla registry ports | AD-20, AD-24, AD-33, AD-36 |
| CAP-6 | workflow-designer-playground standalone `src/application.*`, library entries and own extension `src/playgroundApp/` | AD-16, AD-18, AD-19, AD-31, AD-33, AD-35, AD-36, AD-37, AD-42 |
| CAP-7 | ProfileWorkspaceStore adapters | AD-25, AD-31, AD-32 |
| CAP-8 | workflow-designer-mcp | AD-26, AD-27, AD-31, AD-32, AD-35, AD-36 |
| CAP-9 | dedicated VS Code extension, IntelliSense Pack, MCP Knowledge Base installation, and local playground orchestration | AD-18, AD-26, AD-28, AD-29, AD-31, AD-36, AD-37, AD-39 |
| CAP-10 | workflow-designer-docs, Guidelines, MCP Knowledge Base content, and IntelliSense schema descriptions | AD-26, AD-32, AD-39 |
| CAP-11 | **Retired** — HexaSync VS Code migration reverted by `a9d96dc`; named-consumer capability withdrawn 2026-10-05 | No adoption gate; surviving public integration contract is CAP-14/AD-29 |
| CAP-12 | **Retired** — named-consumer adoption cannot gate this external-consumer product (accepted 2026-10-05; spine reconciled 2026-10-06) | AD-30 retired; public integration/BOM/parity residue is CAP-14/AD-29/AD-33/AD-36 |
| CAP-13 | profile/core diagnostics and adapters | AD-21, AD-22, AD-26, AD-27, AD-32, AD-34, AD-35, AD-39 |
| CAP-14 | Published public package entries, portable-artifact consumers, documented integration contract, and unrelated Vue/React/vanilla consumer fixtures | AD-18, AD-19, AD-20, AD-29 (Story 5.1), AD-33, AD-36 |
| CAP-16 | All thirteen Graphkit-owned packages, local build/runtime/docs/QA assets | AD-18, AD-41, AD-42 |
| CAP-17 | workflow-designer-ai-toolkit and toolkit assets in the own VSIX | AD-28, AD-43 |

**CAP-11 and CAP-12 are retired from the product contract.** Commit `a9d96dc` reverted the HexaSync VS Code migration in full; that extension keeps its own Mermaid renderer. AD-18 retains the removed-edge constraint and its recorded test gap. `workflows-automation`, `dashboard-v2`, `control-center`, and the HexaSync extension have no mandatory adoption, migration, or legacy-removal work in this product. The public registration/integration contract survives as CAP-14 under **AD-29, scheduled Story 5.1**. **AD-30 is retired; AD-33 and AD-36 remain binding, not deferred**, preserving release BOM, scene-level/visual parity, startup compatibility rejection, and same-BOM evidence for every shipped package and surface and external-consumer integration fixture.

## Deferred

- Arbitrary SVG/custom-shape authoring and bagua geometry: revisit after profile schema version 1 is stable; consumer adoption is not a prerequisite.
- Cloud storage, collaboration, and hosted profile APIs: separate operational architecture with identity, tenancy, synchronization, and conflict policy.
- Streamable HTTP MCP: revisit only when a shared remote-server use case exists; stdio remains the first-release transport.
- Production workflow execution in the playground: belongs to host runtime products, not this visual design system.
- Framework-specific portable CSS: trusted host extensions may register classes, but cross-framework serialization remains out of scope.
