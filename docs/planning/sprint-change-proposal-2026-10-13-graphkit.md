---
id: SCC-graphkit-2026-10-13
status: approved
mode: autonomous-batch
approved_by: user direction in current conversation
change_scope: major product boundary; direct adjustment of completed implementation
updated: 2026-10-13
---

# Correct course: Graphkit standalone community product

## Issue and evidence

The source Designer already has twelve dedicated packages, own extension, MCP and standalone playground, but active loop overrides still targeted `hexasync-templates-vscode-ext`, the SPEC commanded source-root execution, and acquisition prose assumed VSIX plus MCP. Story8.6 literally executed an absolute tarball as the npx command; observed npm10.9.8 exit126 is preserved. Its connected Claude call failed authentication historically. Current user report says Claude authenticated: that is accepted, not rechecked.

The user explicitly chooses `/config/feats/workflow-designer/graphkit` as complete product root with independent MCP, AI toolkit/plugin/skills and playground; own extension includes these capabilities. Templates is unrelated. Pattern research: Shopify AI Toolkit offers plugin + independent skills + stdio MCP; the fetched source default branch has generated skills, host manifests and standalone install/update/uninstall. Neither pattern creates a Graphkit dependency on another product.

## Impact and applied before → after

| Artifact | Before | Current applied contract |
|---|---|---|
| PRD/SPEC | Product-neutral prose but source-root execution and IDE-shaped acquisition | Graphkit canonical community product; CAP16 independent repository and CAP17 standalone toolkit; CAP9 optional aggregate VSIX |
| Spine | AD18/28 source monorepo/bundle assumptions; historical unfinished/governance language | Stable AD18/28/38 amended; AD41 product ownership, AD42 independent routes, AD43 thin toolkit; no numeric IDs reused |
| Epics | Nine epics; no repository/toolkit cutover story;8.6 bare-tarball invocation | Epic10 real extraction/install/toolkit/bundle stories underway;8.6 explicit --package and real authenticated tool call |
| UX | Product surfaces but no independent entry journeys | Plugin/skills/MCP/playground are optional entry choices; no rebuilt studio or new domain behavior |
| Loop policy | Source checkout and stale9.12 unfinished instruction | Graphkit execution, exact eligibility/dependencies, true completion preserved; source/history read-only after extraction |
| Local docs | Active contract outside product | Complete Graphkit-local SPEC/spine/companions/epics/PRD/UX; no runtime/test ideation-hub reads |

Existing CAP11/CAP12 and exact retired stories stay retired. Every other actual completed story stays completed. Community audience does not imply an MIT relicensing of extracted commercial artifacts: pre-existing Graphkit root MIT grant, artifact licenses, prior rights and third-party obligations are preserved. No renewed legal/commercial approval question.

## Options and selected approach

**Direct adjustment selected:** extract current working product and add the missing independent toolkit/bundle routes. Medium implementation risk from closure ownership, installed relative paths and client-config preservation; substantial cross-file migration already underway. No artificial schedule estimate or rollback is necessary. Rollback would discard completed authoring/API behavior and restore coupling. Scope reduction would contradict the user goal; none is made.

Public package names and command IDs remain stable. Canonical workflow/profile/compiler/rendering semantics are reused, never cloned into toolkit. Own extension aggregates the same public tools. Generic entries remain HexaSync-free; opt-in source dialect adapters stay explicit. Functional/schema/local package correctness checks are required; no manufactured provenance/evidence, production/performance campaign or reviewer gate. No npm/Marketplace publication, release assets, PR/merge/default-branch landing, deploy or production qualification tasks.

## Execution and exact remaining work

1. `10-1-extract-designer-into-graphkit`: complete extraction/source clean cutover and prove Graphkit actual local build/runtime boundary.
2. `8-6-launch-the-mcp-server-with-npx-on-a-machine-that-has-no-chec`: depends on completed8.1 plus10.1; prove explicit-package npx and actual Claude/Codex MCP calls.
3. `10-2-install-independent-mcp-and-playground`: depends on10.1; actual independent MCP initialize/tool/resource and playground UI author/export/import.
4. `10-3-install-graphkit-ai-toolkit-as-plugin-or-skills`: depends on10.1; actual local toolkit/plugin/skills/MCP modes and config ownership lifecycle.
5. `10-4-bundle-toolkit-with-own-extension`: depends on10.1/10.2/10.3; actual installed own-VSIX capability smoke without Templates.
6. `8-15-prove-installable-artifacts-in-a-directory-with-no-repositor`: retains8.6/8.11/8.14/7.9/7.10 prerequisites and adds10.2/10.3/10.4; every indexed installed document body/local locator is checked. It remains distinct unfinished artifact-document coverage, not publication work.

Steps2–4 can be acceptance slices after10.1; normal future story agents remain serialized. Current explicitly partitioned extraction/toolkit/planning ownership is a one-time orchestrated migration, not permission to overlap future story writers. New Epic10 statuses are in-progress, not done from documents or copies. Parent may close only exact keys whose behavior was actually proved. Older observations remain history; none is relabeled as current passing evidence.

## Course-correction checklist disposition

- [x]1.1–1.3 trigger/story/root and concrete failed invocation/auth/source-root evidence identified.
- [x]2.1–2.5 Epic8 preserved with amended8.6; Epic10 adds missing work, existing completion and retirement retained; dependencies ordered without cycles.
- [x]3.1 PRD/SPEC live contract updated;3.2 stable spine decisions updated;3.3 UX entry journeys clarified;3.4 loop and local docs ownership changed.
- [x]4.1 direct adjustment viable/selected;4.2 rollback rejected;4.3 scope reduction rejected;4.4 rationale recorded.
- [x]5.1–5.5 substantive proposal, applied before/after, impact and implementation handoff recorded.
- [x]6.1–6.3 consistency reviewed against user-approved decisions; no new approval gate;6.4 board updated with true statuses/exact dependencies;6.5 parent functional integration handoff.

## Parent handoff / readiness

Extraction owner completes package/source closure; toolkit owner implements thin generated guidance/install/bundle; parent owns final root integration/docs and actual smoke. Planning is implementable as recorded, with no material unresolved product decision. Parent must run post-integration readiness, deterministic generation/select/validate and actual changed-path functional smokes once all edits land. Previous readiness PASS runs are explicitly historical, not new runtime acceptance. The new contract deliberately creates no provenance review or production/performance gate.
