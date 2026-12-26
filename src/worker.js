// HealEat — API en Cloudflare Workers + D1.
// Todo lo que no empieza con /api lo sirven los archivos de /public.

const DIETAS = ['celiaco', 'vegano', 'vegetariano', 'keto', 'sin_lactosa',
  'sin_azucar', 'kosher', 'halal', 'organico'];
const TEXTO = ['nombre', 'direccion', 'barrio', 'descripcion', 'horario',
  'telefono', 'instagram', 'web', 'carta', 'place_id'];
const COLUMNAS_PUBLICAS = ['id', ...TEXTO.filter(c => c !== 'place_id'), ...DIETAS,
  'lat', 'lng', 'verificacion', 'alerta', 'alerta_tipo', 'actualizado'];
const SESION_DIAS = 7;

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
  }

  throw new ErrorHttp(404, 'No encontrado');
}

// ======================= público =======================

async function listarPublicos(env) {
  const { results } = await env.DB
    .prepare(`SELECT ${COLUMNAS_PUBLICAS.join(', ')} FROM locales WHERE activo = 1 ORDER BY nombre COLLATE NOCASE`)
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
  for (const c of TEXTO) v[c] = limpiar(b[c], c === 'descripcion' || c === 'horario' ? 600 : 300);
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
