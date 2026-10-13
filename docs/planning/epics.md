---
product_root: /config/feats/workflow-designer/graphkit
targetRepository: /config/feats/workflow-designer/graphkit
targetBranch: feats/workflow-designer
updated: 2026-10-13
status: approved
contract: SPEC.md
---


# workflow-designer - Epic Breakdown

## Governing Graphkit correction — 2026-10-13

**Approved user direction, applied now:** Graphkit at `/config/feats/workflow-designer/graphkit` is the canonical standalone product for community consumers. All Designer packages, MCP, toolkit, playground, own extension and product build/test/docs assets belong there. Prior source-root paths, SHAs, measurements and product-model prose below are historical observations; they are not future execution instructions. Product-local contracts are complete under `graphkit/docs/planning`. Hub artifacts track work/history only and are never product runtime/test inputs.

MCP, AI toolkit (plugin bundle, skills-only or MCP-only) and playground install independently without any extension; installing the own Designer extension includes those capabilities. HexaSync Templates is unrelated and never a prerequisite. Public package names and command IDs remain unchanged. Community audience does not implicitly relicense extracted commercial packages or revoke Graphkit's existing root MIT grant, prior grants or third-party rights.

**Precedence:** this section and amended Story8.6 / new Epic10 supersede conflicting active delivery/production/provenance/performance-review prescriptions below. No npm/Marketplace publication, PR/default-branch landing/merge, release assets, deploy, production/performance campaign or reviewer approval tasks. Functional/schema/local package correctness checks and actual behavior smoke remain required; no manufactured evidence machinery. Preserve all exact retired keys and genuine completed stories, including 1.17 and 9.12. New stories remain in-progress until actual Graphkit acceptance; the migration/toolkit implementation is already underway, not an unstarted hypothetical copy.

**Templates PR disposition — 2026-10-13:** [PR18](https://github.com/hexasync-saas/hexasync-templates-vscode-ext/pull/18) and [PR19](https://github.com/hexasync-saas/hexasync-templates-vscode-ext/pull/19) are CLOSED/superseded, neither merged nor their branches deleted. PR18 is an ancestor of PR19, and PR19 is an ancestor of extraction snapshot `a1282642` (+21 later commits). The twelve extracted Designer packages contain those feature histories; Graphkit adds the thirteenth AI-toolkit package. Do not cherry-pick/move either whole PR into Templates/main or implement Designer there. Native HexaSync compiler/model work remains that product's own responsibility, accessed only by explicit caller-supplied Graphkit source-adapter bindings. Source-only Templates CI/publication wrappers are deliberately excluded, not missing runtime features.

**Historical qualification is not current eligibility:** PR18's retained latency, host and calibration failures remain recorded failures and are not new production/performance gates. No extraction or PR closure automatically marks old Story1.17 done; preserve its existing exact status/history. Former Story8.4 remains retired under its exact key, never reopened or claimed done.

**FR133:** Community consumers build/install/use all Designer capabilities from Graphkit alone; source Templates checkout and ideation-hub are not product dependencies. Owner:10.1.
**FR134:** Locally packed standalone MCP and playground execute outside a checkout without any extension or backend. Owner:10.2.
**FR135:** A standalone AI toolkit provides canonical Designer skills/references and local plugin/MCP routes, preserving unrelated client configuration. Owner:10.3.
**FR136:** The own VSIX includes toolkit, MCP and playground capabilities without Templates or runtime product downloads, preserving command IDs and avoiding duplicate MCP registration. Owner:10.4.


## Overview

This document provides the complete epic and story breakdown for the Beehexa Workflow Designer product increment. The approved recursive-workflow renderer is inherited brownfield foundation; this increment adds the portable Designer Profile, visual playground, dedicated MCP and VS Code extension, and a commercial, consumer-agnostic design tool an external team can buy, design in and ship. (**CORRECTED 2026-10-06:** this sentence previously ended "and mandatory first adoption in the `workflows-automation` flow and connector preview surfaces", which is the retired product model. Under the governing model recorded in `sprint-change-proposal-2026-10-05-product-model.md` the designer is a sellable library coupled to no product; `workflows-automation`, `dashboard-v2`, `control-center` and the HexaSync extension are **consumers only**, and no adoption by any of them is a deliverable of this increment. Nothing is removed from scope by this correction - Epic 5's adoption stories were already `[RETIRED 2026-10-05]` and Epic 9 carries the sellable-product scope.)

## Requirements Inventory

**How to read dated notes**. Exactly two labels are used, each with a fixed meaning and a fixed placement.
`[SUPERSEDED <date>]` on a requirement line means **the statement as written is false** — read the dated
paragraph directly beneath it before using the requirement for anything. `(CORRECTED <date>: …)` is a
parenthetical at the end of the line it corrects and means **one name or value was replaced in place**;
the rest of the statement still stands. A requirement is never both.

**(CORRECTED 2026-10-05: a third label is now admitted, and only for non-requirement units.)**
`[RETIRED <date>]` may appear on an **epic heading, a story heading, a capability, or a rollout row** —
**never on a requirement line** — and means the unit is **withdrawn from scope**, its text preserved in
place for history, with the ground stated in a dated paragraph beneath it. A requirement whose subject is
withdrawn is marked `[SUPERSEDED <date>]`, not retired, because a requirement is never deleted and never
silently loses its owner. So: three labels, each with one placement, and no others.

### Functional Requirements

FR1: Users can create, edit, validate, import, and export a versioned Designer Profile independently from workflow source and per-workflow WorkflowDesign state.

FR2: The system can serialize a complete profile to canonical UTF-8 YAML with stable ordering and import it on another machine without configuration loss.

FR3: Import can parse, migrate, validate, and preview all diagnostics atomically before replacing active profile state.

FR4: Profiles can define built-in light and dark themes and custom themes with single-parent, acyclic inheritance.

FR5: Profiles can configure canvas, minimap, controls, node regions, typography, icons, edges, labels, arrows, handles, selection, focus, resize, and diagnostics through semantic tokens and approved style properties.

FR6: Profile version 1 supports rectangle, square, triangle-up, triangle-right, triangle-down, triangle-left, diamond, ellipse, circle, and hexagon through a shared geometry contract.

FR7: A shape can specify fixed or resizable sizing, exact initial width/height, and optional minimum/maximum dimensions; fixed nodes expose no resize behavior.

FR8: Users can classify source steps through simple declared-field matchers that return inert shape, content, style, connectivity, and semantic keys.

FR9: Users can classify advanced dynamic steps through bounded JSONata expressions evaluated against the canonical RuleInputSnapshot.

FR10: Every multi-match reports all matched rules and the deterministic winner; invalid or timed-out evaluation uses the documented fallback.

FR11: Users can define connectivity rules matching source shape, target shape, or both and configure path, stroke, marker, placement, and source/target handle forms.

FR12: Every resolved connection applies one color unchanged to its edge, arrow/marker, source handle, and target handle.

FR13: Hosts can register Vue components, React components, and vanilla renderer functions under the same semantic content keys and receive the exact source step plus the versioned resolved content context.

FR14: Node content resolution follows inline node override, custom content key, shape content key, then global fallback, with shared slots for full content, left/right icons, eyebrow, title, description/content, badges, and footer.

FR15 [SUPERSEDED 2026-10-05]: The visual playground can render one shared profile and workflow state through Vue, React, and vanilla modes.

**SUPERSEDED 2026-10-05:** False of the shipped playground *app*. `packages/workflow-designer-vscode/src/playgroundApp/index.ts` has exactly three import groups — `@beehexa/workflow-designer-core`, `@beehexa/workflow-designer-vanilla`, and the extension-local `../profileFolderMembers.js` — under an in-file framework ban, and carries no renderer-mode or parity code at all. Of the published designer packages it imports only `-core` and `-vanilla`; a test or lint rule written from this must count three import groups, not two. The shipped truth is that the three `PlaygroundRendererMode` values (`vue`, `react`, `vanilla`) over one shared profile, workflow, selection, and diagnostics state are real and tested in the `@beehexa/workflow-designer-playground` **library** (`packages/workflow-designer-playground/src`). Re-scope: library, not app. Governing decision: `planning-artifacts/playground-renderer-scope-decision-2026-10-05.md` (accepted 2026-10-05, Option A).

FR16 [SUPERSEDED 2026-10-05]: The playground can display synchronized side-by-side renderer parity with shared selection, diagnostics, and target viewport.

**SUPERSEDED 2026-10-05:** False of the shipped playground *app*, which is vanilla-only and has no parity view. The synchronized side-by-side parity view is real and tested in the `@beehexa/workflow-designer-playground` **library** (`rendererParitySideBySide.atdd.spec.ts`, `sharedPlaygroundState.atdd.spec.ts`). Re-scope: library, not app. Governing decision: `planning-artifacts/playground-renderer-scope-decision-2026-10-05.md` (accepted 2026-10-05, Option A).

FR17 [SUPERSEDED 2026-10-05]: Users can compose sample workflows and subworkflows, add/move/resize nodes, add connections, and inspect combined node/edge/arrow/handle behavior without executing production workflows.

**SUPERSEDED 2026-10-05:** False of the shipped playground *app*, for the same reason as FR15 and FR16. The app is 517 lines whose own docblock limits it to four affordances — refresh, reload, inspect the conflict, and the documented overwrite — and it contains no composition surface: no add-node, move, resize or connect affordance. The composition capability is real and tested in the `@beehexa/workflow-designer-playground` **library**, whose `workflow-composer` destination owns it. Re-scope: library, not app. Governing decision: `planning-artifacts/playground-renderer-scope-decision-2026-10-05.md` (accepted 2026-10-05, Option A).

FR18 [SUPERSEDED 2026-10-05]: The playground provides Workbench, Workflow Composer, Theme Studio, Shape Studio, Node Rule Studio, Connectivity Studio, Content Preview, Import/Export, Storage, Diagnostics, and Guidelines areas.

**SUPERSEDED 2026-10-05:** False of the shipped playground *app*, which contains none of these eleven areas. They are the eleven `PlaygroundWorkspaceDestinationId` values in `packages/workflow-designer-playground/src/playgroundWorkspace.ts` — a capability of the `@beehexa/workflow-designer-playground` **library**. This is the same statement as UX-DR10's note, and the two no longer contradict each other: both are library-scoped. Re-scope: library, not app. Governing decision: `planning-artifacts/playground-renderer-scope-decision-2026-10-05.md` (accepted 2026-10-05, Option A).

FR19: Playground edits support undo/redo, dirty-state visibility, rule traces, conflict traces, and atomic profile replacement.

FR20: IndexedDB stores profiles, drafts, recent imports, sample workflows, and supported filesystem handles without an API or database service.

FR21: Supported Chromium browsers can open a permissioned profile directory; VS Code/Coder can open one through `workspace.fs`; unsupported browsers retain canonical import/export.

FR22: Folder mode detects stale workspace snapshots before any write, stages complete multi-file changes, publishes one revision commit point, recovers abandoned staging, and never silently overwrites external AI/git changes.

FR23: Playground Guidelines explain onboarding, playground use, import/export, host integration, global customization, node rules, connectivity, storage, and inline content customization.

FR24: A dedicated Beehexa Workflow Designer MCP server exposes text-compatible tools and read-only resources for onboarding, explanation, validation, migration dry-run, shape/token lookup, rule/connection tracing, deterministic examples, diagnostics, and version/status.

FR25: The product can generate or install client-specific stdio MCP registration for VS Code/Copilot, Cursor, Claude Code/Desktop, Codex, Windsurf, Antigravity when supported, and generic MCP clients.

FR26: A dedicated Beehexa Workflow Designer VS Code extension can start, stop, and open the synchronized local playground and manage profile import/export, validation, reload, folder access, and workspace-backed refresh of profile/theme/layout/template changes.

FR27: The dedicated extension can install/register the Workflow Designer MCP Knowledge Base, run MCP Doctor, expose Workflow Designer Guidelines, and report profile/compiler/renderer/docs/MCP/extension versions and release BOM hash.

FR28: The extension bundles one synchronized released playground/MCP/Guidelines/IntelliSense cohort and never fetches runtime `latest` packages.

FR38: The dedicated extension can install and verify the Workflow Designer IntelliSense Pack for supported VS Code-compatible environments, providing YAML schema associations, completion, hover, diagnostics, and Ctrl+Space without fetching runtime `latest` schemas.

FR39: The dedicated extension can install/register the Workflow Designer MCP Knowledge Base for supported AI clients, exposing canonical docs, examples, validation, tracing, prompt recipes, version status, and diagnostics from the same TopicDocument source as Guidelines.

FR40: The dedicated extension can run the local authoring playground as a workspace-synchronized loop where profile/theme/layout/template/sample edits from the playground, editor, Git, or AI-assisted MCP workflows are detected, validated, conflict-checked, and reflected after refresh or reload without unsafe overwrites.

FR41 [SUPERSEDED 2026-10-05]: Mandatory consumer host adoption distinguishes authoring playground profile design from real workflow design: host routes may expose add/remove/connect/reconnect step editing only through declared HostRegistration capabilities and host-owned write-back adapters.

**SUPERSEDED 2026-10-05:** Two independent faults. (1) "**Mandatory** consumer host adoption" is
withdrawn — nothing about a consumer's adoption is mandatory on this product. (2) The requirement rests
on the premise that *the playground designs profiles and only a host designs workflows*. Epic 9 **rejects
that premise**: under the governing product model the playground **is** the design tool and must let a
user author a workflow design, because that is the artifact the buyer copies out. The surviving, reframed
requirement: **the published registration contract gates step-editing affordances behind declared
capabilities and consumer-owned write-back adapters, and the designer itself never writes back to a
consumer's source of truth.** Owner: reframed **Epic 5 Story 5.1** for the contract, **FR100** (Epic 9)
for the playground's own design-authoring capability, and **FR104** for the write-back boundary statement.
Epic 6 Stories 6.4 and 6.15 keep the documentation half, as `deferred-work.md` D-2 records.

FR29 [SUPERSEDED 2026-10-05]: Workflow surfaces run only through the public explicit HostRegistration contract; unregistered or incompatible routes produce stable diagnostics rather than a global default-off behavior.

**SUPERSEDED 2026-10-05:** Not false in substance — false in **framing and ownership**. "Workflow
surfaces" meant *named internal host routes*, which the governing product model (`SPEC.md` banner)
removes from this product's scope. The requirement survives, reframed, as an **integration contract a
consumer adapts to**: a public, documented, versioned registration contract with host/route identity,
capability and protocol version, duplicate policy, activation handshake, lookup, disposal and stable
diagnostics, published and documented so that *any* consumer can implement it, with no named product as
its subject. Owner: **Epic 5 Story 5.1, reframed and kept** (see the Epic 5 heading note), plus Epic 9
Story 9.16 for its documentation. `deferred-work.md` D-1 already concluded that the ledger's own rule
*"convicts Story 5.1 rather than excusing it"*; that open owner decision is now **taken in favour of
(a) schedule it**, and the ground changes with it — the story is required work because the contract it
builds is part of what a buyer purchases, not because a named host is waiting for it.

FR30 [SUPERSEDED 2026-10-05]: `workflows-automation` flow preview can migrate to explicit shared registration, consume the released Designer Profile and renderer contracts, and remove obsolete preview or flag paths after acceptance.

**SUPERSEDED 2026-10-05:** The requirement takes a **named internal product as its subject**, which the
governing product model forbids. Migrating `workflows-automation`'s flow preview is
`workflows-automation`'s work, in `workflows-automation`'s repository, on `workflows-automation`'s
backlog; it is not a requirement of a commercial library and cannot gate its release. **No owner in this
breakdown.** The *testable residue* — that a previously unrelated application can consume the released
Designer Profile and renderer contracts through published packages alone — is already owned by **FR87**
and **Epic 8 Story 8.7**, and is strengthened by **FR98** and **FR99** (Epic 9). Story 5.3 is
`[RETIRED 2026-10-05]`.

FR31 [SUPERSEDED 2026-10-05]: `workflows-automation` connector preview can migrate to the same shared registration, profile, content, and renderer contracts, with connector-specific actions exposed only through declared host capabilities.

**SUPERSEDED 2026-10-05:** Same ground as FR30 — a named internal product as the subject of a
requirement. **No owner in this breakdown.** The residue that *is* this product's business — that
host-specific actions appear only through declared capabilities of the published registration contract —
is carried by reframed **FR29** and **FR41**. Story 5.4 is `[RETIRED 2026-10-05]`.

FR32: Deferred host adoptions such as dashboard-v2 callbacks and control-center workflow routes are outside the first Epic 5 release gate unless separately promoted by an approved course correction. (**CORRECTED 2026-10-05; renumbered 2026-10-09:** this requirement is **split across two epics**. Its *adoption-gate* half - which surfaces sit outside the gate - stays with Epic 5 Stories 5.5 and 5.6. Its *enforcement* half - that no repository outside this one carries the coupling this one reverted - is owned by **Epic 8 Story 8.13** *Remove the Surviving Designer Coupling From dashboard-v2*. The map has no vocabulary for a half-requirement, so both halves are named here rather than inferred from the Epic 8 prose.)

**SUPERSEDED 2026-10-05 (second note, product-model correction):** The *adoption-gate* half is now
**void**, because the gate it referred to is withdrawn with FR33 and Stories 5.5-5.7. There is no "first
Epic 5 release gate" to be outside of, so "`dashboard-v2` and `control-center` are outside it" states
nothing. Stories 5.5 and 5.6 are `[RETIRED 2026-10-05]` and the *adoption-gate* half has **no owner and
needs none**. The **enforcement half is unaffected and still live**: no repository outside this one may
carry designer coupling this one reverted — owned by **Epic 8 Story 8.13** and **FR92**, and strengthened
rather than weakened by the product model, since a consumer-agnostic library has even less business
having its internals imported by an unpushed branch elsewhere.

FR33 [SUPERSEDED 2026-10-05]: Each mandatory host adoption records candidate, integrated, default, accepted, and legacy-removed transitions with route identity, owner, release BOM hash, and evidence IDs; the corrected Epic 5 release gate finishes only when the mandatory `workflows-automation` flow and connector records satisfy the gate.

**SUPERSEDED 2026-10-05: this is the headline defect of the drift, and the clause that made the product
unsellable in principle.** Its second half gates *this product's* release on *another product's*
migration reaching `legacy-removed`. A library whose release cannot complete until a named internal
consumer finishes migrating can never be sold to anyone else, because no buyer can satisfy the gate and
no buyer can wait on it. The adoption state machine, the evidence store and the aggregate gate are
**withdrawn in full**; Stories 5.2 and 5.7 are `[RETIRED 2026-10-05]`. **No owner in this breakdown.**
What replaces it as the release condition is the governing Success signal in `SPEC.md` — an external team
installing, designing and shipping — measured by **FR98-FR108** (Epic 9). The release-cohort `bomHash`
and parity-corpus hash themselves are untouched and still owned by **FR35**; only their use as an
*adoption* gate is withdrawn. A consumer that wants an adoption record for its own governance may keep
one; this product neither requires nor consumes it.

FR34: Profile, compiler, renderer, storage, MCP, extension, and host failures emit the same versioned diagnostic records with stable codes, typed metadata, canonical topic IDs, provenance, ordering, and deduplication.

FR35: Releases publish a machine-readable BOM and parity-corpus hash consumed by every renderer and every extension artifact. (**CORRECTED 2026-10-06:** the clause "and mandatory host adoption record" is struck. The adoption record was created by FR33, which is `[SUPERSEDED 2026-10-05]`, so this requirement made a shipped release artifact answerable to a consumer-adoption record that no longer exists - the exact dependency the governing product model forbids. **Nothing is weakened:** the BOM and the parity-corpus hash are untouched, still required of every renderer and extension artifact, and still owned by Epic 4 Story 4.7, as Story 5.2's retirement note already stated.)

FR36: The default light design follows the supplied workflow-canvas reference and the built-in dark theme is independently authored rather than inverted.

FR37: Complete-bundle export can include sample workflows only after identifying likely secrets and obtaining explicit acknowledgement.

#### Documentation Scope (added 2026-10-05, consumer documentation and MCP knowledge base)

The requirements below are the documentation-scope additions allocated to Epic 6 "Workflow Designer Consumer Documentation & Adoption" and Epic 7 "Workflow Designer MCP Documentation Delivery".

FR42: A single consumer documentation set covers the fourteen named subjects and exposes a manifest that the shipped MCP knowledge surface can index and serve. The manifest identifies each document, audience, prerequisites, and related topic IDs; it does not require a separate browser Guidelines application.

FR43: Documentation claims are checked by technical review against the current source, public APIs, schemas, manifests, and implemented behavior. Assertion-level provenance classification is not required, and documentation work does not implement missing product behavior to make a claim true.

FR44: An overview chapter states the product boundary in consumer terms: the three separately versioned state contracts (`WorkflowDefinition` semantics, `WorkflowDesign` per-workflow presentation, `DesignerProfile` portable visual policy), that none embeds or versions another, and the exclusions the designer does not provide - the four named in the UX spine (no profile inspector, no relationship explorer, no provenance browser, no business-object editor) plus no condition evaluation.

FR45: A quickstart chapter takes a reader from zero to one rendered workflow using the shipped starter profile, with every code block executable as written - including `await compile(...)` and a supplied non-optional `design`.

FR46: Each of the eleven `@beehexa/workflow-designer-*` library packages and the `@beehexa/workflow-designer-vscode` extension carries a README stating purpose, what a consumer needs to know about it, its public exports, its peer requirements with exact ranges, its position in the one-way dependency graph, and a link to the Guidelines chapter that covers it.

FR47: The documentation declares, per package, whether it is a consumer entrypoint, a low-level extension point, or internal, so a reader can pick exactly one starting package.

FR48: A glossary chapter defines at minimum these twenty-four terms, each with one definition, the code identifier it corresponds to, and the chapters that use it: semantic token, theme style region, theme style property, shape geometry, sizing mode, shape id, content key, content slot, style key, connectivity key, semantic role, node-rule matcher, declaration index, specificity, endpoint specificity, rule trace, fallback reason, `RuleInputSnapshot`, `ContentContext`, `ContentResolution`, `DesignerProfile` vs `WorkflowDesign` vs `WorkflowDefinition`, release cohort, BOM hash, parity corpus, TopicDocument.

FR49: The install chapter documents exactly the install routes the release supports, names every unsupported route explicitly as unsupported with its reason, and contains no instruction that resolves against a package name absent from or occupied on the registry.

FR50: The install chapter states the hard prerequisites measured at the documented commit: VS Code `^1.90.0`; `redhat.vscode-yaml` installed before the IntelliSense Pack, because VS Code otherwise refuses the `yaml.schemas` write; and that the extension is `extensionKind: ["workspace"]` so in a remote session it runs on the remote host.

FR51: A platform-support chapter publishes a capability x host matrix for desktop VS Code at the supported floor and at current stable, Remote-SSH/Coder, and the browser client, citing a per-host evidence record for each cell, marking every `capability-unavailable` cell as such, and recording the measurement mode of the cohort evidence rather than implying release-mode verification.

FR52: The documentation reports the product version as the release-cohort `bomHash` plus the per-component version table, and never as a single version string, because the shipped cohort is not version-uniform.

FR53: A profile-contract chapter enumerates all eleven top-level `DesignerProfile` members - `schemaVersion`, `metadata`, `activeThemeId`, `fallbackContentKey`, `themes`, `tokens`, `shapes`, `nodeRules`, `connectivityRules`, `canvas`, `sampleWorkflows` - marks the ten that are required (all but `fallbackContentKey`), and names the nine schema `$defs` a reader will meet (`metadata`, `jsonValue`, `jsonObject`, `themeDeclaration`, `shapeDeclaration`, `nodeMatcher`, `nodeResult`, `nodeRule`, `connectivityRule`).

FR54: A global-styling chapter documents the two distinct theme mechanisms separately and states which reaches the renderer: the 44 semantic token keys written under a theme's `tokens`, and the 21 style regions x 22 style properties written under a theme's `styles`; it states which 5 tokens take a number, that `focus.ringStyle` takes one of `none|solid|dashed|dotted|double`, that `typography.fontFamily` takes a font family, and that 8 of the 22 style properties take a number.

FR55: The styling chapter documents theme inheritance as single-parent and acyclic, states that a parent may be a built-in base or another custom theme provided every chain terminates at a built-in base, names the two built-in bases (`light`, `dark`), and lists the five rejection conditions (unknown region, unknown style property, missing parent, two parents, inheritance cycle).

FR56: The documentation publishes the type-resolution chain as a normative five-step section: (1) only seven step fields are matchable - `id`, `key`, `type`, `displayType`, `provider`, `next`, `rootStep`; (2) a matcher declares one or more of those seven against an exact scalar, all declared fields must match, equality is strict and case-sensitive, an absent field never matches, and winners are ordered `priority:desc` then `specificity:desc` then `declarationIndex:asc` then `ruleId:asc` with the JSONata branch carrying specificity zero; (3) the winning rule yields `result.shapeId`, which must name a shapes-catalog key, with `default` on no match and `unknown` on invalid or failed evaluation, so a profile declaring node rules must declare both; (4) connectivity rules select only on `sourceShapeId` and `targetShapeId`, each optional and at least one required, an omitted endpoint being a wildcard, so an arrow cannot be selected by step field, `semanticRole`, `connectivityKey`, label, or route kind; (5) the winning connectivity rule supplies colour, edge path and stroke, marker form and placement, and source and target handle forms, ordered `priority:desc` then `endpointSpecificity:desc` then `declarationIndex:asc` then `ruleId:asc`, falling back to the active theme's connection tokens.

FR57: The documentation states explicitly that `DesignerProfile` schema version 1 has no fixed node-type and no fixed edge-type enum and none is planned in the profile schema contract, that (**CORRECTED 2026-10-05:** read "in the profile schema contract" for "for v1", and "at the documented commit" for the later "in v1". Both qualifiers named a release boundary that does not exist; the first is a design decision about `schemaVersion: 1`, the second is present-tense code reality. See Story 6.13.) `shapeId`, `semanticRole`, `contentKey`, `styleKey`, and `connectivityKey` are open author-defined bounded strings, that only `shapeId` is checked referentially against the shapes catalog, and that in v1 only `shapeId` and `contentKey` are consumed while `semanticRole`, `styleKey`, and `connectivityKey` are validated and carried for host use and read by no compiler or renderer stage - in particular that `styleKey` selects no theme style.

FR58: A shapes chapter documents all ten v1 geometries - `rectangle`, `square`, `triangle-up`, `triangle-right`, `triangle-down`, `triangle-left`, `diamond`, `ellipse`, `circle`, `hexagon` - the `geometry`, `sizing`, and `contentKey` declaration members, the `fixed` and `resizable` sizing modes with their width/height/min/max fields, the published dimension bounds, and that a fixed node exposes no resize behavior.

FR59: A connectivity chapter documents the five closed appearance vocabularies verbatim: edge paths `straight`, `orthogonal`, `rounded-orthogonal`, `smooth-step`, `bezier`; strokes `solid`, `dashed`, `dotted`, `dash-dot`; marker forms `none`, `closed-triangle`, `open-chevron`, `diamond`, `circle`, `bar`; marker placements `start`, `end`, `both`; handle forms `circle`, `square`, `diamond`, `pill`, `triangle`; and states that one resolved colour applies unchanged to the edge, marker, source handle, and target handle.

FR60: A layout/canvas chapter states that `$.canvas` is carried as bounded canonical JSON that the compiler validates but does not interpret, that the renderer adapters read it, and that the only layout engine accepts exactly two directions - `right` and `down`.

FR61: An override chapter documents content resolution precedence as inline, then custom, then shape, then global, and enumerates the eight content slots in draw order - `full-content`, `leading-icon`, `trailing-icon`, `eyebrow`, `title`, `body`, `badges`, `footer` - stating that `full-content` suppresses the other seven.

FR62: The override chapter states which overrides exist and which do not: that a profile-level per-node style override does not exist at the documented commit (**CORRECTED 2026-10-05:** was "does not exist in v1"; the fact is present-tense code reality, not a deferral), and that any per-node styling a reader finds belongs to the separate legacy `presentationRules` mechanism, which is not part of the profile contract.

FR63: The override chapter documents the trust boundary for registered content: registrations are trusted host code, not sandboxed plugins; workflow values are rendered as escaped text and are never turned into templates, executable code, dynamic imports, raw HTML/SVG, or network requests; and remote URLs, data URLs, raw markup, and arbitrary file/command schemes are denied by default.

FR64: A Vue chapter provides a complete runnable mount example using `@beehexa/workflow-designer-vue` with its exact peer ranges (`vue ^3.5.0`, `@vue-flow/core ^1.47.0`), showing profile compilation, `await compile({ profile, workflow, design, registrations })`, component registration under a content key, and the Vue-native form of each interaction hook (emits plus component ref).

FR65: A React chapter provides the equivalent for `@beehexa/workflow-designer-react` with peer ranges `react ^19.0.0`, `react-dom ^19.0.0`, `@xyflow/react ^12.11.6`, using callback props and `ref`/`onReady`.

FR66: A vanilla chapter provides the equivalent for `@beehexa/workflow-designer-vanilla`, stating that it declares no peers, using constructor/update input, DOM callbacks, and `getDesigner`, and documents the five-capability x three-framework parity table so a reader can translate between them.

FR67: A playground chapter documents how to start, open, and stop the playground from the extension, the readiness and forwarding model a reader will observe (ephemeral loopback port, opaque forwarded URI, one-time bootstrap token, fixed startup timeout, process-tree shutdown), and states precisely which renderer the shipped app uses and which playground capabilities are library-only rather than app features.

FR68: A profile-folder chapter documents the on-disk workspace layout a reader creates: `designer.yaml` as the profile document, `samples/<id>.yaml` as sample workflows, that `rules/` and `themes/` are admitted path shapes that nothing writes, parses, or validates and therefore have no schema and no declared root shape, and that `.hexasync-profile-workspace` is the private staging directory.

FR69: An extension-reference chapter enumerates all thirteen contributed commands by id and title - `startPlayground`, `stopPlayground`, `openPlayground`, `validateProfile`, `importProfile`, `exportProfile`, `reloadProfile`, `openProfileFolder`, `installIntellisensePack`, `registerMcp`, `runMcpDoctor`, `openGuidelines`, `showStatus`, all under `beehexa.workflowDesigner.*` - states that the extension contributes no `configuration` section so there are no settings to tune, and documents the contributed `mcpServerDefinitionProviders` entry (`beehexa.workflowDesignerMcp`) and the `onStartupFinished` activation behavior.

FR70: An IntelliSense chapter documents the two emitted schemas (`designer-profile.schema.json`, `sample-workflow.schema.json`), their install subpath `.beehexa/workflow-designer/intellisense`, the exact globs they are associated to (`**/designer.yaml`; `**/samples/*.yaml` and `**/samples/*.yml`), the ownership-by-subpath merge into `yaml.schemas`, and the full eight-family coverage statement - Designer Profile, theme, layout, node rule, connectivity, content, template, sample workflow - saying for each whether it has its own document, is a section of `designer.yaml` reached through a named `$ref`, or is absent from the contract entirely.

FR71: The IntelliSense chapter states what a developer gets per family - completion, hover, diagnostics, and Ctrl+Space - and explains why opening `themes/*.yaml` or `rules/*.yaml` yields no completion, so a reader can distinguish a skipped association from a correct one.

FR72: The MCP Knowledge Base is self-describing from one read: a `bwd://index` document enumerates every resource URI with its MIME type, every tool with the document carrying its full JSON input schema, every prompt, every canonical topic with its topic version and field count, and every validated example, so a client needs no URI known in advance.

FR73: Every addressable unit of the knowledge base is reachable as its own document - one per tool, one per prompt, one per canonical topic, one per example - and the index's outbound link set is closed over them, with a gate that fails if any document is unreachable from the index or links to a URI that does not resolve.

FR74: The shipped knowledge bundle is serialized deterministically from its authored documents and existing shipped constants. Reproducibility verifies delivery consistency, not the semantic truth of the prose.

FR75: An MCP consumer chapter enumerates the complete contract surface: the seven resources (`bwd://catalog/diagnostics`, `bwd://catalog/documentation`, `bwd://examples/profiles`, `bwd://guidelines`, `bwd://index`, `bwd://schema/designer-profile`, `bwd://status/version`), the eleven `bwd_*` tools (`bwd_doctor`, `bwd_explain`, `bwd_generate_example`, `bwd_guidelines`, `bwd_lookup`, `bwd_migrate_profile`, `bwd_onboarding`, `bwd_trace_connectivity`, `bwd_trace_node_rule`, `bwd_validate_profile`, `bwd_version_status`), the eight prompts (`bwd_onboarding` plus `bwd_recipe_connectivity`, `bwd_recipe_content_template`, `bwd_recipe_diagnostic_fix`, `bwd_recipe_layout`, `bwd_recipe_node_template`, `bwd_recipe_semantic_tokens`, `bwd_recipe_theme`), the ten validated examples (`connectivity`, `diagnostic-fix`, `inline-content`, `layout`, `node-rules`, `node-template`, `semantic-tokens`, `starter-profile`, `theme`, `tokens-and-shape`), and the negotiated protocol version `2025-06-18`.

FR76: The MCP chapter documents the thirteen Doctor checks in their fixed order - `client-compatibility`, `config-registration`, `executable-resolution`, `version-cohort`, `protocol-negotiation`, `docs-resources`, `prompt-recipes`, `example-catalog`, `profile-validation`, `trace-baseline`, `workspace-access`, `baseline-tool-call`, `clean-shutdown` - stating for each what a pass, a fail, and a `could-not-measure` result mean and what the reader should do next.

FR77: The MCP client matrix documents the support classes and the exact current data already carried by the product, clearly distinguishing measured, unmeasured, and unsupported combinations. Documentation work does not create new probe evidence or change admission behavior.

FR78: The MCP runtime reports its real release cohort through `bwd_version_status` and `bwd://status/version`. This is runtime/release work owned outside the documentation epics. (**SCOPE 2026-10-11:** owner moves from retired Story 8.5 to Story 9.17; proved against the locally packed MCP tarball and the cohort generated for the candidate under test, not a tag.)

FR79: Two generated reference documents are published from the shipped constants and shipped with the release: an authoring-vocabulary reference enumerating the five closed lists with their entry counts and value types (44 semantic tokens, 21 style regions, 22 style properties, 7 node-rule match fields, 8 content slots), and a diagnostics reference enumerating every catalogue entry grouped by Guidelines topic with its catalogue version and a plain-language meaning per code.

FR80: A troubleshooting chapter is built on the diagnostics reference and is navigable by diagnostic code, by topic, and by symptom; it additionally documents the failure states that are not single codes - the six folder states (`read-only`, `dirty`, `externally-changed`, `conflict`, `staging`, `saved`), the conflict overwrite retry behavior, and the ten failure states named in UX-DR16.

FR81: An artifact-local documentation index lists every consumer document and its stable, artifact-local locator or MCP URI. A separate evidence-audit system is not required for consumer navigation.

FR82: Extending NFR19 from topics to chapters: every published surface change that alters a field meaning, default, example, diagnostic code, vocabulary entry, or command names both the affected canonical topic IDs and the affected Guidelines chapters, or records a reviewed no-impact reason for each.


#### Publication, Delivery and Figure Scope (added 2026-10-05, no-release-boundary audit)

The requirements below close the gaps found by the 2026-10-05 planning audit. They are governed by the
owner's instruction of the same date: **there is no "v1" and no post-v1** - nobody can use this project yet,
so every requirement here is release-blocking. The npm/`npx` route described in
`install-and-distribution-decision-2026-10-05.md` §5 Phases A-D and the delivery method described in
`release-and-delivery-method-2026-10-05.md` are requirements, not options. FR83-FR92 are allocated to
Epic 8, FR93-FR96 to Epic 6, and FR97 to Epic 1.

FR83: Every publishable `@beehexa/workflow-designer-*` package produces a tarball containing its built code by every packing route, not only through CI, so no route can publish an empty package.

FR84: The `workflow-designer-*` package family is present on the repository's default branch, because the release workflow only ever runs against a tag cut from that branch. (**[WITHDRAWN 2026-10-11 — development-only scope change, user Jazz.]** Default-branch landing, PR merge and code-owner approval are out of this development task. Story 8.4 is retired; no replacement owner. Recorded, not deleted.)

FR85: The designer's first published version is chosen by the repository's existing tag-stamping convention rather than by any committed manifest value, the npm publication step actually publishes rather than reporting success from a dry run, and all documentation identifies the release by the cohort `bomHash` rather than by a version string. (**SCOPE 2026-10-11:** the tag-stamped publication and real-npm-publish halves are **withdrawn** with retired Story 8.5. The consumer-local residue - the version contract of the packed manifests and identifying the cohort by `bomHash` - moves to Story 9.17.)

FR86: The Workflow Designer MCP server can be installed and launched by a consumer with no repository checkout, through `npx` against the registry, and registered into real AI clients with a single documented command per client. (**SCOPE 2026-10-11:** proved with the locally packed MCP tarball in a clean directory with no checkout; registry resolution is withdrawn with retired Story 8.5. Owner stays Story 8.6.)

FR87: The three renderer packages can be added to a previously unrelated Vue application and a previously unrelated React application with the package manager alone, and resolve and type-check there against their declared peer ranges. (**SCOPE 2026-10-11:** proved by installing the locally packed tarballs of the family; registry installation is withdrawn. Owner stays Story 8.7.)

FR88: Every shipped designer package carries a README that reaches the consumer in the artifact they install - inside the published tarball for a library, inside the VSIX for the extension.

FR89: The designer `.vsix` is retained as its own named, versioned build artifact and is attached to a GitHub Release on the tag that produced it, and the install chapter states the access the download requires. (**[WITHDRAWN 2026-10-11 — development-only scope change, user Jazz.]** GitHub Release assets are out of this development task. Story 8.9 is retired; no replacement owner. The locally built VSIX remains the install artifact through Stories 8.10 and 8.11.)

FR90: A team member can build, install and verify the designer extension into the VS Code host they are actually running with one command, with the install verified against the host's own extension inventory rather than trusted from the CLI's exit code.

FR91: The designer extension is listed on the VS Code Marketplace, with the listing metadata, listing page, and change log the Marketplace requires, published by a step in the release workflow. (**[WITHDRAWN 2026-10-11 — development-only scope change, user Jazz.]** Marketplace publication is out of this development task. Story 8.12 is retired; no replacement owner. The VSIX README/CHANGELOG content stays with Story 8.11.)

FR92: No repository outside this one carries designer coupling that this repository has reverted; a surviving copy is either reverted there or re-homed behind the contract that replaced it.

FR93: **[RETIRED 2026-10-09.]** Mandatory real-host screenshot capture and capture infrastructure are not required for documentation completion. Existing useful figures may be referenced with accessible text.

FR94: Every chapter opens with a concise outcome and a prioritised summary; diagrams are included when they materially clarify a structure, sequence, or decision. Editorial review, not a new publication-gate subsystem, enforces this guidance.

FR95: A reader who does not write code can follow a named documentation path through the existing product surfaces without being required to read a code block.

FR96: A step-by-step MCP install-and-configure chapter documents the routes and results implemented at the reviewed commit. It does not create a client probe, host harness, or missing install route.

FR97: Every theme style region the profile contract admits reaches the renderers through the shared projection, or is declared in the contract as carrying no projected style and is documented as such - no region is accepted, validated and silently discarded.

#### Commercial Library Scope (added 2026-10-05, product-model course correction)

These requirements replace the withdrawn host-adoption scope (FR29-FR33 and FR41, re-dispositioned above)
and are governed by the product model recorded in
`sprint-change-proposal-2026-10-05-product-model.md` and in the `SPEC.md` banner: **the Workflow Designer
is a commercial library sold to external teams and coupled to no product.** They are allocated to **Epic
9**, except FR98's gate half which Epic 9 Story 9.2 shares with the existing release-assertion suite. Every
file and line below was measured at code-of-record HEAD `83d6627`, branch `feats/workflow-designer`.

FR98: No `@beehexa/hexasync-*` package is reachable from the main entry of any package a consumer installs. Specifically, `vnextFlow` and the HexaSync source adapters are reached only through an optional subpath or a caller-supplied plugin seam, so that installing the playground installs no HexaSync package. (Measured: `packages/workflow-designer-playground/package.json:31` declares `@beehexa/hexasync-template-engine` in `dependencies`, reached statically at `packages/workflow-designer-playground/src/index.ts:17` and used at `:2180` and `:2182`; through `@beehexa/workflow-designer-sources` it also reaches `@beehexa/hexasync-template-frontend-flow` and `@beehexa/hexasync-template-worker-flow`, `packages/workflow-designer-sources/package.json:23-24`.)

FR99: An automated assertion fails the build when any consumer-facing designer package declares or statically reaches a `@beehexa/hexasync-*` dependency from its main entry, naming the offending package and edge; it is written in the style of, and alongside, the existing renderer-dependency and designer/HexaSync-disjointness assertions and does not replace or relax either.

FR100: Each consumer-facing entry ships only the framework the consumer asked for: a Vue consumer's dependency graph contains no React runtime and a React consumer's contains no Vue runtime, achieved by per-framework export subpaths following the precedent already shipped and documented at `packages/workflow-designer-playground/src/profileFolderSession.ts:4-12`.

FR101: The playground canvas mounts a live renderer and displays the resolved scene for the active profile and workflow, in each of the three renderer modes.

FR102: A user can author a **workflow design** in the playground: add, name, duplicate and delete steps; connect, reconnect and disconnect them; nest and un-nest subworkflows; move, resize and align nodes; and pan, zoom and fit the viewport - each as a transactional edit.

FR103: A user can author a profile's **global appearance** in the playground through real form controls: theme selection and creation with single-parent inheritance, every semantic token, and every admitted style region and style property, with invalid values rejected at the control rather than at save.

FR104: A user can author the **shape catalogue** in the playground: choose among the ten version-1 geometries, set sizing mode and exact, minimum and maximum dimensions, and set a shape's content key, with the published dimension bounds enforced at the control.

FR105: A user can author **node classification rules** in the playground: create, order, enable, disable and delete rules; edit simple declared-field matchers and bounded JSONata classifiers; and see the live resolution trace for a selected step, including every competing rule and the deterministic winner.

FR106: A user can author **connectivity rules** in the playground: select by source shape, target shape or both, and set colour, edge path, stroke, marker form and placement, and source and target handle forms, with the neither-endpoint case rejected at the control.

FR107: Every playground editor writes through one transactional model: undo, redo, dirty-state visibility and atomic profile replacement apply uniformly, the Content Preview and Diagnostics destinations reflect the current edit, and no editor mutates state outside it.

FR108: The playground is installable and runnable by an external team as an application: it exposes an executable entry, an application entry and an HTML document, and either starts a local development server or documents a shell the team runs, so that `install, then run` produces a working design tool with no checkout of this repository. (Measured absence: `packages/workflow-designer-playground/package.json` has no `bin`, its only scripts are `typecheck` and `build` at `:26-29`, its exports are `.`, `./packageVersion` and `./profileFolderSession` at `:7-20`, its `files` is `["dist"]` at `:22-24`, and the package contains no `.html` file.)

FR109: A profile folder can be opened and saved from a plain Vite or webpack application with no VS Code API and no Node HTTP bridge, through a published adapter whose required host capabilities are stated.

FR110: One YAML parser governs every profile-folder member, so a hand-written YAML sample is parsed rather than rejected for not being canonical JSON; and no folder member is ever dropped from projected or republished state without a diagnostic naming the file and the reason. (Measured: `designer.yaml` is YAML and required - `packages/workflow-designer-vscode/src/profileFolderWorkspace.ts:63`, `:185-186` - while `samples/<id>.yaml` members are canonical JSON, emitted and parsed at `packages/workflow-designer-vscode/src/profileCommands.ts:419-423`. The silent drop is the path-shape one at `profileCommands.ts:451-452`, `if (id === undefined) continue;`, which then removes the member from the republished candidate at `:496`.)

FR111: Export and import are reachable from the design UI itself, not only from an editor command palette, and the export produces the portable artifact a consumer copies into its own project. (Measured: bundle export exists only as the VS Code command `exportProfile` at `packages/workflow-designer-vscode/src/profileCommands.ts:643`, surfaced only through `menus.commandPalette` at `packages/workflow-designer-vscode/package.json:147-148`.)

FR112: The documentation states what the portable artifact is, what it carries and what it does not, and resolves the two-artifact problem explicitly: `DesignerProfile` does not own node positions or viewport - those live in the separately versioned `WorkflowDesign` - so **the finished configuration a consumer copies is two artifacts**, and the product states whether they travel as one bundle or two files, under which name, and with which version fields. (Measured: positions at `packages/workflow-designer-model/src/workflowDesign.ts:32`, waypoints `:41`, viewport `:46-52`, `WorkflowDesign` `:61-69`, versioned by `WORKFLOW_DESIGN_SCHEMA_VERSION` at `:1`; `DesignerProfile` versioned separately by `DESIGNER_PROFILE_SCHEMA_VERSION` at `packages/workflow-designer-profile/src/designerProfile.ts:22` and carrying no position or viewport field. Also stated at `specs/spec-beehexa-workflow-designer/surface-contracts.md:5`.)

FR113: One runnable mount example per framework - Vue, React and vanilla - ships with the product, is built and executed by CI, and renders a workflow from an exported artifact.

FR114: Every consumer-facing designer package carries a README that states what the package is, what to install, the minimum mount, and its peer requirements including any stylesheet the renderer's peer graph library requires, whose omission otherwise breaks the canvas silently. (Measured: `packages/workflow-designer-mcp/README.md` is the only README under any `packages/workflow-designer-*` or `packages/hexasync-workflow-*` directory.)

FR115: A read-only designer facade factory is exported from a documented package entry and documented, so no consumer hand-rolls a stub reverse-engineered from a test. (Measured: `createWorkflowDesignerFacade` is defined at `packages/workflow-designer-model/src/workflowDesignerFacade.ts:665` and exported through `packages/workflow-designer-model/src/index.ts:73` and `packages/workflow-designer-core/src/index.ts:1`, and appears in no `.md` file anywhere in the repository.)

FR116: The licence a consumer is bound by is decided, recorded, and reaches them inside every artifact they install: each published package declares a licence that resolves **inside its own tarball** and includes that licence file in the artifact. (Measured: repository `LICENSE:1` is `MIT License`; 33 of the 34 `packages/*` manifests declare `"license": "SEE LICENSE IN ../../LICENSE"`, which resolves outside the tarball because `files` is `["dist"]`. The one package that already does it correctly is `packages/workflow-designer-vscode`, which declares `"SEE LICENSE IN LICENSE"` and lists `LICENSE` in its `files` - it is the pattern to copy.)
**(CORRECTED 2026-10-05: the decision this requirement defers to is TAKEN - the twelve `packages/workflow-designer-*` packages and the designer VSIX ship under a **commercial** licence, not MIT; the root `LICENSE` stays MIT and governs the 22 already-published npm packages and the 12 already-published `beehexa-corp.hexasync-templates` Marketplace versions. See `licensing-and-support-decision-2026-10-05.md`. The measured facts above are unchanged and still hold.)**

FR117: An external consumer can write a dependency range against the product. A range-able version contract is published for the consumer-facing packages, and it is reconciled with FR52's rule that the documentation reports the product as the cohort `bomHash` and never as a single version string - the two must be stated as answering different questions, with neither weakened. (FR52's `bomHash` rule is **not** relaxed by this requirement.) (**SCOPE 2026-10-11:** the contract is proved against locally packed manifests; no registry publication is a prerequisite.)

FR118: The public API surface is enumerated, its stability class stated per entry, and a deprecation policy published that states the notice period, the signal a consumer will receive, and what a major change may and may not do.

FR119: A support boundary is published: what the buyer may ask for, what is out of scope, the channel, and what is covered by which licence or contract.

FR120: **(Added 2026-10-05, `shipped-artifact-self-containment-2026-10-05.md`.)** A build-time gate fails when any shipped knowledge-base, IntelliSense or MCP content references a path that is not inside the artifact that shipped it - a repository-relative path, a source/test/spec/generator file, a BMAD document, a build-machine absolute path, a sibling-repository name used as a locator, a traversal escaping the package, or a development-tree file excluded from the artifact by `files`, the VSIX staging allowlist or `.vscodeignore`. A code comment is out of scope because a comment does not ship.

FR121: **(Corrected 2026-10-09.)** The built VSIX and packed MCP tarball are exercised from a clean directory with no checkout. The MCP server starts, `bwd://index` and every advertised document URI return bodies, required artifact-local paths resolve, and shipped document metadata contains no machine-local path. Documentation examples are not required to execute as standalone applications.

FR122: **(Corrected 2026-10-09.)** Every document advertised by the shipped `bwd://index` is readable through the existing MCP document read path, or the index does not advertise it.

FR123: **(Corrected 2026-10-09.)** Shipped documents and index metadata contain no build-machine-local path. A static content check is sufficient; documentation work does not create an evidence-collection subsystem.

FR124: **(Reassigned 2026-10-09.)** Client admission and support-policy behavior is runtime/release work outside Epic 7. Documentation states the current measured, unmeasured, and unsupported combinations without changing registration logic or collecting new evidence.

FR125: **(Corrected 2026-10-09.)** Shipped documentation presents only install routes that resolve at the reviewed commit and states current limitations plainly. Registry publication and clean-machine qualification remain Epic 8 work.

FR126: **[RETIRED FROM EPIC 6 ON 2026-10-09.]** IntelliSense schema enrichment is a separate product enhancement and is not required to author or serve the MCP documentation.

FR127: **(Corrected 2026-10-09.)** Best practices and use cases ship as addressable documents through the existing MCP knowledge surface. They do not require new product-domain fields beyond minimal document classification and indexing metadata.

FR128: **(Corrected 2026-10-09.)** Every example is a document reviewed against current public APIs. It declares its identifiers or links to an existing public document that defines them; it does not require a standalone runnable application to prove the prose.

FR129: **(Added 2026-10-05.)** Every artifact a consumer installs carries its own consumer-facing prose inside itself, and carries nothing a consumer cannot use. (Measured: the VSIX at `packages/workflow-designer-vscode/evidence/workflow-designer-vscode.vsix` has **83 entries and zero `.md` files** - no README, no CHANGELOG, so the Marketplace detail page is empty - while 64 of those 83 entries are `*.d.ts` and `*.d.ts.map`, shipped because `packages/workflow-designer-vscode/package.json:23-30` allows `dist` wholesale and the staging loop at `packages/workflow-designer-vscode/scripts/build.mjs:370-372` copies all of it.)

FR130: **(Reassigned 2026-10-09.)** Additive client-support admission is product support-policy work owned by Epic 9 Story 9.18, not documentation implementation.

FR131: **(Added 2026-10-05, `licensing-and-support-decision-2026-10-05.md`.)** A `THIRD-PARTY-NOTICES` artifact is **generated from the real shipped dependency tree** - never hand-written - carrying each shipped package's name, resolved version, SPDX expression and verbatim licence text, and ships inside every designer package tarball and inside the VSIX alongside the licence. (Measured at `83d6627` from `scripts/lib/shippedSet.mjs`, which derives the set from the bundler and resolves versions from `node_modules` rather than `yarn.lock`: **80** shipped third-party packages - 35 ISC, 28 MIT, 6 Apache-2.0, 6 BSD-3-Clause, 1 BlueOak-1.0.0, 1 EPL-2.0 (`elkjs@0.9.3`), 1 `(MPL-2.0 OR Apache-2.0)` (`dompurify@3.4.16`), 1 Unlicense, 1 with no `license` field (`khroma@2.1.0`). **No GPL, AGPL, LGPL or SSPL dependency is present.** Zero of the 80 lack a licence file on disk. No `THIRD-PARTY-NOTICES` artifact exists anywhere in the repository today.)

FR132: **(Added 2026-10-05, `licensing-and-support-decision-2026-10-05.md`.)** The repository states, by path and exhaustively for all 34 `packages/*`, which paths the designer's commercial licence governs and which the root MIT licence governs, so two products in one repository are never ambiguous. The statement is an **addition**, never an edit to the root `LICENSE`, which is the licence of already-distributed artifacts. (Measured: `LICENSE:1-3` is `MIT License`, `Copyright (c) 2026 HexaSync`, with **no scope statement in the file, in the root `package.json`, or in any `packages/*` manifest**, so by default it reads as covering the whole repository including `packages/workflow-designer-*`. Measured boundary: `beehexa-corp.hexasync-templates` is live at `2610.4.7`, first published 2026-08-08, 12 versions, each carrying the root MIT text as its Marketplace `Content.License` asset, and its four bundles contain **zero** `workflow-designer-*` code; all 12 `@beehexa/workflow-designer-*` names return `404` from `registry.npmjs.org`; the 17 `@beehexa/hexasync-template-*` and 5 `@beehexa/hexasync-workflow-*` packages are published at `2610.4.7` under the root MIT.)


### NonFunctional Requirements

NFR1: Equivalent profile, workflow, design, registration metadata, and compiler versions produce deterministic resolved scenes and ordered diagnostics.

NFR2: Host workflow and step objects remain readonly and exact references reach trusted content renderers and callbacks.

NFR3: Portable YAML is inert and cannot contain executable components, scripts, callbacks, modules, raw HTML, raw stylesheet blocks, or host code.

NFR4: JSONata executes outside UI and extension-host event loops with no ambient capabilities, forced termination, 64 MiB evaluator memory cap, a security-reviewed function allowlist, and release-time advisory review.

NFR5: All units enforce `DesignerLimits/v1`: YAML ≤2 MiB/depth 32; decoded items ≤50,000; themes ≤64; shapes ≤256; node/connectivity rules ≤2,048 each; JSONata rules ≤256; expression ≤16 KiB/total ≤256 KiB; snapshot ≤256 KiB/depth 16/items 4,096; diagnostics ≤4,096.

NFR6: JSONata batch wall limits are 250 ms at T1, 1 second at T2, and 5 seconds at T3, with hard process/worker termination on overrun.

NFR7: Developer CI deterministically enforces all twenty-one profile capacities and inherited operation/allocation boundaries, ordinary compile/unit/type, JSONata security, package/artifact content, ownership, licence, archive integrity and clean packed/extracted consumer behavior. It adds one functional extension smoke using one already-installed VS Code executable and one Chromium/Playwright functional browser pass. Performance, real-environment, browser/VS Code compatibility and cross-platform qualification are external tester-owned release evidence and do not block developer build completion.

NFR8: Vue, React, and vanilla consume the same released scene/parity corpus and pass one fixed visual environment and reviewed image-diff policy.

NFR9: IndexedDB, canonical import/export, and core playground behavior support release-pinned Chromium, Firefox, and WebKit; selected-directory mode is progressive enhancement only.

NFR10: Local folder saves use complete-workspace compare-and-swap and cannot partially publish a stale revision.

NFR11: The first release requires no backend, cloud service, database server, or production workflow runtime.

NFR12: The local playground binds remote IPv4 loopback only, uses ephemeral ports and one-time bootstrap tokens, validates Host/Origin, and is opened through opaque VS Code URI forwarding.

NFR13: The dedicated VS Code extension runs in the workspace extension host and is verified locally, through Remote-SSH/Coder desktop, and in the supported browser client.

NFR14: Baseline MCP tool results contain exactly one text content part; domain errors use `isError: true`, and JSON-RPC errors are reserved for protocol/transport failures.

NFR15: Compatibility claims identify tested client host and version, not a model brand without a supporting MCP host.

NFR16: Framework runtimes remain peer dependencies, generic packages remain domain-neutral, and the one-way package dependency graph is enforced.

NFR17: Profile import, migration, apply, and active-state replacement are atomic; failures preserve the last valid view/state.

NFR18: Every node and route is keyboard reachable; branch meaning is textual, focus is visible, reduced motion/high contrast are supported, and diagnostics are not color-only.

NFR19: Public schema, capability, token, diagnostic, or UI changes name affected canonical documentation topics or record a reviewed no-impact reason; Guidelines and MCP compare the same TopicDocument IR.

NFR20: Startup rejects incompatible release cohorts using a stable diagnostic rather than continuing with duplicated or incompatible singleton packages.

#### Documentation Scope (added 2026-10-05, consumer documentation and MCP knowledge base)

The requirements below are the documentation-scope additions allocated to Epic 6 "Workflow Designer Consumer Documentation & Adoption" and Epic 7 "Workflow Designer MCP Documentation Delivery".

NFR21: Every capability claim in published documentation names the artifact it is true of - library, playground app, extension, or MCP server - and no sentence asserts a capability that is not true of the artifact a consumer installs.

NFR22: Existing write/check scripts may verify generated documentation outputs where those scripts already fit the publication format. Documentation stories do not create a new validation platform.

NFR23: Guidelines and MCP delivery render the same authored document content where they share a source. Parity verifies publication consistency only and does not require IntelliSense or other product surfaces to adopt the documentation model.

NFR24: Documentation names only install routes supported at the reviewed commit and states unavailable routes as limitations. Documentation stories do not probe registries or implement missing publication routes.

NFR25: Code examples are technically reviewed and may be compiled or type-checked with existing repository tooling where practical. A documentation story does not add product APIs, sessions, hosts, or sample applications solely to make an example pass.

NFR26: Documentation terminology is closed over the glossary: a term defined in the glossary is used with exactly that spelling everywhere, and a code identifier is never renamed in prose.

NFR27: Consumer documents and their required local assets resolve from the owning shipped artifact. No browser Guidelines application or transfer-budget programme is implied.

NFR28: **[RETIRED 2026-10-09.]** A separate Guidelines viewer and its WCAG qualification are not documentation deliverables. Documents use accessible text structure and alternative text for any retained figures.

NFR29: All consumer documentation is available offline from the installed artifact and performs no network fetch to render.

NFR30: Knowledge-base serialization is deterministic and byte-stable for an unchanged authored input set.

NFR31: Existing MCP transport SLOs remain system-level constraints; Epic 7 documentation stories do not own a new performance-probe campaign.

NFR32: Every baseline knowledge-base read returns exactly one text content part; machine-readable results use the versioned JSON text envelope and explanatory results use Markdown; domain failures are successful results with `isError: true`.

NFR33: Documentation labels capability and support claims from current manifests, contracts, and already-existing evidence. Unknown or unmeasured behavior is stated as such; documentation stories do not create host probes.

NFR34: Diagnostic codes are stable and are the documentation's join key; display text may be localized, but a code is never renamed or re-used across catalogue versions without a version bump.

NFR35: Documentation identifies the package names and versions it was reviewed against when that data already exists. It does not implement release-cohort runtime behavior.

NFR36: No consumer documentation references a planning artifact, story file, implementation artifact, or spec companion as a consumer-facing source.


#### Publication, Delivery and Figure Scope (corrected 2026-10-09)

NFR37: Published prose uses concise language, useful headings, summaries, tables, and diagrams where they help the reader. Technical and editorial review replace a mandatory readability-scoring subsystem.

NFR38: Figures are optional. Any retained figure carries a caption and alternative text and resolves from the owning artifact; no capture script, real-host capture run, or screenshot freshness gate is required.

NFR39: The repository's default branch carries zero open dependency advisories, and no merge reintroduces an advisory that the default branch has already closed - including an advisory closed by removing a package from the dependency graph entirely.

NFR40: No release step reports success while publishing nothing: a dry-run mode is permitted only when it is the explicitly requested mode of the run, and a tagged release in which any publication step ran in dry-run fails. (**[WITHDRAWN 2026-10-11 — development-only scope change, user Jazz.]** Release-workflow publication is out of this development task; owner Story 8.5 is retired with no replacement. The existing workflow guard is left untouched.)

#### Commercial Library Scope (added 2026-10-05, product-model course correction)

NFR41: The gate required by FR99 is an **equality**, not a denylist: the permitted designer-to-HexaSync edge set is asserted as an exact set so that both a new edge and the silent disappearance of an argued one fail, in the style of the existing assertions at `test/workflowPackageRelease.atdd.spec.ts:202-232` and `:249-280`, whose `offenders`-array form it reuses. Runtime, security, capacity, behavioral and boundary equalities remain unchanged. The approved 2026-10-07 package/bundle governance correction supersedes artifact byte caps and byte growth ratchets with package ownership, physical resolution, production closure and real shipped-consumer qualification; it does not waive this edge-set equality.

NFR42: Each per-framework consumer entry's actual installed and emitted dependency closure is measured and recorded; unrequested framework runtime reachability fails naming the entry, owner and resolved path. The recorded `2.26 MiB` barrel and `271 KB` subpath figures at `packages/workflow-designer-playground/src/profileFolderSession.ts:4-12` remain historical evidence of unwanted reachability, not a byte acceptance baseline or proof of deduplication.

NFR43: Every editing affordance added by Epic 9 is keyboard-operable and screen-reader-labelled to the standard already required of the playground, and no new affordance introduces a pointer-only path.

NFR44: Every design-tool edit is deterministic and replayable: the same sequence of authored edits produces the same profile bytes and the same `WorkflowDesign`, and undo followed by redo restores byte-identical state.

NFR45: **(Added 2026-10-05.)** The self-containment gate runs in CI on every change, beside the BMAD document boundary gate, and is two-sided in the style of `scripts/check-web-bundle.mjs`: an **absence** half for forbidden references and a **presence** half for required content, because an absence check passes trivially on an empty artifact. It reuses `scripts/lib/bmadDocumentBoundary.mjs`'s comment-stripping-with-string-literals-kept scanner rather than restating it, exports its scope predicate so its spec asserts the same predicate, reports what it measured per root so it can never silently measure nothing, and allowlists by exact repo-relative path with a recorded reason. **Every rule it adds is measured against the real corpus before admission** - the inherited "match on the tree, not on the word" constraint - and **no rule, exemption, cap, equality or ceiling in `bmadDocumentBoundary.mjs`, `check-web-bundle.mjs`, the ten asserted staging paths at `packages/workflow-designer-vscode/scripts/build.mjs:380-397`, or `test/workflowPackageRelease.atdd.spec.ts` is modified, widened or relaxed.**

NFR46: **(Added 2026-10-05.)** The shipped-path list is an **equality**, not a floor: the asserted VSIX staging paths and the published `files` allowlists are asserted as exact sets, so both an unaccounted addition and the silent disappearance of a required asset fail, naming the asset. (Measured: `packages/workflow-designer-vscode/scripts/build.mjs:380-397` asserts ten paths and omits `assets/intellisense/sample-workflow.schema.json`, which `packages/workflow-designer-intellisense/src/associationTable.ts:66` requires at install time and which ships today only because the copy loop at `:370-372` is recursive - exactly the silent-drop failure the docblock at `:388-390` describes. The same docblock says "four allowlisted entries" while `files` now has six.)

NFR47: **(Added 2026-10-05, `licensing-and-support-decision-2026-10-05.md`.)** A CI gate **fails** when any shipped artifact - a packed designer package tarball or the built designer VSIX - lacks its licence file, lacks its third-party notices, declares a `license` field naming a path not present inside that artifact, or carries notices that do not account for every package the shipped-set derivation reports; it names the artifact and the missing item in every case. Because `package.json:files` survives the VSIX manifest rewrite and `vsce` honours it (`packages/workflow-designer-vscode/scripts/build.mjs:374-378`), both the `files` array **and** the staging copy loop at `:370` must list the licence and the notices, and the asserted-paths list at `:380-397` gains an entry for each - content in only one of the two is dropped **silently**. **Every rule, exemption, cap, equality or ceiling in NFR45, NFR46, `bmadDocumentBoundary.mjs`, `check-web-bundle.mjs`, the asserted staging paths or `test/workflowPackageRelease.atdd.spec.ts` is added to, never modified, widened or relaxed.**

NFR48: **(Added 2026-10-09.)** JavaScript syntax and browser runtime compatibility are independent release contracts. The root extension browser entry, root Webview, dedicated Workflow Designer browser entry, and dedicated playground app all build against one shared `chrome102` floor. Every emitted browser output enables an esbuild metafile and passes one shared fail-closed scan of its complete transitive input closure for APIs unavailable at that floor. Exact findings fail with output, API, landing Chrome version, input file, and line; ambiguous ordinary method names remain visible review advisories. A target increase requires a reviewed compatibility decision and cannot be used solely to make a violation pass.


### Additional Requirements

- Extend the approved recursive-workflow architecture; do not restore the superseded neutral-graph or relationship-transformer boundary.
- Keep `WorkflowDefinition`, `WorkflowDesign`, and `DesignerProfile` as separately versioned state contracts.
- Add `workflow-designer-profile` as the sole parse/migrate/validate/normalize owner and preserve each rule's source declaration index in `CompiledProfileInput`. (**CORRECTED 2026-10-05:** was `hexasync-workflow-profile`; no such package exists at HEAD - the designer's profile owner is `packages/workflow-designer-profile`.)
- Expose one public core `compile({ profile, workflow, design, registrations })` contract returning immutable scene plus complete ordered diagnostics.
- Construct one frozen versioned RuleInputSnapshot in core through guarded own-data descriptors; shells only transport it.
- Use rule priority first; at equal priority use defined matcher specificity, declaration index, then stable rule ID.
- Add public versioned ContentContext and ContentResolution contracts with identical adapter projection and lifecycle.
- Add `ProfileWorkspaceStore` separately from `DesignStore` and define `WorkspaceSnapshot` revision/file-hash CAS.
- Add the TopicDocument IR and require every docs surface to render it rather than independently sourcing defaults/examples.
- Add public MCP schemas covering the `bwd_*` catalog, request/result envelopes, resource URI/MIME rules, capabilities, lifecycle, and error mapping.
- [SUPERSEDED 2026-10-05] Add public HostRegistration with host/route identity, capability/protocol version, duplicate policy, activation handshake, lookup, disposal, and diagnostic behavior.

  **SUPERSEDED 2026-10-05:** Graded `[PLANNED — Epic 5, DEFERRED]`. A repo-wide search for `HostRegistration` and for the adoption state machine returns no hits, and Epic 5 is deferred, so nothing here is adopted. Aligned with AD-29 and AD-30 in the 2026-09-25 architecture spine.
- Cross-extension VS Code discovery uses `extensions.getExtension(id).activate()` and its exported API.
- [SUPERSEDED 2026-10-05] Add the repository-neutral adoption record/state machine and aggregate release gate.

  **SUPERSEDED 2026-10-05:** Graded `[PLANNED — Epic 5, DEFERRED]`, identically to the `HostRegistration` bullet above. No adoption record, state machine or evidence store exists at HEAD `033e426`, and AD-30 moved to `[PLANNED — Epic 5, DEFERRED]` in the same pass. Note also that AD-30's completion rule no longer requires a CAP-11 adoption record: CAP-11 is **withdrawn**, so the aggregate gate consumes `workflows-automation` flow-preview and connector-preview records only.
- Add the versioned diagnostic catalog and forbid adapters from rewriting compiler records.
- Extend the existing `packages/workflow-designer-playground`; do not create a parallel app/package. (**CORRECTED 2026-10-05:** this bullet named `packages/hexasync-workflow-playground`, which is **not a designer unit** - it is `origin/main`'s separately published pre-designer product, restored byte-identical by `c30edff` to undo exactly this confusion. Following the original wording would re-break a published package. The five `packages/hexasync-workflow-{vue,react,vanilla,playground,profile-flow}` packages are all `origin/main`'s and all out of scope for the designer.)
- Introduce JSONata declaration validation in profile and keep its unexported Node evaluator/runtime dependency in core; Vite belongs only in playground/VSIX build, MCP SDK only in MCP, and YAML parsing in profile. (**CORRECTED 2026-10-05:** read "esbuild" for "Vite". The repo has no `vite` dependency in any workspace manifest and no `vite.config.*`; the playground/VSIX build uses esbuild `0.28.1`.)
- Publish and verify one release BOM spanning profile, compiler, core, renderers, docs, MCP, playground, extension, protocols, and fixture corpus.
- Implement the extension-to-playground readiness, one-time token, forwarding, reconnect, and process-tree shutdown protocol.
- Developer CI preserves ordinary compile/unit/type, all twenty-one capacity boundaries, JSONata security, artifact/package-content, ownership, licence, archive-integrity and clean packed/extracted consumer checks, plus one functional smoke using one already-installed VS Code executable and one Chromium/Playwright functional browser pass. External testers own performance, real-environment, compatibility and cross-platform qualification; it does not block developer build completion.
- Arbitrary SVG/custom-shape authoring, bagua geometry, cloud sharing, collaborative editing, Streamable HTTP MCP, and production workflow execution remain deferred.

### UX Design Requirements

UX-DR1: The light canvas uses a subtle dotted `#f7f8fb` background with `#d9dde7` dots, white nodes, `#d9dee8` borders, restrained shadow, and approximately 12px node radius.

UX-DR2: The dark canvas uses `#0b1020` background, `#25304a` dots, `#1b2333` nodes, `#334155` borders, `#e5e7eb` titles, `#94a3b8` secondary text, and `#536078` connections.

UX-DR3 [SUPERSEDED 2026-10-05]: Default rectangle nodes are approximately `260x76` with 16px horizontal padding, 12px content gaps, and a 40px pastel leading-icon well; compact/shape-safe variants preserve readable content areas.

**SUPERSEDED 2026-10-05:** The measurements are false. No `DEFAULT_NODE_SIZE` or `defaultNodeSize` exists anywhere in the repo, and `260x76` appears only inside ATDD fixtures (authored profiles that happen to choose those values), never as a product default; the 16px padding, 12px content gap and 40px pastel leading-icon well do not exist in code at all. The shipped defaults are `{ width: 180, height: 88 }` in `packages/workflow-designer-playground/src/index.ts` and `{ mode: 'fixed', width: 240, height: 96 }` in `packages/workflow-designer-docs/src/topicRecords.ts` — that is, node size is profile-authored per shape, not a designer constant. Surviving intent, still required: compact and shape-safe variants preserve readable content areas.

UX-DR4: Semantic node regions include shell, leading icons, eyebrow, title, description/content, trailing icons, badges, ports, resize handles, and diagnostic badge.

UX-DR5: Cobalt selection/focus and amber warning/conflict remain distinct and accessible; focus has a visible non-color-only affordance.

UX-DR6: Ordinary routes are visually quiet; conditional routes have readable textual labels; crossings cannot be mistaken for joins; missing targets end in a diagnostic marker.

UX-DR7: Edge labels render as bordered pills near the first route bend and add-node controls remain interaction affordances rather than exported workflow nodes.

UX-DR8: Every built-in shape uses the same SVG geometry and content-safe-area contract across Vue, React, and vanilla.

UX-DR9 [SUPERSEDED 2026-10-05]: The playground exposes synchronized renderer tabs and a side-by-side parity mode without losing profile, workflow, selection, or diagnostics state.

**SUPERSEDED 2026-10-05:** Re-scoped from the app to the library. Synchronized renderer modes and the side-by-side parity view are real and tested in the `@beehexa/workflow-designer-playground` **library**; the shipped playground app (`packages/workflow-designer-vscode/src/playgroundApp/index.ts`) is vanilla-only by design. Of the published designer packages it imports only `@beehexa/workflow-designer-core` and `-vanilla` under an in-file framework ban — three import groups in total, the third being the extension-local `../profileFolderMembers.js` — and it exposes neither renderer tabs nor parity. This also resolves the UX-DR9 ↔ FR15/FR16 contradiction. Governing decision: `planning-artifacts/playground-renderer-scope-decision-2026-10-05.md` (accepted 2026-10-05, Option A).

UX-DR10 [SUPERSEDED 2026-10-05]: Theme, Shape, Node Rule, Connectivity, Content Preview, Storage, Diagnostics, Import/Export, and Guidelines studios expose the resolved result and relevant trace rather than only raw configuration fields.

**SUPERSEDED 2026-10-05:** Re-scoped from the app to the library. The studios are real: the eleven `PlaygroundWorkspaceDestinationId` destinations (`workbench`, `workflow-composer`, `theme-studio`, `shape-studio`, `node-rule-studio`, `connectivity-studio`, `content-preview`, `import-export`, `storage`, `diagnostics`, `guidelines`) ship and are tested in `packages/workflow-designer-playground/src/playgroundWorkspace.ts` — in the `@beehexa/workflow-designer-playground` **library**, not in the shipped vanilla-only playground app. Governing decision: `planning-artifacts/playground-renderer-scope-decision-2026-10-05.md` (accepted 2026-10-05, Option A).

UX-DR11: Rule and connectivity conflicts appear on the affected node/edge and in a diagnostics drawer while preserving deterministic rendering.

UX-DR12: Folder mode visibly distinguishes read-only, dirty, externally changed, conflict, staging, and saved states and requires confirmation before destructive write access.

UX-DR13: The canvas fills its container, toolbars collapse before content, and small surfaces may navigate nested workflows rather than showing all groups simultaneously.

UX-DR14: Every node and route is keyboard reachable; focus order follows workflow reading order with a documented cycle fallback; zoom/pan have keyboard alternatives.

UX-DR15: Motion respects reduced-motion preferences; branch semantics and diagnostics never rely on color alone; custom content inherits required focus and contrast states.

UX-DR16: Empty workflow, missing identity, missing route, ambiguous syntax, reflection failure, invalid profile, wrong-version import, stale topology, missing registry, and rule timeout states preserve the safest valid view and expose actionable diagnostics.

UX-DR17 [SUPERSEDED 2026-10-05]: No host business-action affordance appears unless the corresponding HostRegistration capability is available.

**SUPERSEDED 2026-10-05:** Deferred to Epic 5. A repo-wide search for `HostRegistration` and for the adoption state machine returns no hits, and Epic 5 is deferred, so this requirement names a contract that does not exist. Note the UX contract's own framing is accurate and shipped — "a node should not display an edit affordance that has no registered host action" (`ux-designs/ux-workflow-designer-2026-09-18/DESIGN.md`, Selection and host actions), because registered host *callbacks* (`onNodeClick`, `onEdgeClick`, `onNodeDoubleClick`, `onNodeResize`, `onNodeDrag`) do exist and ship. It is UX-DR17's restatement in terms of `HostRegistration` that overstates. Carried with Epic 5.

UX-DR18: Full-content overrides replace node interior only; the designer retains shell geometry, ports, focus, selection, accessibility, diagnostics, and resizing.

UX-DR19: Import previews migration and diagnostics before replacement; export distinguishes profile-only, samples-only, and complete bundle and warns about likely secrets.

UX-DR20: Guidelines and MCP explanations use identical field meaning, defaults, examples, diagnostic links, and topic versions even when their presentation differs.

#### Documentation Scope (added 2026-10-05, consumer documentation and MCP knowledge base)

The requirements below are the documentation-scope additions allocated to Epic 6 "Workflow Designer Consumer Documentation & Adoption" and Epic 7 "Workflow Designer MCP Documentation Delivery".

UX-DR21: The document manifest and `bwd://index` provide a readable table of contents for the consumer documentation. No separate Guidelines UI is required.

UX-DR22: Every chapter states who it is for, what the reader must already have, and what they will be able to do afterwards.

UX-DR23: A capability the current implementation does not provide is stated explicitly with its reason and available alternative; the documentation story does not implement it.

UX-DR24: Every diagnostic code in the diagnostics reference is an addressable anchor, and the troubleshooting document is reachable from that code.

UX-DR25: A glossary term links to its definition on first use in each document where that is practical for the delivery format.

UX-DR26: Every code block identifies the package it imports from and is complete enough to understand or copy against the documented public contract.

UX-DR27: Vocabulary tables are grouped by key prefix and include value types and closed-list counts.

UX-DR28: Each troubleshooting entry follows the fixed shape: symptom, cause, what to change, and related documentation topic.

UX-DR29: The documentation index surfaces the consumer documents and their stable locators; it is not an evidence-audit UI.

UX-DR30: The MCP index is the single entry point: one read yields the complete addressable documentation surface, with no instruction to fetch an unlisted URI.

UX-DR31: The platform-support matrix clearly distinguishes measured, unmeasured, and unavailable combinations using current data; documentation work does not create probe evidence.

UX-DR32: The type-resolution chain is presented as a numbered walkthrough with one worked example.

UX-DR33: Node anatomy is presented once and reused by the styling and override documents.


#### Publication and Delivery Scope (corrected 2026-10-09)

UX-DR34: Every chapter opens with a concise outcome and a prioritised summary before detailed prose.

UX-DR35: Any retained screenshot or figure includes a caption and alternative text. Screenshots are optional and do not require capture infrastructure.

UX-DR36: The table of contents carries one labelled reading path for a reader who does not write code.

#### Commercial Library Scope (added 2026-10-05, product-model course correction)

UX-DR37: Every one of the eleven studio destinations presents either its editors or an explicit, labelled statement that it is not yet implemented. A destination that is a navigation label over an empty region is not acceptable. (Measured: the eleven ids are at `packages/workflow-designer-playground/src/playgroundWorkspace.ts:38-51`, the nav buttons are built at `:170-176`, the canvas region at `:198-204` contains one empty section, and `render()` at `:246-262` only sets ARIA attributes - no renderer is mounted anywhere in the file.)

UX-DR38: Export and import are presented as a first-class destination affordance with a visible button and a stated result - which files are produced, under which names - rather than as a command a user must know the name of.

UX-DR39: A read-only surface says so where the user reaches for the affordance, not by throwing. (Measured: `packages/workflow-designer-vscode/src/playgroundApp/index.ts:93-95` throws `'This playground surface is read-only.'` from the `relayout`, `focus` and `navigate` entries wired at `:111-113`.)

UX-DR40: Documentation states the current measured and unmeasured client/platform combinations before giving installation instructions. It does not change registration behavior or require new probes.


### FR Coverage Map

FR1: Epic 1 - Create, edit, validate, import, and export the versioned Designer Profile.
FR2: Epic 1 - Serialize and import canonical portable YAML.
FR3: Epic 1 - Preview atomic parse, migration, and validation before activation.
FR4: Epic 1 - Define built-in and inherited custom themes.
FR5: Epic 1 - Configure the full semantic visual token surface.
FR6: Epic 1 - Use the shared built-in shape catalog.
FR7: Epic 1 - Configure fixed and resizable node dimensions.
FR8: Epic 1 - Classify steps with simple declared-field rules.
FR9: Epic 1 - Classify dynamic steps with bounded JSONata.
FR10: Epic 1 - Trace deterministic multi-match resolution and fallback.
FR11: Epic 1 - Define endpoint-aware connectivity appearance.
FR12: Epic 1 - Preserve one resolved connection color across all parts.
FR13: Epic 1 - Register equivalent Vue, React, and vanilla custom content.
FR14: Epic 1 - Resolve content by the documented precedence and slot model.
FR15: Epic 2 - Render shared state through Vue, React, and vanilla modes. (**CORRECTED 2026-10-05:** in the `@beehexa/workflow-designer-playground` library; the shipped playground app is vanilla-only - see the supersession note on FR15.)
FR16: Epic 2 - Compare synchronized renderers side by side. (**CORRECTED 2026-10-05:** in the `@beehexa/workflow-designer-playground` library - see the supersession note on FR16.)
FR17: Epic 2 - Compose workflows and subworkflows without production execution.
FR18: Epic 2 - Use the complete set of playground studios.
FR19: Epic 2 - Undo, redo, inspect traces, and replace profiles atomically.
FR20: Epic 2 - Persist local state in IndexedDB.
FR21: Epic 2 - Open permissioned folders through browser or VS Code adapters.
FR22: Epic 2 - Detect stale snapshots and publish folder changes atomically.
FR23: Epic 3 - Learn every supported workflow-designer capability through Guidelines.
FR24: Epic 3 - Use the dedicated MCP tools and resources.
FR25: Epic 3 - Generate or install compatible MCP client registration.
FR26: Epic 4 - Start, stop, and open the synchronized playground from VS Code.
FR27: Epic 4 - Manage MCP Knowledge Base, Guidelines, diagnostics, and version status in the extension.
FR28: Epic 4 - Run one fixed released playground/MCP/Guidelines/IntelliSense cohort.
FR38: Epic 4 - Install and verify the Workflow Designer IntelliSense Pack.
FR39: Epic 4 - Install and verify the Workflow Designer MCP Knowledge Base.
FR40: Epic 4 - Keep the local authoring playground synchronized with workspace and AI-assisted edits.
FR41: Epic 5 - Gate real workflow editing through host capabilities and host-owned write-back. (**CORRECTED 2026-10-05:** read **Epic 5 Story 5.1 (contract) + Epic 9 FR100 and FR104**. The "mandatory consumer host adoption" framing is `[SUPERSEDED 2026-10-05]`; the playground is now the design tool.)
FR29: Epic 5 - Activate workflow surfaces through explicit HostRegistration. (**CORRECTED 2026-10-05:** read "publish the integration contract a consumer adapts to"; Story 5.1 **kept and reframed**, documented by Epic 9 Story 9.16.)
FR30: ~~Epic 5~~ **no owner - `[SUPERSEDED 2026-10-05]`** - a named consumer's migration is that consumer's work. Residue: FR87 / Epic 8 Story 8.7.
FR31: ~~Epic 5~~ **no owner - `[SUPERSEDED 2026-10-05]`** - same ground as FR30. Residue: reframed FR29 / Epic 5 Story 5.1.
FR32: Epic 5 - Keep dashboard-v2 and control-center outside the first adoption gate unless separately approved. (**CORRECTED 2026-10-05; renumbered 2026-10-09:** adoption-gate half Epic 5 (Stories 5.5, 5.6); **enforcement half Epic 8 Story 8.13**.) The adoption-gate half is void and needs no owner; the enforcement half remains Epic 8 Story 8.13.
FR33: ~~Epic 5~~ **no owner - `[SUPERSEDED 2026-10-05]`** - the aggregate adoption gate is withdrawn as unsellable in principle. Replaced as the release condition by `SPEC.md`'s governing Success signal, measured by Epic 9 / FR98-FR119.
FR34: Epic 1 - Emit one versioned diagnostic contract across the design system.
FR35: Epic 4 - Publish and consume one release BOM and parity-corpus hash.
FR36: Epic 1 - Ship the reference-aligned light theme and authored dark theme.
FR37: Epic 2 - Detect likely secrets before complete-bundle export.
FR42: Epic 6 - Publish one versioned fourteen-chapter consumer Guidelines manifest.
FR43: Epic 6 - Review documentation claims against current public contracts and implemented behavior.
FR44: Epic 6 - State the product boundary, the three separate state contracts, and the exclusions.
FR45: Epic 6 - Take a reader from zero to one rendered workflow with executable code blocks.
FR46: Epic 6 - Ship a purpose, exports, peers, and graph-position README per shipped package.
FR47: Epic 6 - Declare per package whether it is a consumer entrypoint, extension point, or internal.
FR48: Epic 6 - Define the twenty-four core vocabulary terms against their code identifiers.
FR49: Epic 6 - Document only the install routes the release supports and name the unsupported ones.
FR50: Epic 6 - State the measured hard prerequisites for the extension and IntelliSense Pack.
FR51: Epic 6 - Publish an evidence-cited capability-by-host support matrix.
FR52: Epic 6 - Report the product version as the cohort BOM hash plus a component table.
FR53: Epic 6 - Enumerate the eleven top-level profile members and the nine schema definitions.
FR54: Epic 6 - Document the two theme mechanisms separately and say which reaches the renderer.
FR55: Epic 6 - Document single-parent acyclic theme inheritance and its rejection conditions.
FR56: Epic 6 - Publish the normative five-step type-resolution and connectivity selection chain.
FR57: Epic 6 - State that v1 has no node-type or edge-type enum and which keys are consumed.
FR58: Epic 6 - Document the ten shape geometries, sizing modes, and dimension bounds.
FR59: Epic 6 - Document the five closed connectivity appearance vocabularies verbatim.
FR60: Epic 6 - Document canvas carriage as uninterpreted JSON and the two layout directions.
FR61: Epic 6 - Document content precedence and the eight content slots in draw order.
FR62: Epic 6 - State which overrides exist and that per-node profile style override does not.
FR63: Epic 6 - Document the trust boundary and denials for registered custom content.
FR64: Epic 6 - Provide a runnable Vue mount example with exact peer ranges and hooks.
FR65: Epic 6 - Provide the equivalent runnable React mount example.
FR66: Epic 6 - Provide the equivalent vanilla example plus the cross-framework parity table.
FR67: Epic 6 - Document playground lifecycle, forwarding, and app-versus-library capabilities.
FR68: Epic 6 - Document the on-disk profile folder layout and its unparsed path shapes.
FR69: Epic 6 - Enumerate the thirteen contributed commands and the contributed providers.
FR70: Epic 6 - Document the two emitted schemas, their globs, merge, and family coverage.
FR71: Epic 6 - State the per-family IntelliSense behavior and why unassociated files are silent.
FR72: Epic 7 - Make the Knowledge Base self-describing from one index read.
FR73: Epic 7 - Address every knowledge-base unit as its own document under a closed link gate.
FR74: Epic 7 - Serialize the authored knowledge bundle deterministically.
FR75: Epic 7 - Enumerate the current resource, tool, prompt, example, and protocol surface.
FR76: Epic 7 - Document the thirteen ordered Doctor checks and their result meanings from current source.
FR77: Epic 7 - Publish the current MCP client matrix without creating new probes.
FR78: ~~Epic 8~~ Epic 9 Story 9.17 - Report the real release cohort from the MCP runtime. (Moved 2026-10-11 from retired Story 8.5.)
FR79: Epic 6 - Publish the generated authoring-vocabulary and diagnostics references.
FR80: Epic 6 - Build a code-, topic-, and symptom-navigable troubleshooting chapter.
FR81: Epic 6 Story 6.25 - Index every consumer document with an artifact-local locator or stable MCP URI.
FR82: Epic 6 - Name affected topics and chapters, or a no-impact reason, per surface change.

**(CORRECTED 2026-10-05: the map stopped at FR82 while the inventory ran to FR97. The fifteen rows below
close it, so the map is again the complete forward index it is meant to be. Allocation is the one stated at
the head of the FR83-FR97 block: FR83-FR92 to Epic 8, FR93-FR96 to Epic 6, FR97 to Epic 1.)**

FR83: Epic 8 - Produce a tarball containing built code by every packing route.
FR84: ~~Epic 8 - Land the `workflow-designer-*` family on the default branch.~~ **[WITHDRAWN 2026-10-11]** Story 8.4 retired; no owner.
FR85: ~~Epic 8 - Stamp the version from the tag, publish for real,~~ **[publication half WITHDRAWN 2026-10-11]** Epic 9 Story 9.17 - identify the cohort by `bomHash` and state the packed version contract.
FR86: Epic 8 - Install and launch the MCP server from the locally packed tarball with no checkout, and register it per client (registry `npx` withdrawn 2026-10-11).
FR87: Epic 8 - Add the renderers to an unrelated Vue app and an unrelated React app from locally packed tarballs (scope 2026-10-11).
FR88: Epic 8 - Ship a README inside the artifact the consumer installs.
FR89: ~~Epic 8 - Retain the designer `.vsix` as its own artifact and attach it to the Release on its tag.~~ **[WITHDRAWN 2026-10-11]** Story 8.9 retired; no owner.
FR90: Epic 8 - Install and verify the extension into the host actually running, with one command.
FR91: ~~Epic 8 - List the designer extension on the VS Code Marketplace from a release-workflow step.~~ **[WITHDRAWN 2026-10-11]** Story 8.12 retired; no owner.
FR92: Epic 8 - Leave no designer coupling in another repository that this one has reverted.
FR93: Retired 2026-10-09 - mandatory real-host screenshot capture is not required.
FR94: Epic 6 - Use concise outcomes, summaries, and helpful diagrams under editorial review.
FR95: Epic 6 - Provide a named path a non-coding reader can follow through existing product surfaces.
FR96: Epic 6 - Publish the MCP install-and-configure walkthrough as documentation of current behavior.
FR97: Epic 1 - Make every admitted theme style region reach the renderers or be declared non-projecting (Stories 1.11-1.15).

**(Added 2026-10-05, product-model course correction. FR98-FR119 all go to Epic 9; the one shared row is
FR99, whose assertion lives beside the existing release-assertion suite.)**

FR98: Epic 9 - Make no `@beehexa/hexasync-*` package reachable from a consumer-installed main entry.
FR99: Epic 9 - Assert the HexaSync-free main entry in the build, beside the existing release assertions.
FR100: Epic 9 - Ship only the framework the consumer asked for, through per-framework subpaths.
FR101: Epic 9 - Mount a live renderer on the playground canvas.
FR102: Epic 9 - Author a workflow design in the playground - steps, connections, nesting, geometry, viewport.
FR103: Epic 9 - Author themes, tokens and style regions through real form controls.
FR104: Epic 9 - Author the shape catalogue, geometries and sizing through real form controls.
FR105: Epic 9 - Author node classification rules with a live resolution trace.
FR106: Epic 9 - Author connectivity rules through real form controls.
FR107: Epic 9 - Put every editor behind one transactional model with undo, redo and dirty state.
FR108: Epic 9 - Make the playground installable and runnable as an application by an external team.
FR109: Epic 9 - Open and save a profile folder from a plain Vite or webpack application.
FR110: Epic 9 - Parse every folder member with one YAML parser and diagnose every dropped member.
FR111: Epic 9 - Surface export and import in the design UI and produce the portable artifact.
FR112: Epic 9 - State what the portable artifact carries, and resolve the two-artifact problem.
FR113: Epic 9 - Ship one runnable, CI-executed mount example per framework.
FR114: Epic 9 - Ship a README in every consumer-facing package, naming the required stylesheet.
FR115: Epic 9 - Export and document a read-only designer facade factory.
FR116: Epic 9 - Decide the licence and make it reach the consumer inside every tarball.
FR117: Epic 9 - Publish a range-able external version contract, reconciled with FR52's `bomHash` rule.
FR118: Epic 9 - Enumerate the public API, its stability classes, and the deprecation policy.
FR119: Epic 9 - Publish the support boundary.

FR120: Epic 8 - Gate every shipped artifact against a reference that leaves it. (Added 2026-10-05.)
FR121: Epic 8 - Execute the isolation acceptance test on the built VSIX and the packed tarball. (Added 2026-10-05.)
FR122: Epic 7 - Serve every bundled knowledge-base document at the URI the index advertises. (Added 2026-10-05.)
FR123: Epic 7 - Keep machine-local paths out of shipped documents and index metadata.
FR124: Epic 9 Story 9.18 - Own client admission and support-policy behavior outside the documentation epic.
FR125: Epic 6 Story 6.5 - Document only install routes that resolve at the reviewed commit.
FR126: Retired from Epic 6 on 2026-10-09 - IntelliSense enrichment requires separate product approval.
FR127: Epic 7 Story 7.12 - Ship best practices and use cases as addressable documents.
FR128: Epic 7 Story 7.12 - Author self-contained examples against existing public contracts without building sample applications.
FR129: Epic 8 - Put consumer prose inside the VSIX and take out what a consumer cannot use. (Added 2026-10-05.)

FR130: Epic 9 Story 9.18 - Own additive client-support admission as product support-policy work.
FR131: Epic 9 - Generate THIRD-PARTY-NOTICES from the real shipped tree and ship it in every artifact. (Added 2026-10-05, licensing-and-support decision.)
FR132: Epic 9 - State the commercial/MIT scope boundary by path for all 34 packages. (Added 2026-10-05, licensing-and-support decision.)

## Epic List

### Epic 1: Create and Carry a Portable Workflow Design System

Users can define, validate, preview, import, and export one portable Designer Profile containing themes, shapes, sizing, classification rules, connectivity, custom content behavior, and deterministic diagnostics.

**FRs covered:** FR1-FR14, FR34, FR36, FR97 (added 2026-10-05), **NFR2, NFR3, NFR5, NFR6** (historical attribution), **NFR4, NFR7** (remaining work assigned 2026-10-06 to Stories 1.16-1.17; NFR4 release review also owned by 8.2)

> **[Historical NFR attribution 2026-10-06: existing completed stories were not reopened; this does not describe the epic's current status after new work was assigned.]** Four of the
> fourteen NFRs that traced forward to no story and no epic header are attributed here because the work that
> satisfies them is **demonstrably shipped in this epic's packages** and was verified in the code of record,
> `hexasync-templates-vscode-ext` @ `83d6627`, on 2026-10-06. This records accountability that already
> existed in code; it adds no work and reopens no story.
>
> - **NFR2** (host objects readonly, exact references reach trusted renderers and callbacks) - `-model`:
>   `src/nodeRenderContext.ts:45,80-86` freezes every projected context, route and diagnostic collection;
>   `src/nodeRendering.ts:7,14,212` selects trusted renderers by an **inert** discriminator; asserted by
>   `src/__tests__/workflowImmutability.atdd.spec.ts:102,171-180` (deep frozenness, host inputs never
>   mutated or aliased) and `src/__tests__/workflowInteractionContexts.atdd.spec.ts:463-475`, which uses
>   identity assertions that `sourceWorkflow`, `sourceStep`, `sourceRoute`, `designState`, `diagnostic` and
>   `nativeEvent` reach callbacks as the **exact** host references.
> - **NFR3** (portable YAML is inert) - `-profile`: `src/designerProfileYaml.ts:110-118` allows only the
>   seven YAML core tags; `:120-143` is the `FORBIDDEN_PORTABLE_FIELDS` set, covering callbacks, components,
>   css/rawCss, functions, host code, html/markup/rawHtml, modules, scripts and stylesheets; `:357-417`
>   traverses by property **descriptor** so a getter cannot execute during import. Asserted by
>   `src/__tests__/designerProfileYaml.atdd.spec.ts:46-68` and `:266-268`.
> - **NFR5** (`DesignerLimits/v1` enforced by all units) - `-profile`
>   `src/designerProfile.ts:26-49` is one frozen record carrying **every** ceiling the requirement names.
>   It is enforced rather than merely declared: `designerProfileYaml.ts:1106,1120-1127` (YAML bytes),
>   `:856` with `designerProfile.ts:395` (depth), `:732` (items), `designerTheme.ts:805` (themes),
>   `designerProfileSchema.ts:144-166,306` (shapes, rules, expression), `designerNodeRule.ts:435,560,571`
>   (expression, JSONata-rule count, total expression bytes), `profileCompiler.ts:789,929,1240,1590,3632`
>   (diagnostics cap, snapshot bytes). It binds across units: `-mcp` `src/index.ts:481-482` hard-throws if
>   `maxDiagnostics !== 4096`. Asserted by `-core` `src/__tests__/coreEntrypoint.atdd.spec.ts:1102-1115`.
> - **NFR6** (JSONata batch walls 250 ms / 1 s / 5 s with hard termination) - `-core`
>   `src/jsonataEvaluator.ts:90` is `DEADLINE_MS_BY_TIER = {T1: 250, T2: 1_000, T3: 5_000}`, typed into the
>   public surface at `:72`; `:339-360` reports a deadline breach as `terminated`/`reaped` and `:763`
>   terminates the worker. Asserted by
>   `src/__tests__/jsonataEvaluatorMessageContract.atdd.spec.ts:97,142,238-247,308-324` and
>   `evaluatorFinalizationRace.atdd.spec.ts`.
>
> **NFR4 and NFR7 were not attributed as completed in that historical pass.** Their measured gaps are
> retained below; current engineering ownership is Stories **1.16** and **1.17**, with NFR4's release-time
> advisory review in **8.2**. These are new work, not completed attribution.

**Implementation notes:**

- **[Reopened 2026-10-05 - Story 1.11 added.]** FR5 requires the node-region style surface to be configurable through approved style properties, and the 2026-10-05 audit measured that most regions are accepted and validated but never reach the renderers. Epic 1 is the only epic whose charter covers the profile contract and the shared projection that feeds the three adapters: Epic 6 is forbidden by its own implementation notes from adding product behavior, and Epic 8 is publication and delivery. So the fix belongs here, as Story 1.11, and Epic 1's `done` status is a tracking value reached before the gap was measured rather than a seal over it. The house precedent is Epic 7's note treating FR78 as a code fix inside a documentation epic; this is the same judgement applied to the epic that actually owns the contract.
- Establish the Designer Profile schema, compiler, diagnostic catalog, RuleInputSnapshot, isolated JSONata evaluator, shared geometry, and content registry.
- Deliver complete value without the playground or extension: a registered host can consume the compiled profile directly.
- Consolidate profile/compiler/core changes to avoid repeated churn in the same contracts.

### Epic 2: Design and Test Workflows Locally

Users can visually edit and test profiles, workflows, subworkflows, rules, themes, shapes, content, and connections across Vue, React, and vanilla renderers while persisting and exchanging work safely.

**FRs covered:** FR15-FR22, FR37, **NFR10, NFR11, NFR17** (historical attribution), **NFR8, NFR9** (remaining work assigned 2026-10-06 to Stories 2.11-2.12)

> **[Historical NFR attribution 2026-10-06: existing completed stories were not reopened; new residue reopens the epic.]** Verified in
> the code of record @ `83d6627` on 2026-10-06.
>
> - **NFR10** (complete-workspace compare-and-swap; no partial publication of a stale revision) -
>   `-playground` `src/atomicFolderWorkspaceSave.ts:118-140` snapshots `{revision, files}` over the **whole**
>   workspace with a monotonic `nextRevisionAfter`; `:168-177,440-464,488,621-638` carry the `staleDiagnostic`
>   and re-read the authoritative snapshot before and after commit, so a rebased baseline **fails closed**
>   rather than publishing; `:267` and `:1031` are the Node and browser session factories, with
>   stage-then-publish adapters in `profileFolderAtomicPublicationAdapters.ts`. Asserted by
>   `src/__tests__/atomicFolderWorkspaceSave.atdd.spec.ts`; consumed by `-vscode`
>   `src/profileCommands.ts:33-34,529-603`.
> - **NFR11** (no backend, cloud service, database server or production workflow runtime) - measured as a
>   **negative over the shipped dependency closure**: across all twelve designer packages the runtime
>   `dependencies` are only `jsonata@2.2.2`, `yaml`, `@modelcontextprotocol/sdk`, `smol-toml`, the renderer
>   peers and workspace siblings - no HTTP client, database driver or cloud SDK - and the closure is
>   enumerated by a gate, `scripts/check-shipped-deps.mjs` run as `yarn scan:shipped`
>   (`.github/workflows/security-scan.yml:283`). The only server anywhere is the extension's local loopback
>   bridge on `node:http` (`-vscode src/playgroundBridgeServer.node.ts`), which is NFR12's subject and is not
>   a backend service. NFR11 is **cross-cutting** and is recorded here, in the epic that built the local-first
>   storage and playground, rather than duplicated across four epics; the gate, not this epic, is what keeps
>   it true going forward.
> - **NFR17** (profile import, migration, apply and active-state replacement are atomic; failure preserves
>   the last valid view) - `-playground` `src/profileStudios.ts:376-383` with `:320-323` serialises every
>   transition through one `transitionQueue`, and a `failure()` returns diagnostics while leaving the
>   module-level `view` and `revision` **untouched**; `:362-374` assigns the new frozen `candidateView` only
>   after both a successful compile and a successful focus projection; `:429-460` `prepareSnapshotAdoption`
>   prepares the whole next view and returns a commit thunk, so adoption is a single assignment. Import and
>   migration paths: `src/localWorkspacePersistence.ts`, `src/profileSampleBundles.ts` with
>   `src/__tests__/profileSampleBundles.atdd.spec.ts`, and `-profile src/designerProfileYaml.ts:1258`, which
>   binds preview tokens to the issuing module.
>
> **NFR8 and NFR9 were not attributed as completed in that historical pass.** Their measured gaps are
> retained below; **2.11** and **2.12** reopen Epic 2 for that residue without reopening completed stories.

**Implementation notes:**

- Extend the existing `workflow-designer-playground` package. (**CORRECTED 2026-10-05:** was `hexasync-workflow-playground`, which is `origin/main`'s separately published package and not a designer unit; see the Structural Seed note.)
- [SUPERSEDED 2026-10-05] Include renderer parity, all required studios, workflow composition, IndexedDB, folder workspaces, stale-write protection, and secret-aware export.

  **SUPERSEDED 2026-10-05:** App-scoped as written. Renderer parity, the eleven studios/destinations and workflow composition are capabilities of the `@beehexa/workflow-designer-playground` **library**, not of the shipped vanilla-only playground app — the same re-scope FR15–FR18, UX-DR9 and UX-DR10 carry. IndexedDB, folder workspaces, stale-write protection and secret-aware export are unaffected. Epic 2 is implemented and shipped; this note records scope, not reopened work. Governing decision: `planning-artifacts/playground-renderer-scope-decision-2026-10-05.md` (accepted 2026-10-05, Option A).
- Depend only on Epic 1 and require no backend or production workflow runtime.

### Epic 3: Learn and Automate Through Guidelines and MCP

Developers and AI clients can discover capabilities, validate profiles, trace rules and connections, inspect diagnostics, generate deterministic examples, and obtain canonical guidance.

**FRs covered:** FR23-FR25, **NFR19** (historical attribution below; missing per-change CI enforcement assigned to Story 3.6 on 2026-10-06)

> **[Historical NFR attribution 2026-10-06: existing completed stories were not reopened; Story 3.6 is new CI work.]** Verified in the
> code of record @ `83d6627` on 2026-10-06.
>
> - **NFR19** (a public change names the affected canonical topics or records a reviewed no-impact reason;
>   Guidelines and MCP compare the same `TopicDocument` IR) - both halves are real. The declaration half:
>   `-docs src/validateDocumentationRelease.ts:72-98` requires a public change to declare `affectedTopicIds`
>   **xor** `docsNotAffected`, and a no-impact record is rejected unless it carries a non-blank `reason` and
>   a `reviewedBy`; the record is `-docs release/public-change-impact.json` and the gate is the
>   `docs:release:check` / `docs:release:write` pair at root `package.json:762-763`. The one-IR half:
>   `-docs src/compileTopicDocuments.ts` feeds `src/renderGuidelines.ts:1,17,37,101`, and `-mcp` consumes the
>   **identical** `canonicalTopicDocuments` export (`src/server.ts:42-46,106,186,407,660` and
>   `src/index.ts:14-18,503`), as does the extension's Guidelines webview
>   (`-vscode src/guidelinesView.ts:141`). Asserted by
>   `-docs src/__tests__/canonicalGuidelines.atdd.spec.ts:111,172-173,223` and
>   `-vscode src/__tests__/mcpGuidelines.atdd.spec.ts`.
> - **One caveat recorded with the attribution, not hidden by it:** `docs:release:check` is **not** a named
>   step in `.github/workflows/pr-checks.yml`. The enforcement lives in the package script and its spec, so
>   the rule is implemented and asserted but is not on every change's CI path. That is an implementation gap
> in a `done` epic, not an attribution question. It is now assigned to **Story 3.6**; historical
> verification is not a claim that per-change CI enforcement has shipped.

**Implementation notes:**

- Render Guidelines and MCP explanations from one TopicDocument source.
- Include text-compatible MCP tools/resources, migration dry-runs, client registration generation, and compatibility reporting.
- Depend on Epics 1-2; no editor extension is required.

### Epic 4: Run the Designer Through VS Code and Coder

Developers can install the dedicated Beehexa Workflow Designer extension, launch the synchronized local playground, work with local or remote profile folders, install the Workflow Designer IntelliSense Pack, install/register the Workflow Designer MCP Knowledge Base, diagnose the environment, and verify the released component cohort.

**FRs covered:** FR26-FR28, FR35, FR38-FR40, **NFR12, NFR20** (attributed 2026-10-06 as historical - see below)

> **[Historical NFR attribution 2026-10-06.]** Verified in the code of record @ `83d6627`.
> This attribution is not a current completion claim: Epic 4 and Stories 4.6/4.7 are in-progress
> after evidence reconciliation; the measured NFR12/NFR20 implementations are not rolled back.
>
> - **NFR12** (loopback-only bind, ephemeral port, one-time bootstrap token, Host/Origin validation, opaque
>   VS Code URI forwarding) - all five clauses are implemented in `-vscode`.
>   `src/playgroundBridgeServer.node.ts:633` binds `127.0.0.1` and port `0` - "never `0.0.0.0`, never `::`,
>   never a configured port" - and `src/playgroundBridgePolicy.ts:53` reads the bound authority back off the
>   socket rather than trusting a configured value. `playgroundBridgePolicy.ts:137,185` is one ordered gate,
>   Host then Origin then token/session, rejecting duplicate-header smuggling; `:104` compares the token in
>   constant time; `:246` carries the one-time token in the URI **fragment** only.
>   `src/playgroundLifecycle.ts:95,167-170` with `src/playgroundBridge.node.ts:427-430` builds the bootstrap
>   URI on the loopback base and passes it through `vscode.env.asExternalUri`, then treats the result as
>   **opaque** - never parsed, never compared back to loopback. Asserted by
>   `src/__tests__/playgroundWorkspaceChannel.atdd.spec.ts:235,269-288,584-601` (403 on a foreign Origin, a
>   bad Host and a pre-session request; the gate ordering; `HttpOnly` and `SameSite=Strict`).
> - **NFR20** (startup rejects an incompatible release cohort with a stable diagnostic rather than running on
>   duplicated or incompatible singletons) - `-vscode src/releaseCohort.ts:3-27,28-34,40-60` carries twelve
>   component keys, four protocol keys and the `bomHash` with a typed mismatch envelope;
>   `src/activation.ts:8-21,318-327,366-375` evaluates `ACTUAL_` against `EMBEDDED_` **eagerly** and routes
>   every command through one gate - cohort, then capability, then port presence - leaving only the status
>   command live on `'release-cohort-incompatible'`. The diagnostic is the stable code
>   `DESIGNER_RELEASE_COHORT_INCOMPATIBLE` in `src/contracts.ts`, glossed in
>   `-docs src/diagnosticGlossary.ts:54`. The packaging half is
>   `-vscode scripts/generate-release-cohort.mjs` (`cohort:write` / `cohort:check`), which emits each
>   package's `packageVersion.ts` read back through leaf export subpaths
>   (`src/actualReleaseCohort.ts:82`, `-intellisense src/index.ts:8`). Asserted by
>   `src/__tests__/releaseCohort.atdd.spec.ts`.

**Implementation notes:**

- Cover local, Remote-SSH/Coder desktop, code-server/browser clients, Windows, and Linux.
- Implement loopback serving, one-time bootstrap tokens, URI forwarding, lifecycle management, a fixed dependency cohort, release BOM, and version status.
- Ship three named intelligence surfaces from the same release cohort: Workflow Designer IntelliSense Pack, Workflow Designer MCP Knowledge Base, and Workflow Designer Guidelines.
- Keep the authoring playground synchronized with workspace-backed profile/theme/layout/template files and AI-assisted MCP edits without unsafe overwrites.
- Depend on Epics 1-3.

### Epic 5 (RETIRED 2026-10-05, one story kept and reframed): Publish the Integration Contract

**[RETIRED 2026-10-05]** as *"Adopt One Designer Across Existing Product Surfaces"*. The epic's goal was a
named internal product's migration, which the governing product model removes from this product's scope.
**Six of its seven stories are retired in place** (5.2-5.7); **Story 5.1 is kept and reframed** as the
public integration contract a consumer adapts to, and its ground changes from "a named host is waiting for
it" to "it is part of what a buyer purchases". Original goal statement preserved:

> ~~Users receive the same Designer Profile behavior and shared renderer in the first adopted `workflows-automation` preview surfaces, with flow preview and connector preview activated through explicit HostRegistration and legacy implementations removed only after evidence-backed acceptance.~~

**Governing goal (2026-10-05).** Any consumer — in any repository, on any framework — can activate the
designer on its own surfaces through one public, documented, versioned registration contract, with
capability-gated affordances and stable diagnostics, and this product's release does not depend on whether
any particular consumer does so.

**FRs covered:** FR29 (reframed). *(FR30, FR31, FR33 and FR41 are `[SUPERSEDED 2026-10-05]`; FR32's
enforcement half stays with Epic 8 Story 8.13.)*

**Implementation notes:**

- Introduce and enforce explicit HostRegistration. Publish it as the public, documented, versioned
  integration contract a consumer adapts to - Story 5.1, which is **kept, reframed and scheduled**.
- ~~Migrate the `workflows-automation` flow and connector preview surfaces.~~
- ~~Keep dashboard-v2 and control-center outside the first-release adoption gate unless a later approved course correction promotes them.~~
- ~~Complete candidate, integrated, default, accepted, and legacy-removed states for every mandatory `workflows-automation` adoption record.~~
- ~~Depend on Epics 1-4 and require no future epic to complete the adoption.~~
- Depend on Epics 1-4 as the contract's substrate. This epic's one live story does **not** depend on any
  consumer doing anything, and no consumer's state gates it.

> **[RETIRED 2026-10-06]** - the four struck bullets above. **Ground:** they are the pre-correction work
> list for this epic and each one states a consumer's migration, adoption state or legacy removal as this
> product's work, which the governing product model forbids. They survived the 2026-10-05 product-model
> correction only because that pass annotated the epic **heading** and the epic **goal** six lines above
> and did not reach the notes, so a reader taking "Implementation notes" as the work list got the retired
> plan verbatim - including `legacy-removed` as a completion state, the single defect Story 5.7's
> retirement was written to remove. Their text is preserved struck through, not deleted, and the stories
> that carried them are already `[RETIRED 2026-10-05]`: Stories 5.3 and 5.4 (migrate the surfaces), 5.5
> and 5.6 (the dashboard-v2/control-center carve-out), 5.2 and 5.7 (the adoption record and the aggregate
> gate). **Nothing live is removed:** the enforcement half of FR32 is not in this epic at all - it is Epic
> 8 Story 8.13 - and FR30, FR31, FR33 and FR41 are `[SUPERSEDED 2026-10-05]` with their grounds recorded.

### Epic 6: Workflow Designer Consumer Documentation & Adoption

A consumer can find accurate documents for the implemented library, playground, extension, and MCP server, follow the current public contracts, and retrieve the same documents through MCP.

**FRs covered:** FR42-FR71, FR79-FR82, FR94-FR96, FR125. FR93 and FR126 are retired from this epic by the 2026-10-09 course correction.

**Implementation notes:**

- Author the fourteen consumer subjects, package READMEs, generated references, glossary, troubleshooting content, non-coding path, and MCP setup walkthrough by reading current source, public APIs, schemas, manifests, and implemented behavior.
- Technical review establishes semantic accuracy. Existing parse, link, and type checks may be reused when they directly validate a document.
- Every completed document is included in the consumer index and made addressable through Epic 7's existing MCP knowledge surface.
- Do not build or rebuild product behavior, browser Guidelines, IntelliSense, host support, release status, registration, probes, capture infrastructure, or standalone sample applications to make documentation true.
- Story 6.27 and Story 6.28 are retired. Story 6.31 is merged into Story 6.5. Story 6.32 is retired from the documentation epic pending separate product approval.

### Epic 7: Workflow Designer MCP Documentation Delivery

An AI client reads `bwd://index`, discovers the complete documentation surface, and retrieves every advertised document through the existing MCP text/Markdown transport.

**FRs covered:** FR72-FR77, FR122-FR123, FR127-FR128, and the documentation portion of UX-DR40. FR78 is owned by Epic 8; FR124 and FR130 are owned by Story 9.18.

**Implementation notes:**

- Publish authored documents, stable IDs, minimal classification metadata, deterministic serialization, a closed URI graph, and the read-path wiring needed to return every indexed document.
- Source and technical review establish truth. Generation and parity checks establish delivery consistency only.
- Best practices, examples, and use cases are documents. Story 7.12 does not create a new product domain model or depend on Story 9.14.
- Story 7.1 moved to Epic 8 runtime/release scope. Story 7.5 is retired. Stories 7.8 and 7.11 document current support data without probes or registration changes.
- Confine production changes to the existing MCP document index/read path. No product, host, support-policy, probe/capture, publication, or sample-application expansion belongs to this epic.

### Epic 8: Publish, Deliver and Install the Workflow Designer

A consumer outside this repository can obtain the Workflow Designer - the MCP server through `npx`, the renderer packages through their package manager, and the extension from a Release asset or the Marketplace - and a team member can install it into the host they are running with one command.

**FRs covered:** FR83-FR92, FR32 (enforcement half), NFR39, NFR40, NFR48, FR120-FR121, FR129, NFR45-NFR46 (added 2026-10-05, shipped-artifact self-containment), NFR4 (release-time advisory review, Story 8.2)

> **DEVELOPMENT-ONLY SCOPE CHANGE 2026-10-11 (user Jazz; sprint-status action item
> `scope-change-2026-10-11-development-only`).** Deploy, publication (npm registry, VS Code Marketplace,
> GitHub Release), PR creation/merge, default-branch landing, code-owner/reviewer approval workflows and
> production rollout are removed from this development task. Stories **8.4**, **8.5**, **8.9** and
> **8.12** are `[RETIRED 2026-10-11]`, preserved below, never executable and never done. Stories **8.6**,
> **8.7**, **8.11** and **8.15** are reframed to consumer-local behavior with **locally packed artifacts**
> (`npm pack` tarballs, the locally built VSIX). Stories 8.8, 8.10, 8.13 and 8.14 are unchanged. The
> FR78/FR85 version-and-cohort residue of 8.5 moves to Story 9.17. Every sequencing note below that
> routes through 8.4 merge or 8.5/8.9/8.12 publication is historical; nothing waits on it.

**Implementation notes:**

- This epic exists because the audit found the entire npm/`npx` route - required by the owner, specified in `install-and-distribution-decision-2026-10-05.md` §5 Phases A-D and `release-and-delivery-method-2026-10-05.md` §5 - owned no story anywhere in this breakdown. Every other epic documents or uses the product; this one is the only epic that makes the product obtainable.
- **Nothing here is deferred.** Phases A-D are release-blocking. Where an earlier artifact grades a step "post-Phase-D", "not v1 work" or "deferred until after Phase D", that grading is retired by the owner's 2026-10-05 instruction and the step is a story in this epic. The **one** surviving deferral is the Open VSX listing (Story 8.12), and it is deferred on an off-repository human prerequisite - a separate namespace, a separate token, and a signed Eclipse Contributor Agreement - with a recorded revisit trigger, not on a release boundary. **(CORRECTED 2026-10-05: Open VSX is SETTLED, not merely deferred: it is not part of the HexaSync publishing method. The recorded revisit trigger stays, but it is not an open question and must not be re-asked of the owner. See `release-and-delivery-method-2026-10-05.md` §7.2.)**
- **[Current sequencing correction 2026-10-09.]** Story **8.2** owns candidate advisory remediation, default-branch advisory observation, and JSONata release review. Story **8.3** owns the shared Chrome 102 browser-artifact floor and emitted-closure API gate. Both precede **8.4** default-branch merge; **8.4** precedes **8.5** real publication. Packaging may begin earlier, but merge and publication cannot bypass either security prerequisite.
- Story **8.2** consumes Story **1.16**'s reviewed JSONata runtime/allowlist. Candidate proof runs before merge; only the post-merge default-branch observation can prove GitHub reports all six alerts closed. Publication remains blocked until both pass.
- **[Final commercial decision and executable sequencing — renumbered 2026-10-09.]** Story **9.15**'s artifact-local commercial licence/notices/source obligations must pass before **8.5** npm publication, **8.9** VSIX Release upload or **8.12** Marketplace publication. This is a dependency on engineering delivery, not another commercial approval. Story 9.15 is qualified against packed candidates before publication; it does not wait on Epic 8, so this introduces no cycle.
- Do not confuse the two extensions. `hexasync-templates` (repository root, `publisher: beehexa-corp`) is published and live on the Marketplace; `@beehexa/workflow-designer-vscode` is `"private": true` at `53bc0b2` **by decision** and must stay off npm. Private is correct and must not be "fixed"; the Marketplace listing is a different route and is required.
- Do not confuse the two package families. The five `@beehexa/hexasync-workflow-*` names are published at `2610.4.7` as a different, pre-designer product. No story here republishes, renames or deprecates them.
- Depend on Epics 1-4 as the artifacts being shipped. Epic 6 documents what exists at its reviewed commit and does not wait for publication work to make a statement true.
- The self-containment stories remain Epic 8 work because they qualify the artifact rather than author its content. Story 8.15 starts the packed MCP server, reads `bwd://index`, and reads every advertised document URI from a clean directory.
- Story 8.15 depends on Story 7.9's MCP document delivery and Story 7.10's machine-local-path cleanup. It does not depend on retired Story 6.32, documentation-only Stories 7.11 or 7.12, or standalone example applications.
- Neither Story 8.14 nor Story 8.11 weakens existing artifact boundaries. Documentation accuracy remains owned by technical review in Epic 6, not by expanding the clean-directory harness.
- **[Added 2026-10-06; SETTLED 2026-10-06.]** **The VSIX `README.md` and `CHANGELOG.md` have exactly one
  owner: Story 8.11.** Two stories previously claimed them - the Marketplace story's AC group 6 table
  required both files ADDED "to `files` **and** the staging loop", and the prose story stated as its own
  Given that the built VSIX "has 83 entries and zero `.md` files", so whichever ran second found its own
  Given already false and no reader could tell which story was accountable. The ownership is now settled
  on the requirement, not on convenience: **FR129** - *every artifact a consumer installs carries its own
  consumer-facing prose inside itself* - is the requirement that asks for those two files, and FR129's
  only owner in the FR Coverage Map is the prose story, now **Story 8.11**. Story 8.11 therefore performs
  the change: it writes both files, adds each to **both** `files` and the staging copy loop, gives each its
  own post-staging `access()` assertion, and gates the unpacked VSIX on them. **Story 8.12 (Marketplace)
  consumes the result and performs no file addition**; its table rows for `README.md` and `CHANGELOG.md`
  state what the *listing* requires of content Story 8.11 has already put in the artifact - the >4000-character
  listing-page bar and the `yymm.dd.count` CHANGELOG convention are 8.12's quality bar on 8.11's files.
  A **third** claimant was found in the same pass and narrowed the same way: Story **8.8**'s third AC group
  also added the extension README to both lists and gated the unpacked VSIX. 8.8 now writes the **file** -
  the twelfth of the twelve READMEs, to Story 6.6's content criteria - and leaves everything that goes
  *inside the VSIX* to 8.11. The settled chain is **8.8 writes the twelve READMEs -> 8.11 puts the
  extension's README and CHANGELOG into the VSIX, both inclusion lists, the post-staging assertions and the
  unpack gate -> 8.12 publishes the listing and verifies before it spends a tag.** All three links run
  backward. No criterion was deleted anywhere; two instructions became references, and every clause removed
  from 8.8 and 8.12 is present verbatim in 8.11.
- **[Corrected and renumbered 2026-10-09.]** Epic 8's cross-epic documentation dependency is narrow. Story 8.14
  consumes Story 6.25's consumer index and Story 7.10's machine-local-path cleanup. Story 8.15 consumes
  Story 7.9's MCP document-read outcome and Story 7.10's path cleanup, in addition to Stories 8.6,
  8.11, and 8.14. It does not execute every documentation example, enrich IntelliSense, change client
  support behavior, or build sample applications to validate prose.
- Story 6.5 owns truthful install prose at the reviewed commit; Epic 8 independently owns publication,
  registry, and clean-machine qualification. A missing route is documented as unavailable until Epic 8
  provides it, not implemented inside a documentation story.
- **[Added 2026-10-06.]** One benign cross-epic loop remains and is recorded so it is not rediscovered:
  Story **8.8**'s README content criteria cite **Epic 6 Story 6.6**, while this epic's preamble says Epic 6
  consumes Epic 8's outcomes. 6.6 need only be *written*, not shipped, for 8.8 to be checkable, so the loop
  blocks neither epic.

### Epic 9: Make the Designer a Product an External Team Can Buy, Design In, and Ship

An external team that has never heard of HexaSync installs the package and the playground, **designs** a
profile and a workflow design in a real design tool, copies the finished configuration into its own Vue,
React or vanilla application, and ships it - under a licence that reached it inside the tarball, against a
version it can write a dependency range against.

**FRs covered:** FR98-FR119, FR124, FR130, NFR41-NFR44, UX-DR37-UX-DR39, FR52 (reconciliation only, not re-owned), FR131-FR132, NFR47

**Implementation notes:**

- This epic exists because the 2026-10-05 product-model correction found that **the corpus planned a
  consumer-agnostic architecture and then built neither the design tool nor the commercial product**. Epic 8
  makes the designer *obtainable*; this epic makes it *usable by a buyer* and *sellable*. The retired Epic 5
  is what it replaces.
- **The largest piece of missing product is the design tool, and it is missing entirely, not partially.**
  The eleven studio destinations exist today as **navigation labels with no editors behind them**: the ids
  are at `packages/workflow-designer-playground/src/playgroundWorkspace.ts:38-51`, the buttons are built at
  `:170-176`, the canvas region at `:198-204` holds one empty section, `render()` at `:246-262` only sets
  ARIA attributes, and **no renderer is mounted anywhere in the file**. A grep for
  `createElement('input'|'select'|'textarea')` across the playground library and the shipped playground app
  returns **zero hits**. The shipped app is read-only by construction - it throws
  `'This playground surface is read-only.'` from `relayout`, `focus` and `navigate`
  (`packages/workflow-designer-vscode/src/playgroundApp/index.ts:93-95`, wired at `:111-113`) and its Save
  republishes byte-for-byte what it loaded (`:390-409`). Stories 9.4-9.10 are therefore **new product**, not
  polish, and are sized one developer each by capability.
- **Nothing here weakens an existing gate.** Story 9.2's assertion is additive to
  `test/workflowPackageRelease.atdd.spec.ts` and must not modify the renderer-dependency equality at
  `:147-201`, the layer-isolation assertion at `:202-232`, the designer/HexaSync disjointness assertion at
  `:249-280` or the `publishConfig` assertion at `:139-145`. The approved2026-10-07 artifact-policy correction supersedes only enumerated heuristic artifact byte caps/ratchets, never dependency equalities/filters or runtime/security/capacity limits. Story 9.17 must
  not relax FR52's rule that the documentation never reports a single version string.
- **The architecture spine already flags the defect this epic's first story fixes.** AD-18's *"Known
  deviations at `033e426`, needing an owner decision"* records that `workflow-designer-playground` declares
  a direct dependency on `@beehexa/hexasync-template-engine` so `-sources` does not in fact own every
  designer-to-HexaSync adapter edge, and that it needs *"either a move into `-sources` or an argued
  carve-out of its own"*. **Story 9.1 implements the chosen Designer-owned optional source adapter:**
  the main entry reaches no HexaSync package, and Designer-specific conversion moves out of the MIT
  engine. Its reverse engine-to-model edge is removed; 9.2 retains the exact assertion, expecting
  an empty reverse set after cutover. The prior "untouched and stays pinned" instruction is superseded.
- **The precedent for the barrel split is already in the code and already measured.**
  `packages/workflow-designer-playground/src/profileFolderSession.ts:4-12` records the same four factories
  costing `2.26 MiB` through the barrel and `271 KB` through the subpath, because the barrel re-exports
  `profileStudios.ts` and through it `vue`, `@vue-flow/core`, `react-dom` and `@xyflow/react`. The team
  already knows the fix; Story 9.3 generalises it.
- **Depends on Epics 1-4 for the product being made usable; Epic 8 delivers it to a buyer.** This is
  not a blanket requirement to complete Epic 8 before any Epic 9 story. In particular **9.15** proves
  the licence boundary on packed candidates (the former "before 8.5/8.9/8.12 distribute them" ordering
  is void: those stories are `[RETIRED 2026-10-11]`); **9.17** proves its range contract against
  locally packed manifests and absorbs 8.5's FR78/FR85 version-and-cohort residue. All 9.15-9.18 remain
  required. (**SCOPE 2026-10-11**, development-only scope change.)
- **[Added 2026-10-06, intra-epic dependency check.]** Every story in this epic was checked for a
  dependency on a later story in this epic. **9.1 then 9.2 is correct and not inverted** - 9.1 introduces
  the optional seam and 9.2 asserts it, so the gate follows the thing it gates. **9.4 correctly avoids a
  forward dependency** on the studio stories by requiring an explicit, labelled not-yet-implemented
  statement for any destination this epic has not yet given an editor. 9.10 consumes 9.5-9.9, all
  earlier; 9.13 consumes 9.4-9.10; 9.14 consumes 9.13; 9.18 cites 9.17 and 9.15. All backward and
  admissible. **One sequencing hazard is recorded rather than resolved: Stories 9.5 and 9.6 carry NFR44,
  and 9.5's third criterion requires that "undo followed by redo restores byte-identical state", but the
  **one shared** transactional model and undo stack are the deliverable of Story 9.10.** The reading that
  removes the hazard without weakening anything, and the one an implementer should take: **9.5-9.9 each
  own the transactional integrity of their own editor's edits, and 9.10 owns the single shared stack
  across all of them.** No criterion is dropped - 9.5's replay-and-undo equality still has to hold, and
  under this reading it holds against 9.5's own editor before 9.10 unifies the stacks. If the owner
  prefers the alternative, 9.10 moves before 9.5, which is a renumbering the 2026-10-06 verification pass
  is not authorised to perform.
- **[Corrected 2026-10-09.]** Story 9.18 owns client admission and measured-support policy, including
  FR124 and FR130. Story 7.11 only documents the current matrix and limitations; it does not change
  registration, engines, evidence rows, collectors, or policy. The published support statement and the
  MCP documentation must describe the same current state, but the documentation story is not a runtime
  implementation prerequisite. Story 8.11 still must not touch `LICENSE`, which remains Story 9.15's
  subject.

### Non-functional engineering residue - current executable owners and historical gap evidence

> **[Added 2026-10-06.]** Fourteen NFRs traced forward to no story and no epic header. **Ten are now
> attributed** to their previously completed implementations, with code evidence recorded in each
> epic's entry above: NFR2, NFR3, NFR5, NFR6 to Epic 1; NFR10, NFR11, NFR17 to Epic 2; NFR19 to
> Epic 3; NFR12, NFR20 to Epic 4. Every one of those ten was verified against the code of record,
> `hexasync-templates-vscode-ext` @ `83d6627`, on 2026-10-06, and each attribution is **historical** - it
> records accountability that already existed in code, adds no work, and reopens no story.
>
> **The four below were not attributed as complete in the historical pass, because each was only partly
> shipped.** The table preserves that measurement, not the current assignment. Approved 2026-10-06
> correction gives all residue executable owners without reduced scope: **NFR4 -> 1.16 (core/security
> engineering) and 8.2 (release/security owner); NFR7 -> 1.17 (core performance engineering/release QA);
> NFR8 -> 2.11 (renderer QA, feature owner, visual/accessibility reviewer); NFR9 -> 2.12
> (playground/storage engineering/browser QA).** Evidence and CI enforcement gate completion.
> Epics 1 and 2 have new work; no historical `done` story is reopened. Accepted AD-22's Node-only/
> fail-closed browser contract resolves runtime scope, without main-thread fallback or a new Web Worker.
>
> | NFR | What is shipped, measured @ `83d6627` | What is NOT shipped | Candidate home |
> |---|---|---|---|
> | **NFR4** - JSONata executes outside UI and extension-host event loops, no ambient capabilities, forced termination, 64 MiB cap, security-reviewed allowlist, release-time advisory review | Nearly all of it. `-core src/jsonataEvaluator.ts:90-97` is `EVALUATOR_LIMITS` with `memoryMiB: 64` split 48/16 old/young; `:659-674` runs a real `new Worker(...)` with `resourceLimits`; `:339-360,744,763` force `worker.terminate()` and report `terminated`/`reaped`; `:100-112` is the `SAFE_BUILT_INS` allowlist with no `$eval` and no host access, asserted fail-closed at `src/__tests__/dynamicStepClassification.atdd.spec.ts:245,325`; the 64 MiB limit is asserted at `src/__tests__/jsonataEvaluatorMessageContract.atdd.spec.ts:138-148,308-324` | **Two clauses.** (1) Off-loop execution exists **only** on the Node `worker_threads` path; in a browser or the web-extension host the evaluator returns `{reason: 'runtime-unavailable'}` (`jsonataEvaluator.ts:376`), so "outside the UI event loop" is satisfied by **refusal**, not by a Web Worker. Whether refusal satisfies the requirement is the owner's call, not a measurement. (2) "Release-time advisory review" has no JSONata-specific step. There **is** a real supply-chain gate - `.github/workflows/security-scan.yml:208-283`, Trivy HIGH/CRITICAL plus `yarn scan:shipped` via `scripts/check-shipped-deps.mjs:17` - but it is generic dependency scanning | **Epic 1** for clause 1; **Epic 8** for clause 2, which is a release-pipeline step |
> | **NFR7** - parent T1/T2/T3 operation, latency, long-task, memory, bundle and bounded-allocation release gates remain binding over the profile pipeline | Two of six. **Bounded allocation and operations**: `-core src/profileCompiler.ts:3039` `maxOperations: 250_000`, and `-profile src/designerProfile.ts:41-45` classification and connectivity operation and allocation caps. **Bundle**: `-vscode scripts/collect-evidence.mjs:97-203` enforces compressed and unpacked VSIX caps that **fail** the build, wired as `release:gate` at `.github/workflows/pr-checks.yml:315`. An activation budget spec exists at `-vscode src/__tests__/activationBudget.atdd.spec.ts` | **Latency, long-task and memory have no release gate over the profile pipeline.** Searched `longTask`, `long-task`, `p95`, `latencyBudget`, `requestIdleCallback` and memory-budget forms across `scripts/`, `tooling/`, `.github/workflows/` and all twelve designer packages: only the per-call compiler ceilings and the VSIX size cap are binding. The requirement says the parent's gates "remain binding"; three of them are not present at all | **Epic 1** for the pipeline ceilings; **Epic 8** if the missing half is framed as a CI gate |
> | **NFR8** - Vue, React and vanilla consume the same released scene/parity corpus and pass one fixed visual environment and a reviewed image-diff policy | The shared corpus half, in full. `-playground src/index.ts:1362` `comparePlaygroundParityCorpus` and `:1986` `REAL_WORKFLOW_FIXTURES` (deep-frozen), exercised against all three renderers at `src/__tests__/rendererParitySideBySide.atdd.spec.ts:284,565,768-776`, and release-pinned as a cohort component with its own hash at `-vscode scripts/generate-release-cohort.mjs:98-137` (`parityCorpus: sha256:…`) | **There is no visual testing of any kind.** No `playwright.config.*`, no Playwright `projects`, no `pixelmatch`, no `toMatchImageSnapshot`, no screenshot comparison, and no image-diff policy document in the repository. Parity is asserted **structurally**, over the scene and the DOM, never pixel-wise. "One fixed visual environment and reviewed image-diff policy" is unimplemented | **Epic 2**, which owns renderer parity. Note the interaction with **Story 6.27**, which requires every chapter describing something visible to show the real product |
> | **NFR9** - IndexedDB, canonical import/export and core playground behaviour support release-pinned Chromium, Firefox and WebKit; selected-directory mode is progressive enhancement only | The storage and progressive-enhancement halves. IndexedDB with its own diagnostic surface at `-model src/workflowDesignStores.ts:8,44,81-101`; progressive enhancement is genuinely feature-detected, not assumed - `-playground src/localWorkspacePersistence.ts:372` probes `FileSystemHandle`, `FileSystemFileHandle` and `FileSystemDirectoryHandle`, and `src/profileFolderAdapters.ts:426-443,486` falls back when `showDirectoryPicker` is absent | **Firefox and WebKit are never executed anywhere.** The only browser automation is Chromium: `-vscode scripts/verify-vscode-web.mjs:23` defaults to `'chromium'` and `scripts/verify-vscode-remote.mjs:32,298` imports `chromium` alone. Searched `webkit`, `firefox` and `chromium` across every script and workflow. The three-browser claim is **unverified**, not merely ungated | **Epic 2**. This is the one of the four where the shipped state and the written requirement differ on a claim a consumer could rely on, so it is the first an owner should look at |
>
> **One further gap, found while attributing and recorded here rather than silently absorbed into an
> attribution.** NFR19 **is** attributed to Epic 3 on strong evidence, but its gate - `docs:release:check`
> at root `package.json:762-763` - is **not** a named step in `.github/workflows/pr-checks.yml`. The rule is
> implemented and asserted by its own spec, but it is not on every change's CI path, so a public change can
> merge without the declaration being checked. It was an implementation gap in a previously `done` epic, not an
> attribution question. It is now **Story 3.6**, owned by docs engineering and CI maintenance, and remains
> open until the named per-change gate is executed.
>
> No requirement is accepted as narrower than written; historical measurements are retained without
> claiming that newly assigned work is already complete.

### Boundary residual enforcement and decision prerequisites (assigned 2026-10-06)

- **R2:** **9.1** implements the already-approved optional seam and **9.2** enforces its consumer-entry closure. No new architect choice or named-consumer migration.
- **R3:** **9.2** adds the root-manifest input to the HexaSync-to-designer equality, preserving existing package assertions; Test Architecture owns deliberate-regression proof.
- **R9:** **7.2** corrects runtime/generated naming against the importable `DESIGNER_PROFILE_LIMITS` symbol, preserving `DesignerLimits/v1` only as an explicitly nonimportable concept label where appropriate. No ceiling changes.
- **R1 — DECIDED 2026-10-06:** the MIT HexaSync engine must not require the commercial Designer model. **9.1** moves Designer-specific projection/conversion responsibility to the Designer-owned source adapter seam, migrates in-repository callers and removes the reverse manifest/import edge. HexaSync-native graph compilation stays in the engine; no second neutral-contract copy, vendored Designer code or private/unpublishable engine fallback is introduced. **9.2** preserves the exact-set assertion and tightens its expected reverse-edge set to empty after that cutover, including the root manifest. Packed dependency resolution proves completion; no further architect approval or consumer adoption is required.

## Epic 1: Create and Carry a Portable Workflow Design System

Users can define, validate, preview, import, and export one portable Designer Profile containing themes, shapes, sizing, classification rules, connectivity, custom content behavior, and deterministic diagnostics.

### Story 1.1: Establish the Versioned Designer Profile Contract

**Requirements:** FR1, FR34

As a host developer,
I want a versioned Designer Profile and canonical compiler contract,
So that every renderer can resolve the same profile without owning configuration logic.

**Acceptance Criteria:**

**Given** a valid version-1 profile, workflow, design state, and host registration
**When** the canonical compiler processes them
**Then** it returns an immutable resolved scene and ordered versioned diagnostics
**And** it does not mutate any supplied object.

**Given** an unsupported profile or protocol version
**When** compilation is requested
**Then** compilation returns a stable incompatibility diagnostic
**And** it does not continue with a partially compatible release cohort.

### Story 1.2: Import and Export Canonical Profile YAML

**Requirements:** FR1, FR2, FR3

As a workflow designer,
I want to exchange a profile through canonical YAML,
So that I can move the complete design system between machines and tools without configuration drift.

**Acceptance Criteria:**

**Given** a valid Designer Profile
**When** it is exported twice
**Then** both exports are identical canonical UTF-8 YAML with stable ordering
**And** no executable component, callback, module, raw HTML, stylesheet block, or host code is serialized.

**Given** a supported older profile version
**When** it is imported
**Then** the system parses, migrates, validates, and previews the complete result before activation
**And** activation occurs atomically only after successful validation.

**Given** malformed, oversized, excessively deep, or unsupported YAML
**When** import is attempted
**Then** the active profile remains unchanged
**And** stable diagnostics identify every detected failure within `DesignerLimits/v1`.

### Story 1.3: Apply Built-In Themes and Semantic Tokens

**Requirements:** FR4, FR5, FR36, UX-DR1, UX-DR2, UX-DR5

As a workflow designer,
I want complete light and dark themes expressed through semantic tokens,
So that workflows have a coherent baseline appearance across all renderers.

**Acceptance Criteria:**

**Given** the built-in light theme
**When** a workflow scene is compiled
**Then** canvas, grid, nodes, typography, icons, connections, labels, handles, focus, resizing, and diagnostics use the approved semantic tokens
**And** the result follows the supplied workflow-canvas reference.

**Given** the built-in dark theme
**When** the same workflow is compiled
**Then** it uses the independently authored dark palette
**And** it is not produced by mechanically inverting the light theme.

**Given** an unsupported style property
**When** the profile is validated
**Then** the property is rejected with a stable diagnostic
**And** valid token values remain deterministic.

### Story 1.4: Create Custom Themes Through Safe Inheritance

**Requirements:** FR4, FR5

As a workflow designer,
I want custom themes that inherit from one parent,
So that I can change selected visual decisions without duplicating the complete theme.

**Acceptance Criteria:**

**Given** a custom theme with one valid parent
**When** it is resolved
**Then** declared child tokens override parent tokens
**And** remaining values inherit deterministically.

**Given** a missing parent, multiple parents, or an inheritance cycle
**When** the profile is validated
**Then** the invalid theme is not activated
**And** diagnostics identify the involved themes and inheritance path.

### Story 1.5: Configure Shared Node Shapes and Dimensions

**Requirements:** FR6, FR7, UX-DR3, UX-DR8

As a workflow designer,
I want a consistent catalog of configurable node shapes and sizes,
So that workflow meaning can be communicated without renderer-specific geometry.

**Acceptance Criteria:**

**Given** rectangle, square, four directional triangles, diamond, ellipse, circle, or hexagon
**When** the shape is compiled
**Then** it produces shared geometry and a content-safe area for every renderer
**And** equivalent inputs produce equivalent geometry.

**Given** a fixed-size shape
**When** a node uses it
**Then** the node uses the configured dimensions
**And** no resize behavior is exposed.

**Given** a resizable shape with initial, minimum, and maximum dimensions
**When** a size is resolved
**Then** it is constrained by the declared bounds
**And** contradictory bounds produce stable diagnostics.

### Story 1.6: Classify Steps with Simple Deterministic Rules

**Requirements:** FR8, FR10

As a workflow designer,
I want to classify steps using declared-field matchers,
So that common workflows can select visual and semantic behavior without scripting.

**Acceptance Criteria:**

**Given** a simple rule referencing approved declared fields
**When** a step matches it
**Then** the compiler returns its inert shape, content, style, connectivity, and semantic keys
**And** the original step remains unchanged.

**Given** several matching rules
**When** the winner is resolved
**Then** ordering uses priority, matcher specificity, declaration index, and stable rule ID
**And** diagnostics report all matches and the winner.

**Given** an unknown field or invalid matcher
**When** compilation occurs
**Then** the documented fallback is used
**And** a provenance-bearing diagnostic explains the failure.

### Story 1.7: Classify Dynamic Steps with Isolated JSONata

**Requirements:** FR9, FR10

As an advanced workflow designer,
I want bounded JSONata classification rules,
So that dynamic source structures can be classified without ambient code execution.

**Acceptance Criteria:**

**Given** a JSONata rule
**When** it is evaluated
**Then** it receives only the frozen versioned `RuleInputSnapshot`
**And** it has no filesystem, network, process, module, clock, random, DOM, or extension-host capabilities.

**Given** a valid expression within resource limits
**When** it returns a supported result
**Then** it participates in the deterministic rule ordering
**And** its trace includes rule identity and outcome.

**Given** invalid syntax, an unsupported function, no Node worker runtime, timeout, managed-heap breach, or output-limit breach
**When** evaluation occurs
**Then** the evaluator fails closed with the typed diagnostic and is forcibly terminated/reaped before settlement when a worker exists
**And** the host event loop remains unblocked; browser hosts never fall back to main-thread evaluation.

### Story 1.8: Style Connections from Endpoint-Aware Rules

**Requirements:** FR11, FR12, UX-DR6, UX-DR7

As a workflow designer,
I want connections styled from source and target classifications,
So that route meaning is visible and consistent throughout the workflow.

**Acceptance Criteria:**

**Given** a rule matching source shape, target shape, or both
**When** a connection is compiled
**Then** path, stroke, marker, placement, and handle forms resolve from that rule
**And** conflict resolution is deterministic and traceable.

**Given** a resolved connection color
**When** visual parts are produced
**Then** the edge, marker, source handle, and target handle use that exact color.

**Given** a conditional route, crossing, or missing target
**When** it is rendered
**Then** branch meaning is textual, crossings cannot be mistaken for joins, and a missing target ends in a diagnostic marker
**And** meaning does not rely on color alone.

### Story 1.9: Resolve Semantic Node Content in Core

**Requirements:** FR13, FR14, UX-DR4, UX-DR18

As a host developer,
I want node content resolved through semantic keys and shared slots,
So that custom content remains portable while host code stays outside YAML.

**Acceptance Criteria:**

**Given** inline content, a custom key, a shape key, and a global fallback
**When** content is resolved
**Then** precedence is inline override, custom key, shape key, then global fallback
**And** the selected source and fallback trace are recorded.

**Given** a registered content renderer
**When** it is selected
**Then** it receives the exact source-step reference and versioned `ContentContext`
**And** the compiler does not clone or mutate the source step.

**Given** a full-content override
**When** it replaces the node interior
**Then** the designer retains shell geometry, ports, focus, selection, accessibility, diagnostics, and resizing.

### Story 1.10: Render Registered Content Across All Adapters

**Requirements:** FR13, FR14, FR34

As a host developer,
I want equivalent Vue, React, and vanilla content registration,
So that one semantic content model works across every renderer.

**Acceptance Criteria:**

**Given** equivalent registrations for a content key
**When** all three renderers render the same node
**Then** each receives equivalent slot data, exact source identity, content context, and lifecycle signals
**And** scene geometry remains unchanged.

**Given** the standard slots
**When** registered content is rendered
**Then** full content, leading/trailing icons, eyebrow, title, body, badges, and footer follow the same resolution contract.

**Given** a missing, failed, or incompatible registration
**When** rendering occurs
**Then** the safest valid fallback remains visible
**And** every adapter emits the same unmodified diagnostic record.

### Story 1.11: Declare Every Theme Style Region's Disposition and Gate the Product-Owned Contract

**Requirements:** FR5, FR97, NFR1, NFR16

> **Split 2026-10-05.** This story previously carried the whole of FR97 - the coverage gate, eleven regions
> of new projection work across three adapters, the parity corpus, the property check and the diagnostic -
> and it also required a developer to decide, for fourteen regions, both *whether* to project and *onto
> what*. Those decisions are now **recorded**, not left to the implementer: the **region disposition table**
> in `specs/spec-beehexa-workflow-designer/visual-contract.md` names, for each of the twenty-one regions,
> either its target element in each of the three adapters or its reason for carrying no projected style.
> A human transcribes the approved table into product-owned data; product code and tests never read or
> assert a BMAD document. **1.11** owns the disposition and property contract/data validation,
> **1.12-1.14** own projection, and **1.15** owns diagnostics and the final all-regions rendered-output
> gate. 1.11 completes on its contract/data criteria alone; 1.15 completes only after 1.11-1.14 and
> their rendered behavior are complete. This is the true completion dependency, not a claim that
> the final behavioral gate can pass before the projection work exists.

As a developer who authored a theme,
I want one committed statement of which style regions change what I see and which do not,
So that a region I styled is never validated, frozen, published and then silently discarded.

**Acceptance Criteria:**

**Given** `DESIGNER_THEME_STYLE_REGIONS` in `packages/workflow-designer-profile/src/designerTheme.ts:119-141`, which declares twenty-one regions, and the region disposition table in `specs/spec-beehexa-workflow-designer/visual-contract.md`
**When** the disposition is committed into the code repository
**Then** a human transcribes the approved table into a committed product-owned constant pairing every one of the twenty-one regions with exactly one disposition - projecting, or non-projecting with its recorded reason - including the named per-adapter targets and restricted property sets
**And** tests assert the constant's total, exclusive coverage of the product-owned region vocabulary and valid target/property/reason data, while human review checks the transcription against the approved table; no product code, generator or test reads or asserts that BMAD table.
**And** the four regions the table declares non-projecting - `minimap`, `controls`, `diagnosticWarning`, `diagnosticConflict` - each carry their recorded reason and their recorded revisit trigger as committed text, not as a comment.


**Given** the twenty-two declared style properties at `designerTheme.ts:94-117`
**When** the property coverage check runs
**Then** every property is either mapped in `STYLE_PROPERTY_TO_CSS` (`themeStyleProjection.ts:23-42`, eighteen entries) or composed by a named helper, with `shadowBlur`, `shadowColor`, `shadowOffsetX` and `shadowOffsetY` recorded as composed into one `boxShadow` by `projectShadow` (`:81-90`) rather than counted as missing, so 18 + 4 = 22
**And** a property that is neither mapped nor composed fails the check by name
**And** the four regions that restrict their property surface - `canvasGrid`, `selection`, `focus`, `connectionMarker` - declare the properties they honour as committed product-owned data transcribed by a human from the approved table, and a property outside a region's declared set is reported by the check rather than silently dropped.


### Story 1.12: Project the Canvas Grid and the Connection Marker

**Requirements:** FR5, FR97, NFR16

As a developer who authored a theme,
I want the grid behind my workflow and the arrowheads on my connections to take the style I gave them,
So that the two regions the renderers already draw stop ignoring what I authored.

**Acceptance Criteria:**

**Given** that a dot grid **is** drawn by all three adapters but from the `canvas.grid.dot` token rather than from the region - vanilla `index.ts:811-812` composing a `radial-gradient` `backgroundImage` and a `16px 16px` `backgroundSize`, React `:1099-1100`, Vue `:1071-1072` - and that no published style property maps to `backgroundImage`
**When** `canvasGrid` is projected
**Then** a named composer, built on the `projectShadow` precedent at `themeStyleProjection.ts:81-90`, folds the region's `color` into the dot colour, its `borderWidth` into the dot radius in pixels and its `opacity` into the grid's opacity, and emits the `backgroundImage` and `backgroundSize` pair
**And** the composed grid is applied to the same root canvas element in all three adapters, layered over the token-derived grid so a theme authoring nothing renders byte-identically to today
**And** the three properties the region honours, and the fact that the rest are not applied, are the set Story 1.11's property check reads from the product-owned disposition/property constant, not the BMAD contract document.

**Given** `connectionMarker`, which all three adapters project into a `marker` key that none of them reads, markers painting instead from `route.connectionAppearance.color` - vanilla's `<marker>` children in `<defs>` `:889-932`, React's hand-drawn marker SVG `:923-955`, Vue's `:917-947`
**When** the region is wired to its target
**Then** the projected `color`/`strokeColor`, `strokeWidth` and `opacity` reach the rendered marker's `fill` and `stroke` in all three adapters
**And** the matched connectivity rule still **beats** the authored region, per the precedence the visual contract states, so `route.connectionAppearance.color` overrides the projected value when a rule matched and the projected value paints when none did
**And** the paint-target divergence is **recorded and asserted rather than removed**: `fill` on the SVG marker shape in all three adapters, and `color` on React's and Vue's framework `markerStart`/`markerEnd` descriptor (`:1317-1322`, `:1289-1294`), because an SVG shape takes `fill` and a framework marker descriptor takes a `color` field
**And** a per-region test changes the marker colour in an authored theme and asserts the rendered marker of all three adapters changes, failing if it does not.

### Story 1.13: Project the Six Node Content Regions

**Requirements:** FR5, FR97, NFR16

As a developer who authored a theme,
I want the eyebrow, title, body, icons and badges of a node to take the style I gave each one,
So that the six regions named after a node's content rows are not published names for nothing.

**Acceptance Criteria:**

**Given** the content slot containers, which exist in all three adapters from `CONTENT_SLOT_ORDER` (`packages/workflow-designer-core/src/rendererScene.ts:37-45`) and today carry **no** style from any theme region - vanilla `<span data-hexasync-content-slot="...">` at `index.ts:1552-1553` plus the title fallback at `:1620-1623`, React at `:780-783`, Vue at `:673`
**When** the six node content regions are projected
**Then** each is applied to its slot container in all three adapters by the mapping the contract records: `nodeLeadingIcon` to `leading-icon`, `nodeEyebrow` to `eyebrow`, `nodeTitle` to `title`, `nodeBody` to `body`, `nodeTrailingIcon` to `trailing-icon`, `nodeBadge` to `badges`
**And** the singular-region/plural-slot name divergence on `nodeBadge` to `badges` is recorded in the contract rather than silently reconciled
**And** each honours the full eighteen mapped properties plus the composed `boxShadow`, because a slot container is a box with text and nothing about it needs restricting.

**Given** the `footer` slot, which `CONTENT_SLOT_ORDER` declares and which **no** region in the twenty-one names
**When** the gap is recorded
**Then** it is recorded as a gap in the **region vocabulary**, not in the projection, so no reader concludes a `nodeFooter` region exists and no implementer invents one
**And** no twenty-second region is added by this story, because the region list is part of the published profile contract and the JSON schema derived from it, and changing it is a contract change this story is not scoped to make
**And** the record names what a future change would have to do, so the gap has a shape rather than a shrug.

**Given** the same authored theme rendered through each adapter
**When** the parity corpus runs
**Then** the resolved style for every one of the six is identical across Vue, React and vanilla for the same region and paint target
**And** a per-region test changes one property of each of the six and asserts all three adapters' rendered output changes.

### Story 1.14: Project Selection, Focus and the Error Diagnostic Decoration

**Requirements:** FR5, FR97, NFR1, NFR16

As a developer who authored a theme,
I want my selection ring, focus ring and error decoration to come from the regions named after them,
So that the three regions that interact with renderer state are authored rather than hard-coded to tokens.

**Acceptance Criteria:**

**Given** that a selection outline and a focus ring **are** drawn by all three adapters, but from the `selection.outline`, `focus.outline` and `focus.ringStyle` tokens inside the interaction helpers - vanilla `interactionStyle` `index.ts:468-486` and `routeInteractionStyle` `:488-501`, React `:1151-1172` and `:1174`ff, Vue `:1123-1144` and `:1146-1159` - and that the visual contract's precedence chain puts interaction state **last**, where it would overwrite any ordinary projected style
**When** `selection` and `focus` are projected
**Then** they are projected as **the authored inputs to interaction state**, not as a layer beneath it: each interaction helper composes its outline from the projected region first and falls back to its token when the region authors nothing
**And** "interaction state is last" remains true and unweakened - interaction state still beats `styles.node` - and the contract says so explicitly, because the alternative wiring computes the two regions and then immediately discards them, which is exactly `connectionMarker`'s defect
**And** each honours only `borderColor` as `outlineColor`, `borderStyle` as `outlineStyle`, `borderWidth` as `outlineWidth` and `opacity`, through a named outline composer, because an interaction ring is an outline and not a box and honouring `backgroundColor` on `selection` would repaint the whole node on select
**And** the restricted property set is the set Story 1.11's property check reads from product-owned disposition/property data, not BMAD, and a property outside it is reported rather than silently dropped
**And** a test authors a theme that styles `selection` and `focus`, selects and focuses a node and a route, and asserts the rendered outline of all three adapters changes.

**Given** the diagnostic decoration, which **is** drawn by all three adapters - vanilla's `<g data-hexasync-diagnostic-marker>` with its `<line>`, `<circle>` and `<text>` at `index.ts:1434-1470`, React at `:1633-1682`, Vue at `:1637-1684` - painted from the `diagnostic.error.*` tokens
**When** `diagnosticError` is projected
**Then** its `borderColor` reaches the connector line's and circle's `stroke`, its `backgroundColor` the circle's `fill`, its `color` the label text's `fill`, and its `strokeWidth` the line's width, in all three adapters
**And** a per-region test asserts all three adapters' rendered decoration changes when the region changes.

**Given** `diagnosticWarning` and `diagnosticConflict`, which the contract declares **non-projecting** because `WorkflowRendererDiagnosticMarker.kind` is the single literal `'missing-target'` (`rendererScene.ts:382`) and every marker paints from `diagnostic.error.*` regardless, so no warning-kind and no conflict-kind decoration is drawn by any adapter
**When** this story is complete
**Then** neither region is given a target, and the recorded reason and revisit trigger - a second marker kind reaching `WorkflowRendererDiagnosticMarker` - stand as the contract wrote them
**And** the rejected alternative is left recorded: binding `diagnosticConflict` to the edge-crossing treatments (vanilla `:1408-1430`, React `:987`/`:999`, Vue `:973`/`:984`) is refused because a crossing is a geometric overlap painted from `canvas.background`, carries no diagnostic identity, and binding them would make the region mean something the product does not mean
**And** no story weakens the non-projecting declaration into a deferral: FR97 admits a declaration, and these two take it on a measured absence of an element rather than on a schedule.

### Story 1.15: Diagnose Unprojectable Theme Styles and Enforce Every Projecting Region on Rendered Output

**Requirements:** FR5, FR97, FR34, NFR1, NFR16

**Completion dependencies:** Stories 1.11-1.14. This story owns the final behavioral coverage gate and the in-place fixture repair moved intact from 1.11; it cannot complete on disposition data or diagnostics alone.

As a developer who authored a theme,
I want to be told when I style something that will not paint,
So that I do not spend an afternoon on a region the renderers will ignore in silence.

**Acceptance Criteria:**

**Given** the contradiction this story resolves - `specs/spec-beehexa-workflow-designer/visual-contract.md` previously stated that authoring a non-projecting region *"is legal and is **not** a diagnostic"*, while this epic required a diagnostic (**CORRECTED 2026-10-05:** the **diagnostic is right** and the contract is corrected to agree. FR97 exists to prevent a region being *"accepted, validated and silently discarded"*, and silence is the exact mechanism that let the whole `styles:` block ship published and inert. A gate that accepts a statement it will not honour, and says nothing, is the defect.)
**When** validation runs over a theme that styles one of the four regions declared non-projecting
**Then** it emits a stable diagnostic from the versioned catalogue saying the region carries no projected style
**And** the diagnostic names the region and quotes its recorded reason from the product-owned disposition constant.
**And** the diagnostic is **non-fatal, severity `warning`**: the profile still parses, validates and compiles, because rejecting it would break a profile authored against a later contract, so authoring the region stays **legal** while ceasing to be **silent**.

**Given** a theme that authors a property on a region whose declared property set does not honour it - `backgroundColor` on `selection`, for instance
**When** validation runs
**Then** the same non-fatal `warning` diagnostic fires, naming both the property and the region
**And** the diagnostic identifiers are versioned catalogue entries, so a host can suppress one by id rather than by string match.

**Given** every adapter
**When** the same unprojectable theme is compiled
**Then** all three emit the same unmodified diagnostic record in the same order, per the diagnostic contract this epic already establishes
**And** a test asserts the diagnostic fires for each of the four non-projecting regions by name, so a region later promoted to projecting cannot leave a stale diagnostic behind.

**Given** the projection coverage check running over `packages/workflow-designer-core/src/themeStyleProjection.ts` and the three adapters
**When** it runs
**Then** every region declared projecting is proven to reach a named rendered element in each of `workflow-designer-vanilla`, `-vue` and `-react`, by asserting that the rendered output changes when the region's style changes - not by asserting that a projection key was written
**And** the check fails naming any region that is declared projecting and reaches no adapter, and any region that is neither declared projecting nor declared non-projecting
**And** the check fails naming any region projected into a style bucket that no adapter reads - the defect `connectionMarker` is at HEAD `83d6627`
**And** the check is a committed test that exits non-zero, not a review step.
**And** the corpus covers one node styled on every projecting region and one connection styled on every projecting region

**Given** `PROJECTED_THEME_STYLE_REGIONS` at `themeStyleProjection.ts:68-76`, which declares **seven** members while only **six** reach a rendered element, because all three adapters write `region(theme, 'connectionMarker', ...)` (vanilla `index.ts:425`, React `:1146`, Vue `:1118`) into a `marker` key that **no adapter reads**, markers taking their paint from `route.connectionAppearance.color` instead
**When** the audit trap is recorded
**Then** the check's own failure message states that a region's write site proves nothing and that only its read site does, so the next person greps for the right thing
**And** the constant stops over-declaring: a member of `PROJECTED_THEME_STYLE_REGIONS` that no adapter reads fails the check by name.

**Given** `packages/workflow-designer-playground/src/__tests__/themeStyleRegionsReachAdapters.atdd.spec.ts`, which is **vacuously green for the one region that is broken**: it authors `connectionMarker: { color: '#ef4444' }` at `:98` and asserts it nowhere, its three per-adapter tests at `:122`, `:147` and `:161` assert only a subset - React and Vue assert only `canvas.backgroundColor` and two node properties - its fixture's `nodePort` colour `#f59e0b` and `connection.strokeDashArray` are authored and unasserted, and its closing test at `:194-202` compares only the constant's key set against the fixture's key set and asserts `21 - 7 === 14`
**When** this story is implemented
**Then** that spec is **repaired in place** rather than left standing beside a second spec, because its own comment calls its key set *"the regions the fixture proves are wired"* and it proves no such thing
**And** every region the fixture authors is asserted on rendered output in all three adapters, or the fixture stops authoring it
**And** the key-set comparison and the `21 - 7 === 14` arithmetic are replaced by the per-region rendered-output assertions above, so no count can be self-consistent while a region is dead.

### Story 1.16: Enforce the Accepted JSONata Runtime Boundary and Review Its Allowlist

**Requirements:** NFR4, NFR6
**Owner:** Core engineering with security reviewer approval. Release-time advisory review is existing Story 8.2.

As a host integrating untrusted classification rules,
I want the accepted isolated-runtime contract enforced on Node and no-Node hosts,
So that a missing worker runtime never becomes evaluation on my UI or extension-host thread.

**Acceptance Criteria:**

**Given** the accepted Node-only contract in AD-22 and `security-and-compatibility.md`
**When** an advanced rule is evaluated in a browser or no-Node extension host
**Then** it fails closed with `DESIGNER_JSONATA_RUNTIME_UNAVAILABLE`, uses the documented classification fallback and stable diagnostics, and never evaluates on the UI/extension-host event loop
**And** a real no-Node-host smoke exercises this behavior, not a mocked worker result; no new browser evaluator is inferred.

**Given** the Node evaluator and its committed security-reviewed function allowlist
**When** admitted and denied expressions execute in a real worker
**Then** no filesystem, network, environment, secret, bridge, host/custom function, external binary or custom allocation capability is reachable; denied aliases, higher-order/partial calls, custom `function`/`λ`, picture-form/chained `$toMillis` and newly disclosed unbounded built-ins fail closed while parsed conditional `? :` remains allowed
**And** security review records the exact allowlist/runtime version and rationale; the exact `jsonata@2.2.2` pin and admission restrictions are not weakened.

**Given** deadline or memory exhaustion during worker startup, evaluation, termination or reaping
**When** the boundary suite and smoke run
**Then** 250 ms/T1, 1 s/T2 and 5 s/T3 total deadlines, 48 MiB old plus 16 MiB young managed-heap cap, separate snapshot/output limits, forced termination/reaping and precise diagnostic provenance remain enforced
**And** the behavioral boundary suite runs in per-change CI; no completed historical story is reopened solely to hold new residue.

### Story 1.17: Gate the Whole Profile Pipeline Against the Inherited Release Envelope

**Requirements:** NFR7, NFR5, NFR16
**Owner:** Core engineering and release QA.
**Completion dependencies:** Stories 1.11–1.16 behavior remains inherited; Story 1.17 completes when its deterministic developer gate passes.

As a consumer adding profiles to a released renderer,
I want a simple deterministic developer gate over the whole profile pipeline,
So that functional, security, capacity, and distribution regressions fail without turning developer CI into external release qualification.

**Acceptance Criteria:**

**Given** ordinary compile, unit, type, all twenty-one `DESIGNER_PROFILE_LIMITS` exact/next boundaries, inherited compiler/operation/allocation limits, and JSONata security suites
**When** the deterministic developer gate runs
**Then** all pass with existing refusal precedence, worker isolation, deadlines, and diagnostics unchanged.

**Given** actual packed/built production consumers and archives
**When** package qualification executes from clean packed/extracted installs
**Then** supported JavaScript/declaration exports, package contents, owned/peer/runtime identity, static/dynamic workers and assets, licence inclusion, archive integrity, and advertised consumer behavior pass
**And** bytes remain descriptive only; no artifact cap, whole-workspace source snapshot, production-input provenance replay, or retained-observation replay is required.

**Given** one already-installed VS Code executable and Chromium/Playwright
**When** functional integration runs
**Then** exactly one extension smoke proves activation and required commands/capabilities, and one Chromium/Playwright browser pass proves rendering and interaction
**And** developer CI does not download or matrix VS Code versions, repeatedly launch hosts, enforce the 300 ms cold-activation threshold, run timing/frame/heap qualification loops, require accepted runtime calibration, or aggregate parent gates/logs.

**Given** external performance, real-environment, compatibility, or cross-platform qualification
**When** its evidence is unavailable or fails
**Then** external testers retain and report that release evidence separately, and it does not block developer build completion
**And** Story 1.17 remains `in-progress` until the new deterministic developer gate itself passes.

## Epic 2: Design and Test Workflows Locally

Users can visually edit and test profiles, workflows, subworkflows, rules, themes, shapes, content, and connections across Vue, React, and vanilla renderers while persisting and exchanging work safely.

### Story 2.1: Run One Shared Playground State Across Renderers

**Requirements:** FR15

**SUPERSEDED 2026-10-05:** Re-scoped from the playground app to the `@beehexa/workflow-designer-playground` **library**. The acceptance criteria below are accurate as written and were wrong only about which artifact satisfies them: read "playground" throughout as the library's `createPlaygroundSession(...).activate(mode)` renderer modes, not the shipped vanilla-only app. **This story is satisfied at library level** - the three `PlaygroundRendererMode` values and the shared-state behavior exist and are verified by the 85 passing renderer/parity tests (`sharedPlaygroundState.atdd.spec.ts`). Epic 2 is implemented and shipped; this note records scope, not reopened work. Governing decision: `planning-artifacts/playground-renderer-scope-decision-2026-10-05.md` (accepted 2026-10-05, Option A).

As a workflow designer,
I want Vue, React, and vanilla playground modes to use one state,
So that switching renderers never changes the workflow I am evaluating.

**Acceptance Criteria:**

**Given** a profile, workflow, design, selection, and diagnostics state
**When** the user switches renderer modes
**Then** the new renderer consumes the same canonical state and resolved scene
**And** selection, viewport target, and diagnostics are preserved.

**Given** a renderer fails to mount
**When** mode activation completes
**Then** the last valid view remains available
**And** the shared diagnostic record identifies the failed adapter.

### Story 2.2: Compare Renderer Parity Side by Side

**Requirements:** FR16, UX-DR9

**SUPERSEDED 2026-10-05:** Re-scoped from the playground app to the `@beehexa/workflow-designer-playground` **library**. The acceptance criteria below are accurate as written and were wrong only about which artifact satisfies them: read "parity mode" as the library's side-by-side parity session, not a view in the shipped vanilla-only app. **This story is satisfied at library level** - the synchronized parity session exists and is verified by `rendererParitySideBySide.atdd.spec.ts` within the 85 passing renderer/parity tests. Epic 2 is implemented and shipped; this note records scope, not reopened work. Governing decision: `planning-artifacts/playground-renderer-scope-decision-2026-10-05.md` (accepted 2026-10-05, Option A).

As a workflow designer,
I want synchronized side-by-side rendering,
So that I can detect visual or behavioral drift before integration.

**Acceptance Criteria:**

**Given** two or three selected renderers
**When** parity mode opens
**Then** every pane receives the same resolved scene, dimensions, viewport target, selection, and fixed visual environment
**And** interactions that change shared state update every pane.

**Given** a parity-corpus mismatch
**When** comparison runs
**Then** the affected fixture and renderer are identified
**And** the mismatch is recorded without changing another renderer's output.

### Story 2.3: Compose Workflows and Nested Subworkflows

**SUPERSEDED 2026-10-05:** Re-scoped from the playground app to the `@beehexa/workflow-designer-playground` **library**, identically to Stories 2.1 and 2.2. The acceptance criteria below are accurate as written and were wrong only about which artifact satisfies them: read "sample workflow" and "canvas" throughout as the library's composition surface, which the `workflow-composer` destination owns, not the shipped vanilla-only app. Epic 2 is implemented and shipped; this note records scope, not reopened work. Governing decision: `planning-artifacts/playground-renderer-scope-decision-2026-10-05.md` (accepted 2026-10-05, Option A).

**Requirements:** FR17, UX-DR7, UX-DR16

As a workflow designer,
I want to build sample workflows and navigate subworkflows,
So that I can test realistic recursive structures without running production workflows.

**Acceptance Criteria:**

**Given** an editable sample workflow
**When** nodes or connections are added, moved, resized, changed, or removed
**Then** the compiler refreshes the resolved scene and diagnostics
**And** production execution is never invoked.

**Given** a node that owns a nested workflow
**When** the user enters or leaves it
**Then** breadcrumbs identify the current path
**And** selection and design state remain scoped to the correct workflow identity.

**Given** an add-node control or edge-label pill
**When** the workflow is exported
**Then** interaction-only controls are excluded from workflow nodes
**And** route labels retain their semantic text independently of presentation.

**Given** ambiguous nesting or a missing target
**When** composition continues
**Then** the safest valid canvas remains visible
**And** an actionable diagnostic identifies the source location.

### Story 2.4: Configure the Profile Through Dedicated Studios

**SUPERSEDED 2026-10-05:** Re-scoped from the playground app to the `@beehexa/workflow-designer-playground` **library**, identically to Stories 2.1 and 2.2. The eleven studios named in the first acceptance criterion are the eleven `PlaygroundWorkspaceDestinationId` values in `packages/workflow-designer-playground/src/playgroundWorkspace.ts`; the shipped app contains none of them. Read "the playground" throughout as the library. Epic 2 is implemented and shipped; this note records scope, not reopened work. Governing decision: `planning-artifacts/playground-renderer-scope-decision-2026-10-05.md` (accepted 2026-10-05, Option A).

**Requirements:** FR18, UX-DR10, UX-DR13

As a workflow designer,
I want focused studios for each profile capability,
So that I can edit configuration while seeing the resolved result and trace.

**Acceptance Criteria:**

**Given** the playground
**When** the user navigates its workspace
**Then** Workbench, Workflow Composer, Theme Studio, Shape Studio, Node Rule Studio, Connectivity Studio, Content Preview, Import/Export, Storage, Diagnostics, and Guidelines are available.

**Given** a studio edit
**When** it changes the profile
**Then** the relevant resolved preview, rule or connection trace, and diagnostics update together
**And** invalid edits do not replace the last valid active profile.

**Given** a narrow viewport
**When** studio controls no longer fit
**Then** toolbars collapse before canvas content
**And** nested workflows remain navigable without rendering every level simultaneously.

### Story 2.5: Undo, Redo, and Inspect Profile Changes

**Requirements:** FR19, UX-DR11

As a workflow designer,
I want reversible edits and visible dirty state,
So that I can experiment without losing the last valid design.

**Acceptance Criteria:**

**Given** a sequence of playground edits
**When** the user invokes undo or redo
**Then** the canonical profile/workflow state moves exactly one recorded transition
**And** every renderer and diagnostic view reflects the resulting state.

**Given** unsaved edits
**When** the workspace is viewed or replaced
**Then** dirty state is visible
**And** replacement requires an explicit action after validation preview.

**Given** a rule or connectivity conflict
**When** the affected visual is selected
**Then** its complete deterministic trace is available
**And** the canvas continues rendering the documented winner.

### Story 2.6: Persist Local Work in IndexedDB

**Requirements:** FR20

As a workflow designer,
I want local automatic persistence,
So that profiles and sample workflows survive browser restarts without a server.

**Acceptance Criteria:**

**Given** a supported browser
**When** profiles, drafts, imports, samples, or supported filesystem handles change
**Then** they are stored in versioned IndexedDB records
**And** no API, database server, or cloud service is contacted.

**Given** a schema upgrade or corrupt record
**When** local storage opens
**Then** migration or quarantine is atomic
**And** a usable last-valid state and actionable diagnostics are presented.

### Story 2.7: Open Profile Folders Through Supported Adapters

**Requirements:** FR21

As a workflow designer,
I want to open a profile directory where the host supports it,
So that the playground can cooperate with Git and external AI edits.

**Acceptance Criteria:**

**Given** a supported Chromium browser
**When** the user grants directory permission
**Then** the browser adapter loads the canonical profile workspace
**And** the permission and read-only state are visible.

**Given** a VS Code or Coder host
**When** a workspace folder is selected
**Then** file access uses `workspace.fs`
**And** local and remote URIs are handled without assuming a local filesystem path.

**Given** an unsupported browser
**When** folder mode is requested
**Then** the UI does not expose an unusable action
**And** canonical import/export remains available.

### Story 2.8: Save Folder Workspaces Atomically

**Requirements:** FR22, UX-DR12

As a workflow designer,
I want external changes detected before saving,
So that the playground never silently overwrites AI or Git edits.

**Acceptance Criteria:**

**Given** a loaded `WorkspaceSnapshot`
**When** a save begins
**Then** every current file hash and workspace revision is compared with the snapshot before any publish step.

**Given** no conflict
**When** the save proceeds
**Then** all files are staged and one revision commit point publishes the complete workspace
**And** partial publication is impossible.

**Given** a stale file, changed revision, or abandoned staging area
**When** the workspace is reopened or saved
**Then** the UI distinguishes conflict, recovery, reload, and overwrite choices
**And** no destructive choice occurs without explicit confirmation.

### Story 2.9: Exchange Safe Profile and Sample Bundles

**Requirements:** FR37, UX-DR19

As a workflow designer,
I want explicit profile-only, samples-only, and complete exports,
So that I can share the intended data without accidentally leaking secrets.

**Acceptance Criteria:**

**Given** the export surface
**When** an export type is selected
**Then** the preview identifies every included profile and sample file
**And** the canonical format can be re-imported without semantic loss.

**Given** a complete bundle containing likely credentials or secret-shaped values
**When** export is requested
**Then** the likely secrets and locations are listed
**And** the bundle is created only after explicit acknowledgement.

**Given** an imported bundle
**When** validation reports an error
**Then** active local state remains unchanged
**And** migration and diagnostic results remain available for correction.

### Story 2.10: Navigate the Playground Accessibly

**Requirements:** NFR18, UX-DR14, UX-DR15

As a keyboard or assistive-technology user,
I want the canvas and studios to expose equivalent interaction,
So that I can design and inspect workflows without relying on a pointer, color, or motion.

**Acceptance Criteria:**

**Given** a workflow canvas
**When** the user navigates by keyboard
**Then** every node and route is reachable in workflow reading order with the documented cycle fallback
**And** zoom, pan, enter-subworkflow, return, select, and inspect actions have keyboard alternatives.

**Given** focus, selection, warning, or conflict state
**When** it is presented
**Then** visible non-color-only indicators and assistive labels communicate the state
**And** custom content inherits the required focus and contrast behavior.

**Given** reduced-motion or high-contrast preferences
**When** the playground renders or transitions
**Then** motion and visual tokens respect those preferences
**And** diagnostic announcements remain available to assistive technology.

### Story 2.11: Block Renderer Releases on the Pinned Visual Parity Baseline

**Requirements:** NFR8, NFR16
**Owner:** Renderer QA with feature-owner and visual/accessibility reviewer approval.
**Completion dependencies:** 1.15's corrected all-regions corpus; the visual harness can expose the earlier failing baseline first.

As a consumer choosing Vue, React or vanilla,
I want all adapters visually qualified against the same released scene corpus,
So that structural parity cannot conceal materially different rendered output.

**Acceptance Criteria:**

**Given** the release BOM's shared scene/parity corpus and accepted AD-33/AD-38 policy
**When** all three adapters render it on pinned Chromium/Linux
**Then** browser build, fonts, device scale, viewport, clock/animation controls and masks are fixed in committed product-owned QA configuration and the blocking Playwright baseline uses `threshold: 0.2` with no `maxDiffPixels` or `maxDiffPixelRatio`
**And** masks have recorded reasons and never hide focus, validation, security/data state, labels or geometry; sensitive/shared baseline changes require feature-owner and visual/accessibility approval.

**Given** a rendered style or geometry regression in any adapter
**When** the visual gate runs in named per-change CI and release qualification
**Then** it fails with adapter/corpus-case and image-diff evidence, and a deliberate visible regression demonstrates the gate is not merely comparing scene objects or recapturing expected output
**And** Firefox/WebKit have separate pinned release-qualification baselines until reviewed corpus calibration promotes them; renderer adapters are library fixtures, not new modes in the vanilla-only shipped app.

**Given** a proposed baseline update
**When** reviewed
**Then** before/after images, exact environment and cohort accompany approval, with no threshold/mask/assertion relaxed to conceal failure; any genuinely unrecorded environment/policy decision is owned by renderer QA and the visual/accessibility reviewer before gate completion.

### Story 2.12: Qualify Local Playground Storage and Import/Export in All Three Browsers

**Requirements:** NFR9, NFR10, NFR17
**Owner:** Playground/storage engineering and browser QA.

As a consumer on Chromium, Firefox or WebKit,
I want local profile workflows qualified on the browser build the release names,
So that support claims rest on executed behavior.

**Acceptance Criteria:**

**Given** exactly release-pinned Chromium, Firefox and WebKit, recorded OS/runtime/lock hash and the same cohort
**When** real playground core state transitions, IndexedDB persist/reload, canonical import/export, migration and invalid-import preservation are exercised in each
**Then** canonical round trips preserve configuration, storage reload restores committed state and failures preserve the last valid active view in all three, with per-browser evidence and no unresolved `latest` label
**And** missing/unavailable measurement fails release qualification rather than being presented as supported-browser evidence.

**Given** selected-directory mode as progressive enhancement
**When** the capability exists, permission is denied/revoked or the capability is absent
**Then** supported-engine cells exercise permission, complete-workspace stale-write/CAS and observation fallback; unsupported-engine cells retain working IndexedDB and import/export without promising directory access
**And** no capability probe, atomicity assertion or fallback is removed to make Firefox/WebKit pass.

**Given** per-change and release CI
**When** this story completes
**Then** a named matrix gate executes these scenarios for all three exact browser builds and fails on regressions, with accepted current/previous stable host-browser coverage where available recorded separately; no named internal consumer adoption is a prerequisite.

## Epic 3: Learn and Automate Through Guidelines and MCP

Developers and AI clients can discover capabilities, validate profiles, trace rules and connections, inspect diagnostics, generate deterministic examples, and obtain canonical guidance.

### Story 3.1: Publish Canonical Guidelines from Topic Documents

**Requirements:** FR23, UX-DR20

As a developer,
I want complete in-product Guidelines,
So that I can learn and integrate the designer without reconciling conflicting documentation.

**Acceptance Criteria:**

**Given** the canonical TopicDocument collection
**When** Guidelines are rendered
**Then** onboarding, playground use, import/export, host integration, customization, rules, connectivity, storage, and inline content topics are available
**And** each topic exposes its version and related diagnostic codes.

**Given** a public schema, capability, token, diagnostic, or UI change
**When** release validation runs
**Then** affected topic IDs or a reviewed no-impact reason are required
**And** stale generated Guidelines fail parity validation.

### Story 3.2: Expose a Protocol-Compliant Local MCP Server

**Requirements:** FR24

As an MCP client user,
I want a dedicated Workflow Designer MCP server,
So that my client can inspect and modify design artifacts through a stable protocol.

**Acceptance Criteria:**

**Given** a compatible stdio MCP client
**When** it initializes the server
**Then** capability negotiation, lifecycle, tool schemas, resources, prompts, and version status follow the published contract.

**Given** a successful baseline tool call
**When** the result is returned
**Then** it contains exactly one text content part
**And** structured details are encoded within that compatible text result.

**Given** a domain failure
**When** a tool completes
**Then** the result uses `isError: true`
**And** JSON-RPC errors remain reserved for protocol or transport failures.

### Story 3.3: Explain Capabilities and Generate Deterministic Examples

**Requirements:** FR23, FR24

As a developer or AI client,
I want searchable canonical explanations and examples,
So that generated profiles use supported fields and predictable defaults.

**Acceptance Criteria:**

**Given** a shape, token, profile field, capability, or diagnostic query
**When** the corresponding MCP resource or lookup tool is used
**Then** the result comes from the same TopicDocument and catalog data used by Guidelines
**And** topic version and relevant diagnostic links are included.

**Given** identical example-generation input
**When** an example is requested repeatedly
**Then** canonical YAML and explanatory text are identical
**And** the example passes the current profile validator.

### Story 3.4: Validate, Migrate, and Trace Profiles Through MCP

**Requirements:** FR24

As a developer or AI client,
I want validation and trace tools,
So that I can diagnose configuration without activating an unsafe profile.

**Acceptance Criteria:**

**Given** profile YAML
**When** validation or migration dry-run is requested
**Then** the server applies the same parse, migration, limits, and diagnostic catalog as the playground
**And** no active workspace state is replaced.

**Given** a profile, workflow, step, or connection query
**When** rule or connection tracing is requested
**Then** all matches, deterministic winner, fallback, provenance, and relevant topic IDs are returned.

**Given** input exceeds `DesignerLimits/v1`
**When** a tool runs
**Then** processing stops within the published limits
**And** the returned domain diagnostic remains text-client compatible.

### Story 3.5: Configure and Diagnose MCP Clients

**Requirements:** FR25

As a developer,
I want client-specific registration and diagnostics,
So that I can connect supported MCP hosts without guessing configuration.

**Acceptance Criteria:**

**Given** VS Code/Copilot, Cursor, Claude Code/Desktop, Codex, Windsurf, Antigravity, or a generic MCP client
**When** registration is generated
**Then** the output follows that tested host's stdio configuration format
**And** unsupported clients are labeled unsupported rather than implied compatible.

**Given** permission to update a supported client configuration
**When** installation is requested
**Then** only the intended registration entry is changed atomically
**And** the previous file is preserved if validation or writing fails.

**Given** an installed registration
**When** MCP Doctor runs
**Then** it checks executable resolution, versions, protocol negotiation, workspace access, and a baseline tool call
**And** reports actionable diagnostics with tested client host and version.

### Story 3.6: Check Public Documentation Impact on Every Change's CI Path

**Requirements:** NFR19, FR82, NFR23
**Owner:** Docs engineering and CI maintenance.

**Identity note:** This is new NFR19 CI work. `implementation-artifacts/3-6-navigate-large-workflows-accessibly.md` belongs to the inherited breakdown and is **superseded as a story-identity source for the current 3.6**, not this story's ready/done evidence. Preserve its historical content; filename-prefix discovery must not auto-promote this new story.

As a consumer relying on the public contract,
I want every surface change checked for documentation impact before merge,
So that the main CI path cannot skip an implemented declaration rule.

**Acceptance Criteria:**

**Given** existing `docs:release:check` and the reviewed public-change impact record
**When** pull-request CI runs
**Then** a named mandatory step invokes that gate and fails the job on missing affected canonical topic IDs/Guidelines chapters or a missing reviewed no-impact reason, using the existing rules rather than a second validator
**And** committed TopicDocument/constant IR parity remains binding across published surfaces; neither code nor tests consumes BMAD planning artifacts.

**Given** a public schema/capability/token/diagnostic/UI change without the required declaration, then one with a reviewed no-impact record or correct affected IDs
**When** the actual gate executes through the CI command path
**Then** the former fails and the corrected declaration passes while still validating generated IR parity, with evidence naming the command, changed surface and result
**And** an invalid or unreviewed no-impact record cannot bypass the gate; completed Story 3.1's historical implementation evidence is not rewritten as CI proof.

## Epic 4: Run the Designer Through VS Code and Coder

Developers can install the dedicated Beehexa Workflow Designer extension, launch the synchronized local playground, work with local or remote profile folders, install the Workflow Designer IntelliSense Pack, install/register the Workflow Designer MCP Knowledge Base, diagnose the environment, and verify the released component cohort.

### Story 4.1: Install the Dedicated Workflow Designer Extension

**Requirements:** FR26, FR27

As a VS Code user,
I want a dedicated Beehexa Workflow Designer extension,
So that design capabilities are discoverable without depending on another product extension.

**Acceptance Criteria:**

**Given** a supported VS Code installation
**When** the extension activates
**Then** start, stop, open, validate, import, export, reload, folder, IntelliSense Pack, MCP Knowledge Base, Guidelines, and status commands are registered
**And** command visibility reflects actual host capabilities.

**Given** the status surface
**When** it opens
**Then** profile, compiler, renderer, docs, MCP, IntelliSense, extension, protocol, and BOM versions are shown
**And** incompatible versions produce the stable cohort diagnostic.

### Story 4.2: Launch the Playground Through a Secure Local Bridge

**Requirements:** FR26, FR28, FR40

As a VS Code user,
I want the extension to launch and open the local authoring playground safely,
So that browser-based design remains synchronized with my workspace and AI-assisted edits.

**Acceptance Criteria:**

**Given** the user runs `Workflow Designer: Start Playground`
**When** the playground process becomes ready
**Then** the extension starts one workspace-scoped service bound to remote IPv4 loopback on an ephemeral port
**And** opens the opaque VS Code-forwarded URI through `asExternalUri` or `openExternal` without exposing the one-time token after bootstrap.

**Given** an invalid Host, Origin, expired token, or reused token
**When** a request reaches the bridge
**Then** it is rejected without exposing workspace data
**And** a stable security diagnostic is recorded.

**Given** stop, reload, extension deactivation, or process failure
**When** lifecycle handling runs
**Then** the complete child process tree and forwarding state are cleaned up
**And** the extension can reconnect or restart without orphan state.

**Given** a profile folder is opened through the extension
**When** the playground loads
**Then** it reads profile, theme, layout, template, and sample files through the workspace adapter backed by `workspace.fs`
**And** the status surface shows workspace path, snapshot revision, BOM hash, and whether external-change watching is active or polling/refresh-only.

**Given** Claude, Codex, Copilot, Grok, Windsurf, Antigravity, QwenCode, Gemini-compatible clients, or generic MCP clients edit profile YAML through workspace files or MCP-guided suggestions
**When** the user refreshes or the watcher detects a change
**Then** the playground reloads changed files, recompiles the profile, preserves last valid state on invalid input, and displays updated theme, layout, and content changes without extension restart when the release cohort is compatible.

**Given** both playground and an AI/client edit the same workspace
**When** either side attempts a save
**Then** the `WorkspaceSnapshot` hash and revision comparison blocks stale writes
**And** the user can reload, inspect conflict diagnostics, or explicitly choose the documented overwrite path.

### Story 4.3: Work with Local and Remote Profile Folders

**Requirements:** FR26, FR40

As a local or Coder developer,
I want the extension to bridge profile folders through `workspace.fs`,
So that the same workflow works in local, Remote-SSH, Coder desktop, code-server, and browser clients.

**Acceptance Criteria:**

**Given** a local or remote workspace URI
**When** the user opens a profile folder
**Then** all reads, watches, hashes, staging, and writes use `workspace.fs`
**And** no local-path assumption is made.

**Given** a browser client or restricted workspace
**When** an unavailable operation is requested
**Then** the UI omits or disables the unsupported affordance with an explanation
**And** supported import/export and read-only operations continue.

**Given** external Git, editor, or AI-client edits occur while a folder is loaded
**When** the extension detects a changed revision or the user runs refresh
**Then** the folder workspace reloads through the same profile parser and diagnostic catalog
**And** stale writes remain blocked until the user reconciles the workspace snapshot.

### Story 4.4: Manage Profiles from VS Code Commands

**Requirements:** FR26

As a VS Code user,
I want profile lifecycle commands in the editor,
So that I can validate and exchange configurations without leaving my workspace.

**Acceptance Criteria:**

**Given** a profile file or folder
**When** validate, reload, import, or export is invoked
**Then** the extension uses the canonical profile and workspace contracts
**And** diagnostics match the playground for the same input.

**Given** unsaved editor changes or an externally changed snapshot
**When** a destructive operation is requested
**Then** the conflict is displayed before any write
**And** the user can reload, cancel, or explicitly choose the documented overwrite path.

### Story 4.5: Install the Workflow Designer IntelliSense Pack

**Requirements:** FR38

As a VS Code-compatible editor user,
I want the Workflow Designer IntelliSense Pack installed with the extension,
So that profile, theme, layout, and template YAML has completion, hover, validation, and Ctrl+Space without manual schema wiring.

**Acceptance Criteria:**

**Given** a supported VS Code desktop, Remote-SSH, Coder, or code-server environment on Windows or Linux
**When** the extension activates or the user runs `Workflow Designer: Install IntelliSense Pack`
**Then** the extension installs or updates Workflow Designer YAML schema associations for the VS Code YAML language service or Red Hat YAML ecosystem
**And** completion, hover, diagnostics, and Ctrl+Space work for Designer Profile, theme, layout, node rule, connectivity, content, template, and sample workflow files.

**Given** the Red Hat YAML extension or compatible YAML language service is missing
**When** IntelliSense setup runs
**Then** the extension reports the missing dependency with an install or open-marketplace action
**And** it does not claim IntelliSense is active until schema-backed language features are available.

**Given** user or workspace YAML settings already contain unrelated schema associations
**When** IntelliSense Pack installation updates settings
**Then** only Workflow Designer-owned associations are changed atomically
**And** unrelated YAML settings are preserved.

**Given** the workspace is offline
**When** a supported YAML file is opened
**Then** bundled schemas still provide completion, hover, and validation
**And** no runtime `latest` fetch is required.

**Given** local desktop, Remote-SSH, Coder or code-server browser, Linux, and Windows verification
**When** the release gate runs
**Then** IntelliSense evidence includes exact VS Code/client/YAML extension versions, OS, remote mode, schema association paths, and lock or BOM hash.

### Story 4.6: Access Guidelines and MCP Knowledge Base Operations from VS Code

**Requirements:** FR27, FR39

As a VS Code user,
I want MCP Knowledge Base setup, Doctor, and Guidelines commands,
So that humans and AI clients can use the same canonical Workflow Designer knowledge.

**Acceptance Criteria:**

**Given** the user runs `Workflow Designer: Install MCP Knowledge Base`
**When** a supported AI client configuration exists for VS Code/Copilot, Claude Code/Desktop, Codex, Windsurf, Antigravity, QwenCode, Gemini-compatible MCP clients, or a generic stdio MCP host
**Then** the extension installs or generates the local stdio MCP registration using the bundled Workflow Designer MCP Knowledge Base
**And** unsupported clients are labeled unsupported with manual configuration guidance instead of implied compatibility.

**Given** permission to update a supported client configuration
**When** installation is requested
**Then** only the intended registration entry is changed atomically
**And** the previous file is preserved if validation or writing fails.

**Given** MCP Doctor runs after installation
**When** it checks the local server
**Then** it verifies executable resolution, protocol negotiation, docs resources, prompt recipes, example catalog, profile validation, trace baseline, version status, workspace access, and a baseline tool call
**And** reports actionable diagnostics tied to TopicDocument IDs.

**Given** an AI client asks how to design a theme, layout, node template, connectivity rule, or diagnostic fix
**When** it queries MCP resources or tools
**Then** responses come from the Workflow Designer MCP Knowledge Base
**And** include validated examples, prompt recipes, relevant schema paths, diagnostics, and related TopicDocument links.

**Given** MCP Doctor or Guidelines is opened
**When** the command completes
**Then** results come from the canonical MCP diagnostics and TopicDocument sources
**And** related diagnostic topics are directly accessible.

### Story 4.7: Package and Verify One Released Component Cohort

**Requirements:** FR28, FR35, FR38, FR39, FR40

As a developer,
I want the extension to bundle one verified designer cohort,
So that it never combines incompatible runtime packages, schemas, docs, or playground assets.

**Acceptance Criteria:**

**Given** an extension build
**When** its artifact is assembled
**Then** it contains fixed released playground assets, MCP server, MCP Knowledge Base docs/resources/prompts/examples, Guidelines renderer assets, and IntelliSense Pack schemas from one BOM
**And** it performs no runtime fetch of `latest` packages or schemas.

**Given** the release BOM
**When** packaging or startup validation runs
**Then** profile, compiler, core, renderers, docs, MCP, IntelliSense schemas, playground, extension, protocols, and parity corpus match the BOM
**And** any mismatch fails with the stable cohort diagnostic.

**Given** local, Remote-SSH/Coder desktop, code-server/browser-client, Windows, and Linux verification
**When** the release gate runs
**Then** startup, forwarding, folder access, IntelliSense, MCP Knowledge Base, playground reload, conflict handling, and shutdown evidence is recorded for each environment.

## Epic 5 [RETIRED 2026-10-05, one story kept]: Adopt One Designer Across Existing Product Surfaces

> **RETIRED 2026-10-05 — product-model course correction.** Recorded in
> `planning-artifacts/sprint-change-proposal-2026-10-05-product-model.md`. The Workflow Designer is a
> commercial library sold to external teams and coupled to no product; `dashboard-v2`,
> `workflows-automation`, `control-center` and the HexaSync extension are **consumers only**. An epic whose
> deliverable is a named consumer's migration does not belong in a commercial library's plan, and its
> aggregate release gate made the library **unsellable in principle** — a buyer can neither satisfy nor
> wait on a gate that completes only when `workflows-automation` reaches `legacy-removed`.
>
> **Nothing below is deleted.** Every story and every acceptance criterion is preserved in place. The
> disposition is per story:
>
> | Story | Disposition | Ground |
> |---|---|---|
> | **5.1** *Register Designer Capabilities Explicitly in Every Host* | **KEPT, reframed** | The contract itself is product. It is reframed as a documented integration contract a consumer adapts to, moved out of adoption framing, and no longer deferred. `implementation-artifacts/deferred-work.md` D-1 already concluded the ledger's rule *"convicts Story 5.1 rather than excusing it"*; that open owner decision is taken here in favour of **(a) schedule it**. |
> | **5.2** *Record Evidence-Backed Host Adoption* | **RETIRED** | An adoption state machine for named consumers is not a capability of a library they buy. |
> | **5.3** *Adopt the Shared Designer in workflows-automation Flow Preview* | **RETIRED** | Migrating another repository's routes is that repository's work. The story even cites that repository's directory path — `src/hexasync.workflows_automation.bff/ClientApp` — inside an acceptance criterion of *this* product. |
> | **5.4** *Adopt the Shared Designer in workflows-automation Connector Preview* | **RETIRED** | Same ground as 5.3. |
> | **5.5** *Deferred dashboard-v2 Host Adoption* | **RETIRED** | It exists only to say a named product sits outside a gate. With the gate withdrawn there is nothing to sit outside of. |
> | **5.6** *Deferred control-center Host Adoption* | **RETIRED** | Same ground as 5.5. |
> | **5.7** *Enforce the Aggregate Adoption Release Gate* | **RETIRED — this is the headline defect** | `epics.md:1834` as measured before this correction (now `epics.md:2141`) gated *this product's* completion on a named consumer no longer relying on legacy behaviour, and AD-30 made it binding: *"CAP-12 completes only at `legacy-removed`"*. That is the owner's inversion exactly: the designer opening a special port before a named internal product can use it. A library that cannot be released until one named internal consumer finishes migrating cannot be sold to anyone. |
>
> **What replaces the retired gate** is the governing Success signal in
> `specs/spec-beehexa-workflow-designer/SPEC.md` — an external team installing, designing and shipping —
> measured by **Epic 9** and FR98-FR119. AD-29 and AD-30 in the 2026-09-25 architecture spine must be
> re-graded with this correction: AD-29's contract survives (Story 5.1), AD-30's adoption state machine and
> its *"CAP-12 completes only at `legacy-removed`"* rule do not. AD-33 and AD-36 remain **binding** and are
> unaffected, as they always were.
>
> **The prior deferral block is preserved below for history.** Its content is superseded by this
> retirement: the question is no longer *when* Epic 5 runs but *whether each story is product at all*.

<details>
<summary>Prior deferral block, as written 2026-10-05 before this retirement</summary>



> **Deferred (2026-10-05)**. This epic is not scheduled. Its host-adoption work depends on
> `HostRegistration` and an adoption state machine that do not exist in code; the 2026-09-25
> architecture spine now agrees, grading AD-29 and AD-30 `[PLANNED — Epic 5, DEFERRED]` with a
> zero-hits status line against HEAD `033e426`. Note that CAP-11 is **withdrawn** (superseded by
> commit `a9d96dc`), so the HexaSync VS Code host adoption this epic once carried no longer exists;
> what remains is CAP-12, the `workflows-automation` flow and connector previews. AD-33 and AD-36
> remain **binding** and are not deferred with this epic. Do not start Story 5.1 without an approved
> course correction. Epics 6, 7 and 8 proceed independently of it.
>
> **This epic has seven stories, 5.1 through 5.7** - all seven are deferred together.
> (**CORRECTED 2026-10-05:** `implementation-artifacts/sprint-status.yaml`'s
> `epic-5-is-deferred-but-the-vocabulary-has-no-deferred-status` action item said "Epic 5 and its four
> stories" and told the reader not to pick up "5-1 through 5-4"; the epic has carried seven stories since
> it was written, and 5.5, 5.6 and 5.7 were silently outside the warning. The note has been corrected.)
>
> **The deferral and the requirements it orphans are now owned by a ledger**, not only by this warning
> block: see `implementation-artifacts/deferred-work.md`, entries D-1 and D-2. That file records what
> each of FR29-FR33 and FR41 requires and where each now sits - FR29, FR30, FR31, FR33 and the
> `HostRegistration` half of FR41 stay deferred here; the **enforcement half of FR32 is reassigned to
> Epic 8 Story 8.13**, because a `dashboard-v2` branch violates FR32 today and FR32 had no live owner
> while this epic was deferred.
>
> **Nothing else in this breakdown is deferred.** Epic 5's deferral is admissible because the contract it
> needs does not exist in code; it is not a release-boundary deferral, and it must not be read as a
> precedent for one.

</details>

~~Users receive the same Designer Profile behavior and shared renderer in the first adopted `workflows-automation` preview surfaces, with flow preview and connector preview activated through explicit HostRegistration and legacy implementations removed only after evidence-backed acceptance.~~ **[RETIRED 2026-10-05 — see the governing goal in the Epic List entry.]**

### Story 5.1: Register Designer Capabilities Explicitly in Every Host

> **KEPT AND REFRAMED 2026-10-05.** Title to read *"Publish the Integration Contract a Consumer Adapts
> To"*. The story is unchanged in substance and **no acceptance criterion is weakened** — it is moved out
> of adoption framing. Three things change around it. (1) **It is no longer deferred.** `deferred-work.md`
> D-1 recorded that the ledger's single admissible ground *"convicts Story 5.1 rather than excusing it"*,
> because the contract whose absence justified the deferral is the contract this story creates; the owner
> decision that entry left open is taken here as **(a) schedule it**. (2) **Its ground changes.** It is
> required because the contract is part of what a buyer purchases — a consumer on any framework, in any
> repository, needs one documented way to activate the designer on its own surfaces — not because a named
> internal host is waiting for it. (3) **"Every Host" means every consumer**, and no criterion below may be
> read as naming one. Its documentation half is **Epic 9 Story 9.16**, which publishes the contract as a
> contract; this story builds it.

**Requirements:** FR29, UX-DR17

As a host developer,
I want an explicit HostRegistration contract,
So that each route activates only compatible designer behavior and business actions.

**Acceptance Criteria:**

**Given** a host and route registration
**When** activation occurs
**Then** identity, capabilities, protocol version, duplicate policy, handshake, lookup, disposal, and diagnostic behavior are enforced.

**Given** no registration, a duplicate registration, or an incompatible protocol
**When** a route tries to activate
**Then** it remains inactive
**And** a stable diagnostic replaces global default-off or implicit behavior.

**Given** a registered business action
**When** content renders
**Then** its affordance appears only when the declared host capability is available.

### Story 5.2 [RETIRED 2026-10-05]: Record Evidence-Backed Host Adoption

> **RETIRED 2026-10-05 — product-model course correction.** Preserved in full below; not deleted,
> not to be picked up, not to be renumbered. **Ground:** An adoption state machine, an evidence store and transition gates for named consumers are **not a capability of a library those consumers buy**. A consumer that wants an adoption record for its own governance may keep one; this product neither requires, produces nor consumes it. **FR33 is `[SUPERSEDED 2026-10-05]` and this story has no replacement owner.** The release-cohort `bomHash` and parity-corpus hash are untouched and still owned by FR35 and Epic 4 Story 4.7 — only their use as an *adoption* gate is withdrawn.

**Requirements:** FR33

As a release owner,
I want every host migration tracked through explicit adoption states,
So that legacy surfaces are removed only after verified acceptance.

**Acceptance Criteria:**

**Given** a host route entering adoption
**When** its state changes
**Then** candidate, integrated, default, accepted, and legacy-removed transitions are recorded with route identity, owner, BOM hash, and evidence IDs.

**Given** missing evidence, a BOM mismatch, or an out-of-order transition
**When** advancement is requested
**Then** the transition is rejected
**And** diagnostics identify the unmet gate.

### Story 5.3 [RETIRED 2026-10-05]: Adopt the Shared Designer in workflows-automation Flow Preview

> **RETIRED 2026-10-05 — product-model course correction.** Preserved in full below; not deleted,
> not to be picked up, not to be renumbered. **Ground:** **The product is not coupled to named consumers, and migrating another repository's routes is that repository's work.** This story's first acceptance criterion cites another repository's directory path — `src/hexasync.workflows_automation.bff/ClientApp` — as the subject of an acceptance criterion of *this* product, which is the drift in its most literal form. **FR30 is `[SUPERSEDED 2026-10-05]`.** The testable residue — a previously unrelated application consuming the released profile and renderer contracts through published packages alone — is already owned by FR87 and Epic 8 Story 8.6, and is strengthened by Epic 9 Stories 9.1-9.3 and 9.14.

**Requirements:** FR30, FR33

As a workflows-automation user,
I want flow preview to use the shared workflow designer,
So that preview behavior matches the released Designer Profile and renderer contracts.

**Acceptance Criteria:**

**Given** the `workflows-automation` flow preview route under `src/hexasync.workflows_automation.bff/ClientApp`
**When** its explicit registration activates
**Then** it consumes the released profile compiler and renderer through public contracts
**And** output and diagnostics match the parity corpus.

**Given** YAML workflows, read-only C# workflows, and route-local preview controls
**When** the route becomes default
**Then** YAML write-back and read-only safeguards preserve existing workflow safety constraints
**And** obsolete Mermaid or flag fallback paths for this route are removed only at legacy-removed state.

**Given** the consumer `workflows-automation` flow preview route
**When** the shared designer is active
**Then** users can design a real workflow by adding, removing, connecting, deleting, reconnecting, and rearranging steps where the host declares those capabilities
**And** every persisted change writes back through the host workflow/YAML/domain adapter without corrupting unsupported routing families.

**Given** the host declares read-only C# or unsupported workflow inputs
**When** the route opens
**Then** pan, zoom, and inspect still work
**And** add, remove, connect, and save affordances are absent or disabled with a capability diagnostic.

**Given** legacy Mermaid or flag fallback remains during candidate or integrated states
**When** default, accepted, or legacy-removed transitions are requested
**Then** the adoption record names the remaining fallback paths, evidence IDs, and removal status
**And** release gate completion requires no legacy primary surface for the mandatory route.

### Story 5.4 [RETIRED 2026-10-05]: Adopt the Shared Designer in workflows-automation Connector Preview

> **RETIRED 2026-10-05 — product-model course correction.** Preserved in full below; not deleted,
> not to be picked up, not to be renumbered. **Ground:** Same ground as Story 5.3: a named consumer's migration, in a named consumer's repository. **FR31 is `[SUPERSEDED 2026-10-05]`.** The residue that is this product's business — host-specific actions appearing only through declared capabilities of the published registration contract — is carried by reframed FR29 and FR41 and built by Story 5.1.

**Requirements:** FR31, FR33

As a workflows-automation user,
I want connector preview to use the same designer contracts,
So that connector workflows have identical visual semantics, diagnostics, and capability-gated actions.

**Acceptance Criteria:**

**Given** the `workflows-automation` connector preview route
**When** its registration activates
**Then** it uses the published profile, compiler, content, and renderer contracts
**And** connector-specific actions appear only through declared host capabilities.

**Given** accepted parity, diagnostics, capability, and environment evidence
**When** migration completes
**Then** the shared preview becomes the only implementation for the mandatory connector preview route
**And** obsolete connector-preview code and configuration are removed at legacy-removed state.

**Given** connector-specific workflow surfaces
**When** the shared designer is active
**Then** users can design connector workflows with declared step/provider capabilities, route handles, diagnostics, and content templates
**And** connector-specific actions are available only through HostRegistration capabilities.

**Given** MCP Knowledge Base or IntelliSense Pack generated profile or template edits affect connector preview appearance
**When** the host reloads or refreshes the route
**Then** the connector preview consumes the same BOM-compatible profile/core/renderer contracts
**And** it shows the updated theme, layout, and content behavior.

### Story 5.5 [RETIRED 2026-10-05]: Deferred dashboard-v2 Host Adoption

> **RETIRED 2026-10-05 — product-model course correction.** Preserved in full below; not deleted,
> not to be picked up, not to be renumbered. **Ground:** This story's entire deliverable is the statement that a named internal product sits **outside** a release gate. With that gate retired (Story 5.7), there is nothing to sit outside of, so the story states nothing. **FR32's adoption-gate half is void and needs no owner; FR32's enforcement half is unaffected and stays with Epic 8 Story 8.13.**

**Requirements:** FR32

As a release owner,
I want dashboard-v2 adoption kept outside the first Epic 5 release gate,
So that the first adoption can finish in `workflows-automation` without blocking on an unrelated product surface.

**Acceptance Criteria:**

**Given** dashboard-v2 callback routes are considered for future adoption
**When** Epic 5 release readiness is evaluated
**Then** dashboard-v2 records are not mandatory gate inputs
**And** promotion to mandatory scope requires a separate approved course correction.

### Story 5.6 [RETIRED 2026-10-05]: Deferred control-center Host Adoption

> **RETIRED 2026-10-05 — product-model course correction.** Preserved in full below; not deleted,
> not to be picked up, not to be renumbered. **Ground:** Same ground as Story 5.5. **FR32's adoption-gate half is void and needs no owner.**

**Requirements:** FR32

As a release owner,
I want control-center adoption kept outside the first Epic 5 release gate,
So that the first adoption can finish in `workflows-automation` without blocking on an unrelated product surface.

**Acceptance Criteria:**

**Given** control-center workflow routes are considered for future adoption
**When** Epic 5 release readiness is evaluated
**Then** control-center records are not mandatory gate inputs
**And** promotion to mandatory scope requires a separate approved course correction.

### Story 5.7 [RETIRED 2026-10-05]: Enforce the Aggregate Adoption Release Gate

> **RETIRED 2026-10-05 — product-model course correction.** Preserved in full below; not deleted,
> not to be picked up, not to be renumbered. **Ground:** **This is the headline defect of the whole drift: it makes the library unsellable in principle.** Its own user-value sentence at `epics.md:1834` as measured before this correction (now `epics.md:2141`) reads *"So that the product increment cannot claim completion while any mandatory `workflows-automation` preview route still relies on legacy behavior"* — this product's completion made a function of a named internal consumer's migration — and AD-30 made it binding with *"CAP-12 completes only at `legacy-removed`"*. A buyer can neither satisfy that gate nor wait on it, and no amount of consumer-agnostic architecture elsewhere survives a release gate that names one consumer. It is the owner's inversion test failing exactly as stated. **FR33 is `[SUPERSEDED 2026-10-05]`; this story has no replacement owner.** What replaces it as the release condition is the governing Success signal in `SPEC.md`, measured by Epic 9 and FR98-FR119.

**Requirements:** FR33

As a release owner,
I want one aggregate adoption gate,
So that the product increment cannot claim completion while any mandatory `workflows-automation` preview route still relies on legacy behavior.

**Acceptance Criteria:**

**Given** the mandatory `workflows-automation` flow preview and connector preview adoption records
**When** release readiness is evaluated
**Then** every mandatory route must be at legacy-removed with matching BOM hash and valid evidence
**And** any incomplete mandatory route blocks Epic 5 completion.

**Given** every mandatory `workflows-automation` route satisfies the gate
**When** the final release record is produced
**Then** it identifies removed legacy paths, accepted routes, evidence IDs, route owners, and the released BOM
**And** no deprecated flag, alias, re-export, duplicate renderer, or legacy primary surface remains for the corrected mandatory routes.

**Given** Epic 4 IntelliSense Pack, MCP Knowledge Base, Guidelines, and extension playground evidence
**When** `workflows-automation` adoption release readiness is evaluated
**Then** host adoption evidence must cite the same BOM hash and verified docs/schema/MCP/playground cohort
**And** adoption cannot pass on a route that uses incompatible schema, docs, MCP, or renderer versions.

## Epic 6: Workflow Designer Consumer Documentation & Adoption


> **DOCUMENTATION-ONLY BOUNDARY (corrected 2026-10-09).** Epic 6 authors consumer documents by
> reading the current source, public APIs, schemas, manifests, and implemented behavior. Technical
> review establishes semantic accuracy. Existing parse, link, and type checks may be reused when they
> directly validate a document.
>
> Epic 6 does not create or rebuild designer, renderer, playground, extension, browser Guidelines,
> IntelliSense, host-support, release-status, probe/capture, registration, or standalone sample-app
> behavior merely to make documentation prose or an example true. If behavior is absent, the document
> states the limitation or omits the claim.
>
> Every completed consumer document is included in the artifact documentation index and is
> addressable through the existing MCP documentation surface. Minimal document metadata and MCP
> index/read wiring belong to Epic 7. BMAD planning artifacts remain planning inputs and are never
> consumer-facing documentation sources.

A developer who has never seen this product can find accurate documents for the implemented library, playground, extension, and MCP server, follow the relevant public contracts, and retrieve the same documents through MCP.

### Story 6.1: Publish the Consumer Documentation Manifest

**Requirements:** FR42, FR43, NFR21, NFR36, UX-DR21, UX-DR22

As a developer new to the Workflow Designer,
I want one manifest that identifies every consumer document and who it is for,
So that I can find the guidance I need without guessing which document is current.

**Acceptance Criteria:**

**Given** the consumer documentation set
**When** the manifest is read
**Then** it lists the fourteen named documentation subjects, the glossary, and the generated references with a stable document ID, title, audience, prerequisites, summary, and related topic IDs
**And** every listed document exists and every consumer document appears in the manifest.

**Given** a published document
**When** a technical reviewer checks it
**Then** its package names, public symbols, signatures, defaults, commands, limitations, and examples match the current source and public contracts
**And** unsupported behavior is stated as a limitation or omitted rather than implemented in this story.

**Given** the documentation source set
**When** it is reviewed for publication
**Then** no consumer document cites a planning artifact, story file, implementation artifact, or spec companion as its authority
**And** the story creates no browser Guidelines UI, assertion-level provenance records, host probes, or product behavior.

**Given** the completed manifest
**When** Epic 7 publishes the documentation bundle
**Then** the manifest and every listed document have stable MCP URIs and are discoverable from `bwd://index`.

### Story 6.2: Define the Twenty-Four Core Terms Once in a Glossary

**Requirements:** FR48, NFR26, UX-DR25

As a developer reading any chapter,
I want one definition per term tied to the code identifier it names,
So that I never have to guess whether two chapters mean the same thing by the same word.

**Acceptance Criteria:**

**Given** the glossary chapter
**When** it is read
**Then** it defines at minimum semantic token, theme style region, theme style property, shape geometry, sizing mode, shape id, content key, content slot, style key, connectivity key, semantic role, node-rule matcher, declaration index, specificity, endpoint specificity, rule trace, fallback reason, `RuleInputSnapshot`, `ContentContext`, `ContentResolution`, `DesignerProfile` vs `WorkflowDesign` vs `WorkflowDefinition`, release cohort, BOM hash, parity corpus, and TopicDocument
**And** each entry carries exactly one definition, the code identifier it corresponds to, and the list of chapters that use it.

**Given** a glossary term used in prose
**When** its first occurrence in each chapter is rendered
**Then** it is linked to its glossary entry and the definition is readable without navigating away from the chapter.

**Given** the glossary as the closed terminology source
**When** the terminology check runs
**Then** every defined term is used with exactly that spelling in every chapter
**And** no code identifier is renamed in prose
**And** a variant spelling of a glossary term fails the check with the file and line.

### Story 6.3: Review Documentation Claims Against the Current Implementation

**Requirements:** FR43, FR82, NFR22, NFR24, NFR25, NFR26, NFR34

As a consumer,
I want documentation claims reviewed against the current implementation,
So that names, examples, defaults, commands, and limitations describe the product I installed.

**Acceptance Criteria:**

**Given** a document that names a package, API, schema field, command, diagnostic, default, or limitation
**When** technical review is completed
**Then** the reviewer checks the claim against the current public source, schema, manifest, or implemented behavior
**And** records the reviewed commit or package version with the document.

**Given** a code or configuration example
**When** it is reviewed
**Then** every identifier is declared in the example or linked to an existing public document that defines it
**And** existing repository parsing or typechecking is used where it already fits, without adding product APIs, sessions, hosts, probes, or sample applications.

**Given** a generated document output
**When** an existing deterministic check already owns that output
**Then** the check continues to verify reproducibility
**And** no new validation platform, registry probe, host probe, or assertion-level provenance engine is introduced.

**Given** a proposed statement that the implementation does not support
**When** the document is corrected
**Then** the statement is removed or presented as a current limitation
**And** the documentation story does not implement the missing behavior.

### Story 6.4: State What the Workflow Designer Is and Where Its Boundary Falls

**Requirements:** FR44, NFR21, UX-DR23

As a developer evaluating the product,
I want the boundary stated in consumer terms before I write any code,
So that I do not build on a capability the designer does not provide or assume it is part of another product.

**Acceptance Criteria:**

**Given** the overview and rationale chapters
**When** they are read
**Then** they name the three separately versioned state contracts - `WorkflowDefinition` for workflow semantics, `WorkflowDesign` for per-workflow presentation, and `DesignerProfile` for portable visual policy
**And** they state that none of the three embeds or versions another.

**Given** the same chapters
**When** the exclusions section is read
**Then** it names the four UX-spine exclusions - no profile inspector, no relationship explorer, no provenance browser, no business-object editor - plus no condition evaluation
**And** each exclusion renders as a visually distinct **"not provided"** callout naming the reason and the alternative rather than being silently omitted (**CORRECTED 2026-10-05:** the label was `"not in this release"`; see UX-DR23's corrected wording. These five are **design exclusions** - the designer does not and will not provide them - so a label implying a later release was wrong about them in the opposite direction from a deferral.)

**Given** the product-identity statement
**When** it is read
**Then** it states that the Workflow Designer is not HexaSync and that HexaSync is at most a consumer of it
**And** it states that the HexaSync VS Code extension was decoupled at commit `a9d96dc` and is not a consumer of the designer at the documented commit
**And** no chapter brands the designer as a HexaSync feature or claims the designer is available inside the HexaSync IDE.

**Given** every capability sentence in these chapters
**When** technical review checks it against the current implementation
**Then** it names the artifact it is true of, and no sentence asserts a capability that the artifact does not provide.

### Story 6.5: Document Only Install Routes That Currently Exist

**Requirements:** FR49, FR50, FR125, NFR24, NFR35, UX-DR23

As a developer trying to obtain the product,
I want the install document to distinguish working routes from unavailable routes,
So that I do not follow an instruction that cannot resolve at the reviewed commit.

**Acceptance Criteria:**

**Given** the current package manifests, extension manifest, and published distribution metadata
**When** the install document is authored
**Then** it lists only routes that exist at the reviewed commit as working instructions
**And** every unavailable route is labelled as a current limitation with its reason and available alternative.

**Given** similarly named `@beehexa/hexasync-workflow-*` packages
**When** the warning section is read
**Then** it states that they are a separate, already-published product and are not Workflow Designer install targets.

**Given** current host prerequisites
**When** the document is reviewed
**Then** the VS Code engine range, required YAML extension, extension kind, package names, and peer requirements match the current manifests
**And** the document does not create or probe a missing registry, Marketplace, release, or host route.

**Given** an install line in any consumer document
**When** technical review finds that it does not resolve at the reviewed commit
**Then** the line is removed or labelled unavailable rather than made true by production or publication work inside this story
**And** registry publication and clean-machine qualification remain Epic 8 work.

### Story 6.6: Pick Exactly One Starting Package from a Per-Package Reference

**Requirements:** FR46, FR47, NFR21, NFR35

As a developer facing twelve packages,
I want each package to tell me what it is for and whether I should start there,
So that I can choose one entrypoint without reading source or guessing from the dependency graph.

**Acceptance Criteria:**

**Given** each of the eleven `@beehexa/workflow-designer-*` library packages - `-model`, `-profile`, `-core`, `-vue`, `-react`, `-vanilla`, `-sources`, `-docs`, `-intellisense`, `-mcp`, `-playground` - and the `@beehexa/workflow-designer-vscode` extension
**When** its README is read
**Then** it states the package purpose, what a consumer needs to know about it, its public exports, its peer requirements with exact ranges, its position in the one-way dependency graph `model -> profile -> core -> adapters -> playground/docs/mcp/intellisense -> extension`, and a link to the Guidelines chapter that covers it
**And** a gate fails if any of the twelve packages has no README.

**Given** the per-package classification
**When** the documentation is read
**Then** each of the twelve is declared as exactly one of consumer entrypoint, low-level extension point, or internal
**And** a reader can identify the single entrypoint package for each of Vue, React, and vanilla from that classification alone.

**Given** the domain-neutrality statement
**When** it is read
**Then** it is published qualified: true of `-model`, `-profile`, `-core`, `-vue`, `-react`, `-vanilla`, `-docs`, `-intellisense`, and `-mcp`, and false of `-playground`, which depends on `@beehexa/hexasync-template-engine`, and of `-sources`, which depends on `@beehexa/hexasync-template-frontend-flow` and `-worker-flow`
**And** no sentence states the claim unqualified.

**Given** the `-playground` package README
**When** it is read
**Then** it states that the package is a headless mount/session library and not an app, that its exports are `.`, `./packageVersion`, and `./profileFolderSession`, and that the shipped playground app is owned by the extension
**And** it does not instruct a reader to build the playground app from this package.

**Given** the out-of-scope note
**When** it is read
**Then** it names `@beehexa/hexasync-workflow-{vue,react,vanilla,playground,profile-flow}` and the `@beehexa/hexasync-template-*` family as deliberately not documented, with the reason stated as what it is - **they are a different product, separately published, not a part of the designer that is coming later** - and a gate fails the note on the strings "not in this release", "not yet", "planned", "future release" or "v1" (**VERIFIED AND RETAINED 2026-10-05:** this exclusion is correct and stays. Measured: all five `@beehexa/hexasync-workflow-*` names return HTTP 200 on the registry at `2610.4.7` as a pre-designer product, all five live on `origin/main` and none is a designer unit, and `c30edff` restored them byte-identical once already to undo exactly this confusion. This is a product-boundary exclusion, not a release deferral, and the reason wording above makes that unmistakable.) (**CORRECTED 2026-10-05:** the list previously also named `hexasync-workflow-{model,profile,core}`; no such packages exist at HEAD - only the five are real) (**CORRECTED 2026-10-06:** the five were named by the repository-relative path `packages/hexasync-workflow-{...}` and are now named by their published npm specifier `@beehexa/hexasync-workflow-{...}`, which is what the other family in the same sentence already used. This criterion governs **shipped consumer documentation**, and `shipped-artifact-self-containment-2026-10-05.md` forbidden item 1 bars a repository-relative `packages/...` path from any byte that reaches a consumer - who has no `packages/` directory. The exclusion, its stated reason and the five-string gate are unchanged; only the locator form is.)
**And** the note states the package versions the set was generated against and the release-cohort `bomHash`.

### Story 6.7: Document Current Host Capabilities and Known Limitations

**Requirements:** FR51, FR52, NFR33, NFR35, UX-DR23, UX-DR31

As a developer choosing where to run the designer,
I want a capability-by-host table based on current product data,
So that I can distinguish implemented, unavailable, and unmeasured behavior.

**Acceptance Criteria:**

**Given** current manifests, public contracts, and already-existing evidence
**When** the capability table is authored
**Then** every cell is labelled implemented, unavailable, or unmeasured and no cell is blank
**And** the text identifies the artifact and source data on which the label is based.

**Given** a combination for which no current data exists
**When** the table is reviewed
**Then** it is labelled unmeasured without inferring support or refusal
**And** this story creates no host probe, evidence collector, browser harness, or support-policy behavior.

**Given** an implemented host limitation
**When** it is documented
**Then** the limitation, reason, and available alternative are stated plainly.

### Story 6.8: Get One Workflow Rendering From Zero

**Requirements:** FR45, NFR25, NFR29, UX-DR26

As a developer with an empty project,
I want a quickstart that renders a workflow when I copy it exactly,
So that I have a working baseline before I learn any of the profile vocabulary.

**Acceptance Criteria:**

**Given** the quickstart chapter
**When** a reader follows it from the top with no prior designer knowledge
**Then** it reaches one rendered workflow using the shipped starter profile
**And** every step names the artifact it acts on and uses only install routes the release supports.

**Given** every code block in the chapter
**When** the CI extraction step compiles it
**Then** each block compiles against the shipped packages as written
**And** each `compile` call is awaited and supplies a non-optional `design`
**And** the chapter states that `compile` is asynchronous and that `compile` throws a `TypeError` if `design.nodes` is not an own data record.

**Given** each code block
**When** it is rendered
**Then** it is labelled with the package it imports from and the peer ranges it assumes
**And** it is copyable as one complete runnable unit rather than a fragment.

**Given** the chapter as installed
**When** it is opened with no network available
**Then** it renders completely from the installed artifact and performs no network fetch.

### Story 6.9: Learn the Shape of a Designer Profile Document

**Requirements:** FR53

As a developer about to author a profile,
I want the top-level document structure stated once,
So that I know which members are required before I learn what any of them mean.

**Acceptance Criteria:**

**Given** the profile-contract chapter
**When** the container section is read
**Then** it enumerates all eleven top-level `DesignerProfile` members - `schemaVersion`, `metadata`, `activeThemeId`, `fallbackContentKey`, `themes`, `tokens`, `shapes`, `nodeRules`, `connectivityRules`, `canvas`, `sampleWorkflows`
**And** it marks the ten required members, which are all but `fallbackContentKey`.

**Given** the same chapter
**When** the schema section is read
**Then** it names the nine `$defs` a reader will meet - `metadata`, `jsonValue`, `jsonObject`, `themeDeclaration`, `shapeDeclaration`, `nodeMatcher`, `nodeResult`, `nodeRule`, `connectivityRule`
**And** each name matches the emitted `designer-profile.schema.json` at the documented commit under the drift gate.

**Given** the limits section
**When** it is read
**Then** the published limits are drawn from `DESIGNER_PROFILE_LIMITS` and the identifier is spelled exactly that way
**And** no sentence presents `DesignerLimits/v1` as an importable identifier.

### Story 6.10: Look Up Any Authoring Vocabulary Entry Without Reading Source

**Requirements:** FR79, NFR22, NFR23, UX-DR27

As a developer authoring profile YAML,
I want one generated reference listing every legal key and its value type,
So that I can check a key I am about to write without opening the compiler.

**Acceptance Criteria:**

**Given** the authoring-vocabulary reference
**When** it is generated from the shipped constants and published with the release
**Then** it enumerates the five closed lists with their entry counts in the headings - 44 semantic tokens, 21 style regions, 22 style properties, 7 node-rule match fields, 8 content slots
**And** each row carries a value-type column.

**Given** the semantic-token tables
**When** they are rendered
**Then** they are grouped by key prefix - `canvas.*`, `node.*`, `typography.*`, `connection.*`, `handle.*`, `selection.*`, `focus.*`, `resize.*`, `diagnostic.*` - with the per-group counts 6, 13, 4, 5, 2, 1, 2, 2, 9 summing to 44
**And** the theme vocabulary version is stated.

**Given** the reference and the shipped constants
**When** the drift gate runs in the pull-request CI job
**Then** the committed reference byte-matches a regeneration at the current commit, and a mismatch fails the job
**And** the reference, the Guidelines chapters, the MCP resources, and the IntelliSense schema descriptions are compared on the TopicDocument/constant intermediate representation rather than on presentation formatting, and a parity mismatch is reported against the IR.

### Story 6.11: Style Every Region of Every Node Without Reading Source

**Requirements:** FR54, FR55, UX-DR33

As a developer theming the designer,
I want the two theme mechanisms documented separately with the node anatomy named once,
So that I can style any named region and know which mechanism actually reaches the renderer.

**Acceptance Criteria:**

**Given** the global-styling chapter
**When** the two mechanisms are read
**Then** [SUPERSEDED 2026-10-05] the 44 semantic token keys written under a theme's `tokens` and the 21 style regions x 22 style properties written under a theme's `styles` are documented as two distinct mechanisms
**And** the chapter states which reaches the renderer, citing that `ResolvedDesignerTheme` carries `{ id, tokens, styles }` flattened nearest-ancestor-last at the documented commit

**SUPERSEDED 2026-10-05:** The counts are right and the mechanism claim is wrong. `DESIGNER_THEME_STYLE_REGIONS` (`packages/workflow-designer-profile/src/designerTheme.ts:119-140`) does declare 21 regions and `DESIGNER_THEME_STYLE_PROPERTIES` (`:94-117`) does declare 22 properties, but `PROJECTED_THEME_STYLE_REGIONS` (`packages/workflow-designer-core/src/themeStyleProjection.ts:68`) carries only **7**, and of those 7 only **6** are consumed by any adapter: `canvas`, `node`, `connection`, `connectionLabel`, `nodePort` and `nodeResizeHandle`. `connectionMarker` is projected into a `marker` bucket that **zero** adapters read - `themeStyles.marker` has no hits in `workflow-designer-vanilla`, `-vue` or `-react` - and markers are painted from `connectionAppearance` instead. The remaining 14 regions have no adapter slot at all. Writing "21 regions x 22 properties" as a working mechanism would publish a falsehood about **15 of the 21**. Separately, `STYLE_PROPERTY_TO_CSS` maps only 18 of the 22 properties; the four `shadow*` properties are composed into one `boxShadow` by `projectShadow`, which is correct and is not a gap.

**This story is blocked on Story 1.11** and may not be published before it lands. Read the criterion as: **Then** the 44 semantic token keys and the 21 style regions x 22 style properties are documented as two distinct mechanisms, **And** the chapter states, per region, whether that region's `styles` reach a renderer, naming the regions that do and the regions declared non-projecting, as Story 1.11 leaves them - with a gate that compares the chapter's per-region table against `PROJECTED_THEME_STYLE_REGIONS` and the adapters' consumed buckets and fails on any disagreement - **And** the chapter states that `ResolvedDesignerTheme` carries `{ id, tokens, styles }` flattened nearest-ancestor-last at the documented commit, **And** it states that the four `shadow*` properties are composed into one `boxShadow` rather than projected individually. If Story 1.11 has not landed, the chapter must publish the measured per-region truth above rather than the aggregate count.
**And** it states that five tokens take a number - `node.radius`, `typography.fontSize`, `typography.fontWeight`, `typography.lineHeight`, `connection.strokeWidth` - that `focus.ringStyle` takes one of `none|solid|dashed|dotted|double`, that `typography.fontFamily` takes a font family, and that 8 of the 22 style properties take a number.

**Given** the inheritance section
**When** it is read
**Then** it documents inheritance as single-parent and acyclic, states that a parent may be a built-in base or another custom theme provided every chain terminates at a built-in base, names the two built-in bases `light` and `dark`, and lists the five rejection conditions - unknown region, unknown style property, missing parent, two parents, inheritance cycle.

**Given** the node anatomy
**When** it is published
**Then** it appears exactly once as a labelled diagram naming all ten semantic regions - shell, leading icon, eyebrow, title, description/content, trailing icon, badges, ports, resize handles, diagnostic badge - and the eight content slots
**And** every styling and override chapter references that one diagram rather than redrawing it, verified by a gate on duplicate anatomy figures.

**Given** the per-node styling question
**When** the chapter is searched
**Then** it does not claim a profile-level per-node style override, a shape-style stage, a rule-style stage, an instance-style stage, or an interaction-state stage, none of which exist at the documented commit
**And** it does not publish the 260x76 default-rectangle or 40px leading-icon-well measurements, which are absent from shipped code.

### Story 6.12: Choose and Size Any of the Ten Node Shapes

**Requirements:** FR58

As a developer declaring shapes,
I want every geometry and sizing field documented with its bounds,
So that I can declare a shape that validates on the first attempt.

**Acceptance Criteria:**

**Given** the shapes chapter
**When** the geometry section is read
**Then** it documents all ten v1 geometries - `rectangle`, `square`, `triangle-up`, `triangle-right`, `triangle-down`, `triangle-left`, `diamond`, `ellipse`, `circle`, `hexagon`
**And** it documents the three declaration members `geometry`, `sizing`, and `contentKey`.

**Given** the sizing section
**When** it is read
**Then** it documents the `fixed` mode with its exact `width` and `height` and the `resizable` mode with `initialWidth`, `initialHeight`, and the optional `minWidth`, `minHeight`, `maxWidth`, `maxHeight`
**And** it publishes the dimension bounds from the shipped limits
**And** it states that a fixed node exposes no resize behavior.

**Given** each documented geometry
**When** the shapes-catalog constant is regenerated under the drift gate
**Then** the chapter's list byte-matches the shipped catalog and a mismatch fails the job.

### Story 6.13: Follow One Step All the Way to Its Resolved Appearance

**Requirements:** FR56, FR57, UX-DR32

As a developer whose node rendered as the wrong shape,
I want the resolution chain as a numbered walkthrough with one worked example,
So that I can tell exactly which rule won and why without instrumenting the compiler.

**Acceptance Criteria:**

**Given** the type-resolution chapter
**When** the chain is read
**Then** it is presented as a normative numbered five-step section: (1) only the seven step fields `id`, `key`, `type`, `displayType`, `provider`, `next`, `rootStep` are matchable; (2) a matcher declares one or more of those seven against an exact scalar, all declared fields must match, equality is strict and case-sensitive, an absent field never matches, and winners are ordered `priority:desc` then `specificity:desc` then `declarationIndex:asc` then `ruleId:asc` with the JSONata branch carrying specificity zero; (3) the winning rule yields `result.shapeId`, which must name a shapes-catalog key, with `default` on no match and `unknown` on invalid or failed evaluation, so a profile declaring node rules must declare both; (4) connectivity rules select only on `sourceShapeId` and `targetShapeId`, each optional and at least one required, an omitted endpoint being a wildcard, so an arrow cannot be selected by step field, `semanticRole`, `connectivityKey`, label, or route kind; (5) the winning connectivity rule supplies colour, edge path and stroke, marker form and placement, and source and target handle forms, ordered `priority:desc` then `endpointSpecificity:desc` then `declarationIndex:asc` then `ruleId:asc`, falling back to the active theme's connection tokens.

**Given** the same chapter
**When** the worked example is read
**Then** one example is carried end to end - a step, the rule that matched it, the resulting `shapeId`, the connectivity selector that then matched, and the resolved appearance
**And** the example's inputs and outputs are drawn from the `node-rules` TopicDocument's normative `$.typeResolutionChain`.

**Given** the open-string section
**When** it is read
**Then** it states explicitly that `DesignerProfile` schema version 1 has no fixed node-type enum and no fixed edge-type enum and that none is planned in the profile schema contract, which selects by `shapeId` and node rules instead (**CORRECTED 2026-10-05:** read "none is planned in the profile schema contract" for "none is planned for v1". The absence of a type enum is a design decision about `schemaVersion: 1`, not deferred work, and no requirement in this inventory asks for one - FR8, FR11 and FR56 route typing through matchers and `shapeId`. `v1` elsewhere in this story names the profile **schema version**, not a release.)
**And** that `shapeId`, `semanticRole`, `contentKey`, `styleKey`, and `connectivityKey` are open author-defined bounded strings
**And** that only `shapeId` is checked referentially against the shapes catalog
**And** that at the documented commit only `shapeId` and `contentKey` are consumed while `semanticRole`, `styleKey`, and `connectivityKey` are validated and carried for host use and read by no compiler or renderer stage - in particular that `styleKey` selects no theme style (**CORRECTED 2026-10-05:** read "at the documented commit" for "in v1". This is present-tense code reality and must still be published as such; the previous wording implied a release boundary after which it would change.)

**Given** the `WorkflowStep` description used by the example
**When** it is read
**Then** it lists exactly the seven optional members `id`, `key`, `type`, `displayType`, `provider`, `next`, `rootStep`, with `WorkflowDefinition` adding `entryStepIdentity?`
**And** it does not publish a required `name` or any of the dialect fields `data`, `input`, `inputs`, `metadata`, `true`, `false`, `cases`, `onFailure`, `onCancelled`, `events`.

### Story 6.14: Control Arrow Appearance and Initial Canvas Layout

**Requirements:** FR59, FR60

As a developer styling connections,
I want the closed appearance vocabularies verbatim and the canvas contract stated,
So that I can pick a legal value for every edge field and know what the layout engine will do with my canvas block.

**Acceptance Criteria:**

**Given** the connectivity chapter
**When** the vocabulary section is read
**Then** it documents the five closed vocabularies verbatim - edge paths `straight`, `orthogonal`, `rounded-orthogonal`, `smooth-step`, `bezier`; strokes `solid`, `dashed`, `dotted`, `dash-dot`; marker forms `none`, `closed-triangle`, `open-chevron`, `diamond`, `circle`, `bar`; marker placements `start`, `end`, `both`; handle forms `circle`, `square`, `diamond`, `pill`, `triangle`
**And** it states that one resolved colour applies unchanged to the edge, the marker, the source handle, and the target handle.

**Given** the layout and canvas chapter
**When** it is read
**Then** it states that `$.canvas` is carried as bounded canonical JSON that the compiler validates but does not interpret, and that the renderer adapters read it
**And** it states that the only layout engine accepts exactly two directions, `right` and `down`.

**Given** the documented vocabularies
**When** the drift gate regenerates them from the shipped constants
**Then** every entry and count byte-matches and a mismatch fails the pull-request job.

### Story 6.15: Override Node Content Without Breaking the Shell or the Trust Boundary

**Requirements:** FR61, FR62, FR63

As a developer putting my own content inside a node,
I want content precedence, the slot order, and the trust boundary stated,
So that I can register content that renders where I expect and cannot be turned into an injection path.

**Acceptance Criteria:**

**Given** the override chapter
**When** the precedence section is read
**Then** it documents content resolution precedence as inline, then custom, then shape, then global
**And** it enumerates the eight content slots in draw order - `full-content`, `leading-icon`, `trailing-icon`, `eyebrow`, `title`, `body`, `badges`, `footer`
**And** it states that `full-content` suppresses the other seven
**And** it references the single node-anatomy diagram rather than redrawing it.

**Given** the same chapter
**When** the what-does-not-exist section is read
**Then** it states that a profile-level per-node style override does not exist at the documented commit (**CORRECTED 2026-10-05:** read "at the documented commit" for "in v1"; the fact is present-tense code reality, not a deferral.)
**And** it states that any per-node styling a reader finds belongs to the separate legacy `presentationRules` mechanism, which is not part of the profile contract.

**Given** the trust-boundary section
**When** it is read
**Then** it states that registrations are trusted host code and not sandboxed plugins
**And** that workflow values are rendered as escaped text and are never turned into templates, executable code, dynamic imports, raw HTML or SVG, or network requests
**And** that remote URLs, data URLs, raw markup, and arbitrary file or command schemes are denied by default.

### Story 6.16: Mount the Designer in a Vue Application

**Requirements:** FR64, NFR25, UX-DR26

As a Vue developer,
I want one complete runnable mount example with the exact peers,
So that I can embed the designer in my own app without reverse-engineering the adapter.

**Acceptance Criteria:**

**Given** the Vue chapter
**When** the mount example is read
**Then** it is a complete runnable example using `@beehexa/workflow-designer-vue` and states its exact peer ranges `vue ^3.5.0` and `@vue-flow/core ^1.47.0`
**And** it shows profile compilation, `await compile({ profile, workflow, design, registrations })`, and component registration under a content key
**And** it shows the Vue-native form of each interaction hook as emits plus a component ref.

**Given** every block in the chapter
**When** CI compiles it against the shipped packages
**Then** it compiles as written, awaits `compile`, and supplies a `design`
**And** each block is labelled with its import package and assumed peer ranges and is copyable as one complete unit.

**Given** the chapter's install line
**When** the forbidden-claim lint runs
**Then** the chapter obtains the package by a supported route only and no `npm install` or `yarn add` of an unpublished name appears.

### Story 6.17: Mount the Designer in a React Application

**Requirements:** FR65, NFR25, UX-DR26

As a React developer,
I want the same mount example in React idiom with the exact peers,
So that I can embed the designer without translating Vue code.

**Acceptance Criteria:**

**Given** the React chapter
**When** the mount example is read
**Then** it is a complete runnable example using `@beehexa/workflow-designer-react` and states its exact peer ranges `react ^19.0.0`, `react-dom ^19.0.0`, and `@xyflow/react ^12.11.6`
**And** it shows profile compilation, `await compile({ profile, workflow, design, registrations })`, and component registration under a content key
**And** it shows the React-native form of each interaction hook as callback props plus `ref`/`onReady`.

**Given** every block in the chapter
**When** CI compiles it against the shipped packages
**Then** it compiles as written, awaits `compile`, and supplies a `design`
**And** each block is labelled with its import package and assumed peer ranges and is copyable as one complete unit.

**Given** the chapter's install line
**When** the forbidden-claim lint runs
**Then** the chapter obtains the package by a supported route only and no `npm install` or `yarn add` of an unpublished name appears.

### Story 6.18: Mount the Designer With Plain DOM and Translate Between Frameworks

**Requirements:** FR66, NFR25, UX-DR26

As a developer on no framework, or moving between two,
I want the vanilla adapter documented alongside a parity table,
So that I can embed with plain DOM and map any capability across all three adapters.

**Acceptance Criteria:**

**Given** the vanilla chapter
**When** the mount example is read
**Then** it is a complete runnable example using `@beehexa/workflow-designer-vanilla` and states that the package declares no peer dependencies
**And** it shows constructor and update input, DOM callbacks, and `getDesigner`
**And** it awaits `compile` and supplies a `design`.

**Given** the parity section
**When** it is read
**Then** it publishes the five-capability x three-framework parity table so a reader can translate any capability between Vue, React, and vanilla
**And** no cell is blank.

**Given** every block in the chapter
**When** CI compiles it against the shipped packages
**Then** it compiles as written and is labelled with its import package and assumed peer ranges.

### Story 6.19: Start, Open, and Stop the Playground, and Know What It Is Not

**Requirements:** FR67, NFR21, UX-DR23

As a developer trying the designer before embedding it,
I want the playground chapter to tell me how to run it and what it actually contains,
So that I do not look for a renderer switch, a parity view, or a studio that is not in the shipped app.

**Acceptance Criteria:**

**Given** the playground chapter
**When** the lifecycle section is read
**Then** it documents how to start, open, and stop the playground from the extension
**And** it documents the readiness and forwarding model a reader will observe - ephemeral loopback port, opaque forwarded URI, one-time bootstrap token, fixed startup timeout, and process-tree shutdown.

**Given** the renderer statement
**When** it is read
**Then** it states precisely that the shipped playground app uses the vanilla renderer only, citing that the app imports `@beehexa/workflow-designer-core` and `-vanilla` exclusively and enforces its own framework ban
**And** no sentence instructs a reader to switch the playground between vanilla, Vue, and React or to compare renderers side by side in the app
**And** no sentence suggests verifying a Vue or React configuration in the playground.

**Given** the library-only section
**When** it is read
**Then** it names the capabilities that exist in `@beehexa/workflow-designer-playground` rather than in the app - the parity session `createPlaygroundParitySession` and `comparePlaygroundParityCorpus`, the synchronized renderer modes, and the eleven `PlaygroundWorkspaceDestinationId` values `workbench`, `workflow-composer`, `theme-studio`, `shape-studio`, `node-rule-studio`, `connectivity-studio`, `content-preview`, `import-export`, `storage`, `diagnostics`, `guidelines`
**And** [SUPERSEDED 2026-10-05] each is published as a visually distinct "not in this release" callout against the app, naming the library as the alternative
**And** every capability sentence in the chapter names the artifact it is true of.

**SUPERSEDED 2026-10-05:** The callout label is wrong, and only the label. Every one of these eleven destinations, the parity session and the synchronized renderer modes **ship and are tested today** in `packages/workflow-designer-playground/src/playgroundWorkspace.ts` and its parity specs - they are present in the release, in the library. Labelling them "not in this release" tells a reader they are coming later, which defers nothing but misdescribes eleven shipped capabilities, and it misapplies UX-DR23, which governs capabilities the release genuinely does not provide. This is NFR21 artifact-scoping, not a release boundary.

Read the criterion as: **And** each is published as a visually distinct **"library capability, not an app feature"** callout, naming `@beehexa/workflow-designer-playground` as where the capability lives and how to reach it from a host application, and stating that the capability is present in this release in that artifact. **And** no callout in this chapter uses the words "not in this release", "not yet", "planned", "future release" or "v1" about any of the eleven destinations, the parity session, or the renderer modes - a gate fails the chapter on any of those strings inside a playground callout. **And** every capability sentence in the chapter names the artifact it is true of.

### Story 6.20: Lay Out a Profile Folder on Disk

**Requirements:** FR68

As a developer putting a profile under version control,
I want the on-disk workspace layout documented including which directories do nothing,
So that I do not author files that no code will ever read.

**Acceptance Criteria:**

**Given** the profile-folder chapter
**When** the layout section is read
**Then** it documents `designer.yaml` as the profile document and `samples/<id>.yaml` as sample workflows
**And** it documents `.hexasync-profile-workspace` as the private staging directory.

**Given** the `rules/` and `themes/` directories
**When** they are described
**Then** the chapter states that they are admitted path shapes that nothing writes, parses, or validates, and that they therefore have no schema and no declared root shape
**And** no sentence presents a file under either as schema-backed, validated, or IntelliSense-associated.

**Given** the bundle projection
**When** it is described
**Then** the chapter states that the codec rejects any member that is not `designer.yaml` or `samples/<id>.yaml`, and that a sample member the host did not write is refused rather than dropped.

### Story 6.21: Drive the Designer From the VS Code Command Palette

**Requirements:** FR69

As a developer using the extension,
I want every contributed command listed with its id and title,
So that I can find and bind every entrypoint without opening the manifest.

**Acceptance Criteria:**

**Given** the extension-reference chapter
**When** the command table is read
**Then** it enumerates all thirteen contributed commands by id and title - `startPlayground`, `stopPlayground`, `openPlayground`, `validateProfile`, `importProfile`, `exportProfile`, `reloadProfile`, `openProfileFolder`, `installIntellisensePack`, `registerMcp`, `runMcpDoctor`, `openGuidelines`, `showStatus` - all under the `beehexa.workflowDesigner.*` prefix
**And** the table byte-matches the extension manifest under the drift gate.

**Given** the settings section
**When** it is read
**Then** it states that the extension contributes no `configuration` section, so there are no settings to tune.

**Given** the contributions section
**When** it is read
**Then** it documents the contributed `mcpServerDefinitionProviders` entry `beehexa.workflowDesignerMcp` and its display name
**And** it documents the `onStartupFinished` activation behavior plus one `onCommand:` activation per command.

### Story 6.22: Get YAML Completion for a Profile, and Know Why Some Files Get None

**Requirements:** FR70, FR71

As a developer authoring profile YAML in VS Code,
I want the IntelliSense Pack's schemas, globs, and coverage documented,
So that I can tell a correctly skipped association from a broken install.

**Acceptance Criteria:**

**Given** the IntelliSense chapter
**When** the schema section is read
**Then** it documents the two emitted schemas `designer-profile.schema.json` and `sample-workflow.schema.json`, their install subpath `.beehexa/workflow-designer/intellisense`, the exact globs they are associated to - `**/designer.yaml` for the profile, and `**/samples/*.yaml` and `**/samples/*.yml` for samples - and the ownership-by-subpath merge into `yaml.schemas`.

**Given** the coverage section
**When** it is read
**Then** it publishes the full eight-family coverage statement - Designer Profile, theme, layout, node rule, connectivity, content, template, sample workflow - and for each says whether it has its own document, is a section of `designer.yaml` reached through a named `$ref`, or is absent from the contract entirely
**And** it states that two families have their own document, five are `$ref`-reached sections of `designer.yaml`, and `template` is absent from the contract
**And** no sentence claims that IntelliSense covers eight file families as eight documents.

**Given** the per-family capability section
**When** it is read
**Then** it states what a developer gets per family - completion, hover, diagnostics, and Ctrl+Space
**And** it explains why opening `themes/*.yaml` or `rules/*.yaml` yields no completion, so a reader can distinguish a deliberately skipped association from a failed install.

### Story 6.23: Look Up Any Diagnostic Code by Topic in a Generated Reference

**Requirements:** FR79, NFR22, NFR23, NFR34, UX-DR24

As a developer staring at a diagnostic code,
I want one generated reference with every code and a plain-language meaning,
So that I can find out what a code means without searching the catalogue source.

**Acceptance Criteria:**

**Given** the diagnostics reference
**When** it is generated from the shipped catalogue and published with the release
**Then** it enumerates every catalogue entry grouped by Guidelines topic with the catalogue version stated
**And** the group counts match the shipped catalogue - `connectivity`, `storage`, `import-export`, `customization`, `node-rules`, `playground`, `host-integration`, `onboarding`, `inline-content` - summing to the full catalogue size
**And** each entry carries a plain-language meaning.

**Given** each documented code
**When** the reference is rendered
**Then** the code is an addressable anchor reachable by a direct link
**And** a reader holding a code can land on its entry in one navigation.

**Given** the reference and the shipped catalogue constant
**When** the drift gate runs in the pull-request CI job
**Then** the committed reference byte-matches a regeneration at the current commit and a mismatch fails the job
**And** the reference is compared against the Guidelines chapters and the MCP catalogue on the TopicDocument/constant intermediate representation rather than on presentation formatting
**And** a code renamed or re-used without a catalogue version bump fails the gate.

### Story 6.24: Resolve a Failure From Its Code, Its Topic, or Its Symptom

**Requirements:** FR80, UX-DR24, UX-DR28

As a developer whose render failed,
I want a troubleshooting chapter I can enter three ways with one fixed entry shape,
So that I can act on a failure whether I have a code, a topic, or only a symptom.

**Acceptance Criteria:**

**Given** the troubleshooting chapter
**When** its navigation is used
**Then** it is navigable by diagnostic code, by Guidelines topic, and by symptom
**And** every diagnostic code anchor in the diagnostics reference links directly into the corresponding troubleshooting entry.

**Given** any troubleshooting entry
**When** it is read
**Then** it follows one fixed shape - symptom, cause, what to change, and the related Guidelines topic - in that order
**And** a gate fails for any entry missing one of the four parts.

**Given** the non-code failure states
**When** the chapter is read
**Then** it documents the six folder states `read-only`, `dirty`, `externally-changed`, `conflict`, `staging`, `saved`
**And** it documents the conflict overwrite bounded-retry behavior, including that a retry re-confirms if the folder moved again
**And** it documents the ten failure states named in UX-DR16 - empty workflow, missing identity, missing route, ambiguous syntax, reflection failure, invalid profile, wrong-version import, stale topology, missing registry, rule timeout
**And** it documents the extension profile-command no-target and state-unavailable conditions.

### Story 6.25: Find Every Consumer Document From One Index

**Requirements:** FR81, NFR36, UX-DR29

As a consumer,
I want one index of every consumer document,
So that I can navigate the documentation without searching a repository.

**Acceptance Criteria:**

**Given** the consumer documentation index
**When** it is read
**Then** it lists every chapter, package README, generated reference, best-practice document, example document, and use-case document
**And** each entry carries a stable artifact-local locator or MCP URI that resolves to the document.

**Given** the index contents
**When** technical review runs
**Then** no entry points to a planning artifact, story file, implementation artifact, spec companion, checkout path, or machine-local path
**And** an evidence-audit inventory is not required for consumer navigation.

### Story 6.26: Read the Documentation Offline From the Owning Artifact

**Requirements:** FR42, NFR27, NFR29, UX-DR21

As a consumer,
I want the documents available from the installed artifact without a network fetch,
So that MCP and local documentation remain usable offline.

**Acceptance Criteria:**

**Given** the installed documentation artifact
**When** its manifest and documents are read
**Then** every document and required local asset resolves from that artifact with no network fetch.

**Given** the MCP knowledge surface
**When** the documentation index and an indexed document are read
**Then** the existing text/Markdown transport returns the complete document
**And** no browser Guidelines application, script/style bundle, transfer-budget programme, or viewer accessibility qualification is created by this story.

**Given** a retained figure
**When** the document is reviewed
**Then** the figure resolves locally and has a caption and alternative text.

### Story 6.27 [RETIRED 2026-10-09]: Capture the Real Product for Every Visible Chapter

**Requirements:** FR93, NFR38, UX-DR35

Retired by `sprint-change-proposal-2026-10-09.md`. Mandatory screenshots, Playwright capture infrastructure, real VS Code host capture, pixel checks, and screenshot freshness gates are not required to author accurate documents. Existing useful figures may be retained under Story 6.26 with local resolution, captions, and alternative text.

### Story 6.28 [RETIRED 2026-10-09]: Build Automated Readability and Diagram Gates

**Requirements:** FR94, NFR37, UX-DR27, UX-DR34

Retired by `sprint-change-proposal-2026-10-09.md`. Concise outcomes, useful summaries, vocabulary tables, and diagrams remain editorial requirements for the relevant documents. Epic 6 does not create an ARI scoring system, banned-construction engine, mandatory Mermaid gate, or second documentation validation platform.

### Story 6.29: Provide a Non-Coding Reading Path

**Requirements:** FR95, NFR37, UX-DR22, UX-DR36

As someone who evaluates and configures this product but does not write code,
I want one labelled documentation path through the existing product,
So that I can understand and try it without reading TypeScript.

**Acceptance Criteria:**

**Given** the documentation manifest
**When** a non-coding reader opens it
**Then** it identifies an ordered path through the product overview, installation, playground, and profile customization documents
**And** it marks documents outside that path.

**Given** the path
**When** it is read end to end
**Then** its steps use existing playground, extension, and YAML capabilities
**And** they do not require the reader to write or understand application code.

**Given** a technical term or identifier on the path
**When** it first appears
**Then** it carries a plain-language explanation or a glossary link
**And** technical and editorial review confirm the path is understandable without adding a readability-scoring subsystem.

### Story 6.30: Install and Configure the MCP Knowledge Base From One Document

**Requirements:** FR25, FR96, FR76, NFR15, UX-DR23

As a developer or technically confident non-developer,
I want one MCP installation and configuration document,
So that I can configure a currently supported client without assembling instructions from several sources.

**Acceptance Criteria:**

**Given** the current MCP package, client registration constants, and supported install routes
**When** the document is authored
**Then** it gives complete commands, configuration file paths, file contents, and expected results for one current route
**And** variations for other current clients are clearly separated.

**Given** a route that does not exist at the reviewed commit
**When** the document discusses it
**Then** it is labelled unavailable with its reason and available alternative
**And** this story does not publish a package, add a registration path, or create a client probe to make the route work.

**Given** the existing Doctor and MCP read behavior
**When** the verification section is read
**Then** it explains how to run the Doctor, interpret its documented checks, and perform one baseline MCP read
**And** the description is reviewed against current source without requiring a new host harness or capture run.

### Story 6.31 [MERGED INTO 6.5 ON 2026-10-09]: Make Every Install Line Resolve

**Requirements:** FR125

Story 6.5 owns the documentation outcome: publish only install lines that resolve at the reviewed commit and state unavailable routes as limitations. Registry publication, cohort qualification, and clean-machine execution remain Epic 8 work. No separate implementation story or registry-probe gate remains.

### Story 6.32 [RETIRED FROM EPIC 6 ON 2026-10-09]: Enrich IntelliSense From Documentation

**Requirements:** FR126

Retired from the documentation epic by `sprint-change-proposal-2026-10-09.md`. Joining documentation prose into generated IntelliSense schemas is a product enhancement, not a prerequisite for authoring or serving documents through MCP. It requires separate approval and must not block Epic 6, Epic 7, or release-documentation work.

## Epic 7: Workflow Designer MCP Documentation Delivery

> **DOCUMENTATION-ONLY BOUNDARY (corrected 2026-10-09).** Epic 7 publishes the documents authored
> in Epic 6 and Story 7.12 through the existing MCP knowledge surface. Allowed implementation is
> limited to authored documents, stable document IDs, minimal classification metadata, index entries,
> deterministic serialization, URI closure, and the read-path change required to return an indexed
> document. Existing parse, link, serialization, and transport-contract checks may be reused.
>
> This epic does not create or rebuild designer, renderer, playground, extension, browser Guidelines,
> IntelliSense, client-registration, release-status, support-policy, host-probe, capture, publication,
> or standalone sample-application behavior merely to make documentation true. Source review and
> technical review establish semantic accuracy; generation verifies delivery consistency only.

An AI client reads `bwd://index`, discovers the complete document surface, and retrieves every advertised document through the existing MCP text/Markdown transport.

### Story 7.1 [MOVED TO EPIC 8 ON 2026-10-09]: Report the Real Release Cohort

**Requirements:** FR78

Changing `bwd_version_status`, release-cohort resolution, or extension/MCP version comparison is runtime and release work. It is not required to author or serve documentation and no longer belongs to Epic 7.

### Story 7.2: Serialize the Authored Knowledge Bundle Deterministically

**Requirements:** FR74, NFR30

As a consumer comparing two copies of the same documentation bundle,
I want unchanged authored inputs to produce unchanged bytes,
So that delivery drift is visible without treating generation as proof that the prose is true.

**Acceptance Criteria:**

**Given** the authored documents, minimal document metadata, and existing shipped constants used by the bundle
**When** the existing generator runs twice with unchanged inputs
**Then** the serialized bundle is byte-identical and contains no timestamp, locale-dependent ordering, absolute path, or machine-local value.

**Given** a document-content change
**When** the bundle is regenerated
**Then** the changed document and content hash change deterministically
**And** semantic accuracy remains the responsibility of technical review under Story 6.3.

### Story 7.3: Discover the Complete Document Surface From `bwd://index`

**Requirements:** FR72, UX-DR30

As an AI client that knows no Workflow Designer URI in advance,
I want one read of `bwd://index` to list the complete addressable surface,
So that I never guess a URI.

**Acceptance Criteria:**

**Given** the shipped knowledge bundle
**When** `bwd://index` is read
**Then** it lists every published consumer document, resource, tool, prompt, topic, example, best-practice document, and use-case document with its stable URI and MIME type
**And** it instructs the client to fetch no URI that it does not list.

**Given** a document added to or removed from the bundle
**When** the index is regenerated
**Then** the index is derived from the same document registry and its counts match the listed entries.

### Story 7.4: Keep the MCP Document Link Graph Closed

**Requirements:** FR73, NFR32

As an AI client answering one narrow question,
I want each addressable unit to resolve as its own document,
So that I can fetch only the guidance I need.

**Acceptance Criteria:**

**Given** the index and its outbound document links
**When** URI closure is checked
**Then** every advertised document is reachable from the index and every document link resolves
**And** a failure names the source document and URI.

**Given** any document read
**When** the MCP response is inspected
**Then** it returns exactly one text content part using the existing JSON-text or Markdown contract
**And** domain failures retain the existing `isError: true` result shape.

### Story 7.5 [RETIRED 2026-10-09]: Run a Documentation-Owned MCP Performance Campaign

**Requirements:** NFR31

Retired by `sprint-change-proposal-2026-10-09.md`. Existing MCP transport SLOs remain system-level constraints, but documentation delivery does not create host latency probes, evidence artifacts, growth ratchets, or a separate performance programme.

### Story 7.6: Document the Current MCP Contract Surface

**Requirements:** FR75

As a developer wiring an AI client to the Workflow Designer,
I want one document that lists the server contract implemented at the reviewed commit,
So that I can see the resources, tools, prompts, examples, protocol revision, and executables without reading server source.

**Acceptance Criteria:**

**Given** the current MCP server exports and constants
**When** the contract document is authored
**Then** it lists the implemented resources, tools, prompts, examples, protocol revisions, server name, and executable entry points with their stable identifiers
**And** technical review confirms the lists against current source.

**Given** the contract document
**When** it is published
**Then** it has a stable URI, appears in `bwd://index`, and is readable through the existing MCP document path
**And** this story does not add or rename a contract item.

### Story 7.7: Document the Existing Doctor Checks

**Requirements:** FR76

As a developer reading a Doctor result,
I want each existing check documented in execution order,
So that I understand pass, fail, and `could-not-measure` outcomes.

**Acceptance Criteria:**

**Given** the Doctor implementation at the reviewed commit
**When** the Doctor document is authored
**Then** it lists the implemented stable check IDs in their source-defined order and explains each outcome and next action
**And** technical review confirms the text against current source.

**Given** this documentation story
**When** an undocumented or changed Doctor behavior is found
**Then** the document reflects the current behavior or states the limitation
**And** the story does not change Doctor, add checks, or create probes.

### Story 7.8: Document the Current Client Matrix

**Requirements:** FR77, UX-DR31

As a developer choosing an AI client,
I want the current matrix to distinguish measured, unmeasured, and unsupported combinations,
So that I do not infer support from missing data.

**Acceptance Criteria:**

**Given** the client profiles, registration constants, manifests, and already-existing matrix data
**When** the matrix document is authored
**Then** it explains the current support classes, client configuration format, configuration path, and known platform/version data
**And** no cell is blank: absent evidence is labelled unmeasured rather than inferred.

**Given** Epic 7's documentation boundary
**When** the matrix is completed
**Then** no client probe, evidence collector, registration branch, engine change, or support-policy behavior is added
**And** runtime support-policy changes remain owned outside this epic.

### Story 7.9: Serve Every Indexed Document Through MCP

**Requirements:** FR122

As an AI client that has read `bwd://index`,
I want every advertised URI to return its document,
So that the index is a truthful entry point.

**Acceptance Criteria:**

**Given** the document registry used to generate `bwd://index`
**When** an advertised URI is read through the real MCP request handler
**Then** the corresponding document body is returned through the existing text/Markdown transport
**And** the index and served document set are derived from the same registry.

**Given** all advertised document URIs
**When** the MCP documentation smoke runs
**Then** every URI returns a body and no unadvertised implementation-only document is required to navigate the set
**And** the change is limited to the document index/read path; no product, host, registration, or probe behavior is added.

### Story 7.10: Keep Machine-Local Paths Out of Shipped Documents

**Requirements:** FR123

As a consumer reading shipped documentation,
I want every locator to be stable outside the build machine,
So that the document never sends me to a developer's checkout.

**Acceptance Criteria:**

**Given** the authored documents and generated index metadata
**When** the existing static content check runs
**Then** no consumer-facing locator contains an absolute checkout path, home-directory path, `file:///` build-machine path, or unshipped repository path
**And** a failure names the document and offending locator.

**Given** detailed vendor-only evidence
**When** consumer documents are authored
**Then** they use a stable document ID or plain-language limitation rather than exposing the vendor path
**And** this story does not create or modify an evidence collector.

### Story 7.11: State Current Client Limitations Without Changing Support Behavior

**Requirements:** FR124, FR130, UX-DR40

As a consumer configuring an MCP client,
I want documentation to state what is measured, unmeasured, and unsupported before installation,
So that I can choose a current route without discovering a vendor limitation after the fact.

**Acceptance Criteria:**

**Given** the current client matrix and manifests
**When** the limitations document is authored
**Then** it states the combinations represented by current data and labels all other combinations unmeasured unless current product data explicitly marks them unsupported
**And** it gives the current alternative where one exists.

**Given** this documentation story
**When** a mismatch between a manifest and support data is found
**Then** the mismatch is documented and handed to the runtime/support owner
**And** Epic 7 does not modify client registration, platform admission, `engines`, evidence rows, collectors, tests of admission behavior, or support policy.

### Story 7.12: Publish Best Practices, Examples, and Use Cases as Documents

**Requirements:** FR127, FR128

As an AI client asked how to use the Workflow Designer well,
I want addressable best-practice, example, and use-case documents,
So that I can answer from reviewed product guidance instead of inventing it.

**Acceptance Criteria:**

**Given** the documentation bundle
**When** this story completes
**Then** it contains named Best Practices, Examples, and Use Cases documents
**And** each document identifies the existing package, public API, schema, command, or implemented behavior it describes.

**Given** an example document
**When** technical review checks it against current public contracts
**Then** every identifier is declared in the document or linked to an existing public document that defines it
**And** unsupported or internal-only setup is not presented as a consumer starting point.

**Given** a best-practice or use-case document
**When** it is published
**Then** it has a stable URI, appears in `bwd://index`, and is readable through the existing MCP document path
**And** any classification metadata added is limited to what the existing index needs to label and serve the document.

**Given** the documentation-only boundary
**When** the story is implemented
**Then** it does not build or modify the workflow designer, renderers, playground, extension behavior, client registration, host support, release publication, probe/capture infrastructure, or standalone runnable projects
**And** Story 9.14 is not a prerequisite; existing public examples may be referenced without creating a new application to validate prose.

## Epic 8: Publish, Deliver and Install the Workflow Designer

> **DEVELOPMENT-ONLY SCOPE CHANGE 2026-10-11 (user Jazz).** This epic's delivery mandate - default-branch
> landing, npm registry publication, GitHub Release asset and Marketplace listing - is withdrawn from this
> development task. Stories 8.4, 8.5, 8.9 and 8.12 are `[RETIRED 2026-10-11]` below, preserved in full,
> not to be picked up, not renumbered. Stories 8.6, 8.7, 8.11 and 8.15 are reframed to prove
> consumer-local behavior with locally packed artifacts (`npm pack` tarballs, the locally built VSIX);
> they drop every registry, production and approval prerequisite. The notes and dependency list below
> that follow are retained as the record; where they route through 8.4 or 8.5/8.9/8.12 they no longer bind.


> **Nothing in this epic is deferred (2026-10-05).** The owner's instruction of this date is that there
> is no "v1" and no post-v1: nobody can use this project yet, so every requirement is release-blocking.
> Phases A-D of `install-and-distribution-decision-2026-10-05.md` §5 are therefore stories here, not a
> later phase, and any artifact grading one of them "post-Phase-D", "not v1 work" or "deferred until
> after Phase D" is retired on that point. The **one** surviving deferral in this epic is the Open VSX
> listing (Story 8.12), deferred on an off-repository human prerequisite with a recorded revisit trigger
> rather than on a release boundary. **(CORRECTED 2026-10-05: **Open VSX is SETTLED, not merely deferred: it is not part of the HexaSync publishing method.** Measured 2026-10-05 — the `beehexa-corp` namespace does not exist on Open VSX (`{"error":"Namespace not found: beehexa-corp"}`), the extension is not there (`{"error":"Extension not found: beehexa-corp.hexasync-templates"}`), and the Open VSX search for `beehexa` returns `totalSize: 0`; and the repository enforces it at `test/marketplaceReadiness.spec.ts:122`. Its revisit trigger stays, but it is **not** an open question and must not be re-asked of the owner. See `release-and-delivery-method-2026-10-05.md` §7.2.)**

A consumer outside this repository can obtain the Workflow Designer - the MCP server through `npx`, the renderer packages through their package manager, and the extension from a Release asset or the Marketplace - and a team member can install it into the host they are running with one command. Every claim in this epic's criteria was measured at HEAD `53bc0b2` and against GitHub on 2026-10-05.

> **Renumbered twice, 2026-10-05 and 2026-10-06, each time for one reason, each time with owner
> authorisation for exactly that fix.** Renumbering is otherwise forbidden in this breakdown. Both
> reorderings are recorded in this one note; there is no second note.
>
> **First reordering, 2026-10-05.** It was done because the epic's last story - *Close Every Open Advisory Without Reintroducing a Closed
> One* - was a **real prerequisite** of the merge story, which made the epic's own claim that no story
> depends on a later story false, and because rewording the dependency away would have left a genuine
> sequencing trap in place: a package family must not land on the default branch while a known advisory
> regression is pending. The advisory story moved to **8.2** and the nine stories between it and its old
> position each shifted up by one. Nothing was deleted, no criterion's substance changed, and no story
> outside Epic 8 was touched. Epic 8 was wholly new and recorded `backlog` throughout, so no in-flight work
> was renumbered under anyone.
>
> | Was | Is | Story |
> |---|---|---|
> | 8.1 | 8.1 | Make Every Designer Package Pack Its Code by Every Route |
> | **8.11** | **8.2** | Close Every Open Advisory Without Reintroducing a Closed One |
> | 8.2 | 8.3 | Land the Designer Package Family on the Default Branch |
> | 8.3 | 8.4 | Resolve the Version Line and Make the npm Publication Real |
> | 8.4 | 8.5 | Launch the MCP Server With `npx` on a Machine That Has No Checkout |
> | 8.5 | 8.6 | Add the Renderers to a Bare Vue App and a Bare React App |
> | 8.6 | 8.7 | Ship a README Inside Every Artifact a Consumer Installs |
> | 8.7 | 8.8 | Attach the Designer VSIX to a GitHub Release on Its Tag |
> | 8.8 | 8.9 | Install the Designer Into the Host You Are Actually Running, With One Command |
> | 8.9 | 8.10 | List the Designer Extension on the VS Code Marketplace |
> | 8.10 | 8.11 | Remove the Surviving Designer Coupling From dashboard-v2 |
>
> **Second reordering, 2026-10-06.** Identical class, identical remedy. Stories 8.12-8.14 were appended on
> 2026-10-05 without being brought inside this epic's no-forward-dependency check, and the proof story
> *Prove It in a Directory With No Repository In It* was a **real** dependant of the later story *Put the
> Consumer's Prose Inside the VSIX and Take Out What They Cannot Use*: the proof's final criterion makes the
> story complete only when the clean-directory proof passes, and that proof cannot pass while the VSIX
> carries no consumer prose and 64 of its 83 entries are `*.d.ts`/`*.d.ts.map` whose source maps point
> outside the artifact. A second, independent dependency pointed the same way: the Marketplace story needed
> the VSIX `README.md` and `CHANGELOG.md` that the prose story creates, so it too depended on a later story.
> Rewording either away would have left the sequencing trap in place. The **prose-and-weight story
> therefore moved to 8.10**, ahead of both its dependants, and the four stories it moved past each shifted
> down by one. Nothing was deleted, no criterion's substance changed except the single README/CHANGELOG
> ownership transfer recorded in this epic's implementation notes, and no story outside Epic 8 was touched.
> Every Epic 8 story was still `backlog`, so no in-flight work was renumbered under anyone.
>
> | Was (after first reordering) | Is | Story |
> |---|---|---|
> | 8.1-8.9 | 8.1-8.9 | *unchanged* |
> | **8.14** | **8.10** | Put the Consumer's Prose Inside the VSIX and Take Out What They Cannot Use |
> | 8.10 | 8.11 | List the Designer Extension on the VS Code Marketplace |
> | 8.11 | 8.12 | Remove the Surviving Designer Coupling From dashboard-v2 |
> | 8.12 | 8.13 | Fail the Build When Shipped Content Points Outside Its Own Artifact |
> | 8.13 | 8.14 | Prove It in a Directory With No Repository In It |
>
> **`implementation-artifacts/sprint-status.yaml` must be regenerated** before Epic 8 is picked up: its
> eleven Epic 8 story keys still carry the old numbering, and Epic 1 has gained Stories 1.12-1.15. The
> tracking file is generated, so it is regenerated rather than hand-edited; see the action item recorded
> against it. (**CORRECTED 2026-10-06:** this instruction is **discharged** - the regeneration has since
> run and the tracking file is in sync with this document. Two counts in it were also wrong: Epic 8 has
> **fourteen** story keys, not eleven, because Stories 8.12-8.14 were added in the same 2026-10-05 pass;
> and the first map above covers only the eleven stories that existed at the first reordering, so the
> three stories added afterwards are correctly absent from it - they were not renumbered then. They were
> renumbered by the **second** reordering, whose own map is above. Measured 2026-10-06: the tracking file
> carries 9 epics, 120 story keys and 9 optional retrospectives. **Its fourteen Epic 8 keys were rewritten
> on 2026-10-06 to match the second reordering; every value stayed `backlog` and no story's status was
> changed.**)
>
> **Dependency order after both reorderings, stated so it can be checked rather than trusted. Every one of
> the 91 ordered pairs over the fourteen stories was re-examined in both directions on 2026-10-06.**
>
> - **8.1** (packing) - independent; its Givens are manifest facts at the measured commit.
> - **8.2** (advisories) - consumes Story 1.16 and owns candidate remediation plus post-merge default-branch observation.
> - **8.3** (browser runtime floor) - independent of 8.2; owns the shared Chrome 102 policy and emitted-closure API gate.
> - **8.4** (merge to default branch) - depends on both 8.2 and 8.3. Both dependencies are backward and admissible.
> - **8.5** (version line and npm publication), **8.6** (`npx` with no checkout), **8.7** (bare Vue and
>   React apps) - each states its Given at its own measured commit. 8.7 consumes the published packages
>   8.5 makes real in execution, which is backward.
> - **8.8** (a README inside every artifact a consumer installs) - independent within this epic; it writes
>   the twelve README files and gates the eleven library tarballs, and hands the VSIX to **8.11**.
> - **8.9** (VSIX on a GitHub Release), **8.10** (one-command install into the running host) - depend on
>   nothing later; both consume a built VSIX produced by the existing release gate.
> - **8.11** (VSIX prose and weight) - depends on **8.8**, which writes the twelve README files. Backward,
>   admissible. Sole owner of the extension `README.md`, `CHANGELOG.md`, both inclusion lists, post-staging
>   assertions, asserted-paths equality, and unpack gate. It does not touch `LICENSE`, owned by Story 9.15.
> - **8.12** (Marketplace listing) - depends on **8.11** for the two `.md` files its listing page uses, and
>   on **8.8**. Both dependencies are backward and admissible.
> - **8.13** (remove the dashboard-v2 coupling) - independent; the work is in another repository.
> - **8.14** (the static self-containment gate) - independent; adds its own gate file.
> - **8.15** (the clean-directory proof) - depends on **8.14** (that gate's acceptance test), **8.6**
>   (the existing no-checkout harness), and **8.11** (the VSIX prose and map boundary). All are backward.
>
> **Third numbering correction, approved 2026-10-09.** Story 8.3 was inserted for the browser runtime
> floor before default-branch merge. The previous Stories 8.3-8.14 therefore became 8.4-8.15 by a
> mechanical +1 shift. Historical reordering maps above retain the numbers that were true when recorded;
> this list and the story headings below are authoritative for execution.
>
> **Cross-epic dependencies remain separate.** Story **8.15** requires Stories 7.9 and 7.10; Epic 8 is
> therefore not shippable standalone. One benign loop remains: 8.8's README content criteria cite Epic 6
> Story 6.6, while Epic 6 consumes Epic 8 outcomes. Story 6.6 need only be written, not shipped, for 8.8
> to be checkable, so the loop blocks neither epic.

### Story 8.1: Make Every Designer Package Pack Its Code by Every Route

**Requirements:** FR83, NFR16

As a consumer installing a designer package,
I want the tarball I download to contain the code,
So that an install that reports success cannot leave me with an empty package.

**Acceptance Criteria:**

**Given** the twelve `packages/workflow-designer-*` manifests, of which exactly three carry a `prepack` script - `-docs`, `-intellisense` and `-mcp`, each `"prepack": "yarn build"` - and nine do not, and of which `-vscode` alone is `"private": true`
**When** the eight publishable packages that lack one are changed
**Then** each of `-core`, `-model`, `-profile`, `-vue`, `-react`, `-vanilla`, `-sources` and `-playground` carries a `prepack` script that builds the package
**And** `-vscode` is left private and is not given a publish path.

**Given** that `.gitignore:446` ignores `dist/` repository-wide and every designer `files` array is built on `dist`
**When** a tarball is produced for each of the eleven publishable designer packages from a clean checkout with no prior build, by `npm pack` and by `yarn pack` directly rather than through any CI job
**Then** every tarball contains at least one built JavaScript entry and at least one declaration file matching that package's `files` array
**And** a gate inspects each produced tarball and exits non-zero naming any package whose tarball contains no code
**And** the gate runs in the pull-request job, not only in the publish workflow, so the failure cannot first appear at publish time.

**Given** the no-empty-dist gate that already exists for the cohort
**When** it runs after this change
**Then** it tolerates `-vscode` being private rather than failing on it
**And** it reports the per-package tarball byte size so a regression to an empty tarball is visible as a number.

### Story 8.2: Close Every Open Advisory Without Reintroducing a Closed One

**Requirements:** NFR39, NFR4

**Owner:** Release owner and security reviewer.
**Completion prerequisite for JSONata review:** Story 1.16's reviewed runtime/allowlist. Candidate evidence blocks Story 8.4 merge and Story 8.5 publication; post-merge default-branch observation blocks publication.

As a release owner merging this branch,
I want the merge to lower the default branch's advisory count and never raise it,
So that shipping the designer does not reopen a vulnerability the default branch already closed.

**Acceptance Criteria:**

**Given** the measured state of `gh api /repos/hexasync-saas/hexasync-templates-vscode-ext/dependabot/alerts --paginate` on 2026-10-05 - **eighteen** alerts total, **twelve** fixed, **six** open, none dismissed; the six open all `severity: medium` and all `scope: development`, being `morgan` GHSA-9f6g-j8ch-79g4, `morgan` GHSA-jxfw-x594-9x9m, `vitest` GHSA-82fw-gwwq-j7x9, `@vitest/mocker` GHSA-82fw-gwwq-j7x9, `qs` GHSA-4mjr-xmp4-gh2g and `qs` GHSA-x5fp-wj9c-mxmx
**When** the candidate is prepared before merge
**Then** its lockfile resolves each named alert dependency path to a fixed version or removes the path, and an authenticated fail-closed policy check proves the candidate introduces no dependency associated with an alert already closed on the default branch
**And** the candidate contains no `braces` dependency path; `@vscode/vsce` and related tooling align to the version that removes `micromatch -> braces`
**And** API refusal, missing authentication, incomplete pagination, or indeterminate advisory state fails rather than producing a green skip.

**Given** the candidate has merged to the default branch
**When** the authenticated default-branch/release check runs
**Then** all six named alerts are closed, `state=open` returns zero, and none was dismissed unless the named alert carries the separately reviewed exception required by this story
**And** publication remains blocked until that post-merge observation passes; feature-branch lockfile evidence is never presented as proof of GitHub's default-branch alert state.

**Given** the `braces` advisory GHSA-vfj7-8cjw-p6xm, which is **high** severity, `scope: development`, and was fixed on the default branch by removing the package because affected `braces@3.0.3` has no patched release
**When** this branch is prepared for merge
**Then** `braces` is absent from the candidate dependency graph by path removal, not a version override
**And** a committed gate compares candidate dependency identities with authenticated fixed-alert history and fails naming any closed advisory reintroduced by the candidate.

**Given** the record of this work
**When** it is written
**Then** it states that `braces@3.0.3` is affected by GHSA-vfj7-8cjw-p6xm (`<=3.0.3`) and no patched release exists; GitHub marked the repository alert fixed on 2026-10-04 because the package was removed, not patched
**And** it records eighteen alerts with six open in the measured history, without confusing an alert fixed by removal with an advisory that has a patched release.

**Given** the exact released JSONata dependency, admitted function set and existing admission restrictions
**When** each release candidate is reviewed
**Then** the security reviewer records advisory sources, exact version and lock/cohort hash, review date, findings and admitted/denied-function implications, including the recorded `jsonata#833` issue
**And** every finding is remediated or handled under the existing approved security policy; no new waiver, allowlist expansion, runtime capability or ceiling change is authorized.

**Given** publication CI
**When** review evidence is missing, stale for candidate dependency/allowlist/cohort, or an existing security gate fails
**Then** a named JSONata advisory-review step blocks publication and identifies missing/invalid evidence, alongside existing generic Trivy/shipped-dependency and the other Story 8.2 gates, not instead of them
**And** an invalid candidate demonstrates blocking behavior; a valid current reviewed candidate passes only with existing advisory/isolation checks intact.


### Story 8.3: Gate Every Browser Bundle Against the Declared Chrome Floor

**Requirements:** NFR13, NFR39, NFR48

As a consumer running a shipped browser artifact,
I want every bundle checked against one declared browser runtime floor,
So that a build cannot ship a built-in API that throws only on the oldest supported host.

**Acceptance Criteria:**

1. The repository-root extension browser entry, root Webview entry, dedicated Workflow Designer browser entry, and dedicated playground app all use one shared `chrome102` policy constant; no browser output remains at generic `es2022`.
2. Every browser output enables an esbuild metafile. The shared gate scans every transitive input that contributes bytes, including workspace and third-party inputs, and an unsupported exact API fails naming output, API, landing Chrome version, input file, and line.
3. Synthetic `Promise.withResolvers` and `Array.prototype.toSorted` inputs fail at Chrome 102, while target derivation changes automatically for a higher test target.
4. Ambiguous ordinary method names such as `.with()` or set-method names are reported but do not fail without stronger evidence.
5. Comments, strings, generated virtual inputs, and inputs outside an output closure produce neither false failures nor false coverage claims.
6. Root and dedicated PR/release builds execute the same gate; removing an output, metafile, target, or gate invocation fails behavioral/configuration validation.
7. A clean build of all four browser outputs passes at Chrome 102 and records every checked output plus non-blocking ambiguous findings.
8. The change introduces no renderer behavior change or global polyfill, preserves the Node-builtin web guard, and does not raise the floor merely to pass.

**Implementation notes:** Move the existing browser-target policy to a repository-level module and migrate every consumer, including `bmadDocumentBoundary.mjs`, in one clean cutover. Do not retain a duplicate or compatibility shim.

### Story 8.4 [RETIRED 2026-10-11]: Land the Designer Package Family on the Default Branch

> **RETIRED 2026-10-11 — development-only scope change (user Jazz).** Preserved in full below; not deleted,
> not to be picked up, not to be renumbered, never done. **Ground:** default-branch landing is a PR merge
> behind a code-owner approval ruleset - release work, not product functionality. At withdrawal the story
> was `in-progress` (spec-8-4 Auto Run Result): PR
> https://github.com/hexasync-saas/hexasync-templates-vscode-ext/pull/19 was **left open, out of scope at withdrawal**.
> **Current disposition 2026-10-13:** PR19 and its ancestor PR18 are CLOSED/superseded without merge or branch deletion; their Designer histories are included through extraction snapshot `a1282642`. FR84 remains `[WITHDRAWN 2026-10-11]` with no replacement owner. This retired landing story is never executable or done.

**Requirements:** FR84

As a release engineer cutting the first designer tag,
I want the designer packages to exist on the branch the release workflow runs against,
So that a tagged release can build and publish them at all.

**Acceptance Criteria:**

**Given** that `git ls-tree --name-only origin/main packages/` returns twenty-three entries, every one of them `hexasync-template-*` or `hexasync-workflow-*`, and not one `workflow-designer-*` package
**When** the family is landed on the default branch
**Then** all twelve `packages/workflow-designer-*` directories are present in `origin/main`
**And** `git ls-tree --name-only origin/main packages/ | grep -c workflow-designer` returns twelve
**And** the five `packages/hexasync-workflow-{vue,react,vanilla,playground,profile-flow}` packages are byte-identical to their pre-merge `origin/main` state, because they are a different published product and `c30edff` already restored them once.

**Given** the designer's five release steps added on this branch - *Validate the canonical documentation release*, *Regenerate the Workflow Designer release cohort for this tag*, *Install a virtual display*, *Workflow Designer release gate (release mode)*, *Upload the Workflow Designer release evidence* - none of which has ever executed on a real tag
**When** the merge is complete
**Then** all five are present in `origin/main`'s `publish-extension.yml`
**And** a `workflow_dispatch` run with `dry_run: true` reaches and passes every one of them
**And** the dispatch run's log is recorded as the evidence that the designer's release path executes end to end, with the explicit note that a dry run cannot detect an empty tarball and that Story 8.1's gate is what covers that.

**Given** the branch is 166 commits of divergence away from `origin/main` in the other direction on at least one sibling repository
**When** the merge is prepared
**Then** the merge is verified not to regress any file outside `packages/workflow-designer-*`, `.github/workflows/` and the designer's own scripts, by an explicit reviewed diff stat
**And** Stories 8.2 and 8.3 have both passed when the merge is proposed, so the merge cannot reintroduce an advisory the default branch already closed or land a browser bundle outside the declared Chrome floor. (**CORRECTED 2026-10-09:** advisory candidate proof and browser compatibility are branch-verifiable prerequisites; Dependabot's zero-open observation remains post-merge and blocks publication.)

### Story 8.5 [RETIRED 2026-10-11]: Resolve the Version Line and Make the npm Publication Real

> **RETIRED 2026-10-11 — development-only scope change (user Jazz).** Preserved in full below; not deleted,
> not to be picked up, not to be renumbered, never done. **Ground:** real npm publication and the tagged-run
> dry-run assertion (NFR40) are release work. **Residue moved, not lost:** the local version contract
> (committed manifest values are floors, no name collides with `@beehexa/hexasync-workflow-*`), the
> cohort-`bomHash` documentation version statement and its gate (FR52/FR85), and the MCP version-status
> cohort report (FR78) are now criteria of **Story 9.17**, proved against locally packed artifacts.

**Requirements:** FR78, FR85, NFR40, FR52

**Publication prerequisite:** Passing Story 8.2's existing advisory gates and added JSONata-specific release review for the candidate being published; a missing/stale review cannot be bypassed by a tagged run.

As a release engineer choosing the designer's first published version,
I want the version to come from the tag and the publish step to actually publish,
So that the first release is not a silent no-op with a green tick.

**Acceptance Criteria:**

**Given** the branch's split version line - `2608.7.4` on `-core`, `-model` and `-profile`, and `2608.20.17` on the other nine - and the registry holding `@beehexa/hexasync-workflow-*` at `2610.4.7` for a different, pre-designer product
**When** the version policy is recorded
**Then** it states that the designer's first published version is whatever the release tag says, because `publish-extension.yml:424-434` applies it on the runner with `yarn version "$PACKAGE_VERSION" --immediate` and then asserts it, and `scripts/releaseVersion.mjs` enforces the `yymm.dd.count` shape against the tag trigger `[0-9][0-9][0-9][0-9].*.*`
**And** it states that the committed manifest values are a floor and are not authoritative, so the split `2608.7.4` / `2608.20.17` values are not a blocker and must not be hand-reconciled
**And** it states that the designer tag must sort above the `hexasync-workflow-*` family's `2610.4.7` only insofar as the day it is cut dictates, because the two families share one tag but not one name, and no designer name collides with a published one - all eleven `@beehexa/workflow-designer-*` names return HTTP 404 on the registry.

**Given** that the `publish-packages` job's *Publish the packages to npm* step **already publishes for real on a tag** - the dry-run form at `.github/workflows/publish-extension.yml:271-274` is **gated** on `if [[ "${{ inputs.dry_run }}" == "true" ]]`, `dry_run` is a `workflow_dispatch` input only (`:48-51`, `required: true`, `default: true`), so on a tag push - the sole release trigger (`:24-32`) - `inputs.dry_run` renders empty, the guard fails and the **real** publish at `:276` runs; the Marketplace half is gated the same way at `:626-634`
**And** that **nothing asserts any of this**: no test and no workflow step references `dry_run`, no step counts how many packages were published, and the workflow records at `:187-189` that its own no-empty-code guard "would not have caught it either" under a dry run
**When** the gap is closed
**Then** a tagged run in which any publication step executed in dry-run mode **fails** rather than succeeding, asserted rather than assumed
**And** the step's log states, per package, the name and version actually published, and a tagged run that published zero packages fails
**And** the existing guard at `:271-274` is **left intact and is not "fixed"**, because it is correct: the implementer's job is to add the missing assertion, not to remove a working gate.

> **(CORRECTED 2026-10-05.)** The Given above previously read *"the step **currently** logs `DRY RUN - ...; nothing is published.` and invokes `... npm publish --access public --dry-run`, while still reporting the step as a success"*. **That was false at `83d6627` and has been false since `bb8a796` (2026-08-18)**, the commit that introduced the gate - `git log -S'inputs.dry_run'` on that workflow returns `bb8a796` and nothing else. (**The previously recorded attribution to `c30edff` is also wrong**: `c30edff`, 2026-10-05, is the designer package-identity refactor and does not touch the gate.) A tag push publishes for real today. The criteria beneath the premise were and are the right work - NFR40 is still unsatisfied - but the premise as written described an unconditional defect and would have sent an implementer hunting a bug that is not there and possibly "fixing" a correct guard.

**Given** the cohort is not version-uniform
**When** the documentation's version statement is produced
**Then** it identifies the release by the cohort `bomHash` plus the per-component version table and never by a single version string
**And** a gate fails the documentation build on any sentence that names one version as the product's version
**And** the `bomHash` quoted is the one regenerated by *Regenerate the Workflow Designer release cohort for this tag* on the tag under test.

**Given** the MCP version-status tool and resource in the packaged release
**When** either surface is read
**Then** both report the same release-cohort `bomHash`, component versions, and protocol versions produced for the tag
**And** an unavailable cohort is reported as an explicit named status rather than a silent `null`.

### Story 8.6: Launch the MCP Server With `npx` on a Machine That Has No Checkout

> **REFRAMED 2026-10-11 — development-only scope change.** Proved with the **locally packed** MCP tarball
> (`npm pack` by Story 8.1's packing route), not the registry. Former dependency on retired Story 8.5 is
> replaced by Story 8.1. The registry form of `npx` is checked only as a static registration shape.

**Requirements:** FR86, FR24, FR25, NFR14, NFR15

As a developer adding the Knowledge Base to Claude Code or Codex,
I want one command that works without cloning anything,
So that I can use the server the way every other MCP server is used.

**Acceptance Criteria:**

**Given** a temporary directory on a machine with no checkout of this repository present and no designer package installed
**When** `npx --yes --package=<absolute path to the locally packed @beehexa/workflow-designer-mcp tarball> workflow-designer-mcp` is run, repeating `--package=<absolute sibling tarball>` for each required locally packed family dependency when needed
**Then** a client completes a full MCP `initialize` handshake against it, negotiating protocol version `2025-06-18`
**And** the actual observed result identifies the installed package/Node versions and outside-checkout working directory without requiring manufactured source-binding/provenance machinery
**And** at least one baseline tool call and one resource read succeed afterwards, each returning exactly one text content part
**And** the verification fails if the server resolved from a workspace link, a global install or a cached checkout rather than from the locally packed tarball.

**Given** the launch-descriptor guard at `packages/workflow-designer-mcp/src/clientRegistration.ts:701-710`, which at HEAD `53bc0b2` admits exactly four recognised shapes - `extension-owned`, `published-npx`, `global-bin`, and the version-pinned `npx` form - of which two are `npx`, validated by `isPackageOwnedLaunch` at `:766` by whole-descriptor equality
**When** the registration produced for the `npx` install form is checked
**Then** it matches one of the two `npx` shapes exactly, including `args.length` and the `env` key-count rule that admits only `undefined` or `{}`
**And** the Doctor's `client-compatibility` and `executable-resolution` checks pass for that registration rather than reporting a correct config as invalid
**And** no criterion in this story or elsewhere asserts that the guard rejects `npx`: that was true before Phase B4 landed and is false at HEAD.

**Given** real installed client versions rather than brand names
**When** the one-line registrations are exercised
**Then** `claude mcp add` and `codex mcp add` register an admitted installed launch shape (the `global-bin` form may use a temporary prefix outside any checkout), and each client lists and actually calls a baseline tool successfully
**And** the exact client versions actually exercised are recorded; current user-reported Claude authentication is accepted without repeating auth-status detection, and the prior authentication failure stays historical rather than being classified as a server defect
**And** shipped rendered JSON/TOML config forms are checked against shipped registration behavior; native client optional formatting metadata is not incorrectly required to be byte-identical.

**Correction 2026-10-13:** bare `npx -y /absolute/archive.tgz` was the wrong archive invocation. Its genuine exit126 and the prior connected-Claude authentication failure are preserved historical observations, not current prerequisites or passes. The explicit `--package` route is approved acceptance; an authenticated real Claude tool call is achievable verification.


### Story 8.7: Add the Renderers to a Bare Vue App and a Bare React App

> **REFRAMED 2026-10-11 — development-only scope change.** Every install below is from the family's
> **locally packed tarballs** (Story 8.1), not the registry; the former dependency on retired Story 8.5 is
> replaced by Story 8.1. Intra-family `@beehexa/workflow-designer-*` dependencies resolve to their sibling
> local tarballs through the package manager's `resolutions`/`overrides`.

**Requirements:** FR87, NFR16, NFR25

As a developer embedding the designer in an application I already have,
I want the package manager alone to install and resolve the renderer,
So that a naming or peer-range mistake is caught before anyone follows the embedding chapter.

**Acceptance Criteria:**

**Given** a newly created Vue application with no relationship to this repository
**When** the locally packed `@beehexa/workflow-designer-vue` tarball is added with `yarn add <tarball path>` (sibling family tarballs supplied locally) and the declared peers `vue ^3.5.0` and `@vue-flow/core ^1.47.0` are satisfied
**Then** the install resolves with no unmet peer warning
**And** the quickstart mount example type-checks in that application against the installed packages
**And** the application builds and renders one compiled workflow.

**Given** a newly created React application with no relationship to this repository
**When** the locally packed `@beehexa/workflow-designer-react` tarball is added with `yarn add <tarball path>` (sibling family tarballs supplied locally) and the declared peers `react ^19.0.0`, `react-dom ^19.0.0` and `@xyflow/react ^12.11.6` are satisfied
**Then** the install resolves with no unmet peer warning, the example type-checks, and the application renders one compiled workflow.

**Given** `@beehexa/workflow-designer-vanilla`, which declares no `peerDependencies` at all
**When** its locally packed tarball is added to a bare application with no framework present
**Then** it resolves and type-checks with no framework installed
**And** the absence of peers is confirmed as correct rather than as an omission, and the parity table says so.

**Given** this is the step that catches a naming mistake
**When** each install is performed
**Then** the installed package's resolved name is asserted to be the `@beehexa/workflow-designer-*` name and not any `@beehexa/hexasync-workflow-*` name
**And** the installed package's own imports resolve to sibling `@beehexa/workflow-designer-*` packages, so no intra-family dependency was left pointing at the other family or at a `workspace:*` specifier
**And** the check exits non-zero and names the offending specifier if either is wrong.

### Story 8.8: Ship a README Inside Every Artifact a Consumer Installs

**Requirements:** FR88, FR46, FR47

As a developer who just installed one designer package,
I want its README in the package I installed,
So that the first thing I can read is the one that came with the code.

**Acceptance Criteria:**

**Given** the twelve designer packages, of which exactly one - `packages/workflow-designer-mcp` - has a README at HEAD `53bc0b2`
**When** the remaining eleven are written
**Then** each of the twelve carries a README satisfying Story 6.6's content criteria
**And** a gate fails naming any of the twelve without one.

**Given** that no designer package's `files` array lists a README - they are `["dist"]`, `["dist","assets/intellisense"]`, `["dist/**/*.js","dist/**/*.d.ts"]`, and the extension's six-entry list
**When** the packaging is changed
**Then** every publishable package's `files` array includes its README
**And** a gate unpacks each produced tarball and fails naming any that does not contain a README.

**Given** the extension's two independent inclusion lists - `files` in `packages/workflow-designer-vscode/package.json`, and the fixed staging copy loop `for (const asset of ['dist','images','assets','LICENSE'])` at `packages/workflow-designer-vscode/scripts/build.mjs:357-372` - and that **getting the extension's README inside the VSIX is Story 8.11's**, which performs the both-lists change, post-staging assertion and unpack gate in full
**When** this story writes the extension's README
**Then** it writes the **file** - the twelfth of the twelve - to Story 6.6's content criteria, and leaves the two inclusion lists and VSIX unpack gate to Story 8.11
**And** this story's own gate covers the **eleven publishable library packages' tarballs**, which is the artifact class it can reach; the VSIX is asserted by Story 8.11's gate
**And** the trap is recorded here as well as there: an asset added to only one of the two lists is silently dropped from the VSIX. Story 8.8 writes the twelve files; Story 8.11 puts the extension files in the VSIX and gates it. (Story 8.12's listing is `[RETIRED 2026-10-11]`.) Every dependency runs backward and no criterion is weakened.

### Story 8.9 [RETIRED 2026-10-11]: Attach the Designer VSIX to a GitHub Release on Its Tag

> **RETIRED 2026-10-11 — development-only scope change (user Jazz).** Preserved in full below; not deleted,
> not to be picked up, not to be renumbered, never done. **Ground:** a tagged GitHub Release asset and its
> release-workflow upload steps are publication work. FR89 is `[WITHDRAWN 2026-10-11]` with no replacement
> owner; the locally built VSIX stays the install artifact (Stories 8.10, 8.11).

**Requirements:** FR89, FR35, NFR27

As a team member who was told to install the extension,
I want a durable link to the exact file for the release,
So that I am not asked to build it from a checkout to try it.

**Acceptance Criteria:**

**Given** that none of the three workflows contains a `gh release` step, a `softprops/action-gh-release` step or any other Release-creating step, that the twenty-one existing Releases were made by hand, and that only two of them - `2610.4.7` and `2610.4.5` - carry a `.vsix` asset
**When** the release workflow is changed
**Then** a tagged run creates or updates the GitHub Release for that tag and attaches the designer `.vsix` to it
**And** the step runs on the `publish` job **after** the Marketplace publish step, so a Release is never announced before the gallery has accepted the upload
**And** `permissions: contents: write` is granted on that job only, the repository default being `contents: read`.

**Given** that `package:vsix` writes the designer artifact to `packages/workflow-designer-vscode/evidence/workflow-designer-vscode.vsix`, and that the only `.vsix` upload step uses `path: "*.vsix"` resolved against the repository root with no `working-directory`, so the designer artifact survives today only incidentally inside the evidence upload with no retention set
**When** the upload is corrected
**Then** the designer `.vsix` has its own named, versioned `actions/upload-artifact` step with `if-no-files-found: error` and an explicit retention, mirroring the root extension's step
**And** that step runs before the Release attach, so the artifact is stored even if the attach fails
**And** a gate fails the run if the attached asset's byte size differs from the uploaded artifact's.

**Given** `gh repo view --json visibility` reports `INTERNAL` for `hexasync-saas/hexasync-templates-vscode-ext`, so Releases and their assets are visible to organisation members and to nobody else
**When** the install chapter documents this route
**Then** it states at the point of the download instruction that the repository is internal to the `hexasync-saas` organisation, that the route therefore needs a GitHub account with access to it, and that a 404 means the reader is not signed in as a member rather than that the file is missing
**And** the chapter contains no unqualified "download the latest release" and nothing resembling "no account needed"
**And** a gate fails the chapter if the Release download instruction appears without the organisation-access sentence within the same section.

### Story 8.10: Install the Designer Into the Host You Are Actually Running, With One Command

**Requirements:** FR90, NFR13

As a team member who wants to use the designer today,
I want the same one-command install the HexaSync extension has,
So that I do not install into a folder my server never reads and then wonder why nothing happened.

**Acceptance Criteria:**

**Given** `scripts/install-extension.mjs`, which the root extension exposes as `install:vscode` and `install:vscode-server`, and that the designer has only `package:vsix`, which writes to `evidence/` and installs nothing
**When** the designer equivalent is added
**Then** it is exposed as two named scripts in the same shape as the root extension's two, one for desktop and one for the server host
**And** it performs, in order: build, package, resolve the host CLI, check the host against `engines.vscode`, install, verify, and print the reload instruction.

**Given** a browser or remote host
**When** the CLI is resolved
**Then** it resolves the **running** server's own CLI by choosing the newest-mtime `~/.vscode/cli/serve-web/*/bin/code-server`, falling back to `code-server` on `PATH`, and failing with a named error if neither exists
**And** it resolves the extensions directory from the environment override or the host's own default
**And** it prints the resolved target, CLI, how it was resolved, version and extensions directory before installing, because the wrong CLI installs into a folder the server never reads, silently.

**Given** the extension declares `engines.vscode: ^1.90.0`, measured by the `desktop-1.90.0` and `desktop-stable` host smokes
**When** the host is older than the floor
**Then** the script fails before packaging with a message naming the host version and the required floor.

**Given** that the VS Code CLI refuses a downgrade and still exits 0
**When** the install has run
**Then** the script re-reads the host's own `extensions.json` and asserts the target version is present
**And** it exits non-zero if it is absent, distinguishing the two causes - a declined downgrade, and an install into a directory the host does not read
**And** it warns before installing if `extensions.json` already lists a higher version
**And** a test proves the non-zero exit by driving the script against a host with a higher version already installed.

### Story 8.11: Put the Consumer's Prose Inside the VSIX and Take Out What They Cannot Use

**Requirements:** FR129, NFR46

> **(CORRECTED 2026-10-06; renumbered 2026-10-09.)** This story previously moved from 8.14 to 8.10
> so it preceded both dependants. The inserted browser-floor story mechanically shifts it to **8.11**;
> the clean-directory proof is now 8.15 and the Marketplace listing is now 8.12. This story remains the
> single owner of the VSIX `README.md` and `CHANGELOG.md`. Story 8.12 keeps its listing-page content bar
> and verifies these files rather than adding them a second time. No criterion was weakened.


As a developer who installs the extension from a locally built VSIX,
I want to read what it is in the extension's details view,
So that I am not asked to use something with a blank description.

> **REFRAMED 2026-10-11 — development-only scope change.** The Marketplace listing (Story 8.12) is
> `[RETIRED 2026-10-11]`. The README/CHANGELOG content bar is kept as product content for the extension
> details view of the locally built VSIX; no criterion is weakened and nothing is published.

**Acceptance Criteria:**

**Given** that the built VSIX at `packages/workflow-designer-vscode/evidence/workflow-designer-vscode.vsix` has **83 entries and zero `.md` files** - no README and no CHANGELOG, so the extension details view of an installed VSIX is empty
**When** this story completes
**Then** the extension carries its own README and CHANGELOG inside the VSIX, stating what it is, what it needs, the commands it contributes and how to reach the Guidelines
**And** each is added to **both** inclusion lists - `files` in `packages/workflow-designer-vscode/package.json:28-35` (today `["dist","images/icon.png","assets/release-cohort.json","assets/intellisense","assets/playground","LICENSE"]`) **and** the staging copy loop `for (const asset of ['dist','images','assets','LICENSE'])` at `scripts/build.mjs:370-372` - because `files` survives the manifest rewrite and `vsce` honours it, so an asset added to only one of the two is dropped from the `.vsix` **silently** (`build.mjs:374-379`)
**And** each gets its own post-staging `access()` assertion in `build.mjs`'s required-paths list, in the style already used for `assets/intellisense/designer-profile.schema.json` (Story 4.5 / AC-5) and `assets/playground/index.html` and `app.js` (Story 4.2 v2 / AC-1), both of which are there because that exact silent drop happened
**And** a gate unpacks the produced `.vsix` and fails naming either file if it is absent, rather than relying on the staging assertion alone
**And** the README is written to serve as the extension's details page, meeting the content bar formerly set for the retired Marketplace listing - substantial, with a product section, against the root's measured >4000-character bar (`test/marketplaceReadiness.spec.ts:109-113`) - and the CHANGELOG describes the `yymm.dd.count` scheme rather than pinning a version number, because no committed prose can match the stamped version (`:88-107`)
**And** this story satisfies FR88 and Story 8.8 for the VSIX rather than duplicating it, the VSIX having been the artifact 8.8's npm-tarball framing did not reach
**And** this story is the single owner of the VSIX `README.md` and `CHANGELOG.md`; no other story adds them (the former consumer, Story 8.12, is `[RETIRED 2026-10-11]`). The prior 8.14-to-8.10 reordering is historical, and the 2026-10-09 insertion mechanically shifts the current owner to 8.11.

**Given** that **64 of the 83 entries are `*.d.ts` and `*.d.ts.map`**, shipped because `package.json:23-30` allows `dist` wholesale and the staging loop at `packages/workflow-designer-vscode/scripts/build.mjs:370-372` copies all of it
**When** the artifact is trimmed
**Then** type declarations and source maps that no consumer of a VSIX can use are excluded, the before and after entry counts and byte sizes are recorded as measured figures, and the ten asserted paths still pass
**And** nothing a runtime path needs is removed: `dist/mcp/package.json` stays, because `packages/workflow-designer-mcp/src/index.ts:84-86` and `clientRegistration.ts:1958-1961` read `new URL('../package.json', import.meta.url)` and throw at import if it is absent.

**Given** NFR46 and the ten asserted staging paths at `scripts/build.mjs:380-397`
**When** the list is revisited
**Then** it becomes an **equality** over the required shipped set, so both an unaccounted addition and a silent disappearance fail naming the asset
**And** `assets/intellisense/sample-workflow.schema.json` is added - it is required at install time by `packages/workflow-designer-intellisense/src/associationTable.ts:66` and ships today only because the copy loop at `:370-372` happens to be recursive, which is precisely the silent-drop failure the docblock at `:388-390` describes for its sibling
**And** the stale docblock at `:377`, which says *"four allowlisted entries"* while `files` has six, is corrected in the same pass.

**Given** that the commercial licence decision is final and Story 9.15 owns its artifact implementation
**When** this story touches `files`
**Then** it does not alter that boundary, and `LICENSE` stays exactly as 9.15 leaves it.

### Story 8.12 [RETIRED 2026-10-11]: List the Designer Extension on the VS Code Marketplace

> **RETIRED 2026-10-11 — development-only scope change (user Jazz).** Preserved in full below; not deleted,
> not to be picked up, not to be renumbered, never done. **Ground:** Marketplace publication, publisher
> credentials and release-workflow publish steps are publication work. FR91 is `[WITHDRAWN 2026-10-11]`
> with no replacement owner. Story 8.11 keeps the VSIX README/CHANGELOG as product content.

**Requirements:** FR91, FR49, NFR27

As a developer outside the `hexasync-saas` organisation,
I want to find and install the designer the way I install any other extension,
So that the only public route to this product exists.

**Acceptance Criteria:**

*Every criterion below mirrors a step that the root extension `hexasync-templates` already runs
successfully on every tag. The proven method is written out step by step, with file:line, in
`release-and-delivery-method-2026-10-05.md` §9 — an implementer should be copying it, not inventing a
pipeline. Evidence commit: `hexasync-templates-vscode-ext` @ `53bc0b2`, branch `feats/workflow-designer`.*

**Given** that the Marketplace listing was previously recorded as deferred on the reason that nobody here had run `vsce publish` successfully, and that the reason is void by measurement - `publish-extension.yml:650` runs `npx --yes @vscode/vsce publish --no-dependencies --packagePath *.vsix`, the `secrets.VSCE_PAT` credential exists and works, twelve tagged runs of that workflow report the *Publish to the Marketplace* step succeeding, the earliest being tag `2608.8.11` on 2026-08-08, and both `https://marketplace.visualstudio.com/items?itemName=beehexa-corp.hexasync-templates` and the gallery VSIX asset URL for `2610.4.7` return HTTP 200
**When** this story is planned
**Then** the listing is tracked as required work with no deferral note
**And** the record states that the credential works and that what is missing is the designer's own listing metadata and its own publish step, not the credential
**And** the record states that the existing `vsce publish` step publishes the **root** `hexasync-templates` extension only, so the designer needs a step of its own.

#### AC group 1 — the trigger, and the tag as the only source of the version

**Given** `.github/workflows/publish-extension.yml:23-32`, whose only release trigger is a pushed tag matching `[0-9][0-9][0-9][0-9].*.*` (plus `v[0-9][0-9][0-9][0-9].*.*`, matched deliberately so a `v`-prefixed tag fails loudly in derivation instead of being silently ignored), and `scripts/releaseVersion.mjs:47-114`, which is the only thing that decides what the tag means
**When** the designer's publish is wired
**Then** the designer publishes on the **same** tag push, through the same workflow, and introduces no second trigger, no `workflow_dispatch`-only path and no release commit
**And** the version is derived from the tag by the same `scripts/releaseVersion.mjs`, which refuses a non-`yymm.dd.count` tag (`:59`), a leading zero in `yymm` (`:74`), a day outside 1-31 (`:82`), a count below 1 (`:90`) and a month outside 1-12 (`:97`), and normalises a padded day so `2608.08.4` names `2608.8.4` (`:113`)
**And** the derived version is exported as `PACKAGE_VERSION` through `GITHUB_ENV` (`scripts/releaseVersion.mjs:125-127`) and applied to the manifest **on the runner only**, never committed (`publish-extension.yml:424-433`)
**And** the committed manifest version is documented as a **floor, not a statement**: `yarn version` is run without `--force`, so it refuses to bump downwards (`publish-extension.yml:410-423`), and the designer's committed `2608.20.17` therefore sets the lowest tag that can ever release it
**And** the derivation is re-run independently in each job rather than passed between them (`publish-extension.yml:127-136` and `:300-310`), so neither job can publish a version the other would have refused
**And** the same workflow's `workflow_dispatch` dry-run path (`:42-58`), including `force_fail` for `packages` and `vsix`, is exercised for the designer before a real tag is spent.

#### AC group 2 — job ordering: npm before the Marketplace

**Given** `publish-extension.yml:75-92` (`security`, a *call* of `security-scan.yml` rather than a copy, with the permission ceiling it must restate), `:110-112` (`publish-packages`, `needs: security`) and `:278-281` (`publish`, `needs: publish-packages`)
**When** the designer publish step is placed
**Then** it sits in the `publish` job, after `publish-packages`, for the reason recorded at `:96-105`: if the packages fail the Marketplace job never runs and nothing is released, whereas if the VSIX fails the packages are on npm unreferenced and inert and the tag is respent — so the ordering chooses which half is safe to have published alone
**And** the reverse ordering is named in the record as the forbidden one, because it would put an extension on the Marketplace naming package versions npm does not have, which a user cannot recover from
**And** the security scan gates the designer publish too, by `needs: security` on the job it depends on, without naming either of that workflow's jobs.

#### AC group 3 — every gate that runs before `vsce package`, named individually

**Given** that the root extension's team treats the pre-package gate list as the contract, and that at `53bc0b2` it is exactly the following
**When** the designer's publish path is built
**Then** the designer's path runs an equivalent, individually named gate for each of these, and the story's completion record lists them one by one rather than as "the gates":
- `yarn install --immutable`, with the `NPM_MINIMAL_AGE_GATE` escape hatch exported only when it has a value (`publish-extension.yml:325-342`)
- `yarn knowledge:contract:check` — the artifact-ownership and field-publication contract, run **before** any release-only mutation (`:346-347`)
- `yarn build:packages` (`:351-352`)
- `yarn build` — the non-production build, run **before** packaging because `yarn package` minifies away the `activateShared` symbol `test/webTarget.spec.ts` reads off `dist/extension.browser.js` (`:354-361`)
- `yarn typecheck` (`:363-364`)
- `bash scripts/prepare-documentation-sandbox.sh` (`:366-367`)
- `yarn test:ci` (`:371-402`), with `HEXASYNC_TEST_LINK: registry` deliberately **absent**
- `yarn version "$PACKAGE_VERSION" --immediate` plus the readback assertion that the manifest now says what the tag says (`:424-433`)
- `yarn workspace @beehexa/workflow-designer-vscode run cohort:write`, after `yarn build:packages`, between the version bump and the build, because the BOM and the nine `*_PACKAGE_VERSION` constants are derived from manifests the bump just rewrote (`:435-447`)
- the `@beehexa/*` pin rewrite and its two-direction proof that every pin and every package version reads the tag (`:449-528`)
- `yarn ai:index` and `yarn knowledge:bundle` (`:533-536`)
- `yarn package:after-contract` (`:540-541`), which is itself the chain at root `package.json:776`: `boundary:check`, `knowledge:public:check`, `knowledge:fields:check`, `knowledge:bundle:check`, `build:prod`, `check:web-bundle`, `prose:check`, `assets:readme:check`, `knowledge:inputs:check`, `ai:index:check`, `ai:examples:check`, `coverage:check`, `check:assets`, then `vsce package --no-dependencies`
- `xvfb-run -a yarn workspace @beehexa/workflow-designer-vscode run release:gate:release` (`:559-566`), the designer's own host gate in **release** mode, which is `release:gate:hosts` + `evidence:collect:release` = `package:vsix` → `smoke:packaged` → `smoke:vscode:desktop` (floor `1.90.0` and `stable`) → `smoke:vscode:web` → `smoke:vscode:remote` (`packages/workflow-designer-vscode/package.json:186-196`)
**And** the record carries the two orderings that were learned the hard way: `release:gate:release` runs **after** `yarn package:after-contract` so the artefact the gate exercises is the last one built (`:543-549`), and it is a **dedicated script name**, not `release:gate -- --release`, because yarn appends extra arguments to the end of the `&&` chain and the flag would silently stop applying the moment a step were appended (`:551-555`)
**And** `fetch-depth: 0` is kept on the checkout (`:283-289`), because `check:assets` diffs `assets/**` against the default branch and the default shallow fetch left it with nothing to diff, so it exited 0 and the gate was dead on every release.

#### AC group 4 — how the `.vsix` is produced, and stored before publishing

**Given** `packages/workflow-designer-vscode/package.json:184` — `"package:vsix": "yarn run build && cd vsix-staging && vsce package --no-dependencies --out ../evidence/workflow-designer-vscode.vsix"` — and `packages/workflow-designer-vscode/scripts/build.mjs:346-403`
**When** the designer `.vsix` is produced for publication
**Then** it is packaged from the `vsix-staging/` directory and not from the package root, because the workspace naming rule (every member is a scoped `@beehexa/*` package, asserted by `test/workflowPackageRelease.atdd.spec.ts`) and the VS Code naming rule (`vsce` rejects a scoped `name` outright) cannot both be satisfied by one manifest; the scope is stripped exactly once, at `build.mjs:364`, yielding the extension id `beehexa-corp.workflow-designer-vscode` (`build.mjs:346-355`)
**And** the staged manifest is the package manifest minus `exports`, `types`, `scripts`, `publishConfig`, `dependencies` and `devDependencies` (`build.mjs:362-363`), and the record states that this is the full strip list, so anything else the manifest carries ships
**And** the staging copy loop is `for (const asset of ['dist', 'images', 'assets', 'LICENSE'])` (`build.mjs:370-372`), and the post-staging `access()` assertions at `build.mjs:380-403` are extended rather than replaced, because they are the pattern that catches a silent drop
**And** the `.vsix` is written to `packages/workflow-designer-vscode/evidence/`, and the evidence directory is uploaded with `if-no-files-found: error` (`publish-extension.yml:568-575`)
**And** the `.vsix` is uploaded as a named, version-stamped workflow artifact with `if-no-files-found: error` and `retention-days: 90` **before** the publish step runs, exactly as `publish-extension.yml:593-601` does it — and the record carries the reason, which is measured history and not caution: that step used to be last, a publish timed out on `Request timeout: /_apis/gallery`, the failed step ended the job, and the one artefact that would have let the release be finished by hand was destroyed with the runner (`:577-592`)
**And** the record states that the stored artefact is byte-identical to what the publish step sends — the same file, checked by the same gates, not a rebuild — and gives the by-hand recovery command.

#### AC group 5 — the publish invocation

**Given** `publish-extension.yml:626-664`
**When** the designer is published
**Then** the invocation is `npx --yes @vscode/vsce publish --no-dependencies --packagePath <the designer's .vsix>` (`:650`), with `--packagePath` **required**, because `vsce publish` without it builds a second `.vsix` that no gate above has seen (`:603-604`), and `--no-dependencies` so no registry is needed at package time
**And** `VSCE_PAT` is supplied from `secrets.VSCE_PAT` as step-scoped `env` (`:627-628`) and never echoed
**And** the dry-run short-circuit is kept, printing the notice and exiting 0 before any gallery call (`:630-633`)
**And** a **pre-flight liveness probe** refuses before spending an attempt if the version is already live (`:643-646`), because a version can never be reused
**And** the publish is retried **three** times with a `20s`/`40s` backoff (`:648-661`)
**And** after every failed attempt the gallery is **re-probed**, and a live version is treated as a success, because a client-side timeout does not mean the upload failed — the request may have landed and the response been lost, and a naive retry would then hit "version already exists" and report a failed release that actually succeeded (`:610-613`, `:653-657`)
**And** the probe is the version's own `.vsix` asset URL, `https://<publisher>.gallery.vsassets.io/_apis/public/gallery/publisher/<publisher>/extension/<name>/<version>/assetbyname/Microsoft.VisualStudio.Services.VSIXPackage`, built from `publisher` and `name` read out of the staged manifest, answering 200 when the version exists and 404 when it does not (`:634-640`) — and the designer's probe uses the **stripped** name `workflow-designer-vscode`, not the scoped one
**And** the terminal failure message says the version is UNSPENT and names both recovery routes: re-run the job, or download the `.vsix` from the run's Artifacts and publish it by hand (`:663`).

#### AC group 6 — the metadata delta, measured against the manifest that is actually listed

**Given** the real bar is the root manifest `package.json` that the Marketplace has listed successfully at `2610.4.7`, not a theoretical checklist, and the comparison against `packages/workflow-designer-vscode/package.json` at `53bc0b2` is
| Field the listing is made of | Root (listed) | Designer | Action |
|---|---|---|---|
| `name` | `hexasync-templates` | `@beehexa/workflow-designer-vscode` | **scope stripped at `build.mjs:364`** → `workflow-designer-vscode`; no manifest change |
| `displayName` | `HexaSync Templates` | `Beehexa Workflow Designer` | present |
| `description` | present, >20 chars | 60 chars | present |
| `publisher` | `beehexa-corp` | `beehexa-corp` | present, and the same account |
| `version` | tag-stamped | tag-stamped | present |
| `license` | `SEE LICENSE IN LICENSE` | `SEE LICENSE IN LICENSE` | present, and `LICENSE` is on disk and in `files` |
| `icon` | `images/icon.png` | `images/icon.png` | present; must stay ≥128×128, square, real PNG |
| `engines.vscode` | `^1.101.0` | `^1.90.0` | present, caret form |
| `repository.url` | `https://…` | `https://…` | present |
| **`categories`** | `["Programming Languages","Linters","Other"]` | **ABSENT** | **ADD** — ≥2 entries, no placeholder |
| **`README.md`** | at repo root | **ABSENT from the package at `53bc0b2`** | **OWNED BY STORY 8.11** — 8.11 writes it and adds it to `files` **and** the staging loop; this story does **not** repeat that edit and asserts only the listing-page bar below |
| **`CHANGELOG.md`** | at repo root | **ABSENT from the package at `53bc0b2`** | **OWNED BY STORY 8.11** — same; this story asserts only its content convention below |
| `private` | absent | `true` | **LEAVE AS IS** — see AC group 7 |
**When** the listing metadata is added
**Then** exactly one row is closed **by this story** — `categories` — and nothing else in the table is changed; the `README.md` and `CHANGELOG.md` rows are closed by **Story 8.11**, which runs first, and this story's Given for them reads *present, because 8.11 put them there*. Ownership remains with Story 8.11 under FR129; this story retains the listing content bar and verification.
**And** `categories` has more than one entry and no placeholder, matching what `test/marketplaceReadiness.spec.ts:49-52` already enforces on the root
**And** the icon assertion is **dimensions, not bytes**: a real PNG header, width and height each ≥128, and width equal to height (`test/marketplaceReadiness.spec.ts:54-81`) — a file-size heuristic rejects a good flat-colour icon and accepts a 4 KB one-pixel image
**And** the `README.md` is written as the public listing page and is substantial (the root's bar is >4000 characters with a product section, `test/marketplaceReadiness.spec.ts:109-113`), and the `CHANGELOG.md` has real content and describes the `yymm.dd.count` scheme rather than pinning a version number, because the tag decides the version and no committed prose can match it (`:88-107`).

#### AC group 7 — the `files`-plus-staging-loop trap, and `private: true`

**Given** that the `files`-plus-staging-loop addition of `README.md` and `CHANGELOG.md` is **Story 8.11's**, performed in full there - both lists, a post-staging `access()` assertion each, and a gate that unpacks the produced `.vsix` - and that Story 8.11 precedes this story
**When** this story's publish path runs
**Then** it verifies rather than repeats: the `.vsix` it is about to publish is unpacked and both files asserted present, and if either is absent the publish fails naming **Story 8.11** as the owner of the gap rather than adding the file here
**And** no second copy of the `files`/staging-loop edit is introduced. The substance remains in Story 8.11 and is not weakened by being referenced from here.

**Given** that `--no-private` at `publish-extension.yml:273` and `:276` is on the **npm** publish glob `yarn workspaces foreach -A --no-private --include '@beehexa/*' npm publish` and nowhere else, and that `@beehexa/workflow-designer-vscode` is `"private": true` at `53bc0b2`
**When** the designer's Marketplace publish is implemented
**Then** the record states the measured finding: **`private: true` does not affect the Marketplace publish.** `vsce` never reads the `private` field — a grep for `private` across every file in `@vscode/vsce@4.0.0`'s `out/` directory returns only a Windows C# struct declaration and a secretlint rule id, with no manifest check — and the proof is already running: `release:gate:release` builds the designer `.vsix` with `vsce package` on every tagged release, from the staging manifest that **retains** `private: true` (it is not in `build.mjs:362-363`'s strip list), and that gate passes
**And** therefore `private: true` stays, and the record says so loudly enough that nobody "fixes" it to enable the listing: it is correct for the reason `publish-extension.yml:252-264` gives — the designer's `main` requires the `vscode` module, which exists only inside an extension host, so an `npm install` consumer could not import it; and `yarn npm publish` does **not** skip a private workspace, it exits 1 with `Usage Error: Private workspaces cannot be published`, which `foreach` propagates, so without `--no-private` one private workspace inside the `@beehexa/*` glob takes every other package's publish down with it
**And** `--no-private` is kept in preference to `--exclude <name>`, because it is derived from the manifests, so the next private workspace needs no workflow edit and the two facts that must agree — "this is not a library" and "do not publish it" — stay one fact rather than two lists that can drift
**And** no story expects `@beehexa/workflow-designer-vscode` on npm; the Marketplace is its only publication route, and `epics.md`'s Epic 8 preamble already records this.

#### AC group 8 — how a team member installs it, and why exit 0 cannot be trusted

**Given** root `package.json:813-814` — `install:vscode-server` and `install:vscode` (`--desktop`), both `node scripts/install-extension.mjs` — and `scripts/install-extension.mjs`
**When** the designer gets an equivalent one-command install
**Then** it packages with the local flag (`--local`, named at `install-extension.mjs:20` as the required one that is impossible to notice missing), passes `--no-update-package-json --no-git-tag-version` whenever an explicit version is given so a throwaway cache-busting install does not dirty the repo (`:277-280`), and refuses more than one version argument or a non-`MAJOR.MINOR.PATCH` one (`:60-70`)
**And** it discovers the host's **own** CLI rather than a `code` on `PATH` — `~/.vscode/cli/serve-web/*/bin/code-server`, then a `code-server` on `PATH`, overridable by `HEXASYNC_VSCODE_CLI` (`:182-215`) — because a `code` on `PATH` is often an older install than the running server, and installing into it appears to succeed and then does nothing (`:330-332`)
**And** it resolves the extensions directory (`~/.vscode-server/extensions`, `~/.local/share/code-server/extensions`, overridable by `HEXASYNC_VSCODE_EXTENSIONS_DIR`, `:226-229`)
**And** after `--install-extension` it **verifies against `extensions.json`** rather than trusting the exit code: it parses `<extensionsDir>/extensions.json`, filters to entries whose `identifier.id` matches, and collects **every** listed version rather than the first match (`:239-250`), then fails if the expected version is not among them (`:355-369`)
**And** the record states why exit 0 cannot be trusted: the CLI **refuses a downgrade and still exits 0**, so a newer installed version makes a successful-looking install a no-op — which is why the script snapshots the installed versions before, warns when a higher one is present (`:337-344`), and after the install distinguishes "declined as a downgrade" from "installed somewhere the server does not read" instead of blaming one cause for both (`:356-368`)
**And** it prints the cached-icon warning when the same version is reinstalled, because the extension folder path does not change and the host serves the icon and manifest from a URL keyed on that path, so a plain reload can show the old icon while the new files are on disk; code survives this because the bundle is re-read on activation (`:379-389`)
**And** it ends with the host-correct next step — *Developer: Reload Window* on desktop, **reload the browser tab** on a server (`:390-394`).

#### AC group 9 — Open VSX is settled, not open

**Given** Open VSX, which is **not part of the HexaSync publishing method** — settled, not awaiting any answer
**When** this story is complete
**Then** Open VSX remains unlisted, and the record states the position as settled with three kinds of evidence: measured absence from the registry on 2026-10-05 (`GET https://open-vsx.org/api/beehexa-corp` → `{"error":"Namespace not found: beehexa-corp"}`; `GET https://open-vsx.org/api/beehexa-corp/hexasync-templates` → `{"error":"Extension not found: beehexa-corp.hexasync-templates"}`; the search for `beehexa` → `totalSize: 0`), enforcement in the repository (`test/marketplaceReadiness.spec.ts:122` asserts no root script matches `/ovsx\s+publish/`, and there is no `ovsx` dependency, no namespace and no token anywhere in the repo), and the off-repository human prerequisite that is the reason — a separate namespace, a separate token and a signed Eclipse Contributor Agreement
**And** the named revisit trigger is **kept**, *"someone asks for a non-Marketplace install path"*: a settled deferral with a trigger is correct, and the record cites the three places it is already written down - `done/hexasync-templates-vscode-ext/features/connections-generator/prd/prd.md:984`, which lists Open VSX publishing under out-of-scope-for-MVP; `done/hexasync-templates-vscode-ext/features/connections-generator/architecture/ARCHITECTURE-SPINE.md:458`, which records the trigger; and `done/hexasync-templates-vscode-ext/features/toolchain-consolidation/architecture/ARCHITECTURE-SPINE.md:293`, which records it as an inherited deferral
**And** no artifact frames Open VSX as a pending decision, a question for the owner, or a release-boundary deferral; the install chapter states it plainly
**And** when the root's absence assertions are inverted for the **Marketplace** (below), the `ovsx` assertion at `:122` is **left intact**, because it encodes a settled position rather than an unfinished one.

#### AC group 10 — the suite follows the listing

**Given** `test/marketplaceReadiness.spec.ts`, which today asserts the *absence* of publication for the root extension under `describe("nothing in the install path depends on publishing (AC 2 · N6)")`
**When** the designer listing lands
**Then** the Marketplace absence assertions are deliberately **inverted** to presence assertions rather than quietly deleted, and the designer's own manifest is covered by the same metadata assertions the root's is
**And** the stale assertions that currently pin ADR 0010's false claims are fixed with them: `:216-222` asserts that decision 0010 still records the credentials as *missing* (`expect(decision).toContain("secrets.VSCE_PAT")`, `expect(decision).toMatch(/cannot run until/i)`), so correcting the ADR **fails this test** — the two must change together, and the story's record must say so
**And** the designer's publish step's success is verified by probing the designer's own gallery asset URL for the published version and asserting HTTP 200, rather than by trusting the step's exit code.

### Story 8.13: Remove the Surviving Designer Coupling From dashboard-v2

**Requirements:** FR92, FR32, NFR16

As an owner of the adoption boundary,
I want the coupling this repository reverted to be gone from the other repository too,
So that a stale branch cannot reintroduce a dependency the designer has withdrawn.

**Acceptance Criteria:**

**Given** `hexasync-saas/dashboard-v2`, whose default branch is `main`, and its local branch `feats/workflow-designer`, which `git rev-list --left-right --count origin/main...HEAD` reports as **2 ahead and 166 behind** and which `git ls-remote` shows is **not pushed** - both commits return `422 No commit found for SHA` from the GitHub API, and a code search for `WorkflowDesigner.vue` in that repository returns zero results
**When** the state is recorded
**Then** the record states that nothing is published: the coupling exists only in an unpushed local branch, so the exposure is that a future push or merge would reintroduce it, not that it is live
**And** the record states that this is the same coupling `a9d96dc` reverted in this repository, left standing in the other one
**And** the record states that FR32 places `dashboard-v2` outside the adoption gate, so the coupling violates FR32 regardless of whether it is pushed.

**Given** commit `7629ea91` on that branch, which adds `src/widgets/taskflow-designer/ui/WorkflowDesigner.vue` importing `createVueRenderer` from `@beehexa/hexasync-workflow-vue`, plus `src/widgets/taskflow-designer/index.ts` and a widget spec, and modifies `src/pages/monitoring/profiles/tasks/TaskFlow.vue`, `src/shared/lib/featureFlags.ts` and a TaskFlow ATDD spec
**And** commit `94e0452d`, its parent, which adds `src/pages/monitoring/profiles/tasks/__tests__/TaskFlow.sharedDesigner.atdd.spec.ts` attributed to "story 7.6", a numbering this breakdown abandoned
**When** the work is done
**Then** either both commits are reverted on that branch, leaving no `taskflow-designer` widget and no `@beehexa/hexasync-workflow-*` import in that repository, or the widget is re-homed behind the contract that replaced the reverted coupling and its spec is re-attributed to a story that exists in this breakdown
**And** whichever is chosen is recorded with its reason, and the other option is recorded as rejected
**And** a check asserts that `origin/main` of that repository contains no import of any `@beehexa/hexasync-workflow-*` or `@beehexa/workflow-designer-*` package, and fails naming the file if it does.

**Given** that this is a planning story and the change belongs to the other repository's owner
**When** this story is executed
**Then** the work is performed in `hexasync-saas/dashboard-v2` by that repository's own change process and not from this one
**And** no story in this epic edits that repository as a side effect
**And** the "story 7.6" attribution is recorded in this repository as a known stale reference so the abandoned numbering is not mistaken for current.


### Story 8.14: Fail the Build When Shipped Content Points Outside Its Own Artifact

**Requirements:** FR120, NFR45

**Completion dependencies:** 6.32 and 7.10 remove measured source-line and machine-path violations; 6.25 removes repository-path consumer navigation; 8.11 supplies VSIX prose/presence content. Run before those fixes to record the baseline, assign further baseline violations to existing content owners (including 6.31 or 7.9-7.12 when reached), and complete only when source and built-output absence/presence checks pass without new exemptions. Gate implementation is not passing-gate completion.

As the owner of a commercial package,
I want a gate that cannot be satisfied by a reference a consumer cannot follow,
So that the whole class stops recurring one string at a time.

**Acceptance Criteria:**

**Given** `shipped-artifact-self-containment-2026-10-05.md`, adopted 2026-10-05, and its forbidden list
**When** the gate runs
**Then** it fails on a repository-relative path, a source/test/spec/generator file with or without a line number, a BMAD document path, a build-machine absolute path (`/config/`, a home directory, a `file://` URL naming a developer's disk), a sibling-repository name used as a locator, a traversal escaping the artifact, and a development-tree file excluded from the artifact by `files`, the VSIX staging allowlist or `.vscodeignore`
**And** it names the file, the line and the offending snippet, as `bmadDocumentBoundary.mjs`'s `scanTextForBmadPaths` already does.

**Given** that a **comment does not ship** and is therefore outside this rule entirely
**When** the gate inspects a file
**Then** it reuses `scripts/lib/bmadDocumentBoundary.mjs`'s `stripCommentsAndStrings(source, { strings: false })` call shape - comments blanked, string literals kept - rather than restating a second quote-tracking loop
**And** the four permitted BMAD-citing comments the boundary gate's docblock already records still pass, unchanged.

**Given** `scripts/check-web-bundle.mjs`, whose own docblock at `:49-51` records that *"absence checks pass trivially on an empty file"*
**When** the gate is written
**Then** it is **two-sided**: an absence half for forbidden references and a presence half asserting the content the artifact is for is actually in it, in the style of `REQUIRED_IN_BUNDLES` at `:55-59` with a `why` per needle
**And** it scans the **built output** as well as source, because the source is not what a consumer reads - the `file:///config/...` strings are present in `extension/dist/mcp/dist/index.js` inside the VSIX, which no source-only scan would reach.

**Given** the inherited "match on the tree, not on the word" measurement at `bmadDocumentBoundary.mjs:51-65` - `docs/mcp-docs/planning-artifacts/` is an in-repo shipped path and a bare-word rule would redden on correct code, and *a gate that fires wrongly gets relaxed until it catches nothing*
**When** each new rule is admitted
**Then** it is measured against the real corpus first and its false-positive count recorded, exemptions are exact repo-relative paths with a recorded reason, the scope predicate is **exported** so its spec asserts the same predicate rather than restating it, and per-root coverage is printed so the gate can never silently measure nothing
**And** `bmadDocumentBoundary.mjs` is **not modified**: this gate adds its own rules in its own file and the boundary gate's rule set, exemptions and `GATE_OWN_FILES` list are left exactly as they are.

**Given** CI
**When** the change lands
**Then** the gate runs as its own named step in `.github/workflows/pr-checks.yml` beside the existing *"BMAD document boundary gate"* step, reachable from a root `package.json` script in the style of `boundary:check`, and is also asserted by a spec inside `yarn test:ci` so it is on every change's path
**And** **no existing gate, cap, assertion, equality or ceiling is weakened to make anything pass** - the response to a failing path is to delete the path.

### Story 8.15: Prove Installable Artifacts in a Directory With No Repository

**Requirements:** FR121

> **Corrected and renumbered 2026-10-09; reframed 2026-10-11.** This artifact-proof story depends on
> Stories 8.6, 8.11, 8.14, and the MCP document-delivery outcome of Story 7.9. It does not depend on retired
> Story 6.32, documentation-only Stories 7.11 or 7.12, or a standalone example application. **Scope
> 2026-10-11:** it proves locally packed artifacts only; no registry, Release-asset or Marketplace route
> and no release approval is a prerequisite.

As a developer,
I want the locally built artifacts exercised without access to the repository,
So that package and MCP delivery failures are found in the artifacts a consumer receives.

**Acceptance Criteria:**

**Given** the built VSIX and packed MCP tarball
**When** they are copied into a clean directory outside the checkout
**Then** the proof runs with no designer source tree, BMAD documents, or sibling repository available
**And** the harness fails if it can reach the checkout.

**Given** the unpacked artifacts
**When** the proof runs
**Then** required artifact-local paths resolve, the MCP server starts from the tarball, `bwd://index` is read, and every document URI advertised by that index returns a body
**And** shipped consumer documents and index metadata contain no machine-local path.

**Given** that registry publication, the GitHub Release asset and the Marketplace listing are withdrawn (Stories 8.5, 8.9 and 8.12 `[RETIRED 2026-10-11]`)
**When** the proof runs
**Then** it proves the locally packed tarball and locally built VSIX only and claims no publication route
**And** it does not execute every documentation example, enrich IntelliSense, alter client support behavior, or build a sample application merely to validate prose.

**Given** Story 8.6's existing no-checkout harness
**When** this story is implemented
**Then** it extends that harness rather than creating a second one.

## Epic 9: Make the Designer a Product an External Team Can Buy, Design In, and Ship

An external team installs the package and the playground, designs a profile and a workflow design in a real design tool, copies the finished configuration into its own Vue, React or vanilla application, and ships it under a licence and a version contract it can rely on.

### Story 9.1: Move HexaSync Behind an Optional Seam So the Playground Installs Without It

**Requirements:** FR98

As an external consumer with no HexaSync in my stack,
I want installing the playground to install no HexaSync package,
So that I take on no dependency on a product I do not use.

**Acceptance Criteria:**

**Given** `packages/workflow-designer-playground/package.json:31`, which declares `@beehexa/hexasync-template-engine` in `dependencies`, and `packages/workflow-designer-playground/src/index.ts:17`, which statically imports `vnextFlow` from it and uses it at `:2180` and `:2182`
**When** the seam is introduced
**Then** `vnextFlow` and every HexaSync source adapter are reachable only through a named optional export subpath or through a caller-supplied plugin registered at runtime
**And** the HexaSync package moves out of `dependencies` into `peerDependenciesMeta` marked optional, or out of the manifest entirely if the plugin seam carries it
**And** the main entry contains no static import of any `@beehexa/hexasync-*` specifier.

**Given** `@beehexa/workflow-designer-sources`, which declares `@beehexa/hexasync-template-frontend-flow` and `@beehexa/hexasync-template-worker-flow` at `packages/workflow-designer-sources/package.json:23-24`
**When** the playground's main entry is resolved
**Then** `-sources` is not reachable from it either, so neither transitive HexaSync package is installed
**And** a consumer that *does* want the HexaSync dialects gets them by importing the optional subpath, and that is the only way to get them.

**Given** the seam is in place
**When** `yarn why` or the lockfile closure is computed for a fresh install of the playground's main entry alone
**Then** no package whose name begins `@beehexa/hexasync-` appears in it
**And** the before and after closures are both recorded as evidence.

**Given** AD-18's recorded deviation, which states the playground edge needs *"either a move into `-sources` or an argued carve-out of its own"*
**When** this story completes
**Then** the architecture spine records the chosen Designer-owned optional adapter seam and removal of both main-entry coupling and the reverse engine-to-model dependency; the source adapter owns conversion while HexaSync-native compilation remains independent.
**And** the reverse `hexasync-template-engine -> @beehexa/workflow-designer-model` edge is removed under the owner's 2026-10-06 R1 decision: Designer-specific adapters/conversion exports move behind the Designer-owned source adapter seam, every in-repository caller is migrated, and obsolete engine exports/imports/dependencies are removed without compatibility shims
**And** HexaSync-native graph compilation remains in the MIT engine; the adapter uses the existing commercial Designer model contract rather than copying it into a second package, and exact readonly source-reference behavior is preserved
**And** the packed engine installs and its native compile path runs without any Designer package in its dependency closure, while the packed Designer adapter runs its conversion path against the canonical model; evidence identifies the actual tarballs and fails on a residual reverse edge.
**And** the chosen public seam is `@beehexa/workflow-designer-sources/hexasync`, exporting `projectVnextWorkflowInput`, `adaptVnextWorkflowDefinition` and their `ProjectVnextWorkflowInputInput`, `VnextNeutralElementData`, `VnextNeutralEdgeData`, `VnextWorkflowDefinitionAdapterInput` and `VnextWorkflowDefinitionAdapterResult` types; callers import them there, never from the MIT engine
**And** `compileVnextWorkflowGraph`, `compileVnextRegistrySnapshot` and native engine types stay in the engine; frontend/worker dialect adapters remain opt-in rather than leaking through the playground's main export.
**And** the sources package's native engine/frontend/worker dependencies are optional peers, its generic main export has no static HexaSync reachability, and a generic Designer installation does not auto-install them; the opt-in entry documents its required native peers
**And** adapter behavior tests move with their owner and still prove first-provider precedence, id-before-key lookup, exact readonly source references, entry/decision routing and mismatch diagnostics, and recursive group/port/route semantics; native compiler/registry/composite tests remain engine-owned. Obsolete source-text or dependency-copy incidental assertions are removed, not re-pinned.

### Story 9.2: Fail the Build When a Consumer Entry Can Reach HexaSync

**Requirements:** FR99, NFR41

As a maintainer,
I want the HexaSync-free entry asserted rather than remembered,
So that the decoupling cannot regress silently the way the playground edge already did.

**Acceptance Criteria:**

**Given** the existing assertions in `test/workflowPackageRelease.atdd.spec.ts` - the renderer-dependency equality at `:147-201`, the layer-isolation assertion at `:202-232` whose form is `expect(offenders).toEqual([])` with `offenders` as `` `${directory} -> ${dependency}` `` strings, and the designer/HexaSync disjointness assertion at `:249-280`
**When** the new assertion is added
**Then** it is written in the same `offenders`-array form, lives in the same suite, and **modifies none of them**
**And** dependency equalities/filters and runtime/security/capacity limits are not widened, relaxed, replaced or deleted. The approved2026-10-07 correction supersedes only enumerated heuristic artifact byte caps/ratchets.

**Given** the permitted designer-to-HexaSync edge set
**When** the assertion runs
**Then** it asserts that set as an **equality**, so that adding an edge fails *and* an argued edge disappearing fails
**And** the assertion covers both the declared manifest dependency and the statically reachable import graph from each consumer-facing package's main entry, because the playground defect was visible in both and a manifest-only check is what let it stand.

**Given** a deliberately reintroduced `@beehexa/hexasync-template-engine` import in the playground's main entry
**When** the suite runs
**Then** it fails
**And** the failure message names the package, the entry file and the offending specifier.

**Given** residual R3: the existing HexaSync-to-designer `ARGUED` edge-set equality enumerates only `packages/*`, excluding the root `hexasync-templates` extension manifest decoupled at `a9d96dc`
**When** this story adds the missing root coverage in the same suite
**Then** the root manifest is included as an additional checked input, with no permitted designer dependency, and reintroducing one fails naming the root package and offending specifier
**And** the existing exact-set assertion is retained; under the decided R1 cutover its expected HexaSync-to-Designer edge set becomes empty after 9.1 removes the sole engine-to-model edge. No new permitted edge, broader filter or relaxed equality is introduced.

**Given** residual R1's decided removal of the reverse engine-to-model edge by Story 9.1
**When** this story qualifies the cutover
**Then** the retained exact-set assertion covers every HexaSync package and the root extension manifest and reports zero Designer edges; deliberate restoration of the engine-to-model dependency fails naming the edge
**And** packed dependency-resolution proof confirms the MIT engine needs no commercial Designer artifact. This is engineering acceptance of an already-decided boundary, not another architect approval or a named consumer's adoption.
**And** qualification covers source/public exports, emitted declaration reachability and packed dependency closure as well as manifests, so a commercial Designer type leak or workspace-only resolution cannot conceal a residual dependency.

### Story 9.3: Split Every Consumer Entry So a Vue Consumer Never Ships React

**Requirements:** FR100, NFR42

As a Vue consumer,
I want my bundle to contain no React,
So that I pay for one framework and not three.

**Acceptance Criteria:**

**Given** `packages/workflow-designer-playground/src/index.ts:63-93`, which statically imports `react` at `:63-68`, `react-dom/client` at `:69`, `@beehexa/workflow-designer-react` at `:70-74`, `@beehexa/workflow-designer-vanilla` at `:75-79`, `vue` at `:80-88` and `@beehexa/workflow-designer-vue` at `:89-93`
**When** the barrel is split
**Then** per-framework export subpaths exist and each resolves only its own framework
**And** the pattern follows the shipped precedent documented at `packages/workflow-designer-playground/src/profileFolderSession.ts:4-12`, which records the same four factories at `2.26 MiB` through the barrel and `271 KB` through the subpath
**And** the existing `.`, `./packageVersion` and `./profileFolderSession` subpaths at `packages/workflow-designer-playground/package.json:7-20` keep working, with `.` either framework-free or documented as the everything entry.

**Given** a bare Vue application importing only the Vue subpath, and a bare React application importing only the React subpath
**When** each is built
**Then** the Vue build's dependency closure contains no `react` or `react-dom`, and the React build's contains no `vue` or `@vue-flow/core`
**And** each closure is measured and recorded against the `2.26 MiB` / `271 KB` baseline.

**Given** a consumer entry that pulls a framework runtime the consumer did not ask for
**When** the measurement gate runs
**Then** the build fails naming the entry and the runtime.

### Story 9.4: Mount a Live Renderer on the Playground Canvas

**Requirements:** FR101, UX-DR37, UX-DR39

As a designer using the playground,
I want to see my workflow on the canvas,
So that the tool shows me what I am designing.

**Acceptance Criteria:**

**Given** `packages/workflow-designer-playground/src/playgroundWorkspace.ts`, whose canvas region at `:198-204` contains one empty `workflowLevel` section, whose `render()` at `:246-262` only sets ARIA attributes and `data-canvas-mode`, and which mounts no renderer anywhere
**When** a profile and a workflow are active
**Then** the selected renderer is mounted into the canvas region and displays the resolved scene
**And** switching renderer mode remounts without losing profile, workflow, selection or diagnostic state.

**Given** the shipped playground app, which throws `'This playground surface is read-only.'` from `relayout`, `focus` and `navigate` (`packages/workflow-designer-vscode/src/playgroundApp/index.ts:93-95`, wired at `:111-113`)
**When** a surface really is read-only
**Then** the affordance is absent or disabled with a visible reason at the point the user reaches for it
**And** no user-reachable path throws to communicate read-only status.

**Given** any of the eleven destinations at `playgroundWorkspace.ts:38-51` that this epic has not yet given editors
**When** the user navigates to it
**Then** it shows an explicit, labelled not-yet-implemented statement
**And** no destination is a navigation label over an empty region.

### Story 9.5: Author a Workflow Design

**Requirements:** FR102, NFR43, NFR44

As a designer,
I want to build a workflow on the canvas,
So that I can produce the design my application will render.

**Acceptance Criteria:**

**Given** the mounted canvas
**When** I author
**Then** I can add, name, duplicate and delete steps; connect, reconnect and disconnect them; nest and un-nest subworkflows; move, resize and align nodes; and pan, zoom and fit the viewport
**And** every one of those is a single transactional edit.

**Given** a node whose shape declares `fixed` sizing
**When** I select it
**Then** it exposes no resize affordance, consistent with FR7.

**Given** a sequence of authored edits
**When** the same sequence is replayed
**Then** it produces byte-identical `WorkflowDesign` output, and undo followed by redo restores byte-identical state.

**Given** every affordance added here
**When** operated by keyboard alone with a screen reader
**Then** each is reachable, labelled and announced, and none is pointer-only.

**Given** the designer has no write-back adapter for any consumer's source of truth
**When** a design is authored
**Then** the edit lands only in playground state and the exported artifact, and the designer writes to no consumer system - the boundary reframed FR41 states.

### Story 9.6: Author Themes, Tokens and Style Regions

**Requirements:** FR103, NFR43, NFR44

As a designer,
I want form controls for global appearance,
So that I can style the product without writing YAML.

**Acceptance Criteria:**

**Given** the Theme Studio destination
**When** I open it
**Then** I can select the active theme, create a custom theme with a single parent, and edit every semantic token and every admitted style region and style property
**And** each control's input type matches the contract - numeric where the contract is numeric, a closed select where the vocabulary is closed, a colour control where the value is a colour.

**Given** an invalid value - an unknown region, an unknown style property, a missing parent, two parents, or an inheritance cycle
**When** I enter it
**Then** it is rejected at the control with the reason, not accepted and failed at save.

**Given** a region the contract declares as carrying no projected style under FR97 and Stories 1.11-1.15
**When** it is presented
**Then** it is labelled as carrying no projected style rather than offered as if it had an effect.

### Story 9.7: Author the Shape Catalogue

**Requirements:** FR104, NFR43

As a designer,
I want to choose and size node shapes,
So that my nodes look the way my product needs.

**Acceptance Criteria:**

**Given** the Shape Studio destination
**When** I author a shape
**Then** I can choose among the ten version-1 geometries, set `fixed` or `resizable` sizing, set exact width and height and optional minimum and maximum dimensions, and set the shape's content key
**And** the published dimension bounds are enforced at the control.

**Given** a shape referenced by a node rule's `result.shapeId`
**When** I attempt to delete it
**Then** the deletion is refused or the referencing rules are named, so no profile is left with a dangling shape reference.

### Story 9.8: Author Node Classification Rules and See the Trace

**Requirements:** FR105, NFR43

As a designer,
I want to write and debug classification rules in the tool,
So that I can see why a step resolved the way it did.

**Acceptance Criteria:**

**Given** the Node Rule Studio destination
**When** I author rules
**Then** I can create, reorder, enable, disable and delete them, edit simple declared-field matchers against the seven matchable step fields, and edit a bounded JSONata classifier.

**Given** a selected step
**When** the trace is shown
**Then** it names every matched rule, each one's priority, specificity and declaration index, and the deterministic winner, in the documented winner order
**And** an invalid or timed-out JSONata evaluation shows the documented fallback and its diagnostic rather than a blank result.

### Story 9.9: Author Connectivity Rules

**Requirements:** FR106, NFR43

As a designer,
I want form controls for connection appearance,
So that my arrows and handles look right without hand-editing YAML.

**Acceptance Criteria:**

**Given** the Connectivity Studio destination
**When** I author a rule
**Then** I can select by source shape, target shape or both, and set colour, edge path, stroke, marker form and placement, and source and target handle forms, each from its closed vocabulary
**And** a rule declaring neither endpoint is rejected at the control.

**Given** a resolved connection
**When** it renders
**Then** the one resolved colour applies unchanged to edge, marker, source handle and target handle, and the studio shows that it does.

**Given** two rules that conflict
**When** both match
**Then** the studio shows the deterministic winner and the competing rule, in the documented endpoint-specificity order.

### Story 9.10: Put Every Editor Behind One Transactional Model

**Requirements:** FR107, NFR44

As a designer,
I want one undo stack and one dirty indicator,
So that the tool behaves as one tool.

**Acceptance Criteria:**

**Given** edits made in any studio and on the canvas
**When** I undo or redo
**Then** one shared stack applies, in authored order, across all of them.

**Given** unsaved work
**When** any destination is open
**Then** the dirty state is visible from every destination, and profile replacement remains atomic.

**Given** any edit
**When** it lands
**Then** the Content Preview and Diagnostics destinations reflect it without a manual refresh
**And** no editor mutates state owned by another.

### Story 9.11: Make the Playground Installable and Runnable by an External Team

**Requirements:** FR108

As an external team,
I want to install the playground and run it,
So that I can use the design tool without a checkout of the vendor's repository.

**Acceptance Criteria:**

**Given** `packages/workflow-designer-playground/package.json`, which has no `bin`, whose only scripts are `typecheck` and `build` at `:26-29`, whose exports are `.`, `./packageVersion` and `./profileFolderSession` at `:7-20`, whose `files` is `["dist"]` at `:22-24`, and which contains no `.html` file
**When** this story completes
**Then** the package exposes an executable entry, an application entry and an HTML document, all included in `files` so they reach the tarball
**And** either a local development server ships and is launched by the executable entry, or a documented shell the team runs ships inside the package, and the choice is recorded with the rejected option.

**Given** a machine with no checkout of this repository
**When** the documented install-and-run commands are executed
**Then** the design tool opens in a browser and a user can author a profile
**And** the verification is performed against a real install from the locally packed tarball (`npm pack`) into a directory outside the checkout, not against the workspace; no registry publication is required (**scope 2026-10-11**).

**Given** the operational envelope AD-31 fixes
**When** the server runs
**Then** it binds loopback only, requires no backend and fetches no runtime `latest` package.

### Story 9.12: Load a Profile Folder in a Plain Vite or Webpack Application

**Requirements:** FR109, FR110

As a consumer on a plain bundler,
I want to open and save a profile folder,
So that my team can keep the profile in its own repository.

**Acceptance Criteria:**

**Given** the adapters that exist today - `createBrowserProfileFolderAdapter` at `packages/workflow-designer-playground/src/profileFolderAdapters.ts:429`, which needs the File System Access API, and `createWorkspaceFsProfileFolderAdapter` at `:627`, plus the VS Code bridge at `packages/workflow-designer-vscode/src/profileFolderBridge.ts:264,277` and the Node HTTP bridge at `playgroundBridgeServer.node.ts:692`
**When** the plain-bundler adapter ships
**Then** a Vite application and a webpack application each open, read and save a profile folder with no VS Code API and no Node HTTP bridge
**And** the adapter states the host capabilities it requires and fails closed with a named diagnostic where they are absent, rather than appearing to work.

**Given** that `designer.yaml` is YAML and required (`packages/workflow-designer-vscode/src/profileFolderWorkspace.ts:63`, `:185-186`) while `samples/<id>.yaml` members are canonical JSON emitted and parsed at `packages/workflow-designer-vscode/src/profileCommands.ts:419-423`
**When** one parser is adopted
**Then** a hand-written YAML sample is parsed and loads, and the format of every folder member is stated in one place
**And** canonical emission for round-trip determinism is preserved, so FR2's stable ordering and deterministic re-export are unaffected.

**Given** `profileCommands.ts:451-452`, `const id = sampleIdFromMemberPath(file.path); if (id === undefined) continue;`, which drops a member with no diagnostic and then removes it from the republished candidate at `:496`
**When** a member cannot be identified or parsed
**Then** a diagnostic names the file and the reason
**And** no member is ever dropped from projected or republished state silently
**And** a test loads a folder containing one unidentifiable member and asserts both the diagnostic and that the member is not deleted.

### Story 9.13: Export and Import From the Design UI, and Say What the Artifact Is

**Requirements:** FR111, FR112, UX-DR38

As a buyer,
I want to copy the finished configuration out of the tool,
So that my own project can run it.

**Acceptance Criteria:**

**Given** that bundle export exists today only as the VS Code command `exportProfile` at `packages/workflow-designer-vscode/src/profileCommands.ts:643`, surfaced only through `menus.commandPalette` at `packages/workflow-designer-vscode/package.json:147-148`
**When** this story completes
**Then** export and import are visible affordances in the Import/Export destination of the design UI, each stating what it will produce or consume and under which file names
**And** the existing `exportDesignerProfileYaml` (`packages/workflow-designer-profile/src/designerProfileYaml.ts:1093`) and the `createProfileSampleBundleExchangeSession` `prepareImport`/`activateImport` flow are reused, not reimplemented, and the command-palette route keeps working.

**Given** that `DesignerProfile` carries no node position and no viewport - they live in the separately versioned `WorkflowDesign` (`packages/workflow-designer-model/src/workflowDesign.ts:32`, `:41`, `:46-52`, `:61-69`, versioned at `:1`; `DesignerProfile` versioned at `packages/workflow-designer-profile/src/designerProfile.ts:22`), as `specs/spec-beehexa-workflow-designer/surface-contracts.md:5` also states
**When** "the finished configuration" is defined
**Then** the product states that it is **two artifacts**, decides and records whether they travel as one bundle or two files, names them, and states each one's version field
**And** the separate versioning of `DesignerProfile` and `WorkflowDesign` is **not** collapsed - the Additional Requirements bullet keeping them separately versioned stands
**And** the decision is recorded with the rejected option and its reason.

**Given** the exported artifact
**When** it is imported on another machine and in a consumer application
**Then** it round-trips without loss and renders the same resolved design
**And** the documentation states what the artifact does **not** carry - framework components, host callbacks, executable content, and the consumer's workflow source.

### Story 9.14: Ship One Runnable Mount Example and a README Per Consumer-Facing Package

**Requirements:** FR113, FR114, FR115

> **Documentation boundary — 2026-10-09.** This is independent product/example work. It is not a
> prerequisite for Story 7.12 and must not be created merely to prove that a document is accurate.
> Epic 6–7 may document existing public mount APIs without building these applications.

As a consumer developer,
I want a working example and a README,
So that I do not reverse-engineer the mount from a test file.

**Acceptance Criteria:**

**Given** that a Vue consumer today writes roughly forty-five lines of glue including a hand-rolled read-only designer facade, because `createWorkflowDesignerFacade` is defined at `packages/workflow-designer-model/src/workflowDesignerFacade.ts:665` and exported through `packages/workflow-designer-model/src/index.ts:73` and `packages/workflow-designer-core/src/index.ts:1` but appears in **no `.md` file in the repository**
**When** this story completes
**Then** the read-only facade factory is documented at a named entry with a copyable minimal call, and the hand-rolled stub is unnecessary
**And** the example's glue is measured and recorded, and is materially shorter than the forty-five lines it replaces.

**Given** `packages/workflow-designer-mcp/README.md` is the only README under any `packages/workflow-designer-*` or `packages/hexasync-workflow-*` directory
**When** this story completes
**Then** every consumer-facing designer package carries a README stating what it is, what to install, the minimum mount, and its peer requirements
**And** each README is inside the packed tarball, satisfying FR88 for these packages rather than duplicating it.

**Given** that omitting the renderer's peer graph-library stylesheet breaks the canvas silently
**When** the Vue and React READMEs and examples are written
**Then** each names the exact stylesheet import its peer graph library requires - `@vue-flow/core` for Vue and `@xyflow/react` for React - as a required step, with the symptom of omitting it stated
**And** a check fails if an example omits it.

**Given** one runnable example per framework - Vue, React and vanilla
**When** CI runs
**Then** each example is installed, built and executed, and renders a workflow from an exported artifact
**And** an example that stops building fails the build.

### Story 9.15: Make the Licence Reach the Buyer Inside the Artifact

**Requirements:** FR116, FR131, FR132, NFR47

**Commercial decision — FINAL; implementation obligations, not another approval:** the twelve Designer packages and Designer VSIX ship commercial. Implement the repository/artifact-local scope boundary, preserve any rights already granted under prior MIT-labelled distribution without claiming retroactive revocation, elect Apache-2.0 for DOMPurify, and fulfill EPL-2.0 notices/source-availability obligations for shipped ELK code. Story completion proves those concrete artifacts and obligations; no repeated commercial/legal sign-off is required.

**Scope note 2026-10-11 (development-only scope change):** the commercial licence, scope statement, notices and corresponding-source artifacts remain required product content, verified on locally packed tarballs and the locally built VSIX. The former ordering "must pass before 8.5/8.9/8.12 publication" is void because those stories are `[RETIRED 2026-10-11]`; nothing here waits on publication.

> **[Decided 2026-10-05 — the Workflow Designer ships under a commercial licence, not MIT.]** Owner
> decision of this date (giale@beehexa.com), recorded in full in
> `planning-artifacts/licensing-and-support-decision-2026-10-05.md`. The rejected option is MIT, recorded
> there with its reason. This story no longer *asks* for the decision; it implements it.
>
> **Prior grants are preserved.** Already-distributed MIT artifacts retain their granted rights; no
> later scope statement revokes them. The commercial decision governs future Designer distributions,
> without assuming that a public-registry `404` proves no earlier internal distribution. Public baseline:
> - **`beehexa-corp.hexasync-templates`** is live on the VS Code Marketplace at **`2610.4.7`**, first
>   published **2026-08-08T04:35:31Z**, **12** published versions, and its version asset list carries
>   `Microsoft.VisualStudio.Services.Content.License` - the root MIT `LICENSE`, which `.vscodeignore:89`
>   explicitly keeps in the artifact. Those twelve artifacts are MIT and stay MIT.
> - That VSIX contains **zero** Workflow Designer code. Its four bundles are `dist/extension.node.js`,
>   `dist/extension.browser.js`, `dist/mcp/server.js` and `dist/webview/flowDiagram.js`, built from
>   `src/` and `packages/hexasync-template-ide-mcp/src/` (`esbuild.mjs:185-250`); a sweep of `src/` found
>   **zero** references to any `workflow-designer-*` package, and `.vscodeignore` excludes `packages/**`.
> - **No `@beehexa/workflow-designer-*` package has ever been published**: all twelve return `404` from
>   `registry.npmjs.org`, probed 2026-10-05.
> - **22 sibling packages ARE published MIT**: the 17 `@beehexa/hexasync-template-*` and the 5
>   `@beehexa/hexasync-workflow-*`, all at `2610.4.7`. They are MIT and stay MIT.
>
> **The final product boundary:** future Designer artifacts use the commercial licence; the root
> `hexasync-templates` extension and the 22 published sibling packages remain MIT. Any rights already
> granted under earlier distribution are preserved; this story does not claim to revoke them.
> Commercial packaging and redistribution obligations implement the decision, not reopen it.
>
> **[Resolved 2026-10-06 after the owner's reaffirmation.]** The former section 7 approval loop is
> replaced by executable obligations: complete root scope plus self-contained shipped commercial
> scope; preservation of prior grants; explicit DOMPurify Apache-2.0 election; ELK EPL-2.0 licence,
> attribution and corresponding-source availability for redistributed covered code. Record the
> shipped versions and any modifications, and fail distribution checks when required materials are
> missing. Do not treat a dependency's licence as the licence of the whole commercial Designer.

**Acceptance Criteria:**

**Given** repository `LICENSE:1`, which is `MIT License`, `Copyright (c) 2026 HexaSync`, with **no scope statement of any kind** - nothing in the file, in the root `package.json`, or in any `packages/*` manifest says which packages it governs, so by default it reads as covering the whole repository including `packages/workflow-designer-*` - and that 33 of the 34 `packages/*` manifests declare `"license": "SEE LICENSE IN ../../LICENSE"` while their `files` is `["dist"]`, so the referenced licence is outside the tarball
**When** this story completes
**Then** the decision is **implemented as decided**: a **commercial** licence file, not MIT, governs the twelve `packages/workflow-designer-*` packages and the designer VSIX
**And** the root MIT `LICENSE` is **left byte-identical** - it is the licence of twelve already-published Marketplace artifacts and 22 already-published npm packages, and editing it would not change what those artifacts already granted
**And** a **scope statement** is added so that two products in one repository are never ambiguous: the exhaustive by-path statement for all 34 `packages/*` is carried in the root `LICENSE`'s neighbourhood as a non-editing addition (a `LICENSES.md` or a `## Scope` section of `README`, not an edit to `LICENSE` itself), as FR132 requires
**And** the same commercial/MIT boundary is restated completely inside each designer package's own licence file, naming the governed artifacts by **published package name**, never by repository path; the shipped statement is self-contained and points to no repository-only statement. If it cites an additional exhaustive statement, that statement is included inside the same artifact under an artifact-local locator and is expressed by published package name, not repository path. (**CORRECTED 2026-10-06, final audit:** neither printing repository paths nor replacing them with a pointer to a nonshipped root scope statement satisfies self-containment. The exhaustive by-path audit remains required in the repository; the buyer receives the complete boundary inside the artifact. No licence obligation or gate is weakened.)

**Given** the pattern already correct in this repository - `packages/workflow-designer-vscode`, which declares `"SEE LICENSE IN LICENSE"`, carries its own `LICENSE` file on disk, lists `LICENSE` in `files` (`package.json:30`), and copies it into the VSIX staging directory at `scripts/build.mjs:370` - and that its `LICENSE` is today a **byte copy of the root MIT text**
**When** the commercial licence is introduced
**Then** every one of the twelve `packages/workflow-designer-*` packages carries a commercial licence file **inside its own directory**, declares `"license": "SEE LICENSE IN LICENSE"` pointing at that present file, and lists it in `files`
**And** future `workflow-designer-vscode` builds replace their local MIT licence content with the commercial text; any previously granted rights survive and no claim of retroactive revocation is made
**And** the licence reaches the buyer by **both** routes it must travel: inside **every designer package tarball** and inside the **VSIX**.

**Given** that a prior audit established that content must be in **both** the `files` array and the VSIX staging copy loop or it is silently dropped - `files` survives the manifest rewrite and `vsce` honours it (`packages/workflow-designer-vscode/scripts/build.mjs:374-378`), and the copy loop at `:370` is the only thing that puts a non-`dist` asset into the staging directory
**When** the licence and the notices are added
**Then** **both** are updated in the same change: the `files` array **and** the staging copy loop list the licence file and the notices file
**And** the asserted-paths list at `scripts/build.mjs:380-397` gains an entry for each, so a silent drop fails the build rather than reaching a buyer
**And** NFR46's rule is honoured: the shipped-path list stays an **equality**, and nothing in it is removed, widened or relaxed to make room.

**Given** the four packages whose `files` is not `["dist"]` - `hexasync-template-model` (`["dist","manifests"]`), `workflow-designer-intellisense` (`["dist","assets/intellisense"]`), `workflow-designer-mcp` (`["dist/**/*.js","dist/**/*.d.ts"]`) and `workflow-designer-vscode` (six entries)
**When** the licence file is added
**Then** each one's own `files` form is respected rather than overwritten - in particular `workflow-designer-mcp`, whose `files` is **two globs under `dist/` and no bare directory**, so a licence file at the package root is **not** matched by either glob and needs its own explicit entry
**And** `hexasync-template-model` is **not** given a commercial licence: it is one of the 22 already-published MIT packages and is outside this decision's scope; its dangling `../../LICENSE` pointer is a **separate, already-published defect** recorded in `licensing-and-support-decision-2026-10-05.md` §6 and owned by no story here.

**Given** that a commercial product redistributing third-party code must carry that code's attribution notices, and the measured shipped dependency tree - derived from the bundler by `scripts/lib/shippedSet.mjs`, which is the only thing that knows what the artifact actually carries, and which resolves versions from `node_modules` rather than from `yarn.lock` for the reason its own docblock records
**When** a `THIRD-PARTY-NOTICES` artifact is produced
**Then** it is **generated from the real dependency tree** by that same derivation, never hand-written and never a static list, so a dependency added tomorrow cannot be absent from it
**And** it carries, per package, the name, the resolved version, the SPDX expression and the **full verbatim licence text** read from that package's own licence file on disk
**And** it is shipped **alongside the licence** in every designer package tarball and in the VSIX, by both routes above
**And** the measured baseline it must reproduce is recorded as a figure: **80** shipped third-party packages at `83d6627`, SPDX distribution **35 ISC, 28 MIT, 6 Apache-2.0, 6 BSD-3-Clause, 1 BlueOak-1.0.0, 1 EPL-2.0, 1 `(MPL-2.0 OR Apache-2.0)`, 1 Unlicense, 1 with no `license` field** (`khroma@2.1.0`, which carries a `license` file but declares no field) - plus the six direct dependencies of `workflow-designer-vscode` that the current production bundle does not yet reach, all permissive: `react@19.3.0` MIT, `react-dom@19.3.0` MIT, `vue@3.5.43` MIT, `@xyflow/react@12.11.6` MIT, `@vue-flow/core@1.48.2` MIT, and `jsonata@2.2.2` MIT (`workflow-designer-core`), `yaml@2.9.0` ISC (`workflow-designer-profile`), `smol-toml@1.9.0` BSD-3-Clause (`workflow-designer-mcp`)
**And** no dependency in the measured tree is GPL, AGPL, LGPL or SSPL, stated as a measured negative rather than an assumption. `dompurify@3.4.16` explicitly elects **Apache-2.0**, retaining its required licence/notices; `elkjs@0.9.3` fulfils **EPL-2.0** distribution obligations. These are decided implementation requirements, not referrals for another licensing approval.
**And** every shipped package resolves to a licence file on disk - measured: **zero** of the 80 are missing one - so a package whose licence text cannot be read is a **build failure**, never an omission.
**And** `khroma` resolves to its actual MIT licence text despite the missing manifest field, preserving its copyright, permission and disclaimer; missing fields are not silently interpreted as unlicensed or excluded from notices
**And** every actually EPL-bearing artifact includes `third-party-sources/elkjs-<resolvedVersion>.tar.gz` and an artifact-local `SOURCE-AVAILABILITY` manifest identifying that archive, checksum, exact upstream revisions, covered files/modifications and extraction directions; an npm/minified-only archive or external/maintainer source pointer is insufficient
**And** the archive contains the preferred form for modification, including the matching ELK Java source and GWT build configuration behind generated `elk-worker.js`; source obligations are derived from the artifact's actual covered code, not copied blindly from the root dependency tree
**And** source/notices assets participate in actual artifact ownership inventories, byte observations and shipped-path equality gates. Missing/incomplete corresponding source or notices fail the named artifact; byte totals alone never justify omission. Identified independently owned distribution constraints remain binding.
**And** isolated offline extraction resolves the corresponding source from the installed artifact alone, and the commercial terms preserve covered-source rights and the distributor responsibilities required by EPL-2.0 §4 rather than extending proprietary restrictions over covered source.

**Given** a packed tarball for every publishable designer package, and the built designer VSIX
**When** the gate inspects them
**Then** it **fails** when any shipped artifact lacks its licence file or lacks its third-party notices, naming the artifact and which of the two is missing
**And** it fails when a manifest's `license` field names a path that is not present inside that artifact - the exact defect this story exists to close
**And** it fails when the notices file does not account for every package the derivation reports, naming the unaccounted package, so the notices cannot drift behind the tree
**And** the gate fails for an EPL-bearing artifact whose source archive/manifest is absent, checksum is wrong, or source does not correspond to its shipped version/modifications; it also verifies the recorded DOMPurify Apache-2.0 election
**And** the gate runs in CI on every change, beside the self-containment gate of NFR45, and it **adds** assertions rather than modifying, widening or relaxing any existing one.

**Given** that a commercial product is being sold
**When** the decision is recorded
**Then** it states whether the five `@beehexa/hexasync-workflow-*` packages - a different, pre-designer product - are affected, and the answer is **no**, so no story here relicenses, republishes or renames them
**And** the same answer is recorded for the 17 `@beehexa/hexasync-template-*` packages and for the live `beehexa-corp.hexasync-templates` Marketplace extension: **all 22 npm packages and all 12 published VSIX versions stay MIT**, unaffected, and the **repository-side** scope statement names them as MIT by path, while any restatement that ships inside an artifact names them by published package name (**CORRECTED 2026-10-06:** "by path" was unqualified here and could be read back onto the shipped restatement that the first criterion of this story deliberately moved off repository paths; the by-path form is the repository statement's, as FR132 asks)
**And** the measured pre-cutover commercial-to-MIT dependency direction is recorded as baseline, not a requirement to preserve main-entry coupling: after 9.1, HexaSync dialect adapters are reachable only through the optional Designer-owned `-sources/hexasync` seam, while the MIT engine has no Designer dependency.

### Story 9.16: Publish the Integration Contract as a Contract

**Requirements:** FR29 (reframed), FR41 (reframed), UX-DR17

As a consumer architect in some other repository,
I want the integration contract documented as a contract I adapt to,
So that I can activate the designer on my own surfaces without the vendor knowing anything about my product.

**Acceptance Criteria:**

**Given** the contract built by Epic 5 Story 5.1, reframed
**When** it is published
**Then** the documentation states host and route identity, capability and protocol version, duplicate policy, the activation handshake, lookup, disposal, and the diagnostics of every failure, with a copyable example registration
**And** no part of the documentation names a HexaSync product, repository, route or directory path as the subject of a requirement or an example - a generic consumer is the example.

**Given** reframed FR41's boundary
**When** the contract is documented
**Then** it states that step-editing affordances appear only when the consumer declares the capability, that write-back is the consumer's adapter and never the designer's, and that the playground's own design authoring is **not** a write-back path
**And** it states that the product's release does not depend on any consumer adopting it.

**Given** AD-29 and AD-30 in `planning-artifacts/architecture/architecture-workflow-designer-2026-09-25/ARCHITECTURE-SPINE.md`
**When** this story completes
**Then** AD-29 is re-graded from `[PLANNED - Epic 5, DEFERRED]` to planned-and-scheduled under reframed FR29
**And** AD-30's adoption record, state machine and its rule *"CAP-12 completes only at `legacy-removed`"* are recorded as `[RETIRED 2026-10-05]` with the ground, and AD-33 and AD-36 are restated as **binding and unaffected**.

### Story 9.17: Give the Buyer a Version They Can Write a Range Against

**Requirements:** FR117, FR78 (moved from retired Story 8.5), FR85 (consumer-local residue), FR52 (reconciliation only)

> **REFRAMED 2026-10-11 — development-only scope change.** Retired Story 8.5's consumer-local residue -
> the local version contract, the cohort-`bomHash` version statement and the MCP version-status report -
> moves here. Every criterion is proved against **locally packed artifacts** and the cohort generated for
> the candidate under test; no registry publication, tag or release is a prerequisite. The former
> dependency on retired Story 8.5 is replaced by Story 8.1.

As a buyer's build engineer,
I want a semver range I can depend on,
So that my lockfile and my upgrade policy work.

**Acceptance Criteria:**

**Given** FR52, which requires the documentation to report the product as the release-cohort `bomHash` plus a per-component table and **never as a single version string**, because the shipped cohort is not version-uniform
**When** the external version contract is published
**Then** FR52's rule is **not weakened, relaxed or amended**
**And** the two are reconciled explicitly as answering different questions: the `bomHash` identifies *which cohort shipped*, for support and evidence; the per-package version is *what a consumer depends on*, for resolution
**And** the documentation states which to quote in which situation, so a reader never has to choose.

**Given** the consumer-facing packages and the branch's split committed version line - `2608.7.4` on `-core`, `-model` and `-profile`, and `2608.20.17` on the other nine - and the registry holding `@beehexa/hexasync-workflow-*` at `2610.4.7` for a different, pre-designer product
**When** the contract is published
**Then** each declares a version a package manager can range against, the versioning scheme is stated, and the relationship between a package's version and the cohort `bomHash` is stated
**And** the scheme is reconciled against the repository's existing `yymm.dd.count` stamping convention (`scripts/releaseVersion.mjs`), which it must not contradict, and states that committed manifest values are a floor and not authoritative, so the split values are not a blocker and must not be hand-reconciled
**And** it states that no `@beehexa/workflow-designer-*` name collides with an `@beehexa/hexasync-workflow-*` name.

**Given** the locally packed tarball of every consumer-facing package
**When** a buyer-shaped `^x.y.z` range written per the documented contract is checked against them
**Then** a test asserts with the package manager's semver resolution that every packed manifest version satisfies the documented scheme and the documented range, and that a local consumer install of the tarballs resolves
**And** no registry publication is required for the proof.

**Given** the cohort is not version-uniform
**When** the documentation's version statement is produced
**Then** it identifies the release by the cohort `bomHash` plus the per-component version table and never by a single version string
**And** a gate fails the documentation build on any sentence that names one version as the product's version
**And** the `bomHash` quoted is the one regenerated by the repository's cohort generator for the candidate under test.

**Given** the MCP version-status tool and resource in the locally packed MCP tarball
**When** either surface is read
**Then** both report the same release-cohort `bomHash`, component versions, and protocol versions produced for the candidate
**And** an unavailable cohort is reported as an explicit named status rather than a silent `null`.

### Story 9.18: Publish the API Stability, Deprecation and Support Boundaries

**Requirements:** FR118, FR119, FR124, FR130

**Commercial/support decision — FINAL:** the Designer is commercial. Publish the measured-configuration support policy recorded in `licensing-and-support-decision-2026-10-05.md`: measured client/host/version/platform configurations are supported; unmeasured configurations are manual/unverified, not falsely certified or blanket-denied. Story 9.15 implements licence and third-party distribution obligations. No repeat commercial/legal approval or go-to-market sign-off is a story prerequisite.

As a buyer planning a multi-year build,
I want to know what is stable, how I will be warned, and what support I have,
So that I can commit to the product.

**Acceptance Criteria:**

**Given** the public entries of every consumer-facing package
**When** the surface is published
**Then** every entry is enumerated with a stability class, and anything not enumerated is stated to be internal and unsupported
**And** a check fails when a package exports a public entry the enumeration does not list.

**Given** a deprecation
**When** the policy is published
**Then** it states the notice period, the signal a consumer receives, and what a major change may and may not do
**And** it states the policy's interaction with the cohort `bomHash` rule, consistent with Story 9.17.

**Given** a buyer
**When** the support boundary is published
**Then** it states what the buyer may ask for, what is out of scope, the channel, and what is covered by which licence or contract
**And** the statement is consistent with the licence decision recorded in Story 9.15.

**Given** client admission or measured-support behavior
**When** that policy changes
**Then** this story owns the runtime/support decision and its published boundary outside the documentation epics
**And** Epic 7 documents the current result without adding evidence rows, probes, registration branches, or engine changes.

## Epic 10: Use Graphkit as an Independent Community Product

Community consumers install the Designer through independent packages, MCP, AI toolkit, playground or the optional own extension, with no Templates extension or source checkout.

### Story 10.1: Extract Designer Into Graphkit

**Requirements:** FR133, CAP-16, AD-18, AD-41.

As a community maintainer, I want the complete Designer in its own repository, so that I can build and use it without an unrelated product checkout.

**Acceptance Criteria:**

**Given** the current canonical Designer source and preserved dirty user changes
**When** extraction completes in Graphkit
**Then** all twelve existing Designer packages, their needed scripts/docs/QA/test assets and local dependency graph live in Graphkit with unchanged public names and command IDs
**And** builds, tests and runtime resolve only local product assets or declared third-party/optional consumer peers, never Templates checkout or ideation-hub
**And** obsolete Designer source packages/callers/config in Templates are removed without shims while unrelated product behavior and user changes are preserved
**And** root MIT grants, artifact-local Designer licenses, prior rights and third-party materials remain intact
**And** one actual Graphkit build/package/runtime smoke proves the changed boundary; file existence or planning completion alone never closes the story.

### Story 10.2: Install Independent MCP and Playground

**Requirements:** FR134, CAP-6, CAP-8, CAP-14, CAP-16, AD-42.
**Dependencies:** Story10.1.

As a community user, I want MCP and playground independently installable, so that my editor choice does not determine access to Designer.

**Acceptance Criteria:**

**Given** normal locally packed Graphkit artifacts and no extension/source checkout
**When** MCP is launched from a clean directory using explicit `npx --yes --package=/absolute/archive.tgz workflow-designer-mcp`
**Then** initialize, one baseline tool and one resource read succeed using installed assets
**And** no Templates or VSIX package is required.

**Given** the independently installed playground artifact
**When** its documented CLI opens the local browser surface
**Then** a workflow/profile can be authored, exported and imported through real UI behavior without any extension or backend
**And** the server binds local loopback and uses its installed assets rather than extension-only files.

### Story 10.3: Install Graphkit AI Toolkit as Plugin or Skills

**Requirements:** FR135, CAP-10, CAP-17, AD-26, AD-43.
**Dependencies:** Story10.1.

As an agent user, I want bundled plugin, skills-only and MCP-only routes, so that I can choose useful guidance without installing an IDE.

**Acceptance Criteria:**

**Given** the locally packed toolkit installed outside the checkout
**When** supported local plugin content or the toolkit installer is used
**Then** canonical Designer skills and their references resolve inside the installed artifact and the bundled server initializes/calls a baseline tool without a VSIX or Templates
**And** shipped supported plugin manifests identify the same guidance/server rather than a second semantic implementation.

**Given** skills-only or MCP-only selection and unrelated pre-existing client configuration
**When** install, repeat install and owned uninstall run
**Then** selected capabilities are usable, unselected capabilities are not installed, repeat installation is safe, and unrelated servers/settings/user content remain unchanged
**And** dry-run changes no file and unmeasured clients remain honestly manual/unverified.

### Story 10.4: Bundle Toolkit With Own Extension

**Requirements:** FR136, CAP-9, CAP-17, AD-28, AD-43.
**Dependencies:** Stories10.1,10.2,10.3.

As a VS Code user, I want the own Designer extension to include its tools, so that one local VSIX supplies the integrated capability without another extension.

**Acceptance Criteria:**

**Given** the locally built own Designer VSIX and an already-installed running VS Code
**When** the VSIX is installed without Templates
**Then** existing command IDs activate, the included playground opens, and the included MCP and toolkit guidance/installer assets resolve inside the VSIX
**And** toolkit client setup uses the bundled server/skills, preserves unrelated configuration and does not duplicate the extension's MCP provider
**And** no product runtime download or publication is needed
**And** actual installed activation/command or direct installed capability smoke proves the behavior; checking archive filenames alone is insufficient.

