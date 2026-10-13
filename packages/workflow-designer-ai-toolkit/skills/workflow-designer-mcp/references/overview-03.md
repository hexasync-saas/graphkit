<!-- Canonical source: bwd://docs/overview; section 3 -->
## Technical reference

The public state contracts are `WorkflowDefinition`, `WorkflowDesign`, and `DesignerProfile`. WorkflowDefinition owns workflow semantics in `@beehexa/workflow-designer-model`. WorkflowDesign owns per-workflow presentation in `@beehexa/workflow-designer-model`. DesignerProfile owns portable visual policy in `@beehexa/workflow-designer-profile`. These three contracts are separately versioned: none of the three embeds or versions another.

The public `compile` function in `@beehexa/workflow-designer-core` turns those inputs into a renderer-neutral scene. `VueWorkflowRenderer` in `@beehexa/workflow-designer-vue`, `ReactWorkflowRenderer` in `@beehexa/workflow-designer-react`, and `createVanillaWorkflowRenderer` in `@beehexa/workflow-designer-vanilla` present that scene without changing any state contract.

The Workflow Designer is not HexaSync. HexaSync is at most a consumer. The HexaSync VS Code extension was decoupled at commit `a9d96dc` and is not a current consumer.

