<!-- Canonical source: bwd://docs/troubleshooting; section 43 -->
### `DESIGNER_MCP_DOCTOR_UNCLEAN_SHUTDOWN`

**Symptom:** The configured program did not stop cleanly when asked to, which suggests it is unhealthy.

**Cause:** The out-of-session probe reached shutdown, closed the child's stdin, and the child did not exit successfully. Doctor does not emit this code when shutdown was never attempted; that case is explicitly could-not-measure.

**What to change:** Confirm the registration launches the exact matching package-owned server without a wrapper that ignores stdin closure. If the exact server still fails to exit successfully after stdin closes, no config edit or retry can make that implementation healthy: replace it with a healthy matching package or fix its stdio shutdown/exit behavior.

**Related Guidelines topic:** [`host-integration`](bwd://topic/host-integration)

<a id="troubleshooting-designer-protocol-version-unsupported"></a>
