// The renderer contract (AD-3) against the Vue binding: the same suite core runs against its framework-free renderer.
import { defineComponent, h, type PropType } from 'vue';
import type { WorkflowCanvasRendererContext } from '@beehexa/graphkit';
import { describeWorkflowRendererConformance } from '../../../graphkit/src/__tests__/renderer-conformance.js';
import { createVueRenderer } from '../index.js';

const Probe = defineComponent({
  props: { context: { type: Object as PropType<WorkflowCanvasRendererContext>, required: true } },
  setup(props) {
    const select = (event: MouseEvent) => { event.stopPropagation(); props.context.commands.selectNode(props.context.id); };
    return () => h('button', { type: 'button', 'data-graphkit-probe': '', onClick: select }, (props.context.state as { label?: string }).label ?? '');
  },
});

describeWorkflowRendererConformance({
  name: 'vue (createVueRenderer)',
  probe: () => createVueRenderer<WorkflowCanvasRendererContext>(Probe),
});
