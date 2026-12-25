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
  return (cam,time,bank=-1)=>{
    const width=16*Math.round(clamp(stage.clientWidth*Math.max(1.4,devicePixelRatio),640,1680)/16);
    if(w!==width){
      w=canvas.width=width;h=canvas.height=w*9/16;
      gl.activeTexture(gl.TEXTURE0);allocate(color,w,h,false);allocate(depth,w,h,true);
      if(fb)gl.deleteFramebuffer(fb);
      fb=target(color,depth);gl.viewport(0,0,w,h);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.enable(gl.DEPTH_TEST);gl.clearColor(.011,.02,.03,1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);gl.useProgram(mesh);gl.bindVertexArray(vao);
    bind(2,sm);matrix(mesh,'vp',cam.matrix);gl.uniform3fv(loc(mesh,'eye'),cam.eye);gl.uniform1f(loc(mesh,'time'),time);gl.uniform1f(loc(mesh,'bank'),bank);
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
const chapters=[{"title":"How 64 bytes travel between GPUs","body":"GPU A reads a block from local memory. Drivers turn bits into optical pulses, four external fibers carry them to package B, and its receiver reconstructs the block.","tags":[["GPU A",-8.395,2.85,5.02,24,13],["GPU B",8.395,2.85,5.02,76,13],["Off-chip · 4 × 200 Gb/s",0,-3.46,0.16,50,89]],"metric":"4 × 16 B   ·   800 Gb/s optical capacity   ·   100 GB/s"},
{"title":"Two electrical paths to the GPU","body":"A CPU can schedule a transfer over the local chip link. The GPU reads 64 B from its own HBM over a wider memory bus. Reusing data here saves trips across the slower optical link.","tags":[["CPU · 450 GB/s",-13.43,2.85,4.94,20,15],["HBM · 4.9 TB/s",-10.3,1.715,5.16,36,85],["GPU",-8.395,2.85,5.02,75,15]],"metric":"GH200 peak   ·   CPU 450 GB/s each way   ·   HBM 4.9 TB/s total"},
{"title":"One port leaves the fibers waiting","body":"The GPU feeds port A over 16 electrical lanes at 32 GT/s. The electronic die splits 512 Gb/s across four drivers. That supplies just 64% of the fiber capacity. Port B is the upgrade.","tags":[["Port A",-9.055,0.816,4.9,18,14],["Port B",-7.735,0.816,4.9,82,17],["TX electronics",-8.395,-0.13,3.18,78,64]],"metric":"UCIe ×16   ·   512 Gb/s one way   ·   128 Gb/s per driver"},
{"title":"Light starts on the chip","body":"A bonded III–V laser supplies continuous light to a silicon waveguide. A 1×4 splitter shares the power between four rings. The laser carries no data yet.","tags":[["Laser · 25.18 mW",-13.97,-1.71,2.53,17,79],["Taper · 20 mW",-13.02,-1.71,2.28,35,17],["4.46 mW each",-11.48,-2.14,2.28,73,81]],"metric":"Example   ·   1 dB taper   ·   6.02 dB split + 0.5 dB excess   ·   4.46 mW per guide"},
{"title":"Four rings write four streams","body":"Each driver changes a microring’s transmission. Four power levels encode two bits per symbol with PAM4. At 100 GBd, each lane supports 200 Gb/s raw. An NRZ lane would need 200 GBd.","tags":[["Driver",-9.39,-1.774,2.35,15,76],["TX ring",-7.78,-0.914,2.28,79,29],["2.23 mW",-6.9,-2.14,2.28,81,90]],"metric":"Example   ·   1 Vpp drive   ·   3 dB average loss   ·   2.23 mW per lane"},
{"title":"Light changes silicon layers","body":"An upper nano-mirror coupler (NMC) turns light into the hollow-core vertical waveguide (HCVW). A second NMC directs it along the lower silicon guide to the chip edge. Four air holes surround the guiding region.","tags":[["Upper NMC",-5.73,-3.053,2.28,22,36],["HCVW",-5.73,-3.05,1.44,79,28],["Lower NMC",-5.73,-3.053,0.6,22,65]],"metric":"0.311 dB per vertical link at 1550 nm (simulated)   ·   2.23 → 2.08 mW example"},
{"title":"Four fibers cross the package gap","body":"At the left facet, a silicon taper couples light into an external fiber. The right taper returns it to silicon. With one port, each fiber averages 128 Gb/s. Two ports at each end can supply the full 200 Gb/s.","tags":[["TX edge",-5.05,-1.69,0.6,20,15],["200 Gb/s each",0,-3.46,0.16,50,87],["RX edge",5.05,-1.69,0.6,80,15]],"metric":"Per lane   ·   1.47 mW launched   ·   1.41 mW received   ·   0.995 mW on chip"},
{"title":"From photons to current to voltage","body":"A second vertical link raises the light to the RX ring. It drops the signal into a germanium photodetector. The transimpedance amplifier (TIA) turns photocurrent into voltage for the decision circuit.","tags":[["Ge · 0.736 mW",7.616,-1.408,2.35,23,78],["RX ring · 1 dB",9.04,-2.634,2.28,78,83],["TIA · 177 mV",6.85,-0.792,2.36,13,20]],"metric":"Per lane example   ·   0.736 mW → 0.589 mA → 177 mV equivalent"},
{"title":"The second GPU writes to memory","body":"Receiver logic restores the four 16-byte streams. They cross the receiving UCIe interface and GPU B writes 64 B into local HBM. The host CPU stays out of this data path.","tags":[["RX ports",8.395,0.816,4.9,32,81],["GPU B",8.395,2.85,5.01,28,14],["HBM",10.3,2.85,5.17,62,15]],"metric":"One port   ·   512 Gb/s = 64 GB/s   ·   1 ns to serialize 64 B"},
{"title":"A second port unlocks the full link","body":"Use two ports at both ends and distribute traffic across them. The electrical ceiling reaches 1,024 Gb/s, so the four fibers now set the limit at 800 Gb/s. That is 56.25% more raw bandwidth.","tags":[["2 × UCIe",-8.395,0.816,4.9,22,15],["2 × UCIe",8.395,0.816,4.9,78,15],["4 × 200 Gb/s",0,-3.46,0.16,50,85]],"metric":"At 1 mm² per endpoint   ·   0.512 → 0.800 Tb/s/mm²   ·   +56.25%"},
{"title":"49 parallel links match the raw rate","metric":"49 × 800 Gb/s = 39.2 Tb/s   ·   196 fibers at 200 Gb/s","body":"Each lit group has four vertical paths at one endpoint. Two NMCs and an HCVW let each lane change layers. Each group still needs four external fibers and two UCIe ports per end. With 90% payload efficiency, reaching 39.2 Tb/s of useful data takes 55 groups.","tags":[]},
{"title":"How much bandwidth fits in a square millimeter?","metric":"39.2 Tb/s ÷ 49 mm² = 0.800 Tb/s/mm²   ·   assumed endpoint area","body":"At 3 µm pitch, 196 vertical paths occupy 0.001764 mm² of ideal grid area. That gives a geometric limit of about 22.2 Pb/s/mm² at 200 Gb/s per path. Lasers, electronics, fan-out and fiber attachment take additional space. Actual density needs a complete layout.","tags":[]},
{"title":"From the laser to one fiber","metric":"25.18 mW → 1.47 mW   ·   12.33 dB to one fiber","body":"A 1 dB input taper delivers 20 mW to the silicon guide. The splitter shares that power four ways, with 0.5 dB excess loss. Follow one branch through the TX ring, both NMCs and the HCVW and the edge taper.","tags":[]},
{"title":"Where the optical power goes","metric":"25.18 mW → 0.736 mW per detector   ·   15.34 dB end to end","body":"This includes 6.02 dB from dividing the light four ways. Summing all four detectors gives 2.94 mW, or 9.32 dB of loss. At 49 links, 49 lasers emit 1.23 W of optical power and 196 detectors receive 144 mW in total. Electrical power depends on laser efficiency and circuit design.","tags":[]}];
const powers=[[["Laser","25.18","Source"],["Si taper","20.00","1 dB"],["1×4 split","4.46","6.52 dB"],["TX ring","2.23","3 dB"],["NMC pair","2.08","0.311 dB"],["TX edge","1.47","1.5 dB"]],[["Fiber","1.41","0.2 dB"],["RX edge","0.995","1.5 dB"],["NMC pair","0.926","0.311 dB"],["RX ring","0.736","1 dB"]]];
const powerPosition=[
  [[-13.97,-1.71,2.42],[-13.21,-1.71,2.28],[-11.7,-.42,2.28],[-7.78,-.054,2.28],[-5.73,-.42,1.44],[-5.05,.03,.60]],
  [[4.45,.03,.6],[5.05,.03,.6],[5.73,-.42,1.44],[9.04,-.054,2.28]]
];
function litGroups(i,t){return i===10?Math.min(49,1+Math.floor(Math.max(0,t-.44)*15)):i===11?49:-1}
const panel=document.createElement('div');
panel.className='array-info';
panel.setAttribute('aria-hidden','true');
stage.append(panel);
let lastMark=-1;
function setupPanel(i){
  lastMark=-1;
  panel.hidden=!!(i<10||tracing||focusPath);
  panel.replaceChildren();
  if(panel.hidden)return;
  if(i===10){
    panel.innerHTML='<div class="bank-values"><span>One endpoint</span><strong></strong><div class="fill"><i></i></div><div>HBM peak <b>39.2 Tb/s</b></div><div>800 Gb/s links <b></b></div><div>200 Gb/s lanes <b></b></div><div>×16 ports <b></b></div></div>';
  }else if(i===11){
    panel.innerHTML='<div class="bank-values areas"><span>Vertical cells only</span><strong>22.2 Pb/s/mm²</strong>14 × 14 at 3 µm pitch<hr><span>Full endpoint</span><strong>0.8 Tb/s/mm²</strong>49 mm² assumed</div><span class="pitch">3 µm</span>';
  }else{
    const rows=powers[i-12];
    const items=rows.map(([label,power,loss])=>'<div><span>'+label+'</span><b>'+power+' mW</b><em>'+loss+'</em></div>');
    panel.innerHTML='<div class="budget-row">'+items.join('')+'</div><span class="power-tip"></span><span class="power-head"></span>';
  }
}
function pin(which,xyz,m){
  const [x,y,,w]=m.map(row=>dot(row,[...xyz,1]));
  which.style.left=(50+50*x/w)+'%';which.style.top=(50-50*y/w)+'%';
}
function refreshPanel(i,t,m){
  if(panel.hidden)return;
  panel.style.opacity=tween||manual?'0':i===10?String(1-smooth((t-4.25)/.5)):'1';
  if(i===10){
    const n=litGroups(i,t);
    if(n===lastMark)return;
    lastMark=n;
    panel.querySelector('strong').textContent=(n*.8).toFixed(1)+' Tb/s';
    panel.querySelector('.fill i').style.width=(100*n/49)+'%';
    const vals=panel.querySelectorAll('b');
    [n,n*4,n*2].forEach((k,j)=>vals[j+1].textContent=k);
  }else if(i===11){
    if(m)pin(panel.querySelector('.pitch'),[-2.298,-3.12,-9.918],m);
  }else{
    const rows=powers[i-12];
    const step=Math.min(rows.length-1,Math.floor(Math.max(0,t-.12)*rows.length/4.35));
    const tip=panel.querySelector('.power-tip');
    const head=panel.querySelector('.power-head');
    if(step!==lastMark){
      lastMark=step;
      const stops=panel.querySelector('.budget-row').children;
      for(let j=0;j<stops.length;j++)stops[j].classList.toggle('reading',j===step);
      const [key,pow]=rows[step];
      head.textContent=(i===12?'TX   ·   ':'RX   ·   ')+key+'   '+pow+' mW';
    }
    tip.hidden=!m||t>4.33;
    if(!tip.hidden)pin(tip,powerPosition[i-12][step],m);
  }
}

function shotAt(time){
  const i=Math.floor(time/6)%chapters.length, local=(time%6)*([9,11].includes(i) ? .722 : 1);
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
const transfer=[["Read 64 bytes from HBM","GPU A reads one block over its local electrical bus. A GH200 with HBM3e provides a reference peak of 4.9 TB/s across its memory stacks."],
["Cross the chiplet interface","The data moves down through copper bonds. One UCIe ×16 port at 32 GT/s per lane can supply 512 Gb/s in one direction, before overhead."],
["Split the block four ways","The electronic die sends 16 B to each driver. With one port, that is 128 Gb/s per driver on average. A separate on-chip laser supplies continuous light."],
["Modulate and change layers","Each ring writes two bits per PAM4 symbol. The NMC pair and vertical waveguide deliver modulated light to the lower silicon guide."],
["Move 16 bytes per external fiber","The four fibers cross between packages. A single port feeds 128 Gb/s per fiber on average. Each fiber could carry 200 Gb/s."],
["Receive four optical streams","The edge tapers couple light back into silicon. A second set of NMCs raises it to four receiver rings and their germanium detectors."],
["Recover the electrical signals","Each detector generates photocurrent. A transimpedance amplifier converts current to voltage. Decision circuits recover the symbols."],
["Reassemble 64 bytes","Four streams converge at the receiving electrical interface. A single port limits the transfer to 512 Gb/s, or 64 GB/s."],
["Store 64 bytes in local HBM","GPU B writes the block into local memory. At 512 Gb/s the block needs 1 ns to serialize. Conversion, transport and memory access add delay."]];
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
const lanes=Array.from({length:6},()=>({
  track:nodes('polyline',{'stroke-width':3,opacity:.45}),
  glow:nodes('polyline',{'stroke-width':12,opacity:.32}),
  line:nodes('polyline',{'stroke-width':4.5}),
  dot:nodes('circle',{r:7,fill:'white','stroke-width':3})
}));
const pathButtons=[...root.querySelectorAll('[data-route]')];
const onStage=document.createElement('span');
onStage.className='path-rate';
onStage.setAttribute('aria-hidden','true');
stage.append(onStage);
const actionRow=root.querySelector('.route-choices');
const upgrade=root.querySelector('[data-upgrade]');
const stageValue=root.querySelector('.stage-value');
let focusPath='', dual=true, routeClock=0;
const gpuRoute=pathButtons[0];
function routeText(){
  if(focusPath==='gpu')return dual?{
    title:'GPU A → GPU B over four fibers',
    metric:'100 kB in 1 µs   ·   800 Gb/s raw   ·   0.64 ns per 64 B',
    body:'Two UCIe ports at each end supply 1,024 Gb/s. The four external fibers set the limit at 800 Gb/s, a 56.25% gain over one port. Each fiber carries 25 kB per microsecond before overhead.',
    tags:chapters[0].tags
  }:{
    title:'One port feeds only 64% of the link',
    metric:'64 kB in 1 µs   ·   512 Gb/s raw   ·   1 ns per 64 B',
    body:'The electrical port limits four 200 Gb/s fibers to an average of 128 Gb/s each. Activate a second port at both ends to use the remaining 288 Gb/s of optical capacity.',
    tags:chapters[0].tags
  };
  if(focusPath==='cpu')return {
    title:'GPU ↔ CPU over the local chip link',
    metric:'450 kB in 1 µs each way   ·   900 GB/s combined',
    body:'The GPU exchanges commands and data with its host CPU over electrical lanes. NVIDIA Grace Hopper reaches 450 GB/s in each direction on NVLink-C2C. The amber paths run beneath the HBM stack and bypass memory.',
    tags:[["CPU",-13.43,2.85,4.94,19,15],["GPU",-8.395,2.85,5.02,73,15],["NVLink-C2C",-11.7,2.87,4.62,34,85]]
  };
  return {
    title:'GPU ↔ HBM over the memory bus',
    metric:'4.9 MB in 1 µs   ·   4.9 TB/s across all stacks',
    body:'The memory controller spreads reads and writes across parallel electrical channels. At the GH200 HBM3e peak, local memory can move 49 times the bytes of the 100 GB/s optical example. Reusing local data reduces remote traffic.',
    tags:[["HBM",-10.30,2.85,5.17,30,15],["GPU",-8.395,2.85,5.02,61,85],["HBM",-6.49,2.85,5.17,85,15]]
  };
}
function focusRoute(name){
  if(tracing)traceMode(false);
  focusPath=name;
  root.classList.toggle('route-mode',!!name);
  for(const el of pathButtons)el.setAttribute('aria-pressed',String(el.dataset.route===name));
  actionRow.hidden=!name;
  upgrade.hidden=name!=='gpu';
  root.querySelector('[data-scale]').hidden=name==='cpu';
  upgrade.setAttribute('aria-pressed',String(dual));
  upgrade.textContent=dual?'Compare one port':'Activate two ports';
  gpuRoute.querySelector('strong').textContent=name==='gpu'&&!dual?'512 Gb/s':'800 Gb/s';
  gpuRoute.querySelector('small').textContent=name==='gpu'&&!dual?'64 GB/s · raw':'100 GB/s · raw';
  routeClock=name==='gpu'?4.5:1.12;
  current=-1;
  if(!name){dual=true;manual=tween=null;updateVideo();return;}
  setPlaying(!reduced.matches&&!limited);
  choose(name==='gpu'?0:1);
  tween=null;
  tourTime=(name==='gpu'?0:6)+1.6;
  if(videoMode)fallback.currentTime=tourTime;
  requestRefresh();
}
root.querySelector('[data-scale]').addEventListener('click',()=>{
  focusRoute('');setPlaying(!reduced.matches&&!limited);
  choose(10);tabs[10].focus({preventScroll:true});
});
function resumeTour(i=0){
  focusRoute('');choose(i);
}
for(const button of pathButtons)button.addEventListener('click',()=>{
  const name=button.dataset.route;
  if(name===focusPath)resumeTour();
  else {dual=true;focusRoute(name);}
});
upgrade.addEventListener('click',()=>{dual=!dual;focusRoute('gpu');});
root.querySelector('[data-return]').addEventListener('click',()=>{resumeTour();tabs[0].focus({preventScroll:true});});
function localTrack(j,mode,reverse){
  const row=mode==='cpu'?(j?2.6:3.10):1.715+(j%3)*1.135;
  const side=j<3?-1:1;
  let a=mode==='cpu'?[-13.43,row,4.96]:[-8.395+side*1.905,row,5.17];
  let b=[-8.395,row,5.03];
  if(reverse)[a,b]=[b,a];
  return Array.from({length:49},(_,i)=>{
    const point=a.map((x,k)=>x+(b[k]-x)*i/48);
    if(mode==='cpu')point[2]=4.62+(point[2]-4.62)*Math.max(0,1-Math.min(i,48-i)/10);
    return point;
  });
}
function routeProgress(m,step,t,mode=''){
  const count=mode==='cpu'?2:mode==='hbm'?6:step===0||step===8?1:4;
  const projectPoint=p=>{
    const [x,y,,w]=m.map(row=>dot(row,[...p,1]));
    return [(640+640*x/w).toFixed(1),(360-360*y/w).toFixed(1)];
  };
  for(let j=0;j<lanes.length;j++){
    const {track,glow,line,dot:marker}=lanes[j];
    for(const el of [track,glow,line,marker])el.style.display=j<count?'':'none';
    if(j>=count)continue;
    let points;
    if(mode==='cpu'||mode==='hbm'){
      points=localTrack(j,mode,mode==='cpu'?j===1:Math.floor(routeClock/2)%2===1);
    }else{
      points=model.routes[j][step];
      if(mode==='gpu'&&dual&&j>=2&&(step===1||step===7)){
        points=points.map(([x,y,z])=>[x+1.32*Math.max(0,1-Math.abs(y-.816)/.62),y,z]);
      }
    }
    const color=step>=3&&step<=5?'#54eaff':'#ffba45';
    const ix=Math.min(47,Math.floor(t*48)),u=t*48-ix;
    const head=projectPoint(points[ix].map((v,k)=>v+(points[ix+1][k]-v)*u));
    const projected=points.map(projectPoint);
    const tail=projected.slice(Math.max(0,ix-15),ix+1).concat([head]).join(' ');
    for(const el of [track,glow,line,marker])el.setAttribute('stroke',color);
    track.setAttribute('points',projected.join(' '));
    track.setAttribute('stroke-dasharray',mode==='cpu'?'7 5':'none');
    line.setAttribute('points',tail);glow.setAttribute('points',tail);
    marker.setAttribute('cx',head[0]);marker.setAttribute('cy',head[1]);
  }
}
function traceMode(on){
  if(focusPath)focusRoute("");
  tracing=on; clock=0;manual=tween=null;tourTime=on?1.6:0;
  traceButton.setAttribute('aria-pressed',String(on));
  traceButton.textContent=on?'Back to tour':'Follow 64 B';
  root.classList.toggle('trace-mode',on);
  if(!on)for(const row of lanes)for(const el of Object.values(row))el.style.display='none';
  tabs.forEach((button,j)=>{
    button.hidden=on&&j>=transfer.length;
    if(button.hidden)return;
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
  const scene=focusPath?routeText():chapters[i];
  root.querySelector('.link-title').textContent=tracing?transfer[i][0]:scene.title;
  root.querySelector('.link-description').textContent=tracing?transfer[i][1]:scene.body;
  stageValue.textContent=tracing?rates[i]:scene.metric;
  root.querySelector('.counter').textContent=focusPath?(focusPath==='gpu'?'MODEL':'GH200'):
    String(i+1).padStart(2,'0')+' / '+(tracing?'09':'14');
  setupPanel(i);
  // While inspecting the array, show the aggregate next to the memory peak.
  const scaled=!tracing&&!focusPath&&(i===10||i===11);
  gpuRoute.querySelector('span').textContent=scaled?'GPU → GPU ×49':'GPU → GPU';
  gpuRoute.querySelector('strong').textContent=scaled?'39.2 Tb/s':dual?'800 Gb/s':'512 Gb/s';
  gpuRoute.querySelector('small').textContent=scaled?'4.9 TB/s · raw':dual?'100 GB/s · raw':'64 GB/s · raw';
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
  annotations=scene.tags.map(([name,x,y,z,u,v])=>{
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
  if(playing&&!focusPath&&inView&&!document.hidden){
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
  if(draw&&playing&&!reduced.matches&&i<10&&current<10&&shotAt(tourTime)[2]>-6){
    tween={start:performance.now(),from:manual||shotAt(tourTime),to:model.shots[i][0]};
  }else tween=null;
  manual=null;tourTime=i*6+(playing?0:i===10?3.95:i===13?3.81:1.6);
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
  if(focusPath){if(playing){routeClock+=dt;lightTime+=dt;}}
  else if(tracing){if(playing){clock=(clock+dt)%18;lightTime+=dt;}}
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
    if(draw)draw(cam,lightTime,litGroups(i,tourTime%6));
    refreshPanel(i,tourTime%6,cam?.matrix);
    if(tracing&&cam)routeProgress(cam.matrix,i,(clock%2)/2);
    else if(focusPath&&cam&&model?.routes){
      const phase=focusPath==='gpu'?(routeClock%9):routeClock/2%1;
      routeProgress(cam.matrix,Math.floor(phase),phase%1,focusPath);
    }
    const demo=!focusPath&&!tracing&&!manual&&!tween&&cam&&model.routes&&tourTime%6<4.25&&(i===0||i===1||i===9);
    root.classList.toggle('demo-flow',!!demo);
    if(demo){
      const phase=tourTime%6;
      if(i===1)routeProgress(cam.matrix,0,(phase%2.125)/2.125,phase<2.125?'cpu':'hbm');
      else {
        const part=phase/4.25*9;
        routeProgress(cam.matrix,Math.floor(part),part%1,'gpu');
      }
    }
    if(focusPath){
      const readout=focusPath==='cpu'?'⇄ 450 GB/s each way':focusPath==='hbm'?
        (Math.floor(routeClock/2)%2?'Write':'Read')+' · 4.9 TB/s peak':
        (dual?'800 Gb/s':'512 Gb/s')+' → GPU B';
      if(onStage.textContent!==readout)onStage.textContent=readout;
    }
    const fade=manual||tween||!cam?0:1-smooth((tourTime%6-4.16)/.43);
    labelLayer.style.opacity=fade;
    if(fade)project(cam.matrix,stage.clientWidth);
    root.style.setProperty('--progress',tracing?(clock%2)/2:Math.min((tourTime%6)/6,1));
    dirty=false;
  }
  if(playing||tween)schedule();
}
tabs.forEach((tab,i)=>tab.addEventListener('click',()=>focusPath?resumeTour(i):choose(i)));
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
    if(e.target.closest('[data-route]')){
      const next=pathButtons[(pathButtons.indexOf(e.target.closest('[data-route]'))+(e.key==='ArrowRight'?1:2))%3];
      e.preventDefault();next.focus({preventScroll:true});focusRoute(next.dataset.route);return;
    }
    const count=tracing?transfer.length:chapters.length;
    const i=(current+(e.key==='ArrowRight'?1:count-1))%count;
    e.preventDefault();if(focusPath)resumeTour(i);else choose(i);tabs[i].focus({preventScroll:true});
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
  fallback.src='photonic-link.mp4?v=lanes14';
  fallback.addEventListener('loadedmetadata',()=>{fallback.currentTime=tourTime;updateVideo();requestRefresh()},{once:true});
  fallback.addEventListener('error',()=>{setPlaying(false);motion.hidden=true;root.classList.add('still');helper.textContent='Select a stage to read the signal path';});
  ready=true;updateVideo();requestRefresh();
}
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();videoPlayer();});
syncButton();changeChapter(0);
function openScene(){
  if(['#gpu','#cpu','#hbm'].includes(location.hash)){
    focusRoute(location.hash.slice(1));
    requestAnimationFrame(()=>root.scrollIntoView({block:'center',behavior:'instant'}));return;
  }
  const sceneIndex=tabs.findIndex(tab=>tab.id&&'#'+tab.id===location.hash);
  if(sceneIndex<0)return;
  if(focusPath)focusRoute('');
  if(tracing)traceMode(false);
  setPlaying(false);choose(sceneIndex);
  requestAnimationFrame(()=>root.scrollIntoView({block:'center',behavior:'instant'}));
}
openScene();
window.addEventListener('hashchange',openScene);
if(researchLink){
  researchLink.hidden=false;
  researchLink.addEventListener('click',e=>{
    e.preventDefault();
    if(tracing)traceMode(false);
  if(focusPath)focusRoute('');
    setPlaying(false);choose(5);enlarge(true);
  });
}
createRenderer().then(renderer=>{
  if(videoMode)return;
  draw=renderer;ready=true;draw(camera(shotAt(tourTime)),lightTime,litGroups(current,tourTime%6));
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
