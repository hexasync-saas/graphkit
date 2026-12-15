# @beehexa/graphkit.vue

Show a graphkit canvas in your Vue 3 app with one component, follow its graph with one composable, and draw nodes with your own Vue components.

| Item | Detail |
| --- | --- |
| Use it when | Your app is built with Vue 3.5 or later |
| Entry points | `GraphkitCanvas`, `useGraphkit`, `createVueRenderer` |
| What it adds | Vue lifecycle and reactivity. The canvas, routing, layout, interaction and look come from `@beehexa/graphkit` |
| FSD layer | app |
| Core docs | [Tutorial](https://www.npmjs.com/package/@beehexa/graphkit#tutorial-your-first-canvas), [Concepts](https://www.npmjs.com/package/@beehexa/graphkit#concepts), [API reference](https://www.npmjs.com/package/@beehexa/graphkit#api-reference) |

| Export | What it does |
| --- | --- |
| `GraphkitCanvas` | Creates a canvas in its own `<div>`, follows the `graph` prop and destroys the canvas on unmount |
| `useGraphkit` | Follows a canvas or graph state and returns its revision and graph as `shallowRef`s |
| `createVueRenderer` | Draws a node, edge, edge label or handle with your own Vue component |

## Install

```sh
npm install @beehexa/graphkit @beehexa/graphkit.vue vue
```

`@beehexa/graphkit` and `vue` are peer dependencies, so your app controls their versions.

## Quick start

1. Import the theme once and mount your app.

   ```ts
   // main.ts
   import '@beehexa/graphkit/theme.css';
   import { createApp } from 'vue';
   import App from './App.vue';

   createApp(App).mount('#app');
   ```

2. Write the graph data in its own module.

   ```ts
   // graph.ts
   import type { WorkflowCanvasGraph } from '@beehexa/graphkit';

   export const graph: WorkflowCanvasGraph = {
     nodes: [
       { id: 'receive', label: 'Receive order', position: { x: 0, y: 0 } },
       { id: 'ship', label: 'Ship order', position: { x: 280, y: 0 } },
     ],
     edges: [{ id: 'receive-ship', source: 'receive', target: 'ship' }],
   };
   ```

3. In the component script, create a template ref and follow the graph with `useGraphkit`.

   ```vue
   <!-- App.vue -->
   <script setup lang="ts">
   import { ref } from 'vue';
   import type { WorkflowCanvas } from '@beehexa/graphkit';
   import {
     GraphkitCanvas,
     useGraphkit,
     type GraphkitCanvasInstance,
   } from '@beehexa/graphkit.vue';
   import { graph } from './graph';

   const view = ref<GraphkitCanvasInstance>();
   const { graph: current } = useGraphkit(() => view.value?.canvas);

   function fit(canvas: WorkflowCanvas) {
     canvas.fitView();
   }
   </script>
   ```

4. In the template, give the component a height and fit the view when it is ready.

   ```vue
   <!-- App.vue -->
   <template>
     <GraphkitCanvas
       ref="view"
       :graph="graph"
       style="height: 480px"
       @ready="fit"
     />
     <p>{{ current?.nodes.length ?? 0 }} nodes</p>
   </template>
   ```

**Result:** the page shows two connected cards, fitted to a 480 px area, and the text "2 nodes". The core [tutorial](https://www.npmjs.com/package/@beehexa/graphkit#tutorial-your-first-canvas) explains each part of the canvas.

## Guides

### Replace the graph

**Before you start:** you have `App.vue` from the [Quick start](#quick-start).

1. Keep the graph in a `shallowRef`.

   ```ts
   // App.vue, inside <script setup>
   import { shallowRef } from 'vue';

   const shown = shallowRef(graph);
   ```

2. Assign a new graph object when your data changes.

   ```ts
   // App.vue, inside <script setup>
   function addStep() {
     const nodes = shown.value.nodes;
     shown.value = {
       ...shown.value,
       nodes: [
         ...nodes,
         { id: 'notify', label: 'Notify', position: { x: 560, y: 0 } },
       ],
     };
   }
   ```

3. Bind `shown` to the `graph` prop.

   ```vue
   <!-- App.vue -->
   <template>
     <GraphkitCanvas ref="view" :graph="shown" style="height: 480px" />
     <button type="button" @click="addStep">Add a step</button>
   </template>
   ```

**Result:** each new object replaces the graph with `canvas.setGraph`, and the viewport stays where it is. User edits on the canvas do not need to flow back through the prop.

### Listen to canvas events

**Before you start:** you have `App.vue` from the [Quick start](#quick-start).

1. Subscribe with `canvas.on` in the `ready` handler, and keep the returned function.

   ```ts
   // App.vue, inside <script setup>
   let stopListening = () => {};

   function fit(canvas: WorkflowCanvas) {
     canvas.fitView();
     stopListening = canvas.on('selectionChange', (nodeId) => {
       console.log(`Selected node: ${nodeId ?? 'none'}`);
     });
   }
   ```

2. Unsubscribe before the component unmounts.

   ```ts
   // App.vue, inside <script setup>
   import { onBeforeUnmount } from 'vue';

   onBeforeUnmount(() => stopListening());
   ```

**Result:** the console logs the selected node ID. The [API reference](https://www.npmjs.com/package/@beehexa/graphkit#api-reference) lists every event.

### Change options after the canvas is created

**Before you start:** you have `App.vue` from the [Quick start](#quick-start).

1. Call a setter on the canvas handle. The `options` prop is read only once.

   ```ts
   // App.vue, inside <script setup>
   function hideJumpLinks() {
     view.value?.canvas?.setJumpsEnabled(false);
   }
   ```

2. Optional: to start over with new options, keep the options and a version number in refs.

   ```ts
   // App.vue, inside <script setup>
   import type { WorkflowCanvasOptions } from '@beehexa/graphkit';

   const options = ref<WorkflowCanvasOptions>({ jumps: true });
   const optionsVersion = ref(0);

   function useNewOptions(next: WorkflowCanvasOptions) {
     options.value = next;
     optionsVersion.value += 1;
   }
   ```

3. Bind the version to `key`, so a new version creates a new canvas.

   ```vue
   <!-- App.vue -->
   <template>
     <GraphkitCanvas
       :key="optionsVersion"
       :graph="graph"
       :options="options"
       style="height: 480px"
     />
   </template>
   ```

**Result:** the setter changes the live canvas. A new `key` destroys the canvas and creates a new one with the new options.

### Draw nodes with your own Vue components

**Before you start:** you have `App.vue` from the [Quick start](#quick-start).

1. Write a component that takes one prop, `context`.

   ```vue
   <!-- StepCard.vue -->
   <script setup lang="ts">
   import { computed } from 'vue';
   import type { WorkflowCanvasRendererContext } from '@beehexa/graphkit';

   const props = defineProps<{ context: WorkflowCanvasRendererContext }>();
   const label = computed(
     () => (props.context.state as { label?: string }).label ?? '',
   );
   </script>

   <template>
     <strong>{{ label }}</strong>
   </template>
   ```

2. Register it for a node type. Pass your app context so the component sees your `provide`s, global components, directives and plugins.

   ```ts
   // App.vue, inside <script setup>
   import { getCurrentInstance } from 'vue';
   import {
     createWorkflowRendererRegistry,
     type WorkflowCanvasRendererContext,
   } from '@beehexa/graphkit';
   import { createVueRenderer } from '@beehexa/graphkit.vue';
   import StepCard from './StepCard.vue';

   const renderers =
     createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(
       (failure) => console.error(failure.error),
     );
   renderers.register('node', 'step', createVueRenderer(StepCard, {
     appContext: getCurrentInstance()!.appContext,
   }));
   ```

3. Pass the registry in `options`, and set `type: 'step'` on the nodes it draws.

   ```vue
   <!-- App.vue -->
   <template>
     <GraphkitCanvas
       :graph="graph"
       :options="{ renderers }"
       style="height: 480px"
     />
   </template>
   ```

**Result:** every node with `type: 'step'` is drawn by `StepCard`. The [renderer contract](https://www.npmjs.com/package/@beehexa/graphkit#custom-renderers-1) describes the full context.

## How it works

| When | What `GraphkitCanvas` does |
| --- | --- |
| Mount | Calls `createWorkflowCanvas` with its `<div>`, `graph` and `options`, then emits `ready` with the canvas |
| A new `graph` object arrives | Calls `canvas.setGraph` with it |
| Unmount | Sets the template ref's `canvas` to `undefined`, then calls `canvas.destroy()` |

The component owns one `<div>` and one canvas. It compares the `graph` prop by identity, so only a new object reaches `setGraph`.

`useGraphkit` subscribes to the canvas graph state through `createWorkflowFrameworkStore`, and updates its refs once per committed revision.

## Reference

### GraphkitCanvas props

| Prop | Type | Required | Description |
| --- | --- | --- | --- |
| `graph` | `WorkflowCanvasGraph` | Yes | The initial graph. A new object later replaces it with `canvas.setGraph`; the same object again does nothing |
| `options` | `WorkflowCanvasOptions` | No | The third argument of `createWorkflowCanvas`, read once when the canvas is created |
| `class`, `style` and other attributes | — | No | Fall through to the component's `<div>` |

### GraphkitCanvas events

| Event | Payload | When |
| --- | --- | --- |
| `ready` | `WorkflowCanvas` | Once, after the canvas is created on mount |

Canvas events such as selection, drag and connection are on the handle: `canvas.on(type, listener)`.

### GraphkitCanvas slots

| Slot | Content |
| --- | --- |
| None | The component renders one `<div>` that the canvas owns. Put your UI around it, or inside the canvas through overlays, panels and renderers |

### Template ref

Type the ref as `GraphkitCanvasInstance`.

| Field | Type | Meaning |
| --- | --- | --- |
| `canvas` | `WorkflowCanvas \| undefined` | The canvas handle while the component is mounted, otherwise `undefined` |

### useGraphkit

`useGraphkit(source)` returns `{ revision, graph }`.

| Value of `source` | What it follows |
| --- | --- |
| A canvas handle | Its `graphState` |
| A graph state | The graph state directly |
| A ref or getter that returns either | Whatever it returns; nothing while it returns `null` or `undefined` |

| Return | Type | Meaning |
| --- | --- | --- |
| `revision` | `ShallowRef<number \| undefined>` | Changes on every committed graph change. `undefined` while there is no source |
| `graph` | `ShallowRef<GraphStateSnapshot \| undefined>` | A detached snapshot of the graph at `revision`. `undefined` while there is no source |

### createVueRenderer

`createVueRenderer(component, options?)` returns a renderer for `registry.register(kind, type, renderer)`.

| Item | Detail |
| --- | --- |
| Kinds | `node`, `edge`, `edge-label` or `handle` |
| Component props | One prop, `context`: the state, its geometry and the canvas `commands` (`VueRendererProps`) |
| Rendering | Inside the element the canvas owns, in the SVG namespace for edges and edge labels. Each update patches it in place |
| Commands | `context.commands` always call the newest context, and do nothing after the renderer is disposed |
| `options.appContext` | `getCurrentInstance()!.appContext` or `app._context`. Gives the component your `provide`s, global components, directives and plugins |

### Exported types

| Type | Meaning |
| --- | --- |
| `GraphkitCanvasInstance` | The template ref type of `GraphkitCanvas` |
| `GraphkitSource` | What `useGraphkit` follows: a canvas handle or a graph state |
| `GraphkitGraph` | The return value of `useGraphkit` |
| `VueRendererOptions` | The `options` of `createVueRenderer` |
| `VueRendererProps` | The props a renderer component receives |

## Limits and errors

| Condition | Result | What to do |
| --- | --- | --- |
| You change the same `graph` object in place | The canvas does not update | Pass a new object |
| You change `options` after mount | The canvas ignores the change | Use a canvas setter, or give the component a new `key` |
| The component has no height | The canvas has no area | Set a height on the component or its parent |
| `createWorkflowCanvas` throws on mount, for example on duplicate node IDs | The error goes to Vue's error handling; `ready` is not emitted | Handle it with `onErrorCaptured` or `app.config.errorHandler` |
| You read the template ref before mount or after unmount | `canvas` is `undefined` | Use the `ready` event, or check for `undefined` |
| You call `useGraphkit` outside `setup` or an `effectScope` | The subscription is not stopped for you | Call it in `setup` or an `effectScope` |
| The graph state has no revision support | `useGraphkit` throws `Framework store requires graph revision support.` | Pass a canvas, or a graph state with `getRevision` |
| A renderer component needs `provide`, plugins or global components | Missing without `appContext` | Pass `appContext` to `createVueRenderer` |
| A removed element still calls `context.commands` | Nothing happens. Vue keeps listeners on removed elements, so a stale handler cannot drive the canvas | Nothing |

## Related

- [Tutorial](https://www.npmjs.com/package/@beehexa/graphkit#tutorial-your-first-canvas): the canvas from zero, in plain TypeScript.
- [Concepts](https://www.npmjs.com/package/@beehexa/graphkit#concepts): the terms and bounded contexts.
- [Graph data](https://www.npmjs.com/package/@beehexa/graphkit#graph-data-and-updates): replace, control and save the graph.
- [Custom renderers](https://www.npmjs.com/package/@beehexa/graphkit#custom-renderers-1): the renderer contract and context.
- [API reference](https://www.npmjs.com/package/@beehexa/graphkit#api-reference): every option, method and event.
- [React binding](https://www.npmjs.com/package/@beehexa/graphkit.react): the same features for React.

## Licence

| Item | Detail |
| --- | --- |
| Licence | Source-available; see `LICENSE` in the package |
| Covers | `@beehexa/graphkit`, `@beehexa/graphkit.vue` and `@beehexa/graphkit.react` |
| Website | [www.beehexa.com](https://www.beehexa.com/) |
