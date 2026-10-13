<!-- Canonical source: bwd://docs/designer-profile-contract; section 6 -->
## Public limits

Validation applies every frozen value in the public `DESIGNER_PROFILE_LIMITS` record, including limits enforced by Core rather than expressed directly in JSON Schema:

| Key | Value |
| --- | ---: |
| `schemaVersion` | 1 |
| `maxYamlBytes` | 2097152 |
| `maxDepth` | 32 |
| `maxItems` | 50000 |
| `maxStringLength` | 16384 |
| `maxThemes` | 64 |
| `maxShapes` | 256 |
| `maxNodeRules` | 2048 |
| `maxConnectivityRules` | 2048 |
| `maxJsonataRules` | 256 |
| `maxExpressionBytes` | 16384 |
| `maxTotalExpressionBytes` | 262144 |
| `maxRuleInputSnapshotBytes` | 262144 |
| `maxRuleInputSnapshotDepth` | 16 |
| `maxRuleInputSnapshotItems` | 4096 |
| `maxClassificationOperations` | 65536 |
| `maxClassificationAllocations` | 65536 |
| `maxConnectivityOperations` | 65536 |
| `maxConnectivityTraceAllocations` | 32768 |
| `maxDiagnosticDetailReferences` | 16384 |
| `maxSampleWorkflows` | 50000 |
| `maxDiagnostics` | 4096 |

DesignerLimits/v1 is only a conceptual contract label; it is not an importable identifier. Import and inspect `DESIGNER_PROFILE_LIMITS` when code needs the public limits record.

