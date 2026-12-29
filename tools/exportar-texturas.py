"""Texturas PBR del dojo (Poly Haven, CC0) → assets/texturas.js en base64 (con file:// WebGL no puede leer imágenes sueltas).
  python3 tools/exportar-texturas.py <carpeta con <nombre>_Diffuse.jpg, _nor_gl.jpg, _Rough.jpg>"""
import sys, io, json, base64, pathlib, numpy as np
from PIL import Image
D = sys.argv[1]; R = pathlib.Path(__file__).resolve().parent.parent/'assets'/'texturas.js'
#        clave     archivo                  gris   lado  rugosidad
T = dict(tarima=('wood_floor',0,1024,1), tatami=('tatami_mat',0,1024,0), madera=('black_walnut_veneer_01',1,1024,0), tablas=('stained_pine',1,1024,0), barro=('clay_plaster',1,512,0),
         grava=('gravel_floor',1,512,0), corteza=('japanese_cedar_bark',1,512,0))
def uri(im, q): o = io.BytesIO(); im.save(o,'WEBP',quality=q,method=6); return 'data:image/webp;base64,'+base64.b64encode(o.getvalue()).decode()
S = {}
for k,(n,gris,lado,rug) in T.items():
    c = Image.open(f'{D}/{n}_Diffuse.jpg').convert('RGB').resize((lado,lado),Image.LANCZOS)
    if gris: a = np.asarray(c.convert('L')).astype(float); a = np.clip(215+(a-a.mean())*(1.9 if k in('madera','barro') else 1.3),0,255); c = Image.fromarray(a.astype('uint8')).convert('RGB')     # en gris claro: la tiñe el color del material
    e = dict(c=uri(c,80), n=uri(Image.open(f'{D}/{n}_nor_gl.jpg').convert('RGB').resize((lado,lado),Image.LANCZOS),80))
    if rug: e['r'] = uri(Image.open(f'{D}/{n}_Rough.jpg').convert('L').convert('RGB').resize((512,512),Image.LANCZOS),75)
    S[k] = e; print(k, {x:len(y)//1024 for x,y in e.items()},'KB')
R.write_text('/* Texturas de Poly Haven (polyhaven.com, CC0). Generado por tools/exportar-texturas.py */\nwindow.TEXTURAS='+json.dumps(S,separators=(',',':'))+';\n'); print(round(R.stat().st_size/1e6,2),'MB')
