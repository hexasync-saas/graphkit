<!-- Canonical source: bwd://docs/troubleshooting; section 241 -->
### `DESIGNER_PLAYGROUND_SAMPLE_NODE_IDENTITY_DUPLICATE`

**Symptom:** Two steps in one sample workflow share a name; each step needs its own.

**Cause:** Two steps in the same workflow scope have the same nonblank step.id. Identity uniqueness is checked independently within each workflow, so the same ID in a different nested scope is not this failure.

**What to change:** Give every step in the reported workflowPath a unique nonblank id. If an ID changes, update connection targets, node design addresses, selections, and other scoped references to that step.

**Related Guidelines topic:** [`playground`](bwd://topic/playground)

<a id="troubleshooting-designer-playground-nested-owner-unresolved"></a>
