import '@beehexa/graphkit/theme.css';
import { createWorkflowCanvas } from '@beehexa/graphkit';

const host = document.querySelector<HTMLElement>('#canvas');
const locale = document.querySelector<HTMLButtonElement>('#locale');
if (!host || !locale) throw new Error('Find demo is missing its canvas or language control.');
const canvas = createWorkflowCanvas(host, {
  nodes: [
    { id: 'start', label: 'Start', position: { x: 30, y: 40 } },
    { id: 'alpha-one', label: 'Alpha first', position: { x: 330, y: 50 } },
    { id: 'alpha-two', label: 'Alpha second', position: { x: 640, y: 180 } },
    { id: 'other', label: 'Alpha review', position: { x: 360, y: 320 } },
  ],
  edges: [{ id: 'first', source: 'start', target: 'alpha-one' }, { id: 'second', source: 'alpha-one', target: 'alpha-two' }],
});
locale.addEventListener('click', () => canvas.setTexts({ find: { label: 'Tìm bước', noMatch: 'Không có kết quả' } }));
Object.assign(window, { findParityCanvas: canvas });
window.addEventListener('pagehide', event => { if (!event.persisted) canvas.destroy(); });
