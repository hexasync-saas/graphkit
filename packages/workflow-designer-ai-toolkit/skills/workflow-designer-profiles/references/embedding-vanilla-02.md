<!-- Canonical source: bwd://docs/embedding-vanilla; section 2 -->
## Framework capability translation

Conformance is behavioral, not identical syntax. In every adapter, the host owns persistence through `WorkflowDesignerFacade.getCurrentDesign()` and `applyDesign()`; there is no adapter store prop or option.

| Capability | Vue | React | Vanilla |
|---|---|---|---|
| Input | Props on `VueWorkflowRenderer`; replace controlled props through Vue reactivity | Props on `ReactWorkflowRenderer`; rerender controlled props through the React root | Factory options, then `VanillaWorkflowRendererHandle.update()` with controlled options |
| Node action | Native renderer emits such as `node-click`, plus shared interaction handlers | Callback props such as `onNodeClick`, plus shared interaction handlers | Callback keys such as `nodeClick`, bubbling `hexasync:workflow:node-click` CustomEvents, plus shared interaction handlers |
| Custom node | `VueWorkflowContentRegistry` supplies trusted Vue components for named slots inside the standard designer shell | `ReactWorkflowContentRegistry` supplies trusted render props for named slots inside the standard designer shell | `VanillaWorkflowRendererRegistry` can replace a whole node, while `VanillaWorkflowContentRegistry` supplies trusted DOM content inside the standard designer shell |
| Facade | Exposed `VueWorkflowRendererExpose.getDesigner()` after mount | Forwarded `ReactWorkflowRendererRef.getDesigner()` after commit | Returned `VanillaWorkflowRendererHandle.getDesigner()` after factory return |
| Design persistence | Host calls `WorkflowDesignerFacade.getCurrentDesign()` and `applyDesign()` | Host calls `WorkflowDesignerFacade.getCurrentDesign()` and `applyDesign()` | Host calls `WorkflowDesignerFacade.getCurrentDesign()` and `applyDesign()` |

