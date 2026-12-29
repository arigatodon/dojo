/* ============================================================
   DŌJŌ — sonido
   Todo se sintetiza (ni un archivo de audio). Los instrumentos y
   pasos pasan por una reverberación de sala de madera, y un fondo
   de jardín —viento, pájaros o grillos según la hora— se oye
   abierto fuera y amortiguado dentro.
   ============================================================ */
let audioCtx = null, busSeco = null, busSala = null, filtroJardin = null, volJardin = null;
function iniciarAudio(){
  try{
    if(!audioCtx){
      const A = audioCtx = new (window.AudioContext||window.webkitAudioContext)();
      const salida = A.createDynamicsCompressor(); salida.connect(A.destination);
      busSeco = A.createGain(); busSeco.connect(salida);
      const conv = A.createConvolver(), dur = 1.5, n = Math.floor(A.sampleRate*dur), imp = A.createBuffer(2,n,A.sampleRate);
      for(let c=0;c<2;c++){ const d = imp.getChannelData(c); let y=0;                  // sala de madera: cola corta y cálida
        for(let i=0;i<n;i++){ y += ((Math.random()*2-1)-y)*0.45; d[i] = y*Math.pow(1-i/n,3.4); } }
      conv.buffer = imp; busSala = A.createGain(); busSala.gain.value = 0.55; busSala.connect(conv); conv.connect(salida);
      filtroJardin = A.createBiquadFilter(); filtroJardin.type='lowpass'; filtroJardin.frequency.value=9000;
      volJardin = A.createGain(); volJardin.gain.value=0; filtroJardin.connect(volJardin); volJardin.connect(salida);
    }
    if(audioCtx.state==='suspended') audioCtx.resume();
  }catch(e){}
}
const conectar = g => { g.connect(busSeco); g.connect(busSala); };
function tono(tipo, f0, f1, vol, ataque, dur, destino, retraso){
  const t = audioCtx.currentTime+(retraso||0), o = audioCtx.createOscillator(), g = audioCtx.createGain();
  o.type = tipo; o.frequency.setValueAtTime(f0,t); if(f1!==f0) o.frequency.exponentialRampToValueAtTime(f1,t+dur*0.6);
  g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(vol,t+ataque); g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  o.connect(g); destino ? g.connect(destino) : conectar(g); o.start(t); o.stop(t+dur+0.05);
}
function soplo(tipo, f0, f1, q, vol, ataque, dur, destino, retraso){     // ruido filtrado: roces, pisadas, aire
  const t = audioCtx.currentTime+(retraso||0), n = audioCtx.createBufferSource(), b = audioCtx.createBuffer(1, Math.ceil(audioCtx.sampleRate*dur), audioCtx.sampleRate), d = b.getChannelData(0);
  for(let i=0;i<d.length;i++) d[i] = Math.random()*2-1;
  const f = audioCtx.createBiquadFilter(), g = audioCtx.createGain(); f.type=tipo; f.Q.value=q; f.frequency.setValueAtTime(f0,t); f.frequency.exponentialRampToValueAtTime(f1,t+dur);
  g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(vol,t+ataque); g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  n.buffer=b; n.connect(f); f.connect(g); destino ? g.connect(destino) : conectar(g); n.start(t);
}
const sonar = f => (...a)=>{ if(!audioCtx) return; try{ f(...a); }catch(e){} };

const campana = sonar(()=>[[528,1,3.4],[1420,0.42,2.4],[2830,0.16,1.5],[3910,0.07,0.9]].forEach(([f,a,d])=>tono('sine',f,f,0.17*a,0.008,d)));   // rin: cuenco de bronce
const taiko = sonar(()=>{ tono('sine',150,42,0.7,0.012,0.8); soplo('lowpass',800,300,0.7,0.28,0.004,0.14); });
const golpeMadera = sonar(()=>tono('triangle',1900,700,0.22,0.004,0.11));                                                                       // hyōshigi: cuenta 3·2·1
const pisada = sonar(donde=>{
  if(donde==='grava'){ for(let i=0;i<4;i++) soplo('bandpass',2400+Math.random()*1800,1500,0.8,0.05+Math.random()*0.04,0.006,0.07,null,i*0.028); }
  else { const v = donde==='sensei' ? 0.5 : 1; tono('sine',105,58,0.20*v,0.006,0.13); soplo('lowpass',520,180,0.7,0.09*v,0.004,0.08); if(Math.random()<0.18) tono('sawtooth',210+Math.random()*90,150,0.012*v,0.04,0.22); }  // a veces cruje la tabla
});
const puerta = sonar(()=>{ soplo('bandpass',420,900,1.4,0.17,0.12,1.15); soplo('lowpass',260,180,1,0.20,0.1,1.1); tono('sine',120,70,0.25,0.005,0.16,null,1.1); });
const latigo = sonar((fuerza,pie)=>{                         // el gi al rematar la técnica
  soplo('bandpass',pie?500:900,pie?1500:2600,1.1,0.05+0.10*fuerza,0.03,0.12);
  if(fuerza>0.5) soplo('highpass',1800,2600,0.7,0.10*fuerza,0.003,0.055,null,0.07);
});
const roce = sonar(()=>soplo('bandpass',700,420,0.6,0.05,0.18,0.55));          // tela al inclinarse o sentarse

/* ---- El jardín ---- */
const jardin = {hora:'dia', reloj:null, sonando:false};
function abrirJardin(hora){
  if(!audioCtx) return;
  jardin.hora = hora;
  if(jardin.sonando) return; jardin.sonando = true;
  try{
    const A = audioCtx, n = A.createBufferSource(), b = A.createBuffer(1,A.sampleRate*6,A.sampleRate), d = b.getChannelData(0); let y=0;
    for(let i=0;i<d.length;i++){ y += ((Math.random()*2-1)-y)*0.03; d[i]=y*3; }
    for(let i=0,m=A.sampleRate;i<m;i++){ const k=i/m; d[i]=d[i]*k+d[d.length-m+i]*(1-k); }        // empalma el bucle
    n.buffer=b; n.loop=true; n.loopEnd=5; const f=A.createBiquadFilter(), g=A.createGain(), l=A.createOscillator(), lg=A.createGain();
    f.type='lowpass'; f.frequency.value=620; g.gain.value=0.16; l.frequency.value=0.08; lg.gain.value=0.07; l.connect(lg); lg.connect(g.gain); l.start();
    n.connect(f); f.connect(g); g.connect(filtroJardin); n.start();
  }catch(e){}
  const otro = ()=>{ vidaJardin(); jardin.reloj = setTimeout(otro, jardin.hora==='noche' ? 900+Math.random()*1300 : 2200+Math.random()*5200); };
  otro();
}
const vidaJardin = sonar(()=>{
  if(document.hidden) return; const z = filtroJardin, r = Math.random();
  if(jardin.hora==='noche'){ const f=4100+Math.random()*350; for(let i=0;i<7;i++) tono('sine',f,f*0.995,0.018,0.008,0.035,z,i*0.055); }                       // grillos
  else if(r<0.62){ const f=2300+Math.random()*1500, n=2+Math.floor(Math.random()*4); for(let i=0;i<n;i++) tono('sine',f*(1+Math.random()*0.25),f*(0.8+Math.random()*0.5),0.035,0.015,0.11,z,i*0.15); }  // pájaros
  if(r>0.90) [2093,2794].forEach((f,i)=>tono('sine',f,f,0.045,0.004,1.9,z,i*0.24));                                                                              // fūrin, campanilla de viento
  else if(r>0.82){ tono('triangle',430,310,0.14,0.003,0.12,z); tono('sine',900,640,0.05,0.003,0.07,z); }                                                       // shishi-odoshi, caña que golpea la piedra
});
function volumenJardin(v, abierto){       // v: nivel · abierto: 1 = fuera, 0 = tras los shoji
  if(!audioCtx || !volJardin) return; const t = audioCtx.currentTime;
  volJardin.gain.setTargetAtTime(v,t,0.7); filtroJardin.frequency.setTargetAtTime(abierto?9000:1500,t,0.6);
}
