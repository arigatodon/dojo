/* ============================================================
   VOZ GRABADA DEL SENSEI
   Todo lo que dice el sensei está pregrabado frase a frase (assets/voz/*.mp3) con un modelo de voz
   local (ver tools/generar-voz.py), así suena igual en cualquier equipo y sin conexión.
   assets/voz/indice.js → window.VOZ_INDICE = { clave: [archivo, segundos, envolvente] }
   La envolvente (un dígito 0-9 cada 80 ms) mueve la boca: con file:// no se puede analizar el audio.
   Si a un texto le falta alguna frase (un nombre propio, una cifra rara) se omite solo esa frase.
   ============================================================ */
const Voz = (function(){
  const clave = t => t.toLowerCase().normalize('NFC').replace(/[¡!¿?.,;:…()«»"“”]/g,' ').replace(/\s+/g,' ').trim();
  /* Texto → frases. El nombre del alumno no está grabado: se quita. «Siguiente:», el modo y el lado son frases aparte. */
  function partes(texto, nombre){
    let t = ' '+texto.replace(/🫁/g,'')+' ';
    if(nombre){ const n = nombre.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'); t = t.replace(new RegExp(', '+n+'(?=[.?!,])','gi'),'').replace(new RegExp('\\s'+n+'\\.\\s','gi'),' '); }
    return t.replace(/(Siguiente|Empezamos): /g,'$1.\n').replace(/, (despacio|velocidad|kime|Lado derecho|Lado izquierdo)(?=[.,])/g,'.\n$1')
      .replace(/([.!?…])\s+/g,'$1\n').split('\n').map(x=>x.trim()).filter(x=>clave(x));
  }
  const indice = () => window.VOZ_INDICE || {};
  let actual = null, turno = 0, reloj = null;
  const cache = new Map();
  function cargar(archivo){
    let a = cache.get(archivo); if(a) return a;
    a = new Audio('assets/voz/'+archivo); a.preload = 'auto'; cache.set(archivo, a);
    if(cache.size>40) cache.delete(cache.keys().next().value);
    return a;
  }
  const clips = (texto, nombre) => partes(texto, nombre).map(p=>indice()[clave(p)]).filter(Boolean);
  function parar(){ turno++; clearInterval(reloj); if(actual){ actual.pause(); actual = null; } }
  /* Devuelve false si no hay nada grabado para ese texto (entonces habla otra voz). */
  function hablar(texto, nombre, boca, fin, fallo){
    parar(); const lista = clips(texto, nombre), m = turno; if(!lista.length) return false;
    lista.forEach(c=>cargar(c[0]));
    const sigue = i=>{
      if(m!==turno) return; clearInterval(reloj);
      if(i>=lista.length){ actual = null; boca(0); fin(); return; }
      const [archivo,,env] = lista[i], a = cargar(archivo); actual = a; let hecho = false;
      const otro = ()=>{ if(hecho || m!==turno) return; hecho = true; a.onended = a.onerror = null; boca(0); setTimeout(()=>sigue(i+1), 130); };
      a.onended = otro; a.onerror = ()=>{ cache.delete(archivo); otro(); };
      try{ a.currentTime = 0; }catch(e){}
      a.play().then(()=>{ if(m!==turno) a.pause(); }).catch(()=>{ if(m===turno && !hecho){ hecho = true; parar(); fallo(); } });
      reloj = setInterval(()=>{ if(m===turno) boca((+env[Math.floor(a.currentTime/0.08)]||0)/9); }, 40);
    };
    sigue(0); return true;
  }
  const duracion = (texto, nombre) => clips(texto, nombre).reduce((s,c)=>s+c[1]+0.13, 0);
  return { hablar, parar, partes, clave, duracion, cubre:(t,n)=>clips(t,n).length };
})();
if(typeof module!=='undefined') module.exports = Voz;
