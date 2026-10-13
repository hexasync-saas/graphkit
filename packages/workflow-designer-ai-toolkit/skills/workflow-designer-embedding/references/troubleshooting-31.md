<!-- Canonical source: bwd://docs/troubleshooting; section 31 -->
### `DESIGNER_PROFILE_EXAMPLE_NOT_FOUND`

**Symptom:** No published profile example matches the name you asked for; browse the available examples instead.

**Cause:** The bwd_generate_example tool received a non-empty exampleId that does not exactly equal any id in canonicalProfileExamples.

**What to change:** Read bwd://examples/profiles and retry with one exact published example id: connectivity, inline-content, node-rules, starter-profile, tokens-and-shape, theme, layout, semantic-tokens, node-template, or diagnostic-fix. The tool does not perform fuzzy matching or treat a topic id as an example id.

**Related Guidelines topic:** [`onboarding`](bwd://topic/onboarding)

<a id="troubleshooting-designer-mcp-client-unsupported"></a>
