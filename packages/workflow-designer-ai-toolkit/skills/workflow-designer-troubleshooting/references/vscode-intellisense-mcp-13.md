<!-- Canonical source: bwd://docs/vscode-intellisense-mcp; section 13 -->
## Why standalone theme and rule files get none

| Family | Standalone location | Association | Standalone schema | Parser | Validator | Declared root shape | Embedded profile coverage | Workflow Designer schema intelligence | Generic YAML syntax feedback |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| theme | `themes/*.yaml` | `none` | `none` | `none` | `none` | `none` | `designer.yaml#/properties/themes` | `none` | `possible` |
| node rule | `rules/*.yaml` | `none` | `none` | `none` | `none` | `none` | `designer.yaml#/properties/nodeRules` | `none` | `possible` |

The standalone files deliberately receive no Workflow Designer completion, hover, or schema diagnostics. The Red Hat extension may still report generic YAML syntax feedback; generic syntax feedback is not Workflow Designer schema intelligence.

