// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createWorkflowCanvas, type LegendKind, type LegendTexts } from '../index.js';

describe('legend public types', () => {
  it('lets a host type its legend kinds and texts with the exported types', () => {
    const kinds: LegendKind[] = [{ kind: 'trigger', label: 'Trigger' }];
    const texts: Partial<LegendTexts> = { title: 'Key' };
    const host = document.createElement('div');
    document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }], edges: [] }, { legendKinds: kinds, texts: { legend: texts } });
    expect(() => canvas.setLegendKinds(kinds)).not.toThrow();
    canvas.destroy();
    host.remove();
  });
});
