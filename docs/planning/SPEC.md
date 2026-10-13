---
id: SPEC-beehexa-workflow-designer
updated: 2026-10-13
status: done
product_root: /config/feats/workflow-designer/graphkit
targetRepository: /config/feats/workflow-designer/graphkit
targetBranch: feats/workflow-designer
companions:
  - surface-contracts.md
  - visual-contract.md
  - security-and-compatibility.md
  - rollout-matrix.md
  - installation-routes.md
  - ARCHITECTURE-SPINE.md
sources: []
---

# Graphkit Workflow Designer

## Why

Community developers need one portable workflow design contract, conformant renderers and human/agent authoring tools without depending on an unrelated IDE product. Graphkit owns Workflow Designer as a standalone product; its optional own extension is a convenient bundle, not the product boundary.

## Capabilities

- **CAP-1**
  - **intent:** Author a portable Designer Profile independent of workflow semantics and instance layout.
  - **success:** Canonical YAML validates atomically, imports on another machine and re-exports deterministically.
- **CAP-2**
  - **intent:** Define tokens, light/dark and inherited themes, shapes, sizing and safe style overrides.
  - **success:** Vue, React and vanilla resolve equivalent appearance.
- **CAP-3**
  - **intent:** Classify source steps using deterministic simple matchers or bounded JSONata.
  - **success:** Every step resolves deterministically; failures fall back safely and multi-matches identify the winner and competitors.
- **CAP-4**
  - **intent:** Define endpoint-aware connection appearance.
  - **success:** Invalid selectors are rejected and edge, marker and both handles share one resolved color.
- **CAP-5**
  - **intent:** Register trusted framework-specific node content outside inert configuration.
  - **success:** Each framework receives the exact source step and same resolved context while Designer mechanics remain owned by the library.
- **CAP-6**
  - **intent:** Author workflows, profiles and layout visually in a standalone playground.
  - **success:** Transactional studios, diagnostics and import/export work without an extension; public library renderer modes remain distinct from the vanilla-only shipped app.
- **CAP-7**
  - **intent:** Persist profiles locally or in a permissioned folder while agents edit the same files.
  - **success:** IndexedDB requires no backend; stale writes and dirty external conflicts never overwrite silently.
- **CAP-8**
  - **intent:** Explain, validate, trace, migrate and generate profile examples through standalone MCP.
  - **success:** A locally installed stdio server initializes and serves successful text-only tools/resources without VS Code.
- **CAP-9**
  - **intent:** Use an optional dedicated Graphkit VS Code extension for integrated design and agent guidance.
  - **success:** Its own VSIX includes playground, MCP, AI toolkit, Guidelines and IntelliSense capabilities, preserves command IDs and requires no Templates extension.
- **CAP-10**
  - **intent:** Keep human Guidelines and agent guidance semantically consistent.
  - **success:** Designer documentation supplies Guidelines, MCP and toolkit skill references; generated surfaces retain the same field meanings and examples.
- **CAP-13**
  - **intent:** Diagnose rule, profile, storage and client failures.
  - **success:** Stable deterministic diagnostic codes and topic links have the same meaning in MCP, playground and renderers.
- **CAP-14**
  - **intent:** Embed a designed workflow in an unrelated Vue, React or vanilla application.
  - **success:** Local installed public packages mount from documented examples without HexaSync or host-adoption prerequisites; copied portable artifacts reproduce the design.
- **CAP-15**
  - **intent:** Obtain artifacts with clear license, range-able version and public API/support boundaries.
  - **success:** Local archives carry complete license/notices/source obligations and consumer contracts; measured support is distinguished from manual/unverified configurations.
- **CAP-16**
  - **intent:** Use every Designer capability from the independent Graphkit product repository.
  - **success:** Build, local pack/install and advertised runtime behavior use Graphkit-local packages/assets, not Templates or ideation-hub runtime/test inputs.
- **CAP-17**
  - **intent:** Install agent guidance and MCP through a plugin bundle, skills-only or MCP-only route.
  - **success:** Standalone toolkit carries generated skills/references, honest plugin manifests and independently runnable MCP; scoped installation preserves unrelated user configuration, while own extension carries the same capabilities.
- **CAP-11 [RETIRED 2026-10-05]:** named HexaSync extension adoption; surviving public integration is CAP-14.
- **CAP-12 [RETIRED 2026-10-05]:** named internal application adoption; no consumer migration gates this product.

## Constraints

- Canonical product root is /config/feats/workflow-designer/graphkit; public @beehexa/workflow-designer-* names and existing command IDs remain stable.
- MCP, toolkit and playground install independently; own extension aggregates them. HexaSync Templates is unrelated and never required.
- Templates PRs [18](https://github.com/hexasync-saas/hexasync-templates-vscode-ext/pull/18) and [19](https://github.com/hexasync-saas/hexasync-templates-vscode-ext/pull/19) are CLOSED and superseded, not merged. PR18 is an ancestor of PR19; PR19 is an ancestor of extraction snapshot `a1282642`, which includes 21 later commits. Their Designer feature histories are included in the twelve extracted packages; the new AI toolkit makes thirteen Graphkit packages. Never cherry-pick or merge either whole PR into Templates/main or resume Designer development there.
- Source-only Templates CI/publication wrappers are not missing Graphkit runtime features. Native HexaSync compiler/model work remains in its own product; Graphkit converts through explicit caller-supplied adapter bindings, never copied native dependencies.
- Retained PR18 latency, host and calibration failures remain honest historical observations, non-gating current development. Extraction does not automatically complete old Story1.17 or revive former Story8.4: its exact retired key stays retired, never done.
- WorkflowDefinition, WorkflowDesign and DesignerProfile remain separate versioned contracts; YAML is inert, framework-neutral and contains no components, scripts, raw HTML or arbitrary CSS.
- Known-field projection preserves exact readonly source references without enumerating unrelated host fields; bounded execution, geometry, safety and existing schema ceilings remain binding.
- Profile v1 includes rectangle, square, four directional triangles, diamond, ellipse, circle and hexagon; light/dark built-ins and acyclic single-parent theme inheritance are required.
- JSONata remains exact 2.2.2, Node-worker-only, isolated, bounded and deadline-reaped; browser/no-Node hosts fail closed.
- Rule precedence is priority, specificity, declaration order and stable ID; every multi-match remains diagnostic.
- Folder mode is permissioned, hash/stale-write protected and explicit about dirty conflicts; IndexedDB is the no-backend default.
- Generic public entries reach no HexaSync domain packages or unrequested framework runtime. The optional sources/hexasync entry accepts explicit caller-supplied identity/compiler/catalog bindings; Graphkit declares no HexaSync package dependency or peer.
- Local archive npx uses explicit --package=/absolute/archive.tgz plus the declared binary, never bare npx -y /archive.tgz. Repeat --package for local sibling archives when necessary.
- Claude authenticated is the user-reported current prerequisite; call the real tool without repeating auth status. Historical unauthenticated failures remain history, not a server defect.
- Preserve Graphkit pre-existing root MIT grant, extracted artifact-local commercial Designer licenses, prior grants and third-party rights; community consumption does not silently relicense code.
- Verify functional/schema/local package correctness. Do not manufacture provenance/evidence machinery, production/performance campaigns or mandatory reviewer approval layers.
- Publication, registry/Marketplace listing, GitHub Release, PR creation/merge/default-branch landing, deploy and production qualification remain out of scope. Local pack/install is functional work.
- Compatibility claims name exact actually exercised host/platform/version; other configurations are manual/unverified, not falsely supported or blanket-denied.
- Runtime and tests never read ideation-hub; Graphkit docs/planning is the complete local contract. Hub status and historical observations are orchestration only.

## Non-goals

- Production workflow execution or editing host business objects.
- Cloud profile storage, hosted profile APIs or collaborative editing.
- Arbitrary SVG/bagua shape editing in schema v1 or serializing framework code into YAML.
- Migrating other consumers, adding HTTP MCP transport or new platform qualification campaigns.
- Any release/publication/deployment/approval operation.

## Success signal

From local Graphkit-built archives in a directory without a checkout, a community consumer runs standalone MCP and calls a tool/resource, installs usable toolkit skills/plugin content without an extension, runs the playground and exports/imports the designer profile and instance design as data, and mounts it in an unrelated renderer application. The application supplies workflow source; these data exports do not contain it. Installing the own VSIX provides those capabilities without Templates. Epic10, amended8.6 and8.15 were accepted on 2026-10-13 after actual independent CLI/client/browser/installed-extension proof, complete indexed-document artifact reads and filesystem-denial controls. Final unfiltered unit suite:168 files /2,375 tests passed; build, workspace and complete QA typechecks passed. Exact sprint selection reports all114 active stories complete, no eligible/blocked/incomplete stories, and sixteen retired exclusions preserved. No deployment, publication, release, PR or push is authorized or performed.
