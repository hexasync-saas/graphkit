<!-- Canonical source: bwd://docs/designer-profile-contract; section 4 -->
## Document container

The root is a schema-closed object. These are all of its members, in canonical schema order:

| Member | Required | Purpose |
| --- | --- | --- |
| `schemaVersion` | required | Selects the supported portable profile schema version. |
| `metadata` | required | Identifies and describes the profile. |
| `activeThemeId` | required | Selects built-in `light` or `dark`, or a declared custom theme. |
| `fallbackContentKey` | optional | Selects host-registered fallback content when supplied. |
| `themes` | required | Declares the profile's named themes. |
| `tokens` | required | Carries portable profile-level token data. |
| `shapes` | required | Declares named node shapes. |
| `nodeRules` | required | Declares ordered node classification and appearance rules. |
| `connectivityRules` | required | Declares connection appearance rules. |
| `canvas` | required | Carries portable canvas configuration. |
| `sampleWorkflows` | required | Carries the profile's sample workflow records. |

Only `fallbackContentKey` is optional. `WorkflowDefinition`, `WorkflowDesign`, and `DesignerProfile` remain independent public models; none embeds or versions another.

