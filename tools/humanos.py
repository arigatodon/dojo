"""Humanos del dojo, hechos en Blender con MPFB (MakeHuman; recursos base CC0).

  blender -b --python tools/humanos.py -- <carpeta de recursos MakeHuman> <salida> <persona> [--ver]

Crea la persona, la lleva a la postura de reposo del motor (js/escena3d.js: brazos colgando y las
mismas alturas y largos de articulación), reduce el esqueleto a sus 13 articulaciones, calcula las
formas (puño, párpados, boca) y viste el karategi con una simulación de tela."""
import bpy, sys, json, os, numpy as np
from mathutils import Vector
from bl_ext.user_default.mpfb.services.humanservice import HumanService as H
from bl_ext.user_default.mpfb.services.targetservice import TargetService as T
from bl_ext.user_default.mpfb.services.locationservice import LocationService as L
A = sys.argv[sys.argv.index('--')+1:]; REC, SAL, QUIEN = A[:3]; VER = '--ver' in A
def raza(a=0, c=0, f=0): return {'asian':a, 'caucasian':c, 'african':f}
GENTE = {
 'sensei':    dict(gender=1, age=.93, muscle=.60, weight=.47, race=raza(.8,.2), piel='old_asian_male', pelo='short02', cejas='eyebrow001', exp='asian', barba=True),
 'hombre':    dict(gender=1, age=.52, muscle=.66, weight=.48, race=raza(.45,.45,.10), piel='young_asian_male', pelo='short04', cejas='eyebrow002', exp='caucasian'),
 'mujer':     dict(gender=0, age=.50, muscle=.58, weight=.46, race=raza(.4,.5,.1), piel='young_asian_female', pelo='ponytail01', cejas='eyebrow008', exp='caucasian'),
 'companero': dict(gender=1, age=.50, muscle=.64, weight=.50, race=raza(0,.15,.85), piel='young_african_male', pelo='short01', cejas='eyebrow002', exp='african'),
}
G = GENTE[QUIEN]
# ---------- 1. persona ----------
b = H.create_human(mask_helpers=False, detailed_helpers=True, extra_vertex_groups=True, feet_on_ground=True, scale=0.1,
    macro_detail_dict=dict(gender=G['gender'], age=G['age'], muscle=G['muscle'], weight=G['weight'], proportions=.65, height=.55, cupsize=.4, firmness=.6, race=G['race']))
r = H.add_builtin_rig(b, 'default')
def coords(o):
    o = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); m = o.to_mesh(); a = np.zeros(len(m.vertices)*3); m.vertices.foreach_get('co', a); o.to_mesh_clear(); return a.reshape(-1,3)
def tres(a): return np.stack([a[:,0], a[:,2], -a[:,1]], 1)          # Blender (z arriba) → three (y arriba)
base = coords(b); formas = {}
uds = L.get_mpfb_data('targets') + '/expression/units/' + G['exp'] + '/'
for nombre, lista in dict(parpado=['eye-left-closure','eye-right-closure'], boca=['mouth-open'], sonrisa=['mouth-corner-puller']).items():
    ks = []
    for t in lista:
        f = uds + t + '.target.gz'
        if os.path.exists(f): ks.append(T.load_target(b, f, weight=1.0))
        else: print('FALTA', t)
    formas[nombre] = coords(b) - base
    for k in ks: k.value = 0
piezas = [('ojos','eyes/high-poly/high-poly.mhclo'), ('cejas',f"eyebrows/{G['cejas']}/{G['cejas']}.mhclo"), ('pestanas','eyelashes/eyelashes01/eyelashes01.mhclo'),
          ('dientes','teeth/teeth_base/teeth_base.mhclo'), ('pelo',f"hair/{G['pelo']}/{G['pelo']}.mhclo")]
if G.get('barba'): piezas += [('barba','../barba/clothes/rehmanpolanski_beard_viking/rehmanpolanski_beard_viking.mhclo'),('bigote','../barba/clothes/rehmanpolanski_moustache_viking/rehmanpolanski_moustache_viking.mhclo')]
objs = {'cuerpo': b}
for n, f in piezas:
    p = os.path.join(REC, f)
    if os.path.exists(p): objs[n] = H.add_mhclo_asset(p, b, asset_type={'ojos':'Eyes','cejas':'Eyebrows','pestanas':'Eyelashes','dientes':'Teeth','pelo':'Hair'}.get(n,'Clothes'), subdiv_levels=0, material_type='MAKESKIN')
    else: print('FALTA', p)
huesos = {x.name: (np.array(x.head_local), np.array(x.tail_local)) for x in r.data.bones}
def a3(v): return np.array([v[0], v[2], -v[1]])
C = {k: a3(v[0]) for k, v in huesos.items()}; FIN = {k: a3(v[1]) for k, v in huesos.items()}
padre = {x.name: x.parent.name if x.parent else None for x in r.data.bones}
def pesos(o, n):
    W = {}; nom = [g.name for g in o.vertex_groups]
    for v in o.data.vertices:
        for g in v.groups:
            if g.weight > 1e-4 and nom[g.group] in huesos: W.setdefault(nom[g.group], np.zeros(n))[v.index] = g.weight
    return W
# ---------- 2. postura de reposo del motor ----------
ART = ['pelvis','torso','cuello','cabeza','hombroL','codoL','hombroR','codoR','caderaL','rodillaL','caderaR','rodillaR']
HX, CX = .172, .100
if G['gender'] < .5: HX = .162
REPOSO = {'pelvis':(0,.95,0),'torso':(0,1.01,0),'cuello':(0,1.53,0),'cabeza':(0,1.63,0),'hombroL':(HX,1.47,0),'codoL':(HX,1.17,0),'hombroR':(-HX,1.47,0),'codoR':(-HX,1.17,0),
          'caderaL':(CX,.91,0),'rodillaL':(CX,.45,0),'caderaR':(-CX,.91,0),'rodillaR':(-CX,.45,0)}
def art(h):
    s = h[-1] if h[-2:] in ('.L','.R') else ''; n = h.split('.')[0]
    if n.startswith('upperarm'): return 'hombro'+s
    if n.startswith(('lowerarm','wrist','finger','metacarpal')): return 'codo'+s
    if n.startswith('upperleg'): return 'cadera'+s
    if n.startswith(('lowerleg','foot','toe')): return 'rodilla'+s
    if n.startswith('neck'): return 'cuello'
    if n.startswith(('root','pelvis','spine05','spine04')): return 'pelvis'
    if n.startswith(('spine','clavicle','shoulder','breast')): return 'torso'
    return 'cabeza'
K = 1.63/C['head'][1]*1.02                                                     # escala general
hombroY = C['upperarm01.L'][1]
ANC = np.array([[0,0],[C['upperleg01.L'][1],.91],[C['spine05'][1],.95],[hombroY,1.462],[C['neck01'][1],1.545],[C['head'][1],1.63],[3,1.63+(3-C['head'][1])*K]])
zc = lambda y: np.interp(y, [0, C['spine05'][1], C['spine03'][1], C['spine01'][1], C['neck01'][1], C['head'][1], 3], [C['spine05'][2], C['spine05'][2], C['spine03'][2], C['spine01'][2]*.6, C['neck01'][2], C['head'][2], C['head'][2]])
def tronco(p, ancho=1.0):
    y = np.interp(p[:,1], ANC[:,0], ANC[:,1]); fz = zc(p[:,1]); objetivo = np.interp(y, [0,1.3,1.55,1.63,3],[0,-.02,-.022,-.012,-.012])
    return np.stack([p[:,0]*K*ancho, y, (p[:,2]-fz)*K+objetivo], 1)
def alinear(u, v):
    u = u/np.linalg.norm(u); v = v/np.linalg.norm(v); c = u@v; w = np.cross(u, v); X = np.array([[0,-w[2],w[1]],[w[2],0,-w[0]],[-w[1],w[0],0]]); return np.eye(3)+X+X@X/(1+c)
def segmento(a, bb, a2, b2, rad):
    d = bb-a; largo = np.linalg.norm(d); d = d/largo; t = np.array(b2)-np.array(a2); lt = np.linalg.norm(t); R = alinear(d, t); esc = lt/largo
    def f(p):
        q = p-a; al = np.outer(q@d, d); return (al*esc+(q-al)*rad)@R.T+np.array(a2)
    return f, R
MAPA = {}
for s, sg in (('L',1),('R',-1)):
    hd, cd, mu = (sg*HX,1.47,0), (sg*HX,1.17,0), (sg*HX,.885,.012)
    fu,_ = segmento(C['upperarm01.'+s], C['lowerarm01.'+s], hd, cd, K*1.02); fl,Rl = segmento(C['lowerarm01.'+s], C['wrist.'+s], cd, mu, K*1.02)
    mano = C['wrist.'+s]
    def fm(p, Rl=Rl, mano=mano, mu=mu): return (p-mano)@Rl.T*K*1.0+np.array(mu)
    fp,_ = segmento(C['upperleg01.'+s], C['lowerleg01.'+s], (sg*CX,.91,0), (sg*CX,.45,0), K*1.02); fg,_ = segmento(C['lowerleg01.'+s], C['foot.'+s], (sg*CX,.45,0), (sg*CX,.075,-.02), K*1.02)
    tob = C['foot.'+s]
    def fpie(p, tob=tob, sg=sg): q = (p-tob)*np.array([K,.075/tob[1],K*1.04]); return q+np.array([sg*CX,.075,-.02])
    for h in huesos:
        if not h.endswith('.'+s): continue
        a = art(h)
        if a[:6] == 'hombro': MAPA[h] = fu
        elif h.startswith('lowerarm'): MAPA[h] = fl
        elif a[:4] == 'codo': MAPA[h] = fm
        elif a[:6] == 'cadera': MAPA[h] = fp
        elif h.startswith('lowerleg'): MAPA[h] = fg
        elif a[:7] == 'rodilla': MAPA[h] = fpie
def llevar(p, W):
    n = len(p); s = np.zeros((n,3)); w = np.zeros(n); cache = {}
    for h, q in W.items():
        f = MAPA.get(h, tronco)
        if id(f) not in cache: cache[id(f)] = f(p)
        s += cache[id(f)]*q[:,None]; w += q
    vac = w < 1e-6; s[vac] = tronco(p[vac]); w[vac] = 1; return s/w[:,None]
def reducir(W, n):
    M = np.zeros((n,len(ART)))
    for h, q in W.items(): M[:,ART.index(art(h))] += q
    M[M.sum(1) < 1e-6, ART.index('cabeza')] = 1
    y = None; return M/M.sum(1, keepdims=True)
# ---------- puño: se cierran los dedos hueso a hueso ----------
def cerrar(p, W):
    p = p.copy()
    for s in 'LR':
        palma = np.cross(C['finger2-1.'+s]-C['wrist.'+s], C['finger5-1.'+s]-C['wrist.'+s]); palma /= np.linalg.norm(palma)*(1 if s=='L' else -1)
        Mt = {}
        def rot(eje, ang, piv):
            e = eje/np.linalg.norm(eje); X = np.array([[0,-e[2],e[1]],[e[2],0,-e[0]],[-e[1],e[0],0]]); R = np.eye(3)+np.sin(ang)*X+(1-np.cos(ang))*X@X; M = np.eye(4); M[:3,:3] = R; M[:3,3] = piv-R@piv; return M
        for f in range(1,6):
            ac = np.eye(4)
            for i in (1,2,3):
                h = f'finger{f}-{i}.{s}'; d = FIN[h]-C[h]
                if f > 1: eje = np.cross(d, palma)*SIGNO; ang = np.radians((72,98,62)[i-1])
                else: eje = np.cross(d, C['finger3-2.'+s]-C[h]+palma*.0); ang = np.radians((22,28,48)[i-1])
                ac = ac@rot(eje, ang, C[h]); Mt[h] = ac
        q = np.zeros_like(p); w = np.zeros(len(p))
        for h, x in W.items():
            if h in Mt: q += ((p@Mt[h][:3,:3].T)+Mt[h][:3,3])*x[:,None]; w += x
        p = q+p*(1-w)[:,None]
    return p
SIGNO = 1
W = pesos(b, len(base)); P = tres(base)
# signo de la flexión: las yemas deben acercarse a la muñeca por el lado de la palma
yema = np.argmax(W['finger3-3.L']*(np.linalg.norm(P-FIN['finger3-3.L'],axis=1)<.03)); carpo = C['metacarpal2.L']
def lado(sig):
    global SIGNO; SIGNO = sig; q = cerrar(P, W)[yema]; pul = C['finger1-3.L']; return np.linalg.norm(q-pul)
SIGNO = 1 if lado(1) < lado(-1) else -1; print('signo', SIGNO, lado(1), lado(-1)); SIGNO = 1 if lado(1) < lado(-1) else -1
Q0 = llevar(P, W)
salida = {}
def guardar(nombre, o, P0, W0, formas3, sel=None):
    m = o.data; m.calc_loop_triangles(); tri = np.array([t.vertices for t in m.loop_triangles]); lt = np.array([t.loops for t in m.loop_triangles]); uv = np.zeros(len(m.loops)*2); m.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1,2)
    if sel is not None: ok = sel[tri].all(1); tri = tri[ok]; lt = lt[ok]
    salida[nombre] = dict(p=llevar(P0, W0), w=reducir(W0, len(P0)), tri=tri, uvt=uv[lt], **{'f_'+k: v for k, v in formas3.items()})
def forma3(d): return llevar(P+tres(d), W)-Q0
es = np.zeros(len(P), bool); gi = b.vertex_groups['body'].index
for v in b.data.vertices: es[v.index] = any(g.group == gi for g in v.groups)
F = {k: forma3(d) for k, d in formas.items()}; F['puno'] = llevar(cerrar(P, W), W)-Q0
guardar('cuerpo', b, P, W, F, es)
tg = b.vertex_groups['helper-tights'].index; mal = np.zeros(len(P), bool)
for v in b.data.vertices: mal[v.index] = any(g.group == tg for g in v.groups)
guardar('malla', b, P, W, {}, mal)
salida['malla']['quad'] = np.array([list(p.vertices) for p in b.data.polygons if len(p.vertices)==4 and mal[list(p.vertices)].all()])
from mathutils.kdtree import KDTree
kd = KDTree(int(es.sum())); [kd.insert(P[i], i) for i in np.where(es)[0]]; kd.balance()
for n, o in objs.items():
    if n == 'cuerpo': continue
    p = tres(coords(o)); w0 = pesos(o, len(p))
    if not w0: w0 = {'head': np.ones(len(p))}
    fs = {}
    if n in ('pestanas','cejas','dientes','barba','bigote'):                                   # siguen al párpado o a la boca
        ve = np.array([kd.find(q)[1] for q in p])
        for k in ('parpado','boca'): fs[k] = F[k][ve]*(1 if k == 'boca' or n in ('pestanas','cejas') else 0)
    guardar(n, o, p, w0, fs)
os.makedirs(SAL, exist_ok=True)
np.savez_compressed(f'{SAL}/{QUIEN}.npz', art=ART, reposo=np.array([REPOSO[a] for a in ART]), ojoL=llevar(C['eye.L'][None], {'head':np.ones(1)})[0], ojoR=llevar(C['eye.R'][None], {'head':np.ones(1)})[0],
    **{f'{n}__{k}': v for n, d in salida.items() for k, v in d.items()})
for n, d in salida.items(): print('OK', n, d['p'].shape, d['tri'].shape, d['p'].min(0).round(3), d['p'].max(0).round(3), [k for k in d if k[:2]=='f_'])
