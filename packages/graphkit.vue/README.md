# @beehexa/graphkit.vue

**Use the graphkit canvas in a Vue 3 application: one component, one composable and a renderer adapter that draws nodes with your own Vue components.**

[Install](#install) · [Quick start](#quick-start) · [Component API](#graphkitcanvas) · [useGraphkit](#usegraphkit) · [Vue renderers](#draw-nodes-with-vue-components) · [Core documentation](#core-documentation) · [Licence](#licence)

This package is a thin binding. The canvas, routing, layout, interaction and the beehexa.design look all come from `@beehexa/graphkit`.

| Export | What it does |
| --- | --- |
| `GraphkitCanvas` | A component that creates a canvas in its own `<div>`, follows the `graph` prop and destroys the canvas on unmount |
| `useGraphkit` | A composable that follows a canvas or graph state and returns its revision and graph as `shallowRef`s |
| `createVueRenderer` | Draws a node, edge, edge label or handle with your own Vue component |

## Install

```sh
npm install @beehexa/graphkit @beehexa/graphkit.vue vue
```

`@beehexa/graphkit` and `vue` (3.5 or later) are peer dependencies, so your application controls their versions.

## Quick start

```ts
import '@beehexa/graphkit/theme.css';
import { createApp, defineComponent, h, ref } from 'vue';
import { GraphkitCanvas, useGraphkit, type GraphkitCanvasInstance } from '@beehexa/graphkit.vue';

const graph = {
  nodes: [
    { id: 'receive', label: 'Receive order', position: { x: 0, y: 0 } },
    { id: 'ship', label: 'Ship order', position: { x: 280, y: 0 } },
  ],
  edges: [{ id: 'receive-ship', source: 'receive', target: 'ship' }],
};

createApp(defineComponent({
  setup() {
    const view = ref<GraphkitCanvasInstance>();
    const { graph: current } = useGraphkit(() => view.value?.canvas);
    return () => [
      h(GraphkitCanvas, { ref: view, graph, style: 'height: 480px', onReady: canvas => canvas.fitView() }),
      h('p', `${current.value?.nodes.length ?? 0} nodes`),
    ];
  },
})).mount('#app');
```

Import `@beehexa/graphkit/theme.css` once, and give the component an explicit height.

## GraphkitCanvas

### Props

| Prop | Type | Required | Behaviour |
| --- | --- | --- | --- |
| `graph` | `WorkflowCanvasGraph` | yes | The initial graph. Pass a **new** object to replace it with `canvas.setGraph`, which keeps the viewport. The same object again does nothing. User edits on the canvas do not need to flow back through the prop |
| `options` | `WorkflowCanvasOptions` | no | The third argument of `createWorkflowCanvas`, read once at creation. Change them later with the canvas setters, or give the component a new `key` |
| `class`, `style` | | no | Fall through to the component's `<div>` |

### Events

| Event | Payload | When |
| --- | --- | --- |
| `ready` | `WorkflowCanvas` | Once, after the canvas is created on mount |

Canvas events (selection, drag, connection and more) are subscribed on the handle with `canvas.on(type, listener)`; see `docs/api-reference.md` in `@beehexa/graphkit`.

### Slots

None. The component renders one `<div>` that the canvas owns. Put host UI around it, or inside the canvas through overlays, panels and renderers.

### Template ref

| Field | Type | Meaning |
| --- | --- | --- |
| `canvas` | `WorkflowCanvas \| undefined` | The canvas handle while mounted, otherwise `undefined` |

Type the ref as `GraphkitCanvasInstance` to read `canvas`.

## useGraphkit

```ts
import type { WorkflowCanvas } from '@beehexa/graphkit';
import { useGraphkit } from '@beehexa/graphkit.vue';

declare const canvas: WorkflowCanvas | undefined;
const { revision, graph } = useGraphkit(() => canvas); // ShallowRefs
console.log(revision.value, graph.value?.nodes.length);
```

| Input `source` | Accepted |
| --- | --- |
| A canvas handle | Follows its `graphState` |
| A graph state | Follows it directly |
| A ref or getter returning either | Follows whatever it returns, or nothing while it is `undefined` |

| Return | Type | Meaning |
| --- | --- | --- |
| `revision` | `ShallowRef<number \| undefined>` | Changes on every committed graph change |
| `graph` | `ShallowRef<snapshot \| undefined>` | A detached snapshot at that revision |

Call it in `setup` or an `effectScope`. The subscription ends with that scope.

## Draw nodes with Vue components

```ts
import { defineComponent, h, type PropType } from 'vue';
import { createWorkflowRendererRegistry, type WorkflowCanvasRendererContext } from '@beehexa/graphkit';
import { createVueRenderer } from '@beehexa/graphkit.vue';

const Card = defineComponent({
  props: { context: { type: Object as PropType<WorkflowCanvasRendererContext>, required: true } },
  setup: props => () => h('strong', String((props.context.state as { label?: string }).label ?? '')),
});

const renderers = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(failure => console.error(failure.error));
renderers.register('node', 'card', createVueRenderer(Card));
// h(GraphkitCanvas, { graph, options: { renderers } }) draws every node with `type: 'card'` with Card.
```

| `createVueRenderer(component, options?)` | Behaviour |
| --- | --- |
| Kinds | Register the result for `node`, `edge`, `edge-label` or `handle` |
| Props | The component receives one prop, `context`: the state, its geometry and the canvas `commands` |
| Rendering | Inside the element the canvas owns, in the SVG namespace for edges and edge labels; patched in place on each update |
| Commands | `context.commands` always call the newest context and do nothing after disposal. Vue keeps listeners on removed elements, so a stale handler cannot drive the canvas |
| `options.appContext` | Pass `getCurrentInstance()!.appContext` (or `app._context`) to give the component your `provide`s, global components, directives and plugins |

The renderer contract and the full context are documented in `docs/renderers.md` of `@beehexa/graphkit`.

## Core documentation

Everything the canvas does is documented in `@beehexa/graphkit`: its README has the domain model and a capability index, and its `docs/` folder has one page per capability.

## Licence

Source-available; see `LICENSE` in the package. The same text covers `@beehexa/graphkit`, `@beehexa/graphkit.vue` and `@beehexa/graphkit.react`. Website: https://www.beehexa.com/
