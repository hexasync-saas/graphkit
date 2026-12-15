import { createWorkflowKeyPress } from '../src/key-press.js';
const mode = location.hash.slice(1) || 'light';
const host = document.querySelector<HTMLElement>('#host')!;
const tree = mode === 'open' || mode === 'closed' ? host.attachShadow({ mode }) : host;
const details = document.createElement('details'); const summary = document.createElement('summary');
const child = document.createElement('span'); child.textContent = 'Native summary'; summary.append(child); details.append(summary); tree.append(details);
const observer = createWorkflowKeyPress('space', { target: mode === 'closed' ? tree : document, preventDefault: mode !== 'optout' });
const changes: boolean[] = []; let propagated = 0; observer.subscribe(event => changes.push(event.pressed)); tree.addEventListener('keydown', () => { propagated++; });
(window as unknown as { fixture: unknown }).fixture = { focus: () => summary.focus(), sample: () => ({ open: details.open, changes, propagated }), destroy: () => { observer.destroy(); host.remove(); } };
