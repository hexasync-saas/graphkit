<!-- Canonical source: bwd://docs/troubleshooting; section 248 -->
### `DESIGNER_PLAYGROUND_HISTORY_UNDO_UNAVAILABLE`

**Symptom:** There is nothing left to undo in this editing session.

**Cause:** The history cursor is already at the oldest retained entry, so cursor - 1 is outside the bounded history. Entries older than the configured history limit have already been discarded.

**What to change:** Do not retry undo while canUndo is false. No input change can recover a pruned or pre-session state from this history; restore such a state from an external saved snapshot, or make a new successful edit if the goal is to create a future undo point.

**Related Guidelines topic:** [`playground`](bwd://topic/playground)

<a id="troubleshooting-designer-playground-history-redo-unavailable"></a>
