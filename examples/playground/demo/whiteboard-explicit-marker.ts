type Cardinal = 0 | 90 | 180 | 270;

/** Accept only authored angles whose decimal value and SVG representation are exact. */
function certifiedOrientation(marker: SVGMarkerElement): Cardinal | 'auto' | undefined {
  const raw = marker.getAttribute('orient');
  if (marker.orientType.baseVal !== marker.orientType.animVal) return;
  if (raw === 'auto' || raw === 'auto-start-reverse') return 'auto';
  if (marker.orientType.baseVal !== 2) return;
  const match = raw?.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(deg|grad|turn|rad)?$/);
  if (!match) return;
  const number = Number(match[1]); const unit = match[2] ?? 'deg';
  if (!Number.isFinite(number) || Math.fround(number) !== number) return;
  const fraction = (match[1]!.split('.')[1] ?? '').replace(/0+$/, '');
  let degrees: number;
  if (unit === 'turn') {
    if (!['', '25', '5', '75'].includes(fraction) || !Number.isSafeInteger(number * 4)) return;
    degrees = number * 4 * 90;
  } else {
    if (fraction || !Number.isSafeInteger(number)) return;
    if (unit === 'rad') { if (number !== 0) return; degrees = 0; }
    else if (unit === 'grad') { if (number % 100 !== 0) return; degrees = number / 100 * 90; }
    else { if (number % 90 !== 0) return; degrees = number; }
  }
  if (Math.abs(degrees) > 2 ** 24 || marker.orientAngle.baseVal.value !== degrees || marker.orientAngle.animVal.value !== degrees) return;
  return ((degrees % 360 + 360) % 360) as Cardinal;
}

// Certify the exact built-in explicit marker geometry before using the worker's
// ideal geometric hit test. Unknown CSS or marker definitions keep the fallback.
export const explicitMarkerPaint = (path: SVGPathElement, pathStyle: CSSStyleDeclaration): { closed: boolean; size: number; units: 'strokeWidth' | 'userSpaceOnUse'; direction?: Cardinal } | undefined => {
  const reference = path.getAttribute('marker-end')?.match(/^url\(#([A-Za-z0-9_-]+)\)$/);
  if (!reference || pathStyle.markerEnd !== `url("#${reference[1]}")`) return;
  const marker = path.ownerDocument.getElementById(reference[1]!);
  if (!(marker instanceof SVGMarkerElement) || marker.childElementCount !== 1 || marker.getAttribute('viewBox') !== '-10 -10 20 20' || marker.getAttribute('refX') !== '0' || marker.getAttribute('refY') !== '0') return;
  const orientation = certifiedOrientation(marker); if (orientation === undefined) return;
  const widthText = marker.getAttribute('markerWidth'), heightText = marker.getAttribute('markerHeight');
  const width = widthText === null || !widthText.trim() ? NaN : Number(widthText);
  const height = heightText === null || !heightText.trim() ? NaN : Number(heightText);
  const units = marker.getAttribute('markerUnits'); const aspect = marker.getAttribute('preserveAspectRatio');
  if (!Number.isFinite(width) || width < 0 || !Number.isFinite(height) || height < 0 || (units !== 'strokeWidth' && units !== 'userSpaceOnUse') || (aspect !== null && !/^xMidYMid(?:\s+meet)?$/.test(aspect.trim()))) return;
  const shape = marker.firstElementChild;
  if (!(shape instanceof SVGPathElement)) return;
  const d = shape.getAttribute('d');
  const kind = d === 'M -5 -4 L 0 0 L -5 4' ? 'open' : d === 'M -5 -4 L 0 0 L -5 4 L -5 -4' ? 'closed' : undefined;
  if (!kind) return;
  const markerStyle = getComputedStyle(marker), paint = getComputedStyle(shape);
  const plain = (style: CSSStyleDeclaration) => style.display === 'inline' && style.visibility === 'visible' && Number(style.opacity) > 0 && style.clipPath === 'none' && style.clip === 'auto' && style.maskImage === 'none' && style.filter === 'none' && !style.contain.includes('paint') && (style.zoom === '1' || style.zoom === 'normal') && style.transform === 'none' && style.translate === 'none' && style.rotate === 'none' && style.scale === 'none' && style.offsetPath === 'none' && style.perspective === 'none' && style.animationName === 'none';
  const opaqueRgb = (value: string) => /^rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\)$/.test(value);
  if (!plain(markerStyle) || !plain(paint) || !['hidden','clip'].includes(markerStyle.overflowX) || !['hidden','clip'].includes(markerStyle.overflowY) || paint.d !== `path("${d}")` || !opaqueRgb(paint.stroke) || Number(paint.strokeOpacity) <= 0 || paint.strokeWidth !== '1px' || paint.strokeDasharray !== 'none' || paint.strokeLinecap !== 'round' || paint.strokeLinejoin !== 'round' || paint.vectorEffect !== 'none') return;
  if (kind === 'open' ? paint.fill !== 'none' : !opaqueRgb(paint.fill) || Number(paint.fillOpacity) <= 0) return;
  return { closed: kind === 'closed', size: Math.min(width,height), units, ...(orientation === 'auto' ? {} : { direction: orientation }) };
};
