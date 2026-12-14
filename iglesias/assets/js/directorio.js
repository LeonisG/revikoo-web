/**
 * Directorio de iglesias de la Comunidad de Madrid (datos de OpenStreetMap).
 * Compartido por el mapa (/iglesias/mapa/) y la ficha (/iglesias/ficha/).
 *
 * El JSON se genera con herramientas/directorio_osm.py; la web no consulta
 * ningún servicio externo de datos al cargar.
 */

const URL_DATOS = new URL('../data/directorio.json', import.meta.url);

export const LEAFLET = {
  js: {
    href: 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js',
    sri: 'sha384-cxOPjt7s7Iz04uaHJceBmS+qpjv2JkIHNVcuOrM+YHwZOmJGBXI00mdUXEq65HTH',
  },
  css: {
    href: 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css',
    sri: 'sha384-sHL9NAb7lN7rfvG5lfHpm643Xkcjzp4jFvuavGOndn6pjVqS6ny56CAt3nsEVT4H',
  },
};

export const TESELAS = {
  url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  atribucion: '© <a href="https://www.openstreetmap.org/copyright">colaboradores de OpenStreetMap</a>',
};

export const COLORES = {
  catolica: '#404B38',
  'sin-indicar': '#8A7B62',
  otra: '#8F5B34',
};

export const FILTROS_CONFESION = {
  'catolica-sin-indicar': { texto: 'Católicas y sin indicar', incluye: (i) => i.confesion !== 'otra' },
  catolica: { texto: 'Solo católicas', incluye: (i) => i.confesion === 'catolica' },
  todas: { texto: 'Todas las cristianas', incluye: () => true },
  otra: { texto: 'Otras confesiones', incluye: (i) => i.confesion === 'otra' },
};

let promesaDatos = null;
export function cargarDirectorio() {
  if (!promesaDatos) {
    promesaDatos = fetch(URL_DATOS).then((r) => {
      if (!r.ok) throw new Error(`No se pudo leer el directorio (${r.status})`);
      return r.json();
    }).then((datos) => {
      for (const i of datos.iglesias) {
        i.busqueda = normalizar([i.nombre, i.municipio, i.distrito, i.direccion, i.cp].filter(Boolean).join(' '));
      }
      return datos;
    }).catch((err) => {
      promesaDatos = null;
      throw err;
    });
  }
  return promesaDatos;
}

let promesaLeaflet = null;
const URL_FOTOS = new URL('../data/fotos.json', import.meta.url);

/** Fotos con licencia libre por id de iglesia. Si faltan, la web sigue sin fotos. */
export async function cargarFotos() {
  try {
    const r = await fetch(URL_FOTOS);
    if (!r.ok) return {};
    return (await r.json()).fotos || {};
  } catch {
    return {};
  }
}

export function urlFoto(foto) {
  return new URL(`../img/iglesias/${foto.archivo}`, import.meta.url).href;
}

export function cargarLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (promesaLeaflet) return promesaLeaflet;
  promesaLeaflet = new Promise((resolver, rechazar) => {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = LEAFLET.css.href;
    css.integrity = LEAFLET.css.sri;
    css.crossOrigin = 'anonymous';
    document.head.append(css);
    const script = document.createElement('script');
    script.src = LEAFLET.js.href;
    script.integrity = LEAFLET.js.sri;
    script.crossOrigin = 'anonymous';
    const limite = window.setTimeout(() => rechazar(new Error('El mapa no respondió a tiempo')), 12000);
    script.addEventListener('load', () => { window.clearTimeout(limite); resolver(window.L); });
    script.addEventListener('error', () => { window.clearTimeout(limite); rechazar(new Error('No se pudo descargar el mapa')); });
    document.head.append(script);
  }).catch((err) => {
    promesaLeaflet = null;
    throw err;
  });
  return promesaLeaflet;
}

export function normalizar(texto) {
  return String(texto).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function lugar(i) {
  if (i.distrito) return `${i.distrito}, ${i.municipio}`;
  return i.municipio || 'Municipio sin determinar';
}

export function urlFicha(i, base = import.meta.url) {
  const url = new URL('../../ficha/', base);
  url.searchParams.set('id', i.id);
  return url.href;
}

export function urlGoogleMaps(i) {
  return `https://www.google.com/maps/search/?api=1&query=${i.lat}%2C${i.lon}`;
}

export function urlComoLlegar(i) {
  return `https://www.google.com/maps/dir/?api=1&destination=${i.lat}%2C${i.lon}`;
}

export function urlOSM(i) {
  const tipos = { n: 'node', w: 'way', r: 'relation' };
  return `https://www.openstreetmap.org/${tipos[i.id[0]]}/${i.id.slice(1)}`;
}

export function urlWikipedia(valor) {
  const m = /^([a-z-]+):(.+)$/.exec(valor || '');
  if (!m) return null;
  return `https://${m[1]}.wikipedia.org/wiki/${encodeURIComponent(m[2].replace(/ /g, '_'))}`;
}

/** Distancia en metros (fórmula del haversine). */
export function distancia(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

export function formatoDistancia(m) {
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} km`;
}

export const numero = (n) => n.toLocaleString('es-ES');

export function formatearFecha(iso) {
  const [a, m, d] = iso.split('-').map(Number);
  return new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(a, m - 1, d));
}
