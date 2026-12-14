# @beehexa/graphkit.vue

Use the graphkit canvas in a Vue 3 application. This package is a thin binding over
[`@beehexa/graphkit`](https://www.beehexa.com/): the canvas, its routing, interaction and default
beehexa.design look all come from the core. The binding gives you three things:

| Export | What it does |
| --- | --- |
| `GraphkitCanvas` | A component that creates a canvas in its own `<div>`, follows the `graph` prop and destroys the canvas on unmount |
| `useGraphkit` | A composable that follows a canvas or graph state and gives you its revision and graph as `shallowRef`s |
| `createVueRenderer` | Draws a node, edge, edge label or handle with your own Vue component |

## Install

```sh
npm install @beehexa/graphkit @beehexa/graphkit.vue vue
```

The core and Vue are peer dependencies, so your application controls their versions.

## Draw a graph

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

- `graph` is the initial graph. Pass a **new** graph object to replace it; the canvas keeps its
  viewport. Re-rendering with the same object does nothing, and edits the user makes on the canvas
  do not need to flow back through the prop.
- `options` (the third argument of `createWorkflowCanvas`) are read once, when the canvas is created.
  Change them later with the canvas handle's setters, or give the component a new `key`.
- The canvas handle is the `canvas` field of the template ref and the payload of the `ready` event.
- Give the component an explicit height. `class` and `style` go to its `<div>`.

## Follow the graph

`useGraphkit(source)` accepts a canvas handle, a graph state, or a ref or getter that returns one of
them (or `undefined` until it exists). It returns `{ revision, graph }`: `revision` changes on every
committed graph change, and `graph` is a detached snapshot at that revision. Call it in `setup` or an
`effectScope`; the subscription ends with that scope.

## Draw nodes with Vue components

```ts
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

The component receives one prop, `context`: the node, edge or handle state, its geometry and the
canvas `commands`. It renders inside the element the canvas owns (in the SVG namespace for edges and
edge labels) and is patched in place on each update.

- `context.commands` always call the newest context, and do nothing after the renderer is disposed.
  Vue keeps event listeners on removed elements, so a stale handler cannot drive the canvas.
- Pass `{ appContext }` (for example `getCurrentInstance()!.appContext`) to give the component your
  application's `provide`s, global components and plugins.

## Licence

Source-available; see [LICENSE](./LICENSE). The same text covers `@beehexa/graphkit`,
`@beehexa/graphkit.vue` and `@beehexa/graphkit.react`. Website: https://www.beehexa.com/
