#!/usr/bin/env python3
"""Graba la voz del sensei con un modelo local de Ollama (lfm3-audio, voz male-spanish).

  node tools/frases-voz.js > /tmp/frases.json
  python3 tools/generar-voz.py /tmp/frases.json [--max N] [--rehacer claves.json]

Necesita Ollama en marcha y ffmpeg. Reanudable: solo graba lo que falta. Escribe
assets/voz/<hash>.mp3 y assets/voz/indice.js. Todo ocurre en el equipo.
Las salidas de lfm3-audio se rigen por la LFM Open License v1.0."""
import sys, json, re, hashlib, subprocess, urllib.request, pathlib, time
import numpy as np
RAIZ = pathlib.Path(__file__).resolve().parent.parent / 'assets' / 'voz'; RAIZ.mkdir(parents=True, exist_ok=True)
MODELO, VOZ, SR = 'lfm3-audio', 'male-spanish', 24000
# Japonés, coreano y tailandés escritos como suenan en español
PRON = {'geri':'gueri','zuki':'tsuki','gedan':'guedan','age-uke':'agué uke','age':'agué','mawashi':'mauashi','kihon':'kijón','junbi':'yunbi','jodan':'yodan','oss':'os','hikite':'jikite','heian':'jeián','shodan':'shodán',
 'kiotsuke':'kiótske','onegaishimasu':'onegai shimás','yame':'yamé','mokuso':'moksó','mokusō':'moksó','zenkutsu':'senkutsu','gyaku':'guiaku','ayumi-ashi':'ayumi ashi','yori-ashi':'yori ashi',
 'jumping':'yampin','jacks':'yaks','crunch':'cranch','burpees':'berpis','jab':'yab','teep':'tip','uppercut':'ápercat','hook':'juk','footwork':'fútuork','push-up':'púshap','ō':'o','ū':'u'}
U = 'cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete dieciocho diecinueve veinte veintiuno veintidós veintitrés veinticuatro veinticinco veintiséis veintisiete veintiocho veintinueve'.split()
D = {3:'treinta',4:'cuarenta',5:'cincuenta',6:'sesenta',7:'setenta',8:'ochenta',9:'noventa'}
def letras(n, tras=''):                                 # con cifras el modelo balbucea: los números van en letras y con su género
    if n > 199: return str(n)
    if n >= 100: return 'cien' if n == 100 else 'ciento ' + letras(n-100, tras)
    t = U[n] if n < 30 else D[n//10] + (' y ' + U[n%10] if n%10 else '')
    if t.endswith('uno'):
        if re.match(r'(técnica|repetici|flexi|vuelta|serie|patada|respiraci)', tras): t = t[:-1] + 'a'
        elif re.match(r'(minuto|día|segundo|metro|puño|paso|golpe|grado)', tras): t = 'veintiún' if n == 21 else t[:-1]
    return t
def hablado(t):
    t = re.sub(r'\s*\(([^)]*)\)', r', \1', t).replace('↔', ' y ').replace(' + ', ' y ').replace(' → ', ', ').replace('°', ' grados').replace('×', ' por ').replace('/', ', ')
    t = t.replace(' · ', ', ').replace('~', 'unos ')
    t = re.sub(r'(\d+)\s*[-–]\s*(\d+)', r'\1 a \2', t); t = re.sub(r'\d+(?=(\s*)(\w*))', lambda m: letras(int(m[0]), m[2]), t)
    for k, v in PRON.items(): t = re.sub(rf'(?<![\wáéíóúñ]){re.escape(k)}(?![\wáéíóúñ])', v, t, flags=re.I) if len(k) > 1 else t.replace(k, v)
    t = t.strip(); t = t[0].upper() + t[1:]
    return t if t[-1] in '.!?…' else t + '.'
def pedir(t):
    q = urllib.request.Request('http://127.0.0.1:11434/v1/audio/speech', json.dumps({'model': MODELO, 'input': t, 'voice': VOZ, 'response_format': 'wav'}).encode(), {'content-type': 'application/json'})
    b = urllib.request.urlopen(q, timeout=120).read(); i = b.find(b'data') + 8
    x = b[i:]; return np.frombuffer(x[:len(x)//2*2], '<i2').astype(np.float32) / 32768
def recortar(y):
    n = 480; r = np.array([np.sqrt(np.mean(y[i:i+n]**2)) for i in range(0, max(1, len(y)-n), n)]); s = np.where(r > max(0.006, r.max()*0.03))[0]
    if not len(s): return y
    y = y[max(0, s[0]-2)*n:(s[-1]+5)*n].copy(); f = min(480, len(y)//4); y[:f] *= np.linspace(0, 1, f); y[-f:] *= np.linspace(1, 0, f); return y
def sonoridad(y):
    r = np.array([np.sqrt(np.mean(y[i:i+1200]**2)) for i in range(0, max(1, len(y)-1200), 1200)]); a = np.sqrt(np.mean(r[r > r.max()*0.2]**2))
    return np.tanh(y * (0.115/max(a, 1e-4)) * 1.02) * 0.97
def envolvente(y):
    p = int(SR*0.08); r = np.array([np.sqrt(np.mean(y[i:i+p]**2)) for i in range(0, len(y), p)]); return ''.join(str(int(min(9, round(9*(v/max(r.max(), 1e-4))**0.8)))) for v in r)
def escribir(ix):
    (RAIZ/'indice.js').write_text('/* Generado por tools/generar-voz.py */\nwindow.VOZ_INDICE=' + json.dumps(ix, ensure_ascii=False, separators=(',', ':')) + ';\n')
def main():
    a = sys.argv[1:]; frases = json.load(open(a[0])); tope = int(a[a.index('--max')+1]) if '--max' in a else 10**9; rehacer = json.load(open(a[a.index('--rehacer')+1])) if '--rehacer' in a else {}
    f = RAIZ/'indice.js'; ix = json.loads(f.read_text().split('=', 1)[1].rstrip().rstrip(';')) if f.exists() else {}
    claves = {x['clave'] for x in frases}; ix = {k: v for k, v in ix.items() if k in claves and (RAIZ/v[0]).exists()}
    n, t0 = 0, time.time()
    for x in frases:
        k = x['clave']
        if (k in ix and k not in rehacer) or n >= tope: continue
        t = rehacer.get(k) or hablado(x['texto'])
        try: y = sonoridad(recortar(pedir(t)))
        except Exception as e: print('X', k, e, flush=True); continue
        nombre = hashlib.sha1(k.encode()).hexdigest()[:10] + '.mp3'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-af', 'highpass=f=60', '-c:a', 'libmp3lame', '-b:a', '48k', str(RAIZ/nombre)], input=y.astype('<f4').tobytes(), check=True)
        ix[k] = [nombre, round(len(y)/SR, 2), envolvente(y)]; n += 1
        if n % 25 == 0: escribir(ix); print(n, len(ix), '/', len(frases), f'{(time.time()-t0)/n:.2f} s/frase', flush=True)
    escribir(ix); print('listo', len(ix), 'de', len(frases), round(sum(v[1] for v in ix.values())/60, 1), 'min', flush=True)
main()
