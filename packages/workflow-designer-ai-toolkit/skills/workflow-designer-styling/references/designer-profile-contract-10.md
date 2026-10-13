<!-- Canonical source: bwd://docs/designer-profile-contract; section 10 -->
### Step 1 — Capture the workflow model

`WorkflowStep` has exactly these optional generic members:

| WorkflowStep member | Required |
| --- | --- |
| `id` | optional |
| `key` | optional |
| `type` | optional |
| `displayType` | optional |
| `provider` | optional |
| `next` | optional |
| `rootStep` | optional |

`WorkflowDefinition.entryStepIdentity` is separately optional on the workflow container. It is not an eighth simple-matcher field. The generic `WorkflowStep` contract has no required `name`, routing-family, or dialect field; hosts may retain structural extensions outside the generic contract.

