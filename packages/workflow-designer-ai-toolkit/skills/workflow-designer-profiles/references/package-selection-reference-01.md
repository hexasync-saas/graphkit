<!-- Canonical source: bwd://docs/package-selection-reference; section 1 -->
# Package selection and per-package reference

Graphkit owns all Workflow Designer packages. Choose the consumer surface you need; an extension is optional.

| Package | Role | Consumer requirement |
| --- | --- | --- |
| `@beehexa/workflow-designer-model` | Workflow and presentation state contracts | No domain engine |
| `@beehexa/workflow-designer-profile` | Portable profiles, schema and validation | Model |
| `@beehexa/workflow-designer-core` | Renderer-neutral compilation | Model and profile |
| `@beehexa/workflow-designer-vue` | Vue renderer | Vue `^3.5.0`, Vue Flow `^1.47.0` |
| `@beehexa/workflow-designer-react` | React renderer | React/React DOM `^19.0.0`, XYFlow `^12.11.6` |
| `@beehexa/workflow-designer-vanilla` | Standards-DOM renderer | DOM, no framework peers |
| `@beehexa/workflow-designer-sources` | Optional source projection | Caller supplies domain bindings to the opt-in adapter |
| `@beehexa/workflow-designer-docs` | Canonical guidance and examples | No editor |
| `@beehexa/workflow-designer-intellisense` | Profile schema/editor assets | YAML language service only for editor integration |
| `@beehexa/workflow-designer-mcp` | Standalone stdio tools and resources | Node runtime declared by its manifest |
| `@beehexa/workflow-designer-playground` | Standalone authoring app and embeddable workspace | Node for the local app server; DOM/framework peers for embedded surfaces |
| `@beehexa/workflow-designer-ai-toolkit` | Skills, plugin manifests and client installer | No extension; skills-only mode needs no MCP |
| `@beehexa/workflow-designer-vscode` | Dedicated extension bundling MCP, toolkit and playground | VS Code and its declared YAML prerequisite |

Install locally packed archives with their required dependency closure. The MCP, toolkit and playground binaries each run without the extension. The sources adapter receives explicit compiler/catalog bindings from its consumer; ordinary packages do not depend on HexaSync packages or another checkout.

Read each installed package's manifest for its actual version, declared exports, direct dependencies, peers and `workflowDesignerApiStability` classifications. Those installed values, not a historical source-table snapshot, describe the artifact you are using. Public package names remain unchanged by the Graphkit repository cutover.

