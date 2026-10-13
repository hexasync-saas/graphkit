<!-- Canonical source: bwd://docs/troubleshooting; section 239 -->
### `DESIGNER_PLAYGROUND_PROFILE_STUDIO_NOT_OPEN`

**Symptom:** Open the profile editor first; a candidate profile cannot be applied while it is closed.

**Cause:** applyProfile was called before the profile studio had a current view, which means open had not completed successfully.

**What to change:** Await session.open() and require its result to be ok before calling applyProfile. If open fails, correct the diagnostics returned by open first; repeatedly applying candidates to the unopened session is not valid.

**Related Guidelines topic:** [`playground`](bwd://topic/playground)

<a id="troubleshooting-designer-playground-composition-limit-exceeded"></a>
