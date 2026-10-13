<!-- Canonical source: bwd://docs/troubleshooting; section 42 -->
### `DESIGNER_MCP_DOCTOR_BASELINE_CALL_FAILED`

**Symptom:** The configured program answered the basic health questions with something unusable, so it is not ready.

**Cause:** After successful process startup and protocol initialization, the server did not return both acceptable bwd_doctor and bwd_version_status envelopes: Doctor requires the fixed ordered check set with no measured failures and a version-status server packageVersion matching the registration. In-session Doctor also uses this code when its baseline status handler reports failure.

**What to change:** First install and register the exact package version named by the registration, then rerun Doctor. If that exact package still returns malformed/missing envelopes, an unexpected check set, a measured Doctor failure, or a failing in-session status handler, no config edit or blind retry is valid: replace it with a healthy matching package or fix the server implementation that produces bwd_doctor/bwd_version_status.

**Related Guidelines topic:** [`host-integration`](bwd://topic/host-integration)

<a id="troubleshooting-designer-mcp-doctor-unclean-shutdown"></a>
