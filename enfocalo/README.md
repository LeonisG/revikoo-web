# Enfócalo — rediseño editorial

Publicado en `https://revikoo.com/enfocalo/` mediante el GitHub Pages existente del repositorio.

## Identidad

Símbolo de enfoque construido en SVG; tipografía Barlow Condensed, Newsreader y DM Sans alojada localmente; tinta verde oscura, blanco y naranja. Portada editorial con mapa, buscador, actualidad electoral, visualizaciones y manifiesto. El sistema se aplica también a las doce rutas originales y sus herramientas.

El diseño propio se mantiene en `design/enfocalo.css`, `design/enfocalo.js` y `design/symbol.svg`. No hay instalación de dependencias ni compilación para servir o modificar esta capa visual.

## Conservación de la información

La captura de `https://enfocalo.es/` se realizó el 1 de diciembre de 2026. Se conservan el contenido, los avisos, las fuentes y los datos publicados. Los 561 archivos JSON de datos son idénticos a los originales: índice municipal, 151 particiones municipales y 409 combinaciones de programa y tema. Se mantienen los enlaces originales de aportación y de documentos externos.

Se reutiliza la aplicación estática publicada por Enfócalo, incluido su runtime compilado, para conservar sus cálculos, filtros, selección de municipios, comparación electoral, gráficos y trazabilidad. No es el repositorio fuente original ni una nueva aplicación React. Las adaptaciones del runtime se limitan a la subruta, las rutas de recursos, los enlaces para compartir y la señal de montaje de la capa visual. Los estilos originales están encapsulados en `@layer original`.

Los datos son una instantánea: futuras actualizaciones en enfocalo.es no se sincronizan automáticamente. Antes de actualizar los archivos compilados debe repetirse la adaptación de la subruta y comprobar los flujos de navegación. La copia conserva la URL canónica del sitio original e incluye `noindex, nofollow`.

## Validación

- Textos de las doce páginas contrastados con la captura original. Las direcciones de correo protegidas por Cloudflare se resuelven a su `mailto:` equivalente.
- Datos JSON contrastados byte a byte con la captura original.
- Buscador y ficha de Toledo; comparación de cuatro municipios y cambio a gasto por habitante.
- Comparación PP/PSOE y cambio entre Vivienda y Sanidad, con carga local de medidas y enlaces al programa original.
- Explorador de gasto: mapa, tabla y cambio de unidad.
- Doce rutas comprobadas a 390 px, sin desbordamiento horizontal de página; portada comprobada también a 360 px.
- Menú móvil, fuentes, manifiesto, hoja de ruta, apoyo y aviso legal.

Las licencias de las nuevas tipografías se incluyen junto a los archivos de fuente en `design/`.
