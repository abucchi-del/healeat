#!/usr/bin/env python3
"""Arma un único HTML para ver la app pública con doble clic, sin servidor.

Uso: python3 scripts/vista_previa.py salida.html

Los locales van adentro del archivo (salen de migrations/). No incluye el admin
ni guarda reportes: para eso hace falta la app publicada.
"""
import json, re, sqlite3, sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
PUB = RAIZ / 'public'

db = sqlite3.connect(':memory:')
db.row_factory = sqlite3.Row
for m in sorted((RAIZ / 'migrations').glob('*.sql')):
    db.executescript(m.read_text(encoding='utf-8'))
filas = [dict(r) for r in db.execute('SELECT * FROM locales WHERE activo = 1 ORDER BY nombre COLLATE NOCASE')]


def cambiar(txt, viejo, nuevo):
    if viejo not in txt:
        sys.exit(f'No encontré en el código: {viejo!r}')
    return txt.replace(viejo, nuevo)


js = (PUB / 'app.js').read_text(encoding='utf-8')
js = cambiar(js, "import { DIETAS, NIVELES, esc } from './dietas.js';", '')
js = cambiar(js, "location.pathname.replace", "location.hash.slice(1).replace")
js = cambiar(js, "history.pushState({}, '', href)", "history.pushState({}, '', '#' + href)")
dietas = re.sub(r'^export ', '', (PUB / 'dietas.js').read_text(encoding='utf-8'), flags=re.M)
datos = json.dumps(filas, ensure_ascii=False).replace('<', '\\u003c')
api = """
const LOCALES = %s;
const respuesta = (d, s = 200) => new Response(JSON.stringify(d), { status: s });
async function apiPrevia(ruta) {
  return ruta === '/api/locales' ? respuesta(LOCALES)
    : respuesta({ error: 'Esto es una vista previa: los mensajes no se envían.' }, 503);
}
""" % datos
js = js.replace('await fetch(', 'await apiPrevia(')

html = (PUB / 'index.html').read_text(encoding='utf-8')
css = (PUB / 'estilos.css').read_text(encoding='utf-8')
html = re.sub(r'\s*<link rel="(manifest|icon)"[^>]*>', '', html)
html = cambiar(html, '<link rel="stylesheet" href="/estilos.css">', f'<style>\n{css}</style>')
html = cambiar(html, '<script type="module" src="/app.js"></script>',
               f'<script type="module">\n{dietas}\n{api}\n{js}</script>')
Path(sys.argv[1]).write_text(html, encoding='utf-8')
print(f'{len(filas)} locales -> {sys.argv[1]}')
