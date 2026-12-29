/* Shared interactive 3D-perspective network illustration for the homepage and Brain Map page.
   Visual metaphor only: the nodes, links and signal waves are not neuroscience data. */
(()=> {
 const canvas=document.querySelector('[data-brain-map]');
 if(!canvas)return;
 const ctx=canvas.getContext('2d');
 if(!ctx)return;
 const root=canvas.closest('[data-brain-experience]')||document;
 const slider=root.querySelector('[data-brain-distance]');
 const play=root.querySelector('[data-brain-toggle]');
 const signalButton=root.querySelector('[data-brain-signal]');
 const reset=root.querySelector('[data-brain-reset]');
 const status=root.querySelector('[data-brain-status]');
 const reduced=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 let running=!reduced,visible=true,raf=0,yaw=-.38,pitch=.12,drag=null,dragDistance=0,particles=[];
 const randSeed=()=>{let s=73421;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296}};
 const random=randSeed(),nodes=[],edges=[],edgeKeys=new Set();
 const add=(x,y,z,type,side)=>nodes.push({x,y,z,type,side,px:0,py:0,depthScale:1,glow:0,cooldown:0,neighbours:[]});
 const golden=Math.PI*(3-Math.sqrt(5));

 // Orange brain-shaped point cloud: two folded hemispheres plus a small posterior lobe.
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
 for(let i=0;i<54;i++){
  const yy=1-2*(i+.5)/54,rr=Math.sqrt(1-yy*yy),a=i*golden*1.7;
  add(Math.cos(a)*rr*.28,yy*.24-.52,Math.sin(a)*rr*.24-.62,0,0);
 }
 // Blue layered lattice: intentionally abstract, not a second biological brain.
 for(let x=0;x<6;x++)for(let y=0;y<5;y++)for(let z=0;z<5;z++){
  add((x/5-.5)*.78,(y/4-.5)*.9,(z/4-.5)*.82,1,0);
 }

 const d2=(a,b)=>(a.x-b.x)**2+(a.y-b.y)**2+(a.z-b.z)**2;
 const link=(a,b,cross=false)=>{
  if(a===b)return;
  const lo=Math.min(a,b),hi=Math.max(a,b),key=lo+':'+hi;
  if(edgeKeys.has(key))return;
  edgeKeys.add(key);
  edges.push({a:lo,b:hi,cross});
  nodes[lo].neighbours.push({to:hi,cross});
  nodes[hi].neighbours.push({to:lo,cross});
 };

 // Local links inside each orange hemisphere.
 for(let i=0;i<nodes.length;i++){
  const n=nodes[i];if(n.type!==0)continue;
  const near=[];
  for(let j=0;j<nodes.length;j++){
   if(i===j)continue;const m=nodes[j];
   if(m.type!==0||m.side!==n.side)continue;
   near.push([j,d2(n,m)]);
  }
  near.sort((a,b)=>a[1]-b[1]).slice(0,3).forEach(v=>link(i,v[0]));
 }
 // Give the two orange hemispheres a small set of midline bridges.
 const left=nodes.map((n,i)=>({n,i})).filter(v=>v.n.type===0&&v.n.side===-1);
 const right=nodes.map((n,i)=>({n,i})).filter(v=>v.n.type===0&&v.n.side===1);
 for(let band=0;band<14;band++){
  const y=-.52+band*.08;
  const a=left.map(v=>({i:v.i,score:Math.abs(v.n.y-y)+Math.abs(v.n.x)*.25+Math.abs(v.n.z)*.08})).sort((p,q)=>p.score-q.score)[0];
  if(!a)continue;
  const b=right.map(v=>({i:v.i,score:Math.abs(v.n.y-y)+Math.abs(v.n.x)*.25+Math.abs(v.n.z)*.08})).sort((p,q)=>p.score-q.score)[0];
  if(b)link(a.i,b.i);
 }
 // Blue lattice neighbours along the three grid axes.
 const ai=[];
 nodes.forEach((n,i)=>{if(n.type===1)ai.push([n,i])});
 for(const[n,i]of ai){
  const nearest=ai.map(([m,j])=>[j,Math.abs(n.x-m.x)+Math.abs(n.y-m.y)+Math.abs(n.z-m.z)])
    .filter(v=>v[0]!==i).sort((a,b)=>a[1]-b[1]).slice(0,3);
  nearest.forEach(v=>link(i,v[0]));
 }
 // Reliable cross-network bridges: every second AI node links to its nearest orange node.
 // They are drawn and used for signal propagation only when the connection slider is high.
 for(let k=0;k<ai.length;k+=2){
  const aiIndex=ai[k][1],point=nodes[aiIndex];
  let best=-1,bestDistance=Infinity;
  for(let j=0;j<nodes.length;j++){
   const candidate=nodes[j];if(candidate.type!==0)continue;
   const distance=d2(point,candidate);
   if(distance<bestDistance){bestDistance=distance;best=j;}
  }
  if(best>=0)link(aiIndex,best,true);
 }

 function connection(){return slider?Number(slider.value)/100:0}
 function setStatus(t){if(status)status.textContent=t}
 function hasTransient(){return particles.length>0||nodes.some(n=>n.glow>.025)}
 function shouldAnimate(){return running||hasTransient()}
 function schedule(){if(!raf&&visible&&shouldAnimate())raf=requestAnimationFrame(loop)}
 function size(){
  const r=canvas.getBoundingClientRect(),d=Math.min(window.devicePixelRatio||1,2);
  if(!r.width||!r.height)return;
  const w=Math.round(r.width*d),h=Math.round(r.height*d);
  if(canvas.width!==w||canvas.height!==h) {canvas.width=w;canvas.height=h}
  ctx.setTransform(d,0,0,d,0,0);
 }
 function project(){
  const w=canvas.clientWidth,h=canvas.clientHeight,mix=connection();
  // At 100%, the network centres coincide. Bridge links then span the shared volume.
  const separation=1.36*(1-mix),cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
  const scale=Math.min(w/3.7,h/2.25);
  for(const n of nodes){
   const offset=n.type===0?-separation/2:separation/2;
   const baseX=n.x*.92+offset+(n.type===1?.08:0);
   const baseY=n.y,baseZ=n.z;
   const X=baseX*cy+baseZ*sy,Z=baseZ*cy-baseX*sy,Y=baseY*cp-Z*sp;
   const perspective=3.8/(3.8+Z*.9+baseY*.12);
   n.px=w/2+X*perspective*scale;
   n.py=h/2-Y*perspective*scale;
   n.depthScale=Math.max(.35,perspective);
  }
 }
 function activateNode(index,hops,visited){
  const node=nodes[index];if(!node||visited.has(index))return;
  visited.add(index);
  node.glow=Math.min(1.7,Math.max(node.glow,1.25));
  node.cooldown=12;
  if(hops<=0)return;
  const mix=connection();
  const choices=node.neighbours.filter(edge=>!visited.has(edge.to)&&(!edge.cross||mix>=.6));
  if(!choices.length)return;
  // Two branches make a wave visible without lighting the entire illustration at once.
  for(let count=0;count<2&&choices.length;count++){
   const pick=Math.floor(random()*choices.length),edge=choices.splice(pick,1)[0];
   particles.push({from:index,to:edge.to,progress:0,hops:hops-1,visited});
  }
 }
 function sendSignals(startIndex){
  const human=nodes.map((n,i)=>({n,i})).filter(v=>v.n.type===0);
  const aiNodes=ai.map(v=>v[1]);
  const sources=[];
  if(Number.isInteger(startIndex))sources.push(startIndex);
  else{
   for(let i=0;i<3;i++)sources.push(human[Math.floor(random()*human.length)].i);
   if(connection()>=.6)sources.push(aiNodes[Math.floor(random()*aiNodes.length)]);
  }
  sources.forEach(index=>activateNode(index,5,new Set()));
  setStatus(connection()>=.6
    ?'Signals are travelling across both connected network illustrations. Node glows will fade after each pulse.'
    :'Signals are travelling through the separate networks. Increase connection strength to let signals cross between them.');
  schedule();
 }
 function render(advance){
  const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
  size();ctx.clearRect(0,0,w,h);
  const bg=ctx.createRadialGradient(w*.5,h*.5,4,w*.5,h*.5,Math.max(w,h)*.72);
  bg.addColorStop(0,'rgba(27,75,82,.4)');bg.addColorStop(1,'rgba(4,17,27,0)');
  ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
  if(advance){
   if(running&&!drag)yaw+=.0016;
   for(const n of nodes){
    if(n.cooldown>0)n.cooldown--;
    n.glow*=.94;
    if(n.glow<.012)n.glow=0;
   }
  }
  project();
  const mix=connection(),bridgeAmount=Math.max(0,Math.min(1,(mix-.52)/.48));
  ctx.lineWidth=1;
  for(const e of edges){
   if(e.cross&&bridgeAmount<=0)continue;
   const a=nodes[e.a],b=nodes[e.b];
   if(e.cross){
    ctx.strokeStyle='rgba(214,244,248,'+(.08+bridgeAmount*.34)+')';
   }else{
    ctx.strokeStyle=a.type?'rgba(83,193,224,.19)':'rgba(255,171,103,.19)';
   }
   ctx.beginPath();ctx.moveTo(a.px,a.py);ctx.lineTo(b.px,b.py);ctx.stroke();
  }
  // Move signal particles, activating the receiving node and branching the next pulse.
  const active=[];
  for(const p of particles){
   if(advance)p.progress+=.055;
   const a=nodes[p.from],b=nodes[p.to];
   if(p.progress>=1){activateNode(p.to,p.hops,p.visited);continue;}
   const x=a.px+(b.px-a.px)*p.progress,y=a.py+(b.py-a.py)*p.progress;
   ctx.globalCompositeOperation='lighter';
   ctx.fillStyle=b.type?'#d9faff':'#fff0df';
   ctx.shadowBlur=15;ctx.shadowColor=b.type?'#66dff7':'#ffad69';
   ctx.beginPath();ctx.arc(x,y,2.7,0,Math.PI*2);ctx.fill();
   ctx.shadowBlur=0;active.push(p);
  }
  particles=active;
  ctx.globalCompositeOperation='lighter';
  for(const n of nodes){
   const human=!n.type,base=human?'#ffad69':'#65cde6';
   const radius=(human?2.05:1.7)*n.depthScale;
   if(n.glow>.025){
    const strength=n.glow;
    ctx.globalAlpha=Math.min(.78,strength*.48);
    ctx.shadowBlur=10+strength*24;
    ctx.shadowColor=base;
    ctx.fillStyle=base;
    ctx.beginPath();ctx.arc(n.px,n.py,radius*(2.3+strength*1.7),0,Math.PI*2);ctx.fill();
    ctx.shadowBlur=0;
   }
   ctx.globalAlpha=.56+n.depthScale*.28+Math.min(.25,n.glow*.2);
   ctx.fillStyle=base;
   ctx.beginPath();ctx.arc(n.px,n.py,radius+Math.min(2.2,n.glow*1.4),0,Math.PI*2);ctx.fill();
  }
  ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
  ctx.font='700 9px DM Sans, sans-serif';ctx.letterSpacing='1.4px';
  ctx.fillStyle='rgba(255,190,137,.82)';ctx.fillText('HUMAN NETWORK',12,18);
  ctx.fillStyle='rgba(112,218,239,.88)';ctx.fillText('AI NETWORK',Math.max(12,w-100),18);
 }
 function loop(){
  raf=0;render(true);
  if(visible&&shouldAnimate())schedule();
 }
 function stopFrame(){if(raf){cancelAnimationFrame(raf);raf=0}}
 if(play){
  play.addEventListener('click',()=>{
   running=!running;
   play.textContent=running?'Pause motion':'Play motion';
   play.setAttribute('aria-pressed',String(running));
   setStatus(running?'Network motion is playing.':'Rotation paused. Signal pulses will still complete and fade.');
   if(running)schedule();else if(!hasTransient())stopFrame();
  });
 }
 if(signalButton)signalButton.addEventListener('click',()=>sendSignals());
 if(slider)slider.addEventListener('input',()=>{
  render(false);
  if(connection()>=.99)setStatus('The network centres now overlap, with visible bridge links joining the two illustrations.');
  else if(connection()>=.6)setStatus('Bridge links are visible. Signals can now pass between the two network illustrations.');
  else setStatus('The networks are moving closer. Increase connection strength past 60% to reveal bridge links.');
 });
 if(reset)reset.addEventListener('click',()=>{
  yaw=-.38;pitch=.12;if(slider)slider.value='0';particles=[];
  nodes.forEach(n=>{n.glow=0;n.cooldown=0});
  render(false);setStatus('View reset. The two illustrations are separate.');
 });
 canvas.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY};dragDistance=0;canvas.setPointerCapture(e.pointerId)});
 canvas.addEventListener('pointermove',e=>{
  if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  dragDistance+=Math.abs(dx)+Math.abs(dy);yaw+=dx*.008;
  pitch=Math.max(-.9,Math.min(.9,pitch+dy*.006));drag={x:e.clientX,y:e.clientY};
  if(!running)render(false);
 });
 canvas.addEventListener('pointerup',()=>{
  if(drag&&dragDistance<7){
   // Tap-to-send uses the nearest projected node rather than an unrelated random source.
   const rect=canvas.getBoundingClientRect(),x=(drag.x-rect.left),y=(drag.y-rect.top);
   let best=-1,bestDistance=Infinity;
   for(let i=0;i<nodes.length;i++){
    const dx=nodes[i].px-x,dy=nodes[i].py-y,d=dx*dx+dy*dy;
    if(d<bestDistance){bestDistance=d;best=i;}
   }
   if(best>=0)sendSignals(best);
  }
  drag=null;
 });
 canvas.addEventListener('pointercancel',()=>{drag=null});
 canvas.tabIndex=0;
 canvas.addEventListener('keydown',e=>{
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'||e.key==='ArrowUp'||e.key==='ArrowDown'){
   e.preventDefault();yaw+=(e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0)*.12;
   pitch+=(e.key==='ArrowUp'?-1:e.key==='ArrowDown'?1:0)*.1;
   pitch=Math.max(-.9,Math.min(.9,pitch));render(false);setStatus('Map rotated with keyboard controls.');
  }else if(e.key==='Enter'||e.key===' '){e.preventDefault();sendSignals();}
 });
 if(slider)slider.value='0';
 if('IntersectionObserver'in window){
  const observer=new IntersectionObserver(entries=>{
   visible=entries.some(e=>e.isIntersecting);
   if(visible)schedule();else stopFrame();
  },{threshold:.08});
  observer.observe(canvas);
 }
 if('ResizeObserver'in window)new ResizeObserver(()=>render(false)).observe(canvas);
 else window.addEventListener('resize',()=>render(false));
 render(false);
 if(running)schedule();
 else{
  if(play){play.textContent='Play motion';play.setAttribute('aria-pressed','false')}
  setStatus('Reduced-motion preference detected. Rotation starts only if you choose Play.');
 }
})();