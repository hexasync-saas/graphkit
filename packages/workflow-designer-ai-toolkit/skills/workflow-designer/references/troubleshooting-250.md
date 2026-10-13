<!-- Canonical source: bwd://docs/troubleshooting; section 250 -->
### `DESIGNER_PLAYGROUND_REPLACEMENT_COMPILE_FAILED`

**Symptom:** The profile you offered as a replacement could not be accepted, so nothing was replaced.

**Cause:** The replacement envelope was admitted and its portable profile compiled, but core compile threw while previewing that profile together with the replacement workflow and design. No replacement preview or history transition is created.

**What to change:** Correct the replacement profile/workflow/design combination, or the session registrations it exercises, so core compile completes, then call previewReplacement again. Pass the resulting successful preview to replace; do not call replace with the failed candidate itself.

**Related Guidelines topic:** [`playground`](bwd://topic/playground)

<a id="troubleshooting-designer-playground-replacement-preview-invalid"></a>
