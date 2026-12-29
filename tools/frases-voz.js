/* Lista todas las frases que puede decir el sensei (una por línea, JSON). La usa tools/generar-voz.py.
   node tools/frases-voz.js > frases.json */
const fs=require('fs'), vm=require('vm'), path=require('path'), raiz=path.join(__dirname,'..'), lee=f=>fs.readFileSync(path.join(raiz,f),'utf8');
const Voz=require('../js/voz.js'), app=lee('js/app.js'), sensei=lee('js/sensei.js');
const datos=vm.runInNewContext(lee('js/ejercicios.js')+';({BIBLIOTECA,RUTINAS})',{window:{},Math,Object,console});
const trozo=(src,ini)=>{ const i=src.indexOf(ini), a=src.indexOf('{',i); let n=0,k=a; for(;;k++){ if(src[k]==='{')n++; if(src[k]==='}'&&!--n)break; } return vm.runInNewContext('('+src.slice(a,k+1)+')',{}); };
const FRASES=trozo(app,'const FRASES ='), MODOS=trozo(app,'const MODOS ='), QUE=trozo(sensei,'const QUE =');
const S=new Map(), di=t=>Voz.partes(t).forEach(p=>{ const k=Voz.clave(p); if(!S.has(k)) S.set(k,p); });
const rango=(a,b,f)=>{ for(let i=a;i<=b;i++) di(f(i)); };
Object.values(FRASES).flat().forEach(di); Object.values(MODOS).forEach(m=>{ di(m.suf); di(m.cue); });
datos.BIBLIOTECA.forEach(e=>{ di(e.nombre.replace(/ · /g,', ')); e.instrucciones.forEach(di); di(e.respiracion); });
['Lado derecho','Lado izquierdo','Con pesas','¡Ya!','Cambia de lado','la clase','Mantén el ritmo','Sigue mi ritmo'].forEach(di);
Object.values(QUE).forEach(q=>{ di('Hoy haremos '+q+'.'); di('Entonces '+q+'.'); di(q[0].toUpperCase()+q.slice(1)+'.'); });
rango(4,75,n=>n+' repeticiones.'); rango(3,75,n=>`Unos ${n} minutos.`); rango(1,75,n=>n+(n===1?' minuto.':' minutos.')); rango(1,80,n=>n+' técnicas.');
rango(2,30,n=>`Van ${n} días seguidos. `+n+' días seguidos.'); rango(5,20,n=>n+' días sin verte.');
di('Unos cuarenta minutos.'); ['diez','veinte','treinta','cuarenta','cincuenta','sesenta'].forEach(x=>di('Van '+x+'.')); di('Mitad.');
['quien empieza','cualquiera','quien lleva años'].forEach(x=>di(`Ahora te exijo como a ${x}.`)); ['Buenos días','Buenas tardes','Buenas noches'].forEach(di);
/* literales de texto de los dos archivos: anunciar(...), cues y decir(...) */
const literales=(src,re)=>src.split('\n').filter(l=>re.test(l)).forEach(l=>{ for(const m of l.matchAll(/'((?:[^'\\]|\\.)*)'|`((?:[^`\\$]|\\.)*)`/g)) prueba(m[1]||m[2]||''); for(const m of l.matchAll(/`([^`]*\$\{[^`]*)`/g)) m[1].split(/\$\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/).forEach(prueba); });
const prueba=t=>{ t=t.replace(/^[\s.,]+/,''); if(/[A-ZÁÉÍÓÚ¡¿]/.test(t[0]||'') && /[.!?¡]|\s/.test(t) && !/[<>{}=$\\]/.test(t)) di(t); };
literales(app.slice(app.indexOf('function construirCues'),app.indexOf('let usar3D')),/txt|base\.push/); literales(app.slice(app.indexOf('function anunciarPaso'),app.indexOf('const uno_de')),/anunciar|txt/);
const dentro=sensei.slice(sensei.indexOf('async function conversar')).split('\n').map(l=>l.replace(/preguntar\(\[.*$/,'').replace(/const op = .*$/,'').replace(/op\.unshift.*$/,'').replace(/\/\/ .*$/,'')).join('\n'); literales(dentro,/./);
/* frases que en el código van dentro de plantillas o condiciones */
['Pero escucha a tu cuerpo.','No importa: hoy estás aquí.','Esto es lo que llevas sobre esta madera.','No rompas el hilo.','Hoy es un buen eslabón. Mañana, otro.','La racha se cortó. Se empieza otra vez, sin drama.'].forEach(di);
process.stdout.write(JSON.stringify([...S].map(([clave,texto])=>({clave,texto})),null,0));
