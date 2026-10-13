<!-- Canonical source: bwd://docs/troubleshooting; section 290 -->
### A candidate profile-folder revision is being staged before atomic publication.

**Symptom:** A candidate profile-folder revision is being staged before atomic publication.

**Cause:** The save session has created a private staging record but has not yet proved and committed it as the published folder.

**What to change:** Wait for the session result; do not treat staging as saved or edit the private staging tree.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-profile-folder-saved"></a>
