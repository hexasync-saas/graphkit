# Graphkit development boundaries

## Product ownership

Graphkit is the sole Workflow Designer development repository. Its consumers are external teams and the community, not a mandatory HexaSync host. It owns thirteen packages (twelve extracted Designer packages plus the AI toolkit), dedicated VS Code extension, stdio MCP, knowledge content and independently installed playground. Read `docs/planning/SPEC.md` and its companions for Designer work; the ideation-hub is orchestration/history only, never runtime/test input.

Keep existing `@beehexa/workflow-designer-*` public package identities unless an explicit contract change requires otherwise. Core, model, profile, renderers, MCP, toolkit and playground must build and run without reading another checkout. Domain adapters remain optional and cannot enter ordinary consumers' dependency closure.

- Never develop Designer in HexaSync Templates or cherry-pick/merge its whole PR18/19 into Templates/main. Both PRs are CLOSED/superseded without merge; their Designer feature histories are included through extraction snapshot `a1282642` (PR18 ancestor of19,19 ancestor of snapshot plus21 later commits).
- Keep native HexaSync model/compiler/catalog changes in that product; the optional `workflow-designer-sources/hexasync` entry accepts explicit caller-owned bindings. Never copy native dependencies or add HexaSync runtime/peer requirements to Graphkit.
- Preserve retired Story8.4's exact identity and status: never reopen or mark done. Preserve Story1.17's recorded status/results; PR18 latency/host/calibration failures are honest history, not current gates or automatic completion.

## Installation contract

- Packages, MCP, AI toolkit and playground are usable without an extension.
- The dedicated Workflow Designer extension bundles its MCP, toolkit assets and playground; it never requires the HexaSync Templates extension.
- Toolkit skills-only mode works without MCP. MCP-only setup does not install skills or playground.
- External client configuration is explicit, idempotent and preserves unrelated user entries. No silent global configuration changes during extension activation.
- Avoid a second VS Code MCP registration when the dedicated extension already provides the same server.
- Local MCP archives launch with `npx --yes --package=<absolute archive> workflow-designer-mcp`; include required local dependency archives separately when needed. Do not require the failing bare archive invocation.

## Development scope

Implement functionality, package/build correctness, documentation contracts and local installability. Run behavioral tests and actual local CLI/browser/extension smoke on changed surfaces.

Registry publication, Marketplace listing, production deployment/qualification, PR creation/merge and external reviewer approvals are outside this development loop. They cannot gate local capability work. Do not create evidence/provenance infrastructure or production approval machinery to satisfy historical planning text.

Preserve user changes and historical observations. Claude authentication is available according to the owner; historical authentication failures are not current blockers. Claim a successful client tool call only after observing that call.
