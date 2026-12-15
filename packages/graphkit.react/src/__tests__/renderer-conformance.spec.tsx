// The renderer contract (AD-3) against the React binding: the same suite core runs against its framework-free
// renderer. The vitest projects run this file on React 19 and on React 18; the first case proves which one loaded.
import { version as reactVersion } from 'react';
import { version as reactDomVersion } from 'react-dom';
import { expect, it } from 'vitest';
import type { WorkflowCanvasRendererContext } from '@beehexa/graphkit';
import { describeWorkflowRendererConformance } from '../../../graphkit/src/__tests__/renderer-conformance.js';
import { createReactRenderer, type ReactRendererProps } from '../index.js';

it(`runs on React ${process.env.GRAPHKIT_EXPECTED_REACT_MAJOR}`, () => {
  expect([reactVersion.split('.')[0], reactDomVersion.split('.')[0]]).toEqual([process.env.GRAPHKIT_EXPECTED_REACT_MAJOR, process.env.GRAPHKIT_EXPECTED_REACT_MAJOR]);
});

function Probe({ context }: ReactRendererProps) {
  return (
    <button type="button" data-graphkit-probe="" onClick={(event) => { event.stopPropagation(); context.commands.selectNode(context.id); }}>
      {(context.state as { label?: string }).label ?? ''}
    </button>
  );
}

describeWorkflowRendererConformance({
  name: `react ${reactVersion} (createReactRenderer)`,
  probe: () => createReactRenderer<WorkflowCanvasRendererContext>(Probe),
});
