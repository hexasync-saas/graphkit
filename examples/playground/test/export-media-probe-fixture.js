
window.workflowMediaProbe = async () => {
const png = color => { const c=document.createElement('canvas'); c.width=c.height=2; const x=c.getContext('2d'); x.fillStyle=color;x.fillRect(0,0,2,2);return c.toDataURL('image/png') };
const red=png('#ff0000'), blue=png('#0000ff');
async function run(content) { const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><foreignObject width="40" height="40"><div xmlns="http://www.w3.org/1999/xhtml" style="width:40px;height:40px">${content}</div></foreignObject></svg>`; const image=new Image(); image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg); await image.decode();const c=document.createElement('canvas');c.width=c.height=40;const ctx=c.getContext('2d');ctx.drawImage(image,0,0);const pixels=ctx.getImageData(0,0,40,40).data;let redCount=0,blueCount=0;for(let i=0;i<pixels.length;i+=4){if(pixels[i]>240&&pixels[i+1]<15&&pixels[i+2]<15)redCount++;if(pixels[i]<15&&pixels[i+1]<15&&pixels[i+2]>240)blueCount++}return {red:redCount,blue:blueCount} }
const dataBackground=await run(`<div style="width:40px;height:40px;background-image:url('${red}');background-size:cover"></div>`);
const gradient=await run(`<div style="width:40px;height:40px;background-image:linear-gradient(red,red)"></div>`);
const pseudo=await run(`<style>.probe::before {content:'';display:block;width:40px;height:40px;background:red}</style><div class="probe"></div>`);
const iframe=await run(`<iframe style="border:0;width:40px;height:40px" srcdoc="&lt;body style='margin:0;background:red'&gt;"></iframe>`);
const video=await run(`<video style="width:40px;height:40px" poster="${blue}"></video>`);
return {dataBackground,gradient,pseudo,iframe,video};
};
