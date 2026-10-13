# Independent installation routes

Status: approved contract, 2026-10-13; actual completion is tracked by the sprint, not this document.

| Consumer | Artifact/entry | Required product capability | Not required |
|---|---|---|---|
| MCP-only agent | `@beehexa/workflow-designer-mcp`, binary `workflow-designer-mcp` | Node at package-declared floor; stdio initialize/list/call/read | Any IDE, VSIX, toolkit, Templates |
| Guidance-only agent | `@beehexa/workflow-designer-ai-toolkit`, shipped `skills/` | Plain Agent Skills with bundled local references | MCP process, VS Code, Templates |
| Plugin-capable agent | Local toolkit plugin manifests plus bundled MCP/skills | Supported client's local plugin loading or toolkit installer | VSIX, Templates, registry publication |
| Playground user | `@beehexa/workflow-designer-playground` standalone CLI | Local loopback service/browser, profile/workflow authoring and import/export | VSIX, Templates, backend |
| Application developer | `-vue`, `-react` or `-vanilla` package | Only selected framework's declared peers; canonical portable profile/design | Playground, toolkit, any IDE |
| VS Code user | `@beehexa/workflow-designer-vscode` own locally built VSIX | Included playground/MCP/toolkit/Guidelines/IntelliSense | Templates, separately downloaded runtime toolkit |

## Local package execution

Pack the normal Graphkit artifact with its build lifecycle; execute from a clean directory:

```sh
npx --yes --package=/absolute/archive.tgz workflow-designer-mcp
```

The MCP and playground each use one self-contained normal archive; no sibling archive or workspace link is required. The archive is a package selector, not an executable pathname. The historical bare `npx -y /absolute/archive.tgz` exit126 remains a real failed observation but is superseded as an acceptance requirement. Registry-form descriptors may be documented as shapes only; no publication claim is inferred.

Toolkit supports independent bundled, skills-only and MCP-only installation routes. Exact implemented options are documented in its own README; this contract does not promise unsupported clients or copy every upstream option. Plugin manifests and skill links resolve inside the installed artifact. Installation keeps unrelated MCP servers, client settings and user-authored skills; uninstall touches only owned content. Own extension's provider must not cause a second server registration.

## Toolkit package and CLI contract

Package `@beehexa/workflow-designer-ai-toolkit`, executable `workflow-designer-ai-toolkit`, Node `>=20.9`.

```text
workflow-designer-ai-toolkit install|update|uninstall|list
  --client claude|codex|cursor|antigravity|pi|openclaw|vscode|all
  --scope user|project
  --skills-only | --mcp-only
  --dry-run
  --no-cli
  --mcp-package=/absolute/self-contained-mcp.tgz
  --mcp-command=/absolute/installed/server.js
```

The archive form produces explicit `npx --yes --package=... workflow-designer-mcp`; the installed-JavaScript form uses Node and the selected installed server path. These options select an actual artifact, not a registry publication promise. Client identifiers/config formats are supported installation targets, not automatic compatibility certification.

Eight generated skills cover entry guidance, profiles, styling, embedding, rules, troubleshooting, MCP and playground: `workflow-designer`, `workflow-designer-profiles`, `workflow-designer-styling`, `workflow-designer-embedding`, `workflow-designer-rules`, `workflow-designer-troubleshooting`, `workflow-designer-mcp`, `workflow-designer-playground`. Skills-only does not install MCP or playground. Plugin manifests resolve shipped skills/server content locally.

Own extension's **Install AI Toolkit** command previews intended changes and requires explicit user confirmation before writing client configuration. That per-action consent is a safety interaction, not a reviewer/product approval gate. It ships the installer and generated skills and skips a duplicate VS Code MCP registration when the extension already provides the server.


## Current prerequisites and scope

The user reports Claude authenticated on 2026-10-13. Real authenticated tool-call verification is required; do not rerun auth status, relabel the prior failure as a pass, or blame the connected server for historical client authentication failure. Record exact clients actually exercised; unmeasured combinations stay manual/unverified. Local pack/install proves functionality, not registry/Marketplace availability.

Observed local paths: cold-cache npx initialized the packed MCP, read its schema/documentation, executed version status and JSONata classification, and rejected invalid arguments outside the checkout. Claude 2.1.296 and Codex 0.160.0 each made an actual version-status tool call through npx and an installed executable. Claude loaded the installed toolkit plugin, invoked its profile skill and read shipped local references. Toolkit install/update/list/uninstall preserved foreign JSON/TOML and repeated installs preserved bytes and mtimes.

The independently installed playground ran without framework peers or an extension: actual browser edits changed rendered colors, composer added/moved/connected steps, undo/redo restored state, and native downloads/import preview/atomic activation/undo exercised both configuration contracts. Browser JSONata retains the existing `DESIGNER_JSONATA_RUNTIME_UNAVAILABLE` boundary; execution belongs to the Node MCP, not a new browser backend.

Own VSIX was installed in the existing editor host with Templates and the obsolete Designer alias disabled for the disposable workspace. Its real toolkit command wrote nothing on preview/cancel, installed project skills only after consent, preserved bytes/mtimes on repeat and skipped duplicate VS Code MCP registration. Its authenticated bridge opened the bundled authoring app, refused unauthenticated authoring assets with HTTP 403, and closed its listener on Stop. The installed VSIX's private MCP executed JSONata successfully with its staged runtime.

The final Story8.15 extended harness copied the normal MCP and VSIX archives into fresh temporary work. Both actual Node runtimes initialized, executed the retained JSONata classification and read all 66 index-advertised URIs, including documents outside resources/list. Their positive directory-read control succeeded; source, BMAD and eight sibling package-file reads each returned ERR_ACCESS_DENIED. Child-process permission was absent. This proves the exercised filesystem admission boundary, not a security container for arbitrary hostile code.

The supplied VSIX resolved 3,680 artifact-local required paths and read/portability-checked 3,644 Markdown consumer files. These are observed counts, not pinned acceptance thresholds. Required document assets are derived from extension.vsixmanifest, not package.files: normal VSCE packaging names its installed document readme.md even though the packing whitelist says README.md. The initial uppercase-path assumption failed the real smoke and was corrected without changing the archive.

The normally rebuilt independent Playground was also exercised outside source: add/connect/move a three-step workflow, dark-theme rendering, native two-file download, staging without active-state mutation, atomic activation and configuration undo/redo. Real browser inspection found and corrected Vanilla's 156px auto-height canvas inside a 600px host; the final artifact's canvas now covers that full host and contains nodes beyond the old 150px SVG boundary. No page errors were observed. Profile/design exports remain data-only and do not contain workflow source; the application supplies that source.

Graphkit's existing root MIT LICENSE is preserved; extracted Designer artifact-local commercial licenses and third-party obligations remain unchanged. No new commercial approval is needed.

## Pattern sources, not product dependencies

- [Shopify AI Toolkit](https://shopify.dev/docs/apps/build/ai-toolkit): plugin bundle, independently installed Agent Skills and standalone stdio MCP, no IDE requirement.
- Source default-branch `docs/ai-toolkit.md` and `packages/hexasync-ai-toolkit/build.mjs`: generated skills from canonical knowledge, local host manifests, standalone installer and extension registration deduplication. These were read from `/tmp/graphkit-default-reference`; Graphkit does not depend on that checkout or its HexaSync packages.
- Extracted `packages/workflow-designer-mcp/package.json`: existing binary aliases, stdio transport and Node floor; `packages/workflow-designer-vscode/package.json`: existing own VSIX/command IDs.
