/**
 * Catálogo de interiores del MVP /iglesias/.
 *
 * Una entrada por iglesia. Añadir otra iglesia es añadir un objeto a CATALOGO
 * y sus imágenes en assets/img/<id>/: la interfaz no cambia.
 *
 * Las rutas se resuelven desde la ubicación de este módulo con new URL(), así
 * que funcionan en /iglesias/, bajo un prefijo y en localhost.
 *
 * Campos por iglesia
 *   id               identificador en la URL (?iglesia=...)
 *   nombre           nombre visible
 *   modoRecorrido    'panorama' (recorrido 360°) | 'galeria' (solo fotos)
 *   esDemo           true muestra «Interior recreado · demostración»
 *   portada          { src, srcMovil, srcFicha, alt, credito }
 *   ubicacion        opcional: { barrio, localidad }
 *   fuentePublica    opcional: { texto, url }
 *   fechaCaptura     AAAA-MM-DD o null
 *   datosVisita      opcional: [{ campo, valor, porConfirmar }]; solo datos que
 *                    ayuden a decidir una visita. Sin verificar: valor null y
 *                    porConfirmar: true (se muestra «Por confirmar»).
 *   plano            opcional: planta esquemática en metros (x a la derecha
 *                    mirando al altar, y hacia el altar)
 *   posiciones       [{ id, nombre, descripcion, panorama, vistaPrevia,
 *                       yaw, pitch, hfov, yawEje, plano: {x, y},
 *                       enlaces: [{ destino, yaw, pitch, yawLlegada? }] }]
 *                    yaw/pitch/hfov: vista inicial en grados (Pannellum).
 *                    yawEje: yaw del eje de la nave hacia el altar en ese
 *                    panorama; al cambiar de posición se conserva el rumbo
 *                    respecto a ese eje.
 *                    enlaces.yaw/pitch: dónde aparece la flecha en la escena.
 *                    enlaces.yawLlegada (opcional): fija la orientación de
 *                    llegada si los panoramas no comparten eje.
 *   galeria          opcional: fotos adicionales [{ src, ancho, alto, alt, titulo, credito }]
 *
 * Cada imagen lleva su crédito: { autor, procedencia, licencia, fecha }.
 */

const IMG = new URL('../img/', import.meta.url);
const img = (ruta) => new URL(ruta, IMG).href;

const CREDITO_DEMO = Object.freeze({
  autor: 'Revikoo',
  procedencia: 'Interior ficticio modelado y renderizado en Blender 5.2 (iglesias/herramientas/render_interior_demo.py)',
  licencia: 'Material propio creado para esta demostración',
  fecha: '2026-12-14',
});

export const CATALOGO = [
  {
    id: 'interior-demo',
    nombre: 'Interior de demostración',
    modoRecorrido: 'panorama',
    esDemo: true,
    resumen:
      'Nave única de piedra clara con bóveda de cañón, catorce filas de bancos a ambos lados de un pasillo central y presbiterio elevado tres peldaños delante del ábside. No corresponde a ninguna iglesia real.',
    ubicacion: null,
    fuentePublica: null,
    fechaCaptura: '2026-12-14',
    portada: {
      src: img('demo/portada-escritorio.jpg'),
      srcMovil: img('demo/portada-movil.jpg'),
      srcFicha: img('demo/portada-ficha.jpg'),
      alt: 'Nave de piedra clara vista desde la entrada: pasillo central entre bancos de madera y altar al fondo bajo el ábside',
      credito: CREDITO_DEMO,
    },
    datosVisita: [],
    plano: {
      // Contorno de la nave (12 × 26 m) y del ábside (radio 4,5 m)
      contorno: 'M -6 0 L 6 0 L 6 26 L 4.5 26 A 4.5 4.5 0 0 1 -4.5 26 L -6 26 Z',
      bloques: [
        { x: -5.25, y: 5.6, ancho: 3.95, largo: 13.9 },
        { x: 1.3, y: 5.6, ancho: 3.95, largo: 13.9 },
      ],
      presbiterio: { x: -6, y: 21.4, ancho: 12, largo: 4.6 },
      altar: { x: -1.25, y: 27.7, ancho: 2.5, largo: 1 },
    },
    posiciones: [
      {
        id: 'entrada',
        nombre: 'Entrada',
        descripcion: 'Junto a la puerta principal, a la altura de los ojos (1,6 m). Se ve el eje completo de la nave hasta el altar.',
        panorama: { src: img('demo/panorama-entrada.jpg'), credito: CREDITO_DEMO },
        vistaPrevia: {
          src: img('demo/vista-entrada.jpg'), ancho: 1600, alto: 1000,
          alt: 'Vista desde la entrada hacia el altar, con el pasillo central entre los bancos',
          credito: CREDITO_DEMO,
        },
        yaw: 0, pitch: -2, hfov: 105, yawEje: 0,
        plano: { x: 0, y: 2.2 },
        enlaces: [{ destino: 'bancos', yaw: -11.5, pitch: -11 }],
      },
      {
        id: 'bancos',
        nombre: 'Bancos',
        descripcion: 'Sentado en un banco junto al pasillo central, a la altura de los ojos de una persona sentada (1,2 m). Así se ve el altar durante la ceremonia.',
        panorama: { src: img('demo/panorama-bancos.jpg'), credito: CREDITO_DEMO },
        vistaPrevia: {
          src: img('demo/vista-bancos.jpg'), ancho: 1600, alto: 1000,
          alt: 'Vista sentada desde un banco: respaldos en primer plano y altar al fondo',
          credito: CREDITO_DEMO,
        },
        yaw: 7, pitch: -2, hfov: 100, yawEje: 0,
        plano: { x: -2.05, y: 12.24 },
        enlaces: [
          { destino: 'entrada', yaw: 168.5, pitch: -8 },
          { destino: 'frente', yaw: 13.9, pitch: -8 },
        ],
      },
      {
        id: 'frente',
        nombre: 'Frente de la nave',
        descripcion: 'Al final del pasillo, delante de los peldaños del presbiterio, a 1,6 m. Es el punto desde el que se ve el altar y el ábside de cerca.',
        panorama: { src: img('demo/panorama-frente.jpg'), credito: CREDITO_DEMO },
        vistaPrevia: {
          src: img('demo/vista-frente.jpg'), ancho: 1600, alto: 1000,
          alt: 'Vista desde el frente de la nave: peldaños del presbiterio, altar y ábside con tres ventanas',
          credito: CREDITO_DEMO,
        },
        yaw: 0, pitch: 0, hfov: 100, yawEje: 0,
        plano: { x: 0, y: 20.55 },
        enlaces: [{ destino: 'bancos', yaw: -166.1, pitch: -10 }],
      },
    ],
    galeria: [],
  },
];

const MODOS = new Set(['panorama', 'galeria']);

/**
 * Valida el catálogo al cargar: ids únicos, modo conocido y destinos de
 * enlace existentes. Los enlaces rotos se descartan con un aviso en consola
 * para que una errata de datos no rompa el recorrido.
 */
export function validarCatalogo(catalogo) {
  const ids = new Set();
  return catalogo.filter((iglesia) => {
    if (!iglesia.id || ids.has(iglesia.id)) {
      console.warn('[iglesias] Ficha descartada: id ausente o repetido', iglesia.id);
      return false;
    }
    ids.add(iglesia.id);
    if (!MODOS.has(iglesia.modoRecorrido)) {
      console.warn(`[iglesias] ${iglesia.id}: modoRecorrido desconocido, se usa «galeria»`);
      iglesia.modoRecorrido = 'galeria';
    }
    const posiciones = Array.isArray(iglesia.posiciones) ? iglesia.posiciones : [];
    const idsPos = new Set(posiciones.map((p) => p.id));
    if (idsPos.size !== posiciones.length) {
      console.warn(`[iglesias] ${iglesia.id}: hay posiciones con id repetido`);
    }
    for (const pos of posiciones) {
      pos.enlaces = (pos.enlaces || []).filter((enlace) => {
        const valido = idsPos.has(enlace.destino) && enlace.destino !== pos.id;
        if (!valido) {
          console.warn(`[iglesias] ${iglesia.id}/${pos.id}: enlace a «${enlace.destino}» descartado (destino inexistente)`);
        }
        return valido;
      });
    }
    if (iglesia.modoRecorrido === 'panorama' && !posiciones.some((p) => p.panorama?.src)) {
      console.warn(`[iglesias] ${iglesia.id}: sin panoramas, se muestra como galería`);
      iglesia.modoRecorrido = 'galeria';
    }
    return true;
  });
}
