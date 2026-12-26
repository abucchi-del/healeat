// HealEat — panel de admin.
import { DIETAS, esc } from './dietas.js';

const $ = id => document.getElementById(id);
const CENTRO = [-58.4370, -34.6037];

const CAMPOS = [
  { clave: 'nombre', etiqueta: 'Nombre *', requerido: true },
  { clave: 'barrio', etiqueta: 'Barrio' },
  { clave: 'direccion', etiqueta: 'Dirección', ancho: true },
  { clave: 'descripcion', etiqueta: 'Descripción', tipo: 'area', ancho: true },
  { clave: 'horario', etiqueta: 'Horario', ancho: true, ayuda: 'Ej.: Lunes: cerrado · Martes a Domingo: 12 a 23 h' },
  { clave: 'telefono', etiqueta: 'Teléfono' },
  { clave: 'instagram', etiqueta: 'Instagram', ayuda: 'Link o usuario' },
  { clave: 'web', etiqueta: 'Sitio web' },
  { clave: 'carta', etiqueta: 'Link a la carta' },
];
const INCOMPLETO = ['horario', 'telefono', 'instagram'];

const estado = {
  locales: [],
  actual: null,        // local que se está editando (null = nuevo)
  filtro: 'todos',
  busqueda: '',
  google: false,
};

// ---------------- API ----------------

async function api(ruta, opciones = {}) {
  const res = await fetch(ruta, {
    ...opciones,
    headers: { 'content-type': 'application/json', ...(opciones.headers || {}) },
    body: opciones.body ? JSON.stringify(opciones.body) : undefined,
  });
  const datos = await res.json().catch(() => ({}));
  if (res.status === 401 && ruta !== '/api/admin/login') { mostrarLogin(); throw new Error('Sesión vencida'); }
  if (!res.ok) throw new Error(datos.error || `Error ${res.status}`);
  return datos;
}

// ---------------- login ----------------

function mostrarLogin() {
  $('pantalla-panel').hidden = true;
  $('pantalla-login').hidden = false;
  $('login-email').focus();
}

$('form-login').addEventListener('submit', async e => {
  e.preventDefault();
  $('login-btn').disabled = true;
  $('login-error').hidden = true;
  try {
    await api('/api/admin/login', { method: 'POST', body: { email: $('login-email').value, password: $('login-pass').value } });
    $('login-pass').value = '';
    await entrar();
  } catch (err) {
    $('login-error').textContent = err.message;
    $('login-error').hidden = false;
  } finally {
    $('login-btn').disabled = false;
  }
});

$('salir').onclick = async () => {
  await api('/api/admin/logout', { method: 'POST' }).catch(() => {});
  mostrarLogin();
};

async function entrar() {
  const s = await api('/api/admin/sesion');
  if (!s.ok) return mostrarLogin();
  estado.google = s.google;
  $('pantalla-login').hidden = true;
  $('pantalla-panel').hidden = false;
  await cargarLocales();
  cargarReportes();
  cargarResenas();
  const id = new URLSearchParams(location.search).get('local');
  if (id) editar(estado.locales.find(l => l.id === id));
}

// ---------------- pestañas ----------------

document.querySelector('.pestanas').addEventListener('click', e => {
  const b = e.target.closest('[data-tab]');
  if (!b) return;
  for (const t of document.querySelectorAll('[data-tab]')) t.setAttribute('aria-selected', t === b);
  $('tab-locales').hidden = b.dataset.tab !== 'locales';
  $('tab-reportes').hidden = b.dataset.tab !== 'reportes';
  $('tab-resenas').hidden = b.dataset.tab !== 'resenas';
  if (b.dataset.tab === 'reportes') cargarReportes();
  if (b.dataset.tab === 'resenas') cargarResenas();
});

// ---------------- lista de locales ----------------

async function cargarLocales() {
  estado.locales = await api('/api/admin/locales');
  pintarLista();
}

function incompleto(l) {
  return INCOMPLETO.some(c => !l[c]) || l.lat == null;
}

function normalizar(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function pintarLista() {
  const q = normalizar(estado.busqueda);
  const lista = estado.locales.filter(l => {
    if (estado.filtro === 'activos' && !l.activo) return false;
    if (estado.filtro === 'ocultos' && l.activo) return false;
    if (estado.filtro === 'incompletos' && !incompleto(l)) return false;
    return !q || normalizar(`${l.nombre} ${l.barrio} ${l.direccion}`).includes(q);
  });
  $('cuenta-locales').textContent = estado.locales.length;
  $('lista-admin').innerHTML = lista.map(l => {
    const falta = INCOMPLETO.filter(c => !l[c]);
    return `<li class="${l.activo ? '' : 'oculto'}">
      <button data-id="${esc(l.id)}" aria-current="${estado.actual?.id === l.id}">
        <span class="n">${esc(l.nombre)}</span>
        <span class="s">${esc([l.direccion, l.barrio].filter(Boolean).join(' · '))}</span>
        ${falta.length ? `<span class="marca-falta"> · falta ${esc(falta.join(', '))}</span>` : ''}
      </button></li>`;
  }).join('') || '<li class="vacio">No hay locales que coincidan.</li>';
}

$('lista-admin').addEventListener('click', e => {
  const b = e.target.closest('[data-id]');
  if (b) editar(estado.locales.find(l => l.id === b.dataset.id));
});

$('buscar').addEventListener('input', e => { estado.busqueda = e.target.value; pintarLista(); });

document.querySelector('.filtro-estado').addEventListener('click', e => {
  const b = e.target.closest('[data-estado]');
  if (!b) return;
  estado.filtro = b.dataset.estado;
  for (const x of document.querySelectorAll('[data-estado]')) x.setAttribute('aria-checked', x === b);
  pintarLista();
});

$('nuevo').onclick = () => editar(null);

// ---------------- editor ----------------

function armarFormulario() {
  $('campos-texto').innerHTML = CAMPOS.map(c => `
    <div class="${c.ancho ? 'ancho' : ''}">
      <label for="f-${c.clave}">${esc(c.etiqueta)}</label>
      ${c.tipo === 'area'
        ? `<textarea id="f-${c.clave}" rows="2"></textarea>`
        : `<input id="f-${c.clave}" ${c.requerido ? 'required' : ''}>`}
      ${c.ayuda ? `<p class="ayuda">${esc(c.ayuda)}</p>` : ''}
    </div>`).join('');
  $('campos-dietas').innerHTML = DIETAS.map(d => `
    <div>
      <label for="f-${d.clave}"><i class="mdi ${d.icono}"></i> ${esc(d.nombre)}</label>
      <select id="f-${d.clave}">
        <option value="">No aplica</option>
        <option value="opciones">Con opciones</option>
        <option value="100">100%</option>
      </select>
    </div>`).join('');
}

function editar(l) {
  estado.actual = l || null;
  const v = l || {};
  for (const c of CAMPOS) $(`f-${c.clave}`).value = v[c.clave] ?? '';
  for (const d of DIETAS) $(`f-${d.clave}`).value = v[d.clave] ?? '';
  $('f-verificacion').value = v.verificacion || 'autodeclarado';
  $('f-alerta-tipo').value = v.alerta_tipo || '';
  $('f-alerta').value = v.alerta || '';
  $('f-lat').value = v.lat ?? '';
  $('f-lng').value = v.lng ?? '';
  $('f-activo').checked = l ? !!v.activo : true;
  $('editor-titulo').textContent = l ? l.nombre : 'Nuevo local';
  $('borrar').hidden = !l;
  $('ver-en-app').hidden = !l || !l.activo;
  if (l) $('ver-en-app').href = `/restaurante/${encodeURIComponent(l.id)}`;
  $('editor-error').hidden = true;
  $('estado-guardado').textContent = l ? `Última edición: ${fecha(l.actualizado)}` : '';
  $('sugerencias').innerHTML = '';
  $('autocompletar').disabled = !estado.google;
  $('autocompletar').title = estado.google ? '' : 'Falta configurar GOOGLE_MAPS_API_KEY en Cloudflare';
  $('editor-vacio').hidden = true;
  $('form-local').hidden = false;
  $('tab-locales').classList.add('editando');
  $('editor').scrollTop = 0;
  history.replaceState(null, '', l ? `?local=${encodeURIComponent(l.id)}` : location.pathname);
  pintarLista();
  ubicarEnMapa();
  if (!l) $('f-nombre').focus();
}

$('cerrar-editor').onclick = () => $('tab-locales').classList.remove('editando');

function leerFormulario() {
  const v = {};
  for (const c of CAMPOS) v[c.clave] = $(`f-${c.clave}`).value.trim();
  for (const d of DIETAS) v[d.clave] = $(`f-${d.clave}`).value || null;
  v.verificacion = $('f-verificacion').value;
  v.alerta_tipo = $('f-alerta-tipo').value;
  v.alerta = $('f-alerta').value;
  v.lat = $('f-lat').value.trim();
  v.lng = $('f-lng').value.trim();
  v.activo = $('f-activo').checked;
  v.place_id = estado.placeId ?? estado.actual?.place_id ?? null;
  return v;
}

$('form-local').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = $('guardar');
  btn.disabled = true;
  $('editor-error').hidden = true;
  $('estado-guardado').textContent = 'Guardando…';
  try {
    const datos = leerFormulario();
    const l = estado.actual
      ? await api(`/api/admin/locales/${encodeURIComponent(estado.actual.id)}`, { method: 'PUT', body: datos })
      : await api('/api/admin/locales', { method: 'POST', body: datos });
    const i = estado.locales.findIndex(x => x.id === l.id);
    if (i >= 0) estado.locales[i] = l; else estado.locales.push(l);
    estado.locales.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    estado.placeId = undefined;
    editar(l);
    $('estado-guardado').textContent = 'Guardado ✓';
  } catch (err) {
    $('editor-error').textContent = err.message;
    $('editor-error').hidden = false;
    $('estado-guardado').textContent = '';
  } finally {
    btn.disabled = false;
  }
});

$('borrar').onclick = async () => {
  const l = estado.actual;
  if (!l) return;
  if (!confirm(`¿Borrar "${l.nombre}" para siempre?\n\nSi solo querés que no aparezca en la app, destildá "Visible en la app" y guardá.`)) return;
  try {
    await api(`/api/admin/locales/${encodeURIComponent(l.id)}`, { method: 'DELETE' });
    estado.locales = estado.locales.filter(x => x.id !== l.id);
    estado.actual = null;
    $('form-local').hidden = true;
    $('editor-vacio').hidden = false;
    $('tab-locales').classList.remove('editando');
    history.replaceState(null, '', location.pathname);
    pintarLista();
  } catch (err) {
    $('editor-error').textContent = err.message;
    $('editor-error').hidden = false;
  }
};

// ---------------- autocompletar desde Google ----------------

$('autocompletar').onclick = async () => {
  const nombre = $('f-nombre').value.trim();
  if (!nombre) { $('f-nombre').focus(); return; }
  const btn = $('autocompletar');
  btn.disabled = true;
  $('sugerencias').innerHTML = '<p class="mensaje">Buscando en Google Maps…</p>';
  try {
    const r = await api('/api/admin/autocompletar', {
      method: 'POST',
      body: { nombre, direccion: $('f-direccion').value, barrio: $('f-barrio').value },
    });
    estado.sugerencias = r.sugerencias;
    if (!r.sugerencias.length) {
      $('sugerencias').innerHTML = '<p class="mensaje">Google no encontró ese local. Probá agregando la dirección.</p>';
      return;
    }
    $('sugerencias').innerHTML = r.sugerencias.map((s, i) => `
      <div class="sugerencia">
        <div>
          <strong>${esc(s.nombre_google)}</strong>
          <div class="s">${esc([s.direccion, s.barrio].filter(Boolean).join(' · '))}</div>
          ${s.estado && s.estado !== 'OPERATIONAL' ? `<div class="alerta">Google lo marca como ${s.estado === 'CLOSED_PERMANENTLY' ? 'cerrado definitivamente' : 'cerrado temporalmente'}</div>` : ''}
        </div>
        <button type="button" class="btn" data-usar="${i}">Usar</button>
      </div>`).join('');
  } catch (err) {
    $('sugerencias').innerHTML = `<p class="mensaje error">${esc(err.message)}</p>`;
  } finally {
    btn.disabled = false;
  }
};

$('sugerencias').addEventListener('click', e => {
  const b = e.target.closest('[data-usar]');
  if (!b) return;
  const s = estado.sugerencias[Number(b.dataset.usar)];
  const pisar = $('pisar').checked;
  const completados = [];
  for (const c of ['direccion', 'barrio', 'telefono', 'web', 'horario']) {
    const campo = $(`f-${c}`);
    if (s[c] && (pisar || !campo.value.trim())) { campo.value = s[c]; completados.push(c); }
  }
  if (s.lat != null && (pisar || !$('f-lat').value)) {
    $('f-lat').value = s.lat; $('f-lng').value = s.lng; completados.push('ubicación');
    ubicarEnMapa(true);
  }
  estado.placeId = s.place_id;
  $('sugerencias').innerHTML = `<p class="mensaje">${completados.length
    ? `Completé: ${esc(completados.join(', '))}. Revisá y tocá Guardar.`
    : 'No había campos vacíos para completar. Tildá "Reemplazar" si querés pisarlos.'}</p>`;
});

// ---------------- mini mapa ----------------

let miniMapa = null, pin = null;

function ubicarEnMapa(volar = false) {
  const lat = parseFloat(String($('f-lat').value).replace(',', '.'));
  const lng = parseFloat(String($('f-lng').value).replace(',', '.'));
  const hay = Number.isFinite(lat) && Number.isFinite(lng);
  if (!miniMapa) {
    miniMapa = new maplibregl.Map({
      container: 'mini-mapa',
      style: 'https://tiles.openfreemap.org/styles/positron',
      center: hay ? [lng, lat] : CENTRO,
      zoom: hay ? 15 : 11,
      attributionControl: { compact: true },
    });
    miniMapa.addControl(new maplibregl.NavigationControl({ showCompass: false }));
    pin = new maplibregl.Marker({ color: '#0F5C3F', draggable: true });
    pin.on('dragend', () => {
      const p = pin.getLngLat();
      $('f-lat').value = p.lat.toFixed(7);
      $('f-lng').value = p.lng.toFixed(7);
    });
    miniMapa.on('click', ev => {
      pin.setLngLat(ev.lngLat).addTo(miniMapa);
      $('f-lat').value = ev.lngLat.lat.toFixed(7);
      $('f-lng').value = ev.lngLat.lng.toFixed(7);
    });
  }
  miniMapa.resize();
  if (hay) {
    pin.setLngLat([lng, lat]).addTo(miniMapa);
    miniMapa[volar ? 'flyTo' : 'jumpTo']({ center: [lng, lat], zoom: 15 });
  } else {
    pin.remove();
    miniMapa.jumpTo({ center: CENTRO, zoom: 11 });
  }
}

for (const id of ['f-lat', 'f-lng']) $(id).addEventListener('change', () => ubicarEnMapa(true));

// ---------------- reportes ----------------

async function cargarReportes() {
  try {
    const lista = await api('/api/admin/reportes');
    const pendientes = lista.filter(r => !r.resuelto).length;
    $('cuenta-reportes').textContent = pendientes || '';
    $('lista-reportes').innerHTML = lista.map(r => `
      <li class="reporte ${r.resuelto ? 'resuelto' : ''}">
        <div class="cab">
          <strong>${r.local_id
            ? `<a href="?local=${encodeURIComponent(r.local_id)}" data-abrir="${esc(r.local_id)}">${esc(r.local_nombre || 'Local borrado')}</a>`
            : 'Sugerencia general'}</strong>
          <span class="s">${esc(fecha(r.creado))}</span>
        </div>
        <p>${esc(r.mensaje)}</p>
        ${r.contacto ? `<p class="s">Contacto: ${esc(r.contacto)}</p>` : ''}
        <button class="btn secundario" data-resolver="${r.id}" data-valor="${r.resuelto ? 0 : 1}">
          ${r.resuelto ? 'Reabrir' : 'Marcar como resuelto'}</button>
      </li>`).join('') || '<li class="vacio">No hay reportes todavía.</li>';
  } catch { /* la sesión se maneja en api() */ }
}

$('lista-reportes').addEventListener('click', async e => {
  const abrir = e.target.closest('[data-abrir]');
  if (abrir) {
    e.preventDefault();
    document.querySelector('[data-tab="locales"]').click();
    editar(estado.locales.find(l => l.id === abrir.dataset.abrir));
    return;
  }
  const b = e.target.closest('[data-resolver]');
  if (!b) return;
  b.disabled = true;
  await api(`/api/admin/reportes/${b.dataset.resolver}`, { method: 'PUT', body: { resuelto: b.dataset.valor === '1' } });
  cargarReportes();
});

// ---------------- reseñas ----------------

async function cargarResenas() {
  try {
    const lista = await api('/api/admin/resenas');
    $('cuenta-resenas').textContent = lista.length || '';
    $('lista-resenas').innerHTML = lista.map(r => `
      <li class="reporte ${r.visible ? '' : 'resuelto'}">
        <div class="cab">
          <strong><a href="/restaurante/${encodeURIComponent(r.local_id)}" target="_blank" rel="noopener">${esc(r.local_nombre)}</a></strong>
          <span class="s">${r.visible ? '' : 'Oculta · '}${esc(fecha(r.creado))}</span>
        </div>
        <p><strong>${r.puntaje} de 5</strong> · ${esc(r.nombre)}</p>
        <p>${esc(r.comentario)}</p>
        <button class="btn secundario" data-resena="${r.id}" data-valor="${r.visible ? 0 : 1}">${r.visible ? 'Ocultar' : 'Volver a mostrar'}</button>
      </li>`).join('') || '<li class="vacio">No hay reseñas todavía.</li>';
  } catch { /* la sesión se maneja en api() */ }
}

$('lista-resenas').addEventListener('click', async e => {
  const b = e.target.closest('[data-resena]');
  if (!b) return;
  b.disabled = true;
  await api(`/api/admin/resenas/${b.dataset.resena}`, { method: 'PUT', body: { visible: b.dataset.valor === '1' } });
  cargarResenas();
});

// ---------------- utilidades ----------------

function fecha(s) {
  if (!s) return '';
  const d = new Date(s.replace(' ', 'T') + 'Z'); // D1 guarda UTC
  return d.toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' });
}

// ---------------- arranque ----------------

armarFormulario();
entrar().catch(mostrarLogin);
