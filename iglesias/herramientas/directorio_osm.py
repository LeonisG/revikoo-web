"""Genera iglesias/assets/data/directorio.json desde OpenStreetMap.

Fuente: © colaboradores de OpenStreetMap, licencia ODbL 1.0
(https://www.openstreetmap.org/copyright). La web debe citarla junto al mapa
y en cada ficha.

1. Descarga con Overpass (https://overpass-api.de) estas dos consultas y
   guarda la respuesta JSON:

   iglesias-raw.json
     [out:json][timeout:180];
     area["ISO3166-2"="ES-MD"]["admin_level"="4"]->.a;
     nwr["amenity"="place_of_worship"]["religion"="christian"](area.a);
     out center tags;

   limites-raw.json
     [out:json][timeout:180];
     area["ISO3166-2"="ES-MD"]["admin_level"="4"]->.a;
     ( relation["boundary"="administrative"]["admin_level"="8"](area.a);
       relation["boundary"="administrative"]["admin_level"="9"](area.a); );
     out tags geom;

2. python iglesias/herramientas/directorio_osm.py CARPETA_CON_LOS_JSON iglesias/assets/data/directorio.json

Cada lugar se sitúa en su municipio (admin_level 8) y, si lo hay, en su
distrito (admin_level 9) por su posición. Requiere shapely.
"""

import json
import re
import sys
import unicodedata
from datetime import date
from pathlib import Path

from shapely.geometry import LineString, Point
from shapely.ops import polygonize, unary_union
from shapely.strtree import STRtree

CATOLICAS = {"catholic", "roman_catholic"}
CONFESIONES = {
    "evangelical": "Evangélica",
    "jehovahs_witness": "Testigos de Jehová",
    "seventh_day_adventist": "Adventista",
    "baptist": "Bautista",
    "latter_day_saints": "Santos de los Últimos Días",
    "orthodox": "Ortodoxa",
    "romanian_orthodox": "Ortodoxa rumana",
    "russian_orthodox": "Ortodoxa rusa",
    "greek_orthodox": "Ortodoxa griega",
    "bulgarian_orthodox": "Ortodoxa búlgara",
    "serbian_orthodox": "Ortodoxa serbia",
    "anglican": "Anglicana",
    "new_apostolic": "Nueva Apostólica",
    "pentecostal": "Pentecostal",
    "protestant": "Protestante",
    "methodist": "Metodista",
    "lutheran": "Luterana",
    "presbyterian": "Presbiteriana",
    "reformed": "Reformada",
    "church_of_christ": "Iglesia de Cristo",
    "salvation_army": "Ejército de Salvación",
    "spiritist": "Espiritista",
}

# Tipo según el nombre o el edificio, en este orden de prioridad
TIPOS = [
    ("Catedral", r"\bcatedral\b", {"cathedral"}),
    ("Basílica", r"\bbas[ií]lica\b", {"basilica"}),
    ("Monasterio o convento", r"\b(monasterio|convento|clausura|carmelitas|clarisas)\b", {"monastery", "convent"}),
    ("Parroquia", r"\bparroquia\b", set()),
    ("Ermita", r"\bermita\b", set()),
    ("Santuario", r"\bsantuario\b", set()),
    ("Capilla", r"\b(capilla|oratorio)\b", {"chapel"}),
]


def sin_tildes(texto):
    return "".join(c for c in unicodedata.normalize("NFD", texto) if unicodedata.category(c) != "Mn").lower()


def tipo_de(tags):
    nombre = sin_tildes(tags.get("name", ""))
    edificio = tags.get("building", "")
    for etiqueta, patron, edificios in TIPOS:
        if re.search(patron, nombre) or edificio in edificios:
            return etiqueta
    return "Iglesia"


def confesion_de(tags):
    den = tags.get("denomination", "")
    if den in CATOLICAS:
        return "catolica", "Católica"
    if not den:
        return "sin-indicar", "Sin indicar"
    return "otra", CONFESIONES.get(den, den.replace("_", " ").capitalize())


def poligono(rel):
    exteriores, interiores = [], []
    for m in rel.get("members", []):
        if m.get("type") != "way" or "geometry" not in m:
            continue
        linea = LineString([(p["lon"], p["lat"]) for p in m["geometry"]])
        (interiores if m.get("role") == "inner" else exteriores).append(linea)
    ext = unary_union(list(polygonize(unary_union(exteriores)))) if exteriores else None
    if ext is None or ext.is_empty:
        return None
    if interiores:
        inn = unary_union(list(polygonize(unary_union(interiores))))
        if not inn.is_empty:
            ext = ext.difference(inn)
    return ext


def indice(limites, nivel):
    geoms, nombres = [], []
    for rel in limites:
        if rel["tags"].get("admin_level") != nivel:
            continue
        g = poligono(rel)
        if g is not None:
            geoms.append(g)
            nombres.append(rel["tags"].get("name"))
    return STRtree(geoms), geoms, nombres


def buscar(arbol, geoms, nombres, punto):
    for i in arbol.query(punto):
        if geoms[i].contains(punto):
            return nombres[i]
    return None


def direccion(tags):
    calle = tags.get("addr:street")
    if not calle:
        return None
    num = tags.get("addr:housenumber")
    return f"{calle}, {num}" if num else calle


def main(carpeta, salida):
    carpeta = Path(carpeta)
    elementos = json.loads((carpeta / "iglesias-raw.json").read_text(encoding="utf-8"))["elements"]
    limites = json.loads((carpeta / "limites-raw.json").read_text(encoding="utf-8"))["elements"]
    municipios = indice(limites, "8")
    distritos = indice(limites, "9")
    print(f"{len(municipios[1])} municipios, {len(distritos[1])} distritos")

    iglesias = []
    for el in elementos:
        tags = el.get("tags", {})
        if el["type"] == "node":
            lat, lon = el["lat"], el["lon"]
        elif "center" in el:
            lat, lon = el["center"]["lat"], el["center"]["lon"]
        else:
            continue
        punto = Point(lon, lat)
        municipio = buscar(*municipios, punto) or tags.get("addr:city")
        distrito = buscar(*distritos, punto) if municipio == "Madrid" else None
        conf, conf_texto = confesion_de(tags)
        tipo = tipo_de(tags)
        nombre = tags.get("name") or tags.get("official_name")
        registro = {
            "id": f"{el['type'][0]}{el['id']}",
            "nombre": nombre or f"{tipo} sin nombre registrado",
            "sinNombre": not nombre,
            "tipo": tipo,
            "confesion": conf,
            "confesionTexto": conf_texto,
            "lat": round(lat, 6),
            "lon": round(lon, 6),
            "municipio": municipio,
            "distrito": distrito,
            "direccion": direccion(tags),
            "cp": tags.get("addr:postcode"),
            "web": tags.get("website") or tags.get("contact:website") or tags.get("url"),
            "telefono": tags.get("phone") or tags.get("contact:phone"),
            "horarioCulto": tags.get("service_times"),
            "horario": tags.get("opening_hours"),
            "accesible": tags.get("wheelchair"),
            "wikipedia": tags.get("wikipedia"),
            "wikidata": tags.get("wikidata"),
            "patrimonio": bool(tags.get("heritage")),
        }
        iglesias.append({k: v for k, v in registro.items() if v not in (None, "", False)})

    iglesias.sort(key=lambda i: (sin_tildes(i.get("municipio") or "zz"), sin_tildes(i["nombre"])))
    datos = {
        "fuente": "© colaboradores de OpenStreetMap",
        "licencia": "ODbL 1.0",
        "licenciaUrl": "https://www.openstreetmap.org/copyright",
        "fecha": date.today().isoformat(),
        "ambito": "Comunidad de Madrid · amenity=place_of_worship + religion=christian",
        "total": len(iglesias),
        "iglesias": iglesias,
    }
    Path(salida).parent.mkdir(parents=True, exist_ok=True)
    Path(salida).write_text(json.dumps(datos, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    from collections import Counter
    print(f"{len(iglesias)} lugares -> {salida} ({Path(salida).stat().st_size / 1024:.0f} KB)")
    print("confesión:", Counter(i["confesion"] for i in iglesias))
    print("tipo:", Counter(i["tipo"] for i in iglesias).most_common())
    print("sin municipio:", sum(1 for i in iglesias if not i.get("municipio")))
    print("municipios con iglesias:", len({i.get("municipio") for i in iglesias}))


if __name__ == "__main__":
    main(*sys.argv[1:3])
