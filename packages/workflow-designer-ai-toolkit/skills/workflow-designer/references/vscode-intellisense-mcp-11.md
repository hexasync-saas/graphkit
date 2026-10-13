<!-- Canonical source: bwd://docs/vscode-intellisense-mcp; section 11 -->
## Eight-family schema coverage

The table is the complete family contract, with the exact **2/5/1** aggregate: **2 own document / 5 profile section / 1 absent**. A profile section inherits the `designer.yaml` association; it is not another schema document.

| Family | Coverage | Exact schema route or reason |
| --- | --- | --- |
| Designer Profile | `own-document` | `designer-profile.schema.json on **/designer.yaml — the whole DesignerProfile/v1 contract.` |
| theme | `profile-section` | `designer.yaml#/properties/themes, whose values are $defs.themeDeclaration. themes/*.yaml is an admitted path shape with no producer, parser or declared root shape.` |
| layout | `profile-section` | `designer.yaml#/properties/canvas ($defs.jsonObject) — the portable canvas layout. There is no layout document and no layout directory; "layout" is otherwise only a diagnostic phase name.` |
| node rule | `profile-section` | `designer.yaml#/properties/nodeRules, items $defs.nodeRule (the two-branch oneOf). rules/*.yaml is an admitted path shape with no producer, parser or declared root shape.` |
| connectivity | `profile-section` | `designer.yaml#/properties/connectivityRules, items $defs.connectivityRule.` |
| content | `profile-section` | `designer.yaml#/$defs/shapeDeclaration/properties/contentKey, plus the contentKey result field of a node rule. A content key is a field, never a file.` |
| template | `absent-from-contract` | `No property, $def, directory, producer or consumer anywhere in the DesignerProfile contract. Nothing exists to describe; a schema here would describe an invented file.` |
| sample workflow | `own-document` | `sample-workflow.schema.json on **/samples/*.{yaml,yml} — the sampleWorkflows item shape.` |

