/** Internal chrome icons; buttons retain their localized accessible names. */
export function createWorkflowChromeIcon(document: Document, kind: 'close' | 'minus' | 'plus'): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 16 16'); svg.setAttribute('width', '16'); svg.setAttribute('height', '16');
  svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '1.5');
  svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', kind === 'close' ? 'M4 4l8 8M12 4l-8 8' : kind === 'minus' ? 'M4 8h8' : 'M4 8h8M8 4v8');
  svg.append(path); return svg;
}

/** Apply a host focus ring without erasing a pre-existing inline shadow. */
export function installWorkflowChromeFocusRing(button: HTMLButtonElement): void {
  const value = 'var(--graphkit-focus-ring, revert-layer)';
  let previous: { value: string; priority: string } | undefined;
  button.addEventListener('focus', () => {
    if (previous || !button.matches(':focus-visible')) return;
    previous = { value: button.style.getPropertyValue('box-shadow'), priority: button.style.getPropertyPriority('box-shadow') };
    if (previous.priority === 'important') { previous = undefined; return; }
    button.style.setProperty('box-shadow', value);
  });
  button.addEventListener('blur', () => {
    if (previous && button.style.getPropertyValue('box-shadow') === value) {
      if (previous.value) button.style.setProperty('box-shadow', previous.value, previous.priority);
      else button.style.removeProperty('box-shadow');
    }
    previous = undefined;
  });
}
