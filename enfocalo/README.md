# Enfócalo — rediseño editorial

Publicado en `https://revikoo.com/enfocalo/` mediante el GitHub Pages existente del repositorio.

## Identidad

Símbolo de enfoque circular construido en SVG; tipografía Barlow Condensed, Newsreader y DM Sans alojada localmente; grafito, plata y blanco. Portada tipográfica con atlas, buscador sobre una banda flotante, composiciones escalonadas, panel de gasto, metodología horizontal y manifiesto como cartel. Las doce rutas tienen composiciones adaptadas a su contenido. Controles redondeados e indicadores de selección deslizantes, respetando movimiento reducido.

El diseño propio se mantiene en `design/enfocalo.css`, `design/enfocalo.js`, `design/atlas.css`, `design/atlas.js` y `design/symbol.svg`. No hay instalación de dependencias ni compilación para servir o modificar esta capa visual. `atlas.css` contiene las composiciones de la segunda versión; `atlas.js` incorpora los indicadores animados y los mapas interactivos en JavaScript vanilla.

## Conservación de la información

La captura de `https://enfocalo.es/` se realizó el 1 de diciembre de 2026. Se conservan el contenido, los avisos, las fuentes y los datos publicados. Los 561 archivos JSON de datos son idénticos a los originales: índice municipal, 151 particiones municipales y 409 combinaciones de programa y tema. Se mantienen los enlaces originales de aportación y de documentos externos.

Se reutiliza la aplicación estática publicada por Enfócalo, incluido su runtime compilado, para conservar sus cálculos, filtros, selección de municipios, comparación electoral, gráficos y trazabilidad. No es el repositorio fuente original ni una nueva aplicación React. Las adaptaciones del runtime cubren la subruta, los recursos, los enlaces para compartir, la señal de montaje y el puente de eventos del nuevo selector cartográfico. Los estilos originales están encapsulados en `@layer original`.

## Atlas municipal

- 52 archivos locales en `design/maps/`, cargados bajo demanda por provincia. Cubren los 8.132 códigos INE del índice original (sin duplicados ni ausencias).
- Límites municipales descargados directamente del WFS INSPIRE de unidades administrativas del IGN. Atribución y licencia CC BY 4.0 en cada panel; procesamiento documentado en `design/maps/metadata.json`.
- Colores por población de 2025 del índice original: menos de 1.000, 1.000–9.999, 10.000–49.999, 50.000–249.999 y al menos 250.000 habitantes. Blanco significa sin dato. No representa valoración, densidad ni afinidad política.
- En el explorador, seleccionar una provincia anima su silueta hacia el detalle municipal. Se mantienen los filtros y el listado original. Seleccionar un municipio muestra población y enlace a su ficha.
- En el comparador, el mapa añade y quita municipios, también de provincias distintas, y se sincroniza con buscador, etiquetas y URL. Límite original de cinco municipios. Panel plegable, ampliación, arrastre y navegación mediante flechas, Intro y espacio.
- El puente del componente `CompareApp` en `0utgwcz_9pd8u-atlas2.js` recibe `enfocalo:toggle-municipality` y `enfocalo:clear-comparison`, y publica `enfocalo:comparison` con los códigos seleccionados. Sus efectos se desmontan al salir. Esta adaptación debe conservarse al actualizar el runtime.

Los datos son una instantánea: futuras actualizaciones en enfocalo.es no se sincronizan automáticamente. Antes de actualizar los archivos compilados debe repetirse la adaptación de la subruta y comprobar los flujos de navegación. La copia conserva la URL canónica del sitio original e incluye `noindex, nofollow`.

## Validación

- Textos de las doce páginas contrastados con la captura original. Las direcciones de correo protegidas por Cloudflare se resuelven a su `mailto:` equivalente.
- Datos JSON contrastados byte a byte con la captura original.
- Buscador y ficha de Toledo; comparación de cuatro municipios y cambio a gasto por habitante.
- Comparación PP/PSOE y cambio entre Vivienda y Sanidad, con carga local de medidas y enlaces al programa original.
- Explorador de gasto: mapa, tabla y cambio de unidad.
- Doce rutas comprobadas a 390 px, sin desbordamiento horizontal de página; portada comprobada también a 360 px.
- Menú móvil, fuentes, manifiesto, hoja de ruta, apoyo y aviso legal.
- Segunda versión: alta/baja desde mapa, baja desde etiqueta, selección entre Madrid y Barcelona, límite de cinco, vaciar selección y restauración desde URL; cierre del detalle territorial, ampliación y restablecimiento; selectores de Renta, vistas de gasto, Sanidad y aportación.
- Identidad de todos los códigos, nombres y poblaciones de la cartografía contra el índice original. Comprobación de las doce rutas en móvil sin desbordamiento de página y revisión visual de escritorio. Sin errores de consola en las comprobaciones.

Las licencias de las nuevas tipografías se incluyen junto a los archivos de fuente en `design/`.
