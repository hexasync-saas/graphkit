<!-- Canonical source: bwd://docs/designer-profile-contract; section 5 -->
## JSON Schema definitions

`DESIGNER_PROFILE_JSON_SCHEMA` and the installed `designer-profile.schema.json` IntelliSense asset contain the same nine internal `$defs`. These names are schema definitions, not package exports:

| Definition | Describes |
| --- | --- |
| `metadata` | Profile identity and descriptive metadata. |
| `jsonValue` | A bounded portable JSON value. |
| `jsonObject` | A bounded portable JSON object. |
| `themeDeclaration` | One named theme declaration. |
| `shapeDeclaration` | One named shape declaration. |
| `nodeMatcher` | A [node-rule matcher](bwd://docs/glossary#node-rule-matcher "The closed set of exact comparisons against snapshot fields used before a matching declaration supplies classification keys."). |
| `nodeResult` | A node-rule result. |
| `nodeRule` | A complete node rule. |
| `connectivityRule` | A complete connectivity rule. |

A [RuleInputSnapshot](bwd://docs/glossary#rule-input-snapshot "The immutable captured workflow and node facts evaluated by the rule engine.") is the immutable captured workflow and node facts evaluated by the rule engine; the limits below bound its safe construction.

