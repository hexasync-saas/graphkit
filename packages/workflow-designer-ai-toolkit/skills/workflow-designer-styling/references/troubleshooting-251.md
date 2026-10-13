<!-- Canonical source: bwd://docs/troubleshooting; section 251 -->
### `DESIGNER_PLAYGROUND_REPLACEMENT_PREVIEW_INVALID`

**Symptom:** Replacing requires a current successful preview from this session; preview the replacement again first.

**Cause:** replace did not receive the exact successful preview object issued by this history session at its current revision, or that one-use preview no longer retains its portable profile source. Cloned/reconstructed, foreign-session, stale-after-history-transition, and already-consumed previews are rejected.

**What to change:** Call previewReplacement on the same live history session, require ok, and pass that exact returned preview object to replace before undo, redo, or another successful history transition changes the revision. Do not clone, serialize, reconstruct, reuse, or transfer the preview between sessions.

**Related Guidelines topic:** [`playground`](bwd://topic/playground)


<a id="troubleshooting-topic-storage"></a>
