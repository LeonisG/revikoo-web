/**
 * MVP «Iglesias de Madrid por dentro»: ficha + recorrido 360° con Pannellum.
 *
 * - La portada y la ficha son HTML estático; este módulo las completa desde
 *   catalogo.js y solo descarga Pannellum y el panorama activo al iniciar el
 *   recorrido (o al abrir un enlace directo con ?vista=...).
 * - Si falla el CDN, WebGL o un panorama, se muestra la foto plana de esa
 *   posición y se puede seguir cambiando de posición.
 */
import { CATALOGO, validarCatalogo } from './catalogo.js';

const PANNELLUM = {
  js: {
    href: 'https://cdn.jsdelivr.net/npm/pannellum@2.5.7/build/pannellum.js',
    sri: 'sha384-ynERiwwVeRMDw4sOcewUSlt3GqiEr7HYphSk4Hh0iDivZBoXpRf7nC6ULoJ9mSxc',
  },
  css: {
    href: 'https://cdn.jsdelivr.net/npm/pannellum@2.5.7/build/pannellum.css',
    sri: 'sha384-r9OnhfpOsYbUcBsiA2HDe+U8gpr4hjc6k0a3ClCY7/U6QYh+MugK4+LiX0fHWFpH',
  },
};
const ESPERA_MOTOR_MS = 12000;
const ESPERA_PANORAMA_MS = 20000;
const VFOV_MAX = 104;

const reducirMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)');
const $ = (sel, raiz = document) => raiz.querySelector(sel);
const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];

/* ------------------------------------------------------------ datos y URL */
const catalogo = validarCatalogo(CATALOGO);
const params = new URLSearchParams(window.location.search);
const iglesia = catalogo.find((i) => i.id === params.get('iglesia')) || catalogo[0];
const posiciones = iglesia.posiciones;
const porId = new Map(posiciones.map((p) => [p.id, p]));
const posicionPedida = porId.get(params.get('vista'));
const abrirDirecto = params.has('vista') || window.location.hash === '#recorrido';
const simularFalloVisor = params.get('visor') === '0'; // prueba de respaldo (ver README)

const estado = {
  actual: (posicionPedida || posiciones[0]).id,
  pendiente: null,
  modo: 'inactivo', // inactivo | cargando | listo | respaldo
  fallo: null, // motor | panorama
  visor: null,
  temporizador: 0,
  ultimaOrientacion: '',
  ultimoCono: '',
};

const ui = {
  escena: $('[data-escena]'),
  pano: $('[data-pano]'),
  previa: $('[data-previa]'),
  previaImg: $('[data-previa-img]'),
  arranque: $('[data-arranque]'),
  respaldo: $('[data-respaldo]'),
  respaldoImg: $('[data-respaldo-img]'),
  respaldoTexto: $('[data-respaldo-texto]'),
  reintentar: $('[data-reintentar]'),
  carga: $('[data-carga]'),
  cargaTexto: $('[data-carga-texto]'),
  chip: $('[data-chip-posicion]'),
  listaPos: $('[data-posiciones]'),
  controles: $('[data-controles]'),
  nombre: $('[data-lateral-nombre]'),
  descripcion: $('[data-lateral-descripcion]'),
  orientacion: $('[data-orientacion]'),
  plano: $('[data-plano]'),
  planoSvg: $('[data-plano-svg]'),
  anuncio: $('[data-anuncio]'),
  principal: $('.visor__principal'),
};

/* ------------------------------------------------------------ utilidades */
function formatearFecha(iso) {
  if (!iso) return '';
  const [a, m, d] = iso.split('-').map(Number);
  return new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })
    .format(new Date(a, (m || 1) - 1, d || 1));
}

function textoCredito(c) {
  if (!c) return '';
  return [c.autor, c.licencia, c.fecha && formatearFecha(c.fecha)].filter(Boolean).join(' · ');
}

function normalizarAngulo(a) {
  return ((((a + 180) % 360) + 360) % 360) - 180;
}

function urlDeVista(id) {
  const url = new URL(window.location.pathname, window.location.origin);
  url.searchParams.set('iglesia', iglesia.id);
  url.searchParams.set('vista', id);
  url.hash = 'recorrido';
  return url.href;
}

function actualizarURL(id) {
  window.history.replaceState(null, '', urlDeVista(id));
}

function anunciar(texto) {
  ui.anuncio.textContent = '';
  window.setTimeout(() => { ui.anuncio.textContent = texto; }, 60);
}

function elemento(etiqueta, clase, texto) {
  const el = document.createElement(etiqueta);
  if (clase) el.className = clase;
  if (texto != null) el.textContent = texto;
  return el;
}

/* ------------------------------------------------------------ ficha y galería */
function pintarFicha() {
  if (!iglesia.esDemo) $$('[data-etiqueta-demo]').forEach((el) => { el.hidden = true; });

  const portadaImg = $('[data-portada-img]');
  if (iglesia.portada?.src && portadaImg.src !== iglesia.portada.src) {
    portadaImg.src = iglesia.portada.src;
    portadaImg.alt = iglesia.portada.alt || '';
    const fuente = portadaImg.parentElement.querySelector('source');
    if (fuente) fuente.srcset = iglesia.portada.srcMovil || iglesia.portada.src;
  }

  const fichaImg = $('[data-ficha-portada]');
  if (iglesia.portada?.srcFicha) fichaImg.src = iglesia.portada.srcFicha;
  fichaImg.alt = iglesia.portada?.alt || '';

  $('[data-ficha-nombre]').textContent = iglesia.nombre;
  $('[data-ficha-modo]').textContent = iglesia.modoRecorrido === 'panorama' ? 'Recorrido 360°' : 'Galería';
  $('[data-ficha-resumen]').textContent = iglesia.resumen || '';

  const ubic = $('[data-ficha-ubicacion]');
  if (iglesia.ubicacion) {
    ubic.textContent = [iglesia.ubicacion.barrio, iglesia.ubicacion.localidad].filter(Boolean).join(', ');
    ubic.hidden = false;
  }

  const lista = $('[data-ficha-lista]');
  const filas = [];
  if (iglesia.modoRecorrido === 'panorama') {
    filas.push(['Recorrido', `${posiciones.length} posiciones: ${posiciones.map((p) => p.nombre).join(', ')}`]);
  }
  filas.push(['Material', iglesia.esDemo
    ? 'Interior recreado en 3D para esta demostración. No corresponde a ninguna iglesia real.'
    : 'Fotografías y panoramas del propio edificio.']);
  if (iglesia.fechaCaptura) {
    filas.push([iglesia.esDemo ? 'Fecha del render' : 'Fecha de captura', formatearFecha(iglesia.fechaCaptura)]);
  }
  const credito = iglesia.portada?.credito || posiciones[0]?.panorama?.credito;
  if (credito) {
    filas.push(['Créditos', [credito.autor, credito.procedencia].filter(Boolean).join('. ')]);
    filas.push(['Licencia o permiso', credito.licencia]);
  }
  for (const dato of iglesia.datosVisita || []) {
    filas.push([dato.campo, dato.valor ?? (dato.porConfirmar ? 'Por confirmar' : '')]);
  }
  for (const [dt, dd] of filas) {
    if (!dd) continue;
    lista.append(elemento('dt', null, dt), elemento('dd', null, dd));
  }

  const fuente = $('[data-ficha-fuente]');
  if (iglesia.fuentePublica?.url) {
    fuente.textContent = 'Fuente pública: ';
    const a = elemento('a', null, iglesia.fuentePublica.texto || iglesia.fuentePublica.url);
    a.href = iglesia.fuentePublica.url;
    a.rel = 'noopener';
    fuente.append(a);
    fuente.hidden = false;
  }

  pintarGaleria();
  pintarCatalogo();
}

function pintarGaleria() {
  const galeria = $('[data-galeria]');
  const fotos = [
    ...posiciones.filter((p) => p.vistaPrevia?.src).map((p) => ({ ...p.vistaPrevia, titulo: p.nombre })),
    ...(iglesia.galeria || []),
  ];
  for (const foto of fotos) {
    const li = elemento('li', 'galeria__item');
    const a = elemento('a', 'galeria__enlace');
    a.href = foto.src;
    const img = elemento('img');
    img.src = foto.src;
    img.alt = foto.alt || '';
    img.loading = 'lazy';
    img.decoding = 'async';
    if (foto.ancho && foto.alto) { img.width = foto.ancho; img.height = foto.alto; }
    const pie = elemento('span', 'galeria__pie');
    pie.append(elemento('strong', null, foto.titulo || ''), elemento('small', null, textoCredito(foto.credito)));
    a.append(img, pie);
    a.addEventListener('click', (ev) => abrirLightbox(ev, foto));
    li.append(a);
    galeria.append(li);
  }
}

function pintarCatalogo() {
  if (catalogo.length < 2) return;
  const lista = $('[data-catalogo-lista]');
  for (const otra of catalogo) {
    if (otra.id === iglesia.id) continue;
    const li = elemento('li', 'catalogo__item');
    const a = elemento('a', 'catalogo__enlace');
    const url = new URL(window.location.pathname, window.location.origin);
    url.searchParams.set('iglesia', otra.id);
    a.href = `${url.pathname}${url.search}`;
    if (otra.portada?.srcFicha) {
      const img = elemento('img');
      img.src = otra.portada.srcFicha;
      img.alt = '';
      img.loading = 'lazy';
      img.width = 960;
      img.height = 600;
      a.append(img);
    }
    a.append(elemento('strong', null, otra.nombre),
      elemento('span', 'insignia', otra.modoRecorrido === 'panorama' ? 'Recorrido 360°' : 'Galería'));
    li.append(a);
    lista.append(li);
  }
  $('[data-catalogo]').hidden = false;
}

function abrirLightbox(ev, foto) {
  const dialogo = $('[data-lightbox]');
  if (typeof dialogo.showModal !== 'function') return;
  ev.preventDefault();
  const img = $('[data-lightbox-img]');
  img.src = foto.src;
  img.alt = foto.alt || '';
  $('[data-lightbox-titulo]').textContent = foto.titulo || '';
  $('[data-lightbox-credito]').textContent = textoCredito(foto.credito);
  dialogo.showModal();
}

/* ------------------------------------------------------------ indicadores */
function pintarPosiciones() {
  for (const pos of posiciones) {
    const li = elemento('li');
    const b = elemento('button', 'posicion', pos.nombre);
    b.type = 'button';
    b.dataset.posicion = pos.id;
    b.addEventListener('click', () => irA(pos.id));
    li.append(b);
    ui.listaPos.append(li);
  }
}

function marcarOcupado(ocupado) {
  ui.escena.toggleAttribute('data-ocupado', ocupado);
  for (const b of $$('button', ui.listaPos)) {
    b.setAttribute('aria-disabled', String(ocupado));
  }
}

function pintarIndicadores(id) {
  const pos = porId.get(id);
  ui.chip.textContent = pos.nombre;
  ui.nombre.textContent = pos.nombre;
  ui.descripcion.textContent = pos.descripcion || '';
  for (const b of $$('button', ui.listaPos)) {
    if (b.dataset.posicion === id) b.setAttribute('aria-current', 'location');
    else b.removeAttribute('aria-current');
  }
  pintarPlano(id);
}

function textoOrientacion(pos, yaw, pitch) {
  if (pitch > 38) return 'Miras hacia la bóveda';
  if (pitch < -42) return 'Miras hacia el suelo';
  const d = normalizarAngulo(yaw - (pos.yawEje ?? 0));
  if (Math.abs(d) <= 50) return 'Miras hacia el altar';
  if (Math.abs(d) >= 130) return 'Miras hacia la entrada';
  return d > 0 ? 'Miras hacia el muro derecho' : 'Miras hacia el muro izquierdo';
}

/* ------------------------------------------------------------ planta */
const SVG = 'http://www.w3.org/2000/svg';

function svg(etiqueta, attrs = {}) {
  const el = document.createElementNS(SVG, etiqueta);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

function prepararPlano() {
  const plano = iglesia.plano;
  if (!plano || !posiciones.every((p) => p.plano)) return;
  const s = ui.planoSvg;
  s.setAttribute('viewBox', '-7.5 -31.5 15 33.2');
  const g = svg('g', { transform: 'scale(1,-1)' });
  g.append(svg('path', { d: plano.contorno, class: 'plano__contorno' }));
  if (plano.presbiterio) {
    const p = plano.presbiterio;
    g.append(svg('rect', { x: p.x, y: p.y, width: p.ancho, height: p.largo, class: 'plano__presbiterio' }));
  }
  for (const b of plano.bloques || []) {
    g.append(svg('rect', { x: b.x, y: b.y, width: b.ancho, height: b.largo, class: 'plano__bancos' }));
  }
  if (plano.altar) {
    const a = plano.altar;
    g.append(svg('rect', { x: a.x, y: a.y, width: a.ancho, height: a.largo, class: 'plano__altar' }));
  }
  g.append(svg('path', { class: 'plano__cono', 'data-cono': '' }));
  for (const pos of posiciones) {
    g.append(svg('circle', { cx: pos.plano.x, cy: pos.plano.y, r: 0.6, class: 'plano__punto', 'data-punto': pos.id }));
  }
  s.append(g);
  ui.plano.hidden = false;
}

function pintarPlano(id) {
  for (const c of $$('[data-punto]', ui.planoSvg)) {
    c.classList.toggle('plano__punto--activo', c.dataset.punto === id);
    c.setAttribute('r', c.dataset.punto === id ? '0.85' : '0.6');
  }
  const pos = porId.get(id);
  pintarCono(pos, pos.yaw, pos.hfov);
}

function pintarCono(pos, yaw, hfov) {
  const cono = $('[data-cono]', ui.planoSvg);
  if (!cono || !pos.plano) return;
  const r = 7;
  const { x, y } = pos.plano;
  const a0 = ((yaw - hfov / 2) * Math.PI) / 180;
  const a1 = ((yaw + hfov / 2) * Math.PI) / 180;
  const d = `M ${x} ${y} L ${(x + r * Math.sin(a0)).toFixed(2)} ${(y + r * Math.cos(a0)).toFixed(2)} `
    + `A ${r} ${r} 0 0 1 ${(x + r * Math.sin(a1)).toFixed(2)} ${(y + r * Math.cos(a1)).toFixed(2)} Z`;
  if (d !== estado.ultimoCono) {
    cono.setAttribute('d', d);
    estado.ultimoCono = d;
  }
}

function seguirOrientacion() {
  if (estado.modo === 'listo' && estado.visor) {
    const pos = porId.get(estado.actual);
    const yaw = estado.visor.getYaw();
    const pitch = estado.visor.getPitch();
    pintarCono(pos, yaw, estado.visor.getHfov());
    const texto = textoOrientacion(pos, yaw, pitch);
    if (texto !== estado.ultimaOrientacion) {
      ui.orientacion.textContent = texto;
      estado.ultimaOrientacion = texto;
    }
  }
  window.requestAnimationFrame(seguirOrientacion);
}

/* ------------------------------------------------------------ motor 360° */
function webglDisponible() {
  try {
    const c = document.createElement('canvas');
    return Boolean(window.WebGLRenderingContext && (c.getContext('webgl') || c.getContext('experimental-webgl')));
  } catch {
    return false;
  }
}

let promesaMotor = null;
function cargarMotor() {
  if (window.pannellum) return Promise.resolve(window.pannellum);
  if (promesaMotor) return promesaMotor;
  promesaMotor = new Promise((resolver, rechazar) => {
    if (simularFalloVisor) {
      window.setTimeout(() => rechazar(new Error('Fallo simulado con ?visor=0')), 400);
      return;
    }
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = PANNELLUM.css.href;
    css.integrity = PANNELLUM.css.sri;
    css.crossOrigin = 'anonymous';
    document.head.append(css);

    const script = document.createElement('script');
    script.src = PANNELLUM.js.href;
    script.integrity = PANNELLUM.js.sri;
    script.crossOrigin = 'anonymous';
    const limite = window.setTimeout(() => rechazar(new Error('Pannellum no respondió a tiempo')), ESPERA_MOTOR_MS);
    script.addEventListener('load', () => {
      window.clearTimeout(limite);
      if (window.pannellum) resolver(window.pannellum);
      else rechazar(new Error('Pannellum no está disponible'));
    });
    script.addEventListener('error', () => {
      window.clearTimeout(limite);
      rechazar(new Error('No se pudo descargar Pannellum'));
    });
    document.head.append(script);
  }).catch((err) => {
    promesaMotor = null;
    throw err;
  });
  return promesaMotor;
}

function hfovAjustado(pos) {
  const { clientWidth: w, clientHeight: h } = ui.pano;
  if (!w || !h) return pos.hfov;
  const aspecto = w / h;
  const limiteVertical = (2 * Math.atan(Math.tan((VFOV_MAX * Math.PI) / 360) * aspecto) * 180) / Math.PI;
  return Math.round(Math.max(60, Math.min(pos.hfov, limiteVertical)));
}

function crearFlecha(div, args) {
  div.classList.add('paso');
  const boton = elemento('button', 'paso__boton');
  boton.type = 'button';
  boton.setAttribute('aria-label', `Ir a ${args.nombre}`);
  const flecha = elemento('span', 'paso__flecha');
  flecha.setAttribute('aria-hidden', 'true');
  flecha.innerHTML = '<svg viewBox="0 0 24 24" focusable="false"><path d="M5 14.5 12 7.5l7 7"/><path d="M5 19.5l7-7 7 7" opacity=".55"/></svg>';
  boton.append(flecha, elemento('span', 'paso__texto', args.nombre));
  div.append(boton);
}

function configuracion(idInicial) {
  const escenas = {};
  for (const pos of posiciones) {
    escenas[pos.id] = {
      type: 'equirectangular',
      panorama: pos.panorama.src,
      yaw: pos.yaw,
      pitch: pos.pitch,
      hfov: hfovAjustado(pos),
      hotSpots: pos.enlaces.map((enlace) => ({
        type: 'info',
        yaw: enlace.yaw,
        pitch: enlace.pitch,
        cssClass: 'paso-base',
        createTooltipFunc: crearFlecha,
        createTooltipArgs: { nombre: porId.get(enlace.destino).nombre },
        clickHandlerFunc: (ev, destino) => { ev.stopPropagation(); irA(destino); },
        clickHandlerArgs: enlace.destino,
      })),
    };
  }
  return {
    default: {
      firstScene: idInicial,
      sceneFadeDuration: reducirMovimiento.matches ? 0 : 450,
      autoLoad: true,
      showControls: false,
      mouseZoom: false, // la rueda del ratón sigue desplazando la página
      keyboardZoom: true,
      draggable: true,
      compass: false,
      minHfov: 50,
      maxHfov: 120,
      friction: 0.2,
      strings: {
        loadButtonLabel: 'Cargar vista 360°',
        loadingLabel: 'Cargando…',
        bylineLabel: '',
        noPanoramaError: 'No se ha indicado ningún panorama.',
        fileAccessError: 'No se ha podido abrir el panorama.',
        malformedURLError: 'La dirección del panorama no es válida.',
        iOS8WebGLError: 'Este dispositivo no puede mostrar la vista 360°.',
        genericWebGLError: 'Tu navegador no puede mostrar la vista 360°.',
        textureSizeError: 'El panorama es demasiado grande para este dispositivo.',
        unknownError: 'Error desconocido.',
      },
    },
    scenes: escenas,
  };
}

function destruirVisor() {
  window.clearTimeout(estado.temporizador);
  if (estado.visor) {
    try { estado.visor.destroy(); } catch { /* ya destruido */ }
  }
  estado.visor = null;
  ui.pano.replaceChildren();
}

function mostrarCarga(pos) {
  ui.cargaTexto.textContent = `Cargando ${pos.nombre.toLowerCase()}…`;
  ui.carga.hidden = false;
}

function vigilarCarga() {
  window.clearTimeout(estado.temporizador);
  estado.temporizador = window.setTimeout(() => {
    alFallarPanorama('La vista 360° tarda demasiado en cargar. Te mostramos una foto de esta posición.');
  }, ESPERA_PANORAMA_MS);
}

async function arrancarVisor(id) {
  const pos = porId.get(id);
  estado.modo = 'cargando';
  estado.pendiente = id;
  estado.fallo = null;
  ui.arranque.hidden = true;
  ui.respaldo.hidden = true;
  ui.previa.hidden = false;
  ponerPrevia(pos);
  pintarIndicadores(id);
  marcarOcupado(true);
  mostrarCarga(pos);
  activarControles(false);

  if (!webglDisponible()) {
    mostrarRespaldo(id, 'Tu navegador no puede mostrar la vista 360°. Te mostramos una foto de cada posición.', 'motor');
    return;
  }
  try {
    await cargarMotor();
  } catch (err) {
    console.warn('[iglesias]', err.message);
    mostrarRespaldo(id, 'No se ha podido cargar el visor 360°. Te mostramos una foto de cada posición.', 'motor');
    return;
  }
  destruirVisor();
  vigilarCarga();
  try {
    estado.visor = window.pannellum.viewer(ui.pano, configuracion(id));
  } catch (err) {
    console.warn('[iglesias]', err);
    mostrarRespaldo(id, 'No se ha podido iniciar la vista 360°. Te mostramos una foto de esta posición.', 'motor');
    return;
  }
  estado.visor.on('load', alCargar);
  estado.visor.on('error', (msg) => {
    console.warn('[iglesias] Pannellum:', msg);
    alFallarPanorama();
  });
}

function alCargar() {
  window.clearTimeout(estado.temporizador);
  const id = estado.visor.getScene();
  estado.actual = id;
  estado.pendiente = null;
  estado.modo = 'listo';
  estado.ultimaOrientacion = '';
  ui.carga.hidden = true;
  ui.previa.hidden = true;
  ui.respaldo.hidden = true;
  marcarOcupado(false);
  activarControles(true);
  pintarIndicadores(id);
  actualizarURL(id);
  anunciar(`Estás en ${porId.get(id).nombre}`);
  precargarVecinos(id);
}

function alFallarPanorama(texto) {
  const id = estado.pendiente || estado.actual;
  destruirVisor();
  mostrarRespaldo(id, texto || 'No se ha podido cargar la vista 360° de esta posición. Te mostramos una foto.', 'panorama');
}

function mostrarRespaldo(id, texto, motivo) {
  window.clearTimeout(estado.temporizador);
  const pos = porId.get(id);
  estado.modo = 'respaldo';
  estado.fallo = motivo;
  estado.actual = id;
  estado.pendiente = null;
  ui.arranque.hidden = true;
  ui.previa.hidden = true;
  ui.carga.hidden = true;
  ui.respaldoImg.src = pos.vistaPrevia.src;
  ui.respaldoImg.alt = pos.vistaPrevia.alt || '';
  ui.respaldoTexto.textContent = texto;
  ui.reintentar.hidden = motivo === 'motor' && !webglDisponible();
  ui.respaldo.hidden = false;
  ui.orientacion.textContent = '';
  marcarOcupado(false);
  activarControles(false);
  pintarIndicadores(id);
  actualizarURL(id);
  anunciar(`Estás en ${pos.nombre}. Se muestra una foto de esta posición.`);
}

function ponerPrevia(pos) {
  if (!pos.vistaPrevia?.src) return;
  if (ui.previaImg.getAttribute('src') !== pos.vistaPrevia.src) {
    ui.previaImg.src = pos.vistaPrevia.src;
  }
}

/**
 * Orientación al llegar: se conserva el rumbo respecto al eje de la nave
 * (yawEje de cada panorama), así que si miras al altar sigues mirándolo y si
 * sigues una flecha llegas mirando en el sentido de la marcha.
 * enlaces[].yawLlegada fija la llegada a mano si los panoramas no comparten eje.
 */
function yawDeLlegada(origen, destino) {
  const o = porId.get(origen);
  const d = porId.get(destino);
  const enlace = o.enlaces.find((e) => e.destino === destino);
  if (enlace?.yawLlegada != null) return enlace.yawLlegada;
  if (estado.visor && o.yawEje != null && d.yawEje != null) {
    return normalizarAngulo(estado.visor.getYaw() - o.yawEje + d.yawEje);
  }
  return d.yaw;
}

function irA(id) {
  if (!porId.has(id)) return;
  if (estado.modo === 'cargando') return; // evita desincronizar vista e indicador
  if (estado.modo === 'inactivo') {
    estado.actual = id;
    iniciarRecorrido({ desplazar: false });
    return;
  }
  if (estado.modo === 'respaldo') {
    if (estado.fallo === 'panorama') {
      arrancarVisor(id);
    } else {
      mostrarRespaldo(id, ui.respaldoTexto.textContent, estado.fallo);
    }
    return;
  }
  if (id === estado.actual) return;
  const pos = porId.get(id);
  const yaw = yawDeLlegada(estado.actual, id);
  estado.modo = 'cargando';
  estado.pendiente = id;
  marcarOcupado(true);
  mostrarCarga(pos);
  vigilarCarga();
  try {
    estado.visor.loadScene(id, pos.pitch, yaw, hfovAjustado(pos));
  } catch (err) {
    console.warn('[iglesias]', err);
    alFallarPanorama();
  }
}

function precargarVecinos(id) {
  if (navigator.connection?.saveData) return;
  window.setTimeout(() => {
    if (estado.modo !== 'listo') return;
    for (const e of porId.get(id).enlaces) {
      const src = porId.get(e.destino).panorama.src;
      if (!precargados.has(src)) {
        precargados.add(src);
        fetch(src, { priority: 'low' }).catch(() => precargados.delete(src));
      }
    }
  }, 1500);
}
const precargados = new Set();

/* ------------------------------------------------------------ controles */
function activarControles(activos) {
  for (const b of $$('[data-accion]', ui.controles)) {
    if (b.dataset.accion === 'pantalla') continue;
    b.disabled = !activos;
  }
}

const pantallaCompleta = {
  soportada: Boolean(document.fullscreenEnabled || document.webkitFullscreenEnabled),
  activa: () => document.fullscreenElement || document.webkitFullscreenElement,
  entrar: (el) => (el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen?.()),
  salir: () => (document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen?.()),
};

function prepararControles() {
  const animar = () => (reducirMovimiento.matches ? false : 400);
  ui.controles.addEventListener('click', (ev) => {
    const boton = ev.target.closest('[data-accion]');
    if (!boton || boton.disabled) return;
    const v = estado.visor;
    switch (boton.dataset.accion) {
      case 'ampliar':
        if (v) v.setHfov(Math.max(50, v.getHfov() - 15), animar());
        break;
      case 'alejar':
        if (v) v.setHfov(Math.min(120, v.getHfov() + 15), animar());
        break;
      case 'restablecer': {
        const pos = porId.get(estado.actual);
        if (v) v.lookAt(pos.pitch, pos.yaw, hfovAjustado(pos), animar());
        break;
      }
      case 'pantalla':
        if (pantallaCompleta.activa()) pantallaCompleta.salir();
        else Promise.resolve(pantallaCompleta.entrar(ui.principal)).catch(() => {});
        break;
      default:
    }
  });

  const botonPantalla = $('[data-accion="pantalla"]', ui.controles);
  if (pantallaCompleta.soportada) {
    botonPantalla.hidden = false;
    const alCambiar = () => {
      const activa = Boolean(pantallaCompleta.activa());
      $('[data-pantalla-texto]').textContent = activa ? 'Salir de pantalla completa' : 'Pantalla completa';
      botonPantalla.setAttribute('aria-pressed', String(activa));
      window.setTimeout(() => estado.visor?.resize?.(), 50);
    };
    document.addEventListener('fullscreenchange', alCambiar);
    document.addEventListener('webkitfullscreenchange', alCambiar);
  }
  activarControles(false);

  ui.reintentar.addEventListener('click', () => {
    promesaMotor = null;
    arrancarVisor(estado.actual);
  });
}

/* ------------------------------------------------------------ compartir */
function prepararCompartir() {
  const boton = $('[data-compartir]');
  const aviso = $('[data-compartir-estado]');
  const campo = $('[data-compartir-campo]');
  const input = $('[data-compartir-input]');
  let limpiar = 0;
  boton.addEventListener('click', async () => {
    const url = urlDeVista(estado.actual);
    window.clearTimeout(limpiar);
    try {
      if (!navigator.clipboard?.writeText) throw new Error('sin portapapeles');
      await navigator.clipboard.writeText(url);
      campo.hidden = true;
      aviso.textContent = `Enlace copiado: vista «${porId.get(estado.actual).nombre}».`;
      limpiar = window.setTimeout(() => { aviso.textContent = ''; }, 5000);
    } catch {
      input.value = url;
      campo.hidden = false;
      input.focus();
      input.select();
      let copiado = false;
      try { copiado = document.execCommand('copy'); } catch { /* sin soporte */ }
      aviso.textContent = copiado
        ? `Enlace copiado: vista «${porId.get(estado.actual).nombre}».`
        : 'No se ha podido copiar automáticamente. Selecciona el enlace y cópialo.';
    }
  });
  input.addEventListener('focus', () => input.select());
}

/* ------------------------------------------------------------ arranque */
function iniciarRecorrido({ desplazar = true } = {}) {
  const seccion = $('#recorrido');
  if (desplazar) {
    seccion.scrollIntoView({ behavior: reducirMovimiento.matches ? 'auto' : 'smooth', block: 'start' });
  }
  if (iglesia.modoRecorrido !== 'panorama') return;
  if (estado.modo === 'inactivo') arrancarVisor(estado.actual);
}

function prepararInicio() {
  for (const disparador of $$('[data-iniciar]')) {
    disparador.addEventListener('click', (ev) => {
      ev.preventDefault();
      if (window.location.hash !== '#recorrido') {
        window.history.pushState(null, '', `${window.location.pathname}${window.location.search}#recorrido`);
      }
      iniciarRecorrido();
      $('#recorrido').focus({ preventScroll: true });
    });
  }
  $('[data-iniciar-visor]').addEventListener('click', () => iniciarRecorrido({ desplazar: false }));
}

function modoGaleria() {
  $('[data-visor]').hidden = true;
  $('[data-recorrido-entradilla]').textContent = 'Esta ficha tiene galería de fotos. El recorrido 360° está pendiente de las capturas.';
  for (const el of $$('[data-iniciar]')) {
    el.href = '#ficha';
    if (el.classList.contains('boton')) el.textContent = 'Ver fotos';
  }
}

function init() {
  pintarFicha();
  if (iglesia.modoRecorrido !== 'panorama') {
    modoGaleria();
    return;
  }
  pintarPosiciones();
  prepararPlano();
  pintarIndicadores(estado.actual);
  ponerPrevia(porId.get(estado.actual));
  ui.previaImg.alt = '';
  prepararControles();
  prepararCompartir();
  prepararInicio();
  window.requestAnimationFrame(seguirOrientacion);

  if (abrirDirecto) {
    if (!posicionPedida && params.has('vista')) {
      console.info('[iglesias] Posición no válida, se abre la entrada');
    }
    iniciarRecorrido({ desplazar: false });
    // Sin #recorrido en la URL el navegador no se desplaza solo.
    if (window.location.hash !== '#recorrido') {
      window.requestAnimationFrame(() => $('#recorrido').scrollIntoView({ block: 'start' }));
    }
  }
}

init();
