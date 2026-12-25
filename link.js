// The renderer takes the packed Blender meshes and the same two-pass shaders used for the movie.
(() => {
'use strict';
const root = document.querySelector('#link');
const canvas = root.querySelector('canvas');
const fallback = root.querySelector('video');
const stage = root.querySelector('.stage');
const labelLayer = root.querySelector('.annotations');
const tabs = [...root.querySelectorAll('[data-step]')];
const motion = root.querySelector('[data-play]');
const expand = root.querySelector('[data-expand]');
const helper = root.querySelector('.viewer-hint');
const model = window.linkModel;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const limited = navigator.connection?.saveData;
const researchLink = document.querySelector("[data-mirrors]");
let returnTo = expand;
const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
const smooth = t => (t=clamp(t,0,1),t*t*(3-2*t));
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot = (a,b) => a.reduce((s,v,i)=>s+v*b[i],0);
const unit = a => a.map(v=>v/Math.hypot(...a));
const row = (v,d) => [...v,d];
const multiply = (a,b) => a.map(r=>r.map((_,j)=>dot(r,b.map(x=>x[j]))));
function look(at,direction){
  const z=unit(direction),x=unit(cross([0,0,1],z)),y=cross(z,x);
  return [row(x,-dot(x,at)),row(y,-dot(y,at)),row(z,-dot(z,at)),[0,0,0,1]];
}
function camera(params){
  const [x,y,z,width,a,b]=params;
  const az=a*Math.PI/180,el=b*Math.PI/180,f=48/18,d=width*f/2;
  const direction=[Math.cos(el)*Math.sin(az),-Math.cos(el)*Math.cos(az),Math.sin(el)].map(v=>v*d);
  const eye=direction.map((v,i)=>v+[x,y,z][i]);
  const n=.25,t=120;
  const matrix=multiply([[f,0,0,0],[0,f*16/9,0,0],[0,0,-(t+n)/(t-n),-2*t*n/(t-n)],[0,0,-1,0]],look(eye,direction));
  return {eye,d,matrix};
}
async function createRenderer(){
  if (!model || !window.DecompressionStream) throw Error('No mesh decoder');
  const gl=canvas.getContext('webgl2',{antialias:false,alpha:false,powerPreference:'low-power'});
  if (!gl) throw Error('No WebGL 2');
  const bytes=Uint8Array.from(atob(model.mesh),c=>c.charCodeAt(0));
  const raw=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const [vertices,count]=new Uint32Array(raw,0,2);
  const opaque=model.opaque;
  if(!opaque || opaque>=count)throw Error('Missing silicon layer boundaries');
  const shader=(name,type)=>{
    const s=gl.createShader(type);
    gl.shaderSource(s,'#version 300 es\nprecision highp float;\nprecision highp int;\n'+model.shaders[name]);
    gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
    return s;
  };
  const program=(v,f)=>{
    const p=gl.createProgram();
    gl.attachShader(p,shader(v,gl.VERTEX_SHADER));gl.attachShader(p,shader(f,gl.FRAGMENT_SHADER));
    gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
    return p;
  };
  const mesh=program('model','shade'),shadow=program('depth','empty'),output=program('quad','post');
  const loc=(p,k)=>gl.getUniformLocation(p,k);
  const matrix=(p,k,m)=>gl.uniformMatrix4fv(loc(p,k),false,m[0].flatMap((_,i)=>m.map(row=>row[i])));
  const texture=(depth,side=0)=>{
    const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
    const filter=depth&&!side ? gl.NEAREST : gl.LINEAR;
    for(const a of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,a,filter);
    for(const a of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,a,gl.CLAMP_TO_EDGE);
    if(side)gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);
    return t;
  };
  const allocate=(t,w,h,depth)=>{
    gl.bindTexture(gl.TEXTURE_2D,t);
    gl.texImage2D(gl.TEXTURE_2D,0,depth?gl.DEPTH_COMPONENT24:gl.RGBA8,w,h,0,depth?gl.DEPTH_COMPONENT:gl.RGBA,depth?gl.UNSIGNED_INT:gl.UNSIGNED_BYTE,null);
  };
  const target=(color,depth)=>{
    const fb=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
    if (color)gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,color,0);
    else {gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);}
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,depth,0);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Incomplete render target');
    return fb;
  };
  const vao=gl.createVertexArray();gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,new Uint8Array(raw,8,vertices*12),gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint32Array(raw,8+vertices*12,count),gl.STATIC_DRAW);
  for(const [index,size,type,at] of [[0,3,gl.SHORT,0],[1,3,gl.BYTE,6],[2,1,gl.UNSIGNED_BYTE,9]]){
    gl.enableVertexAttribArray(index);gl.vertexAttribPointer(index,size,type,false,12,at);
  }
  const sun=multiply([[1/16,0,0,0],[0,1/15,0,0],[0,0,-1/28,0],[0,0,0,1]],look([0,0,0],[-18.9,-11.1,29.4]));
  const sm=texture(true,2048);allocate(sm,2048,2048,true);
  target(null,sm);gl.viewport(0,0,2048,2048);gl.enable(gl.DEPTH_TEST);gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.useProgram(shadow);matrix(shadow,'sun',sun);gl.drawElements(gl.TRIANGLES,opaque,gl.UNSIGNED_INT,0);
  gl.useProgram(mesh);matrix(mesh,'sun',sun);gl.uniform1i(loc(mesh,'sm'),2);
  const palette=new Float32Array(3*Object.keys(model.palette).length);
  Object.values(model.palette).forEach((c,i)=>palette.set(c.match(/../g).map(v=>parseInt(v,16)/255),i*3));
  gl.uniform3fv(loc(mesh,'colors[0]'),palette);
  gl.useProgram(output);
  gl.uniform1i(loc(output,'frameTex'),0);gl.uniform1i(loc(output,'depthTex'),1);gl.uniform1f(loc(output,'nearZ'),.25);
  const depth=texture(true),color=texture(false);
  const bind=(slot,t)=>{gl.activeTexture(gl.TEXTURE0+slot);gl.bindTexture(gl.TEXTURE_2D,t)};
  let fb,w,h;
  return (cam,time)=>{
    const width=16*Math.round(clamp(stage.clientWidth*Math.max(1.4,devicePixelRatio),640,1680)/16);
    if(w!==width){
      w=canvas.width=width;h=canvas.height=w*9/16;
      gl.activeTexture(gl.TEXTURE0);allocate(color,w,h,false);allocate(depth,w,h,true);
      if(fb)gl.deleteFramebuffer(fb);
      fb=target(color,depth);gl.viewport(0,0,w,h);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.enable(gl.DEPTH_TEST);gl.clearColor(.011,.02,.03,1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);gl.useProgram(mesh);gl.bindVertexArray(vao);
    bind(2,sm);matrix(mesh,'vp',cam.matrix);gl.uniform3fv(loc(mesh,'eye'),cam.eye);gl.uniform1f(loc(mesh,'time'),time);
    gl.uniform1f(loc(mesh,'detail'),clamp((5.98-cam.d*.75)/1.3,0,1));
    gl.drawElements(gl.TRIANGLES,opaque,gl.UNSIGNED_INT,0);
    // The centerlines and electronics write depth. The silicon and air boundaries show through.
    gl.enable(gl.BLEND);gl.depthMask(false);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    gl.drawElements(gl.TRIANGLES,count-opaque,gl.UNSIGNED_INT,4*opaque);
    gl.disable(gl.BLEND);gl.depthMask(true);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.disable(gl.DEPTH_TEST);gl.bindVertexArray(null);
    gl.useProgram(output);bind(0,color);bind(1,depth);gl.uniform2f(loc(output,'size'),w,h);gl.uniform1f(loc(output,'focal'),cam.d);
    gl.drawArrays(gl.TRIANGLES,0,3);
  };
}


// Each label starts at a physical point, followed by the screen position of the label.
const chapters=[
  {title:'A 64-byte transfer between GPUs',body:'The CPU coordinates the work. A GPU reads 64 bytes from its own HBM and sends them to the other GPU through the optical engines below.',
   tags:[["CPU",0,2.85,4.92,50,13],["On-chip laser",-11.15,-1.71,2.53,16,27],["Fiber array",0,-2.55,0.6,54,90]]},
  {title:'Start in local memory',body:'The GPU reads a 64-byte block over a wide electrical bus. A single HBM3E stack can exceed 1.2 TB/s. Keeping repeated reads local saves link bandwidth.',
   tags:[["HBM",-7.48,2.85,5.17,13,19],["Local bus",-6.94,2.714,4.89,25,86],["GPU",-5.575,2.85,5.01,82,19]]},
  {title:'Down to the optical engine',body:'A UCIe ×16 port at 32 GT/s per lane has a one-way raw limit of 512 Gb/s. The electronic die (EIC) distributes those bits to four drivers on the TX side.',
   tags:[["UCIe ×16",-5.575,0.816,4.9,22,17],["TX EIC",-5.575,-0.13,3.18,80,43],["Copper bonds",-5.78,0.14,2.66,20,75]]},
  {title:'One laser on the photonic die',body:'A bonded III–V laser supplies continuous light. A 1×4 silicon splitter divides the optical power among four waveguides. Each branch gets 25% before excess loss.',
   tags:[["III–V laser",-11.15,-1.71,2.53,17,79],["1×4 splitter",-10.2,-1.71,2.28,35,18],["Silicon guide",-8.66,-2.14,2.28,73,81]]},
  {title:'Four rings write the data',body:'Each driver tunes a TX microring. Four optical levels carry two bits per symbol. At 100 GBd PAM4, each lane has a raw capacity of 200 Gb/s.',
   tags:[["Driver",-6.57,-1.774,2.35,15,76],["TX ring",-4.96,-0.914,2.28,79,29],["Modulated light",-4.08,-2.14,2.28,81,90]]},
  {title:'Nano-mirror couplers and HCVW',body:'Two 45° silicon–air facets turn light down to the fiber plane. Four air holes help confine the light in the silicon of the hollow-core vertical waveguide (HCVW).',
   tags:[["Upper NMC",-2.91,-3.053,2.28,22,36],["HCVW",-2.91,-3.05,1.44,79,28],["Lower NMC",-2.91,-3.053,0.6,22,65]]},
  {title:'16 bytes per fiber',body:'Four 200 Gb/s fibers offer 800 Gb/s raw. With one 512 Gb/s UCIe port, an even split feeds 128 Gb/s of data to each fiber before overhead.',
   tags:[["TX coupler",-2.55,-1.69,0.6,18,17],["200 Gb/s max",0,-2.55,0.6,49,87],["RX coupler",2.55,-1.69,0.6,81,17]]},
  {title:'Turning light back into bits',body:'Another NMC pair raises the light to the RX die. Each ring routes light to a germanium photodetector. A transimpedance amplifier converts the current to voltage.',
   tags:[["Ge detector",4.796,-1.408,2.35,20,78],["RX ring",6.22,-2.634,2.28,78,83],["TIA",4.03,-0.792,2.36,13,20]]},
  {title:'The receiving GPU stores 64 bytes',body:'The receiver reassembles the four 16-byte pieces. At 512 Gb/s, serializing 64 bytes takes at least 1 ns. Conversion, propagation and memory access add time.',
   tags:[["RX I/O",5.575,0.816,4.9,57,83],["GPU",5.575,2.85,5.01,58,14],["HBM",7.48,2.85,5.17,87,30]]}
];
function shotAt(time){
  const i=Math.floor(time/6)%chapters.length, local=time%6;
  const start=local<4.33?model.shots[i][0]:model.shots[i][1];
  const end=local<4.33?model.shots[i][1]:model.shots[(i+1)%chapters.length][0];
  const t=smooth(local<4.33?local/4.33:(local-4.33)/1.67);
  return start.map((v,j)=>(v+(end[j]-v)*t)*(local>=4.33&&j===3?1+.235*Math.sin(Math.PI*t):1));
}
let playing=!reduced.matches&&!limited, inView=true, draw=null, tourTime=0, lightTime=.1;
let current=-1,manual=null,tween=null,previous=0,raf=0,dirty=true,ready=false,videoMode=false,expanded=false;
let annotations=[];
const traceButton=root.querySelector('[data-trace]');
const originalNames=tabs.map(tab=>tab.textContent);
const transfer=[["Read 64 bytes from HBM","The sending GPU reads one block over its local memory bus. The host CPU can schedule this transfer without carrying the block."],["Cross the chiplet interface","One UCIe ×16 port at 32 GT/s per lane supplies up to 512 Gb/s in one direction. That is 64 GB/s before protocol overhead."],["Split the block four ways","The electronic die sends 16 bytes to each of four drivers. The on-chip laser provides light separately to every TX ring."],["Modulate and change layers","Each TX ring encodes its 16 bytes. Two nano-mirror couplers and a vertical waveguide deliver that light to the fiber plane."],["Move 16 bytes per fiber","Each fiber supports 200 Gb/s in this example. The 512 Gb/s port feeds an average of 128 Gb/s per fiber with equal loading."],["Receive four optical streams","The light rises to the receiver through the second set of vertical guides. RX rings route it into germanium detectors."],["Recover the electrical signals","Each photodetector generates current. The TIA converts it to a voltage, and receiver logic recovers the bits."],["Reassemble 64 bytes","The four streams converge at the receiving interface. The raw ceiling for the complete path is 512 Gb/s, or 64 GB/s."],["Write the block to HBM","The receiving GPU stores all 64 bytes. At 512 Gb/s this block needs 1 ns of serialization, plus conversion, transport and memory delays."]];
let tracing=false,clock=0;
const routeLayer=document.createElementNS('http://www.w3.org/2000/svg','svg');
routeLayer.classList.add('flow-track');
routeLayer.setAttribute('viewBox','0 0 1280 720');
routeLayer.setAttribute('aria-hidden','true');
const routeValue=document.createElement('span');
routeValue.className='trace-readout';
routeValue.setAttribute('aria-hidden','true');
const rates=['HBM → GPU   ·   64 B','UCIe   ·   512 Gb/s raw','4 drivers   ·   16 B each','PAM4   ·   200 Gb/s line rate','4 fibers   ·   128 Gb/s each on average','4 streams   ·   16 B each','4 detectors   ·   512 bits total','RX → GPU   ·   64 B','GPU → HBM   ·   64 B'];
stage.append(routeLayer,routeValue);
function nodes(tag,attributes){
  const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [k,v] of Object.entries(attributes))n.setAttribute(k,v);
  routeLayer.append(n);return n;
}
const lanes=Array.from({length:4},()=>({
  track:nodes('polyline',{'stroke-width':3,opacity:.45}),
  glow:nodes('polyline',{'stroke-width':12,opacity:.32}),
  line:nodes('polyline',{'stroke-width':4.5}),
  dot:nodes('circle',{r:7,fill:'white','stroke-width':3})
}));
function routeProgress(m,step,t){
  const count=step===0||step===8?1:4;
  const projectPoint=p=>{
    const [x,y,,w]=m.map(row=>dot(row,[...p,1]));
    return [(640+640*x/w).toFixed(1),(360-360*y/w).toFixed(1)];
  };
  for(let j=0;j<4;j++){
    const {track,glow,line,dot:marker}=lanes[j];
    for(const el of [track,glow,line,marker])el.style.display=j<count?'':'none';
    if(j>=count)continue;
    const points=model.routes[j][step],color=step>=3&&step<=5?'#54eaff':'#ffba45';
    const ix=Math.min(47,Math.floor(t*48)),u=t*48-ix;
    const head=projectPoint(points[ix].map((v,k)=>v+(points[ix+1][k]-v)*u));
    const projected=points.map(projectPoint);
    const tail=projected.slice(Math.max(0,ix-15),ix+1).concat([head]).join(' ');
    for(const el of [track,glow,line,marker])el.setAttribute('stroke',color);
    track.setAttribute('points',projected.join(' '));
    line.setAttribute('points',tail);glow.setAttribute('points',tail);
    marker.setAttribute('cx',head[0]);marker.setAttribute('cy',head[1]);
  }
}
function traceMode(on){
  tracing=on; clock=0;manual=tween=null;tourTime=on?1.6:0;
  traceButton.setAttribute('aria-pressed',String(on));
  traceButton.textContent=on?'Back to tour':'Follow 64 B';
  root.classList.toggle('trace-mode',on);
  if(!on)for(const row of lanes)for(const el of Object.values(row))el.style.display='none';
  tabs.forEach((button,j)=>{
    button.textContent=on?'0'+(j+1):originalNames[j];
    button.setAttribute('aria-label',on?transfer[j][0]:originalNames[j]);
    button.title=on?transfer[j][0]:'';
  });
  current=-1;
  changeChapter(0);requestRefresh();
}
traceButton.addEventListener('click',()=>{
  traceMode(!tracing);
  setPlaying(tracing||(!reduced.matches&&!limited));
});

function changeChapter(i){
  if(i===current)return;
  current=i;
  tabs.forEach((tab,j)=>tab.setAttribute('aria-pressed',String(j===i)));
  root.querySelector('.link-title').textContent=tracing?transfer[i][0]:chapters[i].title;
  root.querySelector('.link-description').textContent=tracing?transfer[i][1]:chapters[i].body;
  root.querySelector('.counter').textContent='0'+(i+1)+' / 09';
  labelLayer.replaceChildren();
  if(tracing){
    routeValue.textContent=rates[i];
    routeValue.classList.toggle('light-path',i>=3&&i<=5);
    annotations=[];return;
  }
  if(i===5){
    const section=document.createElement('div');
    section.className='via-view';
    section.innerHTML=`<svg viewBox="-64 -64 128 128" fill="none">
      <defs><radialGradient id="coreLight"><stop stop-color="white"/><stop offset=".36" stop-color="#2ff2ff"/><stop offset="1" stop-color="#2074ff"/></radialGradient></defs>
      <rect x="-32" y="-32" width="64" height="64" fill="url(#coreLight)"/>
      <g fill="#061927" stroke="#8ccbdc" stroke-width="1.4">
        <circle cx="-32" cy="-32" r="27.8"/><circle cx="32" cy="-32" r="27.8"/>
        <circle cx="-32" cy="32" r="27.8"/><circle cx="32" cy="32" r="27.8"/>
      </g>
      <circle r="4.6" fill="white"/>
    </svg><span>Top view</span>`;
    labelLayer.append(section);
  }
  annotations=chapters[i].tags.map(([name,x,y,z,u,v])=>{
    const el=document.createElement('div');el.className='callout';el.textContent=name;
    el.style.left=u+'%';el.style.top=v+'%';
    const ray=document.createElement('i');ray.className='ray';
    labelLayer.append(ray,el);
    return {ray,pos:[x,y,z,1],u,v};
  });
}
function project(m,width){
  for(const {ray,pos,u,v} of annotations){
    const [x,y,,w]=m.map(row=>dot(row,pos));
    const a=x/w*.5+.5,b=.5-y/w*.5;
    const dx=(u/100-a)*width,dy=(v/100-b)*width*9/16;
    ray.style.cssText='left:'+a*100+'%;top:'+b*100+'%;width:'+Math.hypot(dx,dy)+'px;transform:rotate('+Math.atan2(dy,dx)+'rad)';
  }
}
function syncButton(){
  motion.setAttribute('aria-label',playing?'Pause animation':'Play animation');
  motion.classList.toggle('paused',!playing);
}
function schedule(){
  if(!raf&&ready&&inView&&!document.hidden)raf=requestAnimationFrame(tick);
}
function requestRefresh(){dirty=true;schedule();}
function updateVideo(){
  if(!videoMode)return;
  if(playing&&inView&&!document.hidden){
    fallback.play().catch(e=>{if(e.name==='NotAllowedError'){playing=false;syncButton();}});
  }else fallback.pause();
}
function setPlaying(on){
  playing=on;previous=0;syncButton();updateVideo();requestRefresh();
}
function choose(i){
  if(tracing){
    clock=i*2+(playing?0:1.1);
    manual=tween=null;changeChapter(i);requestRefresh();return;
  }
  if(draw&&playing&&!reduced.matches){
    tween={start:performance.now(),from:manual||shotAt(tourTime),to:model.shots[i][0]};
  }else tween=null;
  manual=null;tourTime=i*6+(playing?0:1.6);
  if(videoMode){
    if(fallback.readyState===0 && fallback.preload==='none'){
      fallback.preload='auto';fallback.load();
    }
    fallback.currentTime=tourTime;
  }
  changeChapter(i);requestRefresh();
}
function tick(now){
  raf=0;
  if(!inView||document.hidden)return;
  if(!dirty&&previous&&now-previous<31){schedule();return;}
  const dt=previous?Math.min(.12,(now-previous)/1000):0;
  previous=now;
  if(tracing){if(playing){clock=(clock+dt)%18;lightTime+=dt;}}
  else if(videoMode){if(fallback.readyState>0)tourTime=fallback.currentTime%(chapters.length*6);}
  else if(playing){lightTime+=dt;if(!tween)tourTime=(tourTime+dt)%(chapters.length*6);}
  if(playing||dirty||tween){
    const i=tracing?Math.floor(clock/2):Math.floor(tourTime/6)%chapters.length;
    changeChapter(i);
    let route=manual||(model&&shotAt(tourTime));
    if(tween){
      const q=smooth((now-tween.start)/940);
      route=tween.from.map((v,j)=>(v+(tween.to[j]-v)*q)*(j===3?1+Math.sin(Math.PI*q)*.55:1));
      if(q>=1)tween=null;
    }
    const cam=route&&camera(route);
    if(draw)draw(cam,lightTime);
    if(tracing&&cam)routeProgress(cam.matrix,i,(clock%2)/2);
    const fade=manual||tween||!cam?0:1-smooth((tourTime%6-4.16)/.43);
    labelLayer.style.opacity=fade;
    if(fade)project(cam.matrix,stage.clientWidth);
    root.style.setProperty('--progress',tracing?(clock%2)/2:Math.min((tourTime%6)/6,1));
    dirty=false;
  }
  if(playing||tween)schedule();
}
tabs.forEach((tab,i)=>tab.addEventListener('click',()=>choose(i)));
motion.addEventListener('click',()=>{
  if(manual){
    tween=reduced.matches?null:{start:performance.now(),from:manual,to:shotAt(tourTime)};
    manual=null;
  }
  setPlaying(!playing);
});
let drag=null;
canvas.addEventListener('pointerdown',e=>{
  if(!draw||e.button!==0)return;
  drag={x:e.clientX,y:e.clientY,base:manual||shotAt(tourTime)};
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove',e=>{
  if(!drag||!canvas.hasPointerCapture(e.pointerId))return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(Math.hypot(dx,dy)<4&&!manual)return;
  tween=null;manual=drag.base.slice();
  manual[4]=drag.base[4]-dx*150/stage.clientWidth;
  manual[5]=clamp(drag.base[5]+dy*130/stage.clientWidth,7,84);
  setPlaying(false);
});
canvas.addEventListener('lostpointercapture',()=>{drag=null;});
canvas.addEventListener('dblclick',()=>choose(current));
function enlarge(open){
  if(open)returnTo=document.activeElement===researchLink?researchLink:expand;
  expanded=open;
  root.classList.toggle('large',open);
  document.body.classList.toggle('tour-open',open);
  document.querySelectorAll('body>header,.profile,main>section:not(#about),footer,.skip').forEach(e=>e.inert=open);
  expand.setAttribute('aria-label',open?'Close expanded view':'Expand 3D view');
  expand.setAttribute('aria-expanded',String(open));
  if(open){root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');}
  else {root.setAttribute('role','region');root.removeAttribute('aria-modal');}
  (open?expand:returnTo).focus({preventScroll:true});requestRefresh();
}
expand.addEventListener('click',()=>enlarge(!expanded));
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&expanded)enlarge(false);
  if(!expanded&&!root.contains(document.activeElement))return;
  if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
    const i=(current+(e.key==='ArrowRight'?1:chapters.length-1))%chapters.length;
    e.preventDefault();choose(i);tabs[i].focus({preventScroll:true});
  }
});
document.addEventListener('visibilitychange',()=>{previous=0;updateVideo();requestRefresh()});
new IntersectionObserver(([entry])=>{inView=entry.isIntersecting;previous=0;updateVideo();requestRefresh()}).observe(stage);
new ResizeObserver(requestRefresh).observe(stage);
reduced.addEventListener('change',()=>setPlaying(!reduced.matches));
function videoPlayer(){
  if(videoMode)return;
  if(tracing)traceMode(false);
  traceButton.hidden=true;
  draw=null;videoMode=true;manual=tween=null;
  root.classList.add('film');
  helper.textContent='Select a stage to jump ahead';
  canvas.hidden=true;fallback.hidden=false;fallback.muted=true;
  if(!limited)fallback.preload='metadata';
  fallback.src='photonic-link.mp4?v=stack9';
  fallback.addEventListener('loadedmetadata',()=>{fallback.currentTime=tourTime;updateVideo();requestRefresh()},{once:true});
  fallback.addEventListener('error',()=>{setPlaying(false);motion.hidden=true;root.classList.add('still');helper.textContent='Select a stage to read the signal path';});
  ready=true;updateVideo();requestRefresh();
}
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();videoPlayer();});
syncButton();changeChapter(0);
function openNmc(){
  if(location.hash!=='#nmc')return;
  if(tracing)traceMode(false);
  setPlaying(false);choose(5);
  requestAnimationFrame(()=>root.scrollIntoView({block:'center',behavior:'instant'}));
}
openNmc();
window.addEventListener('hashchange',openNmc);
if(researchLink){
  researchLink.hidden=false;
  researchLink.addEventListener('click',e=>{
    e.preventDefault();
    if(tracing)traceMode(false);
  setPlaying(false);choose(5);enlarge(true);
  });
}
createRenderer().then(renderer=>{
  if(videoMode)return;
  draw=renderer;ready=true;draw(camera(shotAt(tourTime)),lightTime);
  root.classList.add('interactive');
  traceButton.hidden=!model.routes;
  function linkTrace(){
    if(location.hash!=='#transfer'||!model.routes)return;
    traceMode(true);setPlaying(!reduced.matches&&!limited);
    requestAnimationFrame(()=>root.scrollIntoView({block:'center',behavior:'instant'}));
  }
  linkTrace();
  window.addEventListener('hashchange',linkTrace);
  requestRefresh();
}).catch(e=>{console.warn('Using the rendered optical tour.',e);videoPlayer();});
})();
