<!-- Canonical source: bwd://docs/troubleshooting; section 296 -->
### A route names a target that is absent from the same workflow.

**Symptom:** A route names a target that is absent from the same workflow.

**Cause:** The target cannot be resolved without inventing topology, so only the valid remainder is safe to render.

**What to change:** Correct or remove the named route target; retain the valid remainder and use the route diagnostic to locate the declaration.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-ux-dr16-ambiguous-syntax"></a>
