/* ============================================================
   HUMANOS — personas modeladas en Blender (assets/humanos/*.js)
   Cada una trae piel, ojos, pelo y un karategi con pliegues de una simulación de tela, atados a las
   MISMAS articulaciones (pivotes, alturas y largos) que usa js/escena3d.js. Por eso valen todas las
   animaciones: los huesos de la malla son los grupos `j.*` que mueven los animadores.
   Formas: `puno` (cierra los dedos), `parpado`, `boca` y `sonrisa`.
   ============================================================ */
const Humano = (function(){
  const cache={}, bin=(s,T)=>{ const b=atob(s), u=new Uint8Array(b.length); for(let i=0;i<b.length;i++) u[i]=b.charCodeAt(i); return new T(u.buffer); };
  function textura(uri){ const t=new THREE.TextureLoader().load(uri); t.encoding=THREE.sRGBEncoding; t.anisotropy=4; return t; }
  function geometria(d){
    const g=new THREE.BufferGeometry(), q=bin(d.p,Uint16Array), P=new Float32Array(d.n*3), nor=bin(d.nor,Int8Array), uv=bin(d.uv,Uint16Array);
    for(let i=0;i<q.length;i++) P[i]=q[i]/65535*d.esc[i%3]+d.min[i%3];
    g.setAttribute('position',new THREE.BufferAttribute(P,3));
    const N=new Float32Array(nor.length); for(let i=0;i<nor.length;i++) N[i]=nor[i]/127; g.setAttribute('normal',new THREE.BufferAttribute(N,3));
    g.setAttribute('uv',new THREE.BufferAttribute(uv,2,true));
    g.setAttribute('skinIndex',new THREE.BufferAttribute(bin(d.si,Uint8Array),4)); g.setAttribute('skinWeight',new THREE.BufferAttribute(bin(d.sw,Uint8Array),4,true));
    g.setIndex(new THREE.BufferAttribute(bin(d.i,d.i32?Uint32Array:Uint16Array),1));
    if(d.formas){ g.morphAttributes.position=[]; g.morphTargetsRelative=true; g.userData.formas={};
      Object.entries(d.formas).forEach(([n,f],k)=>{ const v=bin(f.k,Uint16Array), D=bin(f.d,Int16Array), A=new Float32Array(d.n*3);
        for(let i=0;i<v.length;i++) for(let c=0;c<3;c++) A[v[i]*3+c]=D[i*3+c]/32767*f.e;
        const a=new THREE.BufferAttribute(A,3); a.name=n; g.morphAttributes.position.push(a); g.userData.formas[n]=k; }); }
    return g;
  }
  function datos(q){
    if(cache[q]) return cache[q];
    const H=window.HUMANOS[q], G={}, T={}; Object.entries(H.piezas).forEach(([n,d])=>G[n]=geometria(d)); Object.entries(H.tex).forEach(([n,u])=>T[n]=textura(u));
    Object.keys(H.piezas).forEach(n=>{ H.piezas[n]=null; }); H.tex=null;                  // ya decodificado: libera el texto
    return cache[q]={H,G,T,art:H.art,ix:Object.fromEntries(H.art.map((a,i)=>[a,i]))};
  }
  const hay = p => !!(p && p.humano && window.HUMANOS && window.HUMANOS[p.humano]);
  /* peso de cada vértice en un grupo de articulaciones */
  function pesoEn(g, ids){ const I=g.attributes.skinIndex.array, W=g.attributes.skinWeight.array, n=g.attributes.position.count, r=new Float32Array(n);
    for(let i=0;i<n;i++) for(let k=0;k<4;k++) if(ids.includes(I[i*4+k])) r[i]+=W[i*4+k]/255; return r; }
  const conIndice=(g,idx)=>{ const o=new THREE.BufferGeometry(); Object.entries(g.attributes).forEach(([n,a])=>o.setAttribute(n,a)); o.morphAttributes=g.morphAttributes; o.morphTargetsRelative=g.morphTargetsRelative; o.userData=g.userData; o.setIndex(idx); return o; };

  /* p: paleta del personaje · U: utilidades de la escena {mat, tela, borde, cinta} */
  function construir(p, U){
    const {H,G,T,art,ix}=datos(p.humano), root=new THREE.Group(), R=H.reposo, j={root}, MADRE={pelvis:'root',torso:'pelvis',cuello:'torso',cabeza:'cuello',hombroL:'torso',codoL:'hombroL',hombroR:'torso',codoR:'hombroR',caderaL:'pelvis',rodillaL:'caderaL',caderaR:'pelvis',rodillaR:'caderaR'};
    art.forEach((a,i)=>{ const g=new THREE.Group(), m=MADRE[a], o=m==='root'?[0,0,0]:R[ix[m]]; g.position.set(R[i][0]-o[0],R[i][1]-o[1],R[i][2]-o[2]); j[m].add(g); j[a]=g; });
    const inversas=R.map(r=>new THREE.Matrix4().makeTranslation(-r[0],-r[1],-r[2])), esqueleto=new THREE.Skeleton(art.map(a=>j[a]), inversas), I4=new THREE.Matrix4(), mallas=[];
    const poner=(g,m,sombra)=>{ m.skinning=true; m.morphTargets=!!g.morphAttributes.position; const o=new THREE.SkinnedMesh(g,m); o.bind(esqueleto,I4); o.castShadow=sombra!==false; o.receiveShadow=true; o.frustumCulled=false; root.add(o); mallas.push(o); return o; };
    const M=(o,extra)=>Object.assign(new THREE.MeshStandardMaterial(Object.assign({roughness:0.6,metalness:0},o)),extra||{});
    const piel=U.borde(M({map:T.piel, roughness:0.56, color:p.tonoPiel?U.lin(p.tonoPiel):0xffffff}),0xff9a78,0.10); poner(G.piel,piel);
    poner(G.pestanas,M({map:T.pestanas,transparent:true,depthWrite:false,side:THREE.DoubleSide,color:0x111111}),false);
    if(!p.capucha) poner(G.cejas,M({map:T.cejas,transparent:true,depthWrite:false,side:THREE.DoubleSide,color:p.canas?0xffffff:0x777777}),false);
    if(G.dientes) poner(G.dientes,M({color:U.lin(0x8f8474),roughness:0.4}),false);
    const mPelo=M({map:T.pelo,alphaTest:0.38,side:THREE.DoubleSide,roughness:0.62,color:p.canas?U.lin(0xd8d5cf):U.lin(p.tintePelo||0x8a8078)});
    if(!p.capucha && !p.calvo) poner(G.pelo,mPelo);
    if(p.canas){ const mb=M({color:U.lin(0xb9b5ac),roughness:0.75,side:THREE.DoubleSide}); poner(G.barba,mb); poner(G.bigote,mb); }
    const tela=U.tela(p.gi), solapa=U.tela(p.solapa||p.gi), obi=U.tela(p.obi); tela.color.multiplyScalar(0.80); solapa.color.multiplyScalar(0.80);
    poner(G.tela,tela); poner(G.solapa,solapa); poner(G.obi,obi);

    // ojos: dos globos sueltos que giran para mirarte
    const rc=R[ix.cabeza], mOjo=M({map:T.ojos,roughness:0.06,alphaTest:0.4,envMapIntensity:1.4}), ojos=H.ojos.map((c,k)=>{
      const g=G.ojos, P=g.attributes.position, I=g.index.array, sel=[]; for(let i=0;i<I.length;i+=3) if((P.getX(I[i])>0)===(k===0)) sel.push(I[i],I[i+1],I[i+2]);
      const h=new THREE.BufferGeometry(); h.setAttribute('position',P.clone()); h.setAttribute('normal',g.attributes.normal); h.setAttribute('uv',g.attributes.uv); h.setIndex(sel); h.translate(-c[0],-c[1],-c[2]);
      const globo=new THREE.Mesh(h,mOjo); globo.position.set(c[0]-rc[0],c[1]-rc[1],c[2]-rc[2]); j.cabeza.add(globo); return {globo}; });

    /* prendas propias de cada personaje, sacadas de la propia cabeza para que ajusten */
    const Pp=G.piel.attributes.position, Np=G.piel.attributes.normal, wc=pesoEn(G.piel,[ix.cabeza,ix.cuello]);
    if(p.capucha){                                                      // ninja: la piel de la cabeza, separada unos milímetros, salvo la franja de los ojos
      const g=conIndice(G.piel,null), A=new Float32Array(Pp.array), idx=[], I=G.piel.index.array, yo=H.ojos[0][1];
      for(let i=0;i<Pp.count;i++){ const alto=A[i*3+1]>yo+0.02?0.013:0.008; for(let c=0;c<3;c++) A[i*3+c]+=Np.array[i*3+c]*alto; }
      for(let i=0;i<I.length;i+=3){ let y=0,z=0,w=0; for(let k=0;k<3;k++){ y+=Pp.getY(I[i+k])/3; z+=Pp.getZ(I[i+k])/3; w+=wc[I[i+k]]/3; }
        if(w>0.35 && !(z>0.012 && y>yo-0.020 && y<yo+0.034)) idx.push(I[i],I[i+1],I[i+2]); }
      g.setAttribute('position',new THREE.BufferAttribute(A,3)); g.setIndex(idx); g.morphAttributes={}; const mc=U.tela(p.gi); poner(g,mc);
    }
    if(p.hachimaki){                                                    // cinta en la frente: rodea piel y pelo
      const y0=H.ojos[0][1]+0.052, radios=[], n=64; for(let k=0;k<n;k++){ const a=k/n*Math.PI*2, dx=Math.sin(a), dz=Math.cos(a)*1.0; let r=0;
        [G.piel,G.pelo].forEach(g=>{ const P=g.attributes.position; for(let i=0;i<P.count;i++){ if(Math.abs(P.getY(i)-y0)<0.016){ const d=P.getX(i)*dx+P.getZ(i)*dz; if(d>r) r=d; } } }); radios.push(r+0.003); }
      const mh=U.tela(p.hachimaki), cy=y0-rc[1], pt=k=>{ const a=k/n*Math.PI*2, r=radios[k%n]; return [Math.sin(a)*r-rc[0], cy-0.012*Math.cos(a)*-1, Math.cos(a)*r-rc[2]]; };
      const pts=[]; for(let k=0;k<=n;k+=2) pts.push(pt(k)); U.cinta(j.cabeza,pts,q=>new THREE.Vector3(q.x,0,q.z),0.036,0.003,mh);
      const at=pt(n/2), nud=new THREE.Mesh(new THREE.SphereGeometry(0.013,12,10),mh); nud.position.set(at[0],at[1],at[2]-0.006); nud.scale.set(1.4,1,0.8); nud.castShadow=true; j.cabeza.add(nud);
      [[-1,0],[1,0.02]].forEach(([s,b])=>U.cinta(j.cabeza,[[at[0],at[1],at[2]-0.006],[s*0.025,at[1]-0.045,at[2]-0.030],[s*0.042,at[1]-0.10,at[2]-0.036],[s*0.046,at[1]-0.16+b,at[2]-0.024]],()=>new THREE.Vector3(s,0,-0.35),u=>0.026-0.005*u,0.0025,mh));
    }
    if(p.mono){ const mm=M({color:U.lin(0x14100e),roughness:0.5}), t=new THREE.Mesh(new THREE.CylinderGeometry(0.012,0.019,0.085,12),mm); let alto=0; for(let i=0;i<G.pelo.attributes.position.count;i++) alto=Math.max(alto,G.pelo.attributes.position.getY(i));
      t.position.set(0,alto-rc[1]+0.004,-0.035); t.rotation.x=1.25; t.castShadow=true; j.cabeza.add(t); const e=new THREE.Mesh(new THREE.SphereGeometry(0.022,14,10),mm); e.position.set(0,alto-rc[1]-0.004,-0.075); e.castShadow=true; j.cabeza.add(e); }

    const u=root.userData; u.humano=true; u.j=j; u.ojos=ojos; u.obiMat=obi;
    u.formas={parpado:0,boca:0,sonrisa:p.canas?0.18:0.12,puno:0}; u.punoMeta=0;
    u.aplicarFormas=()=>mallas.forEach(m=>{ const f=m.geometry.userData.formas; if(f && m.morphTargetInfluences) for(const n in f) m.morphTargetInfluences[f[n]]=u.formas[n]||0; });
    u.manos=[{puno:{set visible(v){ u.punoMeta=v?1:0; }}, abierta:{}}];
    /* tu propio cuerpo: cabeza y pecho no se ven, pero dan sombra */
    u.primeraPersona=()=>{ const ids=[ix.torso,ix.cuello,ix.cabeza];
      mallas.slice().forEach(m=>{ const g=m.geometry, w=pesoEn(g,ids), I=g.index.array, si=[], no=[]; for(let i=0;i<I.length;i+=3) ((w[I[i]]+w[I[i+1]]+w[I[i+2]])/3>0.45?no:si).push(I[i],I[i+1],I[i+2]);
        m.geometry=conIndice(g,si); if(!m.castShadow || !no.length) return; const f=poner(conIndice(g,no),new THREE.MeshBasicMaterial({colorWrite:false,depthWrite:false})); f.receiveShadow=false; });
      /* lo que queda muy cerca de tus ojos se desvanece, y antes si está al frente que si está abajo: las mangas no tapan la clase */
      const hechos=new Map(); mallas.forEach(m=>{ const o=m.material; if(!o.isMeshStandardMaterial) return;
        if(!hechos.has(o)){ const c=o.clone(), antes=o.onBeforeCompile, llave=o.customProgramCacheKey; c.skinning=true; c.morphTargets=o.morphTargets;
          c.onBeforeCompile=(sh,r)=>{ antes.call(o,sh,r); sh.fragmentShader=sh.fragmentShader.replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\n  float cercaL=length(vViewPosition), cercaY=dot(-vViewPosition/cercaL,(viewMatrix*vec4(0.0,1.0,0.0,0.0)).xyz);\n  if(cercaL < mix(0.34,0.66,smoothstep(-0.80,-0.40,cercaY))+0.03*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))))) discard;'); };
          c.customProgramCacheKey=()=>llave.call(o)+'cerca'; hechos.set(o,c); }
        m.material=hechos.get(o); });
      ojos.forEach(o=>o.globo.visible=false); };

    root.reset=()=>{ root.position.set(0,0,0); root.rotation.set(0,0,0); for(const k in j) j[k].rotation.set(0,0,0); j.hombroL.rotation.z=0.16; j.hombroR.rotation.z=-0.16; };
    return root;
  }
  return {hay, construir};
})();
