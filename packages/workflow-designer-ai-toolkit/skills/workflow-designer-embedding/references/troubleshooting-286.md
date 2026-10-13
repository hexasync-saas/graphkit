<!-- Canonical source: bwd://docs/troubleshooting; section 286 -->
### A profile folder opens read-only and offers no save operation.

**Symptom:** A profile folder opens read-only and offers no save operation.

**Cause:** Read-only is an adapter-level permission wrapper; it is separate from and is not a save-session status.

**What to change:** Use a writable adapter and trusted workspace if editing is required, or continue inspecting the folder without promising a write.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-profile-folder-dirty"></a>
