<!-- Canonical source: bwd://docs/vscode-intellisense-mcp; section 9 -->
## IntelliSense schema associations

The selected folder receives exactly two Draft 2020-12 schema files. These are two schema documents, not one document per covered family.

| Schema file | Selected-folder-relative installed path | YAML association globs | Draft | Schema ID | Describes |
| --- | --- | --- | --- | --- | --- |
| `designer-profile.schema.json` | `.beehexa/workflow-designer/intellisense/designer-profile.schema.json` | `**/designer.yaml` | `https://json-schema.org/draft/2020-12/schema` | `bwd://schema/designer-profile` | The whole `DesignerProfile/v1` document, including its embedded theme, layout, node-rule, connectivity, and content sections |
| `sample-workflow.schema.json` | `.beehexa/workflow-designer/intellisense/sample-workflow.schema.json` | `**/samples/*.yaml`, `**/samples/*.yml` | `https://json-schema.org/draft/2020-12/schema` | `bwd://schema/sample-workflow` | One open JSON-object sample workflow, projected from a `sampleWorkflows` item |

