"""Empaqueta a cada persona para el navegador: assets/humanos/<persona>.js (datos en base64: se abre con file://).
  python3 tools/exportar-humano.py <carpeta con los .npz> <recursos MakeHuman> <persona…>"""
import sys, io, json, base64, pathlib, glob, numpy as np
from PIL import Image, ImageEnhance
DIR, REC = sys.argv[1:3]; RAIZ = pathlib.Path(__file__).resolve().parent.parent/'assets'/'humanos'; RAIZ.mkdir(parents=True, exist_ok=True)
TEX = dict(sensei=('old_asian_male','short02','eyebrow001',2048), hombre=('young_asian_male','short04','eyebrow002',1024), mujer=('young_asian_female','ponytail01','eyebrow008',1024), companero=('young_african_male','short01','eyebrow002',1024))
b64 = lambda a: base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()
def img(patron, lado, q=80, canas=0.0, color=1.0):
    im = Image.open(sorted(glob.glob(f'{REC}/{patron}'))[0]); im = im.convert('RGBA' if im.mode in ('RGBA','LA','P') else 'RGB')
    if im.mode == 'RGBA' and im.getextrema()[3][0] == 255: im = im.convert('RGB')
    if canas:
        a = im.getchannel('A') if im.mode == 'RGBA' else None; g = np.asarray(im.convert('L')).astype(float); g = np.clip((g-g.mean())*1.25+150+canas*20,30,235); im = Image.merge('RGB',[Image.fromarray((g*k).astype('uint8')) for k in (1,.985,.95)])
        if a: im.putalpha(a)
    if color != 1: im = ImageEnhance.Color(im).enhance(color)
    im.thumbnail((lado,lado), Image.LANCZOS); o = io.BytesIO(); im.save(o,'WEBP',quality=q,method=6); return 'data:image/webp;base64,'+base64.b64encode(o.getvalue()).decode()
def pieza(p, w, tri, uvt=None, formas=None):
    n = np.zeros_like(p); k = np.cross(p[tri[:,1]]-p[tri[:,0]], p[tri[:,2]]-p[tri[:,0]]); [np.add.at(n, tri[:,i], k) for i in range(3)]; n /= np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
    if uvt is None: uvt = np.zeros((len(tri),3,2))
    c = np.concatenate([tri.reshape(-1,1).astype(float), np.round(uvt.reshape(-1,2),5)],1); u, inv = np.unique(c, axis=0, return_inverse=True); v = u[:,0].astype(int); inv = inv.reshape(-1)
    p, n, w = p[v], n[v], w[v]; o = np.argsort(-w,1)[:,:4]; ww = np.take_along_axis(w,o,1); ww /= ww.sum(1,keepdims=True); wb = np.floor(ww*255+.5).astype(int); wb[:,0] += 255-wb.sum(1)
    mn, mx = p.min(0), p.max(0); esc = np.maximum(mx-mn,1e-6); d = dict(n=len(p), min=mn.round(5).tolist(), esc=esc.round(5).tolist(), p=b64(np.round((p-mn)/esc*65535).astype('<u2')), nor=b64(np.round(n*127).astype('i1')), uv=b64(np.round(np.clip(u[:,1:],0,1)*65535).astype('<u2')),
        si=b64(o.astype('u1')), sw=b64(wb.astype('u1')), i=b64(inv.astype('<u2' if len(p)<65536 else '<u4')), i32=len(p)>=65536)
    fs = {}
    for nom, f in (formas or {}).items():
        f = f[v]; q = np.where(np.linalg.norm(f,axis=1)>2e-4)[0]
        if len(q): m = float(np.abs(f[q]).max()); fs[nom] = dict(k=b64(q.astype('<u2')), e=round(m,6), d=b64(np.round(f[q]/m*32767).astype('<i2')))
    if fs: d['formas'] = fs
    return d
def perneras(p, w, t, art):                                                       # cada pernera sigue solo a su pierna, y nada une los dos bajos
    I, D_ = [art.index(a) for a in ('caderaL','rodillaL')], [art.index(a) for a in ('caderaR','rodillaR')]
    iz, de_ = w[:,I].sum(1) > .6, w[:,D_].sum(1) > .6; bajo = p[:,1] < .70; cruza = bajo[t].all(1) & iz[t].any(1) & de_[t].any(1); t = t[~cruza]
    padre = np.arange(len(p))
    def raiz(i):
        while padre[i] != i: padre[i] = padre[padre[i]]; i = padre[i]
        return i
    for a,b,c in t[bajo[t].all(1)]:
        r = raiz(a); padre[raiz(b)] = r; padre[raiz(c)] = raiz(r)
    g = np.array([raiz(i) for i in range(len(p))]); w = w.copy(); n = 0
    for k in np.unique(g[bajo]):
        m = bajo & (g == k); de, a = (D_, I) if p[m,0].mean() > 0 else (I, D_)
        for x,y in zip(de, a): n += int((w[m,x] > .4).sum()); w[m,y] += w[m,x]; w[m,x] = 0
    print('   pernera: triángulos sueltos', int(cruza.sum()), '· pesos corregidos', n); return w, t
for q in sys.argv[3:]:
    D = np.load(f'{DIR}/{q}.npz'); G = np.load(f'{DIR}/{q}_gi.npz'); piel, pelo, ceja, lado = TEX[q]; ART = [str(a) for a in D['art']]
    out = dict(art=ART, reposo=D['reposo'].round(4).tolist(), ojos=[D['ojoL'].round(4).tolist(), D['ojoR'].round(4).tolist()], piezas={})
    p, w, t, uv = D['cuerpo__p'], D['cuerpo__w'], D['cuerpo__tri'], D['cuerpo__uvt']; c = p[t].mean(1); br = w[t][:,:,[ART.index(a) for a in ('hombroL','codoL','hombroR','codoR')]].sum(2).mean(1)
    ver = ((br>.5)&(c[:,1]<1.24)) | ((br<=.5)&((c[:,1]>1.50)|(c[:,1]<.20))) | ((br<.3)&(c[:,2]>0)&(c[:,1]>1.17)&(np.abs(c[:,0])<.115))       # lo que tapa el karategi no se dibuja
    F = lambda n: {k.split('__f_')[1]: D[k] for k in D.files if k.startswith(n+'__f_')}
    out['piezas']['piel'] = pieza(p, w, t[ver], uv[ver], F('cuerpo'))
    for n in ('ojos','cejas','pestanas','pelo','barba','bigote','dientes'):
        if n+'__p' not in D.files or (n == 'dientes' and q != 'sensei'): continue
        pp = D[n+'__p'].copy()
        if n == 'barba': y = pp[:,1]; pp[:,1] = np.where(y<1.575, 1.575-(1.575-y)*.62, y)
        w_ = D[n+'__w']
        if n in ('barba','bigote','pelo','cejas','pestanas','dientes','ojos'): w_ = np.zeros_like(w_); w_[:,ART.index('cabeza')] = 1          # rígido con la cabeza
        out['piezas'][n] = pieza(pp, w_, D[n+'__tri'], D[n+'__uvt'], F(n))
    for n in ('tela','solapa','obi'):
        gp, gw, gt = G[n+'__p'], G[n+'__w'].copy(), G[n+'__tri']
        if n == 'tela': gw, gt = perneras(gp, gw, gt, ART)
        out['piezas'][n] = pieza(gp, gw, gt)
    cana = 1 if q == 'sensei' else 0
    out['tex'] = dict(piel=img(f'skins/{piel}/*diffuse*.png',lado,82,0,.80 if q == 'sensei' else .92), pelo=img(f'hair/{pelo}/*diffuse.png',512,80,cana), cejas=img(f'eyebrows/{ceja}/*.png',256,80,cana), pestanas=img('eyelashes/eyelashes01/*.png',256), ojos=img('eyes/materials/brown_eye.png',512))
    f = RAIZ/f'{q}.js'; f.write_text('/* Generado con tools/humanos.py, karategi.py y exportar-humano.py. Persona y texturas: MakeHuman (CC0). */\n(window.HUMANOS=window.HUMANOS||{}).'+q+'='+json.dumps(out,separators=(',',':'))+';\n'); print(q, round(f.stat().st_size/1e6,2),'MB', {n:d['n'] for n,d in out['piezas'].items()})
