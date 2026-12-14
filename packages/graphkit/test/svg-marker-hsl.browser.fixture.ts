import { createSvgMarkerSceneFactory, validateStaticMarkerSvg } from '../src/svg-marker-scene.js';
const result = document.querySelector<HTMLElement>('#result')!;
void (async () => {
  const xml = '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"><defs><linearGradient id="g"><stop offset="0" stop-color="hsl(0, 100%, 50%)"/><stop offset="1" stop-color="hsla(240, 100%, 50%, .5)"/></linearGradient></defs><rect x="1" y="1" width="10" height="10" fill="url(#g)" stroke="hsl(120, 100%, 30%)"/></svg>';
  const data = `data:image/svg+xml;base64,${btoa(xml)}`;
  const { width, height } = validateStaticMarkerSvg(document, data);
  const scene = '<foreignObject xmlns="http://www.w3.org/2000/svg"><div xmlns="http://www.w3.org/1999/xhtml" data-workflow-svg-marker="1" style="list-style-image:none"/></foreignObject>';
  const output = await createSvgMarkerSceneFactory(document, scene, [{ token: '1', data, width, height }])({ pixelWidth: 24, pixelHeight: 24, scaleX: 2, scaleY: 2 });
  const rendered = typeof output === 'string' ? output : output.svg;
  const png = /data:image\/png;base64,[a-z0-9+/=]+/i.exec(rendered)?.[0]; if (!png) throw Error('Marker PNG missing');
  const load = async (src: string) => { const img = new Image(); img.src = src; await img.decode(); return img; };
  const original = await load(data); const converted = await load(png); const canvas = document.createElement('canvas'); canvas.width = canvas.height = 24; const ctx = canvas.getContext('2d')!;
  ctx.drawImage(original, 0, 0, 24, 24); const before = ctx.getImageData(0, 0, 24, 24).data; ctx.clearRect(0, 0, 24, 24); ctx.drawImage(converted, 0, 0); const after = ctx.getImageData(0, 0, 24, 24).data;
  let different = 0; for (let i = 0; i < before.length; i += 4) if (before[i] !== after[i] || before[i+1] !== after[i+1] || before[i+2] !== after[i+2] || before[i+3] !== after[i+3]) different++;
  result.textContent = JSON.stringify({ different });
})().catch(error => { result.textContent = `error ${error.stack ?? error}`; });
