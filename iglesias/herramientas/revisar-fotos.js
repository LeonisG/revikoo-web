/**
 * Revisión manual de fotos candidatas (uso interno).
 * Lee fotos-candidatas.json, guarda las decisiones en localStorage y exporta
 * fotos-aprobadas.json para `fotos_commons.py aprobar`.
 */
const CLAVE = 'iglesias-revisar-fotos-v1';
const POR_PAGINA = 15;
const $ = (s, r = document) => r.querySelector(s);

const estado = Object.assign({ aprobadas: {}, revisadas: [] }, JSON.parse(localStorage.getItem(CLAVE) || '{}'));
const revisadas = new Set(estado.revisadas);
let iglesias = [];
let visibles = POR_PAGINA;

function guardar() {
  estado.revisadas = [...revisadas];
  localStorage.setItem(CLAVE, JSON.stringify(estado));
  pintarEstado();
}

function el(tag, clase, texto) {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto != null) e.textContent = texto;
  return e;
}

function enlace(texto, href) {
  const a = el('a', null, texto);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener';
  return a;
}

function filtradas() {
  const soloNombre = $('[data-solo-nombre]').checked;
  const verRevisadas = $('[data-ver-revisadas]').checked;
  return iglesias.filter((i) => i.candidatas.length
    && (verRevisadas || !revisadas.has(i.id))
    && (!soloNombre || i.candidatas.some((c) => c.coincideNombre)));
}

function pintarEstado() {
  const con = iglesias.filter((i) => i.candidatas.length);
  const hechas = con.filter((i) => revisadas.has(i.id)).length;
  const fotos = Object.values(estado.aprobadas).reduce((n, a) => n + Object.keys(a).length, 0);
  $('[data-estado]').textContent = `${hechas} de ${con.length} iglesias revisadas · ${fotos} fotos aprobadas · ${iglesias.length - con.length} sin candidatas`;
}

function tarjeta(i) {
  const li = el('li', 'revision__iglesia');
  li.dataset.id = i.id;
  if (revisadas.has(i.id)) li.classList.add('es-revisada');

  const cab = el('div', 'revision__cab');
  const titulo = el('h2', null, i.nombre);
  const datos = el('p', 'revision__datos', `${i.tipo} · ${i.lugar} · falta ${i.falta.join(' e ')} · `);
  datos.append(
    enlace('ficha', `../ficha/?id=${encodeURIComponent(i.id)}`), ' · ',
    enlace('Google Maps', `https://www.google.com/maps/search/?api=1&query=${i.lat}%2C${i.lon}`), ' · ',
    enlace('Street View', `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${i.lat}%2C${i.lon}`),
  );
  const ninguna = el('button', 'boton boton--secundario revision__ninguna', revisadas.has(i.id) && !estado.aprobadas[i.id] ? 'Revisada · ninguna' : 'Ninguna sirve');
  ninguna.type = 'button';
  ninguna.addEventListener('click', () => {
    delete estado.aprobadas[i.id];
    revisadas.add(i.id);
    guardar();
    li.replaceWith(tarjeta(i));
  });
  cab.append(el('div', null), ninguna);
  cab.firstChild.append(titulo, datos);
  li.append(cab);

  const rejilla = el('ul', 'revision__fotos');
  for (const c of i.candidatas) {
    const item = el('li', 'candidata');
    const elegida = Object.entries(estado.aprobadas[i.id] || {}).find(([, t]) => t === c.titulo)?.[0];
    if (elegida) item.classList.add('es-elegida');
    const img = el('img');
    img.src = c.miniatura;
    img.alt = c.titulo.replace(/^File:/, '');
    img.loading = 'lazy';
    img.decoding = 'async';
    const marco = enlace('', c.pagina);
    marco.className = 'candidata__marco';
    marco.append(img);
    const pie = el('p', 'candidata__pie');
    pie.append(
      el('span', 'candidata__titulo', c.titulo.replace(/^File:/, '')),
      el('span', null, [
        c.distancia != null ? `${c.distancia} m` : 'de su categoría',
        c.coincideNombre ? 'nombre coincide' : null,
        `${c.ancho}×${c.alto}`,
        c.licencia,
      ].filter(Boolean).join(' · ')),
    );
    const botones = el('div', 'candidata__botones');
    for (const uso of i.falta) {
      const b = el('button', 'candidata__boton', uso === 'exterior' ? 'Exterior' : 'Interior');
      b.type = 'button';
      b.setAttribute('aria-pressed', String(elegida === uso));
      if (c.sugerido === uso) b.classList.add('es-sugerido');
      b.addEventListener('click', () => {
        const a = (estado.aprobadas[i.id] ||= {});
        if (a[uso] === c.titulo) delete a[uso];
        else a[uso] = c.titulo;
        if (!Object.keys(a).length) delete estado.aprobadas[i.id];
        revisadas.add(i.id);
        guardar();
        li.replaceWith(tarjeta(i));
      });
      botones.append(b);
    }
    item.append(marco, pie, botones);
    rejilla.append(item);
  }
  li.append(rejilla);
  return li;
}

function pintarLista() {
  const lista = $('[data-lista]');
  const todas = filtradas();
  lista.replaceChildren(...todas.slice(0, visibles).map(tarjeta));
  $('[data-mas]').hidden = todas.length <= visibles;
  pintarEstado();
}

function exportar() {
  const aprobadas = Object.entries(estado.aprobadas)
    .flatMap(([id, usos]) => Object.entries(usos).map(([uso, titulo]) => ({ id, uso, titulo })));
  const blob = new Blob([JSON.stringify({ aprobadas, revisadas: [...revisadas] }, null, 1)], { type: 'application/json' });
  const a = el('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'fotos-aprobadas.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function init() {
  try {
    const r = await fetch('./fotos-candidatas.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(r.status);
    iglesias = (await r.json()).iglesias;
  } catch {
    $('[data-estado]').textContent = 'No hay fotos-candidatas.json. Ejecuta primero el paso «candidatas» del script.';
    return;
  }
  $('[data-solo-nombre]').addEventListener('change', () => { visibles = POR_PAGINA; pintarLista(); });
  $('[data-ver-revisadas]').addEventListener('change', () => { visibles = POR_PAGINA; pintarLista(); });
  $('[data-mas]').addEventListener('click', () => { visibles += POR_PAGINA; pintarLista(); });
  $('[data-exportar]').addEventListener('click', exportar);
  pintarLista();
}

init();
