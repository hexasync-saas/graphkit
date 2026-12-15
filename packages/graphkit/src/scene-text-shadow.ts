import { collectWorkflowPseudoClipBoundsEach } from './scene-pseudo-clip.js';

type ClipItem = { copy: Element; style: string };

/** Find HTML text shadows whose entire ink is enclosed by a proven clip. */
export function collectWorkflowClippedTextShadows(
  root: HTMLElement,
  originalForCopy: WeakMap<Element, Element>,
  sourceScroll: (copy: Element) => { left: number; top: number } | undefined,
  isContentImage: (value: string) => boolean,
): { items: ClipItem[]; clips: DOMRect[]; unresolved: ClipItem[] } {
  const view = root.ownerDocument.defaultView;
  if (!view) return { items: [], clips: [], unresolved: [] };
  const candidates: ClipItem[] = [];
  const pending: { element: Element; hidden: boolean }[] = [{ element: root, hidden: false }];
  while (pending.length) {
    const { element, hidden: parentHidden } = pending.pop()!; const style = view.getComputedStyle(element);
    const hidden = parentHidden || style.display === 'none' || style.opacity === '0' || style.getPropertyValue('content-visibility') === 'hidden';
    if (!hidden && originalForCopy.has(element) && element.namespaceURI === 'http://www.w3.org/1999/xhtml' && style.visibility !== 'hidden' && style.visibility !== 'collapse' && style.textShadow && style.textShadow !== 'none') {
      for (const node of element.childNodes) {
        if (node.nodeType !== 3 || !node.textContent) continue;
        const range = root.ownerDocument.createRange(); range.selectNode(node);
        const participates = typeof range.getClientRects === 'function' && range.getClientRects().length > 0; range.detach();
        if (participates) { candidates.push({ copy: element, style: 'position:static' }); break; }
      }
    }
    const replaced = style.display !== 'contents' && isContentImage(style.content);
    for (const child of element.children) pending.push({ element: child, hidden: hidden || replaced });
  }
  if (!candidates.length) return { items: [], clips: [], unresolved: [] };
  const results = collectWorkflowPseudoClipBoundsEach(root, candidates, sourceScroll);
  const items: ClipItem[] = []; const clips: DOMRect[] = []; const unresolved: ClipItem[] = [];
  for (let index = 0; index < candidates.length; index++) {
    if (results[index]) { items.push(candidates[index]!); clips.push(results[index]!); }
    else unresolved.push(candidates[index]!);
  }
  return { items, clips, unresolved };
}
