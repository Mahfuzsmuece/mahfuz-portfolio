// Raw, one-way design-space arithmetic. The optical model itself depicts the four-lane case.
(() => {
  const byId = id => document.getElementById('bw-' + id);
  const block = document.getElementById('bandwidth');
  const show = (name, value) => { byId(name).textContent = value; };
  const number = value => value.toLocaleString('en-US', {maximumFractionDigits: 3});
  const ends = {
    gpu: ['GPU → GPU','The receiving GPU can store the transfer in its own HBM.'],
    cpu: ['GPU → CPU','A host I/O chiplet delivers the data to a CPU. The CPU fabric may impose a lower limit.'],
    memory: ['GPU → remote memory','A remote controller writes the data to memory. Reads need a return path for the response.']
  };
  byId('match').insertAdjacentHTML('afterend', `
    <div class="bw-transfer">
      <label for="bw-size">Transfer size
        <select id="bw-size">
          <option value="64">64 B</option><option value="4096">4 KiB</option>
          <option value="1048576">1 MiB</option><option value="1073741824">1 GiB</option>
        </select>
      </label>
      <div>Minimum time<strong id="bw-time"></strong></div>
      <p id="bw-share"></p>
      <p>Ideal serialization only. Actual latency includes other delays.</p>
    </div>`);
  function transfer(cap,lanes){
    const bytes=+byId('size').value, share=bytes/lanes;
    const ns=8*bytes/cap; // bits divided by Gb/s gives ns at the slower interface
    const [scale,unit]=ns<1?[.001,'ps']:ns<1000?[1,'ns']:ns<1e6?[1000,'µs']:[1e6,'ms'];
    const [chunk,quantity]=share>=1048576?[1048576,'MiB']:share>=1024?[1024,'KiB']:[1,'B'];
    show('time',number(ns/scale)+' '+unit);
    show('share',number(share/chunk)+' '+quantity+' per fiber at '+number(cap/lanes)+' Gb/s each');
  }
  function calculate(){
    const lanes=+byId('lanes').value,rate=+byId('rate').value,ports=+byId('ports').value;
    const optical=lanes*rate, electrical=512*ports;
    const cap=Math.min(optical,electrical), max=Math.max(optical,electrical);
    transfer(cap,lanes);
    const mod=byId('mod').value,area=byId('area'), path=ends[byId('path').value];
    show('dest',path[0]+'  /  One-way raw limit');
    show('max',number(cap)+' Gb/s');
    show('bytes',number(cap/8)+' GB/s');
    show('opt',lanes+' × '+rate+' = '+number(optical)+' Gb/s');
    show('elec',ports+' × 512 = '+number(electrical)+' Gb/s');
    const bars=block.querySelectorAll('.bw-track i');
    bars[0].style.width=(optical*100/max)+'%';
    bars[1].style.width=(electrical*100/max)+'%';
    let msg;
    if (electrical<optical) {
      const required=[1,2,4,8].find(n=>n*512>=optical);
      msg='UCIe limits this path. With '+required+' ports at each end, the raw limit rises to '+number(optical/8)+' GB/s.';
    } else if(optical<electrical){
      msg='The optical lanes limit this path. '+(optical<512?'The link needs '+number(512-optical)+' Gb/s more to reach 512 Gb/s.':'More electrical ports alone would leave throughput unchanged.');
    } else msg='The two interfaces are balanced. Both must scale to raise the raw limit.';
    show('insight',msg);
    show('route',path[1]);
    const match=byId('match');
    match.hidden=optical<=electrical;
    const next=[1,2,4,8].find(n=>n*512>=optical);
    match.textContent='Try '+next+' ports per endpoint →';
    match.onclick=()=>{byId('ports').value=next;calculate();byId('ports').focus({preventScroll:true})};
    const pam=mod==='PAM4', levels=pam?4:2, sequence=pam?[0,1,3,2,0,3,1,2]:[0,1,0,0,1,1,0,1];
    const y=n=>5+32*(1-n/(levels-1));
    show('code',mod+' · '+(pam?'2 bits':'1 bit')+' per symbol');
    byId('levels').innerHTML=Array.from({length:levels},(_,i)=>'<path stroke="#344958" d="M0 '+y(i)+'h320"/>').join('')+
       sequence.map((s,i)=>'<text x="'+(20+i*40)+'" y="56" text-anchor="middle" font-family="monospace" font-size="12" fill="#aec6d9">'+(pam?['00','01','11','10'][s]:s)+'</text>').join('');
    byId('pulses').setAttribute('d',sequence.map((s,i)=>(i?' L':'M')+(i*40+2)+' '+y(s)+'H'+(i*40+38)).join(''));
    show('loss',(10*Math.log10(lanes)).toFixed(2)+' dB');
    show('symbol',number(rate/(mod==='PAM4'?2:1))+' GBd');
    show('density',area.value&&area.validity.valid?Number((cap/1000/area.valueAsNumber).toPrecision(4)).toLocaleString('en-US',{maximumSignificantDigits:4})+' Tb/s/mm²':'Enter a positive area');
    show('goal','At '+number(cap)+' Gb/s, the energy target requires less than '+number(cap)+' mW for the link, including allocated laser power. Minimum time assumes an even split across fibers at the raw limit and excludes conversion, propagation, buffering and error correction.');
  }
  block.addEventListener('input',calculate);
  block.addEventListener('change',calculate);
  calculate();
  block.hidden=false;
  byId('jump').hidden=false;
})();
