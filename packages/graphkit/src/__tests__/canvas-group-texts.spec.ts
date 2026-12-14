// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasTexts } from '../canvas.js';

const texts = (group: { expand?: (name: string) => string; collapse?: (name: string) => string }): WorkflowCanvasTexts => ({ group } as unknown as WorkflowCanvasTexts);
const graph = { nodes: [{ id: 'g', label: 'Orders', position: { x: 0, y: 0 }, group: { expanded: false } }], edges: [] };

it('localizes group toggle aria label and tooltip, refreshing texts without losing focus', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, graph, { texts: texts({ expand: name => `Mở ${name}` }) });
  try {
    const button = host.querySelector<HTMLButtonElement>('[data-group-toggle="g"]')!;
    expect(button.getAttribute('aria-label')).toBe('Mở Orders'); expect(button.title).toBe('Mở Orders');
    expect(button.getAttribute('aria-expanded')).toBe('false'); button.focus();
    canvas.setTexts(texts({ expand: name => `Afficher ${name}` }));
    expect(button.getAttribute('aria-label')).toBe('Afficher Orders'); expect(button.title).toBe('Afficher Orders'); expect(document.activeElement).toBe(button);
  } finally { canvas.destroy(); host.remove(); }
});

it('keeps the committed label during a controlled toggle request and updates name and text after host sync', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, graph, { controlled: { nodes: true }, texts: texts({ collapse: name => `Fermer ${name}` }) });
  try {
    const button = host.querySelector<HTMLButtonElement>('[data-group-toggle="g"]')!;
    expect(button.getAttribute('aria-label')).toBe('Expand Orders'); expect(button.title).toBe('Expand Orders');
    button.focus(); button.click(); expect(button.getAttribute('aria-expanded')).toBe('false'); expect(button.getAttribute('aria-label')).toBe('Expand Orders');
    canvas.setGraph({ nodes: [{ ...graph.nodes[0]!, label: 'Sales', group: { expanded: true } }], edges: [] });
    expect(button.getAttribute('aria-expanded')).toBe('true'); expect(button.getAttribute('aria-label')).toBe('Fermer Sales'); expect(button.title).toBe('Fermer Sales'); expect(document.activeElement).toBe(button);
  } finally { canvas.destroy(); host.remove(); }
});

it('uses the explicit group name, then card title, then node id for the toggle name', () => {
  const host = document.createElement('div'); document.body.append(host);
  const node = { ...graph.nodes[0]!, label: '', cardLook: { title: 'Card title', groupName: 'Custom group' } };
  const canvas = createWorkflowCanvas(host, { nodes: [node], edges: [] });
  try {
    const button = host.querySelector<HTMLButtonElement>('[data-group-toggle="g"]')!;
    expect(button.getAttribute('aria-label')).toBe('Expand Custom group');
    canvas.setGraph({ nodes: [{ ...node, cardLook: { title: 'Card title' } }], edges: [] });
    expect(button.getAttribute('aria-label')).toBe('Expand Card title');
    canvas.setGraph({ nodes: [{ ...node, cardLook: { title: '' } }], edges: [] });
    expect(button.getAttribute('aria-label')).toBe('Expand g');
  } finally { canvas.destroy(); host.remove(); }
});

it('re-reads changed text callbacks on setTexts and falls back for an omitted key', () => {
  const host = document.createElement('div'); document.body.append(host);
  const group: { expand?: (name: string) => string; collapse?: (name: string) => string } = { expand: name => `Open ${name}` };
  const canvas = createWorkflowCanvas(host, graph, { texts: texts(group) });
  try {
    const button = host.querySelector<HTMLButtonElement>('[data-group-toggle="g"]')!;
    expect(button.title).toBe('Open Orders'); group.expand = name => `Show ${name}`; canvas.setTexts(texts(group));
    expect(button.title).toBe('Show Orders');
    canvas.setGraph({ nodes: [{ ...graph.nodes[0]!, group: { expanded: true } }], edges: [] });
    expect(button.title).toBe('Collapse Orders');
  } finally { canvas.destroy(); host.remove(); }
});
