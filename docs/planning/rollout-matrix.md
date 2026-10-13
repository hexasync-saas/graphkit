# Rollout Matrix

## Current Graphkit execution sequence — 2026-10-13

The older sequence below is historical completed feature work, not a command to redo completed stories. Preserve all true completion and exact retired keys. Current migration is underway:10.1 extraction → independent10.2 MCP/playground and10.3 toolkit →10.4 own-extension aggregate bundle. Story8.6 additionally closes corrected `--package` npx and actual authenticated Claude/Codex calls;8.15 remains the final all-indexed-document installed-artifact check after the new bundle. Exact dependencies live in the sprint board.

Graphkit is the only product root. Local package/schema and real behavior verification are required, not publication, production/performance campaigns, manufactured evidence machinery or reviewer approval. MCP/toolkit/playground require no extension; own VSIX includes them and never requires Templates. Local archive checks replace registry acquisition in all active rows below. Root MIT grants, extracted artifact-local licenses and third-party obligations remain preserved.


## Sequence

1. Portable profile parser, migrator, compiler, and diagnostics.
2. Theme, shape, sizing, classification, and connectivity resolution.
3. Vue, React, and vanilla content registries and parity fixtures.
4. Visual playground and IndexedDB/folder storage.
5. Canonical documentation model, Guidelines, and dedicated MCP.
6. Dedicated VS Code extension and Coder installation.
7. ~~Existing VS Code preview surface adoption.~~ **[RETIRED 2026-10-05]**
8. ~~dashboard-v2 callback editor adoption.~~ **[RETIRED 2026-10-05]**
9. ~~control-center workflow designer adoption.~~ **[RETIRED 2026-10-05]**
10. ~~Cross-host hardening and legacy removal.~~ **[RETIRED 2026-10-05]**

**RETIRED 2026-10-05.** Steps 7-10 sequenced the release behind three named internal products' migrations
and are withdrawn with CAP-11 and CAP-12. Nothing is deleted; they are preserved above. The governing
sequence continues:

**Correction 2026-10-06:** the public consumer registration/integration contract remains scheduled under Story 5.1 (CAP-14, AD-29) before product release. This is contract implementation, not a required consumer adoption or migration. AD-30's adoption gate is retired in the canonical architecture companion now; reconciliation does not wait for Story 9.16.

7. Decouple the playground and native engine from the opposite product line (Epic 9, AD-18 R1 decided 2026-10-06); isolate source conversion behind optional `workflow-designer-sources/hexasync` and split the generic playground barrel per framework.
8. Build the design tool — the editing affordances that let a user author a profile and a workflow design.
9. Make the playground installable and runnable by an external team, with a plain-bundler profile-folder loader.
10. Surface export and import in the design UI and define the portable artifact a buyer copies out.
11. Publish one runnable mount example and a README per consumer-facing package.
12. Commercial readiness: artifact-local commercial licenses for all twelve Designer packages and Designer VSIX, exhaustive scope preserving existing MIT grants, generated notices and applicable source availability, a range-able external version contract, an API-stability/deprecation policy, and measured-only support. Commerciality and support direction are final, not approval gates.

## Product release and consumer-contract gates

| Surface | Real target | Contract proof | Consumer-owned rollback | Completion |
|---|---|---|---|---|
| Dedicated extension | Local and Coder/remote VS Code | Packaged VSIX runs in workspace host, starts synchronized playground, registers MCP | Extension uninstall/disable | Commands available without product enable flag |
| ~~Existing HexaSync VS Code extension~~ **[RETIRED 2026-10-05]** | ~~Flow and connector previews~~ | ~~Explicitly registered shared adapter renders preserved source and interactions~~ | ~~Route-local legacy preview~~ | ~~Default-off `hexasync.workflowDesigner.enabled` and obsolete path removed after acceptance~~ |
| ~~dashboard-v2~~ **[RETIRED 2026-10-05]** | ~~`/callbacks/*` workflow editor~~ | ~~Application imports published profile/Vue packages and runs the shared editor~~ | ~~Route-local rollback flag~~ | ~~Manifest advances beyond candidate and bespoke renderer is removed after stabilization~~ |
| ~~control-center~~ **[RETIRED 2026-10-05]** | ~~`/workflow/designer/:name`~~ | ~~Application imports shared packages and replaces Mermaid as primary interactive surface~~ | ~~Route-local Mermaid fallback/export~~ | ~~Manifest advances beyond candidate and shared renderer is primary~~ |
| **Any external consumer application** *(added 2026-10-05, governing)* | A previously unrelated Vue, React or vanilla application | The application installs the renderer packages from the registry alone, mounts the designer from the published example, and renders the profile designed in the playground | None needed — the consumer owns its own rollback | The consumer's own build type-checks and renders against the declared peer ranges, with no `@beehexa/hexasync-*` package in its tree |
| **The playground as a product** *(added 2026-10-05, governing)* | An external team's machine with no checkout | The playground installs and runs, a user authors a profile and a workflow design in it, and exports the portable artifact | None needed | The exported artifact loads in a consumer application and renders the same resolved design |

**RETIRED 2026-10-05 — the three internal host rows.** They made this product's completion a function of
three named internal products' migrations, which the owner's inversion test forbids. Whether any of them
adopts the designer is their own backlog's business. Their rows are preserved above rather than deleted.

The old profile relationship explorer is not a rollout target or adoption proof.

No named internal product is a rollout target, an adoption proof, or a completion condition of this product. *(added 2026-10-05)*

## Common gates

Every shipped renderer and external-consumer integration fixture preserves exact source steps, route semantics, click/edit callbacks, nested workflows, accessibility, light/dark behavior, portable profile import, diagnostics, and acceptable performance. A bad profile first falls back to the shared default theme. Every release uses the same release BOM and scene/visual parity corpus under AD-33 and AD-36; the existing accepted quality thresholds remain binding. Consumer legacy-renderer fallback, migration acceptance, and legacy removal belong to that consumer's backlog and cannot gate this product.

**R1 migration gate — decided, required implementation:** move Designer-specific vNext conversion/types/helpers/exports out of the MIT engine; retain native graph/registry compilation. Migrate the playground fixture caller and adapter/projection behavioral tests to the optional sources entry, preserving source references, routing/diagnostics and recursive group/port semantics. Replace the historical one-edge `ARGUED` equality with exactly zero reverse edges over root plus every HexaSync manifest/dependency section; verify source/export/declaration and packed closure too. Packed native engine use must need no Designer; ordinary Designer main-entry use must need no HexaSync. No shim or second implementation remains. AD-18 records exact callers/tests.

**Commercial artifact gate — final decision, required evidence:** licensing decision §7 owns the exhaustive scope inventory, actual local commercial license file and resolver in each archive, per-artifact shipped-set notices, DOMPurify Apache-2.0 election, khroma MIT attribution, and EPL preferred-source availability/distribution terms wherever EPL code actually ships. Root MIT stays byte-identical; prior MIT grants, including internal recipients, are preserved. Missing assets/source evidence block the specific release, not approval of the settled commercial model.

**Support gate — final posture:** claims are derived from exact measured configuration rows; unmeasured means manual/unverified with config guidance, not "unsupported platform". Runtime floors and other qualification matrices remain unchanged. Wider support follows new measured rows additively, not another commercial decision.

## Documentation gate

A typed topic model generates Playground Guidelines and MCP resources/tool explanations. Public schema, API, capability, token, diagnostic, or UI changes declare affected topic IDs. Validation compares normalized field meaning, defaults, examples, topic versions, and generated hashes; unchanged docs require a recorded `docs-not-affected` reason.

## Deferred roadmap

Arbitrary SVG/custom-shape authoring, including bagua geometry, follows only after the version-1 local profile contract and host adoption are stable. (**CORRECTED 2026-10-05:** read "after the version-1 local profile contract is stable". Host adoption is no longer a condition of anything here — see the retired rows above.) Cloud sharing, collaborative editing, remote profile services, and production workflow execution remain separate product increments.
