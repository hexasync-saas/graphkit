const scene=document.querySelector<HTMLElement>('#scene')!;
const a=document.createElement('div'),b=document.createElement('div');a.id='a';b.id='b';
for(const item of [a,b])Object.assign(item.style,{position:'absolute',left:'0',top:'0',width:'100px',height:'60px',pointerEvents:'none'});
const button=document.createElement('button');button.id='drag';button.textContent='Drag';Object.assign(button.style,{position:'absolute',left:'0',top:'0',width:'100px',height:'60px',pointerEvents:'auto'});
let moves=0,lost=0;button.addEventListener('pointerdown',event=>button.setPointerCapture(event.pointerId));button.addEventListener('pointermove',()=>moves++);button.addEventListener('lostpointercapture',()=>lost++);
a.append(button);scene.append(a,b);Object.assign(window,{atomicMoveProbe:{a,b,button,getCounts:()=>({moves,lost})}});
