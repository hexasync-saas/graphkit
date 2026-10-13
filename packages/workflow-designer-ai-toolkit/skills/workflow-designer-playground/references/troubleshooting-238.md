<!-- Canonical source: bwd://docs/troubleshooting; section 238 -->
### `DESIGNER_PLAYGROUND_PROFILE_FOCUS_INVALID`

**Symptom:** The focus request you sent is not written in a usable form, so focus did not change.

**Cause:** The profile studio could not copy the requested focus into its supported focus union, for example because the value is missing/malformed or a non-theme focus does not provide an iterable workflowPath.

**What to change:** Pass one supported shape: { kind: 'theme' }; { kind: 'shape' | 'node-rule' | 'content', workflowPath: string[], nodeId: string }; or { kind: 'connectivity', workflowPath: string[], routeId: string }. Use inert owned arrays and records rather than accessors or exotic objects.

**Related Guidelines topic:** [`playground`](bwd://topic/playground)

<a id="troubleshooting-designer-playground-profile-studio-not-open"></a>
