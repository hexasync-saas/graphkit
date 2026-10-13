<!-- Canonical source: bwd://docs/troubleshooting; section 294 -->
### The workflow has no steps to draw.

**Symptom:** The workflow has no steps to draw.

**Cause:** The renderer received no populated steps, so it emits one empty-workflow placeholder instead of a bare chart.

**What to change:** Supply at least one step when a diagram is expected; otherwise retain the implemented empty-workflow placeholder.

**Related Guidelines topic:** [`onboarding`](bwd://topic/onboarding)

<a id="troubleshooting-ux-dr16-missing-identity"></a>
