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
    gl.uniform1f(loc(mesh,'detail'),clamp((5.4-cam.d*.75)/1.7,0,1));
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
  {title:'Three routing planes, four optical lanes',body:'Data leaves local HBM through the GPU and its I/O chiplet. Two vertical hops connect the transmitter, the fiber ribbon and the receiving chiplet.',
   tags:[["CW laser",-14.8,-0.51,0.84,14,17],["TX rings",-3.36,-2.634,0.3,34,89],["RX rings",4.62,-2.634,2.9,76,88]]},
  {title:'One laser feeds four fibers',body:'A 1×4 splitter divides continuous laser light equally. Each input fiber receives up to a quarter of the power, a 6.02 dB ideal split. Data enters at the TX rings.',
   tags:[["CW laser",-14.8,-0.51,0.84,16,80],["1×4 splitter",-13.99,-0.51,0.73,25,11],["Input fibers",-9.577,-1.922,0.419,69,84]]},
  {title:'Writing two bits per symbol',body:'The I/O chiplet drives four TX rings independently. At 100 GBd, PAM4 uses four optical levels to encode two bits per symbol, or 200 Gb/s per lane before overhead.',
   tags:[["UCIe",-3.97,1.033,0.52,20,16],["Driver",-4.97,-1.774,0.38,16,80],["TX ring",-3.36,-0.914,0.3,75,21]]},
  {title:'Nano-mirror couplers and HCVW',body:'Two 45° silicon–air facets turn light between layers. Four air holes help confine the light in the silicon of the hollow-core vertical waveguide (HCVW).',
   tags:[["Upper NMC",-1.3,-3.064,1.6,23,36],["HCVW",-1.3,-3.05,0.95,79,28],["Lower NMC",-1.3,-3.064,0.3,23,65]]},
  {title:'Four parallel data fibers',body:'The first vertical hop feeds a four-fiber ribbon. Each fiber carries one modulated lane to a second stack. Four lanes at 200 Gb/s give 800 Gb/s of raw optical capacity.',
   tags:[["First stack",-1.31,-2.14,1.36,19,18],["200 Gb/s",0,-2.55,1.6,47,86],["Second stack",1.31,-2.14,2.1,80,18]]},
  {title:'From light to current',body:'Each RX ring routes light to a germanium photodetector (PD). A transimpedance amplifier (TIA) converts the photocurrent to a voltage for the receiver.',
   tags:[["TIA",2.43,-0.792,2.98,13,19],["Ge PD",3.196,-1.408,2.97,19,77],["RX ring",4.62,-2.634,2.9,78,87]]},
  {title:'Where the link slows down',body:'A UCIe ×16 interface at 32 GT/s per lane provides 512 Gb/s in one direction. A single interface limits the 800 Gb/s optical path to 64 GB/s before overhead.',
   tags:[["CPU",0,3.067,0.52,17,22],["GPU",3.975,3.067,0.63,70,12],["UCIe ×16",3.975,1.033,0.52,76,83]]},
  {title:'Keep repeated reads local',body:'The GPU reads nearby high-bandwidth memory over a wide electrical bus. Reusing data here reduces traffic on the optical link, leaving it free for transfers between chips.',
   tags:[["GPU",4.12,3.067,0.63,18,21],["HBM stack",5.88,3.067,0.79,80,22],["Local bus",5.335,2.86,0.48,66,87]]}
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
function changeChapter(i){
  if(i===current)return;
  current=i;
  tabs.forEach((tab,j)=>tab.setAttribute('aria-pressed',String(j===i)));
  root.querySelector('.link-title').textContent=chapters[i].title;
  root.querySelector('.link-description').textContent=chapters[i].body;
  root.querySelector('.counter').textContent='0'+(i+1)+' / 08';
  labelLayer.replaceChildren();
  if(i===3){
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
  if(videoMode){if(fallback.readyState>0)tourTime=fallback.currentTime%(chapters.length*6);}
  else if(playing){lightTime+=dt;if(!tween)tourTime=(tourTime+dt)%(chapters.length*6);}
  if(playing||dirty||tween){
    const i=Math.floor(tourTime/6)%chapters.length;
    changeChapter(i);
    let route=manual||(model&&shotAt(tourTime));
    if(tween){
      const q=smooth((now-tween.start)/940);
      route=tween.from.map((v,j)=>(v+(tween.to[j]-v)*q)*(j===3?1+Math.sin(Math.PI*q)*.55:1));
      if(q>=1)tween=null;
    }
    const cam=route&&camera(route);
    if(draw)draw(cam,lightTime);
    const fade=manual||tween||!cam?0:1-smooth((tourTime%6-4.16)/.43);
    labelLayer.style.opacity=fade;
    if(fade)project(cam.matrix,stage.clientWidth);
    root.style.setProperty('--progress',Math.min((tourTime%6)/6,1));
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
  draw=null;videoMode=true;manual=tween=null;
  root.classList.add('film');
  helper.textContent='Select a stage to jump ahead';
  canvas.hidden=true;fallback.hidden=false;fallback.muted=true;
  if(!limited)fallback.preload='metadata';
  fallback.src='photonic-link.mp4?v=xyz8';
  fallback.addEventListener('loadedmetadata',()=>{fallback.currentTime=tourTime;updateVideo();requestRefresh()},{once:true});
  fallback.addEventListener('error',()=>{setPlaying(false);motion.hidden=true;root.classList.add('still');helper.textContent='Select a stage to read the signal path';});
  ready=true;updateVideo();requestRefresh();
}
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();videoPlayer();});
syncButton();changeChapter(0);
function openNmc(){
  if(location.hash!=='#nmc')return;
  setPlaying(false);choose(3);
  requestAnimationFrame(()=>root.scrollIntoView({block:'center',behavior:'instant'}));
}
openNmc();
window.addEventListener('hashchange',openNmc);
if(researchLink){
  researchLink.hidden=false;
  researchLink.addEventListener('click',e=>{
    e.preventDefault();
    setPlaying(false);choose(3);enlarge(true);
  });
}
createRenderer().then(renderer=>{
  if(videoMode)return;
  draw=renderer;ready=true;draw(camera(shotAt(tourTime)),lightTime);
  root.classList.add('interactive');requestRefresh();
}).catch(e=>{console.warn('Using the rendered optical tour.',e);videoPlayer();});
})();
