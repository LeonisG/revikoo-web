# Iglesias de Madrid por dentro (MVP)

Ficha y recorrido 360° de interiores de iglesias, servidos como HTML, CSS y
JavaScript estáticos bajo `/iglesias/` del sitio de Revikoo (GitHub Pages,
rama `main`, carpeta raíz).

Estado: **demostración**. El único interior es un espacio **recreado en
Blender** («Interior recreado · demostración»); no corresponde a ninguna
iglesia real. La página lleva `noindex,follow` y no figura en `sitemap.xml`
hasta tener la primera ficha real.

## Arranque local

Desde la raíz del repositorio (la misma que publica GitHub Pages):

```sh
python -m http.server 8000
```

- Portada de Revikoo: <http://localhost:8000/>
- MVP: <http://localhost:8000/iglesias/>
- Enlace directo a una posición: <http://localhost:8000/iglesias/?iglesia=interior-demo&vista=bancos#recorrido>

Hace falta un servidor: el JavaScript son módulos ES y no funcionan con `file://`.

## Estructura

```text
iglesias/
  index.html                 portada, recorrido y ficha (una sola página)
  assets/css/iglesias.css    estilos del MVP
  assets/js/iglesias.js      visor, navegación, respaldo, compartir
  assets/js/catalogo.js      datos de cada iglesia (lo único que se toca para añadir una)
  assets/img/demo/           portada, vistas planas y panoramas del interior recreado
  herramientas/              script de Blender y exportación de imágenes
```

Todas las rutas son relativas (`./assets/...`) y las imágenes del catálogo se
resuelven con `new URL(ruta, import.meta.url)`, así que la carpeta funciona en
`/iglesias/`, bajo cualquier prefijo y en localhost.

## Visor

- [Pannellum 2.5.7](https://pannellum.org/) (licencia MIT) desde jsDelivr con
  versión fija e integridad SRI. Solo se descarga al pulsar «Iniciar recorrido»
  o al abrir un enlace con `?vista=`.
- La portada no descarga ningún panorama. Al entrar se descarga solo el
  panorama activo; los contiguos se precargan 1,5 s después de que se vea
  (no se precargan con «Ahorro de datos»).
- La rueda del ratón no hace zoom (no atrapa el scroll); hay botones de
  ampliar, alejar, restablecer y pantalla completa (si el navegador la permite).
- Al cambiar de posición se conserva el rumbo respecto al eje de la nave
  (`yawEje`): si miras al altar, sigues mirándolo; si sigues una flecha, llegas
  mirando en el sentido de la marcha.
- Si falla el CDN, WebGL o un panorama (o tarda más de 20 s), se muestra la
  foto plana de esa posición con un aviso y se puede seguir cambiando de
  posición. La ficha y la galería no dependen del visor.

## Añadir un interior

1. Crea `assets/img/<id>/` con:
   - tres (o más) panoramas equirectangulares JPG 2:1 del **mismo espacio**,
     idealmente 4096 × 2048 y 1–2 MB;
   - una foto plana por posición (1600 × 1000, ~150–230 KB) para vista previa,
     respaldo y galería;
   - `portada-escritorio.jpg` (2400 × 1350, ≤ 350 KB), `portada-movil.jpg`
     (1080 × 1440) y `portada-ficha.jpg` (960 × 600).
2. Añade un objeto a `CATALOGO` en `assets/js/catalogo.js` (la cabecera del
   archivo documenta cada campo). Para cada imagen indica `credito`
   (`autor`, `procedencia`, `licencia` o permiso y `fecha`).
3. Ajusta `yaw`/`pitch` de cada flecha en `enlaces` abriendo el panorama y
   mirando hacia la posición destino. Si los panoramas no comparten
   orientación, pon `yawEje` en cada posición o `yawLlegada` en cada enlace.
4. Datos de visita (`datosVisita`): solo los que ayuden a decidir la visita.
   Si no están confirmados, omítelos o usa `{ campo, valor: null, porConfirmar: true }`.
   Enlaza la fuente pública en `fuentePublica`.
5. Sin panoramas, usa `modoRecorrido: 'galeria'`: la ficha muestra las fotos.

`validarCatalogo()` descarta en consola los enlaces a posiciones inexistentes
y los ids repetidos.

Con varias fichas, la página muestra «Otros interiores» y cada una se abre con
`?iglesia=<id>`.

## Mapa y directorio de iglesias

- `/iglesias/mapa/`: mapa y listado de los lugares de culto cristianos de la
  Comunidad de Madrid, con búsqueda (nombre, municipio, distrito, calle) y
  filtros por confesión y municipio. El listado se ordena por cercanía al
  centro del mapa. Por defecto muestra católicas y sin confesión indicada.
- `/iglesias/ficha/?id=<id>`: ficha de cada una (id de OpenStreetMap, p. ej.
  `r75658` para la Almudena), con dirección, municipio y distrito, contacto si
  consta, campos de visita «Por confirmar», mini mapa, iglesias cercanas y
  enlaces «Abrir en Google Maps» y «Cómo llegar».
- Datos: `assets/data/directorio.json`, generado desde **OpenStreetMap**
  (© colaboradores de OpenStreetMap, ODbL 1.0) el 14-12-2026: 1.226 lugares
  (809 católicos, 267 sin confesión indicada, 150 de otras confesiones) en
  179 municipios. No proceden de Google Maps: Google no permite guardar ni
  volver a publicar sus datos de lugares fuera de su propio mapa.
- Mapa: Leaflet 1.9.4 (BSD-2) desde jsDelivr con SRI y teselas de
  `tile.openstreetmap.org`. Esas teselas sirven para la demo; con tráfico real
  hay que pasar a un proveedor con condiciones de uso comerciales (o teselas
  propias), según la política de uso de OSM.
- Para enlazar una ficha del directorio con un recorrido 360°, añade
  `osm: '<id>'` a su entrada en `catalogo.js`.

Actualizar el directorio (las dos consultas están en la cabecera del script):

```sh
python iglesias/herramientas/directorio_osm.py CARPETA_CON_LOS_JSON iglesias/assets/data/directorio.json
```

## Fotos de las iglesias

Las fichas muestran una foto exterior y, si la hay, otra del interior, con
autor, licencia y enlace al original bajo cada una (lo exige la licencia).

- **Solo Wikimedia Commons** y solo licencias libres que permiten uso comercial
  citando la fuente: CC0, dominio público, CC BY y CC BY-SA. No se usan fotos
  de Google Maps, webs parroquiales ni redes sociales: tienen derechos
  reservados.
- Imágenes en `assets/img/iglesias/<id>.jpg` y `<id>-interior.jpg`
  (1280 px de ancho, ≤ 200 KB). Créditos en `assets/data/fotos.json`.
- Una iglesia sin foto se ve como hasta ahora.

Se generan con `herramientas/fotos_commons.py` en tres pasos:

```sh
# 1. Fotos seguras: la imagen principal (P18) y la del interior (P5775) que
#    Wikidata asocia a cada iglesia. Se descargan sin revisión.
python iglesias/herramientas/fotos_commons.py seguras

# 2. Candidatas para el resto: fotos de Commons a menos de 100 m y fotos de
#    interior de su categoría. No descarga nada; escribe
#    herramientas/fotos-candidatas.json.
python iglesias/herramientas/fotos_commons.py candidatas

# 3. Revisión: abre http://localhost:8000/iglesias/herramientas/revisar-fotos.html,
#    marca cada foto válida como exterior o interior (o «Ninguna sirve»),
#    pulsa «Exportar aprobadas» y descarga solo esas:
python iglesias/herramientas/fotos_commons.py aprobar RUTA/fotos-aprobadas.json
```

La página de revisión guarda el progreso en el navegador, así que se puede
hacer en varias sesiones. Las iglesias revisadas salen de la lista de
candidatas al aprobar. Wikimedia limita el ritmo de descarga: el script espera
3 s entre imágenes y respeta las pausas que pida el servidor.

**Estado a 14-12-2026:** 80 iglesias con foto exterior y 9 con foto de
interior. Faltan 147 fotos de Wikidata que Wikimedia frenó por su
límite de ritmo, y las candidatas aún no se han generado. Para retomarlo,
`seguras` sigue donde se quedó (no repite las ya descargadas) y se detiene
solo si Wikimedia pide esperar más de dos minutos;
`seguras --solo-locales` registra las imágenes que ya estén en disco sin
descargar nada. Wikimedia frena más a los clientes sin datos de contacto:
antes de una descarga grande, pon una web o un correo de contacto en la
constante `UA` del script.

Para las iglesias sin ninguna foto libre, lo realista es pedirlas a la
parroquia o al arzobispado con autorización por escrito, igual que las
capturas para el recorrido 360°.

## Interior recreado: cómo se generó

```sh
blender -b -P iglesias/herramientas/render_interior_demo.py -- final RUTA_PNG
python iglesias/herramientas/exportar_imagenes.py RUTA_PNG iglesias/assets/img/demo
```

El script construye una nave de 12 × 26 m con bóveda de cañón, catorce filas
de bancos, presbiterio de tres peldaños y ábside; renderiza con Cycles tres
panoramas equirectangulares (entrada y frente a 1,6 m, bancos a 1,2 m sentado),
tres vistas planas y las dos portadas. Con `test` en lugar de `final` hace una
pasada rápida a baja resolución. El JSON `navegacion.json` que deja junto a los
PNG da el yaw/pitch de cada flecha.

Créditos: modelo y renders propios de Revikoo para esta demostración
(14-12-2026). Visor: Pannellum, © Matthew Petroff, licencia MIT.

## Pesos actuales

Ver la salida de `exportar_imagenes.py`; el resumen de la última exportación
está en la sección «Pesos» al final de este archivo.

## Lista de pruebas

- [ ] `/` y `/iglesias/` cargan escribiendo la URL; sin rutas rotas en red.
- [ ] 390, 768 y 1440 px; táctil (emulado) y teclado (Tab, Enter, Espacio, flechas en el visor).
- [ ] Un toque en «Iniciar recorrido» lleva al visor.
- [ ] Entrada → Bancos → Frente → Bancos → Entrada con flechas y con botones: indicador, URL, texto y vista coinciden.
- [ ] Ampliar, alejar, restablecer y pantalla completa.
- [ ] Abrir en otra pestaña un enlace copiado con «Compartir esta vista».
- [ ] `?iglesia=no-existe&vista=coro#recorrido` abre la entrada de la demo.
- [ ] `?visor=0` simula que el visor no carga: se ven las fotos y se puede cambiar de posición.
- [ ] Renombrar un panorama: aparece su foto de respaldo y se puede seguir.
- [ ] Red: al cargar la portada no se pide ningún `panorama-*.jpg` ni Pannellum.
- [ ] Consola sin errores; foco visible; etiquetas de demostración en portada, ficha y visor.

## Pesos

Última exportación (14-12-2026), todos dentro del presupuesto:

```text
panorama-entrada.jpg     4096x2048  calidad 92      562 KB
panorama-bancos.jpg      4096x2048  calidad 92      560 KB
panorama-frente.jpg      4096x2048  calidad 92      614 KB
vista-entrada.jpg        1600x1000  calidad 86      143 KB
vista-bancos.jpg         1600x1000  calidad 86      115 KB
vista-frente.jpg         1600x1000  calidad 86      117 KB
portada-escritorio.jpg   2400x1350  calidad 86      248 KB
portada-movil.jpg        1080x1440  calidad 86      125 KB
portada-ficha.jpg        960x600  calidad 86       72 KB
directorio.json          1.226 iglesias                373 KB (≈60 KB con gzip)
fotos de iglesias        89 imágenes, lado mayor 1280 px   ≤ 200 KB cada una (solo se carga la de la ficha abierta)
```
