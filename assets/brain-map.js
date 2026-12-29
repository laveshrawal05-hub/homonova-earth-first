
/* Shared 3D-perspective network illustration for homepage and Brain Map page. */
(()=> {
 const canvas=document.querySelector('[data-brain-map]');
 if(!canvas)return;
 const ctx=canvas.getContext('2d');
 if(!ctx)return;
 const root=canvas.closest('[data-brain-experience]')||document;
 const slider=root.querySelector('[data-brain-distance]');
 const play=root.querySelector('[data-brain-toggle]');
 const reset=root.querySelector('[data-brain-reset]');
 const status=root.querySelector('[data-brain-status]');
 const reduced=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 let running=!reduced,visible=true,raf=0,yaw=-.38,pitch=.12,drag=null,dragDistance=0,particles=[];
 const randSeed=()=>{let s=73421;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296}};
 const random=randSeed(),nodes=[],edges=[];
 const add=(x,y,z,type,side)=>nodes.push({x,y,z,type,side,px:0,py:0,pz:0,power:0});
 const golden=Math.PI*(3-Math.sqrt(5));
 // Two folded, paired cerebral hemispheres. These are illustrative coordinates, not anatomical data.
 for(const side of [-1,1]){
  for(let i=0;i<190;i++){
   const yy=1-2*(i+.5)/190,rr=Math.sqrt(1-yy*yy),a=i*golden*1.13;
   const nx=Math.cos(a)*rr,nz=Math.sin(a)*rr;
   const fold=1+.045*Math.sin(a*5+yy*9)+.025*Math.cos(a*11-yy*7);
   const x=side*(.075+Math.abs(nx)*.64)*fold;
   const y=yy*.58*fold;
   const z=nz*.77*fold+.035*Math.sin(a*3)*rr;
   add(x,y,z,0,side);
  }
 }
 // A small posterior lobe makes the overall silhouette more brain-like.
 for(let i=0;i<54;i++){
  const yy=1-2*(i+.5)/54,rr=Math.sqrt(1-yy*yy),a=i*golden*1.7;
  add(Math.cos(a)*rr*.28,yy*.24-.52,Math.sin(a)*rr*.24-.62,0,0);
 }
 // Blue lattice: a distinct abstract computational network.
 for(let x=0;x<6;x++)for(let y=0;y<5;y++)for(let z=0;z<5;z++){
  add((x/5-.5)*.78,(y/4-.5)*.9,(z/4-.5)*.82,1,0);
 }
 const d2=(a,b)=>(a.x-b.x)**2+(a.y-b.y)**2+(a.z-b.z)**2;
 const link=(a,b,cross=false)=>edges.push({a,b,cross});
 // Nearest-neighbour links within each orange hemisphere.
 for(let i=0;i<nodes.length;i++){
  const n=nodes[i];if(n.type!==0)continue;
  const near=[];
  for(let j=0;j<nodes.length;j++){
   if(i===j)continue;const m=nodes[j];
   if(m.type!==0||m.side!==n.side)continue;
   near.push([j,d2(n,m)]);
  }
  near.sort((a,b)=>a[1]-b[1]).slice(0,3).forEach(v=>{if(i<v[0])link(i,v[0])});
 }
 // Connect the AI lattice along its three axes.
 const ai=[];
 nodes.forEach((n,i)=>{if(n.type===1)ai.push([n,i])});
 for(const[n,i]of ai){
  const nearest=ai.map(([m,j])=>[j,Math.abs(n.x-m.x)+Math.abs(n.y-m.y)+Math.abs(n.z-m.z)])
    .filter(v=>v[0]!==i).sort((a,b)=>a[1]-b[1]).slice(0,3);
  nearest.forEach(v=>{if(i<v[0])link(i,v[0])});
 }
 const cross=[];
 for(let k=0;k<38;k++){
  const a=35+k*9%nodes.length,b=nodes.length-1-(k*13%150);
  if(nodes[a]&&nodes[b]&&nodes[a].type!==nodes[b].type)cross.push({a,b,cross:true});
 }
 const allEdges=edges.concat(cross);
 function setStatus(t){if(status)status.textContent=t}
 function size(){
  const r=canvas.getBoundingClientRect(),d=Math.min(window.devicePixelRatio||1,2);
  if(!r.width||!r.height)return;
  const w=Math.round(r.width*d),h=Math.round(r.height*d);
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  ctx.setTransform(d,0,0,d,0,0);
 }
 function project(){
  const w=canvas.clientWidth,h=canvas.clientHeight,connection=slider?Number(slider.value)/100:.25;
  const gap=1.2-connection*.92,cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
  const scale=Math.min(w/3.7,h/2.25);
  for(const n of nodes){
   const offset=n.type===0?-gap/2:gap/2;
   const baseX=n.x*.92+offset+(n.type===1?.08:0);
   const baseY=n.y,baseZ=n.z;
   const X=baseX*cy+baseZ*sy,Z=baseZ*cy-baseX*sy,Y=baseY*cp-Z*sp;
   const p=3.8/(3.8+Z*.9+baseY*.12);
   n.px=w/2+X*p*scale;n.py=h/2-Y*p*scale;n.pz=Z;n.power=Math.max(.35,p);
  }
 }
 function render(advance){
  const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
  size();ctx.clearRect(0,0,w,h);
  const bg=ctx.createRadialGradient(w*.5,h*.5,4,w*.5,h*.5,Math.max(w,h)*.72);
  bg.addColorStop(0,'rgba(27,75,82,.4)');bg.addColorStop(1,'rgba(4,17,27,0)');
  ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
  if(advance&&running&&visible){if(!drag)yaw+=.0016;if(random()<.028)sendSignal()}
  project();
  ctx.lineWidth=1;
  for(const e of allEdges){
   if(e.cross&&(!slider||Number(slider.value)<68))continue;
   const a=nodes[e.a],b=nodes[e.b],alpha=e.cross?.22:.15;
   ctx.strokeStyle=e.cross?'rgba(212,240,237,'+alpha+')':(a.type?'rgba(83,193,224,.19)':'rgba(255,171,103,.19)');
   ctx.beginPath();ctx.moveTo(a.px,a.py);ctx.lineTo(b.px,b.py);ctx.stroke();
  }
  for(const n of nodes){
   if(advance)n.power=Math.max(.35,n.power);
   const r=(n.type?1.7:2.05)*n.power+(n.power>1?1:0);
   ctx.globalAlpha=.52+n.power*.33;
   ctx.fillStyle=n.type?'#65cde6':'#ffad69';
   ctx.beginPath();ctx.arc(n.px,n.py,r,0,Math.PI*2);ctx.fill();
   ctx.globalAlpha=.12;
   ctx.beginPath();ctx.arc(n.px,n.py,r*3.4,0,Math.PI*2);ctx.fill();
  }
  ctx.globalAlpha=1;
  const old=particles;particles=[];
  for(const p of old){
   if(advance)p.t+=.045;
   if(p.t>=1)continue;
   const a=nodes[p.a],b=nodes[p.b],x=a.px+(b.px-a.px)*p.t,y=a.py+(b.py-a.py)*p.t;
   ctx.fillStyle='#f5f7e8';ctx.shadowBlur=12;ctx.shadowColor='#e1f9e9';
   ctx.beginPath();ctx.arc(x,y,2.4,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;particles.push(p);
  }
  ctx.font='700 9px DM Sans, sans-serif';ctx.letterSpacing='1.4px';
  ctx.fillStyle='rgba(255,190,137,.82)';ctx.fillText('HUMAN NETWORK',12,18);
  ctx.fillStyle='rgba(112,218,239,.88)';ctx.fillText('AI NETWORK',Math.max(12,w-100),18);
 }
 function sendSignal(){
  const source=nodes[Math.floor(random()*nodes.length)];
  if(!source)return;
  const sourceIndex=nodes.indexOf(source),candidate=allEdges.filter(e=>(e.a===sourceIndex||e.b===sourceIndex)&&(!e.cross||!slider||Number(slider.value)>65));
  const pick=candidate[Math.floor(random()*candidate.length)];
  if(pick)particles.push({a:pick.a,b:pick.b,t:0});
  source.power=1.8;
 }
 function loop(){render(true);if(running&&visible)raf=requestAnimationFrame(loop)}
 function start(){if(running&&visible&&!raf)raf=requestAnimationFrame(loop);if(play){play.textContent=running?'Pause motion':'Play motion';play.setAttribute('aria-pressed',String(running))}}
 function stop(){if(raf)cancelAnimationFrame(raf);raf=0;render(false);if(play){play.textContent='Play motion';play.setAttribute('aria-pressed','false')}}
 if(play)play.addEventListener('click',()=>{running=!running;if(running)start();else stop();setStatus(running?'Network motion is playing.':'Motion paused. You can still rotate the map and change separation.')});
 if(slider)slider.addEventListener('input',()=>{render(false);setStatus(Number(slider.value)>68?'The two networks are close enough to show optional links.':'The networks remain visually distinct; this is a conceptual control, not a real integration process.')});
 if(reset)reset.addEventListener('click',()=>{yaw=-.38;pitch=.12;if(slider)slider.value='25';particles=[];render(false);setStatus('View reset.')});
 canvas.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY};dragDistance=0;canvas.setPointerCapture(e.pointerId)});
 canvas.addEventListener('pointermove',e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;dragDistance+=Math.abs(dx)+Math.abs(dy);yaw+=dx*.008;pitch=Math.max(-.9,Math.min(.9,pitch+dy*.006));drag={x:e.clientX,y:e.clientY};if(!running)render(false)});
 canvas.addEventListener('pointerup',()=>{if(drag&&dragDistance<7){sendSignal();if(!running)render(false);setStatus('Signal sent through the illustrated network. This is an animation, not real brain activity.')}drag=null});
 canvas.addEventListener('pointercancel',()=>{drag=null});
 canvas.tabIndex=0;
 canvas.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'||e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();yaw+=(e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0)*.12;pitch+=(e.key==='ArrowUp'?-1:e.key==='ArrowDown'?1:0)*.1;pitch=Math.max(-.9,Math.min(.9,pitch));if(!running)render(false);setStatus('Map rotated with keyboard controls.')}else if(e.key==='Enter'||e.key===' '){e.preventDefault();sendSignal();if(!running)render(false);setStatus('Signal sent through the illustrated network.')}});
 if(slider)slider.value='25';
 if('IntersectionObserver'in window){const observer=new IntersectionObserver(entries=>{visible=entries.some(e=>e.isIntersecting);if(visible&&running)start();else stop()},{threshold:.08});observer.observe(canvas)}
 if('ResizeObserver'in window)new ResizeObserver(()=>render(false)).observe(canvas);else window.addEventListener('resize',()=>render(false));
 render(false);if(running)start();else{if(play){play.textContent='Play motion';play.setAttribute('aria-pressed','false')}setStatus('Reduced-motion preference detected. Motion starts only if you choose Play.')}
})();
