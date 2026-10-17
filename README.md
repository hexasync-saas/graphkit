# Graphkit — Workflow Designer

Standalone workflow-design packages, a local authoring playground, a stdio MCP server, an AI toolkit and a dedicated VS Code extension. Community consumers do not need the HexaSync Templates extension or its repository.

## Install in VS Code

Install [Beehexa Workflow Designer](https://marketplace.visualstudio.com/items?itemName=beehexa-corp.workflow-designer-vscode) from Extensions, or run `code --install-extension beehexa-corp.workflow-designer-vscode`.

Reload VS Code, open a trusted project folder, then run **Beehexa Workflow Designer: Start Playground** and **Beehexa Workflow Designer: Open Playground** from the Command Palette. Click **Open Workflow Authoring** to begin configuring themes, shapes, node rules and connections. No npm packages or HexaSync Templates extension are required.

Authoring changes stay in the tab until exported. Use **Import/Export** to download both `designer.yaml` and `workflow-design.json` before closing or reloading.

## Installation boundaries

| Surface | Use without an extension | Included in the Workflow Designer extension |
| --- | --- | --- |
| Model, profile, core and framework packages | Import the package appropriate to your application | Required runtime functionality |
| MCP server | Run the standalone stdio executable; configure your agent separately | Bundled server and VS Code integration |
| AI toolkit | Install agent skills or configure MCP independently | Bundled skills and explicit client setup |
| Playground | Run the standalone local application | Bundled application and launch commands |

Installing the extension must not silently edit unrelated agents' global settings. Client configuration is explicit, preserves existing entries and avoids a duplicate server when the extension already supplies it.

## Local artifacts, not deployment

Development and functional verification use locally built packages and VSIX files. Registry publication, Marketplace listing, production deployment, pull-request creation/merge and external review approvals are not development prerequisites.

For a local MCP archive, specify both the package and its executable:

```sh
npx --yes --package=/absolute/path/to/workflow-designer-mcp.tgz workflow-designer-mcp
```

The MCP archive bundles its Graphkit-owned runtime. Remaining third-party dependencies are declared in its packed manifest. A bare `npx /absolute/archive.tgz` is not the installation contract.

After building the checkout, create a standard local consumer archive:

```sh
mkdir -p artifacts
corepack yarn workspace @beehexa/workflow-designer-mcp pack \
  --out "$PWD/artifacts/workflow-designer-mcp.tgz"
```

Use the normal pack hooks; skipping them is not the consumer artifact route.

## Build and run the standalone checkout

Development requires Node `>=22.13` and the declared Yarn version:

```sh
corepack yarn install
corepack yarn build:packages
corepack yarn playground
```

The playground runs as its own local application. In a separate shell, run the
stdio server with `corepack yarn mcp`; stdout belongs to the MCP protocol.

Build a local installable editor artifact with `corepack yarn package:local`.
This produces the dedicated Workflow Designer VSIX, not the Templates extension.

The separately packaged AI toolkit supports independent installation routes:

```sh
workflow-designer-ai-toolkit install --client claude --scope project --skills-only
workflow-designer-ai-toolkit install --client codex --scope project --mcp-only \
  --mcp-package=/absolute/path/to/workflow-designer-mcp.tgz
```

Install its local archive into a consumer project to obtain that executable.
Use `--dry-run` before applying client changes; see the toolkit's own README
for user/project scope, update, list and uninstall behavior.

Product and installation contracts live in [`docs/planning/SPEC.md`](docs/planning/SPEC.md),
[`docs/planning/ARCHITECTURE-SPINE.md`](docs/planning/ARCHITECTURE-SPINE.md) and
[`docs/planning/installation-routes.md`](docs/planning/installation-routes.md).

## Product boundaries

- Public package names remain `@beehexa/workflow-designer-*`; the repository cutover does not rename consumer APIs.
- MCP, toolkit and playground installation do not require each other or an editor.
- The dedicated Workflow Designer extension owns its bundles; the HexaSync Templates extension is a pattern reference, not a host or dependency.
- Core workflow design is domain-neutral. Domain adapters are optional and cannot become a transitive requirement for ordinary consumers.

Installation patterns draw on the independent MCP/toolkit routes in the HexaSync Templates default branch and [Shopify AI Toolkit](https://shopify.dev/docs/apps/build/ai-toolkit). Graphkit owns its implementation and knowledge content.

## Licensing

The repository's pre-existing MIT `LICENSE` and rights already granted are preserved. Extracted Workflow Designer packages retain their own existing license files and third-party notices; repository placement does not relicense them. Read the license shipped inside the package or VSIX you install.