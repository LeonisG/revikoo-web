"""Convierte los PNG del render en los JPG publicados con su presupuesto de peso.

Uso:  python iglesias/herramientas/exportar_imagenes.py CARPETA_PNG iglesias/assets/img/demo

Presupuestos orientativos del brief: portada <= 350 KB, panoramas 1-2 MB.
Baja la calidad JPEG de 5 en 5 hasta entrar en el presupuesto (sin bajar de
la calidad mínima) e informa del peso final de cada archivo.
"""

import sys
from io import BytesIO
from pathlib import Path

from PIL import Image

KB = 1024
# nombre de salida: (png de origen, tamaño final, presupuesto en bytes, calidad mínima, recorte 16:10)
SALIDAS = {
    "panorama-entrada.jpg": ("pano-entrada.png", (4096, 2048), 2000 * KB, 70, False),
    "panorama-bancos.jpg": ("pano-bancos.png", (4096, 2048), 2000 * KB, 70, False),
    "panorama-frente.jpg": ("pano-frente.png", (4096, 2048), 2000 * KB, 70, False),
    "vista-entrada.jpg": ("vista-entrada.png", (1600, 1000), 230 * KB, 68, False),
    "vista-bancos.jpg": ("vista-bancos.png", (1600, 1000), 230 * KB, 68, False),
    "vista-frente.jpg": ("vista-frente.png", (1600, 1000), 230 * KB, 68, False),
    "portada-escritorio.jpg": ("portada-escritorio.png", (2400, 1350), 350 * KB, 65, False),
    "portada-movil.jpg": ("portada-movil.png", (1080, 1440), 260 * KB, 65, False),
    "portada-ficha.jpg": ("portada-escritorio.png", (960, 600), 120 * KB, 65, True),
}


def recortar_16_10(img):
    w, h = img.size
    nuevo_w = round(h * 16 / 10)
    if nuevo_w <= w:
        x = (w - nuevo_w) // 2
        return img.crop((x, 0, x + nuevo_w, h))
    nuevo_h = round(w * 10 / 16)
    y = (h - nuevo_h) // 2
    return img.crop((0, y, w, y + nuevo_h))


def codificar(img, calidad):
    buf = BytesIO()
    img.save(buf, "JPEG", quality=calidad, optimize=True, progressive=True, subsampling="4:2:0")
    return buf.getvalue()


def main(origen, destino):
    origen, destino = Path(origen), Path(destino)
    destino.mkdir(parents=True, exist_ok=True)
    for nombre, (png, tam, presupuesto, minima, recorte) in SALIDAS.items():
        fuente = origen / png
        if not fuente.exists():
            print(f"-- falta {png}, se omite {nombre}")
            continue
        img = Image.open(fuente).convert("RGB")
        if recorte:
            img = recortar_16_10(img)
        if img.size != tam:
            img = img.resize(tam, Image.LANCZOS)
        calidad = 92 if nombre.startswith("panorama") else 86
        datos = codificar(img, calidad)
        while len(datos) > presupuesto and calidad > minima:
            calidad -= 4
            datos = codificar(img, calidad)
        (destino / nombre).write_bytes(datos)
        aviso = "" if len(datos) <= presupuesto else "  ** supera el presupuesto"
        print(f"{nombre:24} {tam[0]}x{tam[1]}  calidad {calidad:2}  {len(datos) / KB:7.0f} KB{aviso}")


if __name__ == "__main__":
    main(*sys.argv[1:3])
