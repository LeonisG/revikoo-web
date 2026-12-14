"""Fotos de las iglesias del directorio desde Wikimedia Commons.

Solo fotos con licencia libre (CC0, dominio público, CC BY, CC BY-SA), que
se pueden publicar citando autor y licencia. Nada de Google, webs
parroquiales ni redes sociales: esas fotos tienen derechos reservados.

Tres pasos:

  seguras      Toma la foto principal (P18) y la del interior (P5775) que
               Wikidata enlaza a cada iglesia, las descarga optimizadas en
               assets/img/iglesias/ y escribe assets/data/fotos.json.

  candidatas   Para las iglesias que siguen sin foto busca en Commons fotos
               geolocalizadas a menos de RADIO m, y para las que tienen
               exterior pero no interior, fotos de interior en su categoría
               de Commons. No descarga nada: escribe
               herramientas/fotos-candidatas.json para revisarlas a mano en
               herramientas/revisar-fotos.html.

  aprobar F    Descarga las fotos aprobadas en esa página (el archivo
               fotos-aprobadas.json que exporta) y las añade a fotos.json.

Uso (desde la raíz del repositorio):

  python iglesias/herramientas/fotos_commons.py seguras [--solo-locales]
  python iglesias/herramientas/fotos_commons.py candidatas
  python iglesias/herramientas/fotos_commons.py aprobar RUTA/fotos-aprobadas.json

Requiere Pillow. Respeta las normas de la API de Wikimedia: peticiones en
serie, con pausa y con User-Agent propio.
"""
from __future__ import annotations

import io
import json
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
from datetime import date
from html import unescape
from pathlib import Path

from PIL import Image, ImageOps

RAIZ = Path(__file__).resolve().parents[1]
DIRECTORIO = RAIZ / 'assets/data/directorio.json'
FOTOS = RAIZ / 'assets/data/fotos.json'
CARPETA_IMG = RAIZ / 'assets/img/iglesias'
CANDIDATAS = RAIZ / 'herramientas/fotos-candidatas.json'

UA = 'iglesias-madrid-fotos/0.1 (script local de un sitio estatico; python-urllib)'
API = 'https://commons.wikimedia.org/w/api.php'
SPARQL = 'https://query.wikidata.org/sparql'
PAUSA = 0.15            # segundos entre peticiones a la API
PAUSA_IMAGEN = 3.0      # segundos entre descargas de imágenes (upload.wikimedia.org limita el ritmo)
ANCHO = 1280            # miniatura que se descarga (tamaño estándar de Wikimedia) y lado mayor final
PRESUPUESTO = 200 * 1024
ANCHO_MINIMO = 1000     # descartar originales más pequeños
RADIO = 100             # metros para buscar candidatas por cercanía
MAX_CANDIDATAS = 8

PALABRAS_INTERIOR = ('interior', 'nave', 'altar', 'retablo', 'presbiterio', 'boveda', 'coro', 'capilla mayor', 'cupula', 'inside')
PALABRAS_VACIAS = {
    'iglesia', 'parroquia', 'de', 'del', 'la', 'las', 'los', 'el', 'y', 'san', 'santa', 'santo', 'santos',
    'nuestra', 'senora', 'ntra', 'sra', 'virgen', 'ermita', 'capilla', 'basilica', 'catedral', 'monasterio',
    'convento', 'santuario', 'parroquial', 'madrid', 'sin', 'nombre', 'registrado', 'jesus', 'maria',
}


# ------------------------------------------------------------------ utilidades

class LimiteWikimedia(Exception):
    """Wikimedia pide esperar demasiado: se guarda lo hecho y se reanuda más tarde."""

def peticion(url: str, datos: dict | None = None, aceptar: str = 'application/json', pausa: float = PAUSA) -> bytes:
    cuerpo = urllib.parse.urlencode(datos).encode() if datos else None
    req = urllib.request.Request(url, data=cuerpo, headers={'User-Agent': UA, 'Accept': aceptar})
    for intento in range(6):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                time.sleep(pausa)
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and intento < 5:
                espera = e.headers.get('Retry-After')
                espera = int(espera) if espera and espera.isdigit() else 15 * 2 ** intento
                if espera > 120:
                    raise LimiteWikimedia(espera) from e
                print(f'    ({e.code}, espero {espera} s)', flush=True)
                time.sleep(espera)
                continue
            raise
        except urllib.error.URLError:
            if intento < 4:
                time.sleep(2 ** intento * 2)
                continue
            raise
    raise RuntimeError('sin respuesta')


def api(**params) -> dict:
    params.update(format='json', formatversion='2')
    return json.loads(peticion(API, params))


def normalizar(texto: str) -> str:
    t = unicodedata.normalize('NFD', texto.lower())
    return ''.join(c for c in t if unicodedata.category(c) != 'Mn')


def texto_plano(html: str | None) -> str:
    if not html:
        return ''
    t = re.sub(r'<[^>]+>', ' ', html)
    return re.sub(r'\s+', ' ', unescape(t)).strip()


def licencia_libre(corta: str) -> bool:
    c = corta.lower().strip()
    if 'nc' in c.split('-') or 'nd' in c.split('-'):
        return False
    return bool(re.match(r'^(cc0|cc[- ]by(-sa)?\b|public domain|pd\b|pd-|copyrighted free use|attribution)', c))


def lugar(i: dict) -> str:
    if i.get('distrito') and i.get('municipio') == 'Madrid':
        return f"{i['distrito']}, Madrid"
    return i.get('municipio') or ''


def cargar_json(ruta: Path, defecto):
    return json.loads(ruta.read_text(encoding='utf-8')) if ruta.exists() else defecto


def guardar_json(ruta: Path, datos, compacto: bool = False):
    ruta.parent.mkdir(parents=True, exist_ok=True)
    if compacto:
        texto = json.dumps(datos, ensure_ascii=False, separators=(',', ':'))
    else:
        texto = json.dumps(datos, ensure_ascii=False, indent=1)
    ruta.write_text(texto + '\n', encoding='utf-8')


# ------------------------------------------------------------- Commons y Wikidata

def info_archivos(titulos: list[str], ancho: int = ANCHO) -> dict[str, dict]:
    """Metadatos de archivos de Commons, de 50 en 50. Clave: título pedido."""
    salida = {}
    for n in range(0, len(titulos), 50):
        lote = titulos[n:n + 50]
        r = api(action='query', titles='|'.join(lote), prop='imageinfo',
                iiprop='url|size|mime|extmetadata', iiurlwidth=str(ancho),
                iiextmetadatafilter='Artist|Credit|LicenseShortName|LicenseUrl|AttributionRequired|ObjectName|ImageDescription')
        q = r.get('query', {})
        alias = {x['to']: x['from'] for x in q.get('normalized', [])}
        for p in q.get('pages', []):
            if p.get('missing') or not p.get('imageinfo'):
                continue
            ii = p['imageinfo'][0]
            meta = ii.get('extmetadata', {})
            valor = lambda k: (meta.get(k) or {}).get('value', '')
            datos = {
                'titulo': p['title'],
                'pagina': ii.get('descriptionurl') or f"https://commons.wikimedia.org/wiki/{urllib.parse.quote(p['title'].replace(' ', '_'))}",
                'miniatura': ii.get('thumburl'),
                'anchoOriginal': ii.get('width'),
                'altoOriginal': ii.get('height'),
                'mime': ii.get('mime'),
                'autor': texto_plano(valor('Artist')) or texto_plano(valor('Credit')) or 'Autor desconocido',
                'licencia': texto_plano(valor('LicenseShortName')),
                'licenciaUrl': valor('LicenseUrl'),
                'descripcion': texto_plano(valor('ImageDescription'))[:240],
            }
            salida[alias.get(p['title'], p['title'])] = datos
            salida[p['title']] = datos
    return salida


def apta(d: dict | None) -> str | None:
    """None si la foto vale; si no, el motivo."""
    if not d:
        return 'no encontrada'
    if not d['mime'] or not d['mime'].startswith('image/') or d['mime'] in ('image/svg+xml', 'image/gif'):
        return f"formato {d['mime']}"
    if not licencia_libre(d['licencia']):
        return f"licencia «{d['licencia']}»"
    if (d['anchoOriginal'] or 0) < ANCHO_MINIMO and (d['altoOriginal'] or 0) < ANCHO_MINIMO:
        return f"pequeña ({d['anchoOriginal']}×{d['altoOriginal']})"
    return None


def wikidata(qids: list[str]) -> dict[str, dict]:
    consulta = '''SELECT ?it ?img ?int ?cat WHERE {
      VALUES ?it { %s }
      OPTIONAL { ?it wdt:P18 ?img }
      OPTIONAL { ?it wdt:P5775 ?int }
      OPTIONAL { ?it wdt:P373 ?cat }
    }''' % ' '.join('wd:' + q for q in qids)
    r = json.loads(peticion(SPARQL, {'query': consulta}, 'application/sparql-results+json'))
    salida: dict[str, dict] = {}
    archivo = lambda b, k: 'File:' + urllib.parse.unquote(b[k]['value'].rsplit('/', 1)[1]) if k in b else None
    for b in r['results']['bindings']:
        q = b['it']['value'].rsplit('/', 1)[1]
        s = salida.setdefault(q, {})
        s.setdefault('exterior', archivo(b, 'img'))
        s.setdefault('interior', archivo(b, 'int'))
        if 'cat' in b:
            s.setdefault('categoria', 'Category:' + b['cat']['value'])
        for k in ('exterior', 'interior'):
            if not s.get(k):
                s[k] = archivo(b, 'img' if k == 'exterior' else 'int')
    return salida


# ------------------------------------------------------------------ descarga

def descargar(d: dict, nombre: str) -> dict:
    """Descarga la miniatura, la optimiza y devuelve la entrada para fotos.json.

    Si la imagen ya está en disco (de una pasada interrumpida) no se descarga otra vez.
    """
    destino = CARPETA_IMG / nombre
    if destino.exists():
        img = Image.open(destino)
    else:
        crudo = peticion(d['miniatura'], aceptar='image/*', pausa=PAUSA_IMAGEN)
        img = ImageOps.exif_transpose(Image.open(io.BytesIO(crudo))).convert('RGB')
        escala = ANCHO / max(img.width, img.height)
        if escala < 1:
            img = img.resize((round(img.width * escala), round(img.height * escala)), Image.LANCZOS)
        calidad = 84
        while True:
            buf = io.BytesIO()
            img.save(buf, 'JPEG', quality=calidad, optimize=True, progressive=True)
            if buf.tell() <= PRESUPUESTO or max(img.size) <= 900:
                break
            if calidad > 68:
                calidad -= 4
            else:  # foto con mucho detalle: se reduce un 10 % en vez de perder más calidad
                img = img.resize((round(img.width * .9), round(img.height * .9)), Image.LANCZOS)
        CARPETA_IMG.mkdir(parents=True, exist_ok=True)
        destino.write_bytes(buf.getvalue())
    return {
        'archivo': nombre,
        'ancho': img.width,
        'alto': img.height,
        'autor': d['autor'][:160],
        'licencia': d['licencia'],
        'licenciaUrl': d['licenciaUrl'],
        'pagina': d['pagina'],
    }


def nombre_archivo(id_osm: str, clave: str) -> str:
    return f'{id_osm}.jpg' if clave == 'exterior' else f'{id_osm}-interior.jpg'


# ------------------------------------------------------------------ pasos

def paso_seguras(solo_locales: bool = False):
    directorio = json.loads(DIRECTORIO.read_text(encoding='utf-8'))
    iglesias = [i for i in directorio['iglesias'] if i.get('wikidata')]
    por_q: dict[str, list[dict]] = {}
    for i in iglesias:
        por_q.setdefault(i['wikidata'], []).append(i)
    print(f'{len(iglesias)} iglesias con Wikidata ({len(por_q)} elementos distintos)')

    wd = wikidata(sorted(por_q))
    titulos = sorted({t for s in wd.values() for t in (s.get('exterior'), s.get('interior')) if t})
    info = info_archivos(titulos)
    print(f'{len(titulos)} archivos en Commons')

    fotos = cargar_json(FOTOS, {'fotos': {}})
    descartes = []
    nuevas = 0
    pendientes = 0
    for q, lista in por_q.items():
        s = wd.get(q, {})
        for i in lista:
            entrada = fotos['fotos'].setdefault(i['id'], {})
            for clave in ('exterior', 'interior'):
                titulo = s.get(clave)
                if not titulo or clave in entrada:
                    continue
                d = info.get(titulo)
                motivo = apta(d)
                if motivo:
                    descartes.append(f"{i['nombre']} ({clave}): {motivo}")
                    continue
                if clave == 'interior' and entrada.get('exterior', {}).get('pagina') == d['pagina']:
                    continue
                if solo_locales and not (CARPETA_IMG / nombre_archivo(i['id'], clave)).exists():
                    pendientes += 1
                    continue
                try:
                    entrada[clave] = descargar(d, nombre_archivo(i['id'], clave))
                except LimiteWikimedia as e:
                    if not entrada:
                        fotos['fotos'].pop(i['id'], None)
                    escribir_fotos(fotos)
                    sys.exit(f'Wikimedia pide esperar {e.args[0]} s. Guardado; vuelve a ejecutar «seguras» más tarde.')
                except Exception as e:  # noqa: BLE001 - se sigue con la siguiente y se reintenta en otra pasada
                    descartes.append(f"{i['nombre']} ({clave}): error de descarga {e}")
                    continue
                entrada[clave]['origen'] = 'wikidata'
                nuevas += 1
                print(f"  + {i['nombre']} ({clave})", flush=True)
                if nuevas % 10 == 0:
                    escribir_fotos(fotos, silencio=True)
            if not entrada:
                del fotos['fotos'][i['id']]
    escribir_fotos(fotos)
    if pendientes:
        print(f'{pendientes} fotos pendientes de descargar (ejecuta «seguras» sin --solo-locales)')
    print(f'\n{nuevas} fotos nuevas. Descartadas: {len(descartes)}')
    for x in descartes:
        print('  -', x)


def escribir_fotos(fotos: dict, silencio: bool = False):
    fotos['fuente'] = 'Wikimedia Commons'
    fotos['fecha'] = date.today().isoformat()
    fotos['nota'] = 'Fotos con licencia libre. Cada entrada indica autor, licencia y página de origen.'
    fotos['fotos'] = dict(sorted(fotos['fotos'].items()))
    guardar_json(FOTOS, {k: v for k, v in fotos.items()}, compacto=True)
    if silencio:
        return
    ext = sum(1 for f in fotos['fotos'].values() if 'exterior' in f)
    inte = sum(1 for f in fotos['fotos'].values() if 'interior' in f)
    peso = sum(p.stat().st_size for p in CARPETA_IMG.glob('*.jpg')) / 1024 / 1024 if CARPETA_IMG.exists() else 0
    print(f'fotos.json: {ext} exteriores, {inte} interiores · imágenes {peso:.1f} MB')


def tokens_nombre(nombre: str) -> set[str]:
    return {t for t in re.findall(r'[a-z]{3,}', normalizar(nombre)) if t not in PALABRAS_VACIAS}


def es_interior(titulo: str) -> bool:
    t = normalizar(titulo)
    return any(p in t for p in PALABRAS_INTERIOR)


def paso_candidatas():
    directorio = json.loads(DIRECTORIO.read_text(encoding='utf-8'))
    fotos = cargar_json(FOTOS, {'fotos': {}})['fotos']
    previas = {x['id']: x for x in cargar_json(CANDIDATAS, {'iglesias': []})['iglesias']}
    iglesias = [i for i in directorio['iglesias'] if i['confesion'] != 'otra']
    usados = {f[k]['pagina'] for f in fotos.values() for k in f}

    wd_cat = {}
    con_q = [i for i in iglesias if i.get('wikidata') and 'interior' not in fotos.get(i['id'], {})]
    if con_q:
        wd = wikidata(sorted({i['wikidata'] for i in con_q}))
        wd_cat = {q: s.get('categoria') for q, s in wd.items() if s.get('categoria')}

    salida = []
    for n, i in enumerate(iglesias, 1):
        tiene = fotos.get(i['id'], {})
        if 'exterior' in tiene and 'interior' in tiene:
            continue
        if i['id'] in previas and previas[i['id']].get('candidatas') is not None:
            salida.append(previas[i['id']])
            continue
        encontradas: dict[str, dict] = {}
        if 'exterior' not in tiene:
            r = api(action='query', list='geosearch', gscoord=f"{i['lat']}|{i['lon']}", gsradius=str(RADIO),
                    gsnamespace='6', gslimit='40', gsprimary='all')
            for g in r.get('query', {}).get('geosearch', []):
                encontradas.setdefault(g['title'], {'distancia': round(g['dist']), 'origen': 'cerca'})
        cat = wd_cat.get(i.get('wikidata'))
        if cat:
            r = api(action='query', list='categorymembers', cmtitle=cat, cmtype='file|subcat', cmlimit='200')
            miembros = r.get('query', {}).get('categorymembers', [])
            subcats = [m['title'] for m in miembros if m['ns'] == 14 and es_interior(m['title'])][:3]
            archivos = [m['title'] for m in miembros if m['ns'] == 6]
            for sc in subcats:
                r = api(action='query', list='categorymembers', cmtitle=sc, cmtype='file', cmlimit='60')
                archivos += [m['title'] for m in r.get('query', {}).get('categorymembers', [])]
            for t in archivos:
                if es_interior(t) or any(es_interior(sc) for sc in subcats):
                    encontradas.setdefault(t, {'distancia': None, 'origen': 'categoria'})
        if not encontradas:
            salida.append(ficha_candidata(i, tiene, []))
            continue
        info = info_archivos(list(encontradas)[:120], ancho=500)
        claves = tokens_nombre(i['nombre'])
        lista = []
        for t, extra in encontradas.items():
            d = info.get(t)
            if apta(d) or d['pagina'] in usados:
                continue
            nombre_ok = bool(claves & tokens_nombre(t + ' ' + d['descripcion']))
            interior = es_interior(t) or extra['origen'] == 'categoria'
            puntos = (3 if nombre_ok else 0) + (2 if extra['origen'] == 'categoria' else 0) - (extra['distancia'] or 0) / 50
            lista.append({
                'titulo': d['titulo'], 'pagina': d['pagina'], 'miniatura': d['miniatura'],
                'ancho': d['anchoOriginal'], 'alto': d['altoOriginal'],
                'autor': d['autor'][:120], 'licencia': d['licencia'], 'licenciaUrl': d['licenciaUrl'],
                'distancia': extra['distancia'], 'origen': extra['origen'],
                'coincideNombre': nombre_ok, 'sugerido': 'interior' if interior else 'exterior',
                '_puntos': puntos,
            })
        if 'exterior' in tiene:
            lista = [c for c in lista if c['sugerido'] == 'interior']
        lista.sort(key=lambda c: -c['_puntos'])
        for c in lista:
            del c['_puntos']
        salida.append(ficha_candidata(i, tiene, lista[:MAX_CANDIDATAS]))
        if n % 50 == 0:
            print(f'  {n}/{len(iglesias)}', flush=True)
            guardar_candidatas(salida)
    guardar_candidatas(salida)
    con = sum(1 for x in salida if x['candidatas'])
    print(f"{len(salida)} iglesias sin foto completa; {con} con candidatas "
          f"({sum(len(x['candidatas']) for x in salida)} fotos para revisar)")


def ficha_candidata(i: dict, tiene: dict, candidatas: list) -> dict:
    return {
        'id': i['id'], 'nombre': i['nombre'], 'tipo': i['tipo'], 'lugar': lugar(i),
        'lat': i['lat'], 'lon': i['lon'],
        'falta': [k for k in ('exterior', 'interior') if k not in tiene],
        'candidatas': candidatas,
    }


def guardar_candidatas(salida: list):
    salida.sort(key=lambda x: (not x['candidatas'], not any(c['coincideNombre'] for c in x['candidatas']), x['nombre']))
    guardar_json(CANDIDATAS, {'fecha': date.today().isoformat(), 'radio': RADIO, 'iglesias': salida})


def paso_aprobar(ruta: str):
    aprobadas = json.loads(Path(ruta).read_text(encoding='utf-8'))
    fotos = cargar_json(FOTOS, {'fotos': {}})
    titulos = sorted({a['titulo'] for a in aprobadas.get('aprobadas', [])})
    info = info_archivos(titulos)
    nuevas = 0
    for a in aprobadas.get('aprobadas', []):
        clave = a['uso']
        entrada = fotos['fotos'].setdefault(a['id'], {})
        d = info.get(a['titulo'])
        motivo = apta(d)
        if motivo:
            print(f"  - {a['id']} {clave}: {motivo}")
            continue
        try:
            entrada[clave] = descargar(d, nombre_archivo(a['id'], clave))
        except LimiteWikimedia as e:
            if not entrada:
                fotos['fotos'].pop(a['id'], None)
            escribir_fotos(fotos)
            sys.exit(f'Wikimedia pide esperar {e.args[0]} s. Guardado; vuelve a ejecutar «aprobar» más tarde.')
        except Exception as e:  # noqa: BLE001
            print(f"  - {a['id']} {clave}: error de descarga {e}")
            continue
        entrada[clave]['origen'] = 'revisada'
        nuevas += 1
        print(f"  + {a['id']} ({clave})")
    escribir_fotos(fotos)
    # Las iglesias revisadas salen de la lista de candidatas.
    revisadas = set(aprobadas.get('revisadas', [])) | {a['id'] for a in aprobadas.get('aprobadas', [])}
    cand = cargar_json(CANDIDATAS, {'iglesias': []})
    cand['iglesias'] = [x for x in cand['iglesias'] if x['id'] not in revisadas]
    guardar_json(CANDIDATAS, cand)
    print(f'{nuevas} fotos añadidas; quedan {len(cand["iglesias"])} iglesias en candidatas')


if __name__ == '__main__':
    if len(sys.argv) < 2 or sys.argv[1] not in ('seguras', 'candidatas', 'aprobar'):
        sys.exit(__doc__)
    sys.stdout.reconfigure(encoding='utf-8')
    if sys.argv[1] == 'seguras':
        paso_seguras(solo_locales='--solo-locales' in sys.argv)
    elif sys.argv[1] == 'candidatas':
        paso_candidatas()
    else:
        paso_aprobar(sys.argv[2])
