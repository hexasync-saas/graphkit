<!-- Canonical source: bwd://docs/troubleshooting; section 249 -->
### `DESIGNER_PLAYGROUND_HISTORY_REDO_UNAVAILABLE`

**Symptom:** There is nothing to redo, because nothing has been undone since the last change.

**Cause:** The history cursor is already at the newest retained entry. This also occurs after a successful edit made from an undone position, because recording that edit truncates the former redo branch.

**What to change:** Do not retry redo while canRedo is false. Redo becomes valid only after a successful undo and before any divergent profile/workflow/replacement edit; a truncated redo branch cannot be recovered from this history.

**Related Guidelines topic:** [`playground`](bwd://topic/playground)

<a id="troubleshooting-designer-playground-replacement-compile-failed"></a>
