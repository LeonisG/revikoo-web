/**
 * Mapa y listado de iglesias de la Comunidad de Madrid.
 * Datos propios (directorio.json, de OpenStreetMap) sobre un mapa Leaflet.
 * Si el mapa no carga, el listado y las fichas siguen funcionando.
 */
import {
  COLORES, FILTROS_CONFESION, TESELAS,
  cargarDirectorio, cargarLeaflet, distancia, formatearFecha, lugar, normalizar, numero,
  urlFicha, urlGoogleMaps,
} from './directorio.js';

const $ = (sel, raiz = document) => raiz.querySelector(sel);
const PASO_LISTA = 40;
const CENTRO_INICIAL = { lat: 40.47, lon: -3.72 };
const reducirMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)');

const ui = {
  buscar: $('[data-buscar]'),
  confesion: $('[data-confesion]'),
  municipio: $('[data-municipio]'),
  recuento: $('[data-recuento]'),
  resultados: $('[data-resultados]'),
  mas: $('[data-mas]'),
  mapa: $('[data-mapa]'),
  aviso: $('[data-mapa-aviso]'),
  fuente: $('[data-fuente]'),
};

const params = new URLSearchParams(window.location.search);
const estado = {
  todas: [],
  filtradas: [],
  visibles: PASO_LISTA,
  seleccion: params.get('sel'),
  mapa: null,
  capa: null,
  marcadores: new Map(),
  resaltado: null,
};

function elemento(etiqueta, clase, texto) {
  const el = document.createElement(etiqueta);
  if (clase) el.className = clase;
  if (texto != null) el.textContent = texto;
  return el;
}

/* ------------------------------------------------------------ filtros */
function prepararFiltros(datos) {
  for (const [valor, f] of Object.entries(FILTROS_CONFESION)) {
    ui.confesion.append(new Option(f.texto, valor));
  }
  const conf = params.get('conf');
  ui.confesion.value = FILTROS_CONFESION[conf] ? conf : 'catolica-sin-indicar';

  const porMunicipio = new Map();
  for (const i of datos.iglesias) {
    if (i.municipio) porMunicipio.set(i.municipio, (porMunicipio.get(i.municipio) || 0) + 1);
  }
  const municipios = [...porMunicipio].sort((a, b) => a[0].localeCompare(b[0], 'es'));
  for (const [m, n] of municipios) ui.municipio.append(new Option(`${m} (${n})`, m));
  if (porMunicipio.has(params.get('m'))) ui.municipio.value = params.get('m');
  ui.buscar.value = params.get('q') || '';

  let espera = 0;
  ui.buscar.addEventListener('input', () => {
    window.clearTimeout(espera);
    espera = window.setTimeout(() => aplicar({ encuadrar: true }), 180);
  });
  ui.confesion.addEventListener('change', () => aplicar({ encuadrar: false }));
  ui.municipio.addEventListener('change', () => aplicar({ encuadrar: true }));
  $('[data-filtros]').addEventListener('submit', (ev) => {
    ev.preventDefault();
    aplicar({ encuadrar: true });
    $('#resultados').focus();
  });
  ui.mas.addEventListener('click', () => {
    estado.visibles += PASO_LISTA;
    pintarLista();
  });
}

function filtrar() {
  const q = normalizar(ui.buscar.value.trim());
  const terminos = q ? q.split(/\s+/) : [];
  const conf = FILTROS_CONFESION[ui.confesion.value];
  const m = ui.municipio.value;
  return estado.todas.filter((i) => conf.incluye(i)
    && (!m || i.municipio === m)
    && terminos.every((t) => i.busqueda.includes(t)));
}

function guardarURL() {
  const url = new URL(window.location.href);
  const fijar = (k, v) => (v ? url.searchParams.set(k, v) : url.searchParams.delete(k));
  fijar('q', ui.buscar.value.trim());
  fijar('conf', ui.confesion.value === 'catolica-sin-indicar' ? '' : ui.confesion.value);
  fijar('m', ui.municipio.value);
  fijar('sel', estado.seleccion);
  window.history.replaceState(null, '', url);
}

function aplicar({ encuadrar }) {
  estado.filtradas = filtrar();
  estado.visibles = PASO_LISTA;
  ordenar();
  pintarLista();
  pintarMarcadores();
  guardarURL();
  const hayFiltro = ui.buscar.value.trim() || ui.municipio.value;
  if (encuadrar && estado.mapa && estado.filtradas.length) {
    if (hayFiltro) encuadrarEn(estado.filtradas);
    else estado.mapa.setView([CENTRO_INICIAL.lat, CENTRO_INICIAL.lon], 9);
  }
}

function ordenar() {
  if (estado.mapa) {
    const c = estado.mapa.getCenter();
    const centro = { lat: c.lat, lon: c.lng };
    for (const i of estado.filtradas) i.dist = distancia(centro, i);
    estado.filtradas.sort((a, b) => a.dist - b.dist);
  } else {
    estado.filtradas.sort((a, b) => (a.municipio || '').localeCompare(b.municipio || '', 'es')
      || a.nombre.localeCompare(b.nombre, 'es'));
  }
}

/* ------------------------------------------------------------ listado */
function pintarLista() {
  const total = estado.filtradas.length;
  const m = ui.municipio.value;
  let texto = `${numero(total)} ${total === 1 ? 'iglesia' : 'iglesias'}${m ? ` en ${m}` : ''}`;
  if (total && estado.mapa) texto += ' · las más cercanas al centro del mapa primero';
  if (!total) texto = 'No hay iglesias con esos filtros. Prueba con otro nombre o municipio.';
  ui.recuento.textContent = texto;

  const fragmento = document.createDocumentFragment();
  for (const i of estado.filtradas.slice(0, estado.visibles)) {
    const li = elemento('li', 'resultado');
    li.dataset.id = i.id;
    if (i.id === estado.seleccion) li.classList.add('resultado--activo');

    const a = elemento('a', 'resultado__enlace');
    a.href = urlFicha(i);
    const punto = elemento('span', `resultado__punto resultado__punto--${i.confesion}`);
    punto.setAttribute('aria-hidden', 'true');
    const textoEl = elemento('span', 'resultado__texto');
    textoEl.append(elemento('strong', null, i.nombre), elemento('span', null, `${i.tipo} · ${lugar(i)}`));
    a.append(punto, textoEl);

    const ver = elemento('button', 'resultado__ver');
    ver.type = 'button';
    ver.setAttribute('aria-label', `Ver ${i.nombre} en el mapa`);
    ver.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/></svg>';
    ver.disabled = !estado.mapa;
    ver.addEventListener('click', () => seleccionar(i.id, { centrar: true, abrir: true, mostrarMapa: true }));

    li.append(a, ver);
    li.addEventListener('pointerenter', () => resaltar(i.id));
    li.addEventListener('pointerleave', () => resaltar(null));
    li.addEventListener('focusin', () => resaltar(i.id));
    li.addEventListener('focusout', () => resaltar(null));
    fragmento.append(li);
  }
  ui.resultados.replaceChildren(fragmento);
  ui.mas.hidden = total <= estado.visibles;
  ui.mas.textContent = `Mostrar más (${numero(total - estado.visibles)} restantes)`;
}

/* ------------------------------------------------------------ mapa */
function estilo(i, activo = false) {
  return {
    radius: activo ? 9 : 5.5,
    color: '#F5F1E8',
    weight: activo ? 2.5 : 1.5,
    fillColor: COLORES[i.confesion],
    fillOpacity: 0.92,
  };
}

function contenidoPopup(i) {
  const caja = elemento('div', 'popup');
  caja.append(
    elemento('strong', 'popup__nombre', i.nombre),
    elemento('span', 'popup__meta', `${i.tipo} · ${i.confesionTexto}`),
    elemento('span', 'popup__meta', lugar(i)),
  );
  const acciones = elemento('span', 'popup__acciones');
  const ficha = elemento('a', 'popup__ficha', 'Ver ficha');
  ficha.href = urlFicha(i);
  const gm = elemento('a', 'popup__externo', 'Google Maps');
  gm.href = urlGoogleMaps(i);
  gm.target = '_blank';
  gm.rel = 'noopener';
  acciones.append(ficha, gm);
  caja.append(acciones);
  return caja;
}

async function prepararMapa() {
  let L;
  try {
    L = await cargarLeaflet();
  } catch (err) {
    console.warn('[iglesias]', err.message);
    ui.aviso.textContent = 'No se ha podido cargar el mapa. El listado y las fichas siguen disponibles.';
    ui.aviso.hidden = false;
    return;
  }
  const mapa = L.map(ui.mapa, {
    center: [CENTRO_INICIAL.lat, CENTRO_INICIAL.lon],
    zoom: 9,
    minZoom: 8,
    maxZoom: 19,
    preferCanvas: true,
    zoomControl: true,
    zoomAnimation: !reducirMovimiento.matches,
    maxBounds: [[39.6, -4.9], [41.4, -2.7]],
  });
  mapa.zoomControl.setPosition('topright');
  mapa.attributionControl.setPrefix(false);
  L.tileLayer(TESELAS.url, { attribution: TESELAS.atribucion, maxZoom: 19, className: 'mapa__teselas' }).addTo(mapa);
  estado.mapa = mapa;
  estado.capa = L.layerGroup().addTo(mapa);
  const lienzo = L.canvas({ padding: 0.3, tolerance: 6 });

  for (const i of estado.todas) {
    const m = L.circleMarker([i.lat, i.lon], { ...estilo(i), renderer: lienzo });
    m.bindPopup(() => contenidoPopup(i), { maxWidth: 260, autoPanPadding: [24, 24] });
    m.bindTooltip(i.nombre, { direction: 'top', offset: [0, -6] });
    m.on('click', () => seleccionar(i.id, { centrar: false, abrir: false }));
    m.on('popupclose', () => {
      if (estado.seleccion !== i.id) return;
      estado.seleccion = null;
      marcarActivo(i.id);
      guardarURL();
    });
    estado.marcadores.set(i.id, m);
  }

  let espera = 0;
  mapa.on('moveend', () => {
    window.clearTimeout(espera);
    espera = window.setTimeout(() => {
      ordenar();
      pintarLista();
    }, 120);
  });

  pintarMarcadores();
  const elegida = estado.todas.find((i) => i.id === estado.seleccion);
  if (elegida) {
    seleccionar(elegida.id, { centrar: true, abrir: true, zoom: 16 });
  } else if (ui.buscar.value.trim() || ui.municipio.value) {
    encuadrarEn(estado.filtradas);
  }
  ordenar();
  pintarLista();
}

function pintarMarcadores() {
  if (!estado.capa) return;
  estado.capa.clearLayers();
  for (const i of estado.filtradas) estado.capa.addLayer(estado.marcadores.get(i.id));
  $('[data-leyenda-otra]').hidden = !estado.filtradas.some((i) => i.confesion === 'otra');
}

function encuadrarEn(lista) {
  if (!estado.mapa || !lista.length) return;
  const L = window.L;
  const limites = L.latLngBounds(lista.map((i) => [i.lat, i.lon]));
  estado.mapa.fitBounds(limites, { padding: [40, 40], maxZoom: 16, animate: !reducirMovimiento.matches });
}

function resaltar(id) {
  if (estado.resaltado && estado.resaltado !== estado.seleccion) {
    const prev = estado.todas.find((i) => i.id === estado.resaltado);
    estado.marcadores.get(estado.resaltado)?.setStyle(estilo(prev));
  }
  estado.resaltado = id;
  if (id) {
    const i = estado.todas.find((x) => x.id === id);
    const m = estado.marcadores.get(id);
    m?.setStyle(estilo(i, true));
    m?.bringToFront();
  }
}

function marcarActivo(anterior) {
  for (const li of ui.resultados.children) {
    li.classList.toggle('resultado--activo', li.dataset.id === estado.seleccion);
  }
  for (const id of [anterior, estado.seleccion]) {
    const i = id && estado.todas.find((x) => x.id === id);
    if (i && id !== estado.resaltado) estado.marcadores.get(id)?.setStyle(estilo(i, id === estado.seleccion));
  }
}

function seleccionar(id, { centrar, abrir, zoom, mostrarMapa } = {}) {
  const i = estado.todas.find((x) => x.id === id);
  const m = estado.marcadores.get(id);
  if (!i || !m || !estado.mapa) return;
  const anterior = estado.seleccion;
  estado.seleccion = id;
  if (!estado.capa.hasLayer(m)) estado.capa.addLayer(m);
  if (centrar) {
    estado.mapa.setView([i.lat, i.lon], Math.max(estado.mapa.getZoom(), zoom || 15), { animate: !reducirMovimiento.matches });
  }
  if (abrir) m.openPopup();
  m.bringToFront();
  marcarActivo(anterior);
  guardarURL();
  if (mostrarMapa && window.matchMedia('(max-width: 899px)').matches) {
    ui.mapa.scrollIntoView({ behavior: reducirMovimiento.matches ? 'auto' : 'smooth', block: 'center' });
  }
}

/* ------------------------------------------------------------ inicio */
async function init() {
  let datos;
  try {
    datos = await cargarDirectorio();
  } catch (err) {
    console.error('[iglesias]', err);
    ui.recuento.textContent = 'No se ha podido cargar el listado de iglesias. Vuelve a intentarlo más tarde.';
    return;
  }
  estado.todas = datos.iglesias;
  ui.fuente.innerHTML = '';
  ui.fuente.append(
    `${numero(datos.total)} lugares de culto cristianos. Datos de `,
    Object.assign(elemento('a', null, 'OpenStreetMap'), { href: datos.licenciaUrl, rel: 'noopener' }),
    ` (${datos.licencia}) a ${formatearFecha(datos.fecha)}, sin verificar uno a uno.`,
  );
  prepararFiltros(datos);
  aplicar({ encuadrar: false });
  prepararMapa();
}

init();
