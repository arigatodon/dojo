/* ============================================================
   DŌJŌ — lógica principal
   ============================================================ */

/* ---------------- Navegación entre vistas ---------------- */
function irA(vista, motivo){
  document.querySelectorAll('.vista').forEach(v=>v.classList.remove('activa'));
  document.getElementById('vista-'+vista).classList.add('activa');
  document.querySelectorAll('.nav-btn').forEach(b=>b.classList.toggle('activa', b.dataset.vista===vista));
  document.body.classList.toggle('en-clase', vista==='clase');
  window.scrollTo(0,0);
  document.body.classList.toggle('en-dojo', vista==='inicio');
  if(vista!=='inicio' && vista!=='clase'){ Sensei.cortar(); volumenJardin(0,0); }
  if(vista==='inicio') Sensei.volver(motivo);
  else if(HAY_3D && vista!=='clase') Dojo3D.detener();      // fuera del dojo, la GPU descansa
  if(vista==='mediciones') renderMediciones();
  if(vista==='biblioteca') renderBiblioteca();
}

/* ¿Hay WebGL? Se comprueba UNA vez (crear lienzos de prueba repetidamente fuga contextos) */
const HAY_3D = (typeof Dojo3D!=='undefined') && Dojo3D.disponible();

/* Duración y contenido de cada clase los cuenta el sensei (js/sensei.js); aquí, las estadísticas */
function calcularRacha(ses){
  if(!ses.length) return 0;
  const dias = [...new Set(ses.map(s=>s.fecha))].sort().reverse();
  let racha=0;
  let cursor = new Date(); cursor.setHours(0,0,0,0);
  const hoy = fechaISO(cursor);
  // si la última sesión no es hoy ni ayer, racha rota
  if(dias[0]!==hoy){
    const ayer = new Date(cursor); ayer.setDate(ayer.getDate()-1);
    if(dias[0]!==fechaISO(ayer)) return 0;
    cursor = ayer;
  }
  for(const d of dias){
    if(d===fechaISO(cursor)){ racha++; cursor.setDate(cursor.getDate()-1); }
    else break;
  }
  return racha;
}

/* ============================================================
   REPRODUCTOR DE CLASE
   ============================================================ */
let estado = { pasos:[], i:0, restante:0, intervalo:null, pausado:false, rutina:null, cues:[] };
let vozActiva = localStorage.getItem('dojo_voz')!=='off';

/* Voz híbrida. Orden de preferencia:
   1) Voz del NAVEGADOR en español: se puntúan y gana la más natural (buena local, o una
      neuronal/Google si hay red). Las de red envían el texto al fabricante del navegador.
   2) Si la del navegador falla al hablar (p. ej. voz de servidor sin internet) o no
      hay ninguna en español, se cae al motor propio (meSpeak/eSpeak) de vendor/mespeak,
      que suena más robótico pero funciona SIEMPRE sin conexión. */
const VOZ_OFFLINE_ID = 'es';   // 'es' (España) o 'es-la' (Latinoamérica)
let vozNativa = null;          // SpeechSynthesisVoice en español del navegador, o null
let motorOffline = null;       // null | 'cargando' | 'listo' | 'no'
let colaOffline = [];          // avisos en espera mientras carga el motor
function detectarVozNativa(){
  if(!('speechSynthesis' in window)) return;
  const es = speechSynthesis.getVoices().filter(v => /^es(\b|[-_])/i.test(v.lang));
  // Que suene a persona: 1º una buena voz local, 2º una natural del navegador si hay red, 3º cualquiera.
  // A igualdad, una grave, que es la que le va a este sensei.
  const puntos = v => (/espeak|compact|eloquence/i.test(v.name+v.voiceURI) ? -6 : 0) + (v.localService ? 3 : navigator.onLine ? 2 : -8)
    + (/natural|premium|enhanced|neural|siri/i.test(v.name) ? 4 : /google/i.test(v.name) ? 2 : 0)
    + (/jorge|diego|álvaro|alvaro|pablo|juan|raúl|raul|enrique|carlos|andrés|gonzalo|lorenzo|tomás|male\b/i.test(v.name) && !/female/i.test(v.name) ? 2 : 0);
  vozNativa = es.sort((a,b)=>puntos(b)-puntos(a))[0] || null;
}
if('speechSynthesis' in window){
  detectarVozNativa();
  speechSynthesis.onvoiceschanged = detectarVozNativa;
}

/* ---------------- Sensei conversador (frases) ---------------- */
const FRASES = {
  inicio:['Vamos, tú puedes','Concéntrate y respira','Con energía','Postura firme, mente tranquila',
          'A por ello','Enfócate en la técnica','Cabeza fría, corazón fuerte'],
  animo:['Vamos, tú puedes','Lo estás haciendo muy bien','Mantén la técnica','Respira y sigue',
         'Firme, no aflojes','Cada repetición cuenta','Eso es, sigue así','Fuerza y control',
         'Tu esfuerzo de hoy es tu fuerza de mañana','Domina el movimiento, no lo apresures'],
  final:['Quedan cinco segundos, con toda la fuerza','Últimos segundos, no aflojes','Cinco segundos, dalo todo',
         'Aguanta, ya casi lo logras','Termina fuerte, queda muy poco'],
  descanso:['Recupera el aliento','Buen trabajo, descansa','Respira hondo y relaja los hombros',
            'Bien hecho, toma aire','Suelta la tensión y respira'],
  fin:['Todo trabajo tiene su recompensa','Excelente clase, lo lograste','Gran trabajo de principio a fin',
       'Disciplina y constancia, bien hecho','Hoy fuiste más fuerte que ayer'],
};
const eligeFrase = arr => arr[Math.floor(Math.random()*arr.length)];

/* Programa los avisos de voz que se irán diciendo mientras corre el tiempo */
function construirCues(p){
  const cues = [], animo = ()=>{ const f=eligeFrase(FRASES.animo); return Sensei.nombre && Math.random()<0.3 ? Sensei.nombre+'. '+f : f; };
  if(p.tipo==='ejercicio' && p.ej.reaccion){        // reacción: golpea solo a la voz, a ritmo irregular
    cues.push({at:3, txt:'En guardia, relajado. Golpea solo cuando oigas: ¡ya!'});
    for(let t=8; t<p.dur-3; t+=1.5+Math.random()*3.5) cues.push({at:t, txt:'¡Ya!'});
    return cues;
  }
  if(p.tipo==='ejercicio' && p.ciclo){              // ejercicio contado: el sensei marca el ritmo y lleva la cuenta
    const c=p.ciclo, n=p.reps, ej=p.ej, DECENAS={10:'diez',20:'veinte',30:'treinta',40:'cuarenta',50:'cincuenta',60:'sesenta'};
    cues.push({at:2, txt:`${n} repeticiones. Sigue mi ritmo`});
    ej.instrucciones.slice(0,3).forEach((t,k)=>cues.push({at:c*2.5*(k+1), txt:t}));     // detalles antes de la primera decena
    for(let k=10; k<n; k+=10){
      cues.push({at:c*k, txt:'Van '+(DECENAS[k]||k)+(k*2===n?'. Mitad':'')});
      if(k+5<n-5) cues.push({at:c*(k+5), txt: k===10 ? ej.respiracion : animo()});
    }
    if(n>=15) cues.push({at:c*(n-5), txt:'Quedan cinco, no aflojes'});
    return cues.filter(q=>q.at<p.dur-1).sort((a,b)=>a.at-b.at);
  }
  if(p.tipo==='ejercicio'){
    const ej=p.ej, dur=p.dur;
    let base = [];
    base.push(p.reps ? `${p.reps} repeticiones${ej.pesas?'. Con pesas':''}` : 'Mantén el ritmo');
    if(p.modo && MODOS[p.modo]) base.push(MODOS[p.modo].cue);      // despacio / velocidad / kime
    if(ej.espacio) base.push('Asegúrate de tener unos dos metros libres al frente');
    ej.instrucciones.forEach(t=>base.push(t));      // los detalles, leídos uno a uno
    base.push(animo());
    base.push('🫁'+ej.respiracion);
    // limitar densidad según la duración (deja ~6s al final)
    const maxN = Math.max(2, Math.floor((dur-6)/4));
    if(base.length>maxN) base = base.slice(0,maxN);
    const ini=5, fin=Math.max(ini+1, dur-7);
    base.forEach((txt,k)=>{
      const at = base.length>1 ? ini + k*(fin-ini)/(base.length-1) : ini;
      cues.push({at, txt:txt.replace('🫁','')});
    });
    if(dur>=12) cues.push({at:dur-5, txt:eligeFrase(FRASES.final)});
  } else if(p.tipo==='descanso'){
    if(p.dur>=90) cues.push({at:p.dur-60, txt:'Sigue respirando despacio. Queda un minuto'});
    const sig = estado.pasos[estado.pasos.indexOf(p)+1];
    if(sig && sig.ej) cues.push({at:p.dur-10, txt:'Diez segundos. Vuelve a tu sitio. Siguiente: '+sig.ej.nombre+'.'});
  }
  return cues.sort((a,b)=>a.at-b.at);
}
let usar3D = false;
let fondoGuardado = localStorage.getItem('dojo_fondo')||'auto';
let personajeGuardado = localStorage.getItem('dojo_personaje')||'sensei';
if(typeof Dojo3D!=='undefined'){                    // claves de versiones anteriores → valores actuales
  if(!Dojo3D.fondos[fondoGuardado] || Dojo3D.fondos[fondoGuardado].oculto) fondoGuardado='auto';      // 'auto' = según tu hora
  if(!Dojo3D.personajes[personajeGuardado]) personajeGuardado='sensei';
}
let hudMinimo = localStorage.getItem('dojo_hud')!=='full';           // por defecto, solo el dojo y lo imprescindible

/* Pinta la figura del paso actual: 3D si hay WebGL, si no SVG de respaldo */
function pintarFigura(arquetipo, arte, tempo, p){
  const fig = document.getElementById('figura');
  if(usar3D){
    fig.classList.remove('svg2d');
    const izq = !!(p && p.izq);                      // lado izquierdo: variante espejo si el movimiento la tiene
    if(p && p.ciclo) tempo = p.ciclo / Dojo3D.ciclo(izq ? arquetipo+'_izq' : arquetipo, arte);   // una repetición del personaje = una de la cuenta
    Dojo3D.setTempo(tempo||1); Dojo3D.setEjercicio(arquetipo, arte, izq);
  }
  else { fig.classList.add('svg2d'); fig.innerHTML = figuraSVG(arquetipo); }
}

/* Lista de {id, bloque} de una rutina: el bloque es el título de la parte de la clase
   (Kihon, Kata, Core · serie 2/2…) y se muestra en el HUD para saber dónde estás */
function itemsDeRutina(r, nivel){
  nivel = nivel || nivelActual;
  const item = (s, bloque, seg) => { const {id,modo} = partirId(s); return {id, modo, bloque, seg:seg||null}; };
  if(r.bloques && !r.generar){
    const out=[];
    r.bloques.forEach(b=>{
      if(!bloqueActivo(b, nivel)) return;
      const n = repsBloque(b, nivel);
      const seg = b.seg!==undefined ? b.seg : r.seg;               // bloque (o rutina) por tiempo
      for(let k=0;k<n;k++) b.ids.forEach(s=>out.push(item(s, (b.titulo||'')+(n>1?` · serie ${k+1}/${n}`:''), seg)));
    });
    return out;
  }
  return idsDeRutina(r, nivel).map(s=>{ const ej=POR_ID[partirId(s).id];
    return item(s, (ej && CATEGORIAS[ej.categoria]) ? CATEGORIAS[ej.categoria].nombre : ''); });
}

/* ---------------- Niveles ----------------
   El nivel marca el RITMO de la clase, como en el dojo: al principiante se le da tiempo
   entre técnicas y agua a menudo; al avanzado se le exige encadenar. También escala las
   repeticiones (misma clase, distinta dosis) y el tempo al que se mueve el personaje.  */
const NIVELES = {
  principiante:{nombre:'Principiante', kanji:'初', icono:'🌱',
    desc:'Ritmo pausado: 15 s para colocarte entre técnicas, menos repeticiones, el sensei se mueve despacio y hay agua cada 10–13 min.',
    ritmo:{prep:15, cambio:15, cambioLado:8, descanso:90, descansoDesde:10*60, descansoMax:13*60, sinDescansoFinal:4*60},
    reps:0.7, dur:0.85, tempo:1.3},
  normal:{nombre:'Normal', kanji:'中', icono:'🥋',
    desc:'La clase tal cual: 8 s entre técnicas, repeticiones completas y pausa de agua cada 15–20 min.',
    ritmo:{prep:10, cambio:8, cambioLado:5, descanso:120, descansoDesde:15*60, descansoMax:20*60, sinDescansoFinal:5*60},
    reps:1, dur:1, tempo:1},
  avanzado:{nombre:'Avanzado', kanji:'上', icono:'🔥',
    desc:'Exigente: 5 s entre técnicas, más repeticiones en el mismo tiempo, el sensei va rápido y solo hay agua cada 20–30 min.',
    ritmo:{prep:10, cambio:5, cambioLado:3, descanso:90, descansoDesde:20*60, descansoMax:30*60, sinDescansoFinal:5*60},
    reps:1.25, dur:1, tempo:0.8},
};
let nivelActual = localStorage.getItem('dojo_nivel') || 'normal';
if(!NIVELES[nivelActual]) nivelActual = 'normal';

/* Modos de ejecución de una técnica dentro de la rutina ('id:lento', 'id:rapido', 'id:fuerte'):
   la escalera del dojo — primero despacio (forma), luego a velocidad, al final con kime. */
const MODOS = {
  lento: {suf:'despacio', reps:0.8, dur:1.25, tempo:1.5,
          cue:'Despacio: cuida la postura, el hikite y la mirada. La velocidad viene después'},
  rapido:{suf:'velocidad', reps:1.4, dur:0.9, tempo:0.7,
          cue:'Ahora a velocidad: brazo relajado, sale y vuelve como un látigo'},
  fuerte:{suf:'kime', reps:1, dur:1, tempo:0.9,
          cue:'Con kime: todo relajado y, en el impacto, un instante de tensión total. Kiai en la última'},
};
const redondeaReps = (r,f) => Math.max(4, Math.round(r*f));
const redondeaDur  = (d,f) => Math.max(15, Math.round(d*f/5)*5);
/* Nombre y etiqueta que se muestran para un paso (incluye modo y lado) */
function nombrePaso(p){
  const M = p.modo && MODOS[p.modo];
  return p.ej.nombre + (M ? ' · '+M.suf : '') + (p.suf ? ' · '+p.suf : '');
}
function etiquetaPaso(p){ return p.reps ? `${p.reps} repeticiones` : `${p.dur}s`; }

const LADOS = {der:'Lado derecho', izq:'Lado izquierdo'};
function construirTimeline(items, nivel, rutina){
  nivel = nivel||nivelActual;
  const N = NIVELES[nivel], R = Object.assign({}, N.ritmo);
  if(rutina && rutina.cambio) R.cambio = (typeof rutina.cambio==='object' ? rutina.cambio[nivel] : rutina.cambio) || R.cambio;
  // dosis de cada ítem según nivel y modo: duración, repeticiones y tempo del personaje.
  //  · ejercicio contado (ej.ciclo): siempre sus repeticiones; el nivel solo cambia el ritmo
  //  · ítem por tiempo (it.seg): esos segundos en cualquier nivel, sin contar repeticiones
  const lista = items.map(it=>{
    const ej = POR_ID[it.id]; if(!ej) return null;
    const M = (it.modo && MODOS[it.modo]) || {reps:1, dur:1, tempo:1};
    const tempo = N.tempo*M.tempo*(ej.tempo||1);
    const lados = !ej.lado ? [null] : LADOS[it.modo] ? [LADOS[it.modo]] : [LADOS.der, LADOS.izq];
    if(ej.ciclo && ej.tipo==='reps'){
      const ciclo = ej.ciclo*N.tempo*M.tempo;
      return {it, ej, lados, tempo, ciclo, reps:ej.reps, dur:Math.round(ej.reps*ciclo)};
    }
    if(it.seg) return {it, ej, lados, tempo, reps:null, dur:it.seg};
    return {it, ej, lados, tempo, dur:redondeaDur(ej.duracion, N.dur*M.dur),
            reps: ej.tipo==='reps' ? redondeaReps(ej.reps, N.reps*M.reps) : null};
  }).filter(Boolean);
  const total = lista.reduce((a,x)=>a + x.dur*x.lados.length, 0);
  const pasos = [{tipo:'prep', dur:R.prep, bloque:'Saludo'}];
  let trabajo = 0, desdeDescanso = 0, bloqueAnt = null;
  lista.forEach(x=>{
    const {it, ej} = x;
    if(bloqueAnt!==null){
      const finBloque = it.bloque!==bloqueAnt;
      const quedaClase = total - trabajo >= R.sinDescansoFinal;
      if(quedaClase && ((finBloque && desdeDescanso>=R.descansoDesde) || desdeDescanso>=R.descansoMax)){
        pasos.push({tipo:'descanso', dur:R.descanso, bloque:'Descanso · agua'});
        desdeDescanso = 0;
      } else pasos.push({tipo:'cambio', dur:R.cambio, bloque:it.bloque});
    }
    x.lados.forEach((suf,li)=>{
      if(li>0) pasos.push({tipo:'cambio', dur:R.cambioLado, bloque:it.bloque, lado:true});
      pasos.push({tipo:'ejercicio', ej, dur:x.dur, reps:x.reps, tempo:x.tempo, ciclo:x.ciclo||null, izq:suf===LADOS.izq,
                  modo:it.modo||null, suf, bloque:it.bloque});
      trabajo += x.dur; desdeDescanso += x.dur;
    });
    bloqueAnt = it.bloque;
  });
  return pasos;
}

function iniciarClase(key){
  const r = RUTINAS[key];
  iniciarAudio();           // desbloquea audio con el gesto del usuario
  taiko();                  // el tambor abre la clase
  const alAire = HAY_3D && fondoGuardado!=='auto' && !Dojo3D.fondos[fondoGuardado].paredes;
  const empezar = ()=>{
    estado.pasos = construirTimeline(itemsDeRutina(r), null, r);
    estado.i = 0;
    estado.pausado = false;
    document.getElementById('btn-pausa').textContent = '⏸';
    estado.rutina = {key, nombre:r.nombre, nivel:nivelActual, suelo:!!r.suelo};
    actualizarBotonVoz();
    aplicarHud();
    irA('clase');
    // La misma escena de la conversación: caminas a tu puesto sin cortes (SVG si no hay WebGL)
    usar3D = HAY_3D;
    document.getElementById('btn-fondo').style.display = usar3D?'':'none';
    document.getElementById('btn-personaje').style.display = usar3D?'':'none';
    if(usar3D){
      Dojo3D.visita.mudar(document.getElementById('figura'));
      if(alAire) Dojo3D.setFondo(fondoGuardado);
      Dojo3D.visita.clase();
      volumenJardin(alAire?0.4:0.10, alAire?1:0);
    }
    cargarPaso(0, true);
    arrancarReloj();
    pantallaDespierta(true);
    despertarHud();
  };
  if(alAire) cerrarShoji(empezar); else empezar();      // al jardín se sale cruzando las puertas
}

/* La pantalla no se apaga mientras entrenas (si el navegador lo permite) */
let bloqueoPantalla = null;
async function pantallaDespierta(si){
  try{
    if(si && navigator.wakeLock) bloqueoPantalla = await navigator.wakeLock.request('screen');
    else if(!si && bloqueoPantalla){ const b = bloqueoPantalla; bloqueoPantalla = null; await b.release(); }
  }catch(e){}
}
document.addEventListener('visibilitychange', ()=>{ if(!document.hidden && document.body.classList.contains('en-clase')) pantallaDespierta(true); });

/* Mientras no tocas nada, los controles se desvanecen y queda solo el dojo */
let relojQuieto = null;
function despertarHud(){
  document.body.classList.remove('quieto');
  clearTimeout(relojQuieto);
  relojQuieto = setTimeout(()=>{ if(document.body.classList.contains('en-clase') && !estado.pausado) document.body.classList.add('quieto'); }, 4000);
}
['pointermove','pointerdown','keydown','focusin'].forEach(ev=>document.addEventListener(ev, despertarHud, {passive:true}));

/* Puertas shoji: se cierran (cb en el momento oscuro) y se vuelven a abrir */
function cerrarShoji(cb){
  const sh = document.getElementById('shoji');
  sh.classList.add('activa');
  requestAnimationFrame(()=>requestAnimationFrame(()=>sh.classList.add('cerrada')));
  setTimeout(()=>{ cb(); setTimeout(()=>{ sh.classList.remove('cerrada'); setTimeout(()=>sh.classList.remove('activa'), 900); }, 250); }, 900);
}

/* Modo inmersivo: oculta la guía para dejar solo el dojo, el nombre y el tiempo */
function alternarHud(){
  hudMinimo = !hudMinimo;
  localStorage.setItem('dojo_hud', hudMinimo?'min':'full');
  aplicarHud();
  mostrarToast(hudMinimo ? 'Modo inmersivo' : 'Guía visible');
}
function aplicarHud(){
  document.getElementById('hud').classList.toggle('minimo', hudMinimo);
  document.getElementById('btn-hud').classList.toggle('activo', hudMinimo);
}

/* Atajos de teclado durante la clase */
document.addEventListener('keydown', e=>{
  if(!document.body.classList.contains('en-clase')) return;
  if(e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
  if(Sensei.consultando && e.key.toLowerCase()!=='s') return;        // el teclado es de la conversación
  if(e.code==='Space'){ if(/BUTTON/.test(e.target.tagName||'')) return; e.preventDefault(); alternarPausa(); }
  else if(e.key==='ArrowRight') pasoSiguiente();
  else if(e.key==='ArrowLeft') pasoAnterior();
  else if(e.key.toLowerCase()==='h') alternarHud();
  else if(e.key.toLowerCase()==='s') Sensei.consultar();
});

function arrancarReloj(){
  clearInterval(estado.intervalo);
  estado.intervalo = setInterval(tic, 1000);
}

function tic(){
  if(estado.pausado) return;
  estado.restante--;
  // avisos de voz del sensei según avanza el tiempo
  const dur = estado.pasos[estado.i].dur;
  const transcurrido = dur - estado.restante;
  while(estado.cues.length && transcurrido >= estado.cues[0].at){
    const aviso = estado.cues.shift();
    if(!Sensei.hablando) anunciar(aviso.txt);          // si está conversando contigo, no se interrumpe a sí mismo
  }
  if(estado.restante===6) document.body.classList.remove('ojos-cerrados');
  if(estado.pasos[estado.i].tipo==='descanso' && transcurrido===9 && dur>=45) Sensei.comoVas();
  if(estado.restante <= 3 && estado.restante > 0) golpeMadera();
  if(estado.restante <= 0){
    campana();
    avanzar(1);
    return;
  }
  pintarContador();
}

function cargarPaso(i, anunciar){
  Sensei.cerrarEnClase();
  estado.i = i;
  const p = estado.pasos[i];
  estado.restante = p.dur;
  document.body.classList.toggle('ojos-cerrados', p.tipo==='ejercicio' && /^mokuso/.test(p.ej.id) && p.dur>15);   // cierras los ojos con él
  if(HAY_3D) Dojo3D.visita.marcial(p.tipo==='ejercicio' && (p.ej.categoria==='marcial' || !!p.ej.arte));

  const chip = document.getElementById('chip-categoria');
  const nombre = document.getElementById('ejercicio-nombre');
  const meta = document.getElementById('meta-ejercicio');
  const instr = document.getElementById('instrucciones');
  const resp = document.getElementById('respiracion');
  const sig = document.getElementById('siguiente');
  const cont = document.getElementById('contador');

  const proximo = proximoEjercicio(i);
  cont.className = 'contador';
  document.getElementById('bloque-actual').textContent = p.bloque || '';

  if(p.tipo==='ejercicio'){
    const ej = p.ej, cat = CATEGORIAS[ej.categoria];
    chip.textContent = cat.nombre;
    chip.style.display='';
    repintarFigura(p);
    nombre.textContent = nombrePaso(p);
    meta.innerHTML = etiquetaPaso(p) + (ej.pesas? ' &nbsp;·&nbsp; 🏋️ con pesas':'') + (ej.espacio? ' &nbsp;·&nbsp; ↔️ necesita espacio':'');
    instr.innerHTML = ej.instrucciones.map(t=>`<li>${t}</li>`).join('');
    resp.textContent = '🫁 '+ej.respiracion;
    sig.innerHTML = proximo ? `<span>Después: <b>${proximo}</b></span>` : '<span>Último ejercicio 🎌</span>';
  }
  else if(p.tipo==='prep'){
    chip.style.display='none';
    repintarFigura(p);
    nombre.textContent = 'Rei. Saludamos';
    meta.textContent = `La clase comienza… · Nivel ${NIVELES[nivelActual].nombre.toLowerCase()}`;
    instr.innerHTML = (estado.rutina && estado.rutina.suelo)
      ? '<li>Solo necesitas el suelo: una esterilla o toalla, si tienes</li><li>Deja el agua a mano</li><li>Respira y enfoca</li>'
      : '<li>Colócate en tu metro cuadrado</li><li>Ten el agua y las pesas a mano</li><li>Respira y enfoca</li>';
    resp.textContent = '🙇 Saludo al dojo: enfoca tu mente.';
    sig.innerHTML = proximo ? `<span>Empezamos con: <b>${proximo}</b></span>` : '';
    cont.classList.add('descanso');
  }
  else if(p.tipo==='cambio'){               // transición breve: se lee la siguiente técnica, pero el personaje DESCANSA
    const sigP = estado.pasos[i+1], ej = sigP && sigP.ej;
    chip.textContent = p.lado ? 'Cambia de lado' : 'Siguiente';
    chip.style.display='';
    // se suelta y sacude (en las rutinas de suelo descansa sentado: no hay que levantarse); la técnica arranca con el «¡ya!»
    repintarFigura(p);
    if(ej){
      nombre.textContent = nombrePaso(sigP);
      meta.innerHTML = 'Colócate · ' + etiquetaPaso(sigP) + (ej.pesas? ' &nbsp;·&nbsp; 🏋️ con pesas':'') + (ej.espacio? ' &nbsp;·&nbsp; ↔️ necesita espacio':'');
      instr.innerHTML = ej.instrucciones.map(t=>`<li>${t}</li>`).join('');
      resp.textContent = '🫁 '+ej.respiracion;
    }
    sig.innerHTML = '';
    cont.classList.add('descanso');
  }
  else { // descanso largo (cada 20–30 min de trabajo)
    chip.textContent = 'Descanso';
    chip.style.display='';
    repintarFigura(p);
    nombre.textContent = 'Pausa para el agua';
    meta.textContent = `${Math.round(p.dur/60)} min · llevas ${minutosHechos(i)} min de clase`;
    instr.innerHTML = '<li>Bebe agua a sorbos pequeños</li><li>Camina un poco y sacude brazos y piernas</li><li>Seca el sudor de manos y cara</li><li>Si quieres seguir ya, pulsa ⏭</li>';
    resp.textContent = '🫁 Inhala por la nariz en 4 tiempos, exhala largo por la boca en 6.';
    sig.innerHTML = proximo ? `<span>Al volver: <b>${proximo}</b></span>` : '';
    cont.classList.add('descanso');
  }

  pintarContador();
  pintarProgreso();
  estado.cues = construirCues(p);           // programa los avisos de voz del paso
  if(anunciar) anunciarPaso(p, proximo);
}

/* Lo que hace el sensei en cada paso */
function repintarFigura(p){
  if(!p) return;
  if(p.tipo==='ejercicio'){
    if(usar3D && /^mokuso/.test(p.ej.id)) pintarFigura('seiza', null, 1);              // mokusō: se sienta en seiza contigo
    else pintarFigura(p.ej.arquetipo, p.ej.arte, p.tempo, p);
  }
  else if(p.tipo==='cambio') pintarFigura((estado.rutina && estado.rutina.suelo) ? 'meditacion' : 'soltar', null, 1);
  else if(p.tipo==='prep' && usar3D){                                                 // se saludan: él se inclina y tú también
    pintarFigura('saludo', null, 1); roce();
    setTimeout(()=>Dojo3D.visita.reverencia(0.42, 3.2), 250);
    setTimeout(()=>{ if(estado.pasos[estado.i]===p && document.body.classList.contains('en-clase') && !Sensei.consultando) pintarFigura('hablar', null, 1); }, 3400);
  }
  else if(p.tipo==='descanso' && usar3D) pintarFigura(p.dur>=45 ? 'escuchar' : 'soltar', null, 1);
  else pintarFigura(p.tipo==='prep' ? 'respiracion' : 'meditacion', null, 1);
}

/* El alumno le pide al sensei otro ritmo: se aplica al paso en curso y a todo lo que queda */
function ajustarRitmo(f){
  estado.pasos.forEach((p,k)=>{
    if(k<estado.i) return;
    if(p.tipo==='cambio' && k>estado.i) p.dur = Math.max(4, Math.min(25, Math.round(p.dur*(f>1?1.3:0.75))));
    if(p.tipo!=='ejercicio') return;
    if(p.ciclo){ if(k===estado.i) return; p.ciclo *= f; p.dur = Math.round(p.reps*p.ciclo); }
    p.tempo = Math.max(0.5, Math.min(2.4, p.tempo*f));
  });
}
/* Pausa de agua pedida por el alumno: al volver, se termina lo que quedaba del ejercicio */
function meterDescanso(seg){
  const p = estado.pasos[estado.i], extra = [{tipo:'descanso', dur:seg, bloque:'Descanso · agua'}];
  if(p.tipo==='ejercicio' && estado.restante>=10) extra.push(p.ciclo ? Object.assign({}, p, {reps:Math.max(1,Math.ceil(estado.restante/p.ciclo)), dur:estado.restante, repite:true}) : Object.assign({}, p, {dur:estado.restante, repite:true}));
  estado.pasos.splice(estado.i+1, 0, ...extra);
  avanzar(1);
}
function saltarTecnica(){                                  // salta también el otro lado y sus cambios
  const ej = estado.pasos[estado.i].ej; let k = estado.i+1;
  while(ej && k<estado.pasos.length-1 && (estado.pasos[k].ej===ej || (estado.pasos[k].tipo==='cambio' && estado.pasos[k].lado))) k++;
  avanzar(k-estado.i);
}

function pintarContador(){
  const cont = document.getElementById('contador');
  cont.textContent = formatoTiempo(estado.restante);
  const p = estado.pasos[estado.i];
  if(p.tipo==='ejercicio' && estado.restante<=3){
    cont.classList.remove('descanso'); cont.classList.add('alerta');
  }
  if(p.tipo==='ejercicio' && p.ciclo){               // ejercicio contado: la repetición por la que va el sensei
    const hecha = Math.min(p.reps, Math.floor((p.dur-estado.restante)/p.ciclo)+1);
    document.getElementById('meta-ejercicio').textContent = `Repetición ${hecha} de ${p.reps}`;
  }
  document.getElementById('tiempo-total-restante').textContent = formatoTiempo(tiempoRestanteTotal());
  const trazo = document.getElementById('contador-trazo');          // pincelada que se consume con el tiempo del paso
  trazo.style.transform = `scaleX(${p.dur ? Math.max(0, estado.restante/p.dur) : 0})`;
  trazo.className = p.tipo==='ejercicio' ? (estado.restante<=3 ? 'alerta' : '') : 'calma';
}

function pintarProgreso(){
  const cuenta = l => l.filter(p=>p.tipo==='ejercicio' && !p.repite).length, hechos = cuenta(estado.pasos.slice(0,estado.i+1));
  document.getElementById('paso-total').textContent = cuenta(estado.pasos);
  document.getElementById('paso-actual').textContent = Math.max(1,hechos);
  const pct = (estado.i/(estado.pasos.length-1))*100;
  document.getElementById('progreso-relleno').style.width = pct+'%';
}

function minutosHechos(i){
  return Math.round(estado.pasos.slice(0,i).reduce((a,p)=>a+p.dur,0)/60);
}
function tiempoRestanteTotal(){
  let t = estado.restante;
  for(let k=estado.i+1;k<estado.pasos.length;k++) t += estado.pasos[k].dur;
  return t;
}

function proximoEjercicio(i){
  for(let k=i+1;k<estado.pasos.length;k++)
    if(estado.pasos[k].tipo==='ejercicio'){
      const p = estado.pasos[k], M = p.modo && MODOS[p.modo];
      return p.ej.nombre + (M ? ', '+M.suf : '') + (p.suf? ' ('+p.suf+')':'');
    }
  return null;
}
function avanzar(dir){
  const nuevo = estado.i + dir;
  if(nuevo >= estado.pasos.length){ terminarClase(true); return; }
  if(nuevo < 0){ cargarPaso(0,false); return; }
  cargarPaso(nuevo, true);
}
function pasoSiguiente(){ avanzar(1); }
function pasoAnterior(){ avanzar(-1); }

function alternarPausa(){
  estado.pausado = !estado.pausado;
  document.getElementById('btn-pausa').textContent = estado.pausado ? '▶' : '⏸';
  if(estado.pausado) detenerVoz();
  document.body.classList.remove('ojos-cerrados');
  despertarHud();
}

function terminarClase(completada){
  clearInterval(estado.intervalo);
  detenerVoz();
  pantallaDespierta(false);
  document.body.classList.remove('quieto','ojos-cerrados');
  if(completada){
    const minutos = Math.round(estado.pasos.reduce((a,p)=>a+p.dur,0)/60);
    registrarSesion(estado.rutina, minutos);
    const racha = calcularRacha(leerSesiones()), tecnicas = estado.pasos.filter(p=>p.tipo==='ejercicio' && !p.repite).length;
    taiko(); setTimeout(campana, 350);
    document.getElementById('fin-frase').textContent = eligeFrase(FRASES.fin)+'.';
    document.getElementById('fin-minutos').textContent = minutos;
    document.getElementById('fin-ejercicios').textContent = tecnicas;
    document.getElementById('fin-racha').textContent = racha;
    volverAlDojo();
    Sensei.despedida({key:estado.rutina.key, minutos, tecnicas, racha});      // se despide hablando contigo
    return;
  }
  volverAlDojo('clase');
}
/* De la clase a la conversación, sin salir de la sala */
function volverAlDojo(motivo){
  if(HAY_3D && !Dojo3D.fondos[Dojo3D.fondo].paredes) Dojo3D.setFondo(Sensei.ambiente());
  if(motivo) return irA('inicio', motivo);
  document.querySelectorAll('.vista').forEach(v=>v.classList.toggle('activa', v.id==='vista-inicio'));
  document.body.classList.remove('en-clase'); document.body.classList.add('en-dojo');
}
function abrirComentario(){ prepararOpinion(); document.getElementById('fin-clase').classList.remove('oculto'); }
/* ---------------- Opinión del alumno tras la clase ----------------
   Sin servidor: la opinión se guarda en localStorage y, al enviar, se abre
   un issue de GitHub ya rellenado para que el alumno lo publique.        */
const REPO_OPINION = 'https://github.com/arigatodon/dojo/issues/new';
const LS_OPINION = 'dojo_opiniones';
const opinion = {estrellas:0, intensidad:null};
function prepararOpinion(){
  const ult = leerOpiniones().pop();
  opinion.estrellas = 0; opinion.intensidad = (ult && estado.rutina && ult.fecha===estado.rutina.fin && ult.intensidad) || null;
  document.getElementById('opinion-texto').value = '';
  document.getElementById('opinion-nota').textContent = 'Se abre GitHub para publicarlo. También queda guardado aquí.';
  document.getElementById('opinion-enviar').disabled = false;
  pintarOpinion();
}
function pintarOpinion(){
  document.querySelectorAll('.estrellas button').forEach(b=>{
    const v=+b.dataset.v; b.classList.toggle('on', v<=opinion.estrellas); b.setAttribute('aria-checked', v===opinion.estrellas);
  });
  document.querySelectorAll('.chips-opinion button').forEach(b=>{
    const on = b.dataset.i===opinion.intensidad; b.classList.toggle('on', on); b.setAttribute('aria-checked', on);
  });
}
document.addEventListener('click', e=>{
  const est = e.target.closest('.estrellas button');
  if(est){ opinion.estrellas = +est.dataset.v; pintarOpinion(); return; }
  const chip = e.target.closest('.chips-opinion button');
  if(chip){ opinion.intensidad = opinion.intensidad===chip.dataset.i ? null : chip.dataset.i; pintarOpinion(); }
});
function leerOpiniones(){ try{ return JSON.parse(localStorage.getItem(LS_OPINION))||[]; }catch(e){ return []; } }
/* Una opinión por clase: lo que le dices al sensei y, si quieres, el comentario escrito */
function guardarOpinion(datos){
  const l = leerOpiniones(), id = estado.rutina && estado.rutina.fin || (estado.rutina ? (estado.rutina.fin = new Date().toISOString()) : new Date().toISOString());
  let o = l.find(x=>x.fecha===id);
  if(!o){ o = {fecha:id, clase:(estado.rutina && estado.rutina.nombre)||'Clase', nivel:(estado.rutina && estado.rutina.nivel)||nivelActual, minutos:+document.getElementById('fin-minutos').textContent||0}; l.push(o); }
  Object.entries(datos).forEach(([k,v])=>{ if(v) o[k]=v; });
  try{ localStorage.setItem(LS_OPINION, JSON.stringify(l.slice(-50))); }catch(e){}
}
function enviarOpinion(ev){
  ev.preventDefault();
  const texto = document.getElementById('opinion-texto').value.trim();
  const nota = document.getElementById('opinion-nota');
  if(!opinion.estrellas && !opinion.intensidad && !texto){ nota.textContent = 'Elige unas estrellas o escribe algo antes de enviar.'; return; }
  const INT = {suave:'Suave', justa:'Justa', dura:'Muy dura'};
  const clase = (estado.rutina && estado.rutina.nombre) || 'Clase';
  const minutos = document.getElementById('fin-minutos').textContent;
  guardarOpinion({estrellas:opinion.estrellas, intensidad:opinion.intensidad, texto});
  const titulo = `Opinión: ${clase}` + (opinion.estrellas ? ` · ${'★'.repeat(opinion.estrellas)}` : '');
  const cuerpo = [
    `**Clase:** ${clase} (${minutos} min) · nivel ${NIVELES[(estado.rutina && estado.rutina.nivel) || nivelActual].nombre}`,
    `**Valoración:** ${opinion.estrellas ? opinion.estrellas+'/5' : '—'}`,
    `**Intensidad:** ${opinion.intensidad ? INT[opinion.intensidad] : '—'}`,
    '', texto || '_(sin comentario)_',
  ].join('\n');
  const url = REPO_OPINION + '?labels=feedback&title=' + encodeURIComponent(titulo) + '&body=' + encodeURIComponent(cuerpo);
  window.open(url, '_blank', 'noopener');
  nota.textContent = '¡Gracias! Tu opinión quedó guardada. Publícala en la pestaña de GitHub.';
  document.getElementById('opinion-enviar').disabled = true;
}

function cerrarFin(){
  document.getElementById('fin-clase').classList.add('oculto');
  Sensei.volver('comentario');
}

/* ---------------- Voz del sensei ---------------- */
function anunciarPaso(p, proximo){
  const ant = estado.pasos[estado.i-1];
  if(p.tipo==='ejercicio'){
    // tras un cambio el nombre ya se dijo: solo la señal de empezar
    if(ant && ant.tipo==='cambio') anunciar('¡Ya! '+eligeFrase(FRASES.inicio));
    else anunciar(nombrePaso(p).replace(/ · /g, ', ') + '. ' + eligeFrase(FRASES.inicio));
  }
  else if(p.tipo==='prep'){ anunciar('Kiotsuke. Rei.'); estado.cues.push({at:4, txt:'Onegaishimasu. Empezamos: '+(proximo||'la clase')+'.'}); }
  else if(p.tipo==='cambio') anunciar(p.lado ? 'Cambia de lado' : 'Siguiente: '+(proximo||'').replace(/ · /g,', ')+'.');
  else anunciar(uno_de(['Yame. Descansa. Bebe agua.','Yame. Agua. Respira.']));
}
const uno_de = eligeFrase;
/* Habla el sensei. `fin` se llama cuando termina de decirlo; si la voz está apagada o el navegador
   no avisa, tras el tiempo que se tarda en leerlo. Mueve la boca y muestra el subtítulo. */
let turnoVoz = 0, relojVoz = null;
function anunciar(texto, fin){
  const m = ++turnoVoz, visual = HAY_3D ? Dojo3D.visita : null, leer = 900+texto.length*52;
  clearTimeout(relojVoz);
  const acabar = ()=>{ if(m!==turnoVoz) return; turnoVoz++; clearTimeout(relojVoz); if(visual) visual.hablando(false); if(fin) fin(); };
  if(visual) visual.hablando(true);
  subtitular(texto, leer);
  if(!vozActiva){ relojVoz = setTimeout(acabar, leer); return; }
  const quien = typeof Sensei!=='undefined' ? Sensei.nombre : '', dura = Voz.duracion(texto, quien);
  relojVoz = setTimeout(acabar, 2500+Math.max(dura*1000, texto.length*110));          // red de seguridad: hay navegadores que no avisan del final
  if(Voz.hablar(texto, quien, v=>{ if(visual) visual.boca(v); }, acabar, ()=>{ if(m===turnoVoz) hablarSintetica(texto, acabar, leer, m); })) return;
  hablarSintetica(texto, acabar, leer, m);
}
/* Reserva: si un texto no está grabado, la voz del navegador y, si tampoco, el motor empaquetado */
function hablarSintetica(texto, acabar, leer, m){
  // reintenta detectar la voz del navegador (getVoices puede llegar vacío al inicio)
  if(vozNativa===null) detectarVozNativa();
  if(vozNativa) hablarNativo(texto, acabar, m);
  else hablarOffline(texto, acabar, leer);
}
function subtitular(texto, ms){
  const s = document.getElementById('subtitulo');
  if(!s || document.getElementById('dialogo').classList.contains('ver')) return;
  s.textContent = texto; s.classList.add('ver');
  clearTimeout(s._t); s._t = setTimeout(()=>s.classList.remove('ver'), Math.max(2200, ms+700));
}
function hablarNativo(texto, fin, m){
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(texto);
  u.voice = vozNativa; u.lang = vozNativa.lang || 'es-ES'; u.rate = 0.96; u.pitch = 0.88;      // grave y sin prisa
  u.onend = ()=>fin();
  // si la voz del navegador falla (típico: voz de servidor sin internet), cae al motor offline
  u.onerror = (e)=>{ if((e && /interrupted|canceled/.test(e.error)) || m!==turnoVoz) return;   // lo cancelamos nosotros
    hablarOffline(texto, fin, 900+texto.length*52); };
  speechSynthesis.speak(u);
}

/* --- Motor de voz offline (meSpeak), cargado solo la primera vez que hace falta --- */
const OPC_MESPEAK = { amplitude: 100, pitch: 42, speed: 162 };  // tono firme de sensei
function hablarOffline(texto, fin, leer){
  if(motorOffline === 'listo'){ meSpeak.stop(); meSpeak.speak(texto, OPC_MESPEAK, ok=>{ if(ok && fin) fin(); }); return; }
  if(motorOffline === 'no'){ if(fin) setTimeout(fin, leer||1500); return; }          // no se pudo cargar: solo subtítulos
  colaOffline = [[texto,fin]];                                  // solo interesa el aviso más reciente
  if(motorOffline === 'cargando') return;
  motorOffline = 'cargando';
  cargarScript('vendor/mespeak/mespeak.js', ok1 => {
    if(!ok1){ motorOffline='no'; colaOffline=[]; return; }
    cargarScript('vendor/mespeak/voz-es.js', ok2 => {
      try{
        if(!ok2 || typeof meSpeak==='undefined' || !window.DOJO_MESPEAK) throw 0;
        meSpeak.loadConfig(window.DOJO_MESPEAK.config);
        meSpeak.loadVoice(window.DOJO_MESPEAK.voces[VOZ_OFFLINE_ID]);
        meSpeak.setDefaultVoice(VOZ_OFFLINE_ID);
        motorOffline = 'listo';
        const ult = colaOffline.pop(); colaOffline = [];
        if(ult) meSpeak.speak(ult[0], OPC_MESPEAK, ok=>{ if(ok && ult[1]) ult[1](); });
      }catch(e){ motorOffline='no'; colaOffline=[]; }
    });
  });
}
function cargarScript(src, cb){
  const s = document.createElement('script');
  s.src = src; s.async = true;
  s.onload = ()=>cb(true); s.onerror = ()=>cb(false);
  document.head.appendChild(s);
}
function detenerVoz(){
  turnoVoz++; clearTimeout(relojVoz); Voz.parar(); if(HAY_3D) Dojo3D.visita.hablando(false);
  if('speechSynthesis' in window) speechSynthesis.cancel();
  if(motorOffline === 'listo' && typeof meSpeak!=='undefined') meSpeak.stop();
}
function alternarVoz(){
  vozActiva = !vozActiva;
  localStorage.setItem('dojo_voz', vozActiva?'on':'off');
  actualizarBotonVoz();
  if(!vozActiva){ detenerVoz(); Sensei.callado(); }
}
function actualizarBotonVoz(){
  document.querySelectorAll('[data-voz]').forEach(b=>{ b.textContent = vozActiva ? '🔊' : '🔇'; });
}

/* ---------------- Fondo / personaje 3D ---------------- */
function cambiarFondo(){
  if(!usar3D) return;
  const nombre = Dojo3D.cicloFondo();
  fondoGuardado = Dojo3D.fondo; localStorage.setItem('dojo_fondo', fondoGuardado);
  mostrarToast('Ambiente: '+nombre);
}
function cambiarPersonaje(){
  if(!usar3D) return;
  const nombre = Dojo3D.cicloPersonaje();
  personajeGuardado = Dojo3D.personaje; localStorage.setItem('dojo_personaje', personajeGuardado);
  mostrarToast('Personaje: '+nombre);
}
function mostrarToast(txt){
  const t = document.getElementById('toast');
  t.textContent = txt; t.classList.add('ver');
  clearTimeout(t._tm); t._tm = setTimeout(()=>t.classList.remove('ver'), 1600);
}
window.addEventListener('resize', ()=>{ if(typeof Dojo3D!=='undefined') Dojo3D.resize(); });

/* ============================================================
   SESIONES (almacenamiento + estadísticas)
   ============================================================ */
function leerSesiones(){ try{return JSON.parse(localStorage.getItem('dojo_sesiones'))||[]}catch(e){return []} }
function registrarSesion(rutina, minutos){
  const ses = leerSesiones();
  ses.push({fecha:fechaISO(new Date()), rutina:rutina.key, nombre:rutina.nombre, minutos, nivel:rutina.nivel||nivelActual});
  localStorage.setItem('dojo_sesiones', JSON.stringify(ses));
}

/* ============================================================
   MEDICIONES
   ============================================================ */
const CAMPOS_MED = [
  {k:'peso',u:'kg'},{k:'cintura',u:'cm'},{k:'pecho',u:'cm'},
  {k:'cadera',u:'cm'},{k:'brazo',u:'cm'},{k:'muslo',u:'cm'}
];
function leerMediciones(){ try{return JSON.parse(localStorage.getItem('dojo_mediciones'))||[]}catch(e){return []} }
function guardarMediciones(m){ localStorage.setItem('dojo_mediciones', JSON.stringify(m)); }

function guardarMedicion(ev){
  ev.preventDefault();
  const f = ev.target;
  const reg = {fecha:fechaISO(new Date()), notas:f.notas.value.trim()};
  let alguno=false;
  CAMPOS_MED.forEach(c=>{
    const v = parseFloat(f[c.k].value);
    if(!isNaN(v)){ reg[c.k]=v; alguno=true; }
  });
  if(!alguno){ alert('Anota al menos un valor.'); return; }
  const m = leerMediciones();
  // si ya hay una de hoy, la reemplaza
  const idx = m.findIndex(x=>x.fecha===reg.fecha);
  if(idx>=0) m[idx]=reg; else m.push(reg);
  m.sort((a,b)=>a.fecha.localeCompare(b.fecha));
  guardarMediciones(m);
  f.reset();
  renderMediciones();
}

function borrarMedicion(fecha){
  if(!confirm('¿Borrar la medición del '+fecha+'?')) return;
  guardarMediciones(leerMediciones().filter(m=>m.fecha!==fecha));
  renderMediciones();
}

function renderMediciones(){
  const m = leerMediciones();
  const resumen = document.getElementById('resumen-medicion');
  const hist = document.getElementById('historial-mediciones');
  const graf = document.getElementById('grafico-peso');

  if(!m.length){
    resumen.innerHTML='';
    hist.innerHTML='<p class="vacio">Aún no hay mediciones. Registra la primera arriba.</p>';
    graf.innerHTML='<p class="vacio">Tu progreso de peso aparecerá aquí.</p>';
    return;
  }

  const ultima = m[m.length-1];
  const previa = m.length>1 ? m[m.length-2] : null;
  resumen.innerHTML = CAMPOS_MED.map(c=>{
    if(ultima[c.k]==null) return '';
    let delta='';
    if(previa && previa[c.k]!=null){
      const d = +(ultima[c.k]-previa[c.k]).toFixed(1);
      if(d!==0){
        const baja = d<0;
        delta = `<span class="delta ${baja?'baja':'sube'}">${baja?'▼':'▲'} ${Math.abs(d)}</span>`;
      }
    }
    return `<div class="celda"><b>${ultima[c.k]}</b><span>${c.k} (${c.u})</span>${delta}</div>`;
  }).join('');

  hist.innerHTML = m.slice().reverse().map(r=>{
    const datos = CAMPOS_MED.filter(c=>r[c.k]!=null).map(c=>`${c.k} ${r[c.k]}${c.u}`).join(' · ');
    return `<div class="fila-hist">
      <div><div class="fecha">${fechaBonita(r.fecha)}</div><div class="datos">${datos||'—'}${r.notas?' · “'+r.notas+'”':''}</div></div>
      <button class="borrar" onclick="borrarMedicion('${r.fecha}')" title="Borrar">🗑</button>
    </div>`;
  }).join('');

  graf.innerHTML = graficoPeso(m.filter(r=>r.peso!=null));
}

/* Mini-gráfico SVG de la evolución del peso (área + punto final destacado) */
function graficoPeso(datos){
  if(datos.length<2) return '<p class="vacio">Registra al menos dos pesos para ver la curva.</p>';
  const W=600,H=170,pad=34, base=H-pad;
  const pesos = datos.map(d=>d.peso);
  const min = Math.min(...pesos), max = Math.max(...pesos);
  const rango = (max-min)||1;
  const x = i => pad + i*(W-2*pad)/(datos.length-1);
  const y = v => base - ((v-min)/rango)*(H-2*pad);
  const pts = datos.map((d,i)=>`${x(i)},${y(d.peso)}`).join(' ');
  const area = `${pad},${base} ${pts} ${x(datos.length-1)},${base}`;
  const puntos = datos.map((d,i)=>`<circle cx="${x(i)}" cy="${y(d.peso)}" r="3.5" fill="#b0a392"/>`).join('');
  const ult = datos[datos.length-1];
  const fin = `<circle cx="${x(datos.length-1)}" cy="${y(ult.peso)}" r="6" fill="#e2b449" stroke="#1b1714" stroke-width="2"/>
    <text x="${x(datos.length-1)}" y="${y(ult.peso)-14}" fill="#f7f2e9" font-size="15" font-weight="700" text-anchor="end">${ult.peso}</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
    <defs><linearGradient id="gpeso" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#d8442f" stop-opacity="0.32"/>
      <stop offset="1" stop-color="#d8442f" stop-opacity="0"/>
    </linearGradient></defs>
    <line x1="${pad}" y1="${base}" x2="${W-pad}" y2="${base}" stroke="#352d26" stroke-width="1"/>
    <polygon points="${area}" fill="url(#gpeso)"/>
    <polyline points="${pts}" fill="none" stroke="#d8442f" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
    ${puntos}${fin}
    <text x="6" y="${y(max)+4}" fill="#b0a392" font-size="12">${max}</text>
    <text x="6" y="${y(min)+4}" fill="#b0a392" font-size="12">${min}</text>
  </svg>`;
}

/* ============================================================
   BIBLIOTECA
   ============================================================ */
function renderBiblioteca(){
  const cont = document.getElementById('lista-biblioteca');
  const hay3D = usar3DBib();              // se comprueba UNA sola vez (crea un canvas de prueba)
  let html='';
  Object.entries(CATEGORIAS).forEach(([catKey,cat])=>{
    const ejs = BIBLIOTECA.filter(e=>e.categoria===catKey);
    if(!ejs.length) return;
    html += `<h2 class="grupo-cat"><span class="kanji-cat">${cat.kanji}</span>${cat.nombre}</h2>`;
    html += ejs.map(ej=>{
      const tag = ej.tipo==='reps'?`${ej.reps} reps`:`${ej.duracion}s`;
      const editable = hay3D && Dojo3D.editable(ej.arquetipo, ej.arte);
      const acciones = hay3D ? `
          <div class="acciones-bib">
            <button class="btn-bib" onclick="verEnVisor('${ej.id}')">🥋 Ver en 3D</button>
            ${editable?`<button class="btn-bib editar" onclick="abrirEditor('${ej.id}')">✏️ Ajustar movimiento</button>`:''}
          </div>` : '';
      return `<details class="item-bib">
        <summary>
          <span class="mini">${figuraSVG(ej.arquetipo)}</span>
          ${ej.nombre}
          ${ej.pesas?'<span class="pesas-tag">pesas</span>':''}
          ${ej.espacio?'<span class="pesas-tag espacio-tag">espacio</span>':''}
        </summary>
        <div class="detalle">
          <span class="fig-grande">${figuraSVG(ej.arquetipo)}</span>
          <div class="txt">
            <div class="tag-dur">${tag}${ej.lado?' · por lado':''}</div>
            <ul>${ej.instrucciones.map(t=>`<li>${t}</li>`).join('')}</ul>
            <div class="resp">🫁 ${ej.respiracion}</div>
            ${acciones}
          </div>
        </div>
      </details>`;
    }).join('');
  });
  cont.innerHTML = html;
}

/* ============================================================
   VISOR / EDITOR 3D DE MOVIMIENTOS (desde la Biblioteca)
   ============================================================ */
function usar3DBib(){ return HAY_3D; }

let editorEstado = null;   // {fotograma} cuando el visor está en modo editor

function verEnVisor(id){ abrirVisor(id, false); }
function abrirEditor(id){ abrirVisor(id, true); }

function abrirVisor(id, editar){
  const ej = POR_ID[id]; if(!ej) return;
  const overlay = document.getElementById('visor3d');
  const panel = document.getElementById('visor-panel');
  document.getElementById('visor-titulo').textContent = ej.nombre;
  overlay.classList.remove('oculto');
  Dojo3D.montarEn(document.getElementById('visor-lienzo'), ej.arquetipo, ej.arte);
  requestAnimationFrame(()=>Dojo3D.resize());   // ajusta al tamaño ya visible del overlay

  if(editar && Dojo3D.editable(ej.arquetipo, ej.arte)){
    construirPanelEditor(ej);
  } else {
    editorEstado = null;
    panel.innerHTML = '';   // vacío → el CSS colapsa el panel y el 3D ocupa todo
  }
}

function cerrarVisor(){
  document.getElementById('visor3d').classList.add('oculto');
  Dojo3D.desmontar();
  editorEstado = null;
}

function construirPanelEditor(ej){
  const info = Dojo3D.editarInfo(ej.arquetipo, ej.arte);
  if(!info){ document.getElementById('visor-panel').innerHTML=''; return; }
  editorEstado = { fotograma: 0 };

  const kfBtns = info.fotogramas.map((t,i)=>
    `<button class="kf-btn${i===0?' activo':''}" data-kf="${i}" onclick="editorFotograma(${i})">Fase ${i+1}</button>`
  ).join('');

  const grupos = info.grupos.map(gr=>{
    const filas = gr.items.map(([clave,etq])=>filaSlider(clave,etq,info.rangos)).join('');
    return `<details class="editor-grupo" open><summary>${gr.g}</summary>${filas}</details>`;
  }).join('');

  document.getElementById('visor-panel').innerHTML = `
    <p class="editor-hint">Ajusta cada <b>fase</b> del movimiento y muévete entre ellas. Arrastra el 3D para verlo desde otro ángulo. <b>Guardar</b> lo aplica en toda la app.</p>
    <div class="editor-fotogramas">${kfBtns}</div>
    <div id="editor-sliders">${grupos}</div>
    <div class="editor-acciones">
      <button class="btn-primario" onclick="editorGuardar()">Guardar</button>
      <button class="btn-sec" onclick="editorReproducir()">▶ Ver en bucle</button>
      <button class="btn-sec" onclick="editorRestablecer()">↺ Original</button>
    </div>
    <div id="editor-aviso" style="font-size:.8rem;color:var(--verde);min-height:1.2em;margin-top:.5rem"></div>`;

  editorFotograma(0);
}

function filaSlider(clave, etiqueta, rangos){
  // rango: posiciones root_p* en metros; rotaciones acotadas al rango
  // anatómico de esa articulación (tabla AAOS del motor) si existe
  const esPos = /_(p[xyz])$/.test(clave);
  const r = (rangos && rangos[clave]) || null;
  const min = esPos ? -0.6 : (r ? r[0].toFixed(2) : -3.14);
  const max = esPos ?  0.6 : (r ? r[1].toFixed(2) :  3.14);
  return `<div class="slider-fila">
    <label for="sl_${clave}">${etiqueta}</label>
    <input type="range" id="sl_${clave}" min="${min}" max="${max}" step="0.01"
           oninput="editorSlider('${clave}', this.value)">
    <span class="val" id="val_${clave}">0°</span>
  </div>`;
}

/* Muestra el valor como lo entiende una persona: grados para rotaciones,
   centímetros para desplazamientos del cuerpo */
function valorLegible(clave, v){
  return /_(p[xyz])$/.test(clave) ? Math.round(v*100)+' cm' : Math.round(v*180/Math.PI)+'°';
}

function editorFotograma(i){
  if(!editorEstado) return;
  editorEstado.fotograma = i;
  document.querySelectorAll('.kf-btn').forEach(b=>b.classList.toggle('activo', +b.dataset.kf===i));
  Dojo3D.congelarEnFotograma(i);
  // refresca cada slider con el valor de esta fase
  document.querySelectorAll('#editor-sliders input[type=range]').forEach(inp=>{
    const clave = inp.id.slice(3);
    const v = Dojo3D.valorPose(i, clave);
    inp.value = v;
    document.getElementById('val_'+clave).textContent = valorLegible(clave, +v);
  });
}

function editorSlider(clave, valor){
  if(!editorEstado) return;
  const v = parseFloat(valor);
  Dojo3D.setValorPose(editorEstado.fotograma, clave, v);
  Dojo3D.congelarEnFotograma(editorEstado.fotograma);   // mantén la vista en la fase editada
  document.getElementById('val_'+clave).textContent = valorLegible(clave, v);
}

function editorReproducir(){ Dojo3D.reproducirPreview(); editorAviso('Reproduciendo el movimiento…'); }

function editorAviso(txt){
  const el = document.getElementById('editor-aviso'); if(!el) return;
  el.textContent = txt;
  clearTimeout(el._tm); el._tm = setTimeout(()=>{ el.textContent=''; }, 2400);
}

function editorGuardar(){
  Dojo3D.guardarEdicion();
  editorAviso('Guardado ✓ se usará en tus clases');
}

function editorRestablecer(){
  Dojo3D.restablecerEdicion();
  editorFotograma(editorEstado ? editorEstado.fotograma : 0);
  editorAviso('Restablecido al movimiento original');
}

/* ============================================================
   UTILIDADES
   ============================================================ */
function formatoTiempo(s){
  s = Math.max(0,s|0);
  const m = Math.floor(s/60), seg = s%60;
  return m>0 ? `${m}:${String(seg).padStart(2,'0')}` : String(seg);
}
function fechaISO(d){
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
}
function fechaBonita(iso){
  const [a,m,d]=iso.split('-');
  const meses=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
  return `${d} ${meses[+m-1]} ${a}`;
}

/* Arranque: apareces en la puerta */
actualizarBotonVoz();
Sensei.iniciar();
irA('inicio');
