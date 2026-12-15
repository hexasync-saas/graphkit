/*
 * The built-in icons of the default look: Lucide 1.62.0 outline icons, the set beehexa.design uses, copied as
 * SVG shapes so the canvas fetches nothing. Internal module: not re-exported from index.ts.
 *
 * Lucide is under the ISC licence; `zoomIn` (plus), `zoomOut` (minus), `exportImage` (download), `find` (search),
 * `exitFullscreen` (minimize-2), `nonInteractive` (lock), `groupCollapse` (chevron-down) and `groupExpand`
 * (chevron-right) derive from Feather, under the MIT licence.
 *
 * ISC License
 *
 * Copyright (c) 2026 Lucide Icons and Contributors
 *
 * Permission to use, copy, modify, and/or distribute this software for any
 * purpose with or without fee is hereby granted, provided that the above
 * copyright notice and this permission notice appear in all copies.
 *
 * THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
 * WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
 * MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
 * ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
 * WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
 * ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
 * OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
 *
 * The MIT License (MIT) (for the icons derived from Feather)
 *
 * Copyright (c) 2013-present Cole Bemis
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

type Shape = readonly [tag: 'path' | 'circle' | 'rect', attributes: Readonly<Record<string, string>>];
const path = (d: string): Shape => ['path', { d }];
const rect = (x: string, y: string, width: string, height: string, rx: string): Shape => ['rect', { x, y, width, height, rx }];

/** Each built-in icon by its role in graphkit, with the Lucide icon it draws. */
const icons = {
  /** minus */ zoomOut: [path('M5 12h14')],
  /** plus */ zoomIn: [path('M5 12h14'), path('M12 5v14')],
  /** scan */ fitView: [path('M3 7V5a2 2 0 0 1 2-2h2'), path('M17 3h2a2 2 0 0 1 2 2v2'), path('M21 17v2a2 2 0 0 1-2 2h-2'), path('M7 21H5a2 2 0 0 1-2-2v-2')],
  /** rotate-ccw */ resetView: [path('M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8'), path('M3 3v5h5')],
  /** layout-grid */ relayout: [rect('3', '3', '7', '7', '1'), rect('14', '3', '7', '7', '1'), rect('14', '14', '7', '7', '1'), rect('3', '14', '7', '7', '1')],
  /** search */ find: [path('m21 21-4.34-4.34'), ['circle', { cx: '11', cy: '11', r: '8' }]],
  /** undo-2 */ back: [path('M9 14 4 9l5-5'), path('M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11')],
  /** list */ legend: [path('M3 5h.01'), path('M3 12h.01'), path('M3 19h.01'), path('M8 5h13'), path('M8 12h13'), path('M8 19h13')],
  /** keyboard */ shortcuts: [path('M10 8h.01'), path('M12 12h.01'), path('M14 8h.01'), path('M16 12h.01'), path('M18 8h.01'), path('M6 8h.01'), path('M7 16h10'), path('M8 12h.01'), rect('2', '4', '20', '16', '2')],
  /** maximize-2 */ fullscreen: [path('M15 3h6v6'), path('m21 3-7 7'), path('m3 21 7-7'), path('M9 21H3v-6')],
  /** minimize-2 */ exitFullscreen: [path('m14 10 7-7'), path('M20 10h-6V4'), path('m3 21 7-7'), path('M4 14h6v6')],
  /** download */ exportImage: [path('M12 15V3'), path('M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4'), path('m7 10 5 5 5-5')],
  /** lock-open */ interactive: [rect('3', '11', '18', '11', '2'), path('M7 11V7a5 5 0 0 1 9.9-1')],
  /** lock */ nonInteractive: [rect('3', '11', '18', '11', '2'), path('M7 11V7a5 5 0 0 1 10 0v4')],
  /** pause */ pauseMotion: [rect('14', '3', '5', '18', '1'), rect('5', '3', '5', '18', '1')],
  /** play */ resumeMotion: [path('M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z')],
  /** chevron-down */ groupCollapse: [path('m6 9 6 6 6-6')],
  /** chevron-right */ groupExpand: [path('m9 18 6-6-6-6')],
  /** box */ node: [path('M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z'), path('m3.3 7 8.7 5 8.7-5'), path('M12 22V12')],
} as const satisfies Record<string, readonly Shape[]>;

export type WorkflowDefaultIcon = keyof typeof icons;

/**
 * A decorative outline icon in `currentColor`, hidden from assistive technology: the control keeps its accessible name.
 * `size` is a CSS length; the icon keeps Lucide's stroke, which scales with it.
 */
export function createWorkflowDefaultIcon(doc: Document, name: WorkflowDefaultIcon, size: string): SVGSVGElement {
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [key, value] of Object.entries({ viewBox: '0 0 24 24', width: '16', height: '16', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false' })) svg.setAttribute(key, value);
  svg.dataset.graphkitIcon = name;
  Object.assign(svg.style, { width: size, height: size, flex: 'none', display: 'block' });
  for (const [tag, attributes] of icons[name]) {
    const shape = doc.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attributes)) shape.setAttribute(key, value);
    svg.append(shape);
  }
  return svg;
}
