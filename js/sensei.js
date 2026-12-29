/* ============================================================
   DŌJŌ — la visita y el sensei
   No hay menú: llegas a la puerta, entras, saludas y hablas con
   quien te entrena. Aquí viven la secuencia de llegada, las
   conversaciones (hablando o tocando la respuesta) y lo que el
   sensei recuerda de ti, que se guarda solo en este navegador.
   ============================================================ */
const Sensei = (function(){
  const $ = id => document.getElementById(id);
  const NADA = new Proxy({}, {get:()=>()=>Promise.resolve()});          // sin WebGL la conversación funciona igual
  const V = () => HAY_3D ? Dojo3D.visita : NADA;
  const LS = 'dojo_alumno', PUERTA_Z = 5.4;
  let alumno = {}; try{ alumno = JSON.parse(localStorage.getItem(LS))||{}; }catch(e){}
  const guardar = () => { try{ localStorage.setItem(LS, JSON.stringify(alumno)); }catch(e){} };

  /* Cada conversación tiene un turno. Si empieza otra (o te vas), lo pendiente de la anterior
     nunca se resuelve y ese hilo muere solo. */
  let turno = 0, saltar = null, elegir = null, dentro = false;
  const solo = p => { const m = turno; return new Promise(r=>Promise.resolve(p).then(v=>{ if(m===turno) r(v); })); };
  const espera = ms => solo(new Promise(r=>setTimeout(r,ms)));
  const con = n => n ? ', '+n : '';
  const uno = l => l[Math.floor(Math.random()*l.length)];
  function cortar(){ turno++; saltar = null; elegir = null; callarOido(); detenerVoz(); clearInterval(letras); ocultarCaja(); rotulos(false); }

  /* ---------------- Hora del día → luz del dojo ---------------- */
  function momento(){ const h = new Date().getHours(); return h>=6 && h<17 ? 'dia' : h>=17 && h<20 ? 'tarde' : 'noche'; }
  function ambiente(){                                    // tu ambiente elegido o, si no elegiste, el de tu reloj
    const f = fondoGuardado!=='auto' && HAY_3D && Dojo3D.fondos[fondoGuardado];
    return f && f.paredes ? fondoGuardado : {dia:'madera', tarde:'atardecer', noche:'noche'}[momento()];
  }
  const saludoHora = () => ({dia: new Date().getHours()<13 ? 'Buenos días' : 'Buenas tardes', tarde:'Buenas tardes', noche:'Buenas noches'})[momento()];

  /* ---------------- Caja de diálogo ---------------- */
  let letras = null;
  const ocultarCaja = () => $('dialogo').classList.remove('ver');
  function mostrarTexto(txt){
    const el = $('dialogo-texto'); clearInterval(letras); el.textContent = ''; $('dialogo-lector').textContent = txt;
    let i = 0; letras = setInterval(()=>{ i += 1; el.textContent = txt.slice(0,i); if(i>=txt.length) clearInterval(letras); }, 30);
  }
  function decir(txt, op){
    op = op||{}; const m = turno;
    $('dialogo').classList.add('ver'); $('dialogo-opciones').innerHTML = ''; $('dialogo').classList.add('hablando'); $('subtitulo').classList.remove('ver');
    mostrarTexto(txt);
    if(!op.quieto) V().gesto('hablar');
    return new Promise(res=>{
      let hecho = false;
      const fin = ()=>{ if(hecho || m!==turno) return; hecho = true; saltar = null; clearInterval(letras); $('dialogo-texto').textContent = txt;
        $('dialogo').classList.remove('hablando'); if(!op.quieto) V().gesto('escuchar'); res(); };
      saltar = ()=>{ detenerVoz(); fin(); };
      anunciar(op.voz||txt, ()=>setTimeout(fin, 260));
    });
  }
  /* Ofrece respuestas: se tocan, se eligen con 1-9 o se dicen en voz alta. op: [{t:texto, v:valor, oir:/regex/}] */
  function preguntar(op){
    const m = turno, caja = $('dialogo-opciones'); caja.innerHTML = '';
    $('dialogo').classList.add('ver');
    return new Promise(res=>{
      elegir = o => { if(m!==turno) return; elegir = null; callarOido(); caja.innerHTML = ''; res(o.v); };
      op.forEach((o,i)=>{ const b = document.createElement('button'); b.type = 'button'; b.className = 'respuesta'; b.style.animationDelay = (i*70)+'ms';
        b.textContent = o.t; b.onclick = ()=>elegir && elegir(o); caja.appendChild(b); });
      caja.actuales = op; escucharVoz();
    });
  }
  function pedirNombre(){
    const m = turno, caja = $('dialogo-opciones');
    return new Promise(res=>{
      const f = document.createElement('form'); f.className = 'pedir-nombre'; f.autocomplete = 'off';
      const i = document.createElement('input'); i.type = 'text'; i.maxLength = 18; i.placeholder = 'Tu nombre'; i.setAttribute('aria-label','Tu nombre'); i.value = alumno.nombre||'';
      const b = document.createElement('button'); b.className = 'respuesta'; b.textContent = 'Así me llamo';
      f.append(i,b); f.onsubmit = e=>{ e.preventDefault(); if(m!==turno) return; caja.innerHTML = ''; res(i.value.trim().replace(/\s+/g,' ')); };
      caja.innerHTML = ''; caja.appendChild(f); setTimeout(()=>i.focus({preventScroll:true}),60);
    });
  }

  /* ---------------- Oído: responder hablando (opcional) ----------------
     Usa el reconocimiento del navegador. Está apagado hasta que el alumno toca el micrófono,
     porque en algunos navegadores el audio se procesa en los servidores del fabricante. */
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  let oido = !!Rec && localStorage.getItem('dojo_oido')==='on', rec = null, intentos = 0;
  const limpio = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  function entender(frases, op){
    for(const f of frases){ const t = limpio(f);
      const d = op.find(o=>o.oir && o.oir.test(t)); if(d) return d;
      const n = t.match(/\b(uno|una|primer[ao]?|dos|segund[ao]|tres|tercer[ao]?|cuatro|cuart[ao]|cinco|quint[ao])\b/);
      if(n){ const i = ['un','pr','do','se','tr','te','cu','cu','ci','qu'].indexOf(n[1].slice(0,2)); const k = Math.floor(i/2); if(op[k]) return op[k]; }
      let mejor = null, pts = 0; op.forEach(o=>{ const p = limpio(o.t).split(/\W+/).filter(w=>w.length>3 && t.includes(w)).length; if(p>pts){ pts = p; mejor = o; } });
      if(mejor) return mejor; }
    return null;
  }
  function callarOido(){ if(rec){ const r = rec; rec = null; try{ r.abort(); }catch(e){} } $('btn-oido').classList.remove('oyendo'); }
  function escucharVoz(){
    pintarOido(); if(!oido || !elegir) return; callarOido();
    const m = turno, op = $('dialogo-opciones').actuales||[], r = rec = new Rec(); r.lang = 'es-ES'; r.maxAlternatives = 4; r.interimResults = false;
    r.onresult = e=>{ if(rec!==r || m!==turno) return; const o = entender([...e.results[0]].map(x=>x.transcript), op);
      if(o && elegir) elegir(o); else pista('No te entendí. Dilo de otra forma o toca la respuesta.'); };
    r.onerror = e=>{ if(rec===r && /not-allowed|service-not-allowed|network|audio-capture/.test(e.error)){ oido = false; localStorage.setItem('dojo_oido','off'); pintarOido();
      pista(e.error==='network' ? 'Sin conexión no puedo oírte; toca la respuesta.' : 'El micrófono no está disponible; toca la respuesta.'); } };
    r.onend = ()=>{ if(rec!==r) return; rec = null; $('btn-oido').classList.remove('oyendo'); if(oido && elegir && m===turno && intentos++<4) setTimeout(()=>{ if(elegir && m===turno && !rec) escucharVoz(); }, 250); };
    try{ r.start(); $('btn-oido').classList.add('oyendo'); }catch(e){ rec = null; }
  }
  function alternarOido(){
    if(!Rec) return; oido = !oido; intentos = 0; localStorage.setItem('dojo_oido', oido?'on':'off');
    if(oido){ pista('Te escucho. El reconocimiento lo hace tu navegador y puede usar sus servidores.'); escucharVoz(); } else callarOido();
    pintarOido();
  }
  function pintarOido(){ const b = $('btn-oido'); b.hidden = !Rec; b.classList.toggle('on',oido); b.setAttribute('aria-pressed',oido); }
  function pista(t){ const p = $('dialogo-pista'); p.textContent = t; clearTimeout(p._t); p._t = setTimeout(()=>p.textContent='', 5200); }

  /* ---------------- Rincones del dojo ---------------- */
  function rotulos(si){ const c = $('rotulos'); c.classList.toggle('ver', !!si); }
  function colocarRotulos(){
    const c = $('rotulos'); if(!c.classList.contains('ver')) return;
    const w = c.clientWidth, h = c.clientHeight;
    c.querySelectorAll('[data-ancla]').forEach(b=>{ const p = V().ancla(b.dataset.ancla), an = b.offsetWidth/2+10;
      const x = p.detras ? w-an : Math.max(an, Math.min(w-an, p.x)), y = Math.max(90, Math.min(h*0.5, p.y));
      b.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`; });
  }

  /* ================= LLEGADA ================= */
  function montar(donde){
    if(!HAY_3D) return;
    V().montar($('dojo-3d'), donde, ambiente(), personajeGuardado);
    V().nombre(alumno.nombre); V().alCuadro(colocarRotulos);
    V().eventos.paso = pisada; V().eventos.golpe = latigo;
  }
  function llegar(){                                       // fuera, ante la puerta
    cortar(); dentro = false; montar('fuera'); volumenJardin(0.55,1);
    document.body.classList.add('en-umbral'); $('umbral').classList.add('ver');
    $('umbral-txt').textContent = alumno.nombre ? `${saludoHora()}, ${alumno.nombre}` : 'El dojo está abierto';
  }
  async function entrar(){
    if(!$('umbral').classList.contains('ver')) return;
    cortar(); iniciarAudio(); abrirJardin(momento()); volumenJardin(0.55,1);
    $('umbral').classList.remove('ver'); $('btn-saltar').hidden = false;
    if(HAY_3D){
      await solo(V().caminar([0,1.30,PUERTA_Z+2.6],[0,1.30,PUERTA_Z],4.6,{paso:true}));
      puerta(); V().puertas(true); await espera(1000); volumenJardin(0.28,1);
      await solo(V().caminar([0,1.62,PUERTA_Z-0.75],[0,1.05,-2.2],3.8,{paso:true, escalon:[PUERTA_Z+2.0,PUERTA_Z+0.9]}));
      volumenJardin(0.16,0); roce(); V().cuerpo(true); mostrarSusurro('Al entrar, se saluda');
      await solo(V().reverencia(0.62,3.0)); V().cuerpo(false);
      puerta(); V().puertas(false); V().gesto('escuchar'); V().zoom(36);
      V().sensei(0,-1.05,0,'escuchar');
      await solo(V().caminar([0,1.62,1.0],[0,1.46,-1.05],4.4,{paso:true}));
    }
    $('btn-saltar').hidden = true; document.body.classList.remove('en-umbral'); dentro = true;
    await saludarse(); conversar(true);
  }
  async function saludarse(){ V().gesto('saludo'); roce(); await solo(Promise.all([V().reverencia(0.30,3.2), new Promise(r=>setTimeout(r,HAY_3D?3300:0))])); V().gesto('escuchar'); }
  function mostrarSusurro(t){ const s = $('susurro'); s.textContent = t; s.classList.add('ver'); setTimeout(()=>s.classList.remove('ver'), 2600); }
  function apurar(){ if(saltar) saltar(); else V().apurar(); }

  /* Vuelves de la biblioteca, de las mediciones o de una clase a medias */
  function volver(motivo){
    if(!dentro) return llegar();
    cortar();
    if(motivo==='clase') { V().mudar($('dojo-3d')); V().charla(2.0); V().gesto('escuchar'); } else montar('dentro');
    volumenJardin(0.16,0); conversar(false, motivo);
  }

  /* ================= CONVERSACIONES ================= */
  const diasDesde = iso => Math.round((new Date(fechaISO(new Date())) - new Date(iso))/864e5);
  const QUE = {
    completa:'la clase completa: calentamos, fuerza de todo el cuerpo, algo de técnica y calma',
    express:'algo corto e intenso: calentar, fuerza esencial y estirar',
    suelo:'trabajo de suelo: cincuenta sube y bajas y doce rondas de flexión con abdomen',
    sorprende:'una clase improvisada; ni yo sé todavía qué saldrá',
    karate:'karate, kihon: posturas, puños, bloqueos y patadas. Primero despacio, luego con velocidad',
    karate_kumite:'karate, kumite: entradas, reacción a mi voz y combinaciones',
    karate_cuerpo:'cuerpo fuerte: escaleras de flexiones y saltos, con puños y patadas',
    muaythai:'muay thai: cuerda, sombra, codos, rodillas y patadas',
    taekwondo:'taekwondo: patadas altas, precisión y velocidad',
    kenjutsu:'sable: guardia, desplazamientos y cortes. Trae un palo o un bokken',
  };
  const DUREZA = {completa:2, express:1, suelo:2, karate:2, karate_kumite:3, karate_cuerpo:3, muaythai:3, taekwondo:2, kenjutsu:1};
  const minutosDe = k => Math.round(construirTimeline(itemsDeRutina(RUTINAS[k]), null, RUTINAS[k]).reduce((a,p)=>a+p.dur,0)/60);
  const enPalabras = k => RUTINAS[k].generar ? 'unos cuarenta minutos' : `unos ${minutosDe(k)} minutos`;

  async function conversar(primera, motivo){
    nivelActual = NIVELES[localStorage.getItem('dojo_nivel')] ? localStorage.getItem('dojo_nivel') : 'normal';
    const ses = leerSesiones(), ult = ses[ses.length-1];
    if(!alumno.conocido) await conocerse();
    else if(primera){
      const d = ult ? diasDesde(ult.fecha) : null, n = con(alumno.nombre), N = alumno.nombre ? alumno.nombre+'. ' : '';
      await decir(d===null ? `${saludoHora()}${n}. Volviste. Hoy podemos hacer tu primera clase.`
        : d===0 ? `¿Otra vez hoy${n}? Bien. Pero escucha a tu cuerpo.`
        : d===1 ? `${saludoHora()}${n}. Dos días seguidos. Así se hace un camino.`
        : d<=4 ? `${saludoHora()}${n}. Me alegra verte.`
        : d<=20 ? `${N}${d} días sin verte. No importa: hoy estás aquí.`
        : `${N}Ha pasado tiempo. Empezaremos con calma.`);
    }
    else if(motivo==='clase') await decir(uno(['Está bien parar. Volver también es entrenar.','De acuerdo. Lo dejamos aquí. ¿Qué quieres hacer?']));
    alumno.visita = fechaISO(new Date()); guardar();
    recibir();
  }
  async function conocerse(){
    await decir(`${saludoHora()}. Pasa, te estaba esperando. Yo soy quien entrena a la gente de este dojo.`);
    await decir('¿Cómo te llamas?');
    const n = await pedirNombre();
    alumno.nombre = n; alumno.conocido = true; alumno.desde = fechaISO(new Date()); guardar(); V().nombre(n);
    if(n){ V().caminar([0.35,1.62,0.4],[1.82,1.52,-3.6],1.8,{paso:true}); await decir(`${n}. Mira la pared: tu nombre ya está con los demás.`);
      V().caminar([0,1.62,1.0],[0,1.46,-1.05],1.8,{paso:true}); }
    await decir('¿Has entrenado artes marciales antes?');
    const e = await preguntar([
      {t:'Nunca, empiezo hoy', v:'principiante', oir:/nunca|\bno\b|empiezo|primera vez|cero/},
      {t:'Algo, hace tiempo', v:'normal', oir:/algo|poco|tiempo|\bsi\b/},
      {t:'Sí, entreno con regularidad', v:'avanzado', oir:/regular|siempre|mucho|semana|anos/}]);
    fijarNivel(e);
    await decir({principiante:'Mejor. Sin vicios que corregir. Iremos despacio y tendrás tiempo entre técnica y técnica.',
      normal:'El cuerpo recuerda más de lo que crees. Seguiremos un ritmo normal.',
      avanzado:'Bien. Entonces no te voy a regalar nada: ritmo alto y poca pausa.'}[e]);
  }
  function fijarNivel(k){ nivelActual = k; localStorage.setItem('dojo_nivel', k); }

  async function recibir(){                                // el punto de encuentro: de aquí sale todo
    rotulos(HAY_3D);
    await decir(uno(['¿Qué hacemos hoy?','Dime. ¿Qué necesitas hoy?','¿Entrenamos?']));
    const v = await preguntar([
      {t:'Quiero entrenar. Elige tú', v:'elige', oir:/elige|entren|\bsi\b|vamos|lo que quieras|dale/},
      {t:'Ya sé qué quiero practicar', v:'yo', oir:/ya se|quiero (hacer|practicar)|karate|muay|taek|suelo|sable|escoger/},
      {t:'¿Cómo voy, sensei?', v:'voy', oir:/como voy|progreso|racha/},
      {t:'Cambiar la exigencia', v:'nivel', oir:/exigen|nivel|facil|dificil|dur/}]);
    rotulos(false);
    if(v==='elige') return cuerpoYTiempo();
    if(v==='yo') return elegirArte();
    if(v==='voy'){ await contarProgreso(); return recibir(); }
    await decir(`Ahora te exijo como a ${ {principiante:'quien empieza',normal:'cualquiera',avanzado:'quien lleva años'}[nivelActual] }. ¿Cómo lo quieres?`);
    const k = await preguntar([{t:'Con calma, estoy empezando', v:'principiante', oir:/calma|empez|suave|facil|despacio/},{t:'Ritmo normal', v:'normal', oir:/normal|medio|igual/},{t:'Exígeme de verdad', v:'avanzado', oir:/exige|duro|fuerte|dificil|avanz/}]);
    fijarNivel(k); await decir(uno(['Hecho.','Así será.','De acuerdo.'])); recibir();
  }
  async function cuerpoYTiempo(){
    await decir('Antes dime: ¿cómo llega hoy tu cuerpo?');
    const c = await preguntar([{t:'Con energía', v:3, oir:/energia|bien|fuerte|genial/},{t:'Normal', v:2, oir:/normal|regular|ahi/},{t:'Con cansancio', v:1, oir:/cans|agotad|sueno|poco/},{t:'Me duele algo', v:0, oir:/duele|dolor|lesi/}]);
    if(c===0) return dolor();
    await decir(c===1 ? 'Entonces trabajaremos sin prisa. Moverse poco sigue siendo moverse. ¿Cuánto tiempo tienes?' : '¿Cuánto tiempo tienes?');
    const t = await preguntar([{t:'Unos 20 minutos', v:20, oir:/veinte|20|poco|quince|15/},{t:'Media hora larga', v:36, oir:/media|treinta|30|cuarenta|40/},{t:'Una hora', v:58, oir:/hora|sesenta|60/}]);
    if(c===1) nivelActual = NIVEL_ORDEN[Math.max(0, NIVEL_ORDEN.indexOf(nivelActual)-1)];      // solo por hoy
    proponer(t, c, []);
  }
  async function proponer(t, c, vistas){
    const hechas = leerSesiones().slice(-2).map(s=>s.rutina);
    const k = Object.keys(DUREZA).filter(x=>!vistas.includes(x)).map(x=>[x, Math.abs(minutosDe(x)-t) + (hechas.includes(x)?9:0) + Math.max(0,DUREZA[x]-c)*8 + Math.random()*5]).sort((a,b)=>a[1]-b[1])[0];
    if(!k) return elegirArte();
    await decir(`${vistas.length ? 'Entonces' : 'Hoy haremos'} ${QUE[k[0]]}. ${enPalabras(k[0]).replace(/^u/,'U')}.`);
    const r = await preguntar([{t:'Oss. Empecemos', v:'si', oir:/oss|\bos\b|empe|\bsi\b|vamos|dale|listo/},{t:'Prefiero otra cosa', v:'no', oir:/otra|\bno\b|prefiero|cambi/},{t:'Déjame escoger', v:'yo', oir:/escog|elij|elegir/}]);
    if(r==='si') return empezar(k[0]); if(r==='yo') return elegirArte();
    proponer(t, c, vistas.concat(k[0]));
  }
  async function elegirArte(){
    await decir('Dime qué camino.');
    const a = await preguntar([{t:'Karate', v:'k', oir:/karate/},{t:'Muay thai', v:'muaythai', oir:/muay|tai|thai/},{t:'Taekwondo', v:'taekwondo', oir:/taek|tekuon|tae/},{t:'Sable', v:'kenjutsu', oir:/sable|espada|ken/},{t:'Cuerpo y fuerza', v:'c', oir:/cuerpo|fuerza|gimnas|suelo|abdom/},{t:'Sorpréndeme', v:'sorprende', oir:/sorpr|lo que sea/}]);
    let k = a;
    if(a==='k'){ await decir('¿Qué parte del karate?');
      k = await preguntar([{t:'Kihon: la base', v:'karate', oir:/kihon|base|basic/},{t:'Kumite: combate', v:'karate_kumite', oir:/kumite|comba|pelea/},{t:'Cuerpo fuerte', v:'karate_cuerpo', oir:/cuerpo|fuerte/}]); }
    if(a==='c'){ await decir('¿Cómo quieres trabajarlo?');
      k = await preguntar([{t:'Clase completa', v:'completa', oir:/complet|todo/},{t:'Algo corto', v:'express', oir:/cort|rapid/},{t:'Suelo: pecho y abdomen', v:'suelo', oir:/suelo|pecho|abdom/}]); }
    await decir(`Bien. ${QUE[k][0].toUpperCase()+QUE[k].slice(1)}. ${enPalabras(k).replace(/^u/,'U')}.`);
    const r = await preguntar([{t:'Oss. Empecemos', v:1, oir:/oss|\bos\b|empe|\bsi\b|vamos|dale|listo/},{t:'Otra cosa', v:0, oir:/otra|\bno\b/}]);
    r ? empezar(k) : elegirArte();
  }
  async function dolor(){
    await decir('Dolor no es lo mismo que esfuerzo. Si es agudo, si hay hinchazón o si llevas días así, hoy no se entrena y conviene que lo vea un profesional. ¿Cómo es?');
    const d = await preguntar([{t:'Es leve, puedo moverme', v:1, oir:/leve|poco|mover|suave/},{t:'Mejor no entreno hoy', v:0, oir:/mejor no|\bno\b|agudo|fuerte|mucho/}]);
    if(d){ nivelActual = 'principiante'; await decir('Iremos muy despacio. Si una técnica toca esa zona, sáltala. Si duele más, paras y me lo dices.'); return proponer(20, 1, ['suelo','karate_cuerpo']); }
    await decir('Bien decidido. Eso también es disciplina. Si quieres, siéntate conmigo y respiramos un momento.');
    const r = await preguntar([{t:'Sí, respiremos', v:1, oir:/\bsi\b|respir|vale/},{t:'Me voy a descansar', v:0, oir:/voy|descans|\bno\b/}]);
    r ? empezar('calma') : despedirse();
  }
  async function contarProgreso(){
    const s = leerSesiones(), min = s.reduce((a,x)=>a+(x.minutos||0),0), r = calcularRacha(s), med = leerMediciones().filter(m=>m.peso!=null);
    if(!s.length) return decir('Todavía no hay nada que contar. El camino empieza con una clase.');
    await decir(`Llevas ${s.length===1?'una clase':s.length+' clases'} y ${min} minutos sobre esta madera. ${r>1?`${r} días seguidos. No rompas el hilo.`:r===1?'Hoy es un buen eslabón. Mañana, otro.':'La racha se cortó. Se empieza otra vez, sin drama.'}`,
      {voz:`Esto es lo que llevas sobre esta madera. ${r>1?`${r} días seguidos. No rompas el hilo.`:r===1?'Hoy es un buen eslabón. Mañana, otro.':'La racha se cortó. Se empieza otra vez, sin drama.'}`});
    if(med.length>1){ const d = +(med[med.length-1].peso-med[0].peso).toFixed(1); await decir(`En tu cuaderno, el peso ${d===0?'sigue igual':`cambió ${Math.abs(d).toString().replace('.',',')} kilos ${d<0?'hacia abajo':'hacia arriba'}`} desde la primera medida. Es solo un número entre muchos.`, {voz:'Mira tu cuaderno: ahí está el cambio de peso. Es solo un número entre muchos.'}); }
  }
  async function empezar(k){
    await decir(k==='calma' ? 'Siéntate. No hay nada que hacer bien.' : uno(['Agua a mano. Descalzo si puedes. A tu sitio.','Toma tu lugar en la fila. Agua cerca.','A tu sitio. Aquí dentro solo existe esto.']));
    cortar(); iniciarClase(k);
  }
  async function despedirse(){
    rotulos(false); await decir(uno(['Cuídate. La puerta queda abierta.','Descansa. Nos vemos pronto.'])+' Oss.');
    ocultarCaja(); await saludarse();
    if(HAY_3D){ puerta(); V().puertas(true); V().caminar([0,1.62,3.6],[0,1.45,-1.05],2.4,{paso:true}); await espera(2400); }
    llegar();
  }

  /* ================= DURANTE LA CLASE ================= */
  let enConsulta = false;
  const enClaseYa = () => document.body.classList.contains('en-clase');
  function cerrarEnClase(){ if(!enClaseYa()) return; turno++; saltar = null; elegir = null; callarOido(); clearInterval(letras); ocultarCaja(); enConsulta = false; }
  async function consultar(){                              // «Sensei…»: la clase se detiene y te atiende
    if(enConsulta && estado.pausado){ cerrarEnClase(); alternarPausa(); return; }
    cerrarEnClase(); enConsulta = true; if(!estado.pausado) alternarPausa();
    const p = estado.pasos[estado.i], ej = p.ej;
    await decir(uno(['Dime.','¿Qué pasa?','Te escucho.']));
    const op = [{t:'Más despacio, por favor', v:'lento', oir:/despacio|lento|calma/},{t:'Puedo ir más rápido', v:'rapido', oir:/rapid|mas fuerte|velocid/},{t:'Necesito agua', v:'agua', oir:/agua|descans|parar|pausa/},{t:'Me duele algo', v:'duele', oir:/duele|dolor/},{t:'Quiero terminar', v:'fin', oir:/termin|salir|acab/},{t:'Nada, sigamos', v:'nada', oir:/nada|sig[ao]|continu/}];
    if(ej) op.unshift({t:'¿Cómo se hace?', v:'como', oir:/como|expli|entiend|repit/});
    const v = await preguntar(op);
    if(v==='como'){ for(const t of ej.instrucciones) await decir(t+'.', {quieto:true}); await decir(ej.respiracion+'.', {quieto:true}); }
    else if(v==='lento'){ ajustarRitmo(1.2); await decir('Bajamos el ritmo. La técnica lenta también es técnica.'); }
    else if(v==='rapido'){ ajustarRitmo(0.85); await decir('Bien. Subimos, pero sin perder la forma.'); }
    else if(v==='agua'){ await decir('Un minuto. Sorbos pequeños.'); reanudar(); return meterDescanso(60); }
    else if(v==='fin'){ cerrarEnClase(); estado.pausado = false; return terminarClase(false); }
    else if(v==='duele'){
      await decir('Entonces para esa técnica ahora mismo. Con dolor no se entrena. ¿La saltamos o lo dejamos por hoy?');
      const d = await preguntar([{t:'Saltemos esta', v:1, oir:/salt|siguiente|esta/},{t:'Lo dejamos por hoy', v:0, oir:/dej|hoy|termin/}]);
      if(!d){ cerrarEnClase(); estado.pausado = false; return terminarClase(false); }
      ajustarRitmo(1.15); reanudar(); return saltarTecnica();
    }
    reanudar();
  }
  function reanudar(){ cerrarEnClase(); if(estado.pausado) alternarPausa(); const p = estado.pasos[estado.i]; repintarFigura(p); }
  async function comoVas(){                                // en la pausa de agua se acerca y pregunta; el reloj sigue
    if(!enClaseYa()) return; enConsulta = true;
    await decir(uno(['¿Cómo vas?', `¿Todo bien${con(alumno.nombre)}?`]), {quieto:true});
    const v = await preguntar([{t:'Bien, con ganas', v:1, oir:/bien|ganas|genial/},{t:'Con cansancio', v:0, oir:/cans|muert|agotad/},{t:'Demasiado fácil', v:2, oir:/facil|suave|mas/}]);
    if(v===0) ajustarRitmo(1.15); if(v===2) ajustarRitmo(0.88);
    await decir([ 'Es normal. Aflojo un poco lo que queda. Tú no aflojes la postura.', 'Se nota. Guarda algo para el final.', '¿Fácil? Lo arreglamos ahora.' ][v], {quieto:true});
    cerrarEnClase();
  }

  /* ================= AL TERMINAR ================= */
  async function despedida(d){
    cortar(); V().mudar($('dojo-3d')); V().charla(2.6); await espera(HAY_3D?1500:200); await saludarse();
    await decir(`${uno(['Buen trabajo','Bien hecho','Eso es entrenar'])}${con(alumno.nombre)}. ${d.minutos} minutos. ${d.tecnicas} técnicas.${d.racha>1?` Van ${d.racha} días seguidos.`:''}`);
    if(d.key==='calma'){ await decir('Llévate esta calma fuera.'); return recibir(); }
    await decir('¿Cómo la sentiste?');
    const i = await preguntar([{t:'Suave', v:'suave', oir:/suave|facil/},{t:'Justa', v:'justa', oir:/justa|bien|perfect/},{t:'Muy dura', v:'dura', oir:/dura|dificil|fuerte/}]);
    guardarOpinion({intensidad:i});
    const nivel = localStorage.getItem('dojo_nivel')||'normal', pos = NIVEL_ORDEN.indexOf(nivel);
    const ult = leerOpiniones().slice(-2), dos = ult.length===2 && ult.every(o=>o.intensidad===i && o.nivel===nivel);
    if(dos && ((i==='dura' && pos>0) || (i==='suave' && pos<2))){
      await decir(i==='dura' ? 'Dos clases seguidas muy duras. ¿Bajamos la exigencia una temporada?' : 'Dos clases seguidas suaves. Creo que puedes con más. ¿Subimos?');
      if(await preguntar([{t:'Sí, sensei', v:1, oir:/\bsi\b|vale|claro/},{t:'No, así está bien', v:0, oir:/\bno\b|asi/}])) fijarNivel(NIVEL_ORDEN[pos+(i==='dura'?-1:1)]);
    } else await decir({suave:'Entonces la próxima te pediré más atención en cada detalle.', justa:'Ese es el punto. Ni más ni menos.', dura:'Lo que hoy pesa, mañana sostiene. Bebe agua y duerme bien.'}[i]);
    await decir('¿Algo más?');
    const v = await preguntar([{t:'Hasta la próxima, sensei', v:'adios', oir:/hasta|adios|chao|\bno\b|nada/},{t:'Quiero seguir', v:'mas', oir:/seguir|otra|mas/},{t:'Dejar un comentario', v:'nota', oir:/coment|opini/}]);
    if(v==='adios') return despedirse(); if(v==='mas') return recibir();
    abrirComentario();
  }

  /* ---------------- Controles ---------------- */
  document.addEventListener('keydown', e=>{
    if(/INPUT|TEXTAREA/.test(e.target.tagName||'')) return;
    const umbral = $('umbral').classList.contains('ver') && document.body.classList.contains('en-dojo');
    if(umbral && (e.key==='Enter'||e.code==='Space')){ e.preventDefault(); return entrar(); }
    if(!$('dialogo').classList.contains('ver') && !document.body.classList.contains('en-umbral')) return;
    if(/^[1-9]$/.test(e.key) && elegir){ const o = ($('dialogo-opciones').actuales||[])[+e.key-1]; if(o) elegir(o); }
    else if((e.code==='Space'||e.key==='Enter') && !elegir && !/BUTTON/.test(e.target.tagName||'')){ e.preventDefault(); e.stopImmediatePropagation(); apurar(); }
  }, true);
  function iniciar(){
    $('umbral').addEventListener('click', entrar);
    $('btn-saltar').addEventListener('click', ()=>V().apurar());
    $('dialogo').addEventListener('click', e=>{ if(!e.target.closest('button,input') && saltar) saltar(); });
    $('btn-oido').addEventListener('click', alternarOido); pintarOido();
    $('rotulos').addEventListener('click', e=>{ const b = e.target.closest('button'); if(!b) return;
      if(b.dataset.ir==='salir'){ cortar(); despedirse(); } else irA(b.dataset.ir); });
    if(!HAY_3D) document.querySelectorAll('#rotulos').forEach(r=>r.classList.add('sin3d'));
  }
  const callado = ()=>{ const f = saltar; if(f) setTimeout(()=>{ if(saltar===f) f(); }, 1200); };      // apagaste la voz a media frase: sigue por escrito
  return {iniciar, callado, volver, cortar, consultar, comoVas, cerrarEnClase, despedida, ambiente,
          get consultando(){ return enConsulta; }, get hablando(){ return !!saltar; }, get nombre(){ return alumno.nombre||''; }};
})();
