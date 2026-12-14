/**
 * Ficha de una iglesia del directorio: /iglesias/ficha/?id=<tipo+id de OSM>
 * Datos básicos de OpenStreetMap, campos sin confirmar marcados como tales y
 * enlace al recorrido 360° si el catálogo visual tiene esa iglesia.
 */
import { CATALOGO } from './catalogo.js';
import {
  COLORES, TESELAS,
  cargarDirectorio, cargarFotos, cargarLeaflet, distancia, formatearFecha, formatoDistancia, lugar,
  urlComoLlegar, urlFicha, urlFoto, urlGoogleMaps, urlOSM, urlWikipedia,
} from './directorio.js';

const $ = (sel, raiz = document) => raiz.querySelector(sel);
const ACCESIBLE = {
  yes: 'Accesible en silla de ruedas',
  limited: 'Acceso limitado en silla de ruedas',
  no: 'Sin acceso en silla de ruedas',
};

function elemento(etiqueta, clase, texto) {
  const el = document.createElement(etiqueta);
  if (clase) el.className = clase;
  if (texto != null) el.textContent = texto;
  return el;
}

function enlace(texto, href, externo = true) {
  const a = elemento('a', null, texto);
  a.href = href;
  if (externo) a.rel = 'noopener';
  return a;
}

/** Traduce lo básico del formato opening_hours de OSM (Mo-Su 10:00-20:30). */
const DIAS = { Mo: 'lun', Tu: 'mar', We: 'mié', Th: 'jue', Fr: 'vie', Sa: 'sáb', Su: 'dom', PH: 'festivos' };
const MESES = { Jan: 'ene', Feb: 'feb', Mar: 'mar', Apr: 'abr', May: 'may', Jun: 'jun', Jul: 'jul', Aug: 'ago', Sep: 'sep', Oct: 'oct', Nov: 'nov', Dec: 'dic' };
function horarioLegible(texto) {
  return texto
    .replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH)\b/g, (d) => DIAS[d])
    .replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g, (m) => MESES[m])
    .replace(/\boff\b/g, 'cerrado')
    .replace(/;\s*/g, '; ');
}

function porConfirmar(texto = 'Por confirmar') {
  return elemento('span', 'por-confirmar', texto);
}

function filas(dl, lista) {
  for (const [dt, dd] of lista) {
    if (dd == null) continue;
    const valor = elemento('dd');
    valor.append(dd);
    dl.append(elemento('dt', null, dt), valor);
  }
}

/** Figura con la foto y su crédito (autor, licencia y origen, como pide la licencia). */
function figuraFoto(foto, alt, { principal = false } = {}) {
  const figura = elemento('figure', `foto-iglesia${principal ? ' foto-iglesia--principal' : ''}`);
  const img = elemento('img');
  img.src = urlFoto(foto);
  img.alt = alt;
  img.width = foto.ancho;
  img.height = foto.alto;
  img.decoding = 'async';
  if (principal) img.fetchPriority = 'high';
  else img.loading = 'lazy';
  if (foto.alto > foto.ancho) figura.classList.add('foto-iglesia--vertical');
  const pie = elemento('figcaption');
  pie.append('Foto: ', enlace(foto.autor, foto.pagina), ' · ');
  pie.append(foto.licenciaUrl ? enlace(foto.licencia, foto.licenciaUrl) : foto.licencia);
  pie.append(' · Wikimedia Commons');
  figura.append(img, pie);
  return figura;
}

function pintar(i, datos, fotos) {
  document.title = `${i.nombre} · Iglesias de Madrid por dentro`;
  $('[data-nombre]').textContent = i.nombre;
  $('[data-lugar]').textContent = [i.direccion, lugar(i)].filter(Boolean).join(' · ');
  $('[data-migas-lugar]').textContent = lugar(i);

  const volver = new URL('../mapa/', window.location.href);
  volver.searchParams.set('sel', i.id);
  for (const a of document.querySelectorAll('[data-volver-mapa]')) a.href = `${volver.pathname}${volver.search}`;

  const insignias = $('[data-insignias]');
  insignias.append(elemento('span', 'insignia', i.tipo), elemento('span', 'insignia insignia--demo', i.confesionTexto === 'Sin indicar' ? 'Confesión sin indicar' : i.confesionTexto));
  if (i.patrimonio) insignias.append(elemento('span', 'insignia insignia--demo', 'Bien patrimonial'));

  const foto = fotos[i.id] || {};
  if (foto.exterior) $('[data-foto]').append(figuraFoto(foto.exterior, `Fotografía de ${i.nombre}`, { principal: true }));

  $('[data-google]').href = urlGoogleMaps(i);
  $('[data-llegar]').href = urlComoLlegar(i);

  const visual = CATALOGO.find((c) => c.osm === i.id);
  const segunOSM = (t) => `${t} (según OpenStreetMap)`;
  filas($('[data-visita]'), [
    ['Recorrido 360°', visual ? (visual.modoRecorrido === 'panorama' ? 'Disponible' : 'Galería de fotos') : porConfirmar('Pendiente de captura')],
    ['Horario de culto', i.horarioCulto ? segunOSM(horarioLegible(i.horarioCulto)) : porConfirmar()],
    ['Horario de apertura', i.horario ? segunOSM(horarioLegible(i.horario)) : porConfirmar()],
    ['Accesibilidad', ACCESIBLE[i.accesible] ? segunOSM(ACCESIBLE[i.accesible]) : porConfirmar()],
    ['Aforo', porConfirmar()],
    ['Condiciones para bodas', porConfirmar()],
  ]);

  const recorrido = $('[data-recorrido]');
  if (visual) {
    const p = elemento('p');
    p.append(enlace(visual.modoRecorrido === 'panorama' ? 'Ver el recorrido 360°' : 'Ver las fotos',
      `../?iglesia=${encodeURIComponent(visual.id)}#recorrido`, false));
    recorrido.append(p);
  } else {
    const demo = elemento('p');
    demo.append(enlace('Ver cómo será el recorrido con el interior de demostración', '../#recorrido', false));
    if (foto.interior) {
      recorrido.before(figuraFoto(foto.interior, `Interior de ${i.nombre}`));
    }
    recorrido.append(
      elemento('p', null, foto.interior
        ? 'Todavía no hay recorrido 360° de esta iglesia. Se añadirá cuando se capture con permiso de la parroquia.'
        : 'Todavía no hay recorrido 360° ni fotos del interior de esta iglesia. Se añadirán cuando se capturen con permiso de la parroquia.'),
      demo,
    );
  }

  const direccion = [i.direccion, [i.cp, i.municipio].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const contacto = [
    ['Dirección', direccion || null],
    ['Distrito', i.distrito || null],
    ['Web', i.web ? enlace(i.web.replace(/^https?:\/\//, '').replace(/\/$/, ''), i.web) : null],
    ['Teléfono', i.telefono ? enlace(i.telefono, `tel:${i.telefono.replace(/[^+\d]/g, '')}`) : null],
    ['Wikipedia', urlWikipedia(i.wikipedia) ? enlace(i.wikipedia.replace(/^[a-z-]+:/, ''), urlWikipedia(i.wikipedia)) : null],
    ['Coordenadas', `${i.lat.toLocaleString('es-ES', { minimumFractionDigits: 5 })}, ${i.lon.toLocaleString('es-ES', { minimumFractionDigits: 5 })}`],
  ];
  filas($('[data-datos]'), contacto);

  const nota = $('[data-nota]');
  nota.append(
    `Datos de OpenStreetMap (${datos.licencia}) a ${formatearFecha(datos.fecha)}, sin verificar por Revikoo. ¿Algo no es correcto? `,
    enlace('Corrígelo en OpenStreetMap', urlOSM(i)),
    '.',
  );

  const cercanas = datos.iglesias
    .filter((x) => x.id !== i.id && (i.confesion === 'otra' || x.confesion !== 'otra'))
    .map((x) => ({ x, d: distancia(i, x) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 6);
  const lista = $('[data-cercanas]');
  for (const { x, d } of cercanas) {
    const li = elemento('li');
    const a = elemento('a');
    a.href = urlFicha(x);
    a.append(elemento('strong', null, x.nombre), elemento('span', null, formatoDistancia(d)));
    li.append(a);
    lista.append(li);
  }

  pintarMiniMapa(i, cercanas.map((c) => c.x));
}

async function pintarMiniMapa(i, vecinas) {
  let L;
  try {
    L = await cargarLeaflet();
  } catch {
    $('[data-mini-aviso]').hidden = false;
    return;
  }
  const mapa = L.map($('[data-mini-mapa]'), {
    center: [i.lat, i.lon],
    zoom: 16,
    scrollWheelZoom: false,
    preferCanvas: true,
  });
  mapa.attributionControl.setPrefix(false);
  L.tileLayer(TESELAS.url, { attribution: TESELAS.atribucion, maxZoom: 19, className: 'mapa__teselas' }).addTo(mapa);
  for (const v of vecinas) {
    L.circleMarker([v.lat, v.lon], { radius: 5, color: '#F5F1E8', weight: 1.5, fillColor: COLORES[v.confesion], fillOpacity: 0.85 })
      .bindTooltip(v.nombre)
      .on('click', () => { window.location.href = urlFicha(v); })
      .addTo(mapa);
  }
  L.circleMarker([i.lat, i.lon], { radius: 10, color: '#F5F1E8', weight: 3, fillColor: COLORES[i.confesion], fillOpacity: 1 })
    .bindTooltip(i.nombre, { permanent: false })
    .addTo(mapa);
}

async function init() {
  const id = new URLSearchParams(window.location.search).get('id');
  let datos;
  const fotos = cargarFotos();
  try {
    datos = await cargarDirectorio();
  } catch (err) {
    console.error('[iglesias]', err);
    $('[data-cargando]').textContent = 'No se ha podido cargar la ficha. Vuelve a intentarlo más tarde.';
    return;
  }
  $('[data-cargando]').hidden = true;
  const iglesia = datos.iglesias.find((x) => x.id === id);
  if (!iglesia) {
    $('[data-no-encontrada]').hidden = false;
    $('[data-migas-lugar]').textContent = 'Ficha no encontrada';
    return;
  }
  $('[data-ficha]').hidden = false;
  pintar(iglesia, datos, await fotos);
}

init();
