<!-- Canonical source: bwd://docs/troubleshooting; section 76 -->
### `DESIGNER_WORKFLOW_DEPTH_LIMIT_EXCEEDED`

**Symptom:** The workflow you supplied nests more deeply than the fixed limit allows.

**Cause:** Workflow admission found either a workflow/sub-workflow frame or a recognized routing payload nested deeper than DESIGNER_PROFILE_LIMITS.maxDepth (32). The same code is also emitted when an inline next payload points its routes field back to itself, creating a recursive payload.

**What to change:** Flatten the subWorkflows or recognized routing structure at the reported sourcePath so its nesting stays at or below 32, and replace any self-referential next.routes value with an acyclic plain-data route map. Retrying the unchanged workflow cannot pass this fixed admission limit.

**Related Guidelines topic:** [`node-rules`](bwd://topic/node-rules)

<a id="troubleshooting-designer-workflow-item-limit-exceeded"></a>
