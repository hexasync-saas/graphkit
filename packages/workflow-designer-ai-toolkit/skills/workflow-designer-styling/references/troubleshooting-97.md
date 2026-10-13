<!-- Canonical source: bwd://docs/troubleshooting; section 97 -->
### `DESIGNER_WORKFLOW_ROUTING_INHERITED_VALUE`

**Symptom:** Connection details were inherited rather than stated directly, which is not supported; state them on the step itself.

**Cause:** Connection details were inherited rather than stated directly, which is not supported; state them on the step itself.

**What to change:** Move the reported routing member onto the step or routing object as its own data property; do not supply next/branch targets through a prototype.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-designer-workflow-routing-accessor-value"></a>
