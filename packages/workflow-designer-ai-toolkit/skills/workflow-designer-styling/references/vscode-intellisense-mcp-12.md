<!-- Canonical source: bwd://docs/vscode-intellisense-mcp; section 12 -->
## Per-family editor capabilities

Every non-`none` cell is conditional on a usable `redhat.vscode-yaml >=1.22.0` and a matching installed association. `schema-descriptions-only` means hover text exists only where the schema supplies a description. VS Code owns Ctrl+Space as its manual completion trigger; the usable Red Hat YAML service supplies Workflow Designer schema-backed completion in response.

| Family | Matching location | Completion | Hover | Workflow Designer schema diagnostics | Ctrl+Space |
| --- | --- | --- | --- | --- | --- |
| Designer Profile | `association:**/designer.yaml` | `declared-fields` | `schema-descriptions-only` | `schema-backed` | `vs-code-trigger+yaml-service` |
| theme | `profile-section:designer.yaml#/properties/themes` | `declared-fields` | `schema-descriptions-only` | `schema-backed` | `vs-code-trigger+yaml-service` |
| layout | `profile-section:designer.yaml#/properties/canvas` | `open-object:few-or-no-named-fields` | `schema-descriptions-only` | `schema-backed-open-object` | `vs-code-trigger+yaml-service:few-or-no-named-fields` |
| node rule | `profile-section:designer.yaml#/properties/nodeRules` | `declared-fields` | `schema-descriptions-only` | `schema-backed` | `vs-code-trigger+yaml-service` |
| connectivity | `profile-section:designer.yaml#/properties/connectivityRules` | `declared-fields` | `schema-descriptions-only` | `schema-backed` | `vs-code-trigger+yaml-service` |
| content | `profile-section:designer.yaml#/$defs/shapeDeclaration/properties/contentKey` | `declared-field-only` | `schema-descriptions-only` | `schema-backed` | `vs-code-trigger+yaml-service` |
| template | `absent` | `none` | `none` | `none` | `none` |
| sample workflow | `association:**/samples/*.yaml,**/samples/*.yml` | `open-object:few-or-no-named-fields` | `schema-descriptions-only` | `schema-backed-open-object` | `vs-code-trigger+yaml-service:few-or-no-named-fields` |

The open `canvas` and sample-workflow JSON-object schemas accept arbitrary JSON-shaped keys. They do not invent named root properties or make `id`, `workflow`, or `design` required.

