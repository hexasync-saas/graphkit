<!-- Canonical source: bwd://docs/troubleshooting; section 293 -->
### A save is refused because both the active candidate and published profile folder moved.

**Symptom:** A save is refused because both the active candidate and published profile folder moved.

**Cause:** Overwrite re-inspects before writing; movement invalidates the spent single-use decision and a staged re-conflict may offer recovery instead of another confirmation.

**What to change:** Use the fresh confirmation when offered, or follow recover when the re-conflict offers it. Stop after a combined maximum of five overwrite attempts and recoveries; the process never guarantees a write.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-ux-dr16-empty-workflow"></a>
