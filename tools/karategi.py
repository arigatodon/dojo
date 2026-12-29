"""Karategi: patrón a partir de la malla de ropa de MakeHuman, simulación de tela, solapas y obi.
  blender -b --python tools/karategi.py -- <carpeta con los .npz> <persona> [recursos MakeHuman para --ver]"""
import bpy, bmesh, sys, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
A = sys.argv[sys.argv.index('--')+1:]; DIR, QUIEN = A[:2]; REC = A[2] if len(A) > 2 else None
D = np.load(f'{DIR}/{QUIEN}.npz'); ART = list(D['art']); REP = D['reposo']; ia = {a:i for i,a in enumerate(ART)}
HX, CX = REP[ia['hombroL']][0], REP[ia['caderaL']][0]
MADRE = dict(torso='pelvis', cuello='torso', cabeza='cuello', hombroL='torso', codoL='hombroL', hombroR='torso', codoR='hombroR', caderaL='pelvis', rodillaL='caderaL', caderaR='pelvis', rodillaR='caderaR')
rng = np.random.default_rng(4)
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
sm = lambda a,b,x: (lambda t: t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
# ---------- deformación por huesos (para simular con los brazos abiertos y volver) ----------
def rotz(a): c,s=np.cos(a),np.sin(a); return np.array([[c,-s,0],[s,c,0],[0,0,1.]])
def mats(rots):
    M = {}
    for a in ART:
        L = np.eye(4); R = rots.get(a, np.eye(3)); L[:3,:3] = R; L[:3,3] = REP[ia[a]]-R@REP[ia[a]]
        M[a] = (M[MADRE[a]] if a in MADRE else np.eye(4))@L
    return np.stack([M[a] for a in ART])
ABRE = mats({'hombroL':rotz(np.radians(38)),'hombroR':rotz(-np.radians(38)),'caderaL':rotz(np.radians(5)),'caderaR':rotz(-np.radians(5))})
def posar(p, w, M, inv=False):
    B = np.einsum('ij,jkl->ikl', w, M)
    if inv: B = np.linalg.inv(B)
    return np.einsum('ijk,ik->ij', B[:,:3,:3], p)+B[:,:3,3]
z3 = lambda p: np.stack([p[:,0], -p[:,2], p[:,1]], 1); t3 = lambda p: np.stack([p[:,0], p[:,2], -p[:,1]], 1)
def objeto(n, p, caras):
    m = bpy.data.meshes.new(n); m.from_pydata(z3(p).tolist(), [], [list(map(int,c)) for c in caras]); m.update(); o = bpy.data.objects.new(n, m); bpy.context.scene.collection.objects.link(o); return o
def leer(o):
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); m = e.to_mesh(); a = np.zeros(len(m.vertices)*3); m.vertices.foreach_get('co', a); q = [list(f.vertices) for f in m.polygons]; e.to_mesh_clear(); return t3(a.reshape(-1,3)), q
def compactar(p, w, caras):
    u = np.unique(np.concatenate([np.array(c) for c in caras])); r = -np.ones(len(p), int); r[u] = np.arange(len(u)); return p[u], w[u], [[int(r[i]) for i in c] for c in caras]
def subdividir(p, w, caras, n=1):
    o = objeto('sub', p, caras); m = o.modifiers.new('s','SUBSURF'); m.levels = m.render_levels = n
    for i,a in enumerate(ART):
        g = o.vertex_groups.new(name=a); [g.add([int(k)], float(w[k,i]), 'REPLACE') for k in np.where(w[:,i]>1e-3)[0]]
    bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.modifier_apply(modifier='s')
    q, c = leer(o); W = np.zeros((len(q),len(ART)))
    for v in o.data.vertices:
        for g in v.groups: W[v.index,g.group] = g.weight
    bpy.data.objects.remove(o); return q, W/np.maximum(W.sum(1,keepdims=True),1e-6), c
p0, w0, quad = D['malla__p'].copy(), D['malla__w'].copy(), D['malla__quad']
cu, cw, ct = D['cuerpo__p'], D['cuerpo__w'], D['cuerpo__tri']
brazo = w0[:,[ia[a] for a in ('hombroL','codoL','hombroR','codoR')]].sum(1); pierna = w0[:,[ia[a] for a in ('caderaL','rodillaL','caderaR','rodillaR')]].sum(1)
print('malla', p0[np.unique(quad)].min(0).round(2), p0[np.unique(quad)].max(0).round(2), len(quad))
# normales de la malla
def normales(p, caras):
    n = np.zeros_like(p)
    for c in caras:
        a = p[c]; k = np.cross(a[2 if len(c)>2 else 1]-a[0], a[-1]-a[1] if len(c)==4 else a[2]-a[0]); n[c] += k
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-9)
N = normales(p0, quad)
def holgar(p, eje, r_min, w, y0):                                                # ensancha hasta un radio mínimo alrededor del hueso
    q = p.copy(); d = p[:,[0,2]]-np.stack([np.full(len(p),eje[0]), np.full(len(p),eje[1])],1); r = np.linalg.norm(d,axis=1); k = np.maximum(r_min(p[:,1])/np.maximum(r,1e-4),1+.012/np.maximum(r,.02)); k = 1+(k-1)*w
    q[:,[0,2]] = p[:,[0,2]]+d*(k-1)[:,None]; return q
infl = p0+N*(.013*(1-brazo)*(1-pierna))[:,None]
CINT = .965
# ---- chaqueta ----
ch = infl.copy()
for s,sg in (('L',1),('R',-1)):
    wb = (w0[:,ia['hombro'+s]]+w0[:,ia['codo'+s]]); ch = holgar(ch, (sg*HX,0), lambda y: np.interp(y,[1.02,1.17,1.33,1.42],[.090,.078,.064,.040]), sm(.45,1,wb), 0)
cen = ch[quad].mean(1); fw = lambda a: w0[quad][:,:,[ia[x] for x in a]].sum(2).mean(1)
esb = fw(['hombroL','codoL','hombroR','codoR']); esp = fw(['caderaL','rodillaL','caderaR','rodillaR'])
V = lambda x,y,z: (z>0)&(np.abs(x) < np.minimum(.012+(y-1.235)*.30,.080))&(y>1.235)
jac = ((esb<.5)&(cen[:,1]>.93)&((cen[:,1]<1.545)|(np.abs(cen[:,0])>.075))&(esp<.6)) | ((esb>=.5)&(ch[quad][:,:,1].max(1)>1.05))
def falda(p, w, caras, n=72):                                                    # faldón: tubo desde el obi hasta medio muslo
    ys = np.linspace(.985,.735,12); base = len(p); P,Wt,Q = [],[],[]
    tr = np.linspace(0,2*np.pi,n,endpoint=False)
    for k,y in enumerate(ys):
        cad = infl[(brazo<.3)&(np.abs(infl[:,1]-max(y,.86))<.03)]
        for t in tr:
            d = np.array([np.sin(t),np.cos(t)]); r = (cad[:,[0,2]]@d).max(); r = r+.012+.050*k/11
            P.append([d[0]*r, y, d[1]*r]); u = k/11; pr = .62*u; iz = sm(-.09,.09,np.array(d[0]*r)); f = np.zeros(len(ART)); f[ia['pelvis']] = 1-pr; f[ia['caderaL']] = pr*iz; f[ia['caderaR']] = pr*(1-iz); Wt.append(f)
        if k: Q += [[base+(k-1)*n+i, base+k*n+i, base+k*n+(i+1)%n, base+(k-1)*n+(i+1)%n] for i in range(n)]
    return np.vstack([p,P]), np.vstack([w,Wt]), caras+Q
ch[(brazo>.5)&(ch[:,1]<1.05),1] = 1.05
pj, wj, cj = compactar(ch, w0, quad[jac].tolist()); pj, wj, cj = subdividir(pj, wj, cj, 1)
# ---- pantalón ----
pa = infl.copy()
for s,sg in (('L',1),('R',-1)):
    wb = w0[:,ia['cadera'+s]]+w0[:,ia['rodilla'+s]]; pa = holgar(pa, (sg*CX*1.02,-.004), lambda y: np.interp(y,[.08,.45,.80,.92],[.100,.094,.098,.09]), sm(.5,1,wb), 0)
cp = pa[quad].mean(1); pan = (esb<.3)&(pa[quad][:,:,1].max(1)>.12)&(cp[:,1]<1.0)
pa[(pierna>.5)&(pa[:,1]<.12),1] = .12
pp, wp, cc = compactar(pa, w0, quad[pan].tolist()); pp, wp, cc = subdividir(pp, wp, cc, 1)
def simular(nombre, p, w, caras, fijar, crece, cuadros, otros=()):
    q = posar(p, w, ABRE); o = objeto(nombre, q, caras); g = o.vertex_groups.new(name='fijo'); [g.add([int(i)], float(fijar[i]), 'REPLACE') for i in np.where(fijar>.01)[0]]
    for n,(a,b,c) in enumerate(((cu,cw,ct),)+tuple(otros)):
        k = objeto(f'col{nombre}{n}', posar(a,b,ABRE), c); m = k.modifiers.new('c','COLLISION'); k.collision.thickness_outer = .004; k.collision.cloth_friction = 12
    m = o.modifiers.new('tela','CLOTH'); s = m.settings; s.quality = 6; s.mass = .35; s.tension_stiffness = s.compression_stiffness = 28; s.shear_stiffness = 14; s.bending_stiffness = 1.1; s.air_damping = 2
    s.vertex_group_mass = 'fijo'; s.pin_stiffness = 1.0; s.shrink_min = -crece; s.shrink_max = -crece; m.collision_settings.distance_min = .003; m.collision_settings.collision_quality = 3; m.collision_settings.use_self_collision = False
    m.point_cache.frame_end = cuadros; sc = bpy.context.scene; sc.frame_end = cuadros
    for f in range(1,cuadros+1): sc.frame_set(f)
    r, _ = leer(o); d = np.linalg.norm(r-q,axis=1); print('tela', nombre, 'movimiento medio', d.mean().round(4), 'max', d.max().round(3), flush=True)
    mal = d>.09; r[mal] = q[mal]+(r[mal]-q[mal])*(.09/d[mal])[:,None]
    for x in list(bpy.data.objects): bpy.data.objects.remove(x)
    return posar(r, w, ABRE, True)
y = pj[:,1]; bj = wj[:,[ia[a] for a in ('hombroL','codoL','hombroR','codoR')]].sum(1)
fj = np.maximum.reduce([sm(1.0,.96,y)*(bj<.5), sm(1.47,1.53,y)*.9*(bj<.4)])
fp = np.maximum(sm(.90,.95,pp[:,1]), 0)
CJ, CP = 26, 26
pp = simular('pantalon', pp, wp, cc, fp, .07, CP); pj = simular('chaqueta', pj, wj, cj, fj, .075, CJ)
pf, wf, cf = falda(np.zeros((0,3)), np.zeros((0,len(ART))), [])
pf = simular('falda', pf, wf, cf, sm(.93,.97,pf[:,1]), .05, 24, ((pp,wp,cc),))
def cenir(p): k = 1-.10*np.exp(-((p[:,1]-CINT)/.055)**2); q = p.copy(); q[:,0] *= k; q[:,2] *= k; return q
def cen_j(p,w): m = w[:,[ia[a] for a in ('hombroL','codoL','hombroR','codoR')]].sum(1)[:,None]; return cenir(p)*(1-m)+p*m
pj, pf, pp = cen_j(pj,wj), cenir(pf), cenir(pp)
# ---------- escote en V, solapas, obi ----------
def bvh(p, caras): return BVHTree.FromPolygons([Vector(x) for x in p], caras)
B = bvh(np.vstack([pj,pf]), cj+[[i+len(pj) for i in c] for c in cf]); Wt = np.vstack([wj,wf])
Pt = np.vstack([pj,pf])
def cerca(q, k=6):
    d = np.linalg.norm(Pt[None]-q[:,None],axis=2); i = np.argpartition(d,k,axis=1)[:,:k]; e = 1/(np.take_along_axis(d,i,1)+.004); e /= e.sum(1,keepdims=True); return (Wt[i]*e[:,:,None]).sum(1)
def frente(x, yy):
    h = B.ray_cast(Vector((x,yy,.6)), Vector((0,0,-1))); return np.array(h[0]) if h[0] else np.array([x,yy,.1])
def suave(pts, n):                                                                # Catmull-Rom
    pts = np.array(pts); t = np.linspace(0,len(pts)-1,n); i = np.clip(t.astype(int),0,len(pts)-2); u = (t-i)[:,None]; g = lambda k: pts[np.clip(k,0,len(pts)-1)]
    a,b,c,d = g(i-1),g(i),g(i+1),g(i+2); return .5*((2*b)+(c-a)*u+(2*a-5*b+4*c-d)*u**2+(3*b-a-3*c+d)*u**3)
def cinta(eje, normal, ancho, grueso, pesos=None):                                # banda con grosor y cantos redondeados
    n = len(eje); T = np.gradient(eje,axis=0); T /= np.linalg.norm(T,axis=1,keepdims=True); S = np.cross(T,normal); S /= np.linalg.norm(S,axis=1,keepdims=True); Nn = np.cross(S,T)
    pf_ = [(-1,0),(-.93,.8),(-.5,1),(0,1.05),(.5,1),(.93,.8),(1,0),(.9,-.35),(-.9,-.35)]; an = np.broadcast_to(ancho,(n,))
    P = np.concatenate([[eje+S*(an*.5*a)[:,None]+Nn*(grueso*b)] for a,b in pf_]).transpose(1,0,2).reshape(-1,3); m = len(pf_)
    Q = [[i*m+j,i*m+(j+1)%m,(i+1)*m+(j+1)%m,(i+1)*m+j] for i in range(n-1) for j in range(m)]+[list(range(m))[::-1], [(n-1)*m+j for j in range(m)]]
    return P, Q
sol = []
for s, sg, alto in (('d',-1,.004),('i',1,.0115)):                                 # la izquierda, encima
    pts = [[0,1.545,-.078],[sg*.045,1.548,-.066],[sg*.072,1.545,-.022]]
    for x,yy in ((sg*.080,1.505),(sg*.070,1.44),(sg*.048,1.36),(sg*.012,1.26),(-sg*.035,1.14),(-sg*.080,1.02),(-sg*.092,.96),(-sg*.108,.86),(-sg*.118,.745)): q = frente(x,yy); pts.append(q)
    e = suave(pts, 70); nn = np.zeros_like(e)
    for i,q in enumerate(e):
        h = B.find_nearest(Vector(q)); v = np.array(h[1]); v = v if v@(q*[1,0,1]) > 0 else -v; nn[i] = v
        if i > 12: e[i] = np.array(h[0])
    for _ in range(6): nn[1:-1] = (nn[:-2]+nn[1:-1]*2+nn[2:])/4; e[1:-1] = (e[:-2]+e[1:-1]*2+e[2:])/4
    nn /= np.linalg.norm(nn,axis=1,keepdims=True); P,Q = cinta(e+nn*alto, nn, .050, .0055); sol.append((P,Q))
def dentroV(c): return V(c[0],c[1],c[2])
cj = [c for c in cj if not dentroV(pj[c].mean(0))]
n = 96; tt = np.linspace(0,2*np.pi,n,endpoint=False); obi = []
zona = Pt[(np.abs(Pt[:,1]-CINT)<.035)&(np.vstack([wj,wf])[:,ia['pelvis']]>.3)]; R = np.array([(zona[:,[0,2]]@np.array([np.sin(t),np.cos(t)])).max() for t in tt])
for _ in range(4): R = np.maximum(R,(np.roll(R,1)+np.roll(R,-1))/2)
def aro(dy, dr, alto, inc):
    pfl = [(-.5,0),(-.46,.7),(-.2,1),(.2,1),(.46,.7),(.5,0)]; m = len(pfl); P = []; Q = []
    for i,t in enumerate(tt):
        d = np.array([np.sin(t),0,np.cos(t)])
        for a,b_ in pfl: P.append(d*(R[i]+dr+.0055*b_)+[0,CINT+dy+a*alto+inc*np.sin(t+.6)+.0016*np.sin(3*t+dy*90),0])
    for i in range(n): Q += [[i*m+j,((i+1)%n)*m+j,((i+1)%n)*m+j+1,i*m+j+1] for j in range(m-1)]
    return np.array(P), Q
obi += [aro(0,.003,.042,.004), aro(.004,.0095,.041,-.005)]
zf = frente(0,CINT)[2]; zf = max(zf, R[0])+.014
def tira(pts, ancho, grueso, nor=(0,0,1), n=28):
    e = suave(pts,n); nn = np.tile(np.array(nor,float),(len(e),1)); return cinta(e, nn, ancho, grueso)
def cuelga(x0, x1, largo, giro):                                                  # puntas del obi, apoyadas en el faldón
    pts = [[x0*.3,CINT+.004,zf+.010],[x0,CINT-.020,zf+.018]]
    for k in range(1,7): yy = CINT-.02-largo*k/6; x = x0+(x1-x0)*(k/6)**.8; pts.append([x,yy,max(frente(x,yy)[2],R[0]-.01)+.010+.004*np.sin(k*1.3+giro)])
    return tira(pts, .040, .0045)
obi += [cuelga(-.028,-.085,.25,0), cuelga(.030,.075,.225,2)]
obi += [tira([[-.034,CINT+.020,zf+.002],[-.012,CINT+.012,zf+.018],[.014,CINT-.006,zf+.019],[.034,CINT-.020,zf+.003]],.034,.009), tira([[.030,CINT+.019,zf-.002],[.010,CINT+.010,zf+.010],[-.012,CINT-.010,zf+.010],[-.032,CINT-.018,zf-.002]],.034,.008)]
def unir(l):
    P,Q,b = [],[],0
    for p,q in l: P.append(p); Q += [[i+b for i in c] for c in q]; b += len(p)
    return np.vstack(P), Q
ps, cs = unir(sol); po, co = unir(obi); ws = cerca(ps); wo = np.zeros((len(po),len(ART))); wo[:,ia['pelvis']] = 1
baja = sm(.93,.72,po[:,1])*.45; iz = sm(-.09,.09,po[:,0]); wo[:,ia['pelvis']] = 1-baja; wo[:,ia['caderaL']] = baja*iz; wo[:,ia['caderaR']] = baja*(1-iz)
def borde(p, w, caras, g=.0045):                                                  # dobladillo: da grosor a los cantos libres
    o = objeto('b', p, caras); m = o.modifiers.new('g','SOLIDIFY'); m.thickness = g; m.offset = -1; m.use_rim = True; m.use_rim_only = True; q,c = leer(o); bpy.data.objects.remove(o); 
    n = len(p); W = np.zeros((len(q),w.shape[1])); W[:n] = w; lib = np.unique([i for f in c if max(f) >= n for i in f if i < n])          # cada vértice nuevo copia los pesos del canto del que nace
    for i in range(n,len(q)): W[i] = w[lib[np.argmin(np.linalg.norm(p[lib]-q[i],axis=1))]]
    return q, W, c
tela = [borde(pj,wj,cj), borde(pf,wf,cf), borde(pp,wp,cc)]
pt, ct_ = unir([(a,c) for a,_,c in tela]); wt = np.vstack([w for _,w,_ in tela])
def tris(c): return np.array([[f[0],f[i],f[i+1]] for f in c for i in range(1,len(f)-1)])
def limpia(p,w,c):
    t = tris(c); u = np.unique(t); r = np.zeros(len(p),int); r[u] = np.arange(len(u)); return dict(p=p[u],w=w[u],tri=r[t])
X = dict(tela=limpia(pt,wt,ct_), solapa=limpia(ps,ws,cs), obi=limpia(po,wo,co))
np.savez_compressed(f'{DIR}/{QUIEN}_gi.npz', **{f'{n}__{k}':v for n,d in X.items() for k,v in d.items()})
print('OK', {n:(len(d['p']),len(d['tri'])) for n,d in X.items()})
if REC:                                                                           # prueba de render
    import glob
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    def mat(n, col=(.8,.78,.72), tex=None, r=.9, alfa=False, sss=0):
        m = bpy.data.materials.new(n); m.use_nodes = True; bs = m.node_tree.nodes['Principled BSDF']; bs.inputs['Base Color'].default_value = (*col,1); bs.inputs['Roughness'].default_value = r
        if tex:
            t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(tex); m.node_tree.links.new(t.outputs[0],bs.inputs['Base Color'])
            if alfa: m.node_tree.links.new(t.outputs[1],bs.inputs['Alpha'])
        return m
    G = dict(sensei=('old_asian_male','short02','eyebrow001'), hombre=('young_asian_male','short04','eyebrow002'), mujer=('young_asian_female','ponytail01','eyebrow008'), companero=('young_african_male','short01','eyebrow002'))[QUIEN]
    g1 = lambda q: sorted(glob.glob(f'{REC}/{q}'))[0]
    M = dict(cuerpo=mat('piel',tex=g1(f'skins/{G[0]}/*diffuse*.png'),r=.5), ojos=mat('ojos',tex=g1('eyes/materials/brown_eye.png'),r=.1,alfa=True), pelo=mat('pelo',tex=g1(f'hair/{G[1]}/*diffuse.png'),alfa=True), cejas=mat('cejas',tex=g1(f'eyebrows/{G[2]}/*.png'),alfa=True), pestanas=mat('pest',tex=g1('eyelashes/eyelashes01/*.png'),alfa=True), dientes=mat('di',(.8,.8,.75)), barba=mat('ba',(.5,.5,.48)), bigote=mat('bi',(.5,.5,.48)))
    for n in ('cuerpo','ojos','pelo','cejas','pestanas','barba','bigote'):
        if f'{n}__p' not in D: continue
        o = objeto(n, D[n+'__p'], D[n+'__tri']); uv = o.data.uv_layers.new(); uv.data.foreach_set('uv', D[n+'__uvt'].reshape(-1)); o.data.materials.append(M[n]); o.data.polygons.foreach_set('use_smooth',[True]*len(o.data.polygons))
    for n,c in (('tela',(.80,.77,.70)),('solapa',(.76,.72,.64)),('obi',(.02,.02,.022))): o = objeto(n, X[n]['p'], X[n]['tri']); o.data.materials.append(mat(n,c)); o.data.polygons.foreach_set('use_smooth',[True]*len(o.data.polygons))
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 20; sc.cycles.use_denoising = True; sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True; sc.world.node_tree.nodes['Background'].inputs[0].default_value = (.35,.38,.42,1)
    l = bpy.data.objects.new('l', bpy.data.lights.new('l','AREA')); l.data.energy = 160; l.data.size = 1.2; l.location = (1.8,-2.2,2.9); l.rotation_euler = (Vector((0,0,1.2))-l.location).to_track_quat('-Z','Y').to_euler(); sc.collection.objects.link(l)
    c = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(c); sc.camera = c
    for n,pos,mira,le,w,h in (('cuerpo',(1.1,-3.6,1.2),(0,0,.93),50,520,900),('cara',(.35,-1.25,1.68),(0,0,1.62),75,620,620),('busto',(-.5,-1.9,1.35),(0,0,1.22),55,620,700)):
        c.location = pos; c.data.lens = le; c.rotation_euler = (Vector(mira)-Vector(pos)).to_track_quat('-Z','Y').to_euler(); sc.render.resolution_x = w; sc.render.resolution_y = h; sc.render.filepath = f'{DIR}/{QUIEN}_{n}.png'; bpy.ops.render.render(write_still=True)
