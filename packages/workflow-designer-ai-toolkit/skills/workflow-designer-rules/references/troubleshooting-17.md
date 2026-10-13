<!-- Canonical source: bwd://docs/troubleshooting; section 17 -->
### `DESIGNER_PROFILE_COLLECTION_LIMIT_EXCEEDED`

**Symptom:** A list or catalogue in the profile holds more entries than the fixed limit permits.

**Cause:** A named profile catalogue exceeds its dedicated entry cap. Current limits are 64 custom themes, 256 shapes, 2,048 node rules, and 2,048 connectivity rules; these are checked separately from the general decoded-item budget.

**What to change:** Reduce the catalogue named by the diagnostic path to its implemented maximum: themes <= 64, shapes <= 256, nodeRules <= 2,048, or connectivityRules <= 2,048. Retrying the same oversized catalogue cannot pass.

**Related Guidelines topic:** [`customization`](bwd://topic/customization)

<a id="troubleshooting-designer-profile-reflection-failed"></a>
