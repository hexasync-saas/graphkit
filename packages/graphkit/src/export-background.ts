/** Composite ancestor background colors as they appear behind the canvas scene. */
export function workflowExportBackground(root: HTMLElement): string {
  const document = root.ownerDocument; const view = document.defaultView;
  if (!view) return 'transparent';
  const opacity = (color: string): number | undefined => {
    if (!color || color === 'transparent') return 0;
    const rgb = color.match(/^rgba?\((.*)\)$/i);
    if (!rgb) return undefined;
    const parts = rgb[1]!.split(',').map(part => part.trim());
    if (parts.length === 3) return 1;
    if (parts.length !== 4) return undefined;
    const alpha = parts[3]!.endsWith('%') ? Number.parseFloat(parts[3]!) / 100 : Number(parts[3]);
    return Number.isFinite(alpha) ? alpha : undefined;
  };
  const colors: string[] = []; let element: Element | null = root;
  while (element) {
    const color = view.getComputedStyle(element).backgroundColor; const alpha = opacity(color);
    if (alpha !== 0) colors.push(color);
    if (alpha === 1) break;
    if (element.parentElement) element = element.parentElement;
    else { const tree = element.getRootNode(); element = tree.nodeType === 11 && 'host' in tree ? (tree as ShadowRoot).host : null; }
  }
  if (!colors.length) return 'transparent';
  if (colors.length === 1) return colors[0]!;
  const surface = document.createElement('canvas'); surface.width = 1; surface.height = 1;
  const context = surface.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Cannot composite the workflow export background.');
  context.clearRect(0, 0, 1, 1);
  for (let index = colors.length - 1; index >= 0; index--) { context.fillStyle = colors[index]!; context.fillRect(0, 0, 1, 1); }
  const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data;
  if (!alpha) return 'transparent';
  return `rgba(${red}, ${green}, ${blue}, ${alpha / 255})`;
}
