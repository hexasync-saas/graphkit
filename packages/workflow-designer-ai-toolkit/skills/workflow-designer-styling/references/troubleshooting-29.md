<!-- Canonical source: bwd://docs/troubleshooting; section 29 -->
### `DESIGNER_GUIDELINE_TOPIC_NOT_FOUND`

**Symptom:** No published guidance topic matches the name you asked for; check the list of topics.

**Cause:** A Guidelines request could not resolve its supplied identifier to a current canonical topic. The MCP bwd_explain and bwd_guidelines tools require an exact canonicalTopicDocuments id; the VS Code Guidelines command additionally accepts an exact diagnostic code and resolves it through the catalogue. Any other non-empty string produces this diagnostic.

**What to change:** List the current topics first by calling bwd_guidelines without topicId (or opening the whole Guidelines document), then retry with one exact published id: onboarding, playground, import-export, host-integration, customization, node-rules, connectivity, storage, or inline-content. In the VS Code command, an exact catalogue diagnostic code is also valid; free-text, aliases, and partial topic names are not implemented.

**Related Guidelines topic:** [`onboarding`](bwd://topic/onboarding)

<a id="troubleshooting-designer-documentation-lookup-not-found"></a>
