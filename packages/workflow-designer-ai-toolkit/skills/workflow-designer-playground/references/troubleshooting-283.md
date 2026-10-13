<!-- Canonical source: bwd://docs/troubleshooting; section 283 -->
### `DESIGNER_PROFILE_FOLDER_WRITE_UNSUPPORTED`

**Symptom:** The browser directory handle lacks the write facilities needed to save a complete folder; nothing was saved.

**Cause:** The browser save wrapper received a directory handle without getFileHandle, getDirectoryHandle or removeEntry, so it refused before staging or publication.

**What to change:** Use writable File System Access handles in a secure browser context, or provide a host-owned atomic publication port. Grant readwrite permission separately; permission does not supply missing methods.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-profile-folder-snapshot-stale"></a>
