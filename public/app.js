// HealEat: app pública (mapa, lista y ficha).
import { DIETAS, NIVELES, esc } from './dietas.js';

const $ = id => document.getElementById(id);
const CENTRO = [-58.4370, -34.6037]; // CABA
const ESTILO_MAPA = 'https://tiles.openfreemap.org/styles/positron';
const VERDE = '#0F5C3F', AMBAR = '#B85C00';
const compu = matchMedia('(min-width: 900px)');

const estado = {
  locales: [],
  porId: new Map(),
  dieta: guardado('dieta', 'celiaco'),
  nivel: guardado('nivel', 'todos'),
  busqueda: '',
  favoritos: new Set(leerFavoritos()),
  soloFavoritos: false,
  ubicacion: null,      // { lat, lng } cuando se pide ordenar por cercanía
  porCercania: false,
};
if (!DIETAS.some(d => d.clave === estado.dieta)) estado.dieta = 'celiaco';

// ---------------- datos ----------------

async function cargar() {
  const res = await fetch('/api/locales');
  if (!res.ok) throw new Error('No se pudieron cargar los locales');
  estado.locales = await res.json();
  for (const l of estado.locales) l.texto = normalizar(`${l.nombre} ${l.barrio} ${l.direccion} ${l.descripcion}`);
  estado.porId = new Map(estado.locales.map(l => [l.id, l]));
}

function normalizar(s) {
  return String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function filtrados() {
  const palabras = normalizar(estado.busqueda).split(/\s+/).filter(Boolean);
  return estado.locales.filter(l => {
    if (estado.soloFavoritos) {
      if (!estado.favoritos.has(l.id)) return false;
    } else {
      const v = l[estado.dieta];
      if (!v || (estado.nivel !== 'todos' && v !== estado.nivel)) return false;
    }
    return palabras.every(p => l.texto.includes(p));
  });
}

// Dietas del local en orden fijo, con la elegida primero.
function dietasDe(l) {
  return DIETAS.filter(d => l[d.clave])
    .sort((a, b) => (b.clave === estado.dieta) - (a.clave === estado.dieta));
}

// Tipo de local, deducido del comienzo de la descripción.
const TIPOS = [
  [/helad/, 'Heladería', 'mdi-ice-cream', 't-helado'],
  [/cafe/, 'Cafetería', 'mdi-coffee', 't-cafe'],
  [/panader|bakery|pasteler|reposter|confiter|churrer|tortas/, 'Panadería y pastelería', 'mdi-bread-slice', 't-pan'],
  [/pizz/, 'Pizzería', 'mdi-pizza', 't-bar'],
  [/hamburg|burger/, 'Hamburguesería', 'mdi-hamburger', 't-bar'],
  [/parrilla|steakhouse/, 'Parrilla', 'mdi-grill', 't-bar'],
  [/\bbar\b|cervecer/, 'Bar', 'mdi-glass-mug-variant', 't-bar'],
  [/almacen|dietetica|supermercado|tienda/, 'Almacén', 'mdi-storefront-outline', 't-almacen'],
];
function tipoDe(l) {
  const t = normalizar(l.descripcion).split(/[.;]/)[0];
  const x = TIPOS.find(([re]) => re.test(t));
  return x ? { nombre: x[1], icono: x[2], clase: x[3] } : { nombre: 'Restaurante', icono: 'mdi-silverware-fork-knife', clase: '' };
}

// "Restaurante. Cocina mixta…" -> "Cocina mixta…" (el tipo ya se muestra aparte)
function descripcionCorta(l) {
  return String(l.descripcion || '').replace(/^(Restaurante|Cafetería|Panadería|Pastelería|Bar|Heladería|Pizzería|Parrilla|Almacén|Tienda)( \/ [^.]+)?\.\s+/, '');
}

function sello(d, nivel) {
  return nivel === '100'
    ? `<span class="sello cien"><i class="mdi mdi-check-bold"></i>100% ${esc(d.apto)}</span>`
    : '<span class="sello opc">Con opciones</span>';
}

const decimal = n => Number(n).toFixed(1).replace('.', ',');
const cuantas = n => `${Number(n).toLocaleString('es-AR')} ${n === 1 ? 'reseña' : 'reseñas'}`;
function estrellas(n) {
  const r = Math.round(n * 2) / 2;
  return `<span class="estrellas" role="img" aria-label="${decimal(n)} de 5 estrellas">${[1, 2, 3, 4, 5].map(i =>
    `<i class="mdi ${r >= i ? 'mdi-star' : r >= i - 0.5 ? 'mdi-star-half-full' : 'mdi-star-outline'}"></i>`).join('')}</span>`;
}

const ALERTAS = { cierre: 'Puede estar cerrado', dato: 'Confirmá antes de ir' };

// ---------------- favoritos (quedan en este dispositivo) ----------------

function leerFavoritos() {
  try { const f = JSON.parse(localStorage.getItem('he.favoritos')); return Array.isArray(f) ? f : []; } catch { return []; }
}

function corazon(l) {
  const si = estado.favoritos.has(l.id);
  return `<button class="icono-btn corazon" data-fav="${esc(l.id)}" aria-pressed="${si}" aria-label="Guardar ${esc(l.nombre)} en favoritos"><i class="mdi ${si ? 'mdi-heart' : 'mdi-heart-outline'}"></i></button>`;
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-fav]');
  if (!b) return;
  const id = b.dataset.fav, si = !estado.favoritos.has(id);
  if (si) estado.favoritos.add(id); else estado.favoritos.delete(id);
  guardar('favoritos', JSON.stringify([...estado.favoritos]));
  for (const x of document.querySelectorAll('[data-fav]')) {
    if (x.dataset.fav !== id) continue;
    x.setAttribute('aria-pressed', si);
    x.firstElementChild.className = `mdi ${si ? 'mdi-heart' : 'mdi-heart-outline'}`;
  }
});

$('ver-favoritos').onclick = () => {
  estado.soloFavoritos = !estado.soloFavoritos;
  actualizar();
  if (estado.soloFavoritos && !compu.matches) ir('/lista');
  else if (ruta().vista === 'ficha') ir('/');
};

// ---------------- filtros y búsqueda ----------------

function pintarFiltros() {
  $('chips-dieta').innerHTML = DIETAS.map(d => `
    <button class="chip" data-dieta="${d.clave}" aria-pressed="${!estado.soloFavoritos && d.clave === estado.dieta}">
      <i class="mdi ${d.icono}"></i>${esc(d.nombre)}</button>`).join('');
  $('chips-nivel').innerHTML = NIVELES.map(n => `
    <button class="nivel-btn" data-nivel="${n.clave}" aria-pressed="${!estado.soloFavoritos && n.clave === estado.nivel}">${esc(n.nombre)}</button>`).join('');
  $('ver-favoritos').setAttribute('aria-pressed', estado.soloFavoritos);
  $('ver-favoritos').firstElementChild.className = `mdi ${estado.soloFavoritos ? 'mdi-heart' : 'mdi-heart-outline'}`;
}

$('filtros').addEventListener('click', e => {
  const b = e.target.closest('[data-dieta], [data-nivel]');
  if (!b) return;
  const campo = b.dataset.dieta ? 'dieta' : 'nivel', valor = b.dataset[campo];
  estado[campo] = valor;
  estado.soloFavoritos = false;
  guardar(campo, valor);
  const scroll = $('chips-dieta').scrollLeft;
  actualizar();
  $('chips-dieta').scrollLeft = scroll;
  document.querySelector(`[data-${campo}="${valor}"]`).focus({ preventScroll: true });
});

let esperaBusqueda;
$('buscar').addEventListener('input', () => {
  clearTimeout(esperaBusqueda);
  esperaBusqueda = setTimeout(() => {
    estado.busqueda = $('buscar').value.trim();
    pintarLista();
    pintarMapa(true);
  }, 150);
});
$('buscar').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  $('buscar').blur();
  if (!compu.matches) ir('/lista');
});

function limpiarFiltros() {
  estado.busqueda = ''; $('buscar').value = '';
  estado.nivel = 'todos'; guardar('nivel', 'todos');
  estado.soloFavoritos = false;
  actualizar();
}

function actualizar() {
  pintarFiltros();
  pintarLista();
  pintarMapa();
}

// ---------------- mapa ----------------

let mapa = null, mapaListo = false, marcador = null;

function iniciarMapa() {
  mapa = new maplibregl.Map({
    container: 'mapa', style: ESTILO_MAPA, center: CENTRO, zoom: 11.4,
    attributionControl: { compact: true },
  });
  mapa.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true } }), 'bottom-right');
  mapa.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');

  mapa.on('load', () => {
    mapa.addImage('pin-100', dibujarPin(VERDE, true), { pixelRatio: 2 });
    mapa.addImage('pin-opciones', dibujarPin(AMBAR, false), { pixelRatio: 2 });
    mapa.addSource('locales', { type: 'geojson', data: geojson(), cluster: true, clusterRadius: 46, clusterMaxZoom: 14 });
    mapa.addLayer({
      id: 'grupos', type: 'circle', source: 'locales', filter: ['has', 'point_count'],
      paint: {
        'circle-color': '#17231D', // neutro: el verde queda solo para "100%"
        'circle-stroke-color': '#fff', 'circle-stroke-width': 3,
        'circle-radius': ['step', ['get', 'point_count'], 17, 10, 21, 40, 27],
      },
    });
    mapa.addLayer({
      id: 'grupos-numero', type: 'symbol', source: 'locales', filter: ['has', 'point_count'],
      layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Bold'], 'text-size': 15, 'text-allow-overlap': true },
      paint: { 'text-color': '#fff' },
    });
    mapa.addLayer({
      id: 'locales', type: 'symbol', source: 'locales', filter: ['!', ['has', 'point_count']],
      layout: { 'icon-image': ['concat', 'pin-', ['get', 'nivel']], 'icon-anchor': 'bottom', 'icon-allow-overlap': true },
    });

    mapa.on('click', e => {
      const [f] = mapa.queryRenderedFeatures(e.point, { layers: ['grupos', 'locales'] });
      if (!f) { $('tarjeta-mapa').hidden = true; return; }
      if (f.layer.id === 'grupos') {
        mapa.getSource('locales').getClusterExpansionZoom(f.properties.cluster_id)
          .then(zoom => mapa.easeTo({ center: f.geometry.coordinates, zoom: zoom + 0.3 }))
          .catch(() => {});
      } else if (compu.matches) {
        ir(`/restaurante/${encodeURIComponent(f.properties.id)}`);
      } else {
        mostrarTarjeta(f.properties.id);
      }
    });
    for (const capa of ['grupos', 'locales']) {
      mapa.on('mouseenter', capa, () => { mapa.getCanvas().style.cursor = 'pointer'; });
      mapa.on('mouseleave', capa, () => { mapa.getCanvas().style.cursor = ''; });
    }
    mapaListo = true;
    pintarMapa();
    marcarFicha();
  });
}

// Pin en forma de gota: con tilde para "100%", con punto para "con opciones".
function dibujarPin(color, tilde) {
  const w = 56, h = 72, c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.shadowColor = 'rgba(0,0,0,.3)'; g.shadowBlur = 5; g.shadowOffsetY = 2;
  g.beginPath();
  g.moveTo(w / 2, h - 5);
  g.bezierCurveTo(w / 2 - 5, h - 19, 5, 41, 5, 27);
  g.arc(w / 2, 27, w / 2 - 5, Math.PI, 0);
  g.bezierCurveTo(w - 5, 41, w / 2 + 5, h - 19, w / 2, h - 5);
  g.fillStyle = color; g.fill();
  g.shadowColor = 'transparent';
  g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke();
  if (tilde) {
    g.lineWidth = 6; g.lineCap = g.lineJoin = 'round';
    g.beginPath(); g.moveTo(18, 28); g.lineTo(25, 35); g.lineTo(38, 20); g.stroke();
  } else {
    g.beginPath(); g.arc(w / 2, 27, 8, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();
  }
  return g.getImageData(0, 0, w, h);
}

function geojson() {
  return {
    type: 'FeatureCollection',
    features: filtrados().filter(l => l.lat != null && l.lng != null).map(l => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [l.lng, l.lat] },
      properties: { id: l.id, nivel: l[estado.dieta] || l[dietasDe(l)[0]?.clave] || 'opciones' },
    })),
  };
}

function pintarMapa(encuadrar = false) {
  $('tarjeta-mapa').hidden = true;
  if (!mapaListo) return;
  const datos = geojson();
  mapa.getSource('locales').setData(datos);
  if (encuadrar && estado.busqueda && datos.features.length && !$('vista-mapa').hidden) {
    const b = new maplibregl.LngLatBounds();
    for (const f of datos.features) b.extend(f.geometry.coordinates);
    mapa.fitBounds(b, { padding: 70, maxZoom: 15.5 });
  }
}

function mostrarTarjeta(id) {
  const l = estado.porId.get(id);
  if (!l) return;
  const t = $('tarjeta-mapa');
  t.innerHTML = tarjeta(l);
  t.hidden = false;
}

// Marca en el mapa el local que se está viendo (en compu el mapa queda a la vista).
function marcarFicha() {
  marcador?.remove(); marcador = null;
  const r = ruta(), l = r.vista === 'ficha' && estado.porId.get(r.id);
  if (!mapaListo || !l || l.lat == null || !compu.matches) return;
  marcador = new maplibregl.Marker({ color: '#D83A2E', scale: 1.25 }).setLngLat([l.lng, l.lat]).addTo(mapa);
  mapa.easeTo({ center: [l.lng, l.lat], zoom: Math.max(mapa.getZoom(), 15) });
}

// ---------------- lista ----------------

function distanciaKm(a, b) {
  const r = Math.PI / 180, R = 6371;
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

function tarjeta(l, d) {
  const tipo = tipoDe(l), [principal, ...otras] = dietasDe(l), desc = descripcionCorta(l);
  const dist = d != null && d !== Infinity
    ? `<span class="distancia">a ${d < 1 ? `${Math.round(d * 1000)} m` : `${d.toFixed(1).replace('.', ',')} km`}</span> · ` : '';
  return `
    <div class="tarjeta">
      <a href="/restaurante/${encodeURIComponent(l.id)}" data-link>
        <span class="ficha-icono ${tipo.clase}"><i class="mdi ${tipo.icono}"></i></span>
        <span class="cuerpo">
          <h3>${esc(l.nombre)}</h3>
          <p class="lugar">${dist}${esc([l.direccion, l.barrio].filter(Boolean).join(' · '))}</p>
          ${l.resenas ? `<p class="puntaje-corto"><i class="mdi mdi-star" aria-hidden="true"></i><strong>${decimal(l.puntaje)}</strong> (${cuantas(l.resenas)})</p>` : ''}
          ${desc ? `<p class="desc">${esc(desc)}</p>` : ''}
          ${l.alerta_tipo ? `<p class="aviso-corto ${esc(l.alerta_tipo)}"><i class="mdi mdi-alert"></i>${ALERTAS[l.alerta_tipo] || ''}</p>` : ''}
          <p class="sellos">${principal ? sello(principal, l[principal.clave]) : ''}${otras.length ? `<span>También ${esc(otras.map(o => o.nombre.toLowerCase()).join(', '))}</span>` : ''}</p>
        </span>
      </a>
      ${corazon(l)}
    </div>`;
}

function pintarLista() {
  const u = estado.porCercania && estado.ubicacion;
  const lista = filtrados().map(l => ({ l, d: u ? (l.lat != null ? distanciaKm(u, l) : Infinity) : null }));
  if (u) lista.sort((a, b) => a.d - b.d);
  const n = lista.length;
  $('contador').textContent = estado.soloFavoritos
    ? `${n} ${n === 1 ? 'favorito' : 'favoritos'}` : `${n} ${n === 1 ? 'local' : 'locales'}`;
  if (!n && estado.locales.length) {
    const sinFavoritos = estado.soloFavoritos && !estado.favoritos.size;
    $('lista').innerHTML = `<li class="vacio"><p>${sinFavoritos
      ? 'Todavía no guardaste favoritos. Tocá el corazón de un local para tenerlo a mano.'
      : 'Ningún local coincide con esta búsqueda y estos filtros.'}</p>
      <button class="btn" id="limpiar">${sinFavoritos ? 'Ver todos los locales' : 'Quitar búsqueda y filtros'}</button></li>`;
    $('limpiar').onclick = limpiarFiltros;
    return;
  }
  $('lista').innerHTML = lista.map(({ l, d }) => `<li>${tarjeta(l, d)}</li>`).join('');
}

$('cercania').addEventListener('click', () => {
  const b = $('cercania');
  const rotulo = (icono, texto, activo) => {
    b.innerHTML = `<i class="mdi ${icono}"></i>${texto}`;
    b.setAttribute('aria-pressed', activo);
  };
  if (estado.porCercania) {
    estado.porCercania = false;
    rotulo('mdi-crosshairs-gps', 'Más cerca', false);
    pintarLista();
    return;
  }
  if (!navigator.geolocation) return;
  rotulo('mdi-loading mdi-spin', 'Buscando…', false);
  navigator.geolocation.getCurrentPosition(pos => {
    estado.ubicacion = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    estado.porCercania = true;
    rotulo('mdi-close', 'Ordenado por cercanía', true);
    pintarLista();
  }, () => rotulo('mdi-crosshairs-off', 'Sin acceso a tu ubicación', false),
  { enableHighAccuracy: true, timeout: 10000 });
});

// ---------------- ficha ----------------

const NOTAS = {
  celiaco: {
    '100': 'Cocina 100% sin gluten.',
    opciones: 'Cocina compartida: preguntá cómo evitan la contaminación cruzada.',
  },
};

function urlInstagram(v) {
  if (/^https?:\/\//i.test(v)) return v;
  return `https://www.instagram.com/${encodeURIComponent(v.replace(/^@/, '').trim())}/`;
}

function urlWeb(v) {
  return /^https?:\/\//i.test(v) ? v : `https://${v}`;
}

function pintarFicha(l) {
  const comoLlegar = l.lat != null
    ? `https://www.google.com/maps/dir/?api=1&destination=${l.lat},${l.lng}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([l.nombre, l.direccion, 'CABA'].join(', '))}`;
  const tipo = tipoDe(l), desc = descripcionCorta(l), verificado = l.verificacion === 'verificado';
  const boton = (href, icono, texto, clase = 'secundario', externo = true) =>
    `<a class="btn ${clase}" href="${esc(href)}" ${externo ? 'target="_blank" rel="noopener"' : ''}><i class="mdi ${icono}"></i>${texto}</a>`;

  const dietas = dietasDe(l).map(d => {
    const nota = NOTAS[d.clave]?.[l[d.clave]];
    return `<div class="dieta"><i class="mdi ${d.icono}"></i><div>
      <div class="linea">${esc(d.nombre)} ${sello(d, l[d.clave])}</div>
      ${nota ? `<p class="nota">${esc(nota)}</p>` : ''}</div></div>`;
  }).join('');

  const info = [];
  if (l.horario) info.push(['mdi-clock-outline', `<ul>${l.horario.split(' · ').map(h => `<li>${esc(h)}</li>`).join('')}</ul>`]);
  if (l.telefono) info.push(['mdi-phone-outline', `<a href="tel:${esc(l.telefono.replace(/[^\d+]/g, ''))}">${esc(l.telefono)}</a>`]);
  if (l.web) info.push(['mdi-web', `<a href="${esc(urlWeb(l.web))}" target="_blank" rel="noopener">${esc(l.web.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, ''))}</a>`]);

  $('vista-ficha').innerHTML = `
    <article class="ficha">
      <div class="ficha-cab">
        <span class="ficha-icono ${tipo.clase}"><i class="mdi ${tipo.icono}"></i></span>
        <div><h2>${esc(l.nombre)}</h2>
          <p class="lugar">${esc([tipo.nombre, l.direccion, l.barrio].filter(Boolean).join(' · '))}</p></div>
        ${corazon(l)}
      </div>
      ${l.alerta_tipo ? `<div class="aviso ${esc(l.alerta_tipo)}" role="note"><i class="mdi mdi-alert"></i><div><strong>${ALERTAS[l.alerta_tipo] || ''}</strong>${l.alerta ? `<p>${esc(l.alerta)}</p>` : ''}</div></div>` : ''}
      ${desc ? `<p class="desc">${esc(desc)}</p>` : ''}
      <div class="atajos">
        ${boton(comoLlegar, 'mdi-navigation-variant', 'Cómo llegar', '')}
        ${l.telefono ? boton(`tel:${l.telefono.replace(/[^\d+]/g, '')}`, 'mdi-phone', 'Llamar', 'secundario', false) : ''}
        ${l.instagram ? boton(urlInstagram(l.instagram), 'mdi-instagram', 'Instagram') : ''}
        ${l.carta ? boton(urlWeb(l.carta), 'mdi-book-open-variant', 'Carta') : ''}
        <button class="btn secundario" id="compartir"><i class="mdi mdi-share-variant"></i><span>Compartir</span></button>
      </div>
      <section class="bloque"><h3>Dietas</h3>${dietas || '<p class="sutil">Sin datos de dietas.</p>'}
        <p class="origen ${verificado ? 'ok' : ''}"><i class="mdi ${verificado ? 'mdi-check-decagram' : 'mdi-information'}"></i><span>${verificado
          ? 'Verificado por HealEat.' : 'Declarado por el local. Confirmalo antes de pedir.'}</span></p></section>
      ${info.length ? `<section class="bloque"><h3>Información</h3>${info.map(([i, t]) => `<div class="info"><i class="mdi ${i}"></i><div>${t}</div></div>`).join('')}</section>` : ''}
      <section class="bloque" id="resenas" aria-label="Reseñas"><h3>Reseñas</h3><p class="sutil">Cargando…</p></section>
      <button class="reportar" id="reportar"><i class="mdi mdi-flag-outline"></i>¿Algún dato está mal? Avisanos</button>
    </article>`;
  $('reportar').onclick = () => abrirReporte(l);
  cargarResenas(l);
  $('compartir').onclick = async () => {
    try {
      if (navigator.share) { await navigator.share({ title: l.nombre, url: location.href }); return; }
      await navigator.clipboard.writeText(location.href);
      $('compartir').lastElementChild.textContent = 'Link copiado';
    } catch { /* canceló o el navegador no lo permite */ }
  };
}

// ---------------- reseñas ----------------

const fechaCorta = s => new Date(s.replace(' ', 'T') + 'Z').toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' });
const googleVistas = new Map(); // solo mientras la página está abierta, para no repetir la consulta

async function cargarResenas(l) {
  const caja = $('resenas');
  let d;
  try {
    const res = await fetch(`/api/locales/${encodeURIComponent(l.id)}/resenas`);
    if (!res.ok) throw new Error();
    d = await res.json();
  } catch {
    if (caja.isConnected) caja.lastElementChild.textContent = 'No pudimos cargar las reseñas. Probá de nuevo en un rato.';
    return;
  }
  if (!caja.isConnected) return; // ya pasó a otro local
  Object.assign(l, { puntaje: d.puntaje, resenas: d.total });
  caja.innerHTML = `
    <h3>Reseñas</h3>
    ${d.total ? `<p class="puntaje">${estrellas(d.puntaje)} <strong>${decimal(d.puntaje)}</strong> <span>${cuantas(d.total)} en HealEat</span></p>`
      : '<p class="sutil">Todavía nadie opinó en HealEat. Contá cómo te fue.</p>'}
    <button class="btn secundario" id="opinar"><i class="mdi mdi-pencil-outline"></i>Escribir una reseña</button>
    ${d.resenas.map(r => `<article class="resena">
      <p class="quien"><strong>${esc(r.nombre)}</strong> <span>${esc(fechaCorta(r.creado))}</span></p>
      ${estrellas(r.puntaje)}<p>${esc(r.comentario)}</p></article>`).join('')}
    <div id="resenas-google"></div>`;
  $('opinar').onclick = () => abrirOpinion(l);
  if (!d.google) return;
  // Google cobra por consulta: se pide recién cuando la persona llega a esta parte.
  const obs = new IntersectionObserver(async ([e]) => {
    if (!e.isIntersecting) return;
    obs.disconnect();
    try {
      if (!googleVistas.has(l.id)) {
        googleVistas.set(l.id, await fetch(`/api/locales/${encodeURIComponent(l.id)}/google`).then(r => r.json()));
      }
      if (caja.isConnected) pintarGoogle(caja.querySelector('#resenas-google'), googleVistas.get(l.id));
    } catch { /* sin Google, quedan las propias */ }
  });
  obs.observe($('opinar'));
}

function pintarGoogle(caja, g) {
  if (!g.disponible || !g.total) return;
  const link = (url, html) => (/^https:\/\//.test(url) ? `<a href="${esc(url)}" target="_blank" rel="noopener">${html}</a>` : html);
  caja.className = 'google';
  caja.innerHTML = `
    <p class="puntaje">${estrellas(g.puntaje)} <strong>${decimal(g.puntaje)}</strong> <span>${cuantas(g.total)} en</span> ${link(g.maps, '<span class="marca-google" translate="no">Google Maps</span>')}</p>
    ${g.resenas.length ? '<p class="sutil">Las más relevantes, según Google.</p>' : ''}
    ${g.resenas.map(r => `<article class="resena">
      <p class="quien">${/^https:\/\//.test(r.foto) ? `<img src="${esc(r.foto)}" alt="" width="32" height="32" loading="lazy" referrerpolicy="no-referrer">` : ''}
        <strong>${link(r.perfil, esc(r.nombre))}</strong> <span>${esc(r.cuando)}</span></p>
      ${r.puntaje ? estrellas(r.puntaje) : ''}${r.comentario ? `<p>${esc(r.comentario)}</p>` : ''}
      ${r.maps ? link(r.maps, 'Ver en Google Maps') : ''}</article>`).join('')}`;
}

let opinionLocal = null;

function dispositivo() {
  let d = guardado('dispositivo', '');
  if (!d) { d = crypto.randomUUID(); guardar('dispositivo', d); }
  return d;
}

function abrirOpinion(l) {
  opinionLocal = l;
  $('form-opinion').reset();
  $('opinion-sub').textContent = `Sobre ${l.nombre}${l.direccion ? `, ${l.direccion}` : ''}. Tu nombre y tu comentario van a ser públicos.`;
  $('opinion-nombre').value = guardado('nombre', '');
  $('opinion-error').hidden = true;
  $('opinion-enviar').disabled = false;
  $('opinion-enviar').textContent = 'Publicar';
  $('dialogo-opinion').showModal();
}

$('opinion-cancelar').onclick = () => $('dialogo-opinion').close();

$('form-opinion').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = $('opinion-enviar'), l = opinionLocal, f = new FormData(e.target);
  btn.disabled = true; btn.textContent = 'Publicando…';
  $('opinion-error').hidden = true;
  try {
    const res = await fetch(`/api/locales/${encodeURIComponent(l.id)}/resenas`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...Object.fromEntries(f), dispositivo: dispositivo() }),
    });
    if (!res.ok) throw new Error((await res.json()).error || 'No se pudo publicar');
    guardar('nombre', f.get('nombre').trim());
    $('dialogo-opinion').close();
    if (ruta().id === l.id) await cargarResenas(l);
    pintarLista();
  } catch (err) {
    $('opinion-error').textContent = err.message;
    $('opinion-error').hidden = false;
    btn.disabled = false; btn.textContent = 'Publicar';
  }
});

// ---------------- reportes ----------------

let reporteLocal = null;

function abrirReporte(local) {
  reporteLocal = local;
  $('reporte-titulo').textContent = local ? '¿Algún dato está mal?' : 'Contanos';
  $('reporte-sub').textContent = local
    ? `Sobre ${local.nombre}: contanos qué hay que corregir y lo revisamos.`
    : '¿Conocés un local que falta o querés sugerirnos algo?';
  $('reporte-mensaje').value = '';
  $('reporte-error').hidden = true;
  $('reporte-enviar').disabled = false;
  $('reporte-enviar').textContent = 'Enviar';
  $('dialogo-reporte').showModal();
}

$('sugerir').onclick = () => abrirReporte(null);
$('reporte-cancelar').onclick = () => $('dialogo-reporte').close();

$('form-reporte').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = $('reporte-enviar');
  btn.disabled = true; btn.textContent = 'Enviando…';
  try {
    const res = await fetch('/api/reportes', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        local_id: reporteLocal?.id || null,
        mensaje: $('reporte-mensaje').value,
        contacto: $('reporte-contacto').value,
      }),
    });
    if (!res.ok) throw new Error((await res.json()).error || 'No se pudo enviar');
    btn.textContent = '¡Gracias!';
    setTimeout(() => $('dialogo-reporte').close(), 900);
  } catch (err) {
    $('reporte-error').textContent = err.message;
    $('reporte-error').hidden = false;
    btn.disabled = false; btn.textContent = 'Enviar';
  }
});

// ---------------- router ----------------

function ruta() {
  const p = location.pathname.replace(/\/+$/, '') || '/';
  const m = p.match(/^\/restaurante\/([\w-]+)$/);
  if (m) return { vista: 'ficha', id: m[1] };
  if (p === '/lista') return { vista: 'lista' };
  return { vista: 'mapa' };
}

// En celular se ve una vista por vez. En compu, el mapa queda siempre a la
// derecha y a la izquierda va la lista o la ficha.
function mostrar() {
  const r = ruta(), ficha = r.vista === 'ficha', ancho = compu.matches;
  $('vista-ficha').hidden = !ficha;
  $('vista-lista').hidden = ficha || (!ancho && r.vista !== 'lista');
  $('vista-mapa').hidden = !ancho && r.vista !== 'mapa';
  $('volver').hidden = !ficha;
  const compacto = ficha && !ancho;
  for (const id of ['filtros', 'nav', 'buscador', 'ver-favoritos']) $(id).hidden = compacto;
  for (const a of document.querySelectorAll('.nav-inferior a')) {
    if (a.dataset.vista === r.vista) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  document.title = 'HealEat: dónde comer según tu dieta';
  if (ficha) {
    const l = estado.porId.get(r.id);
    if (l) {
      document.title = `${l.nombre} · HealEat`;
      pintarFicha(l);
    } else {
      $('vista-ficha').innerHTML = `<p class="ficha sutil">${estado.locales.length
        ? 'No encontramos este local. Puede que lo hayamos dado de baja.' : 'Cargando…'}</p>`;
    }
    $('vista-ficha').scrollTop = 0;
  }
  if (mapa && !$('vista-mapa').hidden) requestAnimationFrame(() => { mapa.resize(); marcarFicha(); });
}

let pasos = 0; // navegaciones dentro de la app, para saber si "volver" se queda acá
function ir(href) {
  history.pushState({}, '', href);
  pasos++;
  mostrar();
}

document.addEventListener('click', e => {
  const a = e.target.closest('a[data-link], .nav-inferior a');
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  ir(a.getAttribute('href'));
});

$('volver').onclick = () => { if (pasos > 0) history.back(); else ir('/lista'); };
window.addEventListener('popstate', () => { pasos = Math.max(0, pasos - 1); mostrar(); });
compu.addEventListener('change', mostrar);

// ---------------- preferencias del usuario ----------------

function guardado(k, def) {
  try { return localStorage.getItem(`he.${k}`) || def; } catch { return def; }
}
function guardar(k, v) {
  try { localStorage.setItem(`he.${k}`, v); } catch { /* sin almacenamiento */ }
}

// ---------------- arranque ----------------

pintarFiltros();
mostrar();
try {
  iniciarMapa();
} catch (err) {
  // Si la librería del mapa no cargó, la lista y las fichas siguen funcionando.
  console.error('No se pudo iniciar el mapa', err);
  $('mapa').innerHTML = '<p class="sutil" style="padding:80px 24px;text-align:center">No pudimos cargar el mapa. Probá con la vista de lista.</p>';
}
cargar()
  .then(() => { actualizar(); mostrar(); })
  .catch(err => { $('contador').textContent = err.message; });
