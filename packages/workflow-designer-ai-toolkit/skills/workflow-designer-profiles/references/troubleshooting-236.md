<!-- Canonical source: bwd://docs/troubleshooting; section 236 -->
### `DESIGNER_PLAYGROUND_NESTED_OWNER_AMBIGUOUS`

**Symptom:** A nested workflow is claimed by more than one parent step; exactly one may own it.

**Cause:** Within one workflow, a second parent step has the same subWorkflowId as an earlier parent step, so two steps claim the same direct child workflow.

**What to change:** Leave exactly one owner step pointing to that child identity: remove the extra subWorkflowId or change it to the identity of a different direct child. Each direct child that is referenced must have one unambiguous owner in its immediate parent workflow.

**Related Guidelines topic:** [`playground`](bwd://topic/playground)

<a id="troubleshooting-designer-playground-profile-focus-not-found"></a>
