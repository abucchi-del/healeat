// HealEat — API en Cloudflare Workers + D1.
// Todo lo que no empieza con /api lo sirven los archivos de /public.

const DIETAS = ['celiaco', 'vegano', 'vegetariano', 'keto', 'sin_lactosa',
  'sin_azucar', 'kosher', 'halal', 'organico'];
const TEXTO = ['nombre', 'direccion', 'barrio', 'descripcion', 'horario',
  'telefono', 'instagram', 'web', 'carta', 'place_id'];
const COLUMNAS_PUBLICAS = ['id', ...TEXTO.filter(c => c !== 'place_id'), ...DIETAS,
  'lat', 'lng', 'verificacion', 'alerta', 'alerta_tipo', 'actualizado'];
const SESION_DIAS = 7;
const LARGO = { descripcion: 600, horario: 600, carta: 2000, web: 2000, instagram: 2000 }; // el resto, 300
const RESENAS_PROPIAS = 10;   // con esta cantidad de reseñas nuestras dejan de mostrarse las de Google
const CUPO_GOOGLE = 950;      // consultas por mes (Google regala 1.000)
const RESENAS_POR_DIA = 10;   // máximo por conexión

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    try {
      return await rutear(req, env, url);
    } catch (err) {
      if (err instanceof ErrorHttp) return json({ error: err.message }, err.status);
      console.error(err);
      return json({ error: 'Error interno' }, 500);
    }
  },
};

class ErrorHttp extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function rutear(req, env, url) {
  const p = url.pathname.replace(/\/+$/, '');
  const m = req.method;

  // ---------- público ----------
  if (p === '/api/locales' && m === 'GET') return listarPublicos(env);
  let r = p.match(/^\/api\/locales\/([\w-]+)$/);
  if (r && m === 'GET') return verPublico(env, r[1]);
  r = p.match(/^\/api\/locales\/([\w-]+)\/resenas$/);
  if (r && m === 'GET') return listarResenas(env, r[1]);
  if (r && m === 'POST') return crearResena(req, env, r[1]);
  r = p.match(/^\/api\/locales\/([\w-]+)\/google$/);
  if (r && m === 'GET') return resenasGoogle(env, r[1]);
  if (p === '/api/reportes' && m === 'POST') return crearReporte(req, env);

  // ---------- sesión ----------
  if (p === '/api/admin/login' && m === 'POST') return login(req, env);
  if (p === '/api/admin/logout' && m === 'POST') return logout();
  if (p === '/api/admin/sesion' && m === 'GET') {
    const s = await sesion(req, env);
    return json({ ok: !!s, email: s?.e || null, google: !!env.GOOGLE_MAPS_API_KEY });
  }

  // ---------- admin (requiere sesión) ----------
  if (p.startsWith('/api/admin/')) {
    if (!(await sesion(req, env))) throw new ErrorHttp(401, 'Iniciá sesión');
    if (m !== 'GET' && !(req.headers.get('content-type') || '').includes('application/json')) {
      throw new ErrorHttp(415, 'Se espera JSON');
    }
    if (p === '/api/admin/locales' && m === 'GET') return listarAdmin(env);
    if (p === '/api/admin/locales' && m === 'POST') return guardarLocal(req, env, null);
    r = p.match(/^\/api\/admin\/locales\/([\w-]+)$/);
    if (r && m === 'PUT') return guardarLocal(req, env, r[1]);
    if (r && m === 'DELETE') return borrarLocal(env, r[1]);
    if (p === '/api/admin/autocompletar' && m === 'POST') return autocompletar(req, env);
    if (p === '/api/admin/reportes' && m === 'GET') return listarReportes(env);
    r = p.match(/^\/api\/admin\/reportes\/(\d+)$/);
    if (r && m === 'PUT') return actualizarReporte(req, env, r[1]);
    if (p === '/api/admin/resenas' && m === 'GET') return listarResenasAdmin(env);
    r = p.match(/^\/api\/admin\/resenas\/(\d+)$/);
    if (r && m === 'PUT') return moderarResena(req, env, r[1]);
  }

  throw new ErrorHttp(404, 'No encontrado');
}

// ======================= público =======================

async function listarPublicos(env) {
  const { results } = await env.DB
    .prepare(`SELECT ${COLUMNAS_PUBLICAS.map(c => `l.${c}`).join(', ')}, r.puntaje, r.resenas
      FROM locales l LEFT JOIN (
        SELECT local_id, round(avg(puntaje), 1) AS puntaje, count(*) AS resenas
        FROM resenas WHERE visible = 1 GROUP BY local_id
      ) r ON r.local_id = l.id
      WHERE l.activo = 1 ORDER BY l.nombre COLLATE NOCASE`)
    .all();
  return json(results, 200, { 'cache-control': 'public, max-age=60' });
}

async function verPublico(env, id) {
  const row = await env.DB
    .prepare(`SELECT ${COLUMNAS_PUBLICAS.join(', ')} FROM locales WHERE id = ? AND activo = 1`)
    .bind(id).first();
  if (!row) throw new ErrorHttp(404, 'Local no encontrado');
  return json(row);
}

async function crearReporte(req, env) {
  const b = await cuerpo(req);
  const mensaje = limpiar(b.mensaje, 2000);
  if (!mensaje || mensaje.length < 5) throw new ErrorHttp(400, 'Contanos qué dato está mal');
  const localId = limpiar(b.local_id, 64);
  await env.DB.prepare('INSERT INTO reportes (local_id, mensaje, contacto) VALUES (?, ?, ?)')
    .bind(localId, mensaje, limpiar(b.contacto, 200)).run();
  return json({ ok: true }, 201);
}

// ======================= reseñas =======================

async function resumenResenas(env, id) {
  return env.DB.prepare(`SELECT round(avg(puntaje), 1) AS puntaje, count(*) AS total
    FROM resenas WHERE local_id = ? AND visible = 1`).bind(id).first();
}

async function listarResenas(env, id) {
  const [resumen, { results }] = await Promise.all([
    resumenResenas(env, id),
    env.DB.prepare(`SELECT id, nombre, puntaje, comentario, creado FROM resenas
      WHERE local_id = ? AND visible = 1 ORDER BY creado DESC, id DESC LIMIT 100`).bind(id).all(),
  ]);
  return json({ ...resumen, resenas: results, google: !!env.GOOGLE_MAPS_API_KEY && resumen.total < RESENAS_PROPIAS });
}

async function crearResena(req, env, id) {
  if (!(req.headers.get('content-type') || '').includes('application/json')) throw new ErrorHttp(415, 'Se espera JSON');
  const b = await cuerpo(req);
  if (b.sitio) return json({ ok: true }, 201); // campo trampa: solo lo completan los bots
  const nombre = limpiar(b.nombre, 40), comentario = limpiar(b.comentario, 1000);
  const puntaje = Number(b.puntaje), dispositivo = limpiar(b.dispositivo, 64);
  if (![1, 2, 3, 4, 5].includes(puntaje)) throw new ErrorHttp(400, 'Elegí de 1 a 5 estrellas');
  if (!nombre) throw new ErrorHttp(400, 'Poné tu nombre');
  if (!comentario || comentario.length < 5) throw new ErrorHttp(400, 'Contanos un poco más');
  if (!dispositivo || dispositivo.length < 16) throw new ErrorHttp(400, 'No se pudo enviar. Recargá la página.');
  if (!(await env.DB.prepare('SELECT 1 FROM locales WHERE id = ? AND activo = 1').bind(id).first())) {
    throw new ErrorHttp(404, 'Local no encontrado');
  }
  const origen = await huella(env, `ip:${req.headers.get('cf-connecting-ip') || ''}`);
  const { n } = await env.DB.prepare(`SELECT count(*) AS n FROM resenas
    WHERE origen = ? AND creado > datetime('now', '-1 day')`).bind(origen).first();
  if (n >= RESENAS_POR_DIA) throw new ErrorHttp(429, 'Ya se enviaron muchas reseñas desde tu conexión. Probá mañana.');
  // Si ya opinó sobre este local, se reemplaza su reseña (y si estaba oculta, sigue oculta).
  await env.DB.prepare(`INSERT INTO resenas (local_id, nombre, puntaje, comentario, dispositivo, origen)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (local_id, dispositivo) DO UPDATE SET nombre = excluded.nombre, puntaje = excluded.puntaje,
      comentario = excluded.comentario, origen = excluded.origen, creado = datetime('now')`)
    .bind(id, nombre, puntaje, comentario, await huella(env, `d:${dispositivo}`), origen).run();
  return json({ ok: true }, 201);
}

async function huella(env, texto) {
  const f = await crypto.subtle.sign('HMAC', await claveHmac(env.SESSION_SECRET || 'healeat'), new TextEncoder().encode(texto));
  return b64url(new Uint8Array(f)).slice(0, 24);
}

// Puntaje y hasta 5 reseñas de Google Maps, siempre en vivo: sus condiciones no
// permiten guardarlos (solo el place_id). Sin API key o sin cupo, no se muestran.
async function resenasGoogle(env, id) {
  const nada = json({ disponible: false }, 200, { 'cache-control': 'no-store' });
  if (!env.GOOGLE_MAPS_API_KEY) return nada;
  const l = await env.DB.prepare('SELECT nombre, direccion, lat, lng, place_id FROM locales WHERE id = ? AND activo = 1')
    .bind(id).first();
  if (!l || (await resumenResenas(env, id)).total >= RESENAS_PROPIAS) return nada;
  const placeId = l.place_id || await buscarPlaceId(env, id, l);
  if (!placeId) return nada;

  const cupo = await env.DB.prepare(`INSERT INTO google_uso (mes, consultas) VALUES (strftime('%Y-%m', 'now'), 1)
    ON CONFLICT (mes) DO UPDATE SET consultas = consultas + 1 WHERE consultas < ${CUPO_GOOGLE} RETURNING consultas`).first();
  if (!cupo) return nada;

  const res = await fetch(`${urlPlaces(env)}/v1/places/${encodeURIComponent(placeId)}?languageCode=es`, {
    headers: { 'x-goog-api-key': env.GOOGLE_MAPS_API_KEY, 'x-goog-fieldmask': 'rating,userRatingCount,reviews,googleMapsUri' },
  });
  if (!res.ok) { console.error('Places reseñas', res.status, await res.text()); return nada; }
  const g = await res.json();
  return json({
    disponible: true,
    puntaje: g.rating ?? null,
    total: g.userRatingCount ?? 0,
    maps: g.googleMapsUri || '',
    resenas: (g.reviews || []).slice(0, 5).map(x => ({
      nombre: x.authorAttribution?.displayName || 'Usuario de Google',
      perfil: x.authorAttribution?.uri || '',
      foto: x.authorAttribution?.photoUri || '',
      puntaje: x.rating ?? null,
      comentario: x.text?.text || x.originalText?.text || '',
      cuando: x.relativePublishTimeDescription || '',
      maps: x.googleMapsUri || '',
    })),
  }, 200, { 'cache-control': 'no-store' });
}

function urlPlaces(env) { return env.PLACES_URL || 'https://places.googleapis.com'; } // PLACES_URL: solo para pruebas

// Pedir solo el id es gratis. Se busca a pocas cuadras del pin para no traer otra sede.
async function buscarPlaceId(env, id, l) {
  if (l.lat == null || l.lng == null) return null;
  const d = 0.0025;
  const res = await fetch(`${urlPlaces(env)}/v1/places:searchText`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GOOGLE_MAPS_API_KEY, 'x-goog-fieldmask': 'places.id' },
    body: JSON.stringify({
      textQuery: [l.nombre, l.direccion].filter(Boolean).join(', '), regionCode: 'AR', pageSize: 1,
      locationRestriction: { rectangle: {
        low: { latitude: l.lat - d, longitude: l.lng - d }, high: { latitude: l.lat + d, longitude: l.lng + d },
      } },
    }),
  });
  if (!res.ok) { console.error('Places id', res.status, await res.text()); return null; }
  const placeId = (await res.json()).places?.[0]?.id || null;
  if (placeId) await env.DB.prepare('UPDATE locales SET place_id = ? WHERE id = ?').bind(placeId, id).run();
  return placeId;
}

async function listarResenasAdmin(env) {
  const { results } = await env.DB.prepare(`
    SELECT r.id, r.local_id, r.nombre, r.puntaje, r.comentario, r.visible, r.creado, l.nombre AS local_nombre
    FROM resenas r JOIN locales l ON l.id = r.local_id
    ORDER BY r.creado DESC, r.id DESC LIMIT 500`).all();
  return json(results);
}

async function moderarResena(req, env, id) {
  const b = await cuerpo(req);
  await env.DB.prepare('UPDATE resenas SET visible = ? WHERE id = ?').bind(b.visible ? 1 : 0, Number(id)).run();
  return json({ ok: true });
}

// ======================= sesión =======================

async function login(req, env) {
  if (!env.ADMIN_EMAIL || !env.ADMIN_PASSWORD || !env.SESSION_SECRET) {
    throw new ErrorHttp(500, 'Faltan configurar ADMIN_EMAIL, ADMIN_PASSWORD y SESSION_SECRET');
  }
  const b = await cuerpo(req);
  const emailOk = igualSeguro(String(b.email || '').trim().toLowerCase(), env.ADMIN_EMAIL.trim().toLowerCase());
  const passOk = igualSeguro(String(b.password || ''), env.ADMIN_PASSWORD);
  if (!(emailOk & passOk)) {
    await new Promise(r => setTimeout(r, 600)); // frena intentos por fuerza bruta
    throw new ErrorHttp(401, 'Email o contraseña incorrectos');
  }
  const exp = Date.now() + SESION_DIAS * 864e5;
  const token = await firmar({ e: env.ADMIN_EMAIL, exp }, env.SESSION_SECRET);
  return json({ ok: true }, 200, {
    'set-cookie': `sesion=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESION_DIAS * 86400}`,
  });
}

function logout() {
  return json({ ok: true }, 200, {
    'set-cookie': 'sesion=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0',
  });
}

async function sesion(req, env) {
  if (!env.SESSION_SECRET) return null;
  const c = (req.headers.get('cookie') || '').match(/(?:^|;\s*)sesion=([^;]+)/);
  if (!c) return null;
  const datos = await verificar(c[1], env.SESSION_SECRET);
  return datos && datos.exp > Date.now() ? datos : null;
}

async function claveHmac(secreto) {
  return crypto.subtle.importKey('raw', new TextEncoder().encode(secreto),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function firmar(datos, secreto) {
  const cuerpoB64 = b64url(new TextEncoder().encode(JSON.stringify(datos)));
  const firma = await crypto.subtle.sign('HMAC', await claveHmac(secreto), new TextEncoder().encode(cuerpoB64));
  return `${cuerpoB64}.${b64url(new Uint8Array(firma))}`;
}

async function verificar(token, secreto) {
  const [c, f] = token.split('.');
  if (!c || !f) return null;
  const ok = await crypto.subtle.verify('HMAC', await claveHmac(secreto), deB64url(f), new TextEncoder().encode(c));
  if (!ok) return null;
  try { return JSON.parse(new TextDecoder().decode(deB64url(c))); } catch { return null; }
}

function b64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function deB64url(s) {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, ch => ch.charCodeAt(0));
}

function igualSeguro(a, b) {
  const ea = new TextEncoder().encode(a), eb = new TextEncoder().encode(b);
  let dif = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) dif |= (ea[i] || 0) ^ (eb[i] || 0);
  return dif === 0 ? 1 : 0;
}

// ======================= admin: locales =======================

async function listarAdmin(env) {
  const { results } = await env.DB
    .prepare('SELECT * FROM locales ORDER BY nombre COLLATE NOCASE').all();
  return json(results);
}

async function guardarLocal(req, env, id) {
  let b = await cuerpo(req);
  if (id) {
    // Edición parcial: lo que no viene en el pedido conserva su valor actual.
    const previo = await env.DB.prepare('SELECT * FROM locales WHERE id = ?').bind(id).first();
    if (!previo) throw new ErrorHttp(404, 'Local no encontrado');
    b = { ...previo, ...b };
  }
  const v = {};
  for (const c of TEXTO) v[c] = limpiar(b[c], LARGO[c] || 300);
  if (!v.nombre) throw new ErrorHttp(400, 'El nombre es obligatorio');
  for (const d of DIETAS) v[d] = ['100', 'opciones'].includes(b[d]) ? b[d] : null;
  v.lat = numero(b.lat, -90, 90);
  v.lng = numero(b.lng, -180, 180);
  v.verificacion = b.verificacion === 'verificado' ? 'verificado' : 'autodeclarado';
  v.alerta_tipo = ['cierre', 'dato'].includes(b.alerta_tipo) ? b.alerta_tipo : null;
  v.alerta = v.alerta_tipo ? limpiar(b.alerta, 300) : null;
  v.activo = b.activo === false || b.activo === 0 ? 0 : 1;

  const cols = Object.keys(v);
  const nuevo = !id;
  if (id) {
    const res = await env.DB
      .prepare(`UPDATE locales SET ${cols.map(c => `${c} = ?`).join(', ')}, actualizado = datetime('now') WHERE id = ?`)
      .bind(...cols.map(c => v[c]), id).run();
    if (!res.meta.changes) throw new ErrorHttp(404, 'Local no encontrado');
  } else {
    id = crypto.randomUUID();
    await env.DB
      .prepare(`INSERT INTO locales (id, ${cols.join(', ')}) VALUES (?, ${cols.map(() => '?').join(', ')})`)
      .bind(id, ...cols.map(c => v[c])).run();
  }
  const row = await env.DB.prepare('SELECT * FROM locales WHERE id = ?').bind(id).first();
  return json(row, nuevo ? 201 : 200);
}

async function borrarLocal(env, id) {
  const res = await env.DB.prepare('DELETE FROM locales WHERE id = ?').bind(id).run();
  if (!res.meta.changes) throw new ErrorHttp(404, 'Local no encontrado');
  return json({ ok: true });
}

// ======================= admin: reportes =======================

async function listarReportes(env) {
  const { results } = await env.DB.prepare(`
    SELECT r.*, l.nombre AS local_nombre
    FROM reportes r LEFT JOIN locales l ON l.id = r.local_id
    ORDER BY r.resuelto, r.creado DESC LIMIT 500`).all();
  return json(results);
}

async function actualizarReporte(req, env, id) {
  const b = await cuerpo(req);
  await env.DB.prepare('UPDATE reportes SET resuelto = ? WHERE id = ?')
    .bind(b.resuelto ? 1 : 0, Number(id)).run();
  return json({ ok: true });
}

// ======================= admin: autocompletar con Google =======================

async function autocompletar(req, env) {
  if (!env.GOOGLE_MAPS_API_KEY) {
    throw new ErrorHttp(501, 'Falta configurar GOOGLE_MAPS_API_KEY para autocompletar');
  }
  const b = await cuerpo(req);
  const consulta = [b.nombre, b.direccion, b.barrio, 'Ciudad Autónoma de Buenos Aires']
    .map(x => limpiar(x, 200)).filter(Boolean).join(', ');
  if (!b.nombre) throw new ErrorHttp(400, 'Escribí al menos el nombre del local');

  const campos = ['id', 'displayName', 'formattedAddress', 'addressComponents', 'location',
    'internationalPhoneNumber', 'websiteUri', 'regularOpeningHours', 'googleMapsUri',
    'businessStatus'].map(c => `places.${c}`).join(',');
  const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-goog-api-key': env.GOOGLE_MAPS_API_KEY,
      'x-goog-fieldmask': campos,
    },
    body: JSON.stringify({ textQuery: consulta, languageCode: 'es', regionCode: 'AR', maxResultCount: 3 }),
  });
  if (!res.ok) {
    console.error('Places', res.status, await res.text());
    throw new ErrorHttp(502, 'Google Maps no respondió bien. Revisá la API key.');
  }
  const datos = await res.json();
  const sugerencias = (datos.places || []).map(pl => {
    const comp = tipo => (pl.addressComponents || []).find(c => c.types?.includes(tipo))?.longText || '';
    const calle = [comp('route'), comp('street_number')].filter(Boolean).join(' ');
    return {
      place_id: pl.id,
      nombre_google: pl.displayName?.text || '',
      direccion: calle || (pl.formattedAddress || '').split(',')[0],
      barrio: comp('sublocality_level_1') || comp('neighborhood') || '',
      lat: pl.location?.latitude ?? null,
      lng: pl.location?.longitude ?? null,
      telefono: pl.internationalPhoneNumber || '',
      web: pl.websiteUri || '',
      horario: horarioEnTexto(pl.regularOpeningHours?.periods),
      maps: pl.googleMapsUri || '',
      estado: pl.businessStatus || '',
    };
  });
  return json({ consulta, sugerencias });
}

// Pasa los períodos de Google a "Lunes a Viernes: 9 a 20 h · Sábado: cerrado"
function horarioEnTexto(periods) {
  if (!periods?.length) return '';
  const nombres = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
  if (periods.length === 1 && !periods[0].close) return 'Lunes a Domingo: abierto las 24 h';
  const hora = t => (t.minute ? `${t.hour}.${String(t.minute).padStart(2, '0')}` : `${t.hour}`);
  const dias = Array.from({ length: 7 }, () => []);
  for (const pr of periods) {
    if (!pr.open || !pr.close) continue;
    const i = (pr.open.day + 6) % 7; // Google: 0 = domingo
    dias[i].push(`${hora(pr.open)} a ${hora(pr.close)}`);
  }
  const txt = dias.map(d => (d.length ? `${d.join(' y ')} h` : 'cerrado'));
  const partes = [];
  for (let i = 0; i < 7;) {
    let j = i;
    while (j + 1 < 7 && txt[j + 1] === txt[i]) j++;
    const etiqueta = i === j ? nombres[i] : j === i + 1 ? `${nombres[i]} y ${nombres[j]}` : `${nombres[i]} a ${nombres[j]}`;
    partes.push(`${etiqueta}: ${txt[i]}`);
    i = j + 1;
  }
  return partes.join(' · ');
}

// ======================= utilidades =======================

async function cuerpo(req) {
  try { return await req.json(); } catch { throw new ErrorHttp(400, 'JSON inválido'); }
}

function limpiar(v, max) {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s ? s.slice(0, max) : null;
}

function numero(v, min, max) {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...extra },
  });
}
