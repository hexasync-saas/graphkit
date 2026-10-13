<!-- Canonical source: bwd://docs/troubleshooting; section 287 -->
### The active profile folder has local edits that are not published.

**Symptom:** The active profile folder has local edits that are not published.

**Cause:** The save session marks its candidate dirty after an edit while retaining the published baseline used for conflict detection.

**What to change:** Save against the retained baseline, or reload if the local edits should be discarded.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-profile-folder-externally-changed"></a>
