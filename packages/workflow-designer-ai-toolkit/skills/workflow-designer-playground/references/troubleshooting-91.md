<!-- Canonical source: bwd://docs/troubleshooting; section 91 -->
### `DESIGNER_JSONATA_RUNTIME_UNAVAILABLE`

**Symptom:** The engine that evaluates expressions could not be started, so no expression rules ran.

**Cause:** The JSONata worker runtime could not be used: no Node runtime was present, worker_threads or the jsonata module failed to load, worker initialization/communication failed or exited unexpectedly, or Core caught an evaluator failure before outcomes were available. The browser-host path deliberately has no Node worker runtime.

**What to change:** There is no node-rule/profile edit that repairs this code. Run JSONata classification in a supported Node host with worker_threads and the packaged jsonata dependency available and allow the worker to initialize and remain alive; otherwise remove/replace JSONata rules with simple matchers. Retrying in the same unsupported or broken host is not a supported correction.

**Related Guidelines topic:** [`node-rules`](bwd://topic/node-rules)

<a id="troubleshooting-designer-jsonata-rule-limit-exceeded"></a>
