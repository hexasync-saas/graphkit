<!-- Canonical source: bwd://docs/troubleshooting; section 244 -->
### `DESIGNER_PLAYGROUND_COMPOSITION_NOT_OPEN`

**Symptom:** Open the sample workflow editor first; edits cannot be applied while it is closed.

**Cause:** An edit was applied while the composition session had no compiled snapshot because open had not completed successfully.

**What to change:** Await session.open() and require an ok result before calling apply. If open returns diagnostics, correct that initial workflow/design/profile problem first; edits cannot initialize the session.

**Related Guidelines topic:** [`playground`](bwd://topic/playground)

<a id="troubleshooting-designer-playground-history-input-invalid"></a>
