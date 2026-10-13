<!-- Canonical source: bwd://docs/authoring-vocabulary-reference; section 14 -->
## Node-rule match fields (7 entries)

A simple [node-rule matcher](bwd://docs/glossary#node-rule-matcher "The closed set of exact comparisons against snapshot fields used before a matching declaration supplies classification keys.") may test these workflow-step fields.

| Field | Value type | Description |
| --- | --- | --- |
| `id` | JSON primitive | The step’s own identifier. |
| `key` | JSON primitive | The step’s authoring key. |
| `type` | JSON primitive | The step’s type. |
| `displayType` | JSON primitive | The type the step asks to be shown as when it differs from its real type. |
| `provider` | JSON primitive | The provider the step belongs to. |
| `next` | JSON primitive | The identifier of the step this step hands off to. |
| `rootStep` | JSON primitive | The boolean `true` marker for the workflow’s root or entry step. |

A matching rule may set: `shapeId`, `contentKey`, `styleKey`, `connectivityKey`, `semanticRole`.

When several rules match, they are ordered by: `priority:desc`, then `specificity:desc`, then `declarationIndex:asc`, then `ruleId:asc`.

