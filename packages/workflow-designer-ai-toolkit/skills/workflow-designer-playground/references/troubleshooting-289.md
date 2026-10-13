<!-- Canonical source: bwd://docs/troubleshooting; section 289 -->
### A save is refused because both the active candidate and published profile folder moved.

**Symptom:** A save is refused because both the active candidate and published profile folder moved.

**Cause:** The candidate was built from a stale snapshot, so an atomic publication cannot prove that it preserves the external change.

**What to change:** Choose reload, or use the conflict view’s current single-use overwrite confirmation; a dismissed or stale confirmation writes nothing.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-profile-folder-staging"></a>
