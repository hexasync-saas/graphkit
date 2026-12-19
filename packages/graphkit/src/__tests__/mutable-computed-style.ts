// getComputedStyle returns a read-only declaration. A spec that overrides computed values wraps the unmocked
// getComputedStyle with this helper, which returns a writable copy with every computed property and priority, as a
// browser would compute them.
export function mutableComputedStyleOf(original: (element: Element, pseudo?: string | null) => CSSStyleDeclaration) {
  return (element: Element, pseudo?: string | null): CSSStyleDeclaration => {
    const computed = original(element, pseudo); const copy = element.ownerDocument.createElement('span').style; let text = '';
    for (let index = 0; index < computed.length; index++) {
      const name = computed.item(index); const value = computed.getPropertyValue(name);
      if (value) text += `${name}:${value}${computed.getPropertyPriority(name) ? ' !important' : ''};`;
    }
    copy.cssText = text;
    // jsdom serializes the initial box-shadow as `currentcolor none`; browsers compute `none`.
    if (copy.getPropertyValue('box-shadow') === 'currentcolor none') copy.setProperty('box-shadow', 'none');
    return copy;
  };
}
