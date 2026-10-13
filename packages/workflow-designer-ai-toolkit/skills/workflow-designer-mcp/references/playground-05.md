<!-- Canonical source: bwd://docs/playground; section 5 -->
## Start, open, and stop the extension app

Every fact in this section describes `@beehexa/workflow-designer-vscode`.

| Command | ID | Availability | Observable behavior |
|---|---|---|---|
| Beehexa Workflow Designer: Start Playground | `beehexa.workflowDesigner.startPlayground` | `beehexa.workflowDesigner.canRunProcesses && !beehexa.workflowDesigner.playgroundRunning` | `@beehexa/workflow-designer-vscode` starts the detached bridge, waits for readiness, and then opens a newly minted bootstrap URI. |
| Beehexa Workflow Designer: Open Playground | `beehexa.workflowDesigner.openPlayground` | `beehexa.workflowDesigner.canRunProcesses && beehexa.workflowDesigner.playgroundRunning` | `@beehexa/workflow-designer-vscode` opens a newly minted bootstrap URI for the ready child; it does not start a stopped bridge. |
| Beehexa Workflow Designer: Stop Playground | `beehexa.workflowDesigner.stopPlayground` | `beehexa.workflowDesigner.canRunProcesses && beehexa.workflowDesigner.playgroundRunning` | `@beehexa/workflow-designer-vscode` disposes the workspace link and applies the detached process-tree shutdown ladder; success reports the observed reaped PID. |

| Lifecycle fact | `@beehexa/workflow-designer-vscode` behavior |
|---|---|
| Endpoint and readiness | `@beehexa/workflow-designer-vscode` binds the bridge to `127.0.0.1` at OS-assigned port `0`, and readiness must be observed before a browser is opened. |
| Opaque forwarding | `@beehexa/workflow-designer-vscode` passes the complete loopback bootstrap URI to `vscode.env.asExternalUri`, sends the returned URI unchanged on the child trust channel, and then opens that same opaque URI unchanged. The parent write acknowledgment does not acknowledge that the child has applied the trust message. |
| Bootstrap | Each Start or Open in `@beehexa/workflow-designer-vscode` mints a fresh 256-bit token with a 120-second lifetime in the URI fragment and invalidates earlier token and session state. The browser removes the fragment before a same-origin POST; the bridge spends the token once and exchanges it for the session cookie. Reused and superseded tokens are rejected. |
| Startup deadline | `@beehexa/workflow-designer-vscode` uses a fixed 8,000 ms initial-startup deadline, invokes the process-tree shutdown ladder before reporting the stable timeout diagnostic, and does not claim a reap when that attempt returns no observed PID. This initial deadline is distinct from the post-start restart policy. A browser extension host reports the process capability as unavailable. |
| Shutdown | `@beehexa/workflow-designer-vscode` signals the detached process group and waits through 2,000 ms drain, 2,000 ms terminate, and 1,000 ms force-kill stages. Explicit Stop and deactivation succeed only after exit is observed; an empty reap after attempted termination is a failure, and deactivation awaits bounded shutdown. |

