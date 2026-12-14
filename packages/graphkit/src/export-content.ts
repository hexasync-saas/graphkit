/** Reject only an overlay whose host renderer has no potentially visible content. */
export function hasWorkflowExportOverlayContent(container: HTMLElement): boolean {
  const view = container.ownerDocument.defaultView; if (!view) return false;
  const paintsColor = (value: string) => !!value && value !== 'transparent' && !/^rgba\([^)]*,\s*0(?:\.0+)?\s*\)$/i.test(value);
  const pending: Element[] = [container];
  while (pending.length) {
    const element = pending.pop()!; const style = view.getComputedStyle(element);
    if (style.display === 'none' || (!!style.opacity && Number(style.opacity) === 0)) continue;
    for (const child of element.children) pending.push(child);
    if (style.visibility === 'hidden' || style.visibility === 'collapse') continue;
    // A host-created element can paint through its own CSS, shadow tree, or
    // browser-native content. Its absence of ordinary text or a known shape
    // does not prove that the overlay is empty.
    if (element !== container && !['style', 'link', 'meta', 'script', 'template'].includes(element.localName)) return true;
    for (const child of element.childNodes) if (child.nodeType === 3 && child.nodeValue?.trim()) {
      const range = container.ownerDocument.createRange(); range.selectNodeContents(child);
      const rect = range.getBoundingClientRect(); if (rect.width > 0 && rect.height > 0) return true;
    }
    const rect = element.getBoundingClientRect(); const hasBox = rect.width > 0 && rect.height > 0;
    if (hasBox) {
      if (paintsColor(style.backgroundColor) || (style.backgroundImage && style.backgroundImage !== 'none') || (style.boxShadow && style.boxShadow !== 'none')) return true;
      if (style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) > 0 && paintsColor(style.outlineColor)) return true;
      for (const side of ['Top', 'Right', 'Bottom', 'Left'] as const) {
        if (style[`border${side}Style`] !== 'none' && Number.parseFloat(style[`border${side}Width`]) > 0 && paintsColor(style[`border${side}Color`])) return true;
      }
      if (['img', 'video', 'canvas', 'object', 'iframe'].includes(element.localName) || (element.localName === 'svg' && element.querySelector('path, rect, circle, ellipse, line, polyline, polygon, text, image, use'))) return true;
    }
    for (const pseudo of ['::before', '::after']) {
      const generated = view.getComputedStyle(element, pseudo); const content = generated.content;
      if (generated.display === 'none' || generated.visibility === 'hidden' || !content || content === 'none' || content === 'normal') continue;
      if (content !== '""' && content !== "''") return true;
      if ((Number.parseFloat(generated.width) > 0 || Number.parseFloat(generated.height) > 0) && (paintsColor(generated.backgroundColor) || (generated.backgroundImage && generated.backgroundImage !== 'none') || Number.parseFloat(generated.borderTopWidth) > 0 || Number.parseFloat(generated.outlineWidth) > 0)) return true;
    }
  }
  return false;
}
