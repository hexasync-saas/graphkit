<!-- Canonical source: bwd://docs/overview; section 4 -->
## Permanent design boundary

> **not provided — profile inspector**
> **Reason:** `DesignerProfile` is portable visual policy, not an interactive inspection surface.
> **Alternative:** Validate profile JSON with `DESIGNER_PROFILE_JSON_SCHEMA` from `@beehexa/workflow-designer-profile`, or use that schema in host-owned authoring tools.

> **not provided — relationship explorer**
> **Reason:** `@beehexa/workflow-designer-model` carries workflow semantics for rendering, not an exploratory relationship index.
> **Alternative:** Query relationships in the host's domain model and pass the selected workflow to the designer.

> **not provided — provenance browser**
> **Reason:** The renderer-neutral scene from `@beehexa/workflow-designer-core` does not own source-system history or audit records.
> **Alternative:** Link from the host to its source-control, audit, or lineage system using host-owned identifiers.

> **not provided — business-object editor**
> **Reason:** The adapters in `@beehexa/workflow-designer-vue`, `@beehexa/workflow-designer-react`, and `@beehexa/workflow-designer-vanilla` present workflow state; they do not edit domain records.
> **Alternative:** Edit business objects in a host-owned form or domain service, then provide the updated workflow state to the adapter.

> **not provided — condition evaluation**
> **Reason:** `@beehexa/workflow-designer-core` compiles a scene and does not execute workflow conditions.
> **Alternative:** Evaluate conditions in the host's workflow engine and pass the resulting workflow state to `compile`.

The packages provide integration building blocks; they do not provide a hosted workflow service. These exclusions are architectural boundaries, not deferred release items.
