<!-- Canonical source: bwd://docs/rationale; section 1 -->
# Why it exists and what problem it solves

Without a shared contract, each host tends to encode node shapes, colors, labels, routing, and fallback behavior independently. `DesignerProfile` in `@beehexa/workflow-designer-profile` centralizes that portable visual policy, while `WorkflowDefinition` in `@beehexa/workflow-designer-model` retains workflow semantics and `WorkflowDesign` in `@beehexa/workflow-designer-model` retains per-workflow presentation.

The separation is deliberate. `CompiledDesignerProfile` in `@beehexa/workflow-designer-profile` owns validated visual policy, and `WorkflowRendererScene` in `@beehexa/workflow-designer-core` owns deterministic scene output. Hosts own workflow data and business actions. The three state contracts are separately versioned; none of these contracts embeds or versions another.

This contract does not guarantee pixel identity across arbitrary browsers, fonts, or package cohorts. Keep compatible package versions together and test the selected adapter in the host environment.
