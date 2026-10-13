<!-- Canonical source: bwd://docs/troubleshooting; section 246 -->
### `DESIGNER_PLAYGROUND_HISTORY_DISPOSED`

**Symptom:** This editing session has been closed, so its history can no longer be used.

**Cause:** The history session was disposed before the requested operation began or while an asynchronous profile, workflow, or replacement preview operation was in flight.

**What to change:** No retry or input change is valid on that disposed session. Create and open coordinated profile-studio and composition sessions, create a new history session from them, and issue the operation on the new live session.

**Related Guidelines topic:** [`playground`](bwd://topic/playground)

<a id="troubleshooting-designer-playground-profile-source-unavailable"></a>
