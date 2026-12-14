const scene = document.querySelector<HTMLElement>('#scene')!;
const add = (id: string, style: Partial<CSSStyleDeclaration>) => { const element = document.createElement('button'); element.id = id; element.textContent = id; Object.assign(element.style, { position: 'absolute', width: '100px', height: '60px', margin: '0', padding: '0', border: '0', ...style }); scene.append(element); return element; };
const blocker = add('blocker', { left: '120px', top: '80px', zIndex: '2', clipPath: 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)' });
const childResize = add('child', { left: '120px', top: '80px', zIndex: '90', clipPath: `path(evenodd, 'M 0 0 H 100 V 60 H 0 Z M 50 0 L 100 30 L 50 60 L 0 30 Z')` });
const group = add('group', { left: '120px', top: '80px', zIndex: '100', clipPath: childResize.style.clipPath });
const calls: string[] = []; for (const button of [blocker, childResize, group]) button.addEventListener('pointerdown', event => { calls.push(button.id); button.setPointerCapture(event.pointerId); });
Object.assign(window, { clipPrototype: { calls, group, childResize } });
// One clip per ancestor composes intersections; unlike one even-odd path, overlapping holes do not cancel.
const firstBlocker = add('first-blocker', { left: '320px', top: '180px', width: '50px', height: '40px', zIndex: '2' });
const secondBlocker = add('second-blocker', { left: '340px', top: '180px', width: '50px', height: '40px', zIndex: '3' });
for (const button of [firstBlocker, secondBlocker]) button.addEventListener('pointerdown', () => calls.push(button.id));
const outer = document.createElement('div'); const inner = document.createElement('div');
Object.assign(outer.style, { position: 'absolute', left: '300px', top: '170px', width: '100px', height: '60px', zIndex: '100', clipPath: `path(evenodd, 'M 0 0 H 100 V 60 H 0 Z M 20 10 H 70 V 50 H 20 Z')` });
Object.assign(inner.style, { position: 'absolute', inset: '0', clipPath: `path(evenodd, 'M 0 0 H 100 V 60 H 0 Z M 40 10 H 90 V 50 H 40 Z')` });
const group2 = document.createElement('button'); group2.id = 'group2'; group2.textContent = 'group2'; Object.assign(group2.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', margin: '0', padding: '0', border: '0' });
group2.addEventListener('pointerdown', () => calls.push('group2')); inner.append(group2); outer.append(inner); scene.append(outer);
