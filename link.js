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
  return (cam,time,bank=-1,beam=null)=>{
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
    gl.uniform4fv(loc(mesh,'beam'),beam?[...beam.xyz,beam.power/10]:[0,0,0,0]);
    gl.uniform1f(loc(mesh,'detail'),clamp((5.98-cam.d*.75)/1.3,0,1));
    gl.drawElements(gl.TRIANGLES,opaque,gl.UNSIGNED_INT,0);
    // The centerlines and electronics write depth. The silicon and air boundaries show through.
    gl.enable(gl.BLEND);gl.depthMask(false);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    gl.drawElements(gl.TRIANGLES,count-opaque,gl.UNSIGNED_INT,4*opaque);
    gl.disable(gl.BLEND);gl.depthMask(true);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.disable(gl.DEPTH_TEST);gl.bindVertexArray(null);
    gl.useProgram(output);bind(0,color);bind(1,depth);gl.uniform2f(loc(output,'size'),w,h);gl.uniform1f(loc(output,'focal'),cam.d);
    const [px,py]=beam?projectPct(beam.xyz,cam.matrix):[0,0];
    gl.uniform3f(loc(output,'bead'),px/100,1-py/100,beam?beam.power/10:0);
    gl.drawArrays(gl.TRIANGLES,0,3);
  };
}


// Each label starts at a physical point, followed by the screen position of the label.
const chapters=[{"title":"How fast can a GPU move data?","body":"Select a rate to follow its path. Copper connects each GPU to its CPU and HBM. A shared silicon interposer carries light between GPUs.","metric":"25 silicon guides   ·   196 active channels   ·   39.2 Tb/s one way, raw","tags":[]},
{"title":"What the GPU sends","body":"The CPU sends work to the GPU. The GPU reads 16 values from HBM, doubles each in parallel and sends the 64-byte result.","metric":"16 × 32 bits = 64 B   ·   16 multiplies   ·   8 B per wavelength","tags":[["HBM",-10.3,1.715,5.17,31,73],["GPU",-8.395,2.85,5,77,27]]},
{"title":"Shorter paths to the drivers","body":"Place the driver next to its modulator. A shorter connection reduces the capacitance the driver charges with each transition.","metric":"4 × 512 Gb/s electrical ports can feed one 1.6 Tb/s guide","tags":[["4 × UCIe",-8.395,0.816,4.89,18,15],["TX electronics",-8.395,-0.13,3.15,79,51]]},
{"title":"25 silicon guides carry 196 channels","body":"Each of 24 waveguides carries eight wavelengths. The last carries four. All 25 run side by side on the shared interposer.","metric":"24 × 1.6 + 0.8 = 39.2 Tb/s raw   ·   28 guides for 39.2 Tb/s payload at 90% efficiency","tags":[["24 full guides",0,0.184,-4,15,14],["4 active + 4 spare",0,-2.768,-4,65,87]]},
{"title":"Two ways to write bits with light","body":"A Mach–Zehnder modulator splits and recombines light. Other lanes use rings. Each lane uses one modulator.","metric":"PAM4   ·   100 GBd × 2 bits per symbol = 200 Gb/s   ·   modeled TX loss 3 dB","tags":[["MZM arms",-8.925,-1.668,2.28,64,25],["TX ring",-8.22,-2.014,2.28,79,79],["Driver",-10.39,-1.605,2.35,16,25]]},
{"title":"More light per watt","body":"Raise laser efficiency from 20% to 25%. The taper still receives 10 mW of light, while the source draws 10 mW less electrical power.","metric":"10 mW optical per wavelength   ·   50 fJ of emitted light per raw bit","tags":[]},
{"title":"Keeping the rings on wavelength","body":"Trim the ring resonance close to its channel, then use feedback for fine tuning. The driver writes two bits per PAM4 symbol.","metric":"100 GBd × 2 bits = 200 Gb/s   ·   Tuning budget covers both ends","tags":[]},
{"title":"Two nano-mirrors turn the beam downward","body":"The first NMC turns light into the HCVW. The lower NMC sends it back along a silicon guide.","metric":"0.311 dB per vertical link   ·   isolated simulation at 1550 nm","tags":[]},
{"title":"Eight wavelengths enter one waveguide","body":"An arrayed waveguide grating combines eight modulated carriers onto the same output guide.","metric":"AWG multiplexer   ·   one 200 Gb/s channel highlighted","tags":[]},
{"title":"Across the silicon interposer","body":"After the multiplexer, eight wavelengths travel together in one silicon waveguide. A bend at each end routes light between the two GPUs.","metric":"5 mm × 1 dB/cm = 0.50 dB   ·   Two bends add 0.20 dB   ·   Modeled segment loss 0.70 dB","tags":[]},
{"title":"The receiver separates the colors","body":"At the receiving end of the interposer, the second grating routes each wavelength into its own silicon waveguide.","metric":"Eight independent outputs   ·   1.442 mW per channel after separation","tags":[]},
{"title":"The optical path rises to the RX layer","body":"Light crosses the second NMC pair and HCVW. Both vertical links together account for 0.622 dB.","metric":"Two isolated vertical links   ·   0.311 dB each   ·   0.622 dB combined","tags":[]},
{"title":"The drop ring feeds a photodetector","body":"A receive ring filters the channel. The germanium detector converts the remaining light into current.","metric":"10.00 mW → 0.99495 mW   ·   10.022 dB end to end   ·   9.95% received","tags":[]},
{"title":"From photocurrent to bits","body":"Place the amplifier beside the detector to reduce input capacitance. The receiver still has to distinguish all four PAM4 levels.","metric":"0.8 A/W × 0.995 mW = 0.796 mA   ·   300 Ω gives 239 mV DC equivalent","tags":[["Ge detector",7.49,-2.826,2.34,19,58],["TIA",9.11,-2.826,2.34,52,22]]},
{"title":"GPU B stores the result","body":"Eight channels deliver eight bytes each. GPU B writes those 64 bytes to local HBM, where it can reuse them without another optical transfer.","metric":"GPU ↔ HBM   ·   4.9 TB/s peak across the stacks   ·   39.2 Tb/s","tags":[["GPU B",8.395,2.85,5.01,24,18],["HBM",10.3,2.85,5.17,63,16]]},
{"title":"Which changes save the most power?","body":"The transmitter and receiver together save 7.84 W. A more efficient laser and lower heater power save another 3.92 W.","metric":"250 → 190 mW per lane   ·   1.25 → 0.95 pJ per raw bit at 200 Gb/s","tags":[]},
{"title":"A 24% cut in link power","body":"The target covers the laser, driver, receiver and tuning at full load. GPU, memory, UCIe, error correction and cooling draw additional power.","metric":"49 W → 37.24 W   ·   11.76 W saved   ·   39.2 Tb/s raw over 25 guides","tags":[]},
{"title":"How can the GPU spend less time waiting?","body":"One 512 Gb/s port would leave a 1.6 Tb/s waveguide underused. Feed it with four ports and reuse data in local HBM to reduce traffic.","metric":"4 × 512 Gb/s = 2.048 Tb/s   ·   8 wavelengths × 200 Gb/s = 1.6 Tb/s","tags":[]}];
const cuts=[2,3,4,6,7,8,9,10,11,12,15,16,17];
const colors=['#40ecff','#738aff','#b179ff','#ff5fb4','#ff765b','#ffc347','#c2f648','#52fbb0'];
const stops=chapters.map((_,i)=>(model?.guide||[]).filter(s=>s.shot===i));
function codeAt(i,t){
 if(i===3||i===16)return -2;
 if(i===8||i===10)return -3;
 if(i===7||i===11)return -4;
 if(i===5||i===6||i===9||i===12)return -5;
 return -1;
}
function beamAt(i,t){
 const parts=stops[i];
 if(!parts.length||tracing||focusPath)return null;
 const time=t*parts.length/6, part=parts[Math.floor(time)];
 const k=clamp(((time%1)-.08)/.80,0,1)*48, low=Math.min(47,Math.floor(k)),f=k-low;
 const xyz=part.points[low].map((x,j)=>x+(part.points[low+1][j]-x)*f);
 const power=part.start*10**(-part.loss*k/480);
 return {part,xyz,power};
}
const panel=document.createElement('div');
panel.className='array-info';
panel.setAttribute('aria-hidden','true');
stage.append(panel);
let lastMark=-1;
// DC power is separate from the optical power at the glowing marker.
const activeLanes=196, laneGbps=200;
const powerPlan=[
  {shot:5,name:'Laser',action:'20% → 25% efficiency',base:50,target:40},
  {shot:2,name:'TX driver',action:'Lower voltage swing',base:80,target:60},
  {shot:13,name:'RX + recovery',action:'Shorter detector path',base:100,target:80},
  {shot:6,name:'Ring tuning',action:'Trim, then lock',base:20,target:10}
];
const powerSum=key=>powerPlan.reduce((n,stage)=>n+stage[key],0);
const baseMW=powerSum('base'),targetMW=powerSum('target');
const watts=mw=>Number((mw*activeLanes/1000).toFixed(2));
const deltaW=watts(baseMW-targetMW);
const powerRatio=targetMW/baseMW;
const savingsText=(a,b)=>watts(a-b).toFixed(2)+' W';
const linePower=({base,target})=>base+' → '+target+' mW';
const ratePins=root.querySelector('.link-rates');
const anchors={
  cpu:[-13.43,2.85,4.94,17,11], hbm:[10.3,2.85,5.17,83,11], gpu:[0,-3.32,.60,50,45]
};
function setupPanel(i){
  lastMark=-1;
  ratePins.hidden=!!(tracing||focusPath||i!==0);
  panel.hidden=!!(tracing||focusPath||i===0);
  panel.setAttribute('aria-hidden',String(i!==17));
  panel.replaceChildren();
  if(panel.hidden)return;
  if(i===1){
    panel.innerHTML='<div class="gpu-math"><span></span><b></b><div>'+('<i></i>'.repeat(16))+'</div></div>';
  }else if(i===3||i===4){
    panel.innerHTML='<div class="wdm-read">'+(i===3?'8 λ × 200 Gb/s = 1.6 Tb/s':'MZM · 7.586 → 3.802 mW · 3 dB')+'</div>';
  }else if(i>=5&&i<=12){
    panel.innerHTML='<div class="watts'+([7,11].includes(i)?' vertical':'')+'"><div><span></span><strong></strong></div><div><span>Stage loss</span><strong></strong></div><div><span>From laser</span><strong></strong></div><i></i></div><div class="spot-reading"></div>';
  }else if(i===14){
    panel.innerHTML='<div class="store-rate">GPU ↔ HBM &nbsp; 39.2 Tb/s peak</div>';
  }else if(i===15){
    panel.innerHTML='<div class="energy-breakdown">'+
      '<div class="energy-head"><span>DC targets</span><span>Per lane</span><span>196 lanes</span></div>'+
      powerPlan.map(s=>'<div class="power-row"><span>'+s.name+'</span> <b>'+linePower(s)+'</b> <strong>'+savingsText(s.base,s.target)+' saved</strong><i></i></div>').join('')+
      '<div class="energy-sum"><span>Total</span> <b>'+baseMW+' → '+targetMW+' mW</b> <strong>'+deltaW+' W saved</strong></div></div>';
  }else if(i===16){
    panel.innerHTML='<div class="energy-total"><span>25 guides · 39.2 Tb/s</span>'+
      '<strong>'+baseMW/laneGbps+' → '+targetMW/laneGbps+' <small>pJ/raw bit</small></strong>'+
      '<div>Baseline <b>'+watts(baseMW)+' W</b><i></i></div>'+
      '<div>Target <b>'+watts(targetMW)+' W</b><i></i></div>'+
      '<strong>'+deltaW+' W <small>saved · '+Math.round(100*(1-powerRatio))+'%</small></strong></div>';
  }else if(i===17){
    panel.innerHTML='<div class="closing"><strong>Where does data stall next?</strong><div><button type="button" data-revisit="14">Reuse data in HBM</button><button type="button" data-revisit="2">Widen electrical I/O</button><button type="button" data-revisit="3">Use WDM on silicon</button></div></div>';
    panel.querySelectorAll('[data-revisit]').forEach(button=>button.addEventListener('click',()=>{
      const shot=Number(button.dataset.revisit);
      setPlaying(false);
      choose(shot);
      tabs[tabIndex(shot)].focus({preventScroll:true});
    }));
  }
  const s=powerPlan.find(x=>x.shot===i);
  if(s)panel.insertAdjacentHTML('beforeend','<div class="save-note"><div><span>'+s.name+' · DC</span>'+s.action+'</div><div><span>Lane target</span>'+linePower(s)+'</div><div><span>196 lanes</span>'+savingsText(s.base,s.target)+' saved</div><i></i></div>');
}
function projectPct(xyz,m){
 const [x,y,,w]=m.map(row=>dot(row,[...xyz,1]));
 return [50+50*x/w,50-50*y/w];
}
function refreshPanel(i,t,m,beam){
  if(panel.hidden)return;
  panel.style.opacity=tween||manual?'0':[1,2,13,14].includes(i)?String(1-smooth((t-4.25)/.5)):'1';
  if(i===1){
    const j=Math.min(15,Math.floor(t*4));
    panel.querySelector('span').textContent=t<2.125?'GPU ↔ CPU · 3.6 Tb/s each way':'GPU ↔ HBM · 39.2 Tb/s peak';
    panel.querySelector('b').textContent=((j+1)*.5).toFixed(1)+' × 2 = '+(j+1);
    panel.querySelectorAll('i').forEach((el,k)=>el.classList.toggle('on',k<=j));
  }else if(beam){
    const {part:s,power,xyz}=beam;
    const readout=panel.querySelector('.spot-reading');
    if(lastMark!==s){
      panel.querySelector('span').textContent='λ1 · '+s.name;
      const fields=panel.querySelectorAll('strong');
      fields[0].textContent=s.start.toFixed(3)+' → '+s.end.toFixed(3)+' mW';
      fields[1].textContent=s.loss.toFixed(3)+' dB';
      fields[2].textContent=(10*Math.log10(10/s.end)).toFixed(3)+' dB';
      lastMark=s;
    }
    panel.querySelector('i').style.width=(10*power)+'%';
    readout.textContent=power.toFixed(3)+' mW';
    if(m){
      const [x,y]=projectPct(xyz,m);
      readout.style.left=([7,11].includes(i)?74:clamp(x+(x<55?10:-10),14,86))+'%';
      readout.style.top=clamp([7,11].includes(i)?y:y+(y<55?11:-10),24,[5,6].includes(i)?71:85)+'%';
    }
  }else if(i===15){
    panel.querySelectorAll('.power-row i').forEach((bar,j)=>{
      const {target,base}=powerPlan[j];
      bar.style.setProperty('--ratio',target/base*100+'%');
      bar.style.transform='scaleX('+smooth((t-.68*j)/.68)+')';
    });
  }else if(i===16){
    panel.querySelectorAll('i').forEach((bar,j)=>bar.style.width=100*(j?powerRatio:1)*smooth((t-.46*j)/.88)+'%');
  }else if(i===17){
    panel.inert=!!(tween||manual);
    panel.querySelectorAll('.closing button').forEach((el,j)=>el.style.setProperty('--sweep',smooth((t-.65*j)/.7)));
  }
  const rule=panel.querySelector('.save-note i');
  if(rule)rule.style.transform='scaleX('+smooth(t/1.1)+')';
}
function shotAt(time){
  const i=Math.floor(time/6)%chapters.length, local=(time%6)*(cuts.includes(i) ? .722 : 1);
  const start=local<4.33?model.shots[i][0]:model.shots[i][1];
  const end=local<4.33?model.shots[i][1]:model.shots[(i+1)%chapters.length][0];
  const t=smooth(local<4.33?local/4.33:(local-4.33)/1.67);
  return start.map((v,j)=>(v+(end[j]-v)*t)*(local>=4.33&&j===3?1+.18*Math.sin(Math.PI*t):1));
}
let playing=!reduced.matches&&!limited, inView=true, draw=null, tourTime=0, lightTime=.1;
let current=-1,manual=null,tween=null,previous=0,raf=0,dirty=true,ready=false,videoMode=false,expanded=false;
let annotations=[];
const traceButton=root.querySelector('[data-trace]');
const originalNames=tabs.map(tab=>tab.textContent);
const transfer=[
 ['Read and compute','GPU A loads 16 FP32 values from HBM, doubles each and sends 64 bytes of results.'],
 ['Electrical handoff','Four ×16 UCIe ports deliver up to 2.048 Tb/s to the sending electronics.'],
 ['Drive eight channels','The electronics send two FP32 values, or 8 bytes, to each optical modulator.'],
 ['Write data onto light','Each wavelength carries 32 PAM4 symbols. Two NMCs and an HCVW take the light to a wavelength multiplexer.'],
 ['One waveguide, eight carriers','Eight channels share one silicon waveguide. Sending 512 bits at 1.6 Tb/s takes 0.32 ns to serialize before overhead.'],
 ['Separate the wavelengths','A second grating directs each carrier up its own vertical link to the receive ring and detector.'],
 ['Recover the bits','A photodetector converts optical power to current. A TIA converts current to voltage for the receiver.'],
 ['Reassemble the result','The electrical receiver combines the eight 8-byte pieces into a single 64-byte block.'],
 ['Store the data locally','GPU B writes 16 updated values to HBM. Reusing them locally avoids another optical transfer.']
];
let tracing=false,clock=0;
const routeLayer=document.createElementNS('http://www.w3.org/2000/svg','svg');
routeLayer.classList.add('flow-track');
routeLayer.setAttribute('viewBox','0 0 1280 720');
routeLayer.setAttribute('aria-hidden','true');
const routeValue=document.createElement('span');
routeValue.className='trace-readout';
routeValue.setAttribute('aria-hidden','true');
const rates=['16 FP32 values · 64 B','4 × 512 Gb/s','8 drivers · 8 B each','100 GBd PAM4 · 200 Gb/s','8 λ · 1.6 Tb/s on one guide','8 × 200 Gb/s','8 photodetectors','RX → GPU · 64 B','GPU → HBM · 64 B'];
stage.append(routeLayer,routeValue);
function nodes(tag,attributes){
  const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [k,v] of Object.entries(attributes))n.setAttribute(k,v);
  routeLayer.append(n);return n;
}
const lanes=Array.from({length:8},()=>({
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

const stageValue=root.querySelector('.stage-value');
let focusPath='', routeClock=0;

function routeText(){
  if(focusPath==='gpu')return {
    title:'GPU A → GPU B on a shared interposer',
    metric:'39.2 Tb/s raw   ·   4.9 MB in 1 µs   ·   196 active channels',
    body:'Two GPU chiplets share one silicon routing layer. Each of 24 waveguides carries eight channels at 200 Gb/s. The last carries four. The highlighted guide carries 1.6 Tb/s.',
    tags:[['GPU A',-8.4,2.85,5.02,25,18],['GPU B',8.4,2.85,5.02,76,18]]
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
    body:'The memory controller spreads reads and writes across parallel electrical channels. At the GH200 HBM3e peak, local memory can move 4.9 MB every microsecond across all stacks. Reusing local data reduces remote traffic.',
    tags:[["HBM",-10.30,2.85,5.17,30,15],["GPU",-8.395,2.85,5.02,61,85],["HBM",-6.49,2.85,5.17,85,15]]
  };
}
function focusRoute(name){
  if(tracing)traceMode(false);
  focusPath=name;
  root.classList.toggle('route-mode',!!name);
  for(const el of pathButtons)el.setAttribute('aria-pressed',String(el.dataset.route===name));
  actionRow.hidden=!name;
  root.querySelector('[data-scale]').hidden=name==='cpu';
  root.querySelector('[data-silicon]').hidden=name!=='gpu';
  routeClock=name==='gpu'?4.5:1.12;
  current=-1;
  if(!name){manual=tween=null;updateVideo();return;}
  setPlaying(!reduced.matches&&!limited);
  choose(name==='gpu'?0:1);
  tween=null;
  tourTime=(name==='gpu'?0:6)+1.6;
  if(videoMode)fallback.currentTime=tourTime;
  requestRefresh();
}
root.querySelector('[data-scale]').addEventListener('click',()=>{
  focusRoute('');setPlaying(!reduced.matches&&!limited);
  choose(5);tabs[4].focus({preventScroll:true});
});
root.querySelector('[data-silicon]').addEventListener('click',()=>{
  focusRoute('');setPlaying(false);
  choose(9);tabs[tabIndex(9)].focus({preventScroll:true});
});
function resumeTour(i=0){
  focusRoute('');choose(i);
}
for(const button of pathButtons)button.addEventListener('click',()=>{
  const name=button.dataset.route;
  if(name===focusPath)resumeTour();
  else focusRoute(name);
});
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
  const count=mode==='cpu'?2:mode==='hbm'?6:step===0||step===8?1:8;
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
      // The eight wavelength channels share the centerline of the same silicon waveguide.
    }
    const color=step>=3&&step<=5?colors[j]:'#ffba45';
    const v=step===4?t+.043*(j-3.5)*Math.sin(Math.PI*t):t;
    const ix=Math.min(47,Math.floor(v*48)),u=v*48-ix;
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
  traceButton.textContent=on?'Light path':'Follow 64 B';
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

function tabIndex(i){return tracing?i:tabs.reduce((at,tab,j)=>+tab.dataset.step<=i?j:at,0)}
function changeChapter(i){
  if(i===current)return;
  current=i;
  tabs.forEach((tab,j)=>tab.setAttribute('aria-pressed',String(j===tabIndex(i))));
  const scene=focusPath?routeText():chapters[i];
  root.querySelector('.link-title').textContent=tracing?transfer[i][0]:scene.title;
  root.querySelector('.link-description').textContent=tracing?transfer[i][1]:scene.body;
  stageValue.textContent=tracing?rates[i]:scene.metric;
  root.querySelector('.counter').textContent=focusPath?(focusPath==='gpu'?'MODEL':'GH200'):
    String(i+1).padStart(2,'0')+' / '+(tracing?'09':'18');
  setupPanel(i);
  labelLayer.replaceChildren();
  if(tracing){
    routeValue.textContent=rates[i];
    routeValue.classList.toggle('light-path',i>=3&&i<=5);
    annotations=[];return;
  }
  if(!ratePins.hidden){
    annotations=pathButtons.map(button=>{
      const [x,y,z,u,v]=anchors[button.dataset.route];
      button.style.left=u+'%';button.style.top=v+'%';
      const ray=document.createElement('i');ray.className='ray';
      labelLayer.append(ray);
      return {ray,pos:[x,y,z,1],u,v};
    });
    return;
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
  if(draw&&playing&&!reduced.matches&&i<3&&current<3){
    tween={start:performance.now(),from:manual||shotAt(tourTime),to:model.shots[i][0]};
  }else tween=null;
  manual=null;tourTime=i*6+(playing?0:i===16?3.95:i===12?5.6:i===15||i===17?3.8:i===7||i===9||i===11?3:1.6);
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
    const beam=beamAt(i,tourTime%6);
    if(draw)draw(cam,lightTime,tracing||focusPath?-1:codeAt(i,tourTime%6),beam);
    refreshPanel(i,tourTime%6,cam?.matrix,beam);
    if(tracing&&cam)routeProgress(cam.matrix,i,(clock%2)/2);
    else if(focusPath&&cam&&model?.routes){
      const phase=focusPath==='gpu'?(routeClock%9):routeClock/2%1;
      routeProgress(cam.matrix,Math.floor(phase),phase%1,focusPath);
    }
    const demo=!focusPath&&!tracing&&!manual&&!tween&&cam&&model.routes&&tourTime%6<4.25&&(i===0||i===1||i===14||i===2||i===13);
    root.classList.toggle('demo-flow',!!demo);
    if(demo){
      const phase=tourTime%6;
      if(i===1)routeProgress(cam.matrix,0,(phase%2.125)/2.125,phase<2.125?'cpu':'hbm');
      else {
        const part=i===2?1+2*phase/4.25:i===14?7+2*phase/4.25:i===13?6+phase/4.25:phase/4.25*9;
        routeProgress(cam.matrix,Math.floor(part),part%1,'gpu');
      }
    }
    if(focusPath){
      const readout=focusPath==='cpu'?'3.6 Tb/s · 450 GB/s each way':focusPath==='hbm'?
        (Math.floor(routeClock/2)%2?'Write':'Read')+' · 39.2 Tb/s peak':
        '25 guides · 39.2 Tb/s raw';
      if(onStage.textContent!==readout)onStage.textContent=readout;
    }
    const fade=manual||tween||!cam?0:1-smooth((tourTime%6-4.16)/.43);
    labelLayer.style.opacity=fade;
    if(!ratePins.hidden){ratePins.style.opacity=fade;ratePins.inert=fade<.2;}
    if(fade)project(cam.matrix,stage.clientWidth);
    root.style.setProperty('--progress',tracing?(clock%2)/2:Math.min((tourTime%6)/6,1));
    dirty=false;
  }
  if(playing||tween)schedule();
}
tabs.forEach((tab,j)=>tab.addEventListener('click',()=>{
  const i=tracing?j:Number(tab.dataset.step);
  if(focusPath)resumeTour(i);else choose(i);
}));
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
    e.preventDefault();if(focusPath)resumeTour(i);else choose(i);tabs[tabIndex(i)].focus({preventScroll:true});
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
  fallback.src='photonic-link.mp4?v=si21';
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
  const sceneIndex=({tour:0,light:0,compute:1,io:2,wdm:3,mzm:4,power:5,ring:6,nmc:7,mux:8,bus:9,fiber:9,demux:10,up:11,loss:12,tia:13,store:14,energy:15,parallel:16,density:17,savings:16,bottleneck:17})[location.hash.slice(1)];
  if(!Number.isInteger(sceneIndex))return;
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
    setPlaying(false);choose(7);enlarge(true);
  });
}
createRenderer().then(renderer=>{
  if(videoMode)return;
  draw=renderer;ready=true;draw(camera(shotAt(tourTime)),lightTime,codeAt(current,tourTime%6),beamAt(current,tourTime%6));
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
}).catch(e=>{console.warn('Using the rendered light path.',e);videoPlayer();});
})();
