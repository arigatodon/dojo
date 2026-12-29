/* ============================================================
   DŌJŌ 3D — escena Three.js con personaje articulado dentro de
   un dojo completo (suelo de madera o tatami, shoji retro-
   iluminados, pilares, kamiza con kakejiku, linternas, polvo
   flotando en la luz y sombras reales).
   Diseñado para INTERCAMBIAR personajes y ambientes fácilmente:
     · Dojo3D.personajes : registro de personajes (paletas / modelos)
     · Dojo3D.fondos      : registro de ambientes (dojo de día, de noche, tatami, jardín…)
     · Dojo3D.setPersonaje(clave) / setFondo(clave)
   El personaje por defecto es procedural (sin descargas, gratis).
   Para añadir un modelo .glb: ver nota al final.
   ============================================================ */
const Dojo3D = (function(){
  const TAU = Math.PI*2;
  let renderer, scene, camera, contenedor, raf=null;
  let rig=null, animador=null, t0=0;       // rig = "motor" procedural (fuente del movimiento)
  let glbActivo=null;                       // modelo .glb cargado (si el personaje es 3D)
  let fondoActual='madera', personajeActual='sensei';
  let listo=false;
  /* Cámara: 'yo' (primera persona: tus ojos en la visita y la clase) · 'libre' (órbita con el dedo, Biblioteca/editor) */
  let modoCam='yo', modoLibre=false, az=0.5, el=0.12, arrastrando=false, arrX=0, arrY=0, congelaT=null;
  let reloj=0;                              // segundos desde el arranque (efectos de ambiente)

  /* ---------------- Personajes (paletas) ----------------
     gi: tela · solapa: borde del gi · obi: cinturón · piel · pelo
     capucha: ninja (cabeza cubierta, solo ojos) · calvo: monje · mono: chonmage */
  const personajes = {
    sensei:   {nombre:'Sensei',   gi:0xd8d1c4, solapa:0xcfc7b8, obi:0x141215, piel:0xcf9c72, pelo:0xb9b4ab, detalle:0xe2dbcc, coleta:true, barba:true, humano:'sensei', canas:true},
    karateka: {nombre:'Karateka', gi:0xdcd6ca, solapa:0xcfc7b8, obi:0x17151a, piel:0xd9a87e, pelo:0x1b1512, detalle:0xe2dbcc, hachimaki:0xc8311e, humano:'hombre', tonoPiel:0xf0d3b6},
    ninja:    {nombre:'Ninja',    gi:0x1e2436, solapa:0x2a3149, obi:0xb8321f, piel:0xd4a07a, pelo:0x11131c, detalle:0x2a3149, capucha:true, humano:'hombre', tonoPiel:0xf0d3b6},
    monje:    {nombre:'Monje',    gi:0xb85f2b, solapa:0xd7893f, obi:0xe4b04a, piel:0xc99268, pelo:0x000000, detalle:0x8a4520, calvo:true, humano:'hombre', tonoPiel:0xf0d3b6},
    samurai:  {nombre:'Samurái',  gi:0x2b3a57, solapa:0x3b4d70, obi:0x8e7346, piel:0xd9a87e, pelo:0x14100e, detalle:0x3b4d70, mono:true, humano:'hombre', tonoPiel:0xf0d3b6, tintePelo:0x3a332e},
  };
  /* Compañeros de clase y tu propio cuerpo (no salen en el ciclo 🥷) */
  const reparto = {
    companera: {gi:0xdcd6ca, solapa:0xcfc7b8, obi:0x3d6a48, piel:0xc58c62, pelo:0x1a1210, coleta:true, humano:'mujer', tonoPiel:0xf3dcc6},
    companero: {gi:0xd2cabc, solapa:0xc6bdac, obi:0x2f4a7c, piel:0x8a5a3c, pelo:0x0e0b0a, humano:'companero'},
    alumno:    {gi:0xdad3c6, solapa:0xcfc7b8, obi:0xe9e2d2, piel:0xd2a07a, pelo:0x1a1210, humano:'hombre', tonoPiel:0xf0d3b6},
  };
  // Personajes añadidos con la herramienta tools/incrustar-glb.js (Mixamo, Quaternius…)
  if(window.PERSONAJES_EXTRA) Object.assign(personajes, window.PERSONAJES_EXTRA);

  /* ---------------- Ambientes ----------------
     suelo: 'madera' | 'tatami' | 'grava' | 'liso' · paredes: sala de dojo (shoji, pilares, kamiza)
     luz: sol/luna direccional [color, intensidad, posición] · hemi: [cielo, suelo, intensidad]
     shoji: color del papel y cuánto brilla por detrás · linternas: encendidas (luces puntuales)
     haces: rayos de luz entrando por los shoji · cielo: cúpula de cielo (exterior) · oculto: no entra en el ciclo 🎴 */
  const fondos = {
    madera: {nombre:'Dojo de madera', suelo:'madera', paredes:true, bg:0x0e0a07, niebla:[0x0e0a07, 9, 22],
             luz:[0xffe2bd, 1.35, [3.6,4.4,2.6]], hemi:[0x8b7b67, 0x2a1d14, 0.5], amb:0.14,
             shoji:[0xf7eedb, 0.6], linternas:false, haces:true, exp:1.0},
    noche:  {nombre:'Dojo de noche',  suelo:'madera', paredes:true, bg:0x050506, niebla:[0x050506, 7, 18],
             luz:[0xa9bfe6, 0.34, [-3.2,4.2,2.2]], hemi:[0x46506a, 0x1c130c, 0.24], amb:0.04,
             shoji:[0xdfe6f1, 0.10], linternas:true, haces:false, exp:1.05, papel:0x3d4256, borde:0.45, cieloDe:'noche'},
    atardecer:{nombre:'Dojo al atardecer', suelo:'madera', paredes:true, bg:0x100906, niebla:[0x100906, 9, 24],
             luz:[0xffb777, 1.35, [4.4,3.0,2.4]], hemi:[0x86604c, 0x2a1a12, 0.42], amb:0.10,
             shoji:[0xffcf98, 0.55], linternas:true, haces:true, exp:0.98, cieloDe:'tarde'},
    tatami: {nombre:'Sala de tatami', suelo:'tatami', paredes:true, bg:0x120d09, niebla:[0x120d09, 9, 22],
             luz:[0xfff0d6, 1.2, [2.8,4.6,3.2]], hemi:[0xa89a86, 0x3a3020, 0.5], amb:0.16,
             shoji:[0xf9f2e3, 0.75], linternas:false, haces:true, exp:1.0},
    jardin: {nombre:'Jardín zen',     suelo:'grava', paredes:false, cielo:true, bg:0xbfd0e2, niebla:[0xc9d8e8, 14, 60],
             luz:[0xfff3de, 1.15, [4.5,6.5,3]], hemi:[0xbcd3e8, 0x6b6a55, 0.5], amb:0.1,
             shoji:[0xffffff, 0], linternas:false, haces:false, exp:0.80, borde:0.8},
    zen:    {nombre:'Estudio',        suelo:'liso', paredes:false, bg:0xd6d9d4, niebla:[0xd6d9d4, 8, 30],
             luz:[0xffffff, 1.0, [2.5,4,3]], hemi:[0xffffff, 0x9aa0a6, 0.8], amb:0.25,
             shoji:[0xffffff, 0], linternas:false, haces:false, exp:1.0, oculto:true},
  };

  /* ---------------- Materiales y texturas procedurales ----------------
     Todo se dibuja en canvas al arrancar: ni una imagen que descargar. */
  function lienzo(w,h){ const c=document.createElement('canvas'); c.width=w; c.height=h; return c; }
  function texturaDe(c, rx, ry){
    const t=new THREE.CanvasTexture(c); t.wrapS=t.wrapT=THREE.RepeatWrapping;
    t.repeat.set(rx||1, ry||1); t.anisotropy=4; t.encoding=THREE.sRGBEncoding; return t;
  }
  const aleatorio = (function(){ let s=1234567; return ()=>{ s=(s*1103515245+12345)&0x7fffffff; return s/0x7fffffff; }; })();
  function texMadera(){                                  // tarima pulida: 8 tablas de ~20 cm con veta y juntas
    const W=1024,H=1024,c=lienzo(W,H),g=c.getContext('2d');
    const n=8, alto=H/n;
    for(let i=0;i<n;i++){
      const l=0.80+aleatorio()*0.30, corte=aleatorio()*W;
      for(const [x0,x1,m] of [[0,corte,1],[corte,W,0.88+aleatorio()*0.2]]){
        g.fillStyle=`rgb(${Math.round(124*l*m)},${Math.round(80*l*m)},${Math.round(46*l*m)})`; g.fillRect(x0,i*alto,x1-x0,alto); }
      g.save(); g.beginPath(); g.rect(0,i*alto,W,alto); g.clip();
      for(let k=0;k<46;k++){                              // veta
        g.strokeStyle=`rgba(${aleatorio()<0.25?'220,160,95':'44,24,10'},${0.04+aleatorio()*0.13})`; g.lineWidth=0.6+aleatorio()*2.2;
        const y=(i+aleatorio())*alto, am=2+aleatorio()*7, fr=1+Math.floor(aleatorio()*3), fa=aleatorio()*6; g.beginPath();
        for(let x=0;x<=W;x+=32){ const yy=y+Math.sin(x/W*TAU*fr+fa)*am; x?g.lineTo(x,yy):g.moveTo(x,yy); }
        g.stroke();
      }
      if(aleatorio()<0.5){ const nx=aleatorio()*W, ny=(i+0.3+aleatorio()*0.4)*alto;                     // un nudo de vez en cuando
        for(let r=3;r<20;r+=3){ g.strokeStyle=`rgba(50,26,10,${0.34-r*0.014})`; g.lineWidth=1.6; g.beginPath(); g.ellipse(nx,ny,r*2.1,r*0.8,0,0,TAU); g.stroke(); } }
      g.restore();
      g.fillStyle='rgba(18,9,4,0.8)'; g.fillRect(0,i*alto,W,2.5);
      g.fillStyle='rgba(255,220,170,0.10)'; g.fillRect(0,i*alto+2.5,W,2);
      g.fillStyle='rgba(18,9,4,0.7)'; g.fillRect(corte,i*alto,2.5,alto);
    }
    return c;
  }
  function texTatami(){                                  // dos esteras de 1,82 × 0,91 con ribete de tela
    const W=1024,H=1024,c=lienzo(W,H),g=c.getContext('2d');
    g.fillStyle='#b5a869'; g.fillRect(0,0,W,H); g.fillStyle='rgba(120,120,50,0.10)'; g.fillRect(0,H/2,W,H/2);
    for(let y=0;y<H;y+=4){ g.fillStyle=`rgba(66,58,20,${0.12+((y/4)%2)*0.10})`; g.fillRect(0,y,W,1.4); }
    for(let x=0;x<W;x+=26){ g.fillStyle='rgba(60,52,18,0.10)'; g.fillRect(x,0,1.5,H); }
    for(let i=0;i<420;i++){ g.fillStyle=`rgba(255,240,190,${aleatorio()*0.13})`; g.fillRect(aleatorio()*W, aleatorio()*H, 8+aleatorio()*50, 1.4); }
    g.fillStyle='#23262b';
    g.fillRect(0,0,W,16); g.fillRect(0,H/2-16,W,32); g.fillRect(0,H-16,W,16);
    for(let x=0;x<W;x+=22) for(const y of [6,H/2-8,H/2+8,H-8]){ g.fillStyle='rgba(196,164,92,0.35)'; g.fillRect(x,y-2,9,4); }
    g.fillStyle='rgba(20,16,6,0.6)'; g.fillRect(0,0,3,H);
    return c;
  }
  function texGrava(){                                   // grava rastrillada
    const W=512,H=512,c=lienzo(W,H),g=c.getContext('2d');
    g.fillStyle='#bdb6a6'; g.fillRect(0,0,W,H);
    for(let i=0;i<9000;i++){ const v=130+aleatorio()*90; g.fillStyle=`rgb(${v},${v-4},${v-12})`; g.fillRect(aleatorio()*W, aleatorio()*H, 1.5, 1.5); }
    for(let y=0;y<H;y+=16){ g.fillStyle='rgba(90,84,70,0.35)'; g.fillRect(0,y,W,3); g.fillStyle='rgba(255,255,255,0.25)'; g.fillRect(0,y+5,W,2); }
    return c;
  }
  function texShoji(){                                   // papel washi con celosía de madera
    const W=256,H=512,c=lienzo(W,H),g=c.getContext('2d');
    g.fillStyle='#f6eedc'; g.fillRect(0,0,W,H);
    for(let i=0;i<1400;i++){ g.fillStyle=`rgba(120,100,70,${aleatorio()*0.08})`; g.fillRect(aleatorio()*W, aleatorio()*H, 1+aleatorio()*10, 1); } // fibra
    g.fillStyle='#3a2616';
    for(let x=0;x<=W;x+=W/3) g.fillRect(x-4,0,8,H);
    for(let y=0;y<=H;y+=H/6) g.fillRect(0,y-4,W,8);
    g.fillRect(0,0,W,14); g.fillRect(0,H-14,W,14); g.fillRect(0,0,14,H); g.fillRect(W-14,0,14,H);
    return c;
  }
  function texKakejiku(kanji){                           // pergamino colgante con caligrafía y sello
    const W=256,H=640,c=lienzo(W,H),g=c.getContext('2d');
    g.fillStyle='#4a2c1c'; g.fillRect(0,0,W,H);                      // brocado
    g.fillStyle='#efe4cd'; g.fillRect(28,70,W-56,H-140);             // papel
    for(let i=0;i<600;i++){ g.fillStyle=`rgba(120,90,50,${aleatorio()*0.06})`; g.fillRect(28+aleatorio()*(W-56), 70+aleatorio()*(H-140), 1+aleatorio()*8, 1); }
    g.fillStyle='#161210'; g.textAlign='center'; g.textBaseline='middle';
    g.font='bold 170px "Shippori Mincho","Noto Serif CJK JP","Noto Sans CJK JP","Hiragino Mincho ProN","Yu Mincho",serif';
    g.fillText(kanji, W/2, H/2-20);
    g.fillStyle='#b8321f'; g.fillRect(W-78,H-160,34,34);            // sello
    g.fillStyle='#efe4cd'; g.fillRect(W-70,H-152,18,18);
    return c;
  }
  function texCielo(tipo){                               // cielo de día, al atardecer o de noche con estrellas
    const P={dia:['#6f93c4','#b9cfe4','#e8dcc8','#d6c9b2'], tarde:['#2f3a63','#a8627a','#f0a066','#f7cf94'], noche:['#04060b','#0a0f1a','#151c2b','#20283a']}[tipo||'dia'];
    const c=lienzo(1024,512),g=c.getContext('2d'); const gr=g.createLinearGradient(0,0,0,300);
    gr.addColorStop(0,P[0]); gr.addColorStop(0.45,P[1]); gr.addColorStop(0.82,P[2]); gr.addColorStop(1,P[3]);
    g.fillStyle=gr; g.fillRect(0,0,1024,512);
    if(tipo==='noche') for(let i=0;i<520;i++){ const y=aleatorio()*235, r=aleatorio()<0.06?1.3:0.6; g.fillStyle=`rgba(225,232,255,${(0.25+aleatorio()*0.7)*(1-y/260)})`; g.fillRect(aleatorio()*1024,y,r,r); }
    else for(let i=0;i<34;i++){ const x=aleatorio()*1024, y=120+aleatorio()*120, w=60+aleatorio()*170;           // jirones de nube
      const n=g.createRadialGradient(0,0,0,0,0,1); n.addColorStop(0,tipo==='tarde'?'rgba(255,205,170,0.20)':'rgba(255,255,255,0.26)'); n.addColorStop(1,'rgba(255,255,255,0)');
      g.save(); g.translate(x,y); g.scale(w,7+aleatorio()*9); g.fillStyle=n; g.fillRect(-1,-1,2,2); g.restore(); }
    return c;
  }
  const FUENTE_KANJI='"Shippori Mincho","Noto Serif CJK JP","Noto Sans CJK JP","Hiragino Mincho ProN","Yu Mincho",serif';
  function texRotulo(txt){                               // tablón de la entrada
    const c=lienzo(512,192),g=c.getContext('2d'); g.fillStyle='#6b4525'; g.fillRect(0,0,512,192);
    for(let i=0;i<60;i++){ g.strokeStyle=`rgba(40,20,8,${0.06+aleatorio()*0.14})`; g.lineWidth=1+aleatorio()*2; const y=aleatorio()*192; g.beginPath(); g.moveTo(0,y); g.quadraticCurveTo(256,y+(aleatorio()-0.5)*22,512,y); g.stroke(); }
    g.strokeStyle='#2a170b'; g.lineWidth=12; g.strokeRect(6,6,500,180);
    g.fillStyle='#120b07'; g.textAlign='center'; g.textBaseline='middle'; g.font='bold 128px '+FUENTE_KANJI; g.fillText(txt,256,100); return c;
  }
  function texTejas(){
    const c=lienzo(256,256),g=c.getContext('2d'); g.fillStyle='#2b3036'; g.fillRect(0,0,256,256);
    for(let y=0;y<4;y++) for(let x=0;x<8;x++){ const X=x*32,Y=y*64, gr=g.createLinearGradient(X,0,X+32,0); gr.addColorStop(0,'#15181c'); gr.addColorStop(0.45,'#59616b'); gr.addColorStop(1,'#15181c');
      g.fillStyle=gr; g.fillRect(X,Y,32,60); g.fillStyle='rgba(0,0,0,0.7)'; g.fillRect(X,Y+56,32,8); }
    return c;
  }
  /* Tablillas de madera con los nombres de los alumnos (nafudakake). La primera es la tuya. */
  const NOMBRES=['Aiko','Tomás','Inés','Kenji','Lucía','Mateo','Sakura','Bruno'];
  function pintarTablillas(c, alumno){
    const W=c.width,H=c.height,g=c.getContext('2d'); g.fillStyle='#2b190d'; g.fillRect(0,0,W,H);
    const n=NOMBRES.length+1, an=(W-24)/n;
    [alumno||'', ...NOMBRES].forEach((nom,i)=>{
      const x=12+i*an+5, w=an-10, tu=i===0;
      g.fillStyle=tu&&!nom?'#3a2414':tu?'#e8c98d':'#b98d57'; g.fillRect(x,18,w,H-36);
      g.fillStyle='rgba(255,240,210,0.25)'; g.fillRect(x,18,w,3); g.fillStyle='rgba(20,8,2,0.4)'; g.fillRect(x+w-3,18,3,H-36);
      g.fillStyle=tu?'#8e1f12':'#1a0f08'; g.beginPath(); g.arc(x+w/2,30,3,0,TAU); g.fill();
      const letras=[...nom.toUpperCase()].slice(0,11), paso=Math.min(38,(H-80)/Math.max(1,letras.length));
      g.font=`bold ${Math.min(32,paso*0.95)}px ${FUENTE_KANJI}`; g.textAlign='center'; g.textBaseline='middle';
      letras.forEach((l,k)=>g.fillText(l, x+w/2, 58+k*paso));
    });
  }
  function texHaz(){                                     // rayo de luz (degradado suave)
    const c=lienzo(64,256),g=c.getContext('2d'); const gr=g.createLinearGradient(0,0,64,0);
    gr.addColorStop(0,'rgba(255,235,200,0)'); gr.addColorStop(0.5,'rgba(255,235,200,0.9)'); gr.addColorStop(1,'rgba(255,235,200,0)');
    g.fillStyle=gr; g.fillRect(0,0,64,256);
    const gv=g.createLinearGradient(0,0,0,256); gv.addColorStop(0,'rgba(0,0,0,0)'); gv.addColorStop(0.25,'rgba(0,0,0,0.0)'); gv.addColorStop(1,'rgba(0,0,0,1)');
    g.globalCompositeOperation='destination-out'; g.fillStyle=gv; g.fillRect(0,0,64,256);
    return c;
  }
  function texHoja(){ const c=lienzo(32,32),g=c.getContext('2d'); g.fillStyle='#fff'; g.beginPath(); for(let i=0;i<10;i++){ const a=i/10*TAU+0.5,r=i%2?6:15; g.lineTo(16+Math.cos(a)*r,16+Math.sin(a)*r); } g.fill(); return c; }
  function texPolvo(){
    const c=lienzo(32,32),g=c.getContext('2d'); const gr=g.createRadialGradient(16,16,0,16,16,16);
    gr.addColorStop(0,'rgba(255,240,215,1)'); gr.addColorStop(0.4,'rgba(255,240,215,0.5)'); gr.addColorStop(1,'rgba(255,240,215,0)');
    g.fillStyle=gr; g.fillRect(0,0,32,32); return c;
  }

  const lin = c => new THREE.Color(c).convertSRGBToLinear();   // los hex se escriben en sRGB; el render trabaja en lineal
  function mat(color, opts){ const o=Object.assign({color:lin(color), roughness:0.9, metalness:0.02}, opts||{}); if(o.emissive!=null) o.emissive=lin(o.emissive); return new THREE.MeshStandardMaterial(o); }
  const matTela = c => mat(c, {roughness:0.95});
  const matPiel = c => mat(c, {roughness:0.65});
  function esfera(parent, r, color, x,y,z, sx,sy,sz, material){
    const m = new THREE.Mesh(new THREE.SphereGeometry(r,36,26), material||matTela(color));
    m.position.set(x||0,y||0,z||0); if(sx!==undefined) m.scale.set(sx,sy,sz);
    m.castShadow=true; parent.add(m); return m;
  }
  function bloque(parent, ancho,largo,profundo, color, x,y,z, material){
    const m = new THREE.Mesh(new THREE.BoxGeometry(ancho,largo,profundo), material||matTela(color));
    m.position.set(x||0,y||0,z||0); m.castShadow=true; parent.add(m); return m;
  }
  // miembro: grupo con pivote arriba (la articulación) + cilindro colgando.
  // rManga>0 añade una manga/pernera ancha de tela que cubre la parte alta.
  function miembro(parent, rTop,rBot, largo, color, px,py,pz, material, rManga, largoManga, colorManga){
    const g = new THREE.Group(); g.position.set(px,py,pz);
    esfera(g, rTop*1.08, color, 0,0,0, 1,1,1, material);
    const cil = new THREE.Mesh(new THREE.CylinderGeometry(rTop,rBot,largo,18), material||matTela(color));
    cil.position.y = -largo/2; cil.castShadow=true; g.add(cil);
    if(rManga){
      const manga = new THREE.Mesh(new THREE.CylinderGeometry(rManga, rManga*1.06, largoManga, 18), matTela(colorManga));
      manga.position.y = -largoManga/2; manga.castShadow=true; g.add(manga);
      esfera(g, rManga*1.02, colorManga, 0,0,0);
    }
    parent.add(g); return g;
  }

  /* ---------------- Acabado del personaje ----------------
     · borde(): brillo de contorno (fresnel) añadido al material estándar. Da volumen
       de figura tallada y despega al personaje del fondo; su fuerza depende del
       ambiente (BORDE.value, lo fija aplicarFondo).
     */
  const BORDE = {value:1};
  function borde(m, color, fuerza){
    const uC = {value:lin(color)}, uF = {value:fuerza};
    m.onBeforeCompile = sh=>{
      sh.uniforms.uBordeC = uC; sh.uniforms.uBordeF = uF; sh.uniforms.uBordeG = BORDE;
      sh.fragmentShader = 'uniform vec3 uBordeC; uniform float uBordeF; uniform float uBordeG;\n' +
        sh.fragmentShader.replace('#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n' +
          '  float fres = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);\n' +
          '  totalEmissiveRadiance += uBordeC * (fres*fres*fres) * uBordeF * uBordeG;');
    };
    m.customProgramCacheKey = ()=>'dojo-borde';
    return m;
  }
  /* Tela: además del borde, pliegues largos y trama fina calculados en el sombreador (sin texturas) */
  function telaGi(c, pliegue){
    const alto=(pliegue==null?0.0062:pliegue).toFixed(5);
    const m=borde(mat(c, {roughness:0.95, side:THREE.DoubleSide}), 0xfff2dc, 0.08), base=m.onBeforeCompile;
    m.extensions={derivatives:true};
    m.onBeforeCompile=sh=>{ base(sh);
      sh.vertexShader='varying vec3 vTela;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n  vTela = position;');
      sh.fragmentShader=`varying vec3 vTela;
        float hT(vec3 p){ p=fract(p*0.3183099+0.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        float nT(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
          return mix(mix(mix(hT(i),hT(i+vec3(1,0,0)),f.x),mix(hT(i+vec3(0,1,0)),hT(i+vec3(1,1,0)),f.x),f.y),
                     mix(mix(hT(i+vec3(0,0,1)),hT(i+vec3(1,0,1)),f.x),mix(hT(i+vec3(0,1,1)),hT(i+vec3(1,1,1)),f.x),f.y),f.z); }
        float altoTela(vec3 p){ vec3 q=vec3(p.x*17.0+p.y*7.0, p.y*6.5, p.z*17.0-p.y*4.0)+7.0;
          float n=nT(q)+0.5*nT(q*2.1+3.0); return (1.0-pow(abs(2.0*n/1.5-1.0),1.5))*${alto}; }\n`+
        sh.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        { float h=altoTela(vTela); vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition); float dx=altoTela(vTela+dFdx(vTela))-h, dy=altoTela(vTela+dFdy(vTela))-h;
          vec3 tA=cross(sy,normal), tB=cross(normal,sx); float det=dot(sx,tA);
          vec3 gT=sign(det)*(dx*tA+dy*tB); normal=normalize(abs(det)*normal-gT);
          float t=sin(vTela.y*1900.0)*sin((vTela.x+vTela.z)*1900.0); float lej=clamp(1.0-length(vViewPosition)/2.2,0.0,1.0);
          diffuseColor.rgb*=1.0-0.05*t*lej-0.10*(1.0-h/${alto})*0.6; }`); };
    m.customProgramCacheKey=()=>'dojo-tela'+alto;
    return m;
  }
  const telaLisa = c => borde(mat(c, {roughness:0.80}), 0xfff2dc, 0.14);
  const pielMat  = c => borde(mat(c, {roughness:0.6}), 0xffb08a, 0.22);   // borde cálido: luz que atraviesa la piel

  /* Pieza torneada: perfil [[radio, y], …] girado alrededor del eje Y (y negativa = hacia abajo) */
  function torneado(parent, perfil, material, sx, sz, segs){
    const orden = perfil[perfil.length-1][1] < perfil[0][1] ? perfil.slice().reverse() : perfil;   // de abajo arriba: caras hacia fuera
    const geo = new THREE.LatheGeometry(orden.map(q=>new THREE.Vector2(q[0],q[1])), segs||24);
    const m = new THREE.Mesh(geo, material); m.scale.set(sx||1,1,sz||1);
    m.castShadow=true; parent.add(m); return m;
  }
  /* Cinta plana con grosor que sigue una curva (solapas del gi, puntas del obi).
     pts: puntos; normalDe(p): hacia fuera de la superficie; ancho: número o función(u). */
  function cinta(parent, pts, normalDe, ancho, grosor, material){
    const curva = new THREE.CatmullRomCurve3(pts.map(p=>new THREE.Vector3(p[0],p[1],p[2])));
    const N=24, pos=[], idx=[];
    for(let i=0;i<=N;i++){
      const u=i/N, p=curva.getPointAt(u), d=curva.getTangentAt(u), n=normalDe(p).normalize();
      const lado=new THREE.Vector3().crossVectors(d,n).normalize();
      const w=(typeof ancho==='function'? ancho(u) : ancho)/2;
      for(const [sl,sn] of [[-1,0],[1,0],[1,-1],[-1,-1]]){          // 4 vértices por sección: cara exterior y dorso
        pos.push(p.x+lado.x*w*sl+n.x*grosor*sn, p.y+lado.y*w*sl+n.y*grosor*sn, p.z+lado.z*w*sl+n.z*grosor*sn);
      }
      if(i<N) for(let k=0;k<4;k++){ const a=i*4+k, b=i*4+(k+1)%4, c2=a+4, d2=b+4; idx.push(a,c2,b, b,c2,d2); }
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos,3)); geo.setIndex(idx); geo.computeVertexNormals();
    const m=new THREE.Mesh(geo, material); m.castShadow=true; parent.add(m); return m;
  }

  /* Une las piezas fijas de cada articulación que comparten material: de ~110 mallas por persona a
     ~30. Es lo que permite tener al sensei, a los compañeros y tu propio cuerpo a la vez.
     Lo marcado con userData.vivo se queda suelto porque se anima. */
  function fundirMallas(raiz){
    const grupos=[]; raiz.traverse(o=>{ if(o.isGroup) grupos.push(o); });
    const nm=new THREE.Matrix3(), v=new THREE.Vector3();
    grupos.forEach(g=>{
      const lotes=new Map();
      g.children.forEach(m=>{ if(!m.isMesh || m.userData.vivo || m.children.length || !m.geometry.index) return;
        const k=m.material.uuid+(m.castShadow?'s':''); if(!lotes.has(k)) lotes.set(k,[]); lotes.get(k).push(m); });
      lotes.forEach(lista=>{
        if(lista.length<2) return;
        const pos=[], nor=[], idx=[];
        lista.forEach(m=>{
          m.updateMatrix(); nm.getNormalMatrix(m.matrix);
          const P=m.geometry.attributes.position, N=m.geometry.attributes.normal, I=m.geometry.index.array, base=pos.length/3;
          const espejo=m.matrix.determinant()<0;
          for(let i=0;i<P.count;i++){
            v.fromBufferAttribute(P,i).applyMatrix4(m.matrix); pos.push(v.x,v.y,v.z);
            v.fromBufferAttribute(N,i).applyMatrix3(nm).normalize(); nor.push(v.x,v.y,v.z);
          }
          for(let i=0;i<I.length;i+=3) idx.push(base+I[i], base+I[i+(espejo?2:1)], base+I[i+(espejo?1:2)]);
          g.remove(m); m.geometry.dispose();
        });
        const geo=new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor,3)); geo.setIndex(idx);
        const u=new THREE.Mesh(geo, lista[0].material); u.castShadow=lista[0].castShadow; g.add(u);
      });
    });
  }

  /* ---------------- Cabeza esculpida ----------------
     Una esfera deformada con campanas suaves: mandíbula, nariz, arco de las cejas, cuencas,
     pómulos, boca y mentón. El pelo, la barba y la capucha son «parches» de esa misma
     superficie separados unos milímetros, así que ajustan siempre a la cara. */
  const campana1 = (x,s)=>Math.exp(-x*x/(2*s*s));
  function puntoCabeza(x,y,z,out){                       // (x,y,z) dirección unitaria → punto de la piel
    let px=x*0.079, py=y*0.122, pz=z*0.101;
    if(y<0){ const k=-y; px*=1-0.27*k*k; pz*= z<0 ? 1-0.50*k : 1-0.08*k*k; }
    if(z>0){
      const ax=Math.abs(x);
      const d = 0.021*campana1(x,0.105)*campana1(y+0.17,0.095) + 0.012*campana1(x,0.085)*campana1(y-0.03,0.15)   // nariz
        + 0.0055*campana1(ax-0.30,0.22)*campana1(y-0.24,0.08) - 0.011*campana1(ax-0.41,0.15)*campana1(y-0.06,0.10) // cejas y cuencas
        + 0.006*campana1(ax-0.56,0.16)*campana1(y+0.16,0.13) + 0.006*campana1(x,0.24)*campana1(y+0.47,0.11)       // pómulos y boca
        - 0.004*campana1(x,0.20)*campana1(y+0.64,0.06) + 0.011*campana1(x,0.21)*campana1(y+0.80,0.12);            // surco y mentón
      pz += d*Math.min(1,z*2);
    }
    return (out||new THREE.Vector3()).set(px, py+0.118, pz);
  }
  const enCara = (x,y,fuera)=>{ const p=puntoCabeza(x,y,Math.sqrt(Math.max(0,1-x*x-y*y))); p.z+=fuera||0; return p; };
  // parche entre dos alturas (funciones del ángulo a: 0 = frente, ±π = nuca), separado `sep` de la piel
  function parche(parent, desde, hasta, sep, material, NA, NK){
    NA=NA||64; NK=NK||16; const pos=[], idx=[], p=new THREE.Vector3(), c=new THREE.Vector3(0,0.12,0), n=new THREE.Vector3();
    for(let i=0;i<=NA;i++){ const a=(i/NA*2-1)*Math.PI, aa=Math.abs(a), lo=desde(aa,a), hi=hasta(aa,a);
      for(let k=0;k<=NK;k++){ const u=k/NK, y=Math.min(0.9995,lo+(hi-lo)*u), r=Math.sqrt(1-y*y);
        puntoCabeza(Math.sin(a)*r, y, Math.cos(a)*r, p); n.copy(p).sub(c).normalize(); p.addScaledVector(n, sep(u,a,y));
        pos.push(p.x,p.y,p.z);
        if(i<NA && k<NK){ const q=i*(NK+1)+k; idx.push(q,q+NK+1,q+1, q+1,q+NK+1,q+NK+2); } } }
    const geo=new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos,3)); geo.setIndex(idx); geo.computeVertexNormals();
    const m=new THREE.Mesh(geo, material); m.castShadow=true; parent.add(m); return m;
  }
  const porTramos = pts => a=>{ for(let i=1;i<pts.length;i++) if(a<=pts[i][0]){ const [a0,y0]=pts[i-1],[a1,y1]=pts[i]; const k=(a-a0)/(a1-a0); return y0+(y1-y0)*k*k*(3-2*k); } return pts[pts.length-1][1]; };
  function construirCabeza(cabeza, root, p, M){
    const {tela, piel, pelo, telaObi} = M;
    const geo=new THREE.SphereGeometry(1,64,56), A=geo.attributes.position, q=new THREE.Vector3();
    for(let i=0;i<A.count;i++){ puntoCabeza(A.getX(i),A.getY(i),A.getZ(i),q); A.setXYZ(i,q.x,q.y,q.z); }
    geo.computeVertexNormals();
    const cara=new THREE.Mesh(geo, piel); cara.castShadow=true; cabeza.add(cara);
    const frente = p2=>new THREE.Vector3(p2.x*0.6,0.1,1);
    const curva = (lista,fuera)=>lista.map(([x,y])=>{ const v=enCara(x,y,fuera); return [v.x,v.y,v.z]; });
    // ojos: globo, iris y pupila que siguen al alumno, y párpados que cierran de verdad
    const ojos=[], blanco=mat(0xeee7dc,{roughness:0.25}), iris=mat(0x3a2414,{roughness:0.2}), pupila=mat(0x060505,{roughness:0.1}), brillo=new THREE.MeshBasicMaterial({color:0xffffff});
    const mParpado=pielMat(p.piel); mParpado.side=THREE.DoubleSide;
    [1,-1].forEach(s=>{
      const c=enCara(s*0.41,0.06,-0.0065), ojo=new THREE.Group(); ojo.position.copy(c); cabeza.add(ojo);
      const globo=new THREE.Group(); ojo.add(globo);
      esfera(globo, 0.0128, 0, 0,0,0, 1.12,1,1, blanco); esfera(globo, 0.0062, 0, 0,0,0.0078, 1,1,0.86, iris);
      esfera(globo, 0.0032, 0, 0,0,0.0113, 1,1,0.7, pupila); esfera(globo, 0.0011, 0, 0.002,0.0024,0.0132, 1,1,0.6, brillo);
      const cascara=new THREE.SphereGeometry(0.0142,20,10,0,TAU,0,Math.PI/2);
      const sup=new THREE.Mesh(cascara, mParpado); sup.scale.x=1.14; sup.userData.vivo=true; ojo.add(sup);
      const inf=new THREE.Mesh(cascara, mParpado); inf.scale.x=1.14; inf.rotation.x=Math.PI+0.30; inf.userData.vivo=true; ojo.add(inf);
      sup.rotation.x=-0.34;
      ojos.push({globo, sup});
    });
    root.userData.ojos=ojos;
    const gris=p.barba;
    [1,-1].forEach(s=>cinta(cabeza, curva([[s*0.16,0.23],[s*0.36,0.31],[s*0.62,0.25]],0.0035), frente, u=>0.0095-0.005*u, 0.004, p.capucha?tela:pelo));
    [1,-1].forEach(s=>{ esfera(cabeza, 0.021, p.piel, s*0.080,0.113,-0.006, 0.42,1.45,0.85, piel); esfera(cabeza, 0.010, p.piel, s*0.085,0.092,0.0, 0.6,1,0.9, piel); });   // orejas
    if(!p.capucha){
      // boca: labios e interior; el labio de abajo y el hueco se mueven al hablar
      const mLabio=pielMat(new THREE.Color(p.piel).lerp(new THREE.Color(0x8e3d34),0.38).getHex());
      cinta(cabeza, curva([[-0.25,-0.475],[-0.09,-0.445],[0,-0.455],[0.09,-0.445],[0.25,-0.475]],0.0012), frente, u=>0.0025+0.005*Math.sin(Math.PI*u), 0.004, mLabio);
      const b=enCara(0,-0.49,0), hueco=esfera(cabeza, 0.0125, 0, b.x,b.y-0.002,b.z-0.002, 1.15,0.05,0.32, mat(0x2a0d0b,{roughness:0.8})); hueco.userData.vivo=true;
      const inf=new THREE.Group(); cabeza.add(inf);
      cinta(inf, curva([[-0.21,-0.485],[-0.08,-0.525],[0,-0.53],[0.08,-0.525],[0.21,-0.485]],0.0012), frente, u=>0.0025+0.0065*Math.sin(Math.PI*u), 0.004, mLabio);
      root.userData.boca={hueco, inf};
      [1,-1].forEach(s=>esfera(cabeza, 0.0034, 0, s*0.0065,enCara(0,-0.25).y,enCara(0.05,-0.25).z-0.002, 1.2,0.7,0.8, mat(0x4a2a20)));   // fosas nasales
    }
    if(p.capucha){                                                        // capucha ninja: solo se ve la franja de los ojos
      const sepC=()=>0.0075;
      parche(cabeza, porTramos([[0,0.30],[0.85,0.28],[1.25,-0.97],[Math.PI,-0.97]]), ()=>0.9995, sepC, tela);
      parche(cabeza, ()=>-0.97, porTramos([[0,-0.10],[0.9,-0.10],[1.3,-0.60],[1.6,-0.97],[Math.PI,-0.97]]), u=>0.0075+0.004*Math.sin(Math.PI*u), tela);
    }
    if(!p.calvo && !p.capucha){                                           // pelo: nace en la línea real de la frente, patillas y nuca
      const linea=porTramos(p.barba ? [[0,0.70],[0.35,0.74],[0.75,0.52],[1.2,0.12],[1.5,0.0],[1.85,-0.05],[2.3,-0.42],[Math.PI,-0.52]]
                                    : [[0,0.52],[0.4,0.56],[0.85,0.46],[1.2,0.10],[1.42,-0.12],[1.62,0.06],[1.9,-0.05],[2.3,-0.46],[Math.PI,-0.56]]);
      const vol=p.barba?0.008:0.013;
      pelo.side=THREE.DoubleSide;
      parche(cabeza, linea, ()=>0.9995, (u,a,y)=>0.0015+vol*Math.min(1,u*3.2)+0.0016*Math.sin(a*46+y*5)*Math.min(1,u*4)*(1-u), pelo, 150, 18);
      if(p.coleta){                                                       // recogido en la nuca
        esfera(cabeza, 0.027, 0, 0,0.185,-0.112, 1,1,0.9, pelo);
        cinta(cabeza, [[0,0.185,-0.125],[0.004,0.15,-0.150],[0.006,0.09,-0.150],[0.004,0.03,-0.140]], ()=>new THREE.Vector3(0,0.1,-1), u=>0.034-0.02*u, 0.018, pelo);
      }
      if(p.mono){ const m=new THREE.Mesh(new THREE.CylinderGeometry(0.014,0.020,0.10,12), pelo);     // chonmage doblado al frente
        m.position.set(0,0.255,-0.02); m.rotation.x=1.35; m.castShadow=true; cabeza.add(m); esfera(cabeza, 0.024, 0, 0,0.243,-0.065, 1,1,1, pelo); }
    }
    if(gris){                                                             // barba corta, perilla y bigote canos
      parche(cabeza, a=>a<0.95?-0.985:-0.55, porTramos([[0,-0.62],[0.22,-0.60],[0.42,-0.56],[0.8,-0.50],[0.95,-0.55],[Math.PI,-0.55]]),
        (u,a)=>Math.abs(a)>0.95?-0.004:0.0015+0.0065*Math.sin(Math.PI*Math.min(1,u*1.05))*(1-Math.abs(a)*0.6)+0.0009*Math.sin(a*70), pelo, 160, 10);
      cinta(cabeza, [[0,0.012,0.082],[0,-0.012,0.088],[0,-0.030,0.085],[0,-0.046,0.079]], ()=>new THREE.Vector3(0,0,1), u=>0.046*(1-u)+0.008, 0.018, pelo);
      [1,-1].forEach(s=>cinta(cabeza, curva([[s*0.03,-0.36],[s*0.16,-0.385],[s*0.30,-0.49],[s*0.34,-0.60]],0.0045), frente, u=>0.012-0.006*u, 0.006, pelo));
    }
    if(p.hachimaki){                                                      // cinta en la frente con puntas al viento
      const mh=telaLisa(p.hachimaki); mh.side=THREE.DoubleSide;
      parche(cabeza, a=>0.40-0.06*a, a=>0.60-0.06*a, u=>0.013+0.003*Math.sin(Math.PI*u), mh, 64, 4);
      const n=[0,0.150,-0.108]; esfera(cabeza, 0.014, 0, n[0],n[1],n[2], 1.4,1,0.8, mh);
      cinta(cabeza, [n,[-0.025,0.11,-0.145],[-0.045,0.06,-0.165],[-0.05,0.0,-0.17]], ()=>new THREE.Vector3(1,0,-0.3), u=>0.024-0.006*u, 0.004, mh);
      cinta(cabeza, [n,[0.03,0.10,-0.14],[0.055,0.05,-0.155],[0.075,-0.01,-0.16]], ()=>new THREE.Vector3(1,0,0.3), u=>0.024-0.006*u, 0.004, mh);
    }
  }

  /* ---------------- Construcción del personaje ----------------
     Figura estilizada de gi: tronco en V con pecho y espalda, chaqueta con solapas
     que se CRUZAN sobre el pecho (la izquierda encima), cuello, mangas anchas que
     acaban a media antebrazo con dobladillo, pantalón amplio con bajo, obi de dos
     vueltas con nudo y puntas, manos cerradas con nudillos, pies descalzos, cara
     con ojos que parpadean y peinado según el personaje (hachimaki, chonmage…).
     Las articulaciones y longitudes (j.*) son LAS MISMAS de siempre → todos los
     animadores y el retargeting a .glb siguen valiendo tal cual.                 */
  /* bokken en la mano derecha (solo se muestra en kenjutsu): sale del puño hacia adelante-arriba */
  function ponerBokken(codo, root){
    const bokken = new THREE.Group(); bokken.position.set(0,-0.29,0.02); bokken.rotation.x=-1.0; codo.add(bokken);
    const hoja = new THREE.Mesh(new THREE.CylinderGeometry(0.013,0.018,1.02,10), mat(0x8a5a2e,{roughness:0.6}));
    hoja.position.y=-0.36; hoja.castShadow=true; bokken.add(hoja);
    const tsuba = new THREE.Mesh(new THREE.CylinderGeometry(0.045,0.045,0.012,14), mat(0x3a2616,{roughness:0.7}));
    tsuba.position.y=-0.10; bokken.add(tsuba);
    bokken.visible=false; root.userData.bokken=bokken;
  }
  const UTIL_HUMANO = {lin, borde, cinta, tela:c=>telaGi(c, 0.0016)};       // los pliegues grandes ya vienen en la malla
  function construirPersonaje(p){
    if(typeof Humano!=='undefined' && Humano.hay(p)){ const h=Humano.construir(p, UTIL_HUMANO); ponerBokken(h.userData.j.codoR, h); return h; }
    const root = new THREE.Group();
    const tela = telaGi(p.gi), telaSolapa = telaGi(p.solapa||p.gi), piel = pielMat(p.piel), telaObi = telaLisa(p.obi);
    const pelo = borde(mat(p.pelo||0x1b1512, {roughness:0.55}), 0x9a8a78, 0.35);

    /* --- pelvis, pantalón y obi --- */
    const pelvis = new THREE.Group(); pelvis.position.set(0,0.95,0); root.add(pelvis);
    esfera(pelvis, 0.205, p.gi, 0,-0.03,0, 1.0,0.70,0.74, tela);
    const obi = torneado(pelvis, [[0.206,-0.035],[0.212,-0.02],[0.212,0.08],[0.206,0.095]], telaObi, 1, 0.75, 28); obi.position.y=-0.005;
    const vuelta = new THREE.Mesh(new THREE.TorusGeometry(0.212,0.004,6,40), mat(0x000000,{roughness:1, transparent:true, opacity:0.35}));
    vuelta.rotation.x=Math.PI/2; vuelta.scale.set(1,0.75,1); vuelta.position.y=0.03; pelvis.add(vuelta);   // raya entre las dos vueltas
    const nudo = esfera(pelvis, 0.045, p.obi, 0.03,0.03,0.158, 1.25,0.95,0.55, telaObi);
    const zObi = p=>new THREE.Vector3(0,0,1).add(new THREE.Vector3(p.x*0.4,0,0));
    cinta(pelvis, [[0.02,0.02,0.170],[-0.02,-0.06,0.178],[-0.055,-0.15,0.176],[-0.07,-0.23,0.168]], zObi, u=>0.05+0.008*u, 0.012, telaObi);
    cinta(pelvis, [[0.05,0.02,0.170],[0.08,-0.05,0.174],[0.10,-0.13,0.166],[0.115,-0.20,0.155]], zObi, u=>0.05+0.008*u, 0.012, telaObi);
    nudo.rotation.z=0.2;

    /* --- tronco (chaqueta) --- */
    const torso = new THREE.Group(); torso.position.set(0,0.06,0); pelvis.add(torso);
    const PERFIL_T = [[0.150,-0.15],[0.172,-0.07],[0.188,0.02],[0.197,0.10],[0.215,0.20],[0.240,0.30],[0.254,0.37],[0.250,0.43],[0.222,0.485],[0.150,0.53],[0.078,0.565]];
    const SZ = 0.64;                                     // el tronco es más plano de delante a atrás
    const tronco = torneado(torso, PERFIL_T, tela, 1.0, SZ, 30); tronco.userData.vivo=true;
    root.userData.pecho = tronco;                        // respira (escala) en cada cuadro
    esfera(torso, 0.25, p.gi, 0,0.432,-0.012, 1.17,0.37,0.46, tela);                       // trapecios / hombros
    esfera(torso, 0.20, p.gi, 0,0.33,-0.035, 1.05,0.85,0.55, tela);                       // espalda (dorsales)
    // superficie del tronco: z delantera para (x,y), para pegar solapas y la piel del pecho
    const radioT = y=>{ for(let i=1;i<PERFIL_T.length;i++){ const a=PERFIL_T[i-1], b=PERFIL_T[i];
        if(y<=b[1]){ const k=(y-a[1])/((b[1]-a[1])||1); return a[0]+(b[0]-a[0])*Math.max(0,Math.min(1,k)); } } return PERFIL_T[PERFIL_T.length-1][0]; };
    const zFrente = (x,y)=> SZ*Math.sqrt(Math.max(0.0004, radioT(y)*radioT(y)-x*x));
    const normalT = q=>{ const r=radioT(q.y); return new THREE.Vector3(q.x/(r*r), 0.15, q.z/(SZ*SZ*r*r)); };
    const trazo = (x0,y0,x1,y1,dz)=>{ const out=[]; for(let i=0;i<=6;i++){ const k=i/6, x=x0+(x1-x0)*k, y=y0+(y1-y0)*k;
        out.push([x, y, zFrente(x,y)+dz]); } return out; };
    // piel del pecho en la V (bajo las solapas)
    // polygonOffset: estas capas finas ganan al tronco que tienen justo debajo (sin parpadeo ni dientes)
    const encima = (m,f)=>{ const c=m.clone(); c.onBeforeCompile=m.onBeforeCompile; c.customProgramCacheKey=m.customProgramCacheKey;
      c.polygonOffset=true; c.polygonOffsetFactor=-f; c.polygonOffsetUnits=-f*2; return c; };
    cinta(torso, trazo(0,0.30,0,0.53,0.007), normalT, u=>0.02+0.14*u, 0.005, encima(piel,2));
    // solapas: la derecha por debajo, la izquierda (x>0 = izquierda del personaje) encima
    cinta(torso, trazo(-0.085,0.55,0.105,0.0,0.016), normalT, 0.062, 0.013, encima(telaSolapa,4));
    cinta(torso, trazo(0.085,0.55,-0.115,0.0,0.031), normalT, 0.064, 0.013, encima(telaSolapa,6));
    // cuello de la chaqueta por detrás de la nuca
    const cuelloGi = new THREE.Mesh(new THREE.TorusGeometry(0.088,0.02,8,24,Math.PI*1.15), telaSolapa);
    cuelloGi.rotation.x=Math.PI/2; cuelloGi.rotation.z=Math.PI*1.075; cuelloGi.scale.set(1,0.78,1.5); cuelloGi.position.set(0,0.545,-0.012);
    cuelloGi.castShadow=true; torso.add(cuelloGi);

    /* --- cuello y cabeza --- */
    const cuello = new THREE.Group(); cuello.position.set(0,0.52,0); torso.add(cuello);
    torneado(cuello, [[0.058,-0.02],[0.056,0.05],[0.060,0.11],[0.05,0.14]], piel, 1, 1, 16);
    const cabeza = new THREE.Group(); cabeza.position.set(0,0.10,0); cabeza.scale.setScalar(1.07); cuello.add(cabeza);
    construirCabeza(cabeza, root, p, {tela, piel, pelo, telaObi});

    /* --- brazos: manga ancha hasta media antebrazo, antebrazo, puño --- */
    const manos=[]; root.userData.manos=manos;
    function brazo(s){
      const hombro = new THREE.Group(); hombro.position.set(s*0.27,0.46,0); torso.add(hombro);
      esfera(hombro, 0.080, p.gi, -s*0.030,-0.030,0, 1.12,0.86,1, tela);                                // deltoides con la tela
      torneado(hombro, [[0.001,0.046],[0.040,0.036],[0.068,0.010],[0.080,-0.035],[0.083,-0.12],[0.086,-0.22],[0.086,-0.30]], tela, 1, 1, 20);
      const codo = new THREE.Group(); codo.position.set(0,-0.30,0); hombro.add(codo);
      esfera(codo, 0.085, p.gi, 0,0,0, 1,1,1, tela);
      torneado(codo, [[0.086,0.0],[0.090,-0.07],[0.095,-0.12]], tela, 1, 1, 20);             // manga que sigue al antebrazo
      torneado(codo, [[0.095,-0.118],[0.097,-0.13],[0.091,-0.142],[0.050,-0.142]], telaSolapa, 1, 1, 20);  // dobladillo
      torneado(codo, [[0.047,-0.02],[0.052,-0.10],[0.054,-0.15],[0.046,-0.215],[0.040,-0.245],[0.036,-0.255]], piel, 1, 1, 16);
      const puno = new THREE.Group(); puno.position.set(0,-0.295,0.008); codo.add(puno);
      esfera(puno, 0.044, p.piel, 0,0.008,0, 0.82,1.0,1.05, piel);                         // dorso
      for(let i=0;i<4;i++){                                                                // cuatro dedos cerrados: nudillo y falange
        const z=0.030-i*0.0195;
        esfera(puno, 0.0135, p.piel, s*0.012,-0.034,z, 1.25,0.95,0.82, piel);
        esfera(puno, 0.0125, p.piel, -s*0.020,-0.022,z, 1.0,1.25,0.82, piel);
      }
      esfera(puno, 0.0135, p.piel, -s*0.022,-0.012,0.040, 1.0,1.5,0.9, piel);              // pulgar sobre los dedos
      // mano abierta: palma hacia el muslo, dedos juntos (saludo, conversación, apoyos)
      const abierta = new THREE.Group(); abierta.position.copy(puno.position); codo.add(abierta); abierta.visible=false;
      esfera(abierta, 0.044, p.piel, 0,-0.004,0, 0.46,1.05,0.92, piel);
      for(let i=0;i<4;i++){
        const largo=[0.068,0.076,0.071,0.056][i], z=0.028-i*0.0185;
        const d=new THREE.Mesh(new THREE.CylinderGeometry(0.0092,0.0074,largo,10), piel); d.position.set(-s*0.003,-0.036-largo/2,z); d.rotation.x=(1.5-i)*0.05; d.castShadow=true; abierta.add(d);
        esfera(abierta, 0.0076, p.piel, -s*0.003,-0.036-largo,z-(1.5-i)*0.0018, 1,1,1, piel);
      }
      const pg=new THREE.Mesh(new THREE.CylinderGeometry(0.0105,0.0085,0.055,10), piel); pg.position.set(-s*0.006,-0.022,0.048); pg.rotation.x=-0.62; abierta.add(pg);
      esfera(abierta, 0.0088, p.piel, -s*0.006,-0.044,0.064, 1,1,1, piel);
      manos.push({puno, abierta});
      return {hombro,codo};
    }
    const bl=brazo(1), br=brazo(-1);

    /* --- piernas: pantalón amplio con bajo, tobillo y pie descalzo --- */
    function pierna(s){
      const cadera = new THREE.Group(); cadera.position.set(s*0.12,-0.04,0); pelvis.add(cadera);
      esfera(cadera, 0.112, p.gi, 0,0,0, 1,1,1, tela);
      torneado(cadera, [[0.110,0.0],[0.115,-0.08],[0.108,-0.26],[0.101,-0.46]], tela, 1, 1, 22);
      const rodilla = new THREE.Group(); rodilla.position.set(0,-0.46,0); cadera.add(rodilla);
      esfera(rodilla, 0.100, p.gi, 0,0,0, 1,1,1, tela);
      torneado(rodilla, [[0.104,0.0],[0.100,-0.14],[0.103,-0.30],[0.109,-0.36]], tela, 1, 1, 22);
      torneado(rodilla, [[0.109,-0.355],[0.112,-0.365],[0.106,-0.378],[0.052,-0.378]], telaSolapa, 1, 1, 22);  // bajo
      torneado(rodilla, [[0.05,-0.33],[0.052,-0.39],[0.047,-0.42],[0.03,-0.44]], piel, 1, 1, 14);             // tobillo
      esfera(rodilla, 0.058, p.piel, 0,-0.445,0.055, 0.92,0.52,1.95, piel);                // pie
      esfera(rodilla, 0.045, p.piel, 0,-0.448,-0.03, 1,0.75,1, piel);                      // talón
      esfera(rodilla, 0.042, p.piel, s*0.008,-0.455,0.155, 1.3,0.62,0.95, piel);           // dedos
      return {cadera,rodilla};
    }
    const pl=pierna(1), pr=pierna(-1);

    ponerBokken(br.codo, root);

    const j = {root,pelvis,torso,cuello,cabeza,
               hombroL:bl.hombro,codoL:bl.codo,hombroR:br.hombro,codoR:br.codo,
               caderaL:pl.cadera,rodillaL:pl.rodilla,caderaR:pr.cadera,rodillaR:pr.rodilla};
    root.userData.j = j;
    fundirMallas(root);
    root.reset = function(){
      root.position.set(0,0,0); root.rotation.set(0,0,0);
      for(const k in j){ j[k].rotation.set(0,0,0); }
      j.hombroL.rotation.z =  0.16; j.hombroR.rotation.z = -0.16;
    };
    return root;
  }

  /* ---------------- Animadores por movimiento ----------------
     Cada función recibe (j, t) con t∈[0,1) en bucle y fija
     rotaciones (radianes) sobre la pose neutra ya aplicada.    */
  const sin = (t,n=1)=>Math.sin(t*TAU*n);
  const pulso = (t)=>0.5-0.5*Math.cos(t*TAU);      // 0→1→0 suave

  const ANIM = {
    breathe(j,t){ const s=pulso(t); j.torso.rotation.x=0.04*s; j.cabeza.rotation.x=0.03*s;
      j.hombroL.rotation.z=0.12+0.03*s; j.hombroR.rotation.z=-0.12-0.03*s; j.root.position.y=0.01*s; },
    soltar(j,t){ const s=sin(t), u=pulso(t);        // "sacude": de pie, brazos colgando que oscilan y rodillas que rebotan (entre técnicas)
      j.hombroL.rotation.x=0.22*s; j.hombroR.rotation.x=-0.22*s; j.hombroL.rotation.z=0.14; j.hombroR.rotation.z=-0.14;
      j.codoL.rotation.x=-0.22-0.12*u; j.codoR.rotation.x=-0.22-0.12*u;
      j.caderaL.rotation.x=-0.08*u; j.caderaR.rotation.x=-0.08*u; j.rodillaL.rotation.x=0.16*u; j.rodillaR.rotation.x=0.16*u;
      j.root.position.y=-0.05*u; j.torso.rotation.y=0.05*s; j.cabeza.rotation.x=0.04; },

    /* ---- presencia del sensei: conversar, saludar, andar, sentarse en seiza ---- */
    hablar(j,t){ const a=sin(t), b=sin(t,2), c=sin(t,3), g=pulso(t), h=pulso((t*2+0.3)%1);   // peso de un pie a otro; las manos acompañan
      j.root.position.x=0.012*a; j.pelvis.rotation.z=0.018*a; j.torso.rotation.z=-0.026*a; j.torso.rotation.y=0.05*b; j.torso.rotation.x=0.025;
      j.caderaL.rotation.z=0.07; j.caderaR.rotation.z=-0.07;
      j.hombroL.rotation.set(-0.30-0.10*h, 0.35, 0.13); j.codoL.rotation.x=-1.12-0.20*h;          // izquierda recogida ante el cinturón
      j.hombroR.rotation.set(-0.36-0.26*g-0.05*c, -0.30+0.30*g, -0.15-0.10*g); j.codoR.rotation.x=-1.02-0.38*g+0.10*c;   // derecha: explica
      j.cabeza.rotation.x=0.03+0.035*b; j.cabeza.rotation.z=0.03*a; },
    escuchar(j,t){ const s=sin(t), u=pulso(t);     // manos a la espalda, atento
      j.torso.rotation.x=0.02+0.012*u; j.root.position.x=0.008*s; j.torso.rotation.z=-0.012*s;
      j.hombroL.rotation.set(0.52,0,0.20); j.codoL.rotation.x=-0.62; j.codoL.rotation.z=-0.75;
      j.hombroR.rotation.set(0.52,0,-0.20); j.codoR.rotation.x=-0.62; j.codoR.rotation.z=0.75;
      j.cabeza.rotation.x=0.05*u; j.cabeza.rotation.z=0.04*s; },
    saludo(j,t){ const u=tramo(t,0.06,0.34)*(1-tramo(t,0.56,0.86));                          // ritsurei: talones juntos, espalda recta
      j.torso.rotation.x=0.62*u; j.cabeza.rotation.x=0.10*u; j.root.position.z=-0.05*u;
      j.caderaL.rotation.x=0.03*u; j.caderaR.rotation.x=0.03*u;
      j.hombroL.rotation.set(-0.60*u,0,0.10); j.hombroR.rotation.set(-0.60*u,0,-0.10); j.codoL.rotation.x=-0.10; j.codoR.rotation.x=-0.10; },
    andar(j,t){ const a=sin(t), c=Math.cos(t*TAU);
      j.caderaL.rotation.x=-0.42*a; j.caderaR.rotation.x=0.42*a;
      j.rodillaL.rotation.x=0.10+0.75*Math.max(0,c)*(a<0.9?1:0.6); j.rodillaR.rotation.x=0.10+0.75*Math.max(0,-c);
      j.root.position.y=-0.045+0.022*Math.cos(t*TAU*2); j.torso.rotation.y=0.07*a; j.torso.rotation.x=0.05;
      j.hombroL.rotation.x=0.30*a; j.hombroR.rotation.x=-0.30*a; j.codoL.rotation.x=-0.28; j.codoR.rotation.x=-0.28; },
    seiza(j,t){ const s=sin(t);                    // arrodillado sobre los talones, manos en los muslos
      j.root.position.y=-0.65+0.006*s; j.root.position.z=-0.05;
      j.caderaL.rotation.set(-1.10,0,0.16); j.caderaR.rotation.set(-1.10,0,-0.16); j.rodillaL.rotation.x=2.66; j.rodillaR.rotation.x=2.66;
      j.hombroL.rotation.set(0.04,-0.12,0.05); j.hombroR.rotation.set(0.04,0.12,-0.05); j.codoL.rotation.x=-1.0; j.codoR.rotation.x=-1.0;
      j.torso.rotation.x=0.02+0.02*s; j.cabeza.rotation.x=0.10; },

    run(j,t){ const a=sin(t); j.caderaL.rotation.x=0.9*a; j.caderaR.rotation.x=-0.9*a;
      j.rodillaL.rotation.x=0.35+Math.max(0,-a)*1.3; j.rodillaR.rotation.x=0.35+Math.max(0,a)*1.3;
      j.hombroL.rotation.x=-0.95*a-0.1; j.hombroR.rotation.x=0.95*a-0.1;   // brazos con codos doblados, en oposición
      j.codoL.rotation.x=-1.55; j.codoR.rotation.x=-1.55;
      j.root.position.y=0.04*Math.abs(a); j.torso.rotation.x=0.1; },

    jump(j,t){ const u=pulso(t);   // jumping jacks
      j.hombroL.rotation.z=0.2+u*2.2; j.hombroR.rotation.z=-(0.2+u*2.2);
      j.caderaL.rotation.z=u*0.5; j.caderaR.rotation.z=-u*0.5;
      j.root.position.y=0.12*Math.abs(sin(t)); },

    armcircle(j,t){ j.hombroL.rotation.x=t*TAU; j.hombroR.rotation.x=t*TAU;
      j.hombroL.rotation.z=0.05; j.hombroR.rotation.z=-0.05; },

    hipcircle(j,t){ const s=sin(t), c=Math.cos(t*TAU);                 // la cadera dibuja el círculo, el tronco compensa
      j.root.position.x=0.10*s; j.root.position.z=0.10*c;
      j.torso.rotation.z=0.22*s; j.torso.rotation.x=-0.22*c;
      j.hombroL.rotation.x=0.35; j.hombroL.rotation.z=0.6; j.hombroL.rotation.y=-1.1; j.codoL.rotation.x=-1.1;   // manos en la cintura
      j.hombroR.rotation.x=0.35; j.hombroR.rotation.z=-0.6; j.hombroR.rotation.y=1.1; j.codoR.rotation.x=-1.1; },

    legswing(j,t){ j.caderaR.rotation.x=0.9*sin(t); j.hombroL.rotation.z=1.3; j.codoL.rotation.x=-0.4;
      j.hombroR.rotation.z=-0.4; },

    squat(j,t){ const b=pulso(t); j.caderaL.rotation.x=-1.3*b; j.caderaR.rotation.x=-1.3*b;   // sentadilla profunda, brazos al frente
      j.rodillaL.rotation.x=2.05*b; j.rodillaR.rotation.x=2.05*b; j.torso.rotation.x=0.5*b;
      j.hombroL.rotation.x=-1.4*b; j.hombroR.rotation.x=-1.4*b; j.root.position.y=-0.46*b; },

    jumpsquat(j,t){ if(t<0.6){ const b=pulso(t/0.6); j.caderaL.rotation.x=-1.0*b; j.caderaR.rotation.x=-1.0*b;
        j.rodillaL.rotation.x=1.7*b; j.rodillaR.rotation.x=1.7*b; j.torso.rotation.x=0.4*b; j.root.position.y=-0.34*b; }
      else { const u=Math.sin((t-0.6)/0.4*Math.PI); j.root.position.y=0.25*u; j.hombroL.rotation.z=0.2+u*2; j.hombroR.rotation.z=-(0.2+u*2); } },

    sidelunge(j,t){ const s=sin(t), b=Math.abs(s), L=s>0;             // zancada LATERAL: abre la pierna al lado y se sienta sobre ella
      j.root.position.x=0.22*s; j.root.position.y=-0.28*b;
      const cf=L?j.caderaL:j.caderaR, rf=L?j.rodillaL:j.rodillaR, ce=L?j.caderaR:j.caderaL;
      cf.rotation.z=(L?1:-1)*0.55*b; cf.rotation.x=-0.9*b; rf.rotation.x=1.6*b;     // pierna que flexiona
      ce.rotation.z=(L?-1:1)*0.75*b;                                                  // pierna estirada, abierta
      j.torso.rotation.x=0.35*b; j.hombroL.rotation.x=-1.1*b; j.hombroR.rotation.x=-1.1*b; },

    skater(j,t){ const s=sin(t); j.root.position.x=0.18*s; j.root.position.y=0.05*Math.abs(Math.cos(t*TAU));
      j.torso.rotation.y=0.3*s; j.caderaR.rotation.x=0.4-0.6*s; j.hombroL.rotation.x=0.6*s; j.hombroR.rotation.x=-0.6*s; },

    calf(j,t){ const u=pulso(t); j.root.position.y=0.06*u; j.hombroL.rotation.z=0.18; j.hombroR.rotation.z=-0.18; },

    arms(j,t){ const u=pulso(t); j.codoL.rotation.x=-1.6*u; j.codoR.rotation.x=-1.6*u;
      j.hombroL.rotation.x=-0.2; j.hombroR.rotation.x=-0.2; },

    press(j,t){ const u=pulso(t); j.hombroL.rotation.z=2.0; j.hombroR.rotation.z=-2.0;
      j.hombroL.rotation.x=0.1; j.hombroR.rotation.x=0.1;
      j.codoL.rotation.x=-(1.5-u*1.4); j.codoR.rotation.x=-(1.5-u*1.4); },

    /* ---- tumbado boca arriba ---- */
    bridge(j,t){ acostado(j,'arriba'); const u=pulso(t), L=0.42*u;   // puente: hombros en el suelo, la cadera sube
      j.root.rotation.x=-Math.PI/2-L; j.root.position.y=0.17+1.47*Math.sin(L);
      j.caderaL.rotation.x=1.0-0.75*u; j.caderaR.rotation.x=1.0-0.75*u;
      j.rodillaL.rotation.x=1.3+0.2*u; j.rodillaR.rotation.x=1.3+0.2*u;
      j.hombroL.rotation.z=0.45; j.hombroR.rotation.z=-0.45; },
    crunch(j,t){ acostado(j,'arriba'); const u=pulso(t);
      j.torso.rotation.x=-0.7*u; j.cuello.rotation.x=-0.2*u;
      j.caderaL.rotation.x=0.9; j.caderaR.rotation.x=0.9; j.rodillaL.rotation.x=1.1; j.rodillaR.rotation.x=1.1;
      j.hombroL.rotation.x=-0.6; j.hombroR.rotation.x=-0.6; },
    legraise(j,t){ acostado(j,'arriba'); const u=pulso(t);
      j.caderaL.rotation.x=1.4*u; j.caderaR.rotation.x=1.4*u; },
    twist(j,t){ acostado(j,'sentado'); const s=sin(t); j.torso.rotation.y=0.55*s;   // giro ruso: sentado, pies en el suelo
      j.caderaL.rotation.x=1.25; j.caderaR.rotation.x=1.25; j.rodillaL.rotation.x=1.85; j.rodillaR.rotation.x=1.85;
      j.hombroL.rotation.x=-1.0; j.hombroR.rotation.x=-1.0; j.codoL.rotation.x=-0.8; j.codoR.rotation.x=-0.8; },

    /* ---- tumbado boca abajo / plancha ---- */
    plank(j,t){ const inc=0.165; prono(j,inc,0.06);                  // plancha sobre los antebrazos
      j.hombroL.rotation.x=brazoVertical(inc); j.hombroR.rotation.x=brazoVertical(inc);
      j.codoL.rotation.x=-1.75; j.codoR.rotation.x=-1.75; j.root.position.y+=0.006*pulso(t); },
    pushup(j,t){ const u=pulso(t), inc=0.37-0.18*u; prono(j,inc,0.06);  // flexión: baja el pecho, los codos se doblan
      j.hombroL.rotation.x=brazoVertical(inc)+0.85*u; j.hombroR.rotation.x=brazoVertical(inc)+0.85*u;
      j.codoL.rotation.x=-1.55*u; j.codoR.rotation.x=-1.55*u; },
    superman(j,t){ prono(j,0,0.16); const u=pulso(t);                  // tumbado: despega brazos, pecho y piernas
      j.hombroL.rotation.x=-2.9; j.hombroR.rotation.x=-2.9; j.hombroL.rotation.z=0.25; j.hombroR.rotation.z=-0.25;
      j.caderaL.rotation.x=0.35*u; j.caderaR.rotation.x=0.35*u;
      j.torso.rotation.x=-0.28*u; j.cabeza.rotation.x=-0.55-0.2*u; j.root.position.y+=0.02*u; },
    mountain(j,t){ const inc=0.37; prono(j,inc,0.06);                   // escaladores: plancha alta, rodilla al pecho alterna
      j.hombroL.rotation.x=brazoVertical(inc); j.hombroR.rotation.x=brazoVertical(inc);
      const a=sin(t), l=Math.max(0,a), r=Math.max(0,-a);
      j.caderaL.rotation.x=-1.5*l; j.rodillaL.rotation.x=1.8*l; j.caderaR.rotation.x=-1.5*r; j.rodillaR.rotation.x=1.8*r; },
    birddog(j,t){ acostado(j,'cuadrupedia'); const u=pulso(t);         // brazo derecho al frente, pierna izquierda atrás, en línea
      j.hombroR.rotation.x=-1.6-1.55*u; j.caderaL.rotation.x=-1.6*(1-u); j.rodillaL.rotation.x=1.5*(1-u); },
    catcamel(j,t){ acostado(j,'cuadrupedia'); const s=sin(t);   // arquea y redondea (gato ↔ camello)
      j.torso.rotation.x=0.3*s; j.cuello.rotation.x=0.3*s; },

    /* ---- tumbado de lado ---- */
    sideleg(j,t){ acostado(j,'lado'); const u=pulso(t); j.caderaR.rotation.z=-0.8*u; },
    sideplank(j,t){ acostado(j,'lado'); j.hombroR.rotation.x=-1.5; j.codoR.rotation.x=-1.4;
      j.root.position.y+=0.01*pulso(t); },

    /* ---- técnica marcial: ver sección "Técnica marcial v2" más abajo ---- */

    burpee: null,   // se define más abajo como secuencia de poses (sentadilla → plancha → flexión → salto)

    stretch(j,t){ const s=pulso(t); j.torso.rotation.z=0.3*s; j.hombroL.rotation.z=2.4; j.hombroR.rotation.z=-0.3; },
  };

  /* Animador a partir de una lista fija de poses {t,p} (misma técnica que las
     técnicas marciales editables, pero sin pasar por el editor) */
  function animadorPasos(pasos, dur){
    const fn=(j,t)=>{ let i=pasos.length-1; while(i>0 && t<pasos[i].t) i--;
      const a=pasos[i], b=pasos[(i+1)%pasos.length], fin=(i===pasos.length-1)?1:b.t;
      mezclarPose(j, a.p, b.p, suave(clamp01((t-a.t)/((fin-a.t)||1)))); };
    fn.dur=dur; return fn;
  }
  /* Burpee completo: baja a sentadilla con las manos al suelo, salta los pies atrás
     a plancha (de cara al frente: root_x gira el cuerpo), flexión, vuelve y salta. */
  const P_SQUAT = {caderaL_x:-1.35, caderaR_x:-1.35, rodillaL_x:2.1, rodillaR_x:2.1, torso_x:1.0, root_py:-0.58,
                   hombroL_x:-1.9, hombroR_x:-1.9, cabeza_x:-0.5};
  const P_PLANK = {root_x:1.2, root_py:0.06, root_pz:-0.55, hombroL_x:-1.2, hombroR_x:-1.2, cabeza_x:-0.5};
  const P_PUSH  = {...P_PLANK, root_x:1.38, hombroL_x:-0.55, hombroR_x:-0.55, codoL_x:-1.6, codoR_x:-1.6};
  const P_JUMP  = {root_py:0.30, hombroL_z:2.6, hombroR_z:-2.6, caderaL_x:-0.15, caderaR_x:-0.15, rodillaL_x:0.35, rodillaR_x:0.35};
  const P_LAND  = {caderaL_x:-0.5, caderaR_x:-0.5, rodillaL_x:0.8, rodillaR_x:0.8, root_py:-0.18, torso_x:0.2};
  ANIM.burpee = animadorPasos([
    {t:0, p:{}}, {t:0.12, p:P_SQUAT}, {t:0.25, p:P_PLANK}, {t:0.35, p:P_PUSH}, {t:0.44, p:P_PLANK},
    {t:0.56, p:P_SQUAT}, {t:0.68, p:P_JUMP}, {t:0.80, p:P_LAND}, {t:0.90, p:{}},
  ], 3.6);

  /* Movimientos adicionales — uno propio para cada ejercicio */
  Object.assign(ANIM, {
    /* ---- estiramientos, cada uno el suyo ---- */
    cuello(j,t){ const s=sin(t), c=Math.cos(t*TAU);                    // semicírculo oreja → pecho → oreja, ida y vuelta
      j.cabeza.rotation.z=0.45*s; j.cabeza.rotation.x=0.30*Math.abs(c)-0.03;
      j.hombroL.rotation.z=0.2; j.hombroR.rotation.z=-0.2; },
    cuadriceps(j,t){ const s=pulso(t);                                // de pie, talón derecho al glúteo sujeto con la mano
      j.rodillaR.rotation.x=2.4+0.06*s; j.caderaR.rotation.x=0.2; j.torso.rotation.x=0.22;
      j.hombroR.rotation.x=0.85; j.hombroR.rotation.z=-0.12; j.codoR.rotation.x=-0.45;   // brazo atrás y abajo, la mano sujeta el pie
      j.hombroL.rotation.z=1.5; j.codoL.rotation.x=-0.2;              // brazo en cruz para el equilibrio
      j.root.rotation.z=0.02*s; },
    isquios(j,t){ const u=0.85+0.15*pulso(t);                         // flexión de tronco al frente, brazos colgando
      j.torso.rotation.x=1.35*u; j.cabeza.rotation.x=-0.3;
      j.hombroL.rotation.x=-1.3*u; j.hombroR.rotation.x=-1.3*u; j.hombroL.rotation.z=0.1; j.hombroR.rotation.z=-0.1;
      j.caderaL.rotation.x=-0.12*u; j.caderaR.rotation.x=-0.12*u; j.root.position.y=-0.03*u; },
    hombros(j,t){ const s=pulso(t);                                   // brazo derecho cruzado al pecho, el izquierdo lo sujeta
      j.hombroR.rotation.x=-1.45; j.hombroR.rotation.z=0.75+0.06*s; j.codoR.rotation.x=-0.15;
      j.hombroL.rotation.x=-1.2; j.hombroL.rotation.z=-0.1; j.codoL.rotation.x=-1.9; j.torso.rotation.y=0.12*s; },
    highknees(j,t){ const a=sin(t); j.caderaL.rotation.x=-1.5*Math.max(0,a); j.caderaR.rotation.x=-1.5*Math.max(0,-a);
      j.rodillaL.rotation.x=1.0*Math.max(0,a); j.rodillaR.rotation.x=1.0*Math.max(0,-a);
      j.hombroL.rotation.x=0.7*a; j.hombroR.rotation.x=-0.7*a; j.codoL.rotation.x=-1.2; j.codoR.rotation.x=-1.2;
      j.root.position.y=0.03*Math.abs(a); },
    buttkicks(j,t){ const a=sin(t); j.rodillaL.rotation.x=2.0*Math.max(0,a); j.rodillaR.rotation.x=2.0*Math.max(0,-a);
      j.caderaL.rotation.x=0.1; j.caderaR.rotation.x=0.1;
      j.hombroL.rotation.x=0.5*a; j.hombroR.rotation.x=-0.5*a; j.codoL.rotation.x=-1.0; j.codoR.rotation.x=-1.0;
      j.root.position.y=0.03*Math.abs(a); },
    sumo(j,t){ const b=pulso(t); j.caderaL.rotation.z=0.45; j.caderaR.rotation.z=-0.45;
      j.caderaL.rotation.y=0.4; j.caderaR.rotation.y=-0.4; j.caderaL.rotation.x=-0.3*b; j.caderaR.rotation.x=-0.3*b;
      j.rodillaL.rotation.x=1.4*b; j.rodillaR.rotation.x=1.4*b; j.torso.rotation.x=0.15*b;
      j.hombroL.rotation.x=-0.6*b; j.hombroR.rotation.x=-0.6*b; j.codoL.rotation.x=-0.8; j.codoR.rotation.x=-0.8;
      j.root.position.y=-0.30*b; },
    lunge(j,t){ const b=pulso(t); j.caderaR.rotation.x=-0.6; j.rodillaR.rotation.x=1.3*b;
      j.caderaL.rotation.x=0.5; j.rodillaL.rotation.x=1.4*b; j.torso.rotation.x=0.1;
      j.hombroL.rotation.z=0.2; j.hombroR.rotation.z=-0.2; j.root.position.y=-0.22*b; j.root.position.z=0.1; },
    horse(j,t){ const s=pulso(t); j.caderaL.rotation.z=0.5; j.caderaR.rotation.z=-0.5;
      j.caderaL.rotation.x=-0.15; j.caderaR.rotation.x=-0.15; j.rodillaL.rotation.x=1.1; j.rodillaR.rotation.x=1.1;
      j.hombroL.rotation.x=-1.3; j.hombroL.rotation.z=0.5; j.codoL.rotation.x=-1.6;
      j.hombroR.rotation.x=-1.3; j.hombroR.rotation.z=-0.5; j.codoR.rotation.x=-1.6; j.root.position.y=-0.30+0.01*s; },
    dips(j,t){ const u=pulso(t); j.caderaL.rotation.x=-1.3; j.caderaR.rotation.x=-1.3; j.rodillaL.rotation.x=1.0; j.rodillaR.rotation.x=1.0;
      j.hombroL.rotation.x=2.2; j.hombroR.rotation.x=2.2; j.codoL.rotation.x=-(0.2+u*1.2); j.codoR.rotation.x=-(0.2+u*1.2);
      j.torso.rotation.x=-0.15; j.root.rotation.x=-0.1; j.root.position.y=-0.35-0.08*u; },
    pikepush(j,t){ const u=pulso(t); j.torso.rotation.x=1.2; j.hombroL.rotation.x=-2.5; j.hombroR.rotation.x=-2.5;
      j.codoL.rotation.x=-(0.2+u*1.2); j.codoR.rotation.x=-(0.2+u*1.2); j.caderaL.rotation.x=0.1; j.caderaR.rotation.x=0.1; j.root.position.y=-0.05; },
    row(j,t){ const u=pulso(t); j.torso.rotation.x=1.0; j.caderaL.rotation.x=-0.3; j.caderaR.rotation.x=-0.3;
      j.rodillaL.rotation.x=0.4; j.rodillaR.rotation.x=0.4; j.hombroL.rotation.x=-0.2+0.5*u; j.hombroR.rotation.x=-0.2+0.5*u;
      j.codoL.rotation.x=-(0.3+u*1.4); j.codoR.rotation.x=-(0.3+u*1.4); j.root.position.y=-0.05; },
    lateralraise(j,t){ const u=pulso(t); j.hombroL.rotation.z=0.2+u*1.35; j.hombroR.rotation.z=-(0.2+u*1.35);
      j.hombroL.rotation.x=0.05; j.hombroR.rotation.x=0.05; },
    bicycle(j,t){ acostado(j,'arriba'); const a=sin(t); j.torso.rotation.x=-0.35; j.torso.rotation.y=0.35*a;
      j.caderaL.rotation.x=0.6+0.7*Math.max(0,a); j.caderaR.rotation.x=0.6+0.7*Math.max(0,-a);
      j.rodillaL.rotation.x=1.2-0.6*Math.max(0,a); j.rodillaR.rotation.x=1.2-0.6*Math.max(0,-a);
      j.hombroL.rotation.z=1.6; j.hombroR.rotation.z=-1.6; j.codoL.rotation.x=-1.4; j.codoR.rotation.x=-1.4; },
    /* meditación sentada (mokusō) — para los descansos */
    meditar(j,t){ const s=sin(t);
      j.root.position.y = -0.70 + 0.012*s;                 // sentado en el suelo, respira
      j.caderaL.rotation.x=-1.5; j.caderaL.rotation.z=0.7; j.rodillaL.rotation.x=1.95;  // piernas cruzadas
      j.caderaR.rotation.x=-1.5; j.caderaR.rotation.z=-0.7; j.rodillaR.rotation.x=1.95;
      j.hombroL.rotation.x=-0.55; j.hombroL.rotation.z=0.4; j.codoL.rotation.x=-0.75;   // manos sobre las rodillas
      j.hombroR.rotation.x=-0.55; j.hombroR.rotation.z=-0.4; j.codoR.rotation.x=-0.75;
      j.cabeza.rotation.x=0.12; j.torso.rotation.x=0.04*s; },
    /* ---- ejercicios que recorren espacio ---- */
    walklunge(j,t){  // zancada caminando: paso adelante con una pierna, regresa con la otra
      const mitad=t<0.5, f=(t%0.5)/0.5, u=Math.sin(f*Math.PI);
      j.root.position.z = 0.30*pulso(t);              // avanza y vuelve al origen
      j.root.position.y = -0.24*u;
      const cf=mitad?j.caderaL:j.caderaR, rf=mitad?j.rodillaL:j.rodillaR;  // pierna que da el paso
      const ct=mitad?j.caderaR:j.caderaL, rt=mitad?j.rodillaR:j.rodillaL;  // pierna trasera
      cf.rotation.x=-0.75*u; rf.rotation.x=1.15*u;
      ct.rotation.x= 0.45*u; rt.rotation.x=1.35*u;
      j.torso.rotation.x=0.08*u;
      j.hombroL.rotation.x=(mitad?1:-1)*0.5*u; j.hombroR.rotation.x=(mitad?-1:1)*0.5*u; },
    sidestep(j,t){   // desplazamiento lateral en guardia (footwork)
      const s=sin(t);
      j.root.position.x = 0.34*s;
      j.root.position.y = -0.06 + 0.035*Math.abs(Math.cos(t*TAU));
      j.caderaL.rotation.x=-0.25; j.rodillaL.rotation.x=0.45;
      j.caderaR.rotation.x=-0.25; j.rodillaR.rotation.x=0.45;
      j.caderaL.rotation.z=0.18*(1+s*0.6); j.caderaR.rotation.z=-0.18*(1-s*0.6); // abre la pierna que guía
      j.hombroL.rotation.x=-1.15; j.hombroL.rotation.z=0.3;  j.codoL.rotation.x=-2.2;  // guardia alta
      j.hombroR.rotation.x=-1.15; j.hombroR.rotation.z=-0.3; j.codoR.rotation.x=-2.2;
      j.torso.rotation.y=0.15*s; },
  });
  ANIM.walklunge.dur=3.4; ANIM.sidestep.dur=2.6;      // ciclos más largos: cada paso se aprecia
  /* Tempo real de cada ciclo (s). Las funciones usan ciclos ENTEROS en t∈[0,1): así el bucle
     empalma sin saltos y la velocidad se regula aquí, no con frecuencias fraccionarias. */
  ANIM.run.dur=0.9; ANIM.highknees.dur=0.9; ANIM.buttkicks.dur=0.9; ANIM.jump.dur=1.3;
  ANIM.hablar.dur=6.5; ANIM.escuchar.dur=6; ANIM.saludo.dur=3.4; ANIM.andar.dur=1.15; ANIM.seiza.dur=5; ANIM.breathe.dur=4.5; ANIM.soltar.dur=1.7; ANIM.meditar.dur=5.5; ANIM.cuello.dur=6; ANIM.catcamel.dur=4.5;

  /* ============ Técnica marcial v2 — poses por fotogramas clave ============
     Cada golpe pasa por sus fases reales: guardia → chamber (recoger la
     rodilla) → extensión → recogida → guardia; la pierna de apoyo queda
     flexionada y cada arte tiene su propia guardia. Una pose es un objeto
     plano {articulacion_eje: valor}: ejes x/y/z rotan (radianes) y
     px/py/pz trasladan (root). secuencia(dur,[{t,p},…]) interpola entre
     poses con suavizado y enlaza la última con la primera para el bucle. */
  const clamp01 = x => x<0?0:x>1?1:x;
  const suave = x => x*x*(3-2*x);                    // smoothstep

  /* ============ Anatomía — rangos articulares (ROM) ============
     Fuente: valores normales de amplitud articular de la AAOS
     (American Academy of Orthopaedic Surgeons), ampliados al rango
     ATLÉTICO/marcial (una patada alta o un codazo pasan del rango
     "de calle"). Todo en RADIANES; el signo sigue la convención del
     rig: en el hombro/cadera x<0 lleva el miembro al frente, en el
     codo/rodilla x flexiona (dobla). Se usan en dos sitios:
       · LIMITES_DUROS → se aplican SIEMPRE al reproducir una pose,
         para que ninguna edición doble un codo o una rodilla hacia
         atrás (lo que hacía que "la movilidad saliera mal").
       · RANGOS_EDITOR → acotan los deslizadores del editor y dan la
         lectura en grados, para que ajustar sea intuitivo.
     Las articulaciones de rótula (hombro/cadera) NO se acotan duro:
     su rango atlético es enorme (patada lateral, gancho) y un tope
     fijo recortaría técnicas correctas.                              */
  const GR = Math.PI/180;                            // grados → radianes
  const LIMITES_DUROS = {                            // bisagras: doblar al revés siempre se ve roto
    codoL_x:[-150*GR, 5*GR], codoR_x:[-150*GR, 5*GR],   // codo: flexiona ~150°, casi nada de hiperextensión
    rodillaL_x:[-5*GR, 140*GR], rodillaR_x:[-5*GR, 140*GR], // rodilla: flexiona ~140°, no se dobla al revés
  };
  const RANGOS_EDITOR = Object.assign({}, LIMITES_DUROS, {
    hombroL_x:[-180*GR, 60*GR], hombroR_x:[-180*GR, 60*GR],   // flexión (frente/arriba) / extensión atrás
    hombroL_z:[-45*GR, 180*GR], hombroR_z:[-180*GR, 45*GR],   // abducción (abrir al lado) / aducción
    caderaL_x:[-140*GR, 70*GR], caderaR_x:[-140*GR, 70*GR],   // flexión (subir rodilla) / extensión (atrás)
    caderaL_z:[-45*GR, 80*GR],  caderaR_z:[-80*GR, 45*GR],    // abducción (abrir) / aducción (cruzar)
    torso_x:[-70*GR, 90*GR], torso_y:[-70*GR, 70*GR], torso_z:[-45*GR, 45*GR],
    cabeza_x:[-45*GR, 60*GR], cabeza_y:[-80*GR, 80*GR],
  });
  const acotar = (r,v) => v<r[0] ? r[0] : v>r[1] ? r[1] : v;

  function fijarPose(j,c,v){
    const p=c.lastIndexOf('_'), o=j[c.slice(0,p)]; if(!o) return;
    const eje=c.slice(p+1);
    if(eje.length===2){ o.position[eje[1]]=v; return; }
    const lim = LIMITES_DUROS[c];                    // respeta la anatomía de codos y rodillas
    o.rotation[eje] = lim ? acotar(lim, v) : v;
  }
  function mezclarPose(j,a,b,k){
    for(const c in a){ const vb=(b[c]!==undefined?b[c]:0); fijarPose(j,c,a[c]+(vb-a[c])*k); }
    for(const c in b){ if(a[c]===undefined) fijarPose(j,c,b[c]*k); }
  }
  /* Guardias por estilo (pierna izquierda adelantada; se golpea con la derecha) */
  const G_KARATE = {                                  // zenkutsu-dachi en hanmi + hikite
    root_py:-0.10, torso_y:0.30, cabeza_y:-0.22,
    caderaL_x:-0.50, rodillaL_x:0.60, caderaR_x:0.30, rodillaR_x:0.12,
    hombroL_x:-0.95, hombroL_z:0.18, codoL_x:-0.85,   // brazo adelantado
    hombroR_x:0.40,  hombroR_z:-0.16, codoR_x:-1.75,  // hikite: puño en la cadera
  };
  const G_KIBA = {                                    // kiba-dachi (jinete) con las dos manos en hikite
    root_py:-0.30, caderaL_x:-0.15, caderaL_z:0.50, rodillaL_x:1.10, caderaR_x:-0.15, caderaR_z:-0.50, rodillaR_x:1.10,
    hombroL_x:0.40, hombroL_z:0.16, codoL_x:-1.75, hombroR_x:0.40, hombroR_z:-0.16, codoR_x:-1.75,
  };
  const G_KOKUTSU = {                                 // kokutsu-dachi: peso atrás, pierna trasera flexionada, delantera casi recta
    root_py:-0.20, torso_y:0.35, cabeza_y:-0.30,
    caderaL_x:-0.55, rodillaL_x:0.25, caderaR_x:-0.35, caderaR_z:-0.40, rodillaR_x:1.00,
    hombroL_x:-0.95, hombroL_z:0.18, codoL_x:-0.85, hombroR_x:0.40, hombroR_z:-0.16, codoR_x:-1.75,
  };
  const G_MUAY = {                                    // guardia alta, mentón abajo
    root_py:-0.05, torso_y:0.10, cabeza_x:0.12,
    caderaL_x:-0.28, rodillaL_x:0.34, caderaR_x:0.14, rodillaR_x:0.22,
    hombroL_x:-1.15, hombroL_z:0.30, codoL_x:-2.25,
    hombroR_x:-1.15, hombroR_z:-0.30, codoR_x:-2.25,
  };
  const G_TKD = {                                     // más de perfil, manos algo más bajas
    root_py:-0.08, torso_y:0.55, cabeza_y:-0.45,
    caderaL_x:-0.35, rodillaL_x:0.45, caderaR_x:0.22, rodillaR_x:0.28,
    hombroL_x:-0.75, hombroL_z:0.25, codoL_x:-1.60,
    hombroR_x:-0.35, hombroR_z:-0.20, codoR_x:-1.40,
  };
  const G_KEN = {                                     // chūdan no kamae: sable al frente, manos juntas en la tsuka
    root_py:-0.08, torso_y:0.10,
    caderaL_x:-0.30, rodillaL_x:0.42, caderaR_x:0.20, rodillaR_x:0.15,
    hombroL_x:-1.00, hombroL_z:-0.22, codoL_x:-0.25,  // mano izquierda al final de la empuñadura (brazo más estirado)
    hombroR_x:-0.85, hombroR_z:0.22,  codoR_x:-0.70,  // mano derecha bajo la tsuba (brazo más doblado)
  };

  /* Patada frontal: chamber → extensión (con la cadera al frente) → recoge → baja */
  function patadaFrontal(G, extra){
    return {dur:2.6, pasos:[
      {t:0,    p:{...G}},
      {t:0.30, p:{...G, caderaR_x:-1.90, rodillaR_x:2.30, torso_y:(G.torso_y||0)*0.3,
                  rodillaL_x:(G.rodillaL_x||0)+0.15, torso_x:0.05, root_py:(G.root_py||0)-0.02}},
      {t:0.44, p:{...G, caderaR_x:-1.55, rodillaR_x:0.10, torso_y:(G.torso_y||0)*0.3,
                  torso_x:-0.16, root_py:(G.root_py||0)-0.04, ...(extra||{})}},
      {t:0.58, p:{...G, caderaR_x:-1.85, rodillaR_x:2.25, torso_y:(G.torso_y||0)*0.3}},
      {t:0.85, p:{...G}},
    ]};
  }
  /* Patada circular: rodilla de lado → giro de cadera y látigo → recoge */
  function patadaCircular(G, alta){
    const cx = alta ? -0.95 : -0.30;                  // altura del impacto (mawashi vs low kick)
    return {dur:2.6, pasos:[
      {t:0,    p:{...G}},
      {t:0.28, p:{...G, caderaR_x:-1.15, caderaR_z:-0.55, rodillaR_x:2.30, torso_y:-0.15, root_y:-0.15}},
      {t:0.44, p:{...G, caderaR_x:cx, caderaR_z:-1.05, rodillaR_x:alta?0.35:0.55, torso_y:-0.55,
                  torso_z:0.22, root_y:-0.45, root_py:(G.root_py||0)-0.03, rodillaL_x:(G.rodillaL_x||0)+0.10}},
      {t:0.60, p:{...G, caderaR_x:-1.10, caderaR_z:-0.50, rodillaR_x:2.20, root_y:-0.10}},
      {t:0.86, p:{...G}},
    ]};
  }

  /* ---- Tabla BASE de movimientos marciales (datos puros = editables) ----
     Cada uno es {dur, pasos:[{t, p}]}. Se convierten en animadores con
     animadorMov(clave), que lee MOV[clave] EN VIVO: por eso el editor
     refleja los cambios al instante y la clase usa lo que guardaste. */
  const MOV_BASE = {
    kick:       patadaFrontal(G_KARATE),                                 // mae geri
    roundhouse: patadaCircular(G_KARATE, true),                          // mawashi geri
    sidekick: {dur:2.6, pasos:[                                          // yoko geri
      {t:0,    p:{...G_KARATE}},
      {t:0.30, p:{...G_KARATE, caderaR_x:-1.35, rodillaR_x:2.35, torso_z:0.12, cabeza_y:-0.35}},
      {t:0.45, p:{...G_KARATE, caderaR_x:-0.45, caderaR_z:-1.30, rodillaR_x:0.10, torso_z:0.42,
                  torso_y:0.25, cabeza_y:-0.50, root_py:-0.15}},
      {t:0.60, p:{...G_KARATE, caderaR_x:-1.30, rodillaR_x:2.30, torso_z:0.15}},
      {t:0.86, p:{...G_KARATE}},
    ]},
    backkick: {dur:2.6, pasos:[                                          // dwit chagi
      {t:0,    p:{...G_TKD}},
      {t:0.20, p:{...G_TKD, cabeza_y:-0.75, torso_y:0.40}},              // mira por encima del hombro
      {t:0.36, p:{...G_TKD, cabeza_y:-0.75, caderaR_x:-1.00, rodillaR_x:2.20, torso_x:0.15}},
      {t:0.50, p:{...G_TKD, cabeza_y:-0.80, caderaR_x:1.05, rodillaR_x:0.15, torso_x:0.55, root_py:-0.14}},
      {t:0.66, p:{...G_TKD, cabeza_y:-0.60, caderaR_x:-0.60, rodillaR_x:1.80, torso_x:0.20}},
      {t:0.88, p:{...G_TKD}},
    ]},
    axekick: {dur:2.6, pasos:[                                           // naeryo chagi
      {t:0,    p:{...G_TKD}},
      {t:0.22, p:{...G_TKD, caderaR_x:-0.75, rodillaR_x:1.50}},          // recoge
      {t:0.45, p:{...G_TKD, caderaR_x:-2.25, rodillaR_x:0.30, torso_x:-0.18, torso_y:0.15, root_py:-0.10}},
      {t:0.58, p:{...G_TKD, caderaR_x:-0.35, rodillaR_x:0.45, torso_x:0.18}},  // el talón cae, rápido
      {t:0.85, p:{...G_TKD}},
    ]},
    kneestrike: {dur:2.0, pasos:[                                        // rodillazo muay thai
      {t:0,    p:{...G_MUAY}},
      {t:0.18, p:{...G_MUAY, caderaR_x:0.35, torso_x:-0.10}},            // carga atrás
      {t:0.40, p:{...G_MUAY, caderaR_x:-1.80, rodillaR_x:2.40, torso_x:-0.22, root_pz:0.10,
                  hombroL_x:-0.55, codoL_x:-1.30, hombroR_x:-0.55, codoR_x:-1.30}},  // tira de la guardia abajo
      {t:0.60, p:{...G_MUAY, caderaR_x:-0.60, rodillaR_x:1.40}},
      {t:0.85, p:{...G_MUAY}},
    ]},
    punch: {dur:2.2, pasos:[                                             // zuki alterno con hikite
      {t:0,    p:{...G_KARATE}},
      {t:0.20, p:{...G_KARATE, hombroR_x:-1.40, hombroR_z:-0.05, codoR_x:-0.10, torso_y:-0.10,
                  hombroL_x:0.40, hombroL_z:0.16, codoL_x:-1.75, cabeza_y:0}},    // gyaku-zuki derecho
      {t:0.48, p:{...G_KARATE}},
      {t:0.68, p:{...G_KARATE, hombroL_x:-1.40, hombroL_z:0.05, codoL_x:-0.10, torso_y:0.55}}, // kizami izquierdo
      {t:0.92, p:{...G_KARATE}},
    ]},
    hook: {dur:2.2, pasos:[                                              // ganchos alternos
      {t:0,    p:{...G_MUAY}},
      {t:0.16, p:{...G_MUAY, torso_y:0.35}},                             // carga
      {t:0.34, p:{...G_MUAY, hombroR_x:-1.35, hombroR_z:-1.05, codoR_x:-1.85, torso_y:-0.55, root_y:-0.20}},
      {t:0.52, p:{...G_MUAY}},
      {t:0.66, p:{...G_MUAY, torso_y:-0.30}},
      {t:0.84, p:{...G_MUAY, hombroL_x:-1.35, hombroL_z:1.05, codoL_x:-1.85, torso_y:0.75, root_y:0.20}},
    ]},
    block: {dur:2.4, pasos:[                                             // age-uke con hikite
      {t:0,    p:{...G_KARATE}},
      {t:0.25, p:{...G_KARATE, hombroR_x:-0.45, hombroR_z:-0.30, codoR_x:-2.20, torso_y:0.45}}, // cruza abajo
      {t:0.48, p:{...G_KARATE, hombroR_x:-1.75, hombroR_z:-0.55, codoR_x:-2.05, torso_y:0.05,
                  hombroL_x:0.40, hombroL_z:0.16, codoL_x:-1.75}},       // antebrazo sobre la frente
      {t:0.70, p:{...G_KARATE, hombroR_x:-1.75, hombroR_z:-0.55, codoR_x:-2.05, torso_y:0.05,
                  hombroL_x:0.40, hombroL_z:0.16, codoL_x:-1.75}},       // mantiene el bloqueo
      {t:0.90, p:{...G_KARATE}},
    ]},
    elbow: {dur:2.0, pasos:[                                             // sok (codazo)
      {t:0,    p:{...G_MUAY}},
      {t:0.20, p:{...G_MUAY, torso_y:0.40, hombroR_x:-1.10}},
      {t:0.42, p:{...G_MUAY, hombroR_x:-1.75, hombroR_z:-0.75, codoR_x:-2.60, torso_y:-0.50,
                  root_y:-0.15, cabeza_x:0.15}},
      {t:0.62, p:{...G_MUAY}},
    ]},
    sword: {dur:2.6, pasos:[                                             // suburi men: jōdan → corte
      {t:0,    p:{...G_KEN}},
      {t:0.32, p:{...G_KEN, hombroL_x:-2.75, hombroR_x:-2.75, codoL_x:-0.70, codoR_x:-0.70,
                  root_py:-0.04, caderaL_x:-0.20, rodillaL_x:0.25, caderaR_x:0.10, torso_x:-0.06}},
      {t:0.48, p:{...G_KEN, hombroL_x:-1.05, hombroR_x:-1.05, codoL_x:-0.15, codoR_x:-0.15,
                  root_py:-0.18, caderaL_x:-0.55, rodillaL_x:0.70, caderaR_x:0.35, rodillaR_x:0.20, torso_x:0.12}},
      {t:0.70, p:{...G_KEN, hombroL_x:-1.05, hombroR_x:-1.05, codoL_x:-0.15, codoR_x:-0.15,
                  root_py:-0.18, caderaL_x:-0.55, rodillaL_x:0.70, caderaR_x:0.35, rodillaR_x:0.20, torso_x:0.12}},
      {t:0.90, p:{...G_KEN}},
    ]},
    'patada@muaythai': patadaFrontal(G_MUAY, {root_pz:0.14, torso_x:-0.24}),   // teep: empuja con la cadera
    'patada@taekwondo': {dur:1.5, pasos:[                                      // patadas encadenadas, sin bajar
      {t:0,    p:{...G_TKD, caderaR_x:-1.50, rodillaR_x:2.30}},
      {t:0.30, p:{...G_TKD, caderaR_x:-1.35, rodillaR_x:0.10, torso_x:-0.15}},
      {t:0.60, p:{...G_TKD, caderaR_x:-1.50, rodillaR_x:2.30}},
      {t:0.82, p:{...G_TKD, caderaR_x:-0.90, rodillaR_x:1.60}},
    ]},
    'roundhouse@muaythai': patadaCircular(G_MUAY, false),                      // low kick
    'roundhouse@taekwondo': patadaCircular(G_TKD, true),                       // dollyo chagi
    'puno@muaythai': {dur:2.0, pasos:[                                         // jab–cross
      {t:0,    p:{...G_MUAY}},
      {t:0.15, p:{...G_MUAY, hombroL_x:-1.45, hombroL_z:0.05, codoL_x:-0.08, torso_y:0.30, cabeza_x:0.15}},
      {t:0.30, p:{...G_MUAY}},
      {t:0.50, p:{...G_MUAY, hombroR_x:-1.45, hombroR_z:-0.05, codoR_x:-0.08, torso_y:-0.45, root_y:-0.15}},
      {t:0.72, p:{...G_MUAY}},
    ]},

    /* ---- Técnicas que RECORREN espacio (avanzan, saltan o barren) ----
       Usan root_pz (avanzar hacia el frente) y root_py (saltar). El ciclo
       siempre vuelve a la guardia, imitando "golpeo y recupero postura". */
    blocklow: {dur:2.4, pasos:[                                          // gedan-barai: carga en la oreja contraria y barre abajo
      {t:0,    p:{...G_KARATE}},
      {t:0.25, p:{...G_KARATE, hombroR_x:-1.55, hombroR_z:0.55, codoR_x:-2.40, torso_y:0.45}},     // puño junto a la oreja izquierda
      {t:0.48, p:{...G_KARATE, hombroR_x:-0.55, hombroR_z:-0.20, codoR_x:-0.35, torso_y:0.05,
                  hombroL_x:0.40, hombroL_z:0.16, codoL_x:-1.75}},       // barrido: brazo casi recto sobre la rodilla adelantada
      {t:0.70, p:{...G_KARATE, hombroR_x:-0.55, hombroR_z:-0.20, codoR_x:-0.35, torso_y:0.05,
                  hombroL_x:0.40, hombroL_z:0.16, codoL_x:-1.75}},       // mantiene
      {t:0.92, p:{...G_KARATE}},
    ]},
    blockin: {dur:2.4, pasos:[                                           // uchi-uke: carga bajo la axila contraria y barre hacia fuera
      {t:0,    p:{...G_KARATE}},
      {t:0.25, p:{...G_KARATE, hombroR_x:-0.85, hombroR_z:0.60, codoR_x:-2.50, torso_y:0.10}},     // puño bajo la axila izquierda
      {t:0.48, p:{...G_KARATE, hombroR_x:-0.75, hombroR_z:-0.55, codoR_x:-1.65, torso_y:0.50,
                  hombroL_x:0.40, hombroL_z:0.16, codoL_x:-1.75}},       // antebrazo vertical frente al hombro, tronco en hanmi
      {t:0.70, p:{...G_KARATE, hombroR_x:-0.75, hombroR_z:-0.55, codoR_x:-1.65, torso_y:0.50,
                  hombroL_x:0.40, hombroL_z:0.16, codoL_x:-1.75}},
      {t:0.92, p:{...G_KARATE}},
    ]},
    shuto: {dur:2.6, pasos:[                                             // shuto-uke en kokutsu-dachi: peso atrás, mano de sable
      {t:0,    p:{...G_KOKUTSU, hombroL_x:-1.30, hombroL_z:0.10, codoL_x:-0.25}},                 // mano izquierda extendida al frente
      {t:0.25, p:{...G_KOKUTSU, hombroR_x:-1.60, hombroR_z:0.50, codoR_x:-2.40,
                  hombroL_x:-1.30, hombroL_z:0.10, codoL_x:-0.25, torso_y:0.20}},                 // carga: mano derecha en la oreja izquierda
      {t:0.50, p:{...G_KOKUTSU, hombroR_x:-0.95, hombroR_z:-0.35, codoR_x:-1.35,
                  hombroL_x:-0.45, hombroL_z:0.35, codoL_x:-2.10, torso_y:0.55}},                 // corte hacia fuera; la izquierda al plexo
      {t:0.74, p:{...G_KOKUTSU, hombroR_x:-0.95, hombroR_z:-0.35, codoR_x:-1.35,
                  hombroL_x:-0.45, hombroL_z:0.35, codoL_x:-2.10, torso_y:0.55}},
      {t:0.94, p:{...G_KOKUTSU, hombroL_x:-1.30, hombroL_z:0.10, codoL_x:-0.25}},
    ]},
    punchhorse: {dur:2.2, pasos:[                                        // choku-zuki alterno en kiba-dachi (piernas quietas)
      {t:0,    p:{...G_KIBA}},
      {t:0.20, p:{...G_KIBA, hombroR_x:-1.45, hombroR_z:-0.05, codoR_x:-0.10}},  // puño derecho
      {t:0.48, p:{...G_KIBA}},
      {t:0.68, p:{...G_KIBA, hombroL_x:-1.45, hombroL_z:0.05, codoL_x:-0.10}},   // puño izquierdo
      {t:0.92, p:{...G_KIBA}},
    ]},
    lungepunch: {dur:2.4, pasos:[                                        // oi-zuki: entra en zenkutsu y golpea
      {t:0,    p:{...G_KARATE}},
      {t:0.34, p:{...G_KARATE, root_pz:0.26, caderaL_x:-0.80, rodillaL_x:1.00, caderaR_x:0.55, rodillaR_x:0.10,
                  torso_y:-0.05, hombroR_x:-1.10, codoR_x:-0.60}},           // paso adelante, carga el puño
      {t:0.52, p:{...G_KARATE, root_pz:0.32, caderaL_x:-0.85, rodillaL_x:1.05, caderaR_x:0.60, rodillaR_x:0.10,
                  hombroR_x:-1.45, hombroR_z:-0.05, codoR_x:-0.08, torso_y:-0.12,
                  hombroL_x:0.40, hombroL_z:0.16, codoL_x:-1.75, cabeza_y:0}},// extensión total sobre la pierna adelantada
      {t:0.74, p:{...G_KARATE, root_pz:0.14}},                              // recoge
      {t:0.92, p:{...G_KARATE}},
    ]},
    jumpkick: {dur:2.6, pasos:[                                          // tobi mae geri: patada frontal saltando
      {t:0,    p:{...G_TKD}},
      {t:0.18, p:{...G_TKD, root_py:(G_TKD.root_py||0)-0.18, caderaL_x:-0.90, rodillaL_x:1.40,
                  caderaR_x:-0.30, rodillaR_x:0.80, torso_x:0.16}},          // se agacha para cargar
      {t:0.40, p:{...G_TKD, root_py:0.34, root_pz:0.22, caderaR_x:-1.95, rodillaR_x:0.20,
                  caderaL_x:-1.15, rodillaL_x:1.70, torso_x:-0.06,
                  hombroL_x:-0.55, hombroR_x:-0.55}},                        // en el aire: rodilla recogida y patada extendida
      {t:0.58, p:{...G_TKD, root_py:0.06, root_pz:0.16, caderaR_x:-1.15, rodillaR_x:1.80,
                  caderaL_x:-0.70, rodillaL_x:1.10}},                        // desciende y recoge
      {t:0.76, p:{...G_TKD, root_py:(G_TKD.root_py||0)-0.10, caderaL_x:-0.65, rodillaL_x:0.90, caderaR_x:0.20}},// aterriza suave
      {t:0.92, p:{...G_TKD}},
    ]},
    flyingknee: {dur:2.4, pasos:[                                        // khao loi: rodillazo saltando
      {t:0,    p:{...G_MUAY}},
      {t:0.20, p:{...G_MUAY, root_py:(G_MUAY.root_py||0)-0.16, caderaL_x:-0.55, rodillaL_x:0.75, caderaR_x:0.25}},
      {t:0.42, p:{...G_MUAY, root_py:0.34, root_pz:0.22, caderaR_x:-1.95, rodillaR_x:2.40, torso_x:-0.18,
                  caderaL_x:-0.30, rodillaL_x:0.60,
                  hombroL_x:-0.55, codoL_x:-1.30, hombroR_x:-0.55, codoR_x:-1.30}},// salta y clava la rodilla arriba
      {t:0.60, p:{...G_MUAY, root_py:0.05, root_pz:0.15, caderaR_x:-0.80, rodillaR_x:1.60}},
      {t:0.78, p:{...G_MUAY, root_py:(G_MUAY.root_py||0)-0.10}},
      {t:0.92, p:{...G_MUAY}},
    ]},
    crescent: {dur:2.6, pasos:[                                          // mikazuki geri: patada creciente (arco)
      {t:0,    p:{...G_KARATE}},
      {t:0.26, p:{...G_KARATE, caderaR_x:-1.20, caderaR_z:0.55, rodillaR_x:0.60, torso_z:-0.12}},// sube al lado exterior
      {t:0.46, p:{...G_KARATE, caderaR_x:-1.75, caderaR_z:-0.35, rodillaR_x:0.15, torso_y:0.30,
                  torso_z:0.10, root_py:(G_KARATE.root_py||0)-0.03}},         // barre en arco hacia dentro
      {t:0.64, p:{...G_KARATE, caderaR_x:-1.10, caderaR_z:-0.10, rodillaR_x:1.50}},// recoge
      {t:0.88, p:{...G_KARATE}},
    ]},
  };

  /* Nombre legible de cada movimiento (para el editor) */
  const ETIQUETAS_MOV = {
    kick:'Patada frontal · mae geri', roundhouse:'Patada circular · mawashi geri',
    sidekick:'Patada lateral · yoko geri', backkick:'Patada atrás · dwit chagi',
    axekick:'Patada de hacha · naeryo chagi', kneestrike:'Rodillazo (muay thai)',
    punch:'Puños · zuki (alternos)', punchhorse:'Puños en kiba-dachi', hook:'Ganchos (hooks)', block:'Bloqueo · age-uke',
    blocklow:'Bloqueo bajo · gedan-barai', blockin:'Bloqueo interior · uchi-uke', shuto:'Shuto-uke en kokutsu-dachi',
    elbow:'Codazo · sok', sword:'Corte de sable · men',
    'patada@muaythai':'Teep (patada de empuje)', 'patada@taekwondo':'Patadas rápidas (TKD)',
    'roundhouse@muaythai':'Low kick', 'roundhouse@taekwondo':'Dollyo chagi',
    'puno@muaythai':'Jab–cross',
    lungepunch:'Puño avanzando · oi-zuki', jumpkick:'Patada con salto · twio ap chagi',
    flyingknee:'Rodillazo saltando · khao loi', crescent:'Patada creciente · mikazuki geri',
  };

  /* ---- Capa de personalización: overrides guardados en el navegador ---- */
  const LS_MOV = 'dojo_mov_v1';
  const clonMov = m => ({dur:m.dur, pasos:m.pasos.map(p=>({t:p.t, p:Object.assign({},p.p)}))});
  function leerOverrides(){ try{ return JSON.parse(localStorage.getItem(LS_MOV))||{}; }catch(e){ return {}; } }
  function escribirOverrides(o){ try{ localStorage.setItem(LS_MOV, JSON.stringify(o)); }catch(e){} }
  const MOV = {};                                    // efectivo = base o tu versión guardada
  function reconstruirMOV(){
    const ov = leerOverrides();
    for(const k in MOV_BASE) MOV[k] = ov[k] ? clonMov(ov[k]) : clonMov(MOV_BASE[k]);
  }
  reconstruirMOV();

  function animadorMov(key){
    const fn = (j,t)=>{
      const pasos = MOV[key].pasos;
      let i=pasos.length-1; while(i>0 && t<pasos[i].t) i--;
      const a=pasos[i], b=pasos[(i+1)%pasos.length];
      const fin=(i===pasos.length-1) ? 1 : b.t;              // el último tramo vuelve al inicio
      mezclarPose(j, a.p, b.p, suave(clamp01((t-a.t)/((fin-a.t)||1))));
    };
    Object.defineProperty(fn,'dur',{get:()=>MOV[key].dur});
    fn.movKey = key;
    return fn;
  }

  Object.assign(ANIM, {
    kick: animadorMov('kick'), roundhouse: animadorMov('roundhouse'),
    sidekick: animadorMov('sidekick'), backkick: animadorMov('backkick'),
    axekick: animadorMov('axekick'), kneestrike: animadorMov('kneestrike'),
    punch: animadorMov('punch'), punchhorse: animadorMov('punchhorse'), hook: animadorMov('hook'),
    block: animadorMov('block'), blocklow: animadorMov('blocklow'), blockin: animadorMov('blockin'), shuto: animadorMov('shuto'),
    elbow: animadorMov('elbow'), sword: animadorMov('sword'),
    lungepunch: animadorMov('lungepunch'), jumpkick: animadorMov('jumpkick'),
    flyingknee: animadorMov('flyingknee'), crescent: animadorMov('crescent'),
    guardia(j,t){ mezclarPose(j, G_KARATE, G_KARATE, 0); const s=pulso(t); // zenkutsu-dachi mantenido: respira, no se mueve
      j.root.position.y += 0.008*s; j.torso.rotation.x += 0.015*s; },
    kamae(j,t){ mezclarPose(j, G_KEN, G_KEN, 0); const s=pulso(t);       // guardia viva: respira y flota
      j.root.position.y += 0.012*s; j.torso.rotation.x += 0.02*s; j.root.position.z = 0.12*sin(t); },
    balance(j,t){ mezclarPose(j, POSE_GRULLA, POSE_GRULLA, 0);            // grulla: rodilla alta, brazos en cruz
      const s=pulso(t); j.root.rotation.z = 0.025*s; j.hombroL.rotation.z += 0.05*s; j.hombroR.rotation.z -= 0.05*s; },
  });
  const POSE_GRULLA = {
    root_py:-0.03, caderaR_x:-1.55, rodillaR_x:2.20, rodillaL_x:0.12,
    hombroL_z:1.35, hombroR_z:-1.35, codoL_x:-0.25, codoR_x:-0.25, cabeza_x:-0.05,
  };
  /* Variantes por arte (resolverAnim busca 'arquetipo@arte' primero) */
  const ANIM_ARTE = {
    'patada@muaythai': animadorMov('patada@muaythai'),
    'patada@taekwondo': animadorMov('patada@taekwondo'),
    'roundhouse@muaythai': animadorMov('roundhouse@muaythai'),
    'roundhouse@taekwondo': animadorMov('roundhouse@taekwondo'),
    'puno@muaythai': animadorMov('puno@muaythai'),
  };

  /* ---- API del editor de movimientos ----
     Grupos de articulaciones que el editor muestra como deslizadores.
     Clave interna = 'articulacion_eje' (x/y/z rotan; py/pz trasladan root). */
  const GRUPOS_EDITOR = [
    {g:'Tronco y cuerpo', items:[['root_py','Altura (subir/bajar)'],['root_pz','Adelante / atrás'],['root_y','Giro del cuerpo'],
       ['torso_x','Torso: inclina al frente'],['torso_y','Torso: gira'],['torso_z','Torso: inclina al lado'],
       ['cabeza_x','Cabeza: baja/sube'],['cabeza_y','Cabeza: gira']]},
    {g:'Pierna que golpea (derecha)', items:[['caderaR_x','Cadera: sube la pierna'],['caderaR_z','Cadera: abre al lado'],['rodillaR_x','Rodilla: dobla']]},
    {g:'Pierna de apoyo (izquierda)', items:[['caderaL_x','Cadera: sube la pierna'],['caderaL_z','Cadera: abre al lado'],['rodillaL_x','Rodilla: dobla']]},
    {g:'Brazo derecho', items:[['hombroR_x','Hombro: sube al frente'],['hombroR_z','Hombro: abre'],['codoR_x','Codo: dobla']]},
    {g:'Brazo izquierdo', items:[['hombroL_x','Hombro: sube al frente'],['hombroL_z','Hombro: abre'],['codoL_x','Codo: dobla']]},
  ];
  let edicionKey = null, respaldoEdicion = null;   // respaldo = estado comprometido (guardado)

  function claveEditable(arq, arte){
    const fn = resolverAnim(arq, arte);     // arquetipo → animador; los editables llevan .movKey
    return (fn && fn.movKey && MOV[fn.movKey]) ? fn.movKey : null;
  }
  function editarInfo(arq, arte){
    const key = claveEditable(arq, arte); if(!key) return null;
    edicionKey = key;
    respaldoEdicion = clonMov(MOV[key]);          // a lo que se vuelve si cierras sin guardar
    return { key, etiqueta: ETIQUETAS_MOV[key]||key,
             fotogramas: MOV[key].pasos.map(p=>p.t),
             grupos: GRUPOS_EDITOR, rangos: RANGOS_EDITOR,   // rangos anatómicos (AAOS) por articulación
             modificado: !!leerOverrides()[key] };
  }
  function valorPose(kf, joint){
    if(edicionKey==null || !MOV[edicionKey].pasos[kf]) return 0;
    const v = MOV[edicionKey].pasos[kf].p[joint];
    return v===undefined ? 0 : v;
  }
  function setValorPose(kf, joint, v){
    if(edicionKey==null || !MOV[edicionKey].pasos[kf]) return;
    const p = MOV[edicionKey].pasos[kf].p;
    if(Math.abs(v)<0.004) delete p[joint]; else p[joint]=v;
  }
  function congelarEnFotograma(kf){
    if(edicionKey==null || !MOV[edicionKey].pasos[kf]) return;
    congelaT = MOV[edicionKey].pasos[kf].t + 0.0001;   // muestra exactamente esa pose
  }
  function reproducirPreview(){ congelaT = null; }
  function guardarEdicion(){
    if(edicionKey==null) return false;
    const ov = leerOverrides(); ov[edicionKey] = clonMov(MOV[edicionKey]); escribirOverrides(ov);
    respaldoEdicion = clonMov(MOV[edicionKey]);    // comprometido: ya no se revierte al cerrar
    return true;
  }
  function restablecerEdicion(){
    if(edicionKey==null) return false;
    const ov = leerOverrides(); delete ov[edicionKey]; escribirOverrides(ov);
    MOV[edicionKey] = clonMov(MOV_BASE[edicionKey]);
    respaldoEdicion = clonMov(MOV[edicionKey]);
    return true;
  }
  function finEdicion(){                            // descarta cambios NO guardados
    if(edicionKey!=null && respaldoEdicion) MOV[edicionKey] = respaldoEdicion;
    edicionKey = null; respaldoEdicion = null; congelaT = null;
  }

  /* Coloca al personaje en una orientación de suelo. Las alturas están medidas
     para que el cuerpo APOYE en el tatami (grosor del cuerpo ≈ 0.16 m), no flote.
       arriba: boca arriba · lado: de costado · sentado: sentado con el tronco atrás
       cuadrupedia: a cuatro apoyos (manos y rodillas en el suelo)
       prono(inc, y): boca abajo con la cabeza hacia el fondo; inc = inclinación del
       cuerpo (0 = tumbado; ~0.37 = plancha con brazos rectos), y = altura del pivote
       de los pies. Los brazos verticales salen con hombro_x = -(π/2 - inc).           */
  function acostado(j, modo){
    if(modo!=='sentado') tumbado = true;
    if(modo==='arriba'){  j.root.rotation.x=-Math.PI/2; j.root.position.set(0,0.17,0.55); }
    else if(modo==='abajo'){ prono(j, 0, 0.16); }
    else if(modo==='lado'){ j.root.rotation.x=-Math.PI/2; j.root.rotation.y=Math.PI/2; j.root.position.set(0,0.27,0.4); }
    else if(modo==='cuadrupedia'){ j.root.rotation.x=Math.PI/2; j.root.rotation.z=Math.PI; j.root.position.set(0,0.58,0.2);
      j.hombroL.rotation.x=-1.6; j.hombroR.rotation.x=-1.6;              // brazos verticales, manos en el suelo
      j.caderaL.rotation.x=-1.6; j.caderaR.rotation.x=-1.6;              // muslos verticales (flexión de cadera = hacia el suelo)
      j.rodillaL.rotation.x=1.5; j.rodillaR.rotation.x=1.5;              // espinillas apoyadas hacia atrás
      j.cabeza.rotation.x=-0.5; }
    else if(modo==='sentado'){ j.root.position.set(0,-0.64,0.3); j.root.rotation.x=-0.35; }
  }
  function prono(j, inc, y){
    tumbado = true;
    j.root.rotation.x=Math.PI/2+inc; j.root.rotation.z=Math.PI; j.root.position.set(0, y, 0.7);
    j.cabeza.rotation.x=-0.55;                         // mira al frente, no al suelo
  }
  const brazoVertical = inc => -(Math.PI/2 - inc);   // hombro_x para que el brazo caiga vertical en prono

  /* ============ Suelo v2 — abdominales boca arriba y apoyos con las manos plantadas ============
     · Boca arriba el frente del cuerpo mira al techo: SUBIR una pierna o un brazo es flexión
       (x<0) y despegar el tronco es torso_x>0. Con el signo contrario se hunden bajo el tatami.
     · Boca abajo, `apoyo()` coloca el cuerpo con los PIES fijos (aunque la cadera suba en pica o
       baje en cobra) y `brazoA()` resuelve hombro y codo por cinemática inversa para que la
       MANO no se mueva del suelo: las flexiones que desplazan el cuerpo no patinan.           */
  const L_BRAZO=0.30, L_ANTE=0.295, L_PIERNA=0.91, PIE_Y=0.06, PIE_Z=0.70, MANO_Y=0.045;
  const mezcla = (a,b,k)=>a+(b-a)*k;
  const tramo = (x,a,b)=>suave(clamp01((x-a)/(b-a)));          // 0→1 suave mientras x va de a a b
  const RODILLAS = {cad:-0.75, rod:1.92};                       // boca arriba, rodillas dobladas y pies apoyados
  function piernas(j, cad, rod){ j.caderaL.rotation.x=cad; j.caderaR.rotation.x=cad; j.rodillaL.rotation.x=rod; j.rodillaR.rotation.x=rod; }
  function manosOrejas(j){                                       // dedos junto a las orejas, codos abiertos (sin tirar del cuello)
    j.hombroL.rotation.set(-2.55,0,0.50); j.hombroR.rotation.set(-2.55,0,-0.50);
    j.codoL.rotation.x=-2.35; j.codoR.rotation.x=-2.35; }
  function manosCadera(j){                                       // brazos apoyados en el suelo junto a la cadera
    j.hombroL.rotation.set(0.24,0,0.26); j.hombroR.rotation.set(0.24,0,-0.26); }

  /* Cuerpo boca abajo con los pies fijos. lam = ángulo de las piernas sobre el suelo;
     inc = inclinación de la pelvis (negativa = pica, cadera arriba); arco = extensión del
     tronco (cobra); giro = guiñada sobre los pies; rodar = giro sobre el eje largo del cuerpo. */
  function apoyo(j, lam, inc, arco, giro, rodar){
    tumbado = true;
    const hd=L_PIERNA*Math.cos(lam), hy=PIE_Y+L_PIERNA*Math.sin(lam);        // cadera: distancia a los pies y altura
    j.root.rotation.set(Math.PI/2+inc, rodar||0, Math.PI+(giro||0));
    j.root.position.set(0, hy-L_PIERNA*Math.sin(inc), PIE_Z-(hd-L_PIERNA*Math.cos(inc)));
    j.caderaL.rotation.x=inc-lam; j.caderaR.rotation.x=inc-lam;
    j.torso.rotation.x=-(arco||0); j.cabeza.rotation.x=-0.55;
  }
  const k_q=new THREE.Quaternion(), k_m4=new THREE.Matrix4();
  const k_hS=new THREE.Vector3(), k_d=new THREE.Vector3(), k_p=new THREE.Vector3(), k_e=new THREE.Vector3(),
        k_uu=new THREE.Vector3(), k_ww=new THREE.Vector3(), k_u=new THREE.Vector3(), k_w=new THREE.Vector3(),
        k_x=new THREE.Vector3(), k_y=new THREE.Vector3(), k_z=new THREE.Vector3(),
        k_P1=new THREE.Vector3(), k_P2=new THREE.Vector3(), k_P3=new THREE.Vector3(), k_POLO=new THREE.Vector3();
  const enSuelo = (v, x, d, y)=>v.set(x, y==null?MANO_Y:y, PIE_Z-d);          // punto del tatami a distancia d de los pies
  function hombroMundo(j, L, out){ j.torso.updateWorldMatrix(true,false); return out.copy((L?j.hombroL:j.hombroR).position).applyMatrix4(j.torso.matrixWorld); }
  /* Orienta un brazo dadas las direcciones (mundo) del brazo `u` y del antebrazo `w` */
  function brazoDir(j, L, u, w, polo){
    const hombro=L?j.hombroL:j.hombroR, codo=L?j.codoL:j.codoR;
    j.torso.getWorldQuaternion(k_q).invert();
    k_u.copy(u).applyQuaternion(k_q); k_w.copy(w).applyQuaternion(k_q);
    k_y.copy(k_u).negate();
    k_z.copy(k_w).addScaledVector(k_u, -k_w.dot(k_u));                             // el antebrazo se dobla hacia +z del hombro
    if(k_z.lengthSq()<1e-5){ k_z.copy(polo).applyQuaternion(k_q).negate(); k_z.addScaledVector(k_u, -k_z.dot(k_u)); }
    k_z.normalize(); k_x.crossVectors(k_y,k_z);
    hombro.rotation.setFromRotationMatrix(k_m4.makeBasis(k_x,k_y,k_z));
    codo.rotation.set(-Math.acos(Math.max(-1, Math.min(1, k_u.dot(k_w)))), 0, 0);
  }
  /* Cinemática inversa: la mano va al punto P (mundo) y el codo se abre hacia `polo` */
  function brazoA(j, L, P, polo){
    hombroMundo(j, L, k_hS); k_d.subVectors(P,k_hS);
    const dist=Math.min((L_BRAZO+L_ANTE)*0.999, Math.max(0.08,k_d.length())); k_d.normalize();
    const a=Math.acos(Math.max(-1, Math.min(1, (L_BRAZO*L_BRAZO+dist*dist-L_ANTE*L_ANTE)/(2*L_BRAZO*dist))));
    k_p.copy(polo).addScaledVector(k_d, -polo.dot(k_d)); if(k_p.lengthSq()<1e-6) k_p.set(0,1,0); k_p.normalize();
    k_uu.copy(k_d).multiplyScalar(Math.cos(a)).addScaledVector(k_p, Math.sin(a));
    k_e.copy(k_hS).addScaledVector(k_uu, L_BRAZO);
    k_ww.copy(k_hS).addScaledVector(k_d, dist).sub(k_e).normalize();
    brazoDir(j, L, k_uu, k_ww, k_p);
  }
  /* Antebrazo apoyado: el codo apunta a C y la mano a M (plancha sobre un codo) */
  function brazoPor(j, L, C, M){
    hombroMundo(j, L, k_hS); k_uu.subVectors(C,k_hS).normalize(); k_e.copy(k_hS).addScaledVector(k_uu, L_BRAZO);
    k_ww.subVectors(M,k_e).normalize(); brazoDir(j, L, k_uu, k_ww, k_p.set(0,1,0));
  }
  /* Manos plantadas a `ancho` del centro y a distancia d de los pies; codos atrás y afuera.
     (Boca abajo el cuerpo está girado: el brazo izquierdo queda en −x del mundo.) */
  function manosPlantadas(j, ancho, d, abre){
    brazoA(j, true,  enSuelo(k_P1,-ancho,d), k_POLO.set(-(abre||0.35),0.45,1));
    brazoA(j, false, enSuelo(k_P1, ancho,d), k_POLO.set( (abre||0.35),0.45,1));
  }
  function flexionU(j, u){                                       // flexión clásica: u=0 arriba, u=1 pecho abajo
    const inc=0.37-0.18*u; prono(j,inc,0.06);
    j.hombroL.rotation.x=brazoVertical(inc)+0.85*u; j.hombroR.rotation.x=brazoVertical(inc)+0.85*u;
    j.codoL.rotation.x=-1.55*u; j.codoR.rotation.x=-1.55*u;
  }
  function crunchLateral(j, t, izq){                             // de costado, rodillas dobladas: el tronco sube de lado
    acostado(j,'lado'); const u=pulso(t), k=izq?1:-1;            // izq: recostado sobre el costado izquierdo
    if(!izq){ j.root.rotation.y=-Math.PI/2; vueltaSuelo = true; }   // sobre el otro costado, pero siempre de cara a la cámara
    piernas(j,-0.80,1.35);
    j.torso.rotation.z=k*0.42*u; j.cabeza.rotation.z=k*0.22*u;
    const arr=izq?j.hombroR:j.hombroL, carr=izq?j.codoR:j.codoL, aba=izq?j.hombroL:j.hombroR, caba=izq?j.codoL:j.codoR;
    arr.rotation.set(-0.35,0,-k*2.25); carr.rotation.x=-2.3;     // mano de arriba junto a la oreja
    aba.rotation.set(-1.35,0,0); caba.rotation.x=-0.25;          // brazo de abajo estirado al frente, apoyado
  }
  function flexionCodo(j, t, L){                                 // un antebrazo apoyado; el otro brazo empuja y el cuerpo rueda
    const u=pulso(t), s=L?-1:1, inc=0.15+0.10*u, rho=-0.08+0.56*u;
    apoyo(j, inc, inc, 0, 0, s*0.45*rho); j.torso.rotation.y=s*0.55*rho;
    brazoPor(j, L, enSuelo(k_P2, s*0.31, 1.30, 0.05), enSuelo(k_P3, s*0.20, 1.59, 0.04));
    brazoA(j, !L, enSuelo(k_P1, -s*0.36, 1.24), k_POLO.set(-s*0.5,0.4,1));
    j.cabeza.rotation.y=-s*0.15*u;
  }

  Object.assign(ANIM, {
    /* ---- boca arriba ---- */
    crunch(j,t){ acostado(j,'arriba'); const u=pulso(t);          // rodillas dobladas, despega los hombros
      piernas(j, RODILLAS.cad, RODILLAS.rod); manosOrejas(j);
      j.torso.rotation.x=0.55*u; j.cuello.rotation.x=0.10+0.20*u; },
    legraise(j,t){ acostado(j,'arriba'); const u=pulso(t);        // sube y baja: piernas rectas hasta la vertical, sin tocar el suelo
      piernas(j, -(0.13+1.36*u), 0); manosCadera(j); j.cuello.rotation.x=0.06; },
    bicycle(j,t){ acostado(j,'arriba'); const a=sin(t), l=0.5+0.5*a, r=1-l;   // una rodilla al pecho mientras la otra se estira
      j.caderaL.rotation.x=-(0.30+1.35*l); j.rodillaL.rotation.x=0.12+1.65*l;
      j.caderaR.rotation.x=-(0.30+1.35*r); j.rodillaR.rotation.x=0.12+1.65*r;
      manosOrejas(j); j.torso.rotation.x=0.42; j.torso.rotation.y=0.38*a; j.cuello.rotation.x=0.2; },
    flutter(j,t){ acostado(j,'arriba'); const a=sin(t);           // pataditas cortas y alternas, talones sin tocar el suelo
      j.caderaL.rotation.x=-(0.27+0.15*a); j.caderaR.rotation.x=-(0.27-0.15*a);
      j.rodillaL.rotation.x=0.05; j.rodillaR.rotation.x=0.05;
      manosCadera(j); j.torso.rotation.x=0.14; j.cuello.rotation.x=0.38; },    // mirada al ombligo
    kneecrunch(j,t){ acostado(j,'arriba'); const u=pulso(t);      // crunch con las rodillas arriba a 90°
      piernas(j,-1.57,1.57); manosOrejas(j);
      j.torso.rotation.x=0.10+0.52*u; j.cuello.rotation.x=0.12+0.2*u; },
    heeltouch(j,t){ acostado(j,'arriba'); const a=sin(t);         // hombros despegados; la mano va a tocar el talón de su lado
      piernas(j, RODILLAS.cad, RODILLAS.rod);
      j.torso.rotation.x=0.26; j.torso.rotation.z=0.44*a; j.cuello.rotation.x=0.32; j.cabeza.rotation.z=0.15*a;
      const l=Math.max(0,-a), r=Math.max(0,a);                    // el brazo del lado que se inclina se estira; el otro se recoge
      j.hombroL.rotation.set(0.10-0.25*r,0,0.16+0.10*r); j.codoL.rotation.x=-0.55*r;
      j.hombroR.rotation.set(0.10-0.25*l,0,-0.16-0.10*l); j.codoR.rotation.x=-0.55*l; },
    star(j,t){ acostado(j,'arriba'); const a=sin(t), l=tramo(a,0.05,1), r=tramo(-a,0.05,1);   // en X: mano y pie contrarios se buscan arriba
      j.caderaL.rotation.set(-(0.05+1.22*l),0, 0.42*(1-l)); j.caderaR.rotation.set(-(0.05+1.22*r),0,-0.42*(1-r));
      j.hombroR.rotation.set(-(3.02-1.90*l),0,-0.62+0.92*l); j.hombroL.rotation.set(-(3.02-1.90*r),0, 0.62-0.92*r);
      j.torso.rotation.x=0.48*(l+r); j.torso.rotation.y=0.30*(r-l); j.cuello.rotation.x=0.28*(l+r); },
    hug(j,t){ acostado(j,'arriba'); const u=tramo(pulso(t),0.04,0.96);   // estirado → se recoge y abraza las rodillas
      piernas(j, -(0.10+1.80*u), 2.15*u);
      j.torso.rotation.x=0.92*u; j.cuello.rotation.x=0.25*u;
      j.hombroL.rotation.set(-(3.0-1.95*u),0, 0.30-0.62*u); j.hombroR.rotation.set(-(3.0-1.95*u),0,-0.30+0.62*u);
      j.codoL.rotation.x=-1.25*u; j.codoR.rotation.x=-1.25*u; },
    sidecrunch(j,t){ crunchLateral(j,t,false); },
    sidecrunchIzq(j,t){ crunchLateral(j,t,true); },

    /* ---- flexiones ---- */
    pushup(j,t){ flexionU(j, pulso(t)); },
    pushshort(j,t){ flexionU(j, 0.36+0.40*pulso(t)); },           // cortitas: solo la mitad del recorrido
    pushneg(j,t){                                                 // negativa: baja en 4 tiempos, sube de golpe
      flexionU(j, t<0.66 ? suave(t/0.66) : t<0.72 ? 1 : t<0.85 ? 1-suave((t-0.72)/0.13) : 0); },
    hindu(j,t){ const k=pulso(t);                                 // cobra: de la pica barre el suelo en U y sube el pecho; vuelve igual
      const lam=0.09+0.91*(1-tramo(k,0,0.55));
      const inc=k<0.55 ? mezcla(-0.74,0.06,tramo(k,0,0.55)) : mezcla(0.06,0.36,tramo(k,0.55,1));
      apoyo(j, lam, inc, 0.74*tramo(k,0.45,1));
      j.cabeza.rotation.x=mezcla(0.25,-0.62,suave(k));
      manosPlantadas(j, 0.30, 1.29); },
    sidepush(j,t){ const a=sin(t), u=a*a, inc=0.33-0.16*u;        // lado a lado: manos anchas, baja sobre una mano y luego la otra
      apoyo(j, inc, inc, 0, 0.17*a); j.cabeza.rotation.y=0.2*a;
      manosPlantadas(j, 0.50, 1.36, 0.9); },
    elbowpush(j,t){ flexionCodo(j,t,false); },
    elbowpushIzq(j,t){ flexionCodo(j,t,true); },
    planktouch(j,t){ const izq=t<0.5, u=pulso((t%0.5)/0.5), k=suave(u);   // plancha alta → pica y la mano toca el pie contrario
      apoyo(j, mezcla(0.37,1.0,k), mezcla(0.37,-0.70,k), 0); j.cabeza.rotation.x=mezcla(-0.55,0.30,k);
      const s=izq?-1:1, r=tramo(u,0.12,0.95);                     // s: lado (mundo) de la mano que viaja
      enSuelo(k_P2, s*0.29, 1.25).lerp(enSuelo(k_P3, -s*0.12, 0.10, 0.16), r); k_P2.y+=0.20*Math.sin(Math.PI*r);
      brazoA(j,  izq, k_P2, k_POLO.set(s*0.4,0.6,0.6));
      brazoA(j, !izq, enSuelo(k_P1, -s*0.29, 1.25), k_POLO.set(-s*0.35,0.45,1)); },
  });
  ANIM.legraise.dur=2.4; ANIM.flutter.dur=0.9; ANIM.kneecrunch.dur=2.2; ANIM.heeltouch.dur=1.7; ANIM.star.dur=2.8;
  ANIM.hug.dur=3.0; ANIM.sidecrunch.dur=2.1; ANIM.sidecrunchIzq.dur=2.1; ANIM.bicycle.dur=2.2;
  ANIM.pushshort.dur=1.1; ANIM.pushneg.dur=5.6; ANIM.hindu.dur=3.8; ANIM.sidepush.dur=4.2;
  ANIM.elbowpush.dur=2.6; ANIM.elbowpushIzq.dur=2.6; ANIM.planktouch.dur=4.6;

  /* Cada arquetipo de ejercicio → su propia animación */
  const ANIM_ARQ = {
    trote:ANIM.run, rodillas:ANIM.highknees, talones:ANIM.buttkicks, jumping:ANIM.jump, burpee:ANIM.burpee,
    mov_brazos:ANIM.armcircle, circulo_cadera:ANIM.hipcircle, gato:ANIM.catcamel, balanceo:ANIM.legswing, movilidad:ANIM.stretch,
    sentadilla:ANIM.squat, sumo:ANIM.sumo, zancada:ANIM.lunge, postura:ANIM.horse,
    jumpsquat:ANIM.jumpsquat, sidelunge:ANIM.sidelunge, skater:ANIM.skater,
    puente:ANIM.bridge, abduccion:ANIM.sideleg, gemelos:ANIM.calf,
    plancha:ANIM.plank, plancha_lateral:ANIM.sideplank,
    flexion:ANIM.pushup, fondo:ANIM.dips, pike:ANIM.pikepush,
    curl:ANIM.arms, remo:ANIM.row, press:ANIM.press, elevacion:ANIM.lateralraise,
    abdominal:ANIM.crunch, bicicleta:ANIM.bicycle, escalador:ANIM.mountain,
    legraise:ANIM.legraise, twist:ANIM.twist, superman:ANIM.superman, birddog:ANIM.birddog,
    tijera:ANIM.flutter, crunch_rodillas:ANIM.kneecrunch, toque_talones:ANIM.heeltouch, estrella:ANIM.star, abrazo:ANIM.hug,
    crunch_lateral:ANIM.sidecrunch, crunch_lateral_izq:ANIM.sidecrunchIzq,
    flexion_cobra:ANIM.hindu, flexion_lateral:ANIM.sidepush, flexion_corta:ANIM.pushshort, flexion_negativa:ANIM.pushneg,
    flexion_codo:ANIM.elbowpush, flexion_codo_izq:ANIM.elbowpushIzq, plancha_toque:ANIM.planktouch,
    patada:ANIM.kick, patada_lateral:ANIM.sidekick, patada_atras:ANIM.backkick, patada_hacha:ANIM.axekick,
    roundhouse:ANIM.roundhouse, rodillazo:ANIM.kneestrike,
    avance_puno:ANIM.lungepunch, patada_salto:ANIM.jumpkick, rodillazo_salto:ANIM.flyingknee, creciente:ANIM.crescent,
    zancada_andando:ANIM.walklunge, desplazamiento:ANIM.sidestep,
    puno:ANIM.punch, puno_kiba:ANIM.punchhorse, guardia_karate:ANIM.guardia, gancho:ANIM.hook, codo:ANIM.elbow,
    bloqueo:ANIM.block, bloqueo_bajo:ANIM.blocklow, bloqueo_interior:ANIM.blockin, shuto:ANIM.shuto,
    espada:ANIM.sword, kamae:ANIM.kamae, equilibrio:ANIM.balance, grulla:ANIM.balance,
    estiramiento:ANIM.stretch, cuello:ANIM.cuello, cuadriceps:ANIM.cuadriceps, isquios:ANIM.isquios, hombros:ANIM.hombros,
    respiracion:ANIM.breathe, meditacion:ANIM.meditar, soltar:ANIM.soltar,
    hablar:ANIM.hablar, escuchar:ANIM.escuchar, saludo:ANIM.saludo, andar:ANIM.andar, seiza:ANIM.seiza,
  };

  function resolverAnim(arquetipo, arte){
    return (arte && ANIM_ARTE[arquetipo+'@'+arte]) || ANIM_ARQ[arquetipo] || ANIM.breathe;
  }

  /* ---------------- Personaje con modelo .glb ----------------
     Carga el modelo y, cada cuadro, orienta sus huesos para que
     "copien" la pose del motor procedural (rig). Reusa las 67
     animaciones sin re-hacerlas para el nuevo esqueleto.            */
  // Articulaciones que el motor necesita orientar, y el hueso "hijo" del que sale su dirección de reposo
  const CANON = ['Back','Head','UpperarmLeft','ForearmLeft','HandLeft','UpperarmRight','ForearmRight','HandRight',
                 'ThighLeft','ShinLeft','FootLeft','ThighRight','ShinRight','FootRight'];
  const ESENCIALES = ['Back','Head','UpperarmLeft','UpperarmRight','ThighLeft','ThighRight'];
  const HIJO = {UpperarmLeft:'ForearmLeft',ForearmLeft:'HandLeft',ThighLeft:'ShinLeft',ShinLeft:'FootLeft',
                UpperarmRight:'ForearmRight',ForearmRight:'HandRight',ThighRight:'ShinRight',ShinRight:'FootRight',Back:'Head'};

  /* Clasifica un hueso a la convención del motor a partir de su nombre.
     Acepta Blender (Upperarm.Right / Upperarm.R), Mixamo (mixamorig:RightArm), Quaternius, etc.
     OJO: three.js SANEA los nombres al cargar y borra puntos/corchetes, así que un
     "Upperarm.R" de Blender llega como "UpperarmR" — por eso también detectamos una
     L/R final pegada a una letra (patrón .L/.R saneado). */
  function clasificar(raw){
    const orig = String(raw||'');
    const s = orig.toLowerCase();
    if(/head/.test(s)) return 'Head';
    if(/spine|chest|thorax|torso|(^|[^a-z])back([^a-z]|$)/.test(s)) return 'Back';
    let izq = /left/.test(s) || /(^|[._\- ])l([._\- ]|$)/.test(s);
    let der = /right/.test(s) || /(^|[._\- ])r([._\- ]|$)/.test(s);
    if(!izq && !der){                                        // ".L/.R" de Blender ya saneado → "…L"/"…R"
      if(/[a-z]L$/.test(orig)) izq = true;
      else if(/[a-z]R$/.test(orig)) der = true;
    }
    const lado = izq ? 'Left' : der ? 'Right' : '';
    if(!lado) return null;                                   // las extremidades necesitan lado
    let role;
    if(/hand|wrist/.test(s))                    role='Hand';
    else if(/foot|ankle/.test(s))               role='Foot';
    else if(/forearm|lowerarm|foarm/.test(s))   role='Forearm';
    else if(/thigh|upleg|upperleg/.test(s))     role='Thigh';
    else if(/shin|calf|lowerleg/.test(s))       role='Shin';
    else if(/arm/.test(s))                      role='Upperarm';   // tras descartar "forearm"
    else if(/leg/.test(s))                      role='Shin';       // Mixamo: "LeftLeg" es la espinilla
    else return null;
    return role + lado;
  }
  // Ante varias columnas (Spine, Spine1, Spine2…) elige la más cercana al pecho
  function puntajeBack(s){
    if(/chest|thorax/.test(s)) return 100;
    const m = s.match(/spine\D*(\d+)/); if(m) return 10 + parseInt(m[1],10);
    if(/spine/.test(s)) return 10;
    return 5;
  }
  function mapearHuesos(crudos){
    const out={}, sc={};
    for(const b of crudos){
      const c = clasificar(b.name); if(!c) continue;
      if(c==='Back'){ const s=puntajeBack(b.name.toLowerCase()); if(!(c in out)||s>sc[c]){ out[c]=b; sc[c]=s; } }
      else if(!(c in out)) out[c]=b;                         // el primero que aparece gana
    }
    return out;
  }
  // Dirección de reposo de una articulación = hacia su hueso hijo real (según el propio esqueleto)
  function dirReposo(bone, hijoCanon, bones){
    let hijo = null;
    if(hijoCanon && bones[hijoCanon] && bones[hijoCanon].parent===bone) hijo = bones[hijoCanon];
    if(!hijo) hijo = bone.children.find(c=>c.isBone) || null;
    if(hijo){ const v=hijo.position.clone(); if(v.lengthSq()>1e-8) return v.normalize(); }
    return new THREE.Vector3(0,1,0);
  }
  function base64ABuffer(b64){
    const bin=atob(b64), n=bin.length, u=new Uint8Array(n);
    for(let i=0;i<n;i++) u[i]=bin.charCodeAt(i);
    return u.buffer;
  }
  function cargarGLB(archivo, color, giroY){
    if(typeof THREE.GLTFLoader==='undefined'){ rig.visible=true; return; }
    const giroQuat = giroY ? new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0), giroY) : null;
    const loader=new THREE.GLTFLoader();
    const alError=function(e){ console.warn('GLB:',e); rig.visible=true; };
    const alCargar=function(g){
      const cont=new THREE.Group(); const obj=g.scene;
      cont.add(obj); puesto.add(cont); obj.updateWorldMatrix(true,true);
      // normalizar tamaño (~1.7 m) y apoyar los pies en el suelo
      let box=new THREE.Box3().setFromObject(obj); const size=box.getSize(new THREE.Vector3());
      const esc=1.7/(size.y||1); obj.scale.setScalar(esc); obj.updateWorldMatrix(true,true);
      box=new THREE.Box3().setFromObject(obj);
      obj.position.y -= box.min.y;
      obj.position.x -= (box.min.x+box.max.x)/2;
      obj.position.z -= (box.min.z+box.max.z)/2;
      const crudos=[]; let malla=null;
      obj.traverse(o=>{
        if(o.isBone) crudos.push(o);
        if(o.isSkinnedMesh) malla=o;
        if(o.isMesh){
          o.frustumCulled=false; o.castShadow=true; o.receiveShadow=false;
          // conservar el material del glTF (mantiene skinning); solo tintamos si se pidió un color
          const mats=Array.isArray(o.material)?o.material:[o.material];
          mats.forEach(m=>{ if(m){ if(color!=null && m.color) m.color.setHex(color); m.skinning=true; m.needsUpdate=true; } });
        }
      });
      // Clasifica los huesos a la convención del motor (acepta Mixamo, Quaternius, Blender…)
      const bones=mapearHuesos(crudos);
      const rest={};
      for(const c of CANON){ if(bones[c]) rest[c]=dirReposo(bones[c], HIJO[c], bones); }
      // ¿Están los huesos imprescindibles? Si no, no arriesgamos un modelo congelado: volvemos al procedural.
      const faltan = ESENCIALES.filter(b=>!bones[b]);
      if(faltan.length){
        console.warn('GLB '+archivo+': esqueleto no compatible, faltan', faltan.join(', '),
                     '— uso el personaje procedural. (Huesos hallados:', Object.keys(bones).join(', ')||'ninguno', ')');
        puesto.remove(cont); rig.visible=true; return;
      }
      glbActivo={root:cont,obj,bones,rest,malla,giro:giroQuat};
      rig.visible=false;
    };
    const data = window.MODELOS_GLB && window.MODELOS_GLB[archivo];
    if(data) loader.parse(base64ABuffer(data), '', alCargar, alError);   // incrustado (funciona en file://)
    else loader.load(archivo, alCargar, undefined, alError);             // respaldo: cargar el archivo
  }

  const _v=()=>new THREE.Vector3(); const _q=new THREE.Quaternion();
  function apuntar(bone, restDir, dirWorld){
    if(!bone||!restDir||dirWorld.lengthSq()<1e-8) return;
    bone.parent.getWorldQuaternion(_q); _q.invert();
    const tl=dirWorld.normalize().applyQuaternion(_q).normalize();
    bone.quaternion.setFromUnitVectors(restDir, tl);
  }
  function retarget(){
    const j=rig.userData.j, B=glbActivo.bones, R=glbActivo.rest;
    glbActivo.root.position.copy(rig.position);       // sigue al motor (incluye tumbarse/saltar)
    glbActivo.root.quaternion.copy(rig.quaternion);
    if(glbActivo.giro) glbActivo.root.quaternion.multiply(glbActivo.giro);   // corrige orientación si hace falta
    glbActivo.root.updateMatrixWorld(true);
    const shL=j.hombroL.getWorldPosition(_v()), shR=j.hombroR.getWorldPosition(_v());
    const elL=j.codoL.getWorldPosition(_v()),   elR=j.codoR.getWorldPosition(_v());
    const haL=j.codoL.localToWorld(_v().set(0,-0.29,0)), haR=j.codoR.localToWorld(_v().set(0,-0.29,0));
    const hpL=j.caderaL.getWorldPosition(_v()), hpR=j.caderaR.getWorldPosition(_v());
    const knL=j.rodillaL.getWorldPosition(_v()), knR=j.rodillaR.getWorldPosition(_v());
    const ftL=j.rodillaL.localToWorld(_v().set(0,-0.45,0)), ftR=j.rodillaR.localToWorld(_v().set(0,-0.45,0));
    const pel=j.pelvis.getWorldPosition(_v()), nec=j.cuello.getWorldPosition(_v()), hea=j.cabeza.localToWorld(_v().set(0,0.2,0));
    apuntar(B['Back'], R['Back'], nec.clone().sub(pel));
    apuntar(B['UpperarmLeft'], R['UpperarmLeft'], elL.clone().sub(shL));
    apuntar(B['ForearmLeft'],  R['ForearmLeft'],  haL.clone().sub(elL));
    apuntar(B['UpperarmRight'],R['UpperarmRight'],elR.clone().sub(shR));
    apuntar(B['ForearmRight'], R['ForearmRight'], haR.clone().sub(elR));
    apuntar(B['ThighLeft'],    R['ThighLeft'],    knL.clone().sub(hpL));
    apuntar(B['ShinLeft'],     R['ShinLeft'],     ftL.clone().sub(knL));
    apuntar(B['ThighRight'],   R['ThighRight'],   knR.clone().sub(hpR));
    apuntar(B['ShinRight'],    R['ShinRight'],    ftR.clone().sub(knR));
    apuntar(B['Head'], R['Head'], hea.clone().sub(nec));
    glbActivo.obj.updateMatrixWorld(true);            // refresca matrices de los huesos
    if(glbActivo.malla) glbActivo.malla.skeleton.update();  // y deforma la malla
  }

  /* ---------------- Entorno: el dojo ----------------
     Se construye UNA vez; cada ambiente decide qué partes se ven
     (paredes, cielo, linternas, haces de luz) y con qué luz.     */
  let suelo, luzDir, luzHemi, luzAmb, sombra;
  const E = {};                     // piezas del entorno: E.sala, E.cielo, E.haces, E.polvo, E.linternas, E.jardin
  let matSuelos = {};

  /* Texturas fotográficas (assets/texturas.js, Poly Haven CC0). Si faltan, se usan las dibujadas en canvas. */
  const HAY_TEX=()=>!!window.TEXTURAS, imagenes={};
  function foto(clave, canal, rx, ry){
    const k=[clave,canal,rx,ry].join(); if(imagenes[k]) return imagenes[k];
    const t=new THREE.TextureLoader().load(window.TEXTURAS[clave][canal]); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(rx||1,ry||rx||1); t.anisotropy=8; if(canal==='c') t.encoding=THREE.sRGBEncoding; return imagenes[k]=t;
  }
  function conFoto(clave, color, extra, rx, ry, relieve){
    const o=Object.assign({roughness:0.8, metalness:0}, extra||{});
    if(HAY_TEX() && window.TEXTURAS[clave]){ o.map=foto(clave,'c',rx,ry); o.normalMap=foto(clave,'n',rx,ry); o.normalScale=new THREE.Vector2(relieve||1,relieve||1); if(window.TEXTURAS[clave].r) o.roughnessMap=foto(clave,'r',rx,ry); }
    const m=new THREE.MeshStandardMaterial(o); if(color!=null) m.color=lin(color).multiplyScalar(o.map?1.35:1); return m;
  }
  function madera(color){ return conFoto('madera', color||0x4a2f1c, {roughness:0.66, metalness:0.03}, 1.1, 1.1, 1.2); }
  /* uv en metros y con la veta a lo largo de la pieza: así la madera tiene la misma escala en una viga y en un listón */
  function uvMetros(geo, w, h, d){
    const P=geo.attributes.position, N=geo.attributes.normal, U=geo.attributes.uv, largo=w>=h&&w>=d?0:h>=d?1:2, a=(P.count*7.3+w*3.1+h*5.7+d)%1;
    for(let i=0;i<P.count;i++){ const v=[P.getX(i),P.getY(i),P.getZ(i)], n=[Math.abs(N.getX(i)),Math.abs(N.getY(i)),Math.abs(N.getZ(i))], cara=n[0]>0.5?0:n[1]>0.5?1:2, ejes=[0,1,2].filter(e=>e!==cara);
      const u=ejes.includes(largo)?largo:ejes[0], t=ejes.find(e=>e!==u); U.setXY(i, v[u]+a, v[t]+a*3); }
    return geo;
  }
  /* Medidas de la sala (m). El kamiza está al fondo (z negativa); la puerta, en z = FRENTE, y tú
     entras desde el jardín. El suelo interior es y = 0; el jardín queda un escalón más abajo. */
  const ANCHO=8.4, FONDO=-3.6, FRENTE=5.4, LADO=4.2, ALTO=2.85, ZOC=0.72, PUERTA=0.98, JARDIN_Y=-0.32;
  function construirEntorno(){
    // suelos intercambiables: el interior (tarima o tatami, a escala real) y el gran plano exterior
    matSuelos = {
      madera: conReflejo(HAY_TEX() ? conFoto('tarima', 0xd9b48c, {roughness:0.62}, 5.0, 5.3, 0.7) : new THREE.MeshStandardMaterial({map:texturaDe(texMadera(), 5.2, 5.6), roughness:0.42, metalness:0.02}), 0.38),
      tatami: conReflejo(HAY_TEX() ? conFoto('tatami', 0xf0e2b8, {roughness:0.92}, 4.6, 5, 1.2) : new THREE.MeshStandardMaterial({map:texturaDe(texTatami(), 4.6, 5), roughness:0.95}), 0.04),
      grava:  new THREE.MeshStandardMaterial(Object.assign({map:texturaDe(texGrava(), 14, 14), roughness:1}, HAY_TEX()?{normalMap:foto('grava','n',14,14)}:{})),
      liso:   new THREE.MeshStandardMaterial({color:lin(0xb7bbb5), roughness:1}),
    };
    suelo = new THREE.Mesh(new THREE.PlaneGeometry(60,60), matSuelos.liso);
    suelo.rotation.x = -Math.PI/2; suelo.receiveShadow=true; scene.add(suelo);

    /* --- Sala: paredes bajas de madera, shoji encima, pilares, vigas, techo, kamiza --- */
    const sala = new THREE.Group(); scene.add(sala); E.sala=sala;
    const mOscura = madera(0x2e1c10), mPilar = madera(0x4a301c), mZocalo = conFoto('tablas', 0x6b452b, {roughness:0.6}, 0.8, 0.8, 1.2), mBarro = conFoto('barro', 0x9a8062, {roughness:1}, 0.6, 0.6, 0.45);
    E.tarima = new THREE.Mesh(new THREE.PlaneGeometry(ANCHO+0.2, FRENTE-FONDO+0.2), matSuelos.madera);
    E.tarima.rotation.x=-Math.PI/2; E.tarima.position.z=(FRENTE+FONDO)/2; E.tarima.receiveShadow=true; sala.add(E.tarima);
    const texSh = texturaDe(texShoji(),1,1);
    E.matShoji = new THREE.MeshStandardMaterial({map:texSh, emissiveMap:texSh, emissive:lin(0xf7eedb), emissiveIntensity:0.5, roughness:1, side:THREE.DoubleSide});
    const caja=(g,x,y,z,w,h,d,m,sombraSi)=>{ const o=new THREE.Mesh(uvMetros(new THREE.BoxGeometry(w,h,d),w,h,d), m); o.position.set(x,y,z); o.castShadow=sombraSi!==false; o.receiveShadow=true; g.add(o); return o; };
    const cil=(g,x,y,z,r1,r2,h,m,n)=>{ const o=new THREE.Mesh(new THREE.CylinderGeometry(r1,r2,h,n||16), m); o.position.set(x,y,z); o.castShadow=true; o.receiveShadow=true; g.add(o); return o; };
    function panelShoji(x,y,z,w,h,rotY){
      const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h), E.matShoji); m.position.set(x,y,z); m.rotation.y=rotY||0; sala.add(m); return m;
    }
    const zocalo=(x,y,z,w,h,d)=>{ caja(sala,x,h-0.03,z,w,0.06,d+0.05,mOscura,false); return caja(sala,x,y,z,w,h,d,mZocalo,false); };
    const pilar=(x,z)=>caja(sala,x,ALTO/2,z,0.18,ALTO,0.18,mPilar);
    const viga=(x,y,z,w,h,d)=>caja(sala,x,y,z,w,h,d,mOscura);
    // pared del fondo: 2 shoji · kamiza · tablillas · shoji
    const cortes=[-ANCHO/2,-2.7,-0.95,0.95,2.7,ANCHO/2];
    for(let i=0;i<cortes.length-1;i++){
      const a=cortes[i], b=cortes[i+1], w=b-a, cx=(a+b)/2;
      zocalo(cx, ZOC/2, FONDO, w, ZOC, 0.12);
      if(i===2){                                                             // kamiza: nicho con el kakejiku, el arreglo floral y una vela
        const tab=caja(sala,cx,ZOC+(ALTO-ZOC)/2,FONDO,w,ALTO-ZOC,0.10,mBarro,false); tab.castShadow=false;
        const kk=new THREE.Mesh(new THREE.PlaneGeometry(0.62,1.45), new THREE.MeshStandardMaterial({map:texturaDe(texKakejiku('道'),1,1), roughness:0.9}));
        kk.position.set(cx,1.70,FONDO+0.07); sala.add(kk);
        [2.44,0.965].forEach(y=>{ const rod=cil(sala,cx,y,FONDO+0.09,0.02,0.02,0.72,mOscura,10); rod.rotation.z=Math.PI/2; });
        viga(cx, 0.80, FONDO+0.22, 1.7, 0.06, 0.40);
        const y0=0.83, z0=FONDO+0.22;
        const cuenco=cil(sala,cx-0.58,y0+0.05,z0,0.10,0.05,0.10,mat(0x2f3f4a,{roughness:0.3}));       // ikebana: rama y flores
        const rama=madera(0x3a2414);
        [[0.0,0.42,0.18],[0.10,0.30,-0.35],[-0.06,0.22,0.6]].forEach(([dx,h,inc])=>{ const r=cil(sala,cuenco.position.x+dx*0.4,y0+0.10+h/2,z0,0.004,0.008,h,rama,6); r.rotation.z=inc;
          for(let k=0;k<5;k++){ const u=0.35+k*0.15, f=new THREE.Mesh(new THREE.SphereGeometry(0.017+0.008*aleatorio(),8,6), mat(k%2?0xe9b7b3:0xd8707a,{roughness:0.8})); f.position.set(cuenco.position.x+dx*0.4-Math.sin(inc)*h*(u-0.5)+(aleatorio()-0.5)*0.05, y0+0.10+h/2+Math.cos(inc)*h*(u-0.5), z0+(aleatorio()-0.5)*0.05); f.castShadow=true; sala.add(f); } });
        cil(sala,cx+0.56,y0+0.07,z0,0.022,0.022,0.14,mat(0xf1e6cf)); cil(sala,cx+0.56,y0+0.008,z0,0.05,0.055,0.016,mOscura);
        const llama=new THREE.Mesh(new THREE.SphereGeometry(0.012,8,8), new THREE.MeshBasicMaterial({color:0xffc873})); llama.scale.y=2; llama.position.set(cx+0.56,y0+0.165,z0); sala.add(llama); E.llama=llama;
        E.vela = new THREE.PointLight(0xffb060, 0.0, 2.8, 2); E.vela.position.set(cx+0.56,1.10,z0+0.06); scene.add(E.vela);
      } else if(i===3){                                                      // nafudakake: los nombres de quienes entrenan aquí
        caja(sala,cx,ZOC+(ALTO-ZOC)/2,FONDO,w,ALTO-ZOC,0.08,mBarro,false);
        E.lienzoTab=lienzo(720,420); pintarTablillas(E.lienzoTab,''); E.texTab=texturaDe(E.lienzoTab,1,1);
        const t=new THREE.Mesh(new THREE.PlaneGeometry(1.42,0.83), new THREE.MeshStandardMaterial({map:E.texTab, roughness:0.75})); t.position.set(cx,1.50,FONDO+0.075); sala.add(t);
        caja(sala,cx,1.95,FONDO+0.07,1.54,0.06,0.07,mOscura); caja(sala,cx,1.05,FONDO+0.07,1.54,0.06,0.07,mOscura);
      } else panelShoji(cx, ZOC+(ALTO-ZOC)/2, FONDO+0.005, w-0.02, ALTO-ZOC);
      pilar(a, FONDO);
    }
    pilar(ANCHO/2, FONDO);
    // paredes laterales
    for(const s of [-1,1]){
      const zs=[FONDO,-1.35,0.9,3.15,FRENTE];
      for(let i=0;i<zs.length-1;i++){
        const a=zs[i], b=zs[i+1], d=b-a, cz=(a+b)/2;
        zocalo(s*LADO, ZOC/2, cz, 0.12, ZOC, d);
        panelShoji(s*LADO-s*0.005, ZOC+(ALTO-ZOC)/2, cz, d-0.02, ALTO-ZOC, -s*Math.PI/2);
        pilar(s*LADO, b);
      }
      viga(s*LADO, ALTO-0.06, (FRENTE+FONDO)/2, 0.24, 0.16, FRENTE-FONDO);
      viga(s*(LADO-0.06), 2.05, (FRENTE+FONDO)/2, 0.08, 0.10, FRENTE-FONDO);        // nageshi
    }
    // pared de la entrada, con el hueco de la puerta
    for(const s of [-1,1]){
      const w=LADO-PUERTA, cx=s*(PUERTA+w/2);
      zocalo(cx, ZOC/2, FRENTE, w, ZOC, 0.12);
      for(const k of [0,1]) panelShoji(s*(PUERTA+w*(0.25+0.5*k)), ZOC+(ALTO-ZOC)/2, FRENTE, w/2-0.02, ALTO-ZOC);
      pilar(s*PUERTA, FRENTE);
    }
    caja(sala,0,2.48,FRENTE,2*PUERTA,0.74,0.10,madera(0x5e3e26),false);
    caja(sala,0,2.10,FRENTE,2*PUERTA+0.3,0.08,0.22,mOscura); caja(sala,0,0.012,FRENTE+0.03,2*PUERTA,0.03,0.24,mOscura,false);
    viga(0, ALTO-0.06, FONDO, ANCHO+0.3, 0.16, 0.26); viga(0, ALTO-0.06, FRENTE, ANCHO+0.3, 0.16, 0.26);
    viga(0, 2.05, FONDO+0.07, ANCHO, 0.10, 0.07).castShadow=false;
    for(let z=FONDO+1.05; z<FRENTE; z+=1.4) viga(0, ALTO+0.02, z, ANCHO, 0.18, 0.15);
    const techo=new THREE.Mesh(new THREE.PlaneGeometry(ANCHO+0.4, FRENTE-FONDO+0.4), HAY_TEX()?conFoto('tablas',0x4a3020,{roughness:0.8},7,7,1):madera(0x3a2617)); techo.rotation.x=Math.PI/2; techo.position.set(0,ALTO+0.12,(FRENTE+FONDO)/2); sala.add(techo);
    // puertas correderas de la entrada
    E.puertas=[-1,1].map(s=>{ const g=new THREE.Group(); g.position.set(s*PUERTA/2,0,FRENTE+0.09); sala.add(g);
      const m=new THREE.Mesh(new THREE.PlaneGeometry(PUERTA,1.54), E.matShoji); m.position.y=1.29; g.add(m);
      caja(g,0,0.27,0,PUERTA,0.52,0.035,mZocalo); caja(g,0,2.06,0,PUERTA,0.05,0.045,mOscura); caja(g,0,0.53,0,PUERTA,0.05,0.045,mOscura);
      [-1,1].forEach(k=>caja(g,k*(PUERTA/2-0.02),1.05,0,0.045,2.08,0.045,mOscura));
      const tirador=cil(g,-s*(PUERTA/2-0.02),1.0,0.026,0.026,0.026,0.012,mat(0x0b0908,{roughness:0.4})); tirador.rotation.x=Math.PI/2; g.userData={s}; return g; });
    // estante de bokken, taiko, rollos (biblioteca) y la vara de medir (mediciones)
    const soporte=new THREE.Group(); soporte.position.set(-1.82,0,FONDO+0.42); sala.add(soporte);
    [-0.42,0.42].forEach(x=>{ caja(soporte,x,0.45,0,0.05,0.90,0.06,mOscura); caja(soporte,x,0.02,0.04,0.07,0.04,0.30,mOscura); });
    [0.40,0.60,0.80].forEach((y,i)=>{ const bk=cil(soporte,0.02,y,0.05,0.013,0.017,1.05,madera(i===1?0x3d2415:0x9a6a38),10); bk.rotation.z=Math.PI/2; });
    const taiko=new THREE.Group(); taiko.position.set(-3.35,0,-2.75); taiko.rotation.y=0.75; sala.add(taiko);
    const barril=new THREE.Mesh(new THREE.LatheGeometry([[0.30,-0.32],[0.365,-0.16],[0.385,0],[0.365,0.16],[0.30,0.32]].map(p=>new THREE.Vector2(p[0],p[1])),32), mat(0x7a2416,{roughness:0.45})); barril.rotation.x=Math.PI/2; barril.position.y=0.86; barril.castShadow=true; taiko.add(barril);
    [-1,1].forEach(k=>{ const piel=cil(taiko,0,0.86,k*0.325,0.30,0.30,0.012,mat(0xe6d6b4,{roughness:0.8}),32); piel.rotation.x=Math.PI/2;
      for(let i=0;i<22;i++){ const t=i/22*TAU; esfera(taiko,0.011,0,Math.cos(t)*0.312,0.86+Math.sin(t)*0.312,k*0.30,1,1,1,E.mTachuela||(E.mTachuela=mat(0x1b1512,{roughness:0.35,metalness:0.6}))); }
      caja(taiko,k*0.33,0.30,0,0.07,0.62,0.09,mOscura); caja(taiko,0,0.06,k*0.2,0.80,0.07,0.07,mOscura); });
    const rollos=new THREE.Group(); rollos.position.set(3.45,0,FONDO+0.36); sala.add(rollos);
    [0.08,0.46,0.84,1.22].forEach(y=>caja(rollos,0,y,0,1.0,0.03,0.34,mOscura)); [-0.5,0.5].forEach(x=>caja(rollos,x,0.62,0,0.035,1.24,0.34,mOscura));
    const papeles=[0xe9dcc0,0xd9c49a,0x8e2f22,0x34506b,0x4e6a46];
    for(let f=0;f<3;f++) for(let i=0;i<9;i++){ const r=0.030+aleatorio()*0.012, o=cil(rollos,-0.41+i*0.102,0.10+f*0.38+r+(i%2)*0.055*(aleatorio()<0.5?1:0),0.01,r,r,0.27,mat(papeles[Math.floor(aleatorio()*5)],{roughness:0.9}),12); o.rotation.x=Math.PI/2; }
    const medida=new THREE.Group(); medida.position.set(-3.78,0,-0.9); sala.add(medida);
    caja(medida,0,1.0,0,0.05,2.0,0.10,madera(0xb98d57)); caja(medida,0.16,0.04,0,0.46,0.08,0.44,mOscura); caja(medida,0.14,1.66,0,0.30,0.03,0.10,mOscura);
    for(let i=0;i<36;i++) caja(medida,0.027,0.15+i*0.05,0.02-(i%5?0.01:0),0.004,0.004,i%5?0.03:0.06,mat(0x140c07),false);
    E.anclas={rollos:new THREE.Vector3(3.45,1.42,FONDO+0.4), medidas:new THREE.Vector3(-3.6,1.75,-0.9), nombres:new THREE.Vector3(1.82,2.3,FONDO+0.1)};
    // linternas de papel: dos al fondo de la sala y dos junto a la entrada
    E.linternas=[];
    const matLint = new THREE.MeshStandardMaterial({color:lin(0xf3e4c4), emissive:lin(0xffb070), emissiveIntensity:0.0, roughness:1});
    const matLint2 = matLint.clone(); matLint2.color=lin(0xd9492f); matLint2.emissive=lin(0xff5a34);
    const farolillo=(padre,x,y,z,m,esc)=>{ const g=new THREE.Group(); g.position.set(x,y,z); g.scale.setScalar(esc||1); padre.add(g);
      cil(g,0,0.22,0,0.006,0.006,0.24,mOscura,6);
      const perfil=[]; for(let i=0;i<=18;i++){ const u=i/18; perfil.push(new THREE.Vector2(0.09+0.11*Math.sin(Math.PI*u)+(i%2?0.004:0), -0.35+0.46*u)); }   // costillas de bambú
      const c=new THREE.Mesh(new THREE.LatheGeometry(perfil,24), m); g.add(c);
      [0.12,-0.36].forEach(yy=>cil(g,0,yy,0,0.095,0.095,0.035,mOscura)); return g; };
    [[-2.75,-2.2],[2.75,-2.2]].forEach(([x,z])=>{ farolillo(sala,x,ALTO-0.42,z,matLint);
      const pl=new THREE.PointLight(lin(0xffb268), 0, 6.5, 2); pl.position.set(x,ALTO-0.55,z+0.1); scene.add(pl); E.linternas.push({luz:pl, mat:matLint, fase:x, base:0.75}); });

    /* --- Llegada: fachada, alero de teja, engawa, camino de losas, arce, bambú y farol de piedra --- */
    const ext=new THREE.Group(); scene.add(ext); E.exterior=ext;
    const tierra=new THREE.Mesh(new THREE.PlaneGeometry(70,40), new THREE.MeshStandardMaterial({map:texturaDe(texGrava(),22,13), color:lin(0x9c9a86), roughness:1})); tierra.rotation.x=-Math.PI/2; tierra.position.set(0,JARDIN_Y,FRENTE+20.7); tierra.receiveShadow=true; ext.add(tierra);
    const mTabla=madera(0x6d4a2e); for(let i=0;i<7;i++) caja(ext,0,-0.03,FRENTE+0.28+i*0.158,9.6,0.05,0.148,mTabla); caja(ext,0,-0.19,FRENTE+1.22,9.6,0.26,0.05,mOscura);     // engawa
    const mLosa=mat(0x77766f,{roughness:0.95}); caja(ext,0,-0.24,FRENTE+1.65,1.5,0.17,0.62,mLosa);
    for(let i=0;i<9;i++){ const l=cil(ext,(i%2?0.16:-0.16)+(aleatorio()-0.5)*0.1,JARDIN_Y+0.02,FRENTE+2.5+i*0.80,0.44+aleatorio()*0.08,0.47,0.07,mLosa,9); l.scale.z=0.72; l.rotation.y=aleatorio()*3; }
    const mTejado=new THREE.MeshStandardMaterial({map:texturaDe(texTejas(),9,3), roughness:0.7}); const falda=new THREE.Mesh(new THREE.BoxGeometry(11.6,0.10,4.4), mTejado); falda.position.set(0,3.62,FRENTE-0.35); falda.rotation.x=0.44; ext.add(falda);
    caja(ext,0,2.70,FRENTE+1.66,11.6,0.13,0.08,mOscura); caja(ext,0,4.56,FRENTE-2.3,11.6,0.28,0.34,mat(0x23272c)); caja(ext,0,3.02,FRENTE-0.1,9,0.62,0.06,conFoto('barro', 0xb5a88f, {roughness:1}, 0.6, 0.6, 0.5),false);
    for(let x=-5.6;x<=5.6;x+=0.4){ const c=caja(ext,x,2.93,FRENTE+0.86,0.055,0.075,1.72,mPilar,false); c.rotation.x=0.26; }
    [-3.6,-1.55,1.55,3.6].forEach(x=>caja(ext,x,1.25,FRENTE+1.12,0.13,2.9,0.13,mPilar));
    const rot=new THREE.Mesh(new THREE.PlaneGeometry(1.15,0.43), new THREE.MeshStandardMaterial({map:texturaDe(texRotulo('道場'),1,1), roughness:0.8})); rot.position.set(0,2.47,FRENTE+0.13); ext.add(rot);
    [[-1.32,2.28],[1.32,2.28]].forEach(([x,y])=>{ farolillo(ext,x,y,FRENTE+1.0,matLint2,1.05);
      const pl=new THREE.PointLight(lin(0xff9a5c), 0, 7, 2); pl.position.set(x,y-0.15,FRENTE+1.35); scene.add(pl); E.linternas.push({luz:pl, mat:matLint2, fase:x*3, base:1.3, fuera:true}); });
    [[-0.34],[0.34]].forEach(([x])=>{ const z=new THREE.Mesh(new THREE.BoxGeometry(0.10,0.03,0.25), madera(0x9a7348)); [-0.06,0.06].forEach(d=>{ const o=z.clone(); o.position.set(x*3.2+d,-0.14,FRENTE+1.62); o.rotation.y=d; ext.add(o); }); });   // zapatos que otros dejaron
    // arce: tronco y nube de hojas (una sola malla instanciada)
    const mTronco=conFoto('corteza', 0x4a382b, {roughness:1}, 1, 2, 1.6), arce=new THREE.Group(); arce.position.set(3.15,JARDIN_Y,FRENTE+4.1); ext.add(arce);
    [[0,0.8,0,1.7,0.09,0.14,0.10],[-0.42,1.95,0.1,1.35,0.05,0.08,0.75],[0.36,1.95,-0.1,1.3,0.045,0.075,-0.6],[-1.05,2.6,0.2,1.1,0.02,0.045,1.2]].forEach(([x,y,z,h,r1,r2,inc])=>{ const t=cil(arce,x,y,z,r1,r2,h,mTronco,8); t.rotation.z=inc; });
    const NH=2400, hoja=(()=>{ const f=new THREE.Shape(); for(let i=0;i<10;i++){ const a=i/10*TAU+0.31, r=i%2?0.026:[0.066,0.060,0.050,0.050,0.060][i/2|0]; i?f.lineTo(Math.cos(a)*r,Math.sin(a)*r):f.moveTo(Math.cos(a)*r,Math.sin(a)*r); } return new THREE.ShapeGeometry(f); })(), im=new THREE.InstancedMesh(hoja, new THREE.MeshStandardMaterial({color:0xffffff, side:THREE.DoubleSide, roughness:0.85}), NH), O=new THREE.Object3D();
    const nubes=[[-1.5,2.85,0.2,0.9],[-0.6,3.1,0.0,1.0],[0.5,3.05,-0.2,0.95],[1.1,2.6,0.1,0.7],[-2.1,2.45,0.4,0.6]], tonos=[0xb5341c,0xd4562a,0x8f2417,0xe08a3a,0xc4452a].map(lin);
    for(let i=0;i<NH;i++){ const n=nubes[i%5], a=aleatorio()*TAU, b=Math.acos(2*aleatorio()-1), r=n[3]*Math.pow(aleatorio(),0.45);
      O.position.set(n[0]+r*Math.sin(b)*Math.cos(a), n[1]+r*0.55*Math.cos(b), n[2]+r*Math.sin(b)*Math.sin(a)); O.rotation.set(aleatorio()*6,aleatorio()*6,aleatorio()*6); O.updateMatrix(); im.setMatrixAt(i,O.matrix); im.setColorAt(i,tonos[Math.floor(aleatorio()*5)]); }
    im.castShadow=true; im.frustumCulled=false; arce.add(im);
    const pH=new Float32Array(26*3); for(let i=0;i<26;i++){ pH[i*3]=-1+aleatorio()*4.5; pH[i*3+1]=aleatorio()*3.4; pH[i*3+2]=FRENTE+2+aleatorio()*4.5; }
    const gH=new THREE.BufferGeometry(); gH.setAttribute('position',new THREE.BufferAttribute(pH,3)); E.hojas=new THREE.Points(gH,new THREE.PointsMaterial({size:0.10,map:new THREE.CanvasTexture(texHoja()),alphaTest:0.5,color:lin(0xc4452a)})); E.hojas.frustumCulled=false; ext.add(E.hojas);
    // bambú a los lados, setos y farol de piedra encendido
    const mBam=mat(0x6d8a43,{roughness:0.6}), mFol=new THREE.MeshStandardMaterial({color:lin(0x55713a), side:THREE.DoubleSide, roughness:0.9}), NB=1500, fol=new THREE.InstancedMesh((()=>{ const f=new THREE.Shape(); f.moveTo(0,0.17); f.quadraticCurveTo(0.028,0.03,0,-0.16); f.quadraticCurveTo(-0.028,0.03,0,0.17); return new THREE.ShapeGeometry(f,3); })(), mFol, NB); let nf=0;
    for(let i=0;i<34;i++){ const s=i%2?1:-1, x=s*(5.0+aleatorio()*2.6), z=FRENTE+0.8+aleatorio()*9, h=3.8+aleatorio()*2.2; const b=cil(ext,x,JARDIN_Y+h/2,z,0.028,0.042,h,mBam,7); b.rotation.z=(aleatorio()-0.5)*0.09;
      for(let k=0;k<44&&nf<NB;k++){ O.position.set(x+(aleatorio()-0.5)*0.9,JARDIN_Y+h*(0.45+aleatorio()*0.55),z+(aleatorio()-0.5)*0.9); O.rotation.set(aleatorio()*2-1,aleatorio()*6,aleatorio()*2-1); O.updateMatrix(); fol.setMatrixAt(nf++,O.matrix); } }
    fol.count=nf; fol.castShadow=true; fol.frustumCulled=false; ext.add(fol);
    const mSeto=mat(0x3c5230,{roughness:1}); [[-2.5,2.2,0.55],[-3.4,2.5,0.75],[2.6,2.3,0.5],[-3.0,5.2,0.6],[4.4,2.2,0.7]].forEach(([x,z,r])=>{ const o=new THREE.Mesh(new THREE.SphereGeometry(r,44,30), mSeto), P=o.geometry.attributes.position; for(let i=0;i<P.count;i++){ const X=P.getX(i),Y=P.getY(i),Z=P.getZ(i), k=1+0.045*Math.sin(X*19+Y*9)*Math.sin(Z*21+Y*13)+0.022*Math.sin(X*61+Z*17)*Math.sin(Y*57+Z*43); P.setXYZ(i,P.getX(i)*k,P.getY(i)*k*0.72,P.getZ(i)*k); } o.geometry.computeVertexNormals(); o.position.set(x,JARDIN_Y+r*0.45,FRENTE+z); o.castShadow=true; o.receiveShadow=true; ext.add(o); });
    const toroE=new THREE.Group(); toroE.position.set(-1.75,JARDIN_Y,FRENTE+3.4); ext.add(toroE);
    [[0.26,0.14,0.07,6],[0.10,0.62,0.44,10],[0.23,0.10,0.79,6],[0.34,0.13,1.17,6],[0.07,0.13,1.29,8]].forEach(([r,h,y,n])=>cil(toroE,0,y,0,r*(y>1.1&&n===6?0.35:1),r,h,mLosa,n));
    [0,1,2,3].forEach(k=>cil(toroE,Math.cos(k*TAU/4+0.78)*0.14,0.97,Math.sin(k*TAU/4+0.78)*0.14,0.025,0.025,0.27,mLosa,6)); E.brasa=new THREE.Mesh(new THREE.SphereGeometry(0.085,12,10), new THREE.MeshBasicMaterial({color:0xffb765})); E.brasa.position.y=0.95; toroE.add(E.brasa);
    // cada pieza repetida del edificio, fundida por material (menos llamadas de dibujo)
    [sala, ext].forEach(fundirEntorno);

    /* --- Haces de luz entrando por los shoji de la derecha + polvo en suspensión --- */
    const haces=new THREE.Group(); scene.add(haces); E.haces=haces;
    const matHaz=new THREE.MeshBasicMaterial({map:texturaDe(texHaz(),1,1), transparent:true, opacity:0.10, depthWrite:false, blending:THREE.AdditiveBlending, side:THREE.DoubleSide});
    for(let i=0;i<4;i++){
      const h=new THREE.Mesh(new THREE.PlaneGeometry(0.55+i*0.15, 5.2), matHaz);
      h.position.set(2.3-i*0.55, 1.9, -1.6+i*0.9); h.rotation.set(0,0.35,-0.62); haces.add(h);
    }
    const N=260, pos=new Float32Array(N*3); E.polvoVel=new Float32Array(N);
    for(let i=0;i<N;i++){ pos[i*3]=(aleatorio()-0.5)*7; pos[i*3+1]=aleatorio()*2.6; pos[i*3+2]=(aleatorio()-0.5)*6; E.polvoVel[i]=0.02+aleatorio()*0.05; }
    const geoP=new THREE.BufferGeometry(); geoP.setAttribute('position', new THREE.BufferAttribute(pos,3));
    E.polvo=new THREE.Points(geoP, new THREE.PointsMaterial({size:0.020, map:new THREE.CanvasTexture(texPolvo()), transparent:true, opacity:0.55, depthWrite:false, blending:THREE.AdditiveBlending, color:0xffe6c0}));
    scene.add(E.polvo);

    /* --- Exterior: cúpula de cielo, piedras y bambú (jardín zen) --- */
    E.cielo=new THREE.Mesh(new THREE.SphereGeometry(45,24,16), new THREE.MeshBasicMaterial({map:null, side:THREE.BackSide, fog:false}));
    scene.add(E.cielo);
    const jardin=new THREE.Group(); scene.add(jardin); E.jardin=jardin;
    const mPiedra=mat(0x5d5f60,{roughness:0.85});
    [[-2.2,-2.6,0.55,0.38],[2.6,-3.0,0.42,0.30],[3.1,-1.4,0.28,0.22],[-3.4,-0.8,0.32,0.20]].forEach(([x,z,r,h])=>{
      const pd=new THREE.Mesh(new THREE.SphereGeometry(r,16,12), mPiedra); pd.scale.set(1,h/r,0.8); pd.position.set(x,h*0.55,z); pd.castShadow=true; pd.receiveShadow=true; jardin.add(pd);
    });
    const mBambu=mat(0x7f9a4a,{roughness:0.6});
    for(let i=0;i<22;i++){
      const x=-6+aleatorio()*12, z=-5.5-aleatorio()*2.5, h=3.2+aleatorio()*1.8;
      const b=new THREE.Mesh(new THREE.CylinderGeometry(0.035,0.045,h,8), mBambu); b.position.set(x,h/2,z); b.rotation.z=(aleatorio()-0.5)*0.08; b.castShadow=true; jardin.add(b);
      for(let y=0.5;y<h;y+=0.6){ const nudo=new THREE.Mesh(new THREE.TorusGeometry(0.045,0.008,6,10), mat(0x5c7334)); nudo.rotation.x=Math.PI/2; nudo.position.set(x,y,z); jardin.add(nudo); }
    }
    // muro bajo del jardín, al fondo
    const muro=new THREE.Mesh(new THREE.BoxGeometry(14,1.1,0.3), mat(0xd8d2c4,{roughness:1})); muro.position.set(0,0.55,-5.2); muro.receiveShadow=true; muro.castShadow=true; jardin.add(muro);
    const teja=new THREE.Mesh(new THREE.BoxGeometry(14.3,0.12,0.5), mat(0x2f3338,{roughness:0.8})); teja.position.set(0,1.15,-5.2); jardin.add(teja);
    // farol de piedra (tōrō)
    const toro=new THREE.Group(); toro.position.set(2.9,0,-3.9); jardin.add(toro);
    [[0.34,0.18,0.09],[0.14,0.7,0.44],[0.30,0.20,0.98],[0.22,0.32,1.24],[0.42,0.14,1.47],[0.12,0.16,1.62]].forEach(([r,h,y])=>{
      const s=new THREE.Mesh(new THREE.CylinderGeometry(r,r*1.05,h,8), mPiedra); s.position.y=y; s.castShadow=true; toro.add(s);
    });
  }

  function fundirEntorno(g){                           // une las cajas y cilindros sueltos que comparten material (conserva las uv)
    const lotes=new Map();
    g.children.slice().forEach(m=>{ if(!m.isMesh || m.isInstancedMesh || m===E.tarima || !m.geometry.index || m.children.length || m===E.llama) return;
      const k=[m.material.uuid,m.castShadow,m.receiveShadow].join(); if(!lotes.has(k)) lotes.set(k,[]); lotes.get(k).push(m); });
    const v=new THREE.Vector3(), nm=new THREE.Matrix3();
    lotes.forEach(l=>{ if(l.length<2) return; const pos=[],nor=[],uv=[],idx=[];
      l.forEach(m=>{ m.updateMatrix(); nm.getNormalMatrix(m.matrix); const P=m.geometry.attributes.position,N=m.geometry.attributes.normal,U=m.geometry.attributes.uv,I=m.geometry.index.array,b=pos.length/3;
        for(let i=0;i<P.count;i++){ v.fromBufferAttribute(P,i).applyMatrix4(m.matrix); pos.push(v.x,v.y,v.z); v.fromBufferAttribute(N,i).applyMatrix3(nm).normalize(); nor.push(v.x,v.y,v.z); uv.push(U?U.getX(i):0,U?U.getY(i):0); }
        for(let i=0;i<I.length;i++) idx.push(b+I[i]); g.remove(m); m.geometry.dispose(); });
      const geo=new THREE.BufferGeometry(); geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); geo.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3)); geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2)); geo.setIndex(idx);
      const u=new THREE.Mesh(geo,l[0].material); u.castShadow=l[0].castShadow; u.receiveShadow=l[0].receiveShadow; g.add(u); });
  }

  /* ---- Tarima pulida: refleja la sala ----
     Se dibuja la escena en espejo (cámara reflejada en y = 0) a media resolución y el material del
     suelo la mezcla con la madera, más cuanto más rasante es la mirada. Se apaga en equipos lentos. */
  const REF={mapa:{value:null}, matriz:{value:new THREE.Matrix4()}, on:{value:0}}; let refTarget=null, refCam=null;
  function conReflejo(m, fuerza){
    const uF={value:fuerza};
    m.onBeforeCompile=sh=>{
      Object.assign(sh.uniforms,{uRefMapa:REF.mapa, uRefMat:REF.matriz, uRefOn:REF.on, uRefF:uF});
      sh.vertexShader='uniform mat4 uRefMat; varying vec4 vRef;\n'+sh.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\n  vRef = uRefMat * modelMatrix * vec4(transformed,1.0);');
      sh.fragmentShader='uniform sampler2D uRefMapa; uniform float uRefOn; uniform float uRefF; varying vec4 vRef;\n'+
        sh.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        if(uRefOn>0.5){
          vec2 uvR = vRef.xy/vRef.w; vec3 r=vec3(0.0); float w=0.0;
          uvR.x += (diffuseColor.g-0.10)*0.012;
          for(int i=-2;i<=2;i++) for(int k=0;k<=3;k++){ float p=1.0-float(k)*0.18; r+=texture2D(uRefMapa, uvR+vec2(float(i)*0.0022,float(k)*0.0055)).rgb*p; w+=p; }
          r = pow(r/w, vec3(2.2));
          float ras = pow(1.0-clamp(dot(normalize(vNormal),normalize(vViewPosition)),0.0,1.0), 2.2);
          totalEmissiveRadiance += r*(0.10+0.90*ras)*uRefF;
        }`);
    };
    m.customProgramCacheKey=()=>'dojo-reflejo';
    return m;
  }
  const _pM=new THREE.Vector3(), _dM=new THREE.Vector3(), _uM=new THREE.Vector3();
  function pintarReflejo(){
    if(!refTarget){ refTarget=new THREE.WebGLRenderTarget(512,512,{minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter}); refTarget.texture.encoding=THREE.sRGBEncoding; REF.mapa.value=refTarget.texture; refCam=new THREE.PerspectiveCamera(); }
    const d=renderer.domElement, w=Math.max(64,Math.round(d.width/2)), h=Math.max(64,Math.round(d.height/2));
    if(refTarget.width!==w||refTarget.height!==h) refTarget.setSize(w,h);
    camera.updateMatrixWorld();
    _pM.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(_dM); _uM.set(0,1,0).applyQuaternion(camera.quaternion);
    refCam.position.set(_pM.x,-_pM.y,_pM.z); refCam.up.set(_uM.x,-_uM.y,_uM.z);
    refCam.lookAt(_pM.x+_dM.x, -(_pM.y+_dM.y), _pM.z+_dM.z);
    refCam.projectionMatrix.copy(camera.projectionMatrix); refCam.projectionMatrixInverse.copy(camera.projectionMatrixInverse); refCam.updateMatrixWorld();
    refCam.matrixWorldInverse.copy(refCam.matrixWorld).invert();
    REF.matriz.value.set(0.5,0,0,0.5, 0,0.5,0,0.5, 0,0,0.5,0.5, 0,0,0,1).multiply(refCam.projectionMatrix).multiply(refCam.matrixWorldInverse);
    const auto=renderer.shadowMap.autoUpdate, ex=E.exterior.visible; renderer.shadowMap.autoUpdate=false;
    E.tarima.visible=false; sombra.visible=false; E.exterior.visible=false; E.polvo.visible=false;
    renderer.setRenderTarget(refTarget); renderer.render(scene, refCam); renderer.setRenderTarget(null);
    E.tarima.visible=true; sombra.visible=true; E.exterior.visible=ex; E.polvo.visible=true; renderer.shadowMap.autoUpdate=auto;
  }

  /* Luz de entorno: una sala mínima (papel luminoso a los lados, madera arriba y abajo) filtrada con
     PMREM. Da volumen a telas y piel en las zonas que la luz directa no alcanza. */
  const entornos={};
  function luzEntorno(f){
    const k=f.cielo?'ext':f.paredes?(f.cieloDe||'dia'):'liso'; if(entornos[k]) return entornos[k];
    const C={dia:[0xfff3da,1.0,0x5a3c24], tarde:[0xffb981,0.8,0x4a2a18], noche:[0xff9d58,0.28,0x18120f], ext:[0xcfe0f2,1.0,0x8a8468], liso:[0xffffff,0.9,0xa8a8a8]}[k];
    const es=new THREE.Scene(), cj=(w,h,d,x,y,z,c,i)=>{ const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d), new THREE.MeshBasicMaterial({color:lin(c).multiplyScalar(i), side:THREE.DoubleSide})); m.position.set(x,y,z); es.add(m); };
    cj(10,0.1,10,0,-1.5,0,C[2],0.8); cj(10,0.1,10,0,2.6,0,k==='ext'?C[0]:C[2],k==='ext'?1:0.5);
    cj(0.1,1.9,9,4.5,1.2,0,C[0],C[1]*1.5); cj(0.1,1.9,9,-4.5,1.2,0,C[0],C[1]*0.7); cj(9,1.9,0.1,0,1.2,-4.5,C[0],C[1]*0.6); cj(9,4,0.1,0,0.6,4.8,C[2],0.7);
    const g=new THREE.PMREMGenerator(renderer), t=g.fromScene(es,0.035).texture; g.dispose(); return entornos[k]=t;
  }

  const cielos={};
  function aplicarFondo(f){
    scene.background = lin(f.bg);
    scene.fog = new THREE.Fog(lin(f.niebla[0]), f.niebla[1], f.niebla[2]);
    const tipo=f.cieloDe||'dia';
    if(!cielos[tipo]){ cielos[tipo]=new THREE.CanvasTexture(texCielo(tipo)); cielos[tipo].encoding=THREE.sRGBEncoding; }
    E.cielo.material.map=cielos[tipo]; E.cielo.material.needsUpdate=true;
    E.nieblaExt=lin({dia:0xc3cdd2, tarde:0xc98a68, noche:0x10141d}[tipo]); E.nieblaInt=lin(f.niebla[0]); E.fondo=f;
    scene.environment=luzEntorno(f);
    if(matSuelos[f.suelo]) E.tarima.material=matSuelos[f.suelo];
    suelo.material = f.paredes ? matSuelos.liso : (matSuelos[f.suelo]||matSuelos.liso); suelo.visible=!f.paredes;
    luzDir.color.copy(lin(f.luz[0])); luzDir.intensity=f.luz[1];
    luzHemi.color.copy(lin(f.hemi[0])); luzHemi.groundColor.copy(lin(f.hemi[1])); luzHemi.intensity=f.hemi[2]*0.55;
    luzAmb.intensity=f.amb*0.5;
    BORDE.value = f.borde!=null ? f.borde : 1;             // brillo de contorno del personaje según la luz
    renderer.toneMappingExposure = f.exp||1;
    E.sala.visible = !!f.paredes;
    E.cielo.visible = !!f.cielo;
    E.jardin.visible = !!f.cielo;
    E.haces.visible = !!f.haces;
    E.polvo.visible = !!f.paredes;
    E.matShoji.emissive.copy(lin(f.shoji[0])); E.matShoji.emissiveIntensity=f.shoji[1]; E.matShoji.color.copy(lin(f.papel||f.shoji[0])); E.papelInt=lin(f.shoji[0]); E.papelExt=lin(tipo==='dia'?0xf7eedb:0xffc27a);
    E.linternas.forEach(l=>{ l.luz.intensity = f.linternas?l.base:0; l.mat.emissiveIntensity = f.linternas?1.0:0.0; });
    E.brasa.visible=E.llama.visible=!!f.linternas;
    if(E.vela) E.vela.intensity = f.linternas?0.6:0;
    sombra.material.opacity = f.cielo?0.10:0.16;
  }

  /* ---- Reparto: el sensei (puesto), dos compañeros y tu propio cuerpo ---- */
  let puesto=null, actor=null, propio=null; const amigos=[];
  const S={x:0, z:-1.2, ry:0, destino:null, mirar:0, habla:0, boca:0, objetivo:'yo'};       // dónde está el sensei y qué hace con la mirada
  const todos=()=>[actor,...amigos,propio].filter(a=>a&&a.rig);
  function crearActor(p){ const grupo=new THREE.Group(), r=construirPersonaje(p); grupo.add(r); scene.add(grupo); r.reset(); return {grupo, rig:r, fundido:null, visible:true}; }

  function init(cont){
    if(listo){ contenedor=cont; cont.appendChild(renderer.domElement); resize(); return; }
    contenedor = cont;
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(32, 1, 0.06, 120);

    renderer = new THREE.WebGLRenderer({antialias:true, alpha:false, powerPreference:'high-performance'});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1, 2));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    cont.appendChild(renderer.domElement);
    activarArrastre(renderer.domElement);   // visor: girar el modelo · dojo: girar la cabeza

    luzHemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.6); scene.add(luzHemi);
    luzDir = new THREE.DirectionalLight(0xffffff, 1.0);
    luzDir.castShadow=true; luzDir.shadow.mapSize.set(2048,2048);
    luzDir.shadow.camera.near=0.5; luzDir.shadow.camera.far=22;
    luzDir.shadow.camera.left=-5; luzDir.shadow.camera.right=5; luzDir.shadow.camera.top=5; luzDir.shadow.camera.bottom=-5;
    luzDir.shadow.bias=-0.0006; luzDir.shadow.normalBias=0.02; luzDir.shadow.radius=2.5; scene.add(luzDir); scene.add(luzDir.target);
    luzAmb = new THREE.AmbientLight(0xffffff,0.15); scene.add(luzAmb);
    const relleno = new THREE.DirectionalLight(0xb9c4d8, 0.30); relleno.position.set(-3,2,4); scene.add(relleno);   // relleno frío frontal

    construirEntorno();
    sombra = new THREE.Mesh(new THREE.CircleGeometry(0.42,28),
      new THREE.MeshBasicMaterial({color:0x000000, transparent:true, opacity:0.16, depthWrite:false}));
    sombra.rotation.x = -Math.PI/2; sombra.position.y = 0.012; scene.add(sombra);   // sombra de contacto (refuerza la real)

    actor=crearActor(personajes.sensei); puesto=actor.grupo; rig=actor.rig;
    amigos.push(crearActor(reparto.companera), crearActor(reparto.companero));
    amigos.forEach((a,i)=>{ a.lado=i?1:-1; a.fase=i?0.045:-0.03; a.rig.scale.setScalar(i?0.98:0.91); });
    propio=crearActor(reparto.alumno); propio.fase=0.015;                           // tu cuerpo: la cabeza no se ve, pero sí proyecta sombra
    const invisible=o=>{ if(o.isMesh){ o.material=new THREE.MeshBasicMaterial({colorWrite:false, depthWrite:false}); } }, jp=propio.rig.userData.j;
    if(propio.rig.userData.primeraPersona) propio.rig.userData.primeraPersona(); else { jp.cuello.traverse(invisible); jp.torso.children.forEach(invisible); } jp.torso.position.y+=0.09;     // cabeza y pecho solo dan sombra; los brazos, algo altos para que entren en tu mirada
    aplicarFondo(fondos[fondoActual]);
    listo = true;
    setPersonaje(personajeActual);     // aplica el personaje elegido (procedural o .glb)
    resize();
    arrancar();
  }

  function arrancar(){ if(raf) return; t0 = performance.now(); loop(); }
  let ultimoCuadro=0;
  function loop(){
    raf = requestAnimationFrame(loop);
    cuadro();
  }
  /* Calidad adaptable: 2 = todo · 1 = sin reflejo y menos resolución · 0 = además, sin compañeros */
  let calidad=2, medidos=0, sumaDt=0;
  function vigilarRitmo(dt){
    if(document.hidden || dt>0.4 || congelaT!=null) { medidos=0; sumaDt=0; return; }
    medidos++; if(medidos>40) sumaDt+=dt;                    // los primeros cuadros compilan materiales: no cuentan
    if(medidos<140) return;
    const media=sumaDt/100; medidos=0; sumaDt=0;
    if(media>1/32 && calidad>0){ calidad--; renderer.setPixelRatio(Math.min(window.devicePixelRatio||1, calidad?1.4:1)); resize(); }
  }
  const _vSombra = new THREE.Vector3();
  /* Ejercicios de suelo: los animadores tumban el cuerpo con la cabeza hacia el fondo (así se
     calculan apoyos y manos plantadas). Visto desde la cámara de clase quedaría escorzado desde
     los pies, así que después de posar se gira todo el cuerpo sobre la vertical para verlo de
     PERFIL (cabeza a la derecha y algo hacia la cámara). En pantallas verticales se deja más en
     diagonal para que quepa. `suelo01` avisa a la cámara, que baja a encuadrar el tatami.       */
  let tumbado = false, vueltaSuelo = false, suelo01 = 0;
  const _qSuelo = new THREE.Quaternion(), EJE_Y = new THREE.Vector3(0,1,0), CENTRO_SUELO = -0.28;
  const pantallaVertical = () => camera ? Math.max(0, Math.min(1, (1.15-camera.aspect)*2.2)) : 0;   // 0 = paisaje · 1 = retrato
  function girarSuelo(j){
    const v = pantallaVertical();
    _qSuelo.setFromAxisAngle(EJE_Y, -(Math.PI/2 + 0.32 + 0.45*v) + (vueltaSuelo ? Math.PI : 0));
    j.root.position.z -= CENTRO_SUELO; j.root.position.applyQuaternion(_qSuelo);
    j.root.quaternion.premultiply(_qSuelo);
  }
  function posar(a, anim, t, ahora){                   // posa a un actor en el origen (los apoyos usan coordenadas del mundo) — luego se coloca
    const r=a.rig, j=r.userData.j;
    a.grupo.position.set(0,0,0); a.grupo.rotation.set(0,0,0); a.grupo.updateMatrix(); a.grupo.matrixWorld.copy(a.grupo.matrix);
    r.reset(); tumbado=false; vueltaSuelo=false;
    anim(j, t);
    if(tumbado) girarSuelo(j);
    if(a.fundido) aplicarFundido(a, j, ahora);
    vida(r, ahora);
    return tumbado;
  }
  const fraccion = x=>((x%1)+1)%1;
  function cuadro(){                                   // un fotograma: posa a todos, retarget, ambiente, cámara y render
    const ahora=performance.now(); const crudo=(ahora-(ultimoCuadro||ahora))/1000, dt=Math.min(0.1,crudo); ultimoCuadro=ahora; reloj+=dt;
    const yo = modoCam==='yo', dur = ((animador && animador.dur) || 2.0) * tempo;   // duración de un ciclo (s), según el tempo de la clase
    const vuelta = (ahora-t0)/1000/dur;
    const t = congelaT!=null ? (congelaT%1) : fraccion(vuelta);
    const enSueloYa = posar(actor, animador||ANIM.breathe, t, ahora);
    puesto.updateMatrixWorld(true);
    if(glbActivo) retarget();                          // el modelo .glb copia la pose (en el origen)
    suelo01 = congelaT!=null ? (enSueloYa?1:0) : suelo01 + ((enSueloYa?1:0) - suelo01)*Math.min(1, dt*3);
    if(yo){ moverSensei(dt); puesto.position.set(S.x,0,S.z); puesto.rotation.y=S.ry; }
    // compañeros: el mismo ejercicio, cada uno con su pequeño desfase, de cara al sensei
    const conAmigos = yo && calidad>0 && E.sala && (camera.aspect>0.75 || Math.abs(mirYaw)>0.3 || !enClase);
    amigos.forEach((a,i)=>{ a.grupo.visible=conAmigos; if(!conAmigos) return;
      const sentado=!enClase, anim=sentado?ANIM.seiza:(animador===ANIM.hablar?ANIM.escuchar:animador)||ANIM.breathe;
      const suel=posar(a, anim, congelaT!=null?congelaT:fraccion((sentado?ahora/5000:vuelta)+a.fase+1), ahora);
      a.k=(a.k||0)+((suel?1:0)-(a.k||0))*Math.min(1,dt*3);
      a.grupo.position.set(a.lado*(sentado?1.75:1.95+0.6*a.k), 0, sentado?-0.35:-0.35-0.2*a.k); a.grupo.rotation.y=sentado?-a.lado*Math.PI/2:Math.PI*(1-a.k); });
    // tu cuerpo, bajo tus ojos: brazos y piernas entran en cuadro y tu sombra cae sobre la tarima
    const conCuerpo = yo && conMiCuerpo && !enSueloYa && suelo01<0.25 && !/^(meditacion|seiza)$/.test(arqActual);
    propio.grupo.visible=conCuerpo;
    if(conCuerpo){
      const quieto=animador===ANIM.hablar||animador===ANIM.escuchar||animador===ANIM.andar;
      posar(propio, quieto?ANIM.breathe:animador||ANIM.breathe, congelaT!=null?congelaT:fraccion(vuelta-propio.fase+1), ahora);
      const r=propio.rig.userData.j.root; r.position.x=0; r.position.z=0; if(Math.abs(r.rotation.x)>0.5) propio.grupo.visible=false;
      propio.grupo.position.set(OJO.x,JARDIN_Y*fuera01,OJO.z-0.10); propio.grupo.rotation.y=Math.PI;
    }
    if(yo) escucharGolpes(dt);
    if(sombra){ puesto.updateMatrixWorld(true); rig.userData.j.pelvis.getWorldPosition(_vSombra); sombra.position.x=_vSombra.x; sombra.position.z=_vSombra.z; }   // bajo la cadera (tumbado, los pies quedan lejos)
    animarAmbiente(dt);
    colocarCamara(dt);
    if(yo) mirarAlAlumno(dt);
    ambientarSitio(dt, yo);
    const espejo = yo && calidad>1 && E.fondo.paredes && E.fondo.suelo==='madera' && camera.position.y>0.05;
    REF.on.value = espejo?1:0;
    if(espejo) pintarReflejo();
    renderer.render(scene, camera);
    vigilarRitmo(crudo);
    if(alCuadro) alCuadro();
  }
  function detener(){ if(raf){ cancelAnimationFrame(raf); raf=null; } ultimoCuadro=0; }

  /* Tempo del personaje: >1 más lento (principiante, 'despacio'), <1 más rápido (avanzado,
     'velocidad'). Se cambia conservando la fase para que el movimiento no salte. */
  let tempo = 1;
  function setTempo(f){
    f = (f>0) ? f : 1;
    if(f===tempo) return;
    const ahora = performance.now(), base = (animador && animador.dur) || 2.0;
    const fase = ((ahora-t0)/1000/(base*tempo))%1;
    tempo = f;
    t0 = ahora - fase*base*tempo*1000;
  }

  /* Fundido entre ejercicios: al cambiar de animación se guarda la pose que se ve
     en ese momento y, durante FUNDIDO_S, se interpola (slerp) hacia la nueva.
     Así el personaje se levanta de la plancha o sale de la guardia en vez de
     "teletransportarse" de una pose a otra.                                     */
  const FUNDIDO_S = 0.65;
  const _qF = new THREE.Quaternion();
  function capturarFundido(a){
    if(!a || !a.rig || !listo) return;
    const j = a.rig.userData.j, poses = {};
    for(const k in j) poses[k] = j[k].quaternion.clone();
    a.fundido = {ini:performance.now(), poses, pos:j.root.position.clone()};
  }
  function aplicarFundido(a, j, ahora){
    const fundido=a.fundido;
    if(!fundido.dur)                                  // pasar del suelo a de pie (o al revés) necesita más tiempo
      fundido.dur = (fundido.poses.root.angleTo(j.root.quaternion) > 0.8 || Math.abs(fundido.pos.y-j.root.position.y)>0.4) ? 1.5 : FUNDIDO_S;
    const k = (ahora-fundido.ini)/1000/fundido.dur;
    if(k>=1 || congelaT!=null){ a.fundido=null; return; }
    const e = k*k*(3-2*k);
    for(const n in j){ if(!fundido.poses[n]) continue;
      _qF.copy(fundido.poses[n]).slerp(j[n].quaternion, e); j[n].quaternion.copy(_qF); }
    j.root.position.lerpVectors(fundido.pos, j.root.position.clone(), e);
  }
  /* Vida: el pecho respira, los ojos parpadean (o se cierran al meditar) y la boca se mueve al hablar */
  function vida(r, ahora){
    const u = r.userData;
    if(u.pecho){ const s = Math.sin(ahora/1000*TAU/4.2+(u.faseVida||(u.faseVida=Math.random()*6))); u.pecho.scale.set(1+0.012*s, 1+0.006*s, 0.64*(1+0.018*s)); }
    if(u.ojos){
      if(!u.parpadeo) u.parpadeo = ahora + 1500 + Math.random()*1500;
      const d = ahora - u.parpadeo; let c = 0;                // un parpadeo dura ~150 ms
      if(d>=0 && d<150) c = 1-Math.abs(d-75)/75; else if(d>=150) u.parpadeo = ahora + 2200 + Math.random()*3200;
      if(congelaT!=null) c = 0;                               // capturas y editor: ojos abiertos
      const cerrar = r===rig ? /^(meditacion|seiza)$/.test(arqActual) : /^meditacion$/.test(arqActual)||!enClase;
      u.cierre = congelaT!=null ? 0 : (u.cierre||0) + ((cerrar?1:0)-(u.cierre||0))*0.06; c=Math.max(c,u.cierre);
      if(u.humano) u.formas.parpado=c; else u.ojos.forEach(o=>{ o.sup.rotation.x=-0.34+1.34*c; });
    }
    if(u.humano){
      u.formas.boca=(r===rig?S.boca:0)*0.30; u.formas.puno+=(u.punoMeta-u.formas.puno)*(congelaT!=null?1:0.14); u.aplicarFormas();
    }
    if(u.boca){
      const b = r===rig ? S.boca : 0;
      u.boca.hueco.scale.y=0.05+0.52*b; u.boca.inf.position.set(0,-0.0085*b,-0.0015*b);
    }
  }
  /* La mirada del sensei: te busca con la cabeza y los ojos mientras habla o descansa */
  const _vM=new THREE.Vector3(), MIRA_SI=/^(hablar|escuchar|soltar|respiracion|andar|guardia_karate)$/;
  function mirarAlAlumno(dt){
    const j=rig.userData.j, quiere=MIRA_SI.test(arqActual)?1:0;
    S.mirar+=(quiere-S.mirar)*Math.min(1,dt*3);
    if(S.mirar<0.01 || glbActivo) return;
    j.torso.updateWorldMatrix(true,false); _vM.copy(camera.position); j.torso.worldToLocal(_vM); _vM.y-=0.74;
    let yaw=Math.atan2(_vM.x,_vM.z), pit=-Math.atan2(_vM.y,Math.hypot(_vM.x,_vM.z)); const w=S.mirar*(Math.abs(yaw)<1.9?1:0);
    yaw=acotar([-1.15,1.15],yaw)*w; pit=acotar([-0.4,0.5],pit)*w;
    S.yaw=(S.yaw||0)+(yaw-(S.yaw||0))*Math.min(1,dt*4); S.pit=(S.pit||0)+(pit-(S.pit||0))*Math.min(1,dt*4);
    j.cuello.rotation.y+=S.yaw*0.4; j.cabeza.rotation.y+=S.yaw*0.5; j.cuello.rotation.x+=S.pit*0.4; j.cabeza.rotation.x+=S.pit*0.5;
    (rig.userData.ojos||[]).forEach(o=>{ o.globo.rotation.set(S.pit*0.15+0.03*Math.sin(reloj*0.7), S.yaw*0.15+0.05*Math.sin(reloj*0.43)*Math.sin(reloj*1.9), 0); });
  }
  function moverSensei(dt){                            // camina hasta S.destino girando el cuerpo hacia donde va
    const o=S.habla && reloj-(S.labioEn||-9)<0.3 ? S.labio : S.habla ? (0.35+0.65*Math.abs(Math.sin(reloj*9.1)*Math.sin(reloj*5.3+1)))*(Math.sin(reloj*2.1)>-0.82?1:0.1) : 0;
    S.boca+=(o-S.boca)*Math.min(1,dt*22);
    const d=S.destino; if(!d) return;
    const dx=d.x-S.x, dz=d.z-S.z, dist=Math.hypot(dx,dz), giro=(a,b)=>{ const k=fraccion((b-a)/TAU+0.5)-0.5; return k*TAU; };
    if(dist>0.03){
      S.ry+=giro(S.ry,Math.atan2(dx,dz))*Math.min(1,dt*7);
      const v=Math.min(dist, 0.92*dt); S.x+=dx/dist*v; S.z+=dz/dist*v;
      S.pisada=(S.pisada||0)+v; if(S.pisada>0.55){ S.pisada=0; if(eventos.paso) eventos.paso('sensei'); }
      if(arqActual!=='andar') ponerAnim('andar');
    } else {
      if(arqActual==='andar') ponerAnim(d.luego||'escuchar');
      const g=giro(S.ry,d.ry||0); S.ry+=g*Math.min(1,dt*6);
      if(Math.abs(g)<0.03){ S.ry=d.ry||0; S.x=d.x; S.z=d.z; S.destino=null; if(d.fin) d.fin(); }
    }
  }
  /* Sonido de la técnica: mide la velocidad de manos y pies; al frenar en seco tras un latigazo,
     avisa (chasquido del gi). Así el sonido cae justo en el impacto de cualquier movimiento. */
  const PUNTAS=[['codoL',-0.29],['codoR',-0.29],['rodillaL',-0.45],['rodillaR',-0.45]], puntas=PUNTAS.map(()=>({p:new THREE.Vector3(),v:0,pico:0,on:false})), _vG=new THREE.Vector3();
  let golpeEn=0;
  function escucharGolpes(dt){
    if(dt<=0 || !eventos.golpe) return; const j=rig.userData.j;
    PUNTAS.forEach(([n,y],i)=>{ const q=puntas[i]; j[n].localToWorld(_vG.set(0,y,0)); const v=q.on?_vG.distanceTo(q.p)/dt:0; q.p.copy(_vG); q.on=true;
      if(v>q.pico) q.pico=v; else if(q.pico>4.2 && v<q.pico*0.55){ if(reloj-golpeEn>0.18 && marcial){ golpeEn=reloj; eventos.golpe(Math.min(1,q.pico/9), i>1); } q.pico=0; }
      else q.pico*=0.97; });
  }

  function animarAmbiente(dt){
    if(E.polvo && E.polvo.visible){                    // el polvo flota despacio en la luz
      const a=E.polvo.geometry.attributes.position, v=E.polvoVel;
      for(let i=0;i<v.length;i++){
        a.array[i*3+1]-=v[i]*dt; a.array[i*3]+=Math.sin(reloj*0.4+i)*0.02*dt;
        if(a.array[i*3+1]<0.05) a.array[i*3+1]=2.6;
      }
      a.needsUpdate=true;
    }
    if(E.linternas) E.linternas.forEach(l=>{           // las linternas titilan
      if(l.luz.intensity>0) l.luz.intensity=(l.base||0.6)*(1+0.08*Math.sin(reloj*7.3+l.fase)+0.05*Math.sin(reloj*13.1+l.fase*2));
    });
    if(E.vela && E.vela.intensity>0) E.vela.intensity=0.5+0.18*Math.sin(reloj*11+1.7)+0.1*Math.sin(reloj*23);
    if(E.hojas && E.exterior.visible){                 // hojas de arce que caen en la entrada
      const a=E.hojas.geometry.attributes.position;
      for(let i=0;i<a.count;i++){ a.array[i*3+1]-=(0.22+0.012*i%0.2)*dt; a.array[i*3]-=(0.18+0.22*Math.sin(reloj*1.3+i))*dt; a.array[i*3+2]+=0.14*Math.cos(reloj*0.9+i*2)*dt;
        if(a.array[i*3+1]<-0.3){ a.array[i*3+1]=3.4; a.array[i*3]=-1+((i*37)%50)/11; } }
      a.needsUpdate=true;
    }
  }

  /* Cámara según el modo. En pantallas verticales (móvil) se aleja y apunta más
     bajo para que el personaje quede entero y por encima del HUD. */
  function colocarCamara(dt){
    const vertical = pantallaVertical();
    if(modoCam==='libre'){                                // Biblioteca/editor: órbita con el dedo, encuadra el cuerpo entero
      if(camera.fov!==32){ camera.fov=32; camera.updateProjectionMatrix(); }
      const R=radioLibre+1.5*vertical, ce=Math.cos(el);
      camera.position.set(Math.sin(az)*ce*R, 0.95+Math.sin(el)*R, Math.cos(az)*ce*R);
      camera.lookAt(0,miraLibre,0);
    } else colocarOjos(dt);
  }
  function activarArrastre(dom){
    dom.style.touchAction='none';
    dom.addEventListener('pointerdown', e=>{ arrastrando=true; arrX=e.clientX; arrY=e.clientY; try{ dom.setPointerCapture(e.pointerId); }catch(_){} });
    dom.addEventListener('pointermove', e=>{ if(!arrastrando) return;
      const dx=e.clientX-arrX, dy=e.clientY-arrY; arrX=e.clientX; arrY=e.clientY;
      if(modoLibre){ az -= dx*0.01; el = Math.max(-0.25, Math.min(0.95, el+dy*0.006)); }
      else { mirYaw=Math.max(-1.9,Math.min(1.9,mirYaw+dx*0.0032)); mirPit=Math.max(-0.75,Math.min(0.6,mirPit+dy*0.0026)); } });   // girar la cabeza
    const soltar=()=>{ arrastrando=false; };
    dom.addEventListener('pointerup', soltar); dom.addEventListener('pointercancel', soltar);
  }

  function resize(){
    if(!contenedor||!renderer) return;
    const w = contenedor.clientWidth||300, h = contenedor.clientHeight||340;
    renderer.setSize(w,h,false); camera.aspect=w/h; camera.updateProjectionMatrix();
  }

  /* ---------------- API pública ---------------- */
  let arqActual='respiracion';
  let arteActual=null;
  function setEjercicio(arquetipo, arte, izq){
    arte = arte||null;
    if(izq && ANIM_ARQ[arquetipo+'_izq']) arquetipo += '_izq';            // variante espejo: el lado izquierdo trabaja
    if(arquetipo===arqActual && arte===arteActual && animador) return;   // ya se está mostrando (p. ej. tras el cambio previo)
    capturarFundido(actor); amigos.forEach(capturarFundido); if(propio) capturarFundido(propio);
    arqActual=arquetipo; arteActual=arte; animador = resolverAnim(arquetipo, arte); t0 = performance.now(); mostrarBokken(); posturaManos();
  }
  function mostrarBokken(){ const v=/^(espada|kamae)$/.test(arqActual); todos().forEach(a=>{ if(a.rig.userData.bokken) a.rig.userData.bokken.visible=v; }); }
  /* Mano abierta al conversar, saludar, estirar o apoyarse; puño cerrado al golpear o con pesas */
  const PUNOS=/^(patada|roundhouse|rodillazo|avance_puno|creciente|puno|gancho|codo$|bloqueo|guardia|espada|kamae|curl|remo|press|elevacion|trote|rodillas|talones|desplazamiento|postura|zancada|equilibrio|grulla|sumo)/;
  function posturaManos(){ const abiertas=!PUNOS.test(arqActual); todos().forEach(a=>(a.rig.userData.manos||[]).forEach(m=>{ m.puno.visible=!abiertas; m.abierta.visible=abiertas; })); }
  function setFondo(clave){ if(!fondos[clave]) return; fondoActual=clave; if(listo) aplicarFondo(fondos[clave]); }
  function setPersonaje(clave){
    if(!personajes[clave]){ return; }
    personajeActual=clave;
    if(!listo) return;
    const p=personajes[clave];
    if(glbActivo){ puesto.remove(glbActivo.root); glbActivo=null; }   // quita el modelo anterior
    if(p.tipo==='glb'){
      rig.visible=false;            // el motor procedural queda invisible, solo anima
      cargarGLB(p.archivo, p.color, p.giroY);
    } else {
      puesto.remove(rig); rig=construirPersonaje(p); puesto.add(rig); actor.rig=rig; actor.fundido=null; rig.reset(); rig.visible=true; mostrarBokken(); posturaManos();
    }
  }
  function cicloFondo(){
    const ks=Object.keys(fondos).filter(k=>!fondos[k].oculto);
    setFondo(ks[(ks.indexOf(fondoActual)+1)%ks.length]); return fondos[fondoActual].nombre;
  }
  function cicloPersonaje(){ const ks=Object.keys(personajes); setPersonaje(ks[(ks.indexOf(personajeActual)+1)%ks.length]); return personajes[personajeActual].nombre; }

  /* ---- Visor libre para la Biblioteca / editor ----
     Monta el mismo lienzo 3D en otro contenedor, con giro libre y el
     personaje "karateka" (silueta clara para analizar el movimiento). */
  function montarEn(cont, arquetipo, arte, personaje){
    init(cont);                                   // crea el lienzo o lo re-monta aquí
    modoCam='libre'; modoLibre=true; congelaT=null; az=0.5; el=0.12; tempo=1;
    setFondo('zen');                              // fondo claro y neutro para analizar
    setPersonaje(personaje||'karateka');
    setEjercicio(arquetipo, arte);
    arrancar(); resize(); colocarCamara(0);
  }
  /* ================= LA VISITA: primera persona =================
     OJO es la posición de tus ojos y MIRA el punto que miras. caminar() te lleva de un sitio a
     otro con el vaivén del paso; reverencia() inclina la mirada; en clase la cámara se queda en
     tu puesto y baja contigo al suelo. Arrastrar gira la cabeza en cualquier momento. */
  const OJO={x:0,y:1.30,z:13.2}, MIRA={x:0,y:1.25,z:5}, PUESTO={x:0,z:3.05}, SITIO_SENSEI={x:0,z:-1.05};
  let fovBase=44, fovMeta=44, enClase=false, conMiCuerpo=false, mirYaw=0, mirPit=0, viaje=null, inclina=null, fuera01=1, puerta01=0, puertaMeta=0, alCuadro=null, marcial=false;
  const eventos={paso:null, golpe:null};
  const CALMA = window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches;
  function ponerAnim(arq){ setEjercicio(arq); }
  function colocarOjos(dt){
    const v=pantallaVertical(), hacia=r=>1-Math.exp(-(dt||0)*r);
    let vaiven=0, lateral=0;
    if(viaje){
      const w=viaje, k=Math.min(1,(performance.now()-w.t0)/1000/w.dur), e=w.lineal?k:k*k*(3-2*k);
      OJO.x=mezcla(w.de.x,w.a[0],e); OJO.z=mezcla(w.de.z,w.a[2],e);
      OJO.y = w.escalon ? mezcla(w.de.y,w.a[1],tramo(OJO.z,w.escalon[0],w.escalon[1])) : mezcla(w.de.y,w.a[1],e);
      const em=suave(Math.min(1,k*1.15)); MIRA.x=mezcla(w.mde.x,w.mira[0],em); MIRA.y=mezcla(w.mde.y,w.mira[1],em); MIRA.z=mezcla(w.mde.z,w.mira[2],em);
      if(w.paso && !CALMA){ const d=e*w.dist, f=d/0.66, am=Math.min(1,Math.min(k,1-k)*8);
        vaiven=-0.026*Math.abs(Math.cos(Math.PI*f))*am; lateral=0.014*Math.sin(Math.PI*f)*am; }
      if(w.paso){ const n=Math.floor(e*w.dist/0.66); if(n>w.n){ w.n=n; if(eventos.paso) eventos.paso(OJO.z>FRENTE+1.3?'grava':'madera'); } }
      if(k>=1){ viaje=null; w.fin(); }
    } else if(enClase){                                   // en tu puesto: de pie, o sentado si el ejercicio es en el suelo
      const s=suave(suelo01), sentado=/^(meditacion|seiza)$/.test(arqActual)?1:0; bajar+=(sentado-bajar)*hacia(2.4); const m=Math.max(s,bajar*0.8), q=hacia(3.2);
      OJO.x+=(PUESTO.x-OJO.x)*q; OJO.y+=(mezcla(1.62,1.18,m)-OJO.y)*q; OJO.z+=(mezcla(PUESTO.z,2.45,s)-OJO.z)*q;
      MIRA.x+=(0-MIRA.x)*q; MIRA.y+=(mezcla(mezcla(0.98,0.62,bajar),0.10,s)-0.34*v*(1-0.3*s)-MIRA.y)*q; MIRA.z+=(-1.2-MIRA.z)*q;
    }
    fovBase+=(fovMeta-fovBase)*hacia(3);
    const fov=fovBase+15*v; if(Math.abs(camera.fov-fov)>0.02){ camera.fov=fov; camera.updateProjectionMatrix(); }
    if(!arrastrando){ const r=hacia(enClase||viaje?1.8:0.35); mirYaw-=mirYaw*r; mirPit-=mirPit*r; }   // al soltar, la mirada vuelve al frente
    let baja=0; if(inclina){ const k=(performance.now()-inclina.t0)/1000/inclina.dur; if(k>=1){ const f=inclina.fin; inclina=null; f(); } else baja=inclina.prof*tramo(k,0.05,0.38)*(1-tramo(k,0.58,0.95)); }
    const resp=CALMA?0:1, aire=0.006*Math.sin(reloj*1.45)*resp;
    camera.position.set(OJO.x+lateral+0.006*Math.sin(reloj*0.53)*resp, OJO.y+vaiven+aire-0.20*baja, OJO.z-0.22*baja);
    camera.lookAt(MIRA.x+0.012*Math.sin(reloj*0.37)*resp, MIRA.y+aire*0.5, MIRA.z);
    camera.rotateOnWorldAxis(EJE_Y, mirYaw); camera.rotateX(mirPit-baja);
  }
  let bajar=0;
  function ambientarSitio(dt, yo){                       // dentro o fuera: niebla, cielo, sombras y puertas
    puerta01+=(puertaMeta-puerta01)*Math.min(1,dt*2.6);
    E.puertas.forEach(g=>{ g.position.x=g.userData.s*(PUERTA/2+puerta01*0.93); });
    if(!yo) { E.exterior.visible=false; luzDir.target.position.set(0,0,0); luzDir.position.set(...E.fondo.luz[2]); return; }
    fuera01=tramo(camera.position.z,FRENTE+0.2,FRENTE+2.4);
    const ver = E.fondo.paredes && (camera.position.z>FRENTE-0.2 || puerta01>0.02);
    E.exterior.visible=ver; if(!E.fondo.cielo) E.cielo.visible=ver;
    if(E.fondo.paredes){ scene.fog.color.copy(E.nieblaInt).lerp(E.nieblaExt,fuera01); scene.fog.near=mezcla(E.fondo.niebla[1],9,fuera01); scene.fog.far=mezcla(E.fondo.niebla[2],46,fuera01); }
    E.matShoji.emissive.copy(E.papelInt).lerp(E.papelExt,fuera01); E.matShoji.emissiveIntensity=mezcla(E.fondo.shoji[1], E.fondo.cieloDe?0.75:0.35, fuera01);   // de noche la sala brilla vista desde el jardín
    const z=fuera01>0.02?mezcla(0.6,8.5,fuera01):0.6, L=E.fondo.luz[2]; luzDir.target.position.set(0,0,z); luzDir.position.set(L[0]*1.5,L[1]*1.5,L[2]*1.5+z);
  }
  const visita={
    /* Prepara la escena: 'fuera' (llegada) o 'dentro' (ya frente al sensei) */
    montar(cont, donde, fondo, personaje){
      init(cont); modoCam='yo'; modoLibre=false; congelaT=null; tempo=1; viaje=null; inclina=null; enClase=false; conMiCuerpo=false; marcial=false; mirYaw=mirPit=0;
      if(fondo) setFondo(fondo); if(personaje && personaje!==personajeActual) setPersonaje(personaje);
      camera.near=0.06; S.destino=null; S.x=SITIO_SENSEI.x; S.z=donde==='fuera'?-2.2:SITIO_SENSEI.z; S.ry=0;
      if(donde==='fuera'){ Object.assign(OJO,{x:0.1,y:1.30,z:FRENTE+8.4}); Object.assign(MIRA,{x:0,y:1.35,z:FRENTE}); puerta01=puertaMeta=0; fovBase=fovMeta=46; setEjercicio('seiza'); }
      else { Object.assign(OJO,{x:0,y:1.62,z:1.0}); Object.assign(MIRA,{x:0,y:1.46,z:-1.05}); puerta01=puertaMeta=0; fovBase=fovMeta=36; setEjercicio('escuchar'); }
      arrancar(); resize();
    },
    /* Cambia el lienzo de contenedor sin cortar la escena */
    mudar(cont){ init(cont); arrancar(); resize(); },
    caminar(a, mira, dur, op){ op=op||{}; if(viaje) viaje.fin();
      return new Promise(fin=>{ viaje=Object.assign({t0:performance.now(), dur:CALMA?0.05:dur, de:{...OJO}, mde:{...MIRA}, a, mira, n:0, dist:Math.hypot(a[0]-OJO.x,a[2]-OJO.z), fin},op); }); },
    apurar(){ if(viaje) viaje.t0-=viaje.dur*1000; if(inclina) inclina.t0-=inclina.dur*1000; },
    reverencia(prof, dur){ return new Promise(fin=>{ inclina={t0:performance.now(), prof:prof||0.6, dur:dur||3.2, fin}; }); },
    puertas(abrir){ puertaMeta=abrir?1:0; },
    zoom(f){ fovMeta=f; },
    cuerpo(si){ conMiCuerpo=si; },
    clase(){ enClase=true; conMiCuerpo=true; fovMeta=41; modoCam='yo'; modoLibre=false; congelaT=null; puertaMeta=0; if(Math.abs(S.x)+Math.abs(S.z-SITIO_SENSEI.z)>0.05) visita.sensei(SITIO_SENSEI.x,SITIO_SENSEI.z,0,'soltar'); },
    charla(dur){ enClase=false; marcial=false; conMiCuerpo=false; fovMeta=36; return visita.caminar([0,1.62,1.0],[0,1.46,S.destino?S.destino.z:S.z],dur||2.2,{paso:true}); },
    sensei(x,z,ry,luego){ return new Promise(fin=>{ S.destino={x,z,ry,luego,fin}; }); },
    gesto(arq){ if(!S.destino) setEjercicio(arq); },
    hablando(si){ S.habla=si?1:0; },
    boca(v){ S.labio=v; S.labioEn=reloj; },                          // apertura real de la voz (0-1), para mover los labios
    marcial(si){ marcial=!!si; },
    eventos,
    nombre(n){ if(!listo) return; pintarTablillas(E.lienzoTab, n||''); E.texTab.needsUpdate=true; },
    /* Posición en pantalla (px dentro del lienzo) de un punto con nombre, para sus rótulos */
    ancla(clave){ const p=E.anclas[clave].clone().project(camera), w=contenedor.clientWidth, h=contenedor.clientHeight; return {x:(p.x*0.5+0.5)*w, y:(-p.y*0.5+0.5)*h, detras:p.z>1}; },
    alCuadro(f){ alCuadro=f; },
    get calidad(){ return calidad; }, set calidad(v){ calidad=v; },
    estado:()=>({OJO:{...OJO},S:{x:S.x,z:S.z,ry:S.ry},arq:arqActual,viaje:!!viaje,puerta:puerta01,llamadas:renderer.info.render.calls,triangulos:renderer.info.render.triangles}),
  };
  function desmontar(){
    modoLibre=false; congelaT=null; finEdicion(); detener();
    if(renderer && renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
  }
  /* Control fino del visor (editor, pruebas): congelar una fase t∈[0,1) (null = reproducir)
     y fijar la órbita de la cámara libre (az, el en radianes; R distancia) */
  function congelar(t){ congelaT = (t==null) ? null : t; }
  let radioLibre = 6.6, miraLibre = 0.95;
  function orbita(a, e, R, y){ if(a!=null) az=a; if(e!=null) el=e; if(R) radioLibre=R; miraLibre = (y!=null) ? y : 0.95; }
  /* Duración base (s) de un ciclo del movimiento: una repetición. La clase la usa para que el
     personaje haga exactamente las repeticiones contadas (p. ej. los 50 sube y bajas). */
  function ciclo(arquetipo, arte){ const a=resolverAnim(arquetipo, arte); return (a && a.dur) || 2.0; }

  return {init, setEjercicio, setTempo, ciclo, setFondo, setPersonaje, cicloFondo, cicloPersonaje,
          detener, arrancar, resize, personajes, fondos,
          montarEn, visita, desmontar, congelar, orbita, renderAhora:()=>{ if(listo) cuadro(); },
          editable: claveEditable, editarInfo, valorPose, setValorPose,
          congelarEnFotograma, reproducirPreview, guardarEdicion, restablecerEdicion, finEdicion,
          get fondo(){return fondoActual}, get personaje(){return personajeActual},
          disponible(){ try{ const c=document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl')||c.getContext('experimental-webgl'))); }catch(e){ return false; } } };
})();

/* ============================================================
   NOTA — añadir un personaje con modelo .glb (Mixamo, Quaternius…):
   Forma fácil (recomendada), sin tocar este archivo:
     node tools/incrustar-glb.js <ruta.glb> [clave] [Nombre]
   La herramienta incrusta el modelo en assets/modelos.js y lo
   registra en assets/personajes-extra.js. Abre index.html y usa 🥷.

   El motor NO reproduce las animaciones del modelo: solo usa su
   MALLA y reorienta sus huesos para copiar los más de 70 movimientos del
   rig procedural (retargeting). Por eso basta con un modelo en pose
   de reposo/T-pose; sus huesos se mapean solos si siguen alguna
   convención habitual — ver clasificar(): acepta Mixamo
   (mixamorig:RightArm), Blender (Upperarm.Right), sufijos .L/.R, etc.
   Si el esqueleto no encaja, la consola lista los huesos hallados y
   se vuelve al personaje procedural automáticamente.
   ============================================================ */
