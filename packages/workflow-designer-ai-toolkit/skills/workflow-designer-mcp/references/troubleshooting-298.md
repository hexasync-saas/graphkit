<!-- Canonical source: bwd://docs/troubleshooting; section 298 -->
### Part of the supplied workflow, profile, design, or rule input cannot be safely inspected.

**Symptom:** Part of the supplied workflow, profile, design, or rule input cannot be safely inspected.

**Cause:** Reflection failed at a trust boundary, so continuing with partially observed data could expose a raw exception or inconsistent view.

**What to change:** Replace accessors, proxies, exotics, or revoked values with inert own data; retain the last valid view and follow the stable diagnostic path.

**Related Guidelines topic:** [`node-rules`](bwd://topic/node-rules)

<a id="troubleshooting-ux-dr16-invalid-profile"></a>
