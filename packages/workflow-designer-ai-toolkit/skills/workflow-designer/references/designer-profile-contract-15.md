<!-- Canonical source: bwd://docs/designer-profile-contract; section 15 -->
## One step, fully resolved

This canonical example is the same structured value published by `bwd://topic/node-rules` at `$.typeResolutionChain`:

```json
{
  "step": {
    "id": "charge",
    "displayType": "http",
    "provider": "hexasync"
  },
  "winningNodeRule": {
    "id": "http",
    "enabled": true,
    "priority": 10,
    "matcher": {
      "displayType": "http"
    },
    "result": {
      "shapeId": "action"
    }
  },
  "shapeId": "action",
  "resolvedTargetShapeId": "target",
  "winningConnectivityRule": {
    "id": "action-to-target",
    "enabled": true,
    "priority": 20,
    "selector": {
      "sourceShapeId": "action",
      "targetShapeId": "target"
    },
    "appearance": {
      "color": "#2563eb",
      "edge": {
        "path": "smooth-step",
        "stroke": "dashed"
      },
      "marker": {
        "form": "closed-triangle",
        "placement": "end"
      },
      "sourceHandle": {
        "form": "circle"
      },
      "targetHandle": {
        "form": "diamond"
      }
    }
  },
  "resolvedAppearance": {
    "color": "#2563eb",
    "edge": {
      "path": "smooth-step",
      "stroke": "dashed"
    },
    "marker": {
      "form": "closed-triangle",
      "placement": "end"
    },
    "sourceHandle": {
      "form": "circle"
    },
    "targetHandle": {
      "form": "diamond"
    }
  }
}
```

