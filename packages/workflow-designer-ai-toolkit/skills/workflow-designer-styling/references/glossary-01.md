<!-- Canonical source: bwd://docs/glossary; section 1 -->
# Glossary

These entries are the closed terminology source for the consumer-documentation bundle.

| Term | Definition | Code identifier(s) | Used in chapters |
| --- | --- | --- | --- |
| <a id="semantic-token"></a> **semantic token** | A named theme value that gives design meaning to a reusable color, size, or typography value. | `DesignerSemanticTokenKey` | [global-styling](global-styling-01.md) |
| <a id="theme-style-region"></a> **theme style region** | A named visual surface in a theme that accepts a published set of presentation settings. | `DesignerThemeStyleRegion` | [global-styling](global-styling-01.md) |
| <a id="theme-style-property"></a> **theme style property** | A supported presentation setting that can be declared for a named visual surface. | `DesignerThemeStyleProperty` | [global-styling](global-styling-01.md) |
| <a id="shape-geometry"></a> **shape geometry** | The portable geometric primitive used to draw a node outline. | `DesignerShapeGeometryKind` | [designer-profile-contract](designer-profile-contract-01.md)<br>[styles-and-content-overrides](styles-and-content-overrides-01.md) |
| <a id="sizing-mode"></a> **sizing mode** | The shape-dimension policy that is either fixed or resizable with initial and optional bounding dimensions. | `DesignerShapeSizing` | [designer-profile-contract](designer-profile-contract-01.md) |
| <a id="shape-id"></a> **shape id** | The profile-local key that selects one declared node shape. | `DesignerShapeDeclarations` | [designer-profile-contract](designer-profile-contract-01.md) |
| <a id="content-key"></a> **content key** | An inert exact registry key that selects host-registered node content. | `DesignerNodeClassification.contentKey` | [styles-and-content-overrides](styles-and-content-overrides-01.md) |
| <a id="content-slot"></a> **content slot** | A published location in a node where resolved content can render. | `ContentSlot` | [styles-and-content-overrides](styles-and-content-overrides-01.md) |
| <a id="style-key"></a> **style key** | An open bounded classification string validated and carried for host use; built-in stages do not consume it and it selects no theme style. | `DesignerNodeClassification.styleKey` |  |
| <a id="connectivity-key"></a> **connectivity key** | An open bounded classification string validated and carried for host use; built-in connectivity selection uses endpoint shape ids instead. | `DesignerNodeClassification.connectivityKey` |  |
| <a id="semantic-role"></a> **semantic role** | An open bounded renderer-neutral classification string validated and carried for host use but not consumed by built-in stages. | `DesignerNodeClassification.semanticRole` |  |
| <a id="node-rule-matcher"></a> **node-rule matcher** | The closed set of exact comparisons against snapshot fields used before a matching declaration supplies classification keys. | `DesignerNodeRuleMatcher` | [designer-profile-contract](designer-profile-contract-01.md)<br>[authoring-vocabulary-reference](authoring-vocabulary-reference-01.md) |
| <a id="declaration-index"></a> **declaration index** | The zero-based source order recorded for a matching rule declaration. | `DesignerNodeRuleProvenance.declarationIndex`<br>`DesignerConnectivityRuleProvenance.declarationIndex` |  |
| <a id="specificity"></a> **specificity** | The precedence score used to choose between matching node rules. | `DesignerNodeRuleProvenance.specificity` | [designer-profile-contract](designer-profile-contract-01.md) |
| <a id="endpoint-specificity"></a> **endpoint specificity** | The connection-rule precedence score contributed by source and target endpoint matches. | `DesignerConnectivityRuleProvenance.endpointSpecificity` |  |
| <a id="rule-trace"></a> **rule trace** | The matching provenance with its precedence order, winning rule, and, for nodes, any fallback. | `DesignerNodeRuleTrace`<br>`DesignerConnectionTrace` |  |
| <a id="fallback-reason"></a> **fallback reason** | The closed reason code explaining why node classification used a fallback. | `DesignerNodeRuleFallbackReason` |  |
| <a id="rule-input-snapshot"></a> **RuleInputSnapshot** | The immutable captured workflow and node facts evaluated by the rule engine. | `RuleInputSnapshot` | [designer-profile-contract](designer-profile-contract-01.md) |
| <a id="content-context"></a> **ContentContext** | The renderer-neutral context delivered with selected content. | `ContentContext` | [styles-and-content-overrides](styles-and-content-overrides-01.md)<br>[embedding-vanilla](embedding-vanilla-01.md) |
| <a id="content-resolution"></a> **ContentResolution** | The content-selection trace plus an optional delivery for the selected content. | `ContentResolution` |  |
| <a id="designer-profile-vs-workflow-design-vs-workflow-definition"></a> **DesignerProfile vs WorkflowDesign vs WorkflowDefinition** | The boundary between portable visual policy, host-owned layout state, and host-owned workflow structure. | `DesignerProfile`<br>`WorkflowDesign`<br>`WorkflowDefinition` |  |
| <a id="release-cohort"></a> **release cohort** | The exact component-version and protocol set qualified to work together. | `WorkflowDesignerReleaseCohort` | [vscode-intellisense-mcp](vscode-intellisense-mcp-01.md) |
| <a id="bom-hash"></a> **BOM hash** | The deterministic digest of the package bill of materials for a qualified release. | `WorkflowDesignerReleaseCohort.bomHash` |  |
| <a id="parity-corpus"></a> **parity corpus** | A shared set of workflow cases used to compare supported renderer output. | `PlaygroundParityCorpusCase` |  |
| <a id="topic-document"></a> **TopicDocument** | The validated renderer-neutral intermediate record used to publish canonical guidance. | `TopicDocument` |  |
