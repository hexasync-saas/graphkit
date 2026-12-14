import '@beehexa/design-tokens/css';
import { createWorkflowCanvas } from '@beehexa/graphkit';

function mount(id: string, controlled: boolean) {
  const host = document.querySelector<HTMLElement>(`#${id}`)!;
  let valid = true;
  const canvas = createWorkflowCanvas(
    host,
    {
      nodes: [
        {
          id: 'a',
          label: 'A',
          position: { x: 30, y: 40 },
          handles: [{ id: 'out', kind: 'source', side: 'right' }],
        },
        {
          id: 'b',
          label: 'B',
          position: { x: 330, y: 40 },
          handles: [{ id: 'in', kind: 'target', side: 'left' }],
        },
      ],
      edges: [],
    },
    {
      jumps: false,
      connection: {
        validate: () => valid,
        ...(controlled ? { onCommit: () => 'proposed' as const } : {}),
      },
    },
  );
  canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  const geometry = canvas.createConnectionGeometryObserver();
  const events: unknown[] = [];
  geometry.subscribe((state, event) =>
    events.push({
      inProgress: state.inProgress,
      outcome: event?.outcome ?? null,
    }),
  );
  return {
    canvas,
    geometry,
    events,
    setValid(value: boolean) {
      valid = value;
    },
    dispose() {
      geometry.destroy();
      canvas.destroy();
    },
  };
}
const fixture = {
  a: mount('canvas-a', false),
  b: mount('canvas-b', true),
  resetA() {
    this.a.dispose();
    this.a = mount('canvas-a', false);
  },
};
Object.assign(window, { geometryFixture: fixture });
