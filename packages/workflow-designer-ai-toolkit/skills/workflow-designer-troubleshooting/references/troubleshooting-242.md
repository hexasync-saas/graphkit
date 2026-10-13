<!-- Canonical source: bwd://docs/troubleshooting; section 242 -->
### `DESIGNER_PLAYGROUND_NESTED_OWNER_UNRESOLVED`

**Symptom:** A parent step does not point at exactly one nested workflow, so the nesting is unclear.

**Cause:** A step's nonblank subWorkflowId matches either zero or more than one direct child in its workflow's subWorkflows array; the owner must resolve exactly one immediate child by that child's id, or key when id is absent.

**What to change:** Set the reported owner step's subWorkflowId to the unique identity of exactly one direct child, and remove or rename duplicate direct-child identities. Do not point to a descendant that is not an immediate child of the owner step's workflow.

**Related Guidelines topic:** [`playground`](bwd://topic/playground)

<a id="troubleshooting-designer-playground-composition-invalid"></a>
