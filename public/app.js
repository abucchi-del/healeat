// HealEat — app pública: mapa, lista y ficha.
import { DIETAS, NIVELES, esc } from './dietas.js';

const $ = id => document.getElementById(id);
const CENTRO = [-58.4370, -34.6037]; // CABA
const ESTILO_MAPA = 'https://tiles.openfreemap.org/styles/positron';

const estado = {
  locales: [],
  porId: new Map(),
  dieta: guardado('dieta', 'celiaco'),
  nivel: guardado('nivel', 'todos'),
  ubicacion: null,      // { lat, lng } cuando el usuario pide ordenar por cercanía
  porCercania: false,
};

// ---------------- datos ----------------

async function cargar() {
  const res = await fetch('/api/locales');
  if (!res.ok) throw new Error('No se pudieron cargar los locales');
  estado.locales = await res.json();
  estado.porId = new Map(estado.locales.map(l => [l.id, l]));
}

function filtrados() {
  return estado.locales.filter(l => {
    const v = l[estado.dieta];
    if (!v) return false;
    return estado.nivel === 'todos' || v === estado.nivel;
  });
}

// Dietas del local en orden fijo, con la elegida primero.
function dietasDe(l) {
  const lista = DIETAS.filter(d => l[d.clave]);
  lista.sort((a, b) => (b.clave === estado.dieta) - (a.clave === estado.dieta));
  return lista;
}

function etiquetas(l) {
  return dietasDe(l).map(d => `${d.nombre}${l[d.clave] === '100' ? ' (100%)' : ''}`).join(' · ');
}

// ---------------- filtros ----------------

function pintarFiltros() {
  $('chips-dieta').innerHTML = DIETAS.map(d => `
    <button class="chip" role="radio" data-dieta="${d.clave}" aria-checked="${d.clave === estado.dieta}">
      <i class="mdi ${d.icono}"></i>${esc(d.nombre)}
    </button>`).join('');
  $('chips-nivel').innerHTML = NIVELES.map(n => `
    <button class="chip" role="radio" data-nivel="${n.clave}" aria-checked="${n.clave === estado.nivel}">${esc(n.nombre)}</button>`).join('');
}

$('chips-dieta').addEventListener('click', e => {
  const b = e.target.closest('[data-dieta]');
  if (!b) return;
  estado.dieta = b.dataset.dieta;
  guardar('dieta', estado.dieta);
  actualizar();
});

$('chips-nivel').addEventListener('click', e => {
  const b = e.target.closest('[data-nivel]');
  if (!b) return;
  estado.nivel = b.dataset.nivel;
  guardar('nivel', estado.nivel);
  actualizar();
});

function actualizar() {
  pintarFiltros();
  pintarMapa();
  pintarLista();
}

// ---------------- mapa ----------------

let mapa = null;
let mapaListo = false;

function iniciarMapa() {
  mapa = new maplibregl.Map({
    container: 'mapa',
    style: ESTILO_MAPA,
    center: CENTRO,
    zoom: 11.6,
    attributionControl: { compact: true },
  });
  mapa.addControl(new maplibregl.GeolocateControl({
    positionOptions: { enableHighAccuracy: true },
    trackUserLocation: false,
  }), 'bottom-right');
  mapa.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');

  mapa.on('load', () => {
    mapa.addImage('pin', dibujarPin('#1F7A4D'), { pixelRatio: 2 });
    mapa.addSource('locales', { type: 'geojson', data: geojson() });
    mapa.addLayer({
      id: 'locales',
      type: 'symbol',
      source: 'locales',
      layout: {
        'icon-image': 'pin',
        'icon-anchor': 'bottom',
        'icon-allow-overlap': true,
        'icon-size': 1,
      },
    });
    mapa.on('click', 'locales', e => mostrarTarjeta(e.features[0].properties.id));
    mapa.on('mouseenter', 'locales', () => { mapa.getCanvas().style.cursor = 'pointer'; });
    mapa.on('mouseleave', 'locales', () => { mapa.getCanvas().style.cursor = ''; });
    mapa.on('click', e => {
      if (!mapa.queryRenderedFeatures(e.point, { layers: ['locales'] }).length) $('tarjeta-mapa').hidden = true;
    });
    mapaListo = true;
  });
}

// Pin en forma de gota, dibujado una vez en un canvas.
function dibujarPin(color) {
  const w = 48, h = 62, c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.shadowColor = 'rgba(0,0,0,.3)'; g.shadowBlur = 4; g.shadowOffsetY = 2;
  g.beginPath();
  g.moveTo(w / 2, h - 3);
  g.bezierCurveTo(w / 2 - 4, h - 16, 3, 34, 3, 22);
  g.arc(w / 2, 22, w / 2 - 3, Math.PI, 0);
  g.bezierCurveTo(w - 3, 34, w / 2 + 4, h - 16, w / 2, h - 3);
  g.fillStyle = color; g.fill();
  g.shadowColor = 'transparent';
  g.beginPath(); g.arc(w / 2, 22, 8, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();
  return g.getImageData(0, 0, w, h);
}

function geojson() {
  return {
    type: 'FeatureCollection',
    features: filtrados().filter(l => l.lat != null && l.lng != null).map(l => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [l.lng, l.lat] },
      properties: { id: l.id },
    })),
  };
}

function pintarMapa() {
  if (mapaListo) mapa.getSource('locales').setData(geojson());
  $('tarjeta-mapa').hidden = true;
}

function mostrarTarjeta(id) {
  const l = estado.porId.get(id);
  if (!l) return;
  const t = $('tarjeta-mapa');
  t.innerHTML = `
    <button class="icono-btn cerrar" aria-label="Cerrar"><i class="mdi mdi-close"></i></button>
    <h3>${esc(l.nombre)}</h3>
    <p class="dir">${esc([l.direccion, l.barrio].filter(Boolean).join(' · '))}</p>
    <p class="etiquetas">${esc(etiquetas(l))}</p>
    <a class="btn" href="/restaurante/${encodeURIComponent(l.id)}" data-link>Ver ficha</a>`;
  t.hidden = false;
  t.querySelector('.cerrar').onclick = () => { t.hidden = true; };
}

// ---------------- lista ----------------

function distanciaKm(a, b) {
  const r = Math.PI / 180, R = 6371;
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

function pintarLista() {
  let lista = filtrados();
  const u = estado.porCercania && estado.ubicacion;
  if (u) {
    lista = lista.map(l => ({ l, d: l.lat != null ? distanciaKm(u, l) : Infinity }))
      .sort((a, b) => a.d - b.d);
  } else {
    lista = lista.map(l => ({ l, d: null }));
  }
  $('contador').textContent = `${lista.length} ${lista.length === 1 ? 'local' : 'locales'}`;
  $('lista').innerHTML = lista.map(({ l, d }) => `
    <li><a class="item" href="/restaurante/${encodeURIComponent(l.id)}" data-link>
      <div class="cuerpo">
        <h3>${esc(l.nombre)}</h3>
        <p class="dir">${esc([l.direccion, l.barrio].filter(Boolean).join(' · '))}
          ${d != null && d !== Infinity ? `<span class="distancia"> · a ${d < 1 ? Math.round(d * 1000) + ' m' : d.toFixed(1).replace('.', ',') + ' km'}</span>` : ''}</p>
        ${l.descripcion ? `<p class="desc">${esc(l.descripcion)}</p>` : ''}
        <p class="etiquetas">${esc(etiquetas(l))}</p>
      </div>
      <i class="mdi mdi-chevron-right chev"></i>
    </a></li>`).join('');
}

$('cercania').addEventListener('click', () => {
  const b = $('cercania');
  if (estado.porCercania) {
    estado.porCercania = false;
    b.setAttribute('aria-pressed', 'false');
    b.innerHTML = '<i class="mdi mdi-crosshairs-gps"></i> Ordenar por cercanía';
    pintarLista();
    return;
  }
  if (!navigator.geolocation) return;
  b.innerHTML = '<i class="mdi mdi-loading mdi-spin"></i> Buscando tu ubicación…';
  navigator.geolocation.getCurrentPosition(pos => {
    estado.ubicacion = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    estado.porCercania = true;
    b.setAttribute('aria-pressed', 'true');
    b.innerHTML = '<i class="mdi mdi-close"></i> Quitar orden por cercanía';
    pintarLista();
  }, () => {
    b.innerHTML = '<i class="mdi mdi-crosshairs-gps"></i> No pudimos obtener tu ubicación';
  }, { enableHighAccuracy: true, timeout: 10000 });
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
  return `https://www.instagram.com/${v.replace(/^@/, '').trim()}/`;
}

function urlWeb(v) {
  return /^https?:\/\//i.test(v) ? v : `https://${v}`;
}

function pintarFicha(l) {
  const comoLlegar = l.lat != null
    ? `https://www.google.com/maps/dir/?api=1&destination=${l.lat},${l.lng}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([l.nombre, l.direccion, 'CABA'].join(', '))}`;

  const verificado = l.verificacion === 'verificado';
  const dietas = dietasDe(l).map(d => {
    const nivel = l[d.clave] === '100' ? '100%' : 'Con opciones';
    const nota = NOTAS[d.clave]?.[l[d.clave]];
    return `
      <div class="dieta">
        <div class="linea"><i class="mdi ${d.icono}"></i><strong>${esc(d.nombre)}</strong><span class="nivel">${nivel}</span></div>
        <span class="insignia ${verificado ? 'ok' : ''}"><i class="mdi ${verificado ? 'mdi-check-decagram' : 'mdi-information'}"></i>${verificado ? 'Verificado por HealEat' : 'Declarado por el local'}</span>
        ${nota ? `<p class="nota">${esc(nota)}</p>` : ''}
      </div>`;
  }).join('');

  const info = [];
  if (l.horario) info.push(['mdi-clock-outline', esc(l.horario)]);
  if (l.telefono) info.push(['mdi-phone-outline', `<a href="tel:${esc(l.telefono.replace(/[^\d+]/g, ''))}">${esc(l.telefono)}</a>`]);
  if (l.web) info.push(['mdi-web', `<a href="${esc(urlWeb(l.web))}" target="_blank" rel="noopener">${esc(l.web.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, ''))}</a>`]);
  if (l.instagram) info.push(['mdi-instagram', `<a href="${esc(urlInstagram(l.instagram))}" target="_blank" rel="noopener">Instagram</a>`]);
  if (l.carta) info.push(['mdi-book-open-variant', `<a href="${esc(urlWeb(l.carta))}" target="_blank" rel="noopener">Ver la carta</a>`]);

  $('vista-ficha').innerHTML = `
    <article class="ficha">
      <h2>${esc(l.nombre)}</h2>
      <p class="dir">${esc([l.direccion, l.barrio].filter(Boolean).join(' · '))}</p>
      ${l.descripcion ? `<p class="desc">${esc(l.descripcion)}</p>` : ''}
      <a class="btn llegar" href="${esc(comoLlegar)}" target="_blank" rel="noopener"><i class="mdi mdi-navigation-variant"></i>Cómo llegar</a>
      <section class="bloque"><h3>Dietas</h3>${dietas || '<p class="sutil">Sin datos de dietas.</p>'}</section>
      ${info.length ? `<section class="bloque"><h3>Información</h3>${info.map(([i, t]) => `<div class="info"><i class="mdi ${i}"></i><div>${t}</div></div>`).join('')}</section>` : ''}
      <button class="reportar" id="reportar"><i class="mdi mdi-flag-outline"></i>¿Algún dato está mal? Avisanos</button>
    </article>`;
  $('reportar').onclick = () => abrirReporte(l);
}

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

function mostrar() {
  const r = ruta();
  for (const v of ['mapa', 'lista', 'ficha']) $(`vista-${v}`).hidden = v !== r.vista;
  $('filtros').hidden = r.vista === 'ficha';
  $('nav').hidden = r.vista === 'ficha';
  $('volver').hidden = r.vista !== 'ficha';
  $('sugerir').hidden = r.vista === 'ficha';
  document.body.classList.toggle('en-mapa', r.vista === 'mapa');
  for (const a of document.querySelectorAll('.nav-inferior a')) {
    a.toggleAttribute('aria-current', a.dataset.vista === r.vista);
    if (a.dataset.vista === r.vista) a.setAttribute('aria-current', 'page');
  }

  if (r.vista === 'mapa') {
    $('titulo').textContent = 'Dónde comer';
    document.title = 'Restaurantes por dieta';
    if (mapa) requestAnimationFrame(() => mapa.resize());
  } else if (r.vista === 'lista') {
    $('titulo').textContent = 'Locales';
    document.title = 'Locales · Restaurantes por dieta';
  } else {
    const l = estado.porId.get(r.id);
    if (l) {
      $('titulo').textContent = l.nombre;
      document.title = `${l.nombre} · Restaurantes por dieta`;
      pintarFicha(l);
    } else {
      $('titulo').textContent = 'Local';
      $('vista-ficha').innerHTML = estado.locales.length
        ? '<p class="ficha sutil">No encontramos este local. Puede que lo hayamos dado de baja.</p>'
        : '<p class="ficha sutil">Cargando…</p>';
    }
    $('vista-ficha').scrollTop = 0;
  }
}

function ir(href) {
  history.pushState({}, '', href);
  mostrar();
}

document.addEventListener('click', e => {
  const a = e.target.closest('a[data-link], .nav-inferior a');
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey || a.target === '_blank') return;
  e.preventDefault();
  ir(a.getAttribute('href'));
});

$('volver').onclick = () => {
  if (history.state && history.length > 1) history.back();
  else ir('/');
};

window.addEventListener('popstate', mostrar);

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
  $('mapa').innerHTML = '<p class="sutil" style="padding:24px;text-align:center">No pudimos cargar el mapa. Probá con la vista de lista.</p>';
}
cargar()
  .then(() => {
    $('carga').hidden = true;
    actualizar();
    mostrar();
  })
  .catch(err => { $('carga').textContent = err.message; });
