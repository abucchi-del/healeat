#!/usr/bin/env python3
"""Genera una migración SQL con altas, cambios o bajas de locales.

Así se cargan cambios sin pasar por el admin: el archivo queda en migrations/,
se sube a GitHub y Cloudflare lo aplica solo en el próximo despliegue.

Uso:
    python3 scripts/cambios.py cambios.json "agregar-sintaxis-urquiza"

Formato de cambios.json (una lista; cada elemento es una acción):

    [
      {"accion": "agregar", "nombre": "Nuevo Local", "direccion": "Gorriti 1234",
       "barrio": "Palermo", "celiaco": "100", "lat": -34.58, "lng": -58.43,
       "horario": "Lunes a Domingo: 9 a 20 h", "telefono": "+54 11 1234-5678"},

      {"accion": "actualizar", "nombre": "Sintaxis", "direccion": "Nicaragua 4849",
       "cambios": {"telefono": "+54 11 5653-5755", "horario": "..."}},

      {"accion": "ocultar", "nombre": "Lado V", "direccion": "Honduras 4969"},
      {"accion": "mostrar", "nombre": "Lado V", "direccion": "Honduras 4969"}
    ]

Para avisar a los usuarios de un posible cierre, "actualizar" con
{"alerta_tipo": "cierre", "alerta": "texto"} ("dato" para otras advertencias; "" lo saca).

"actualizar", "ocultar" y "mostrar" encuentran el local por nombre + dirección
(sin importar mayúsculas), así funcionan también con locales cargados desde el admin.
"""
import json
import re
import sys
import unicodedata
import uuid
from pathlib import Path

NS = uuid.UUID('6f1b8c1e-4a52-4c8e-9a7e-1e2a3c4d5e6f')  # el mismo que csv_a_sql.py
DIETAS = {'celiaco', 'vegano', 'vegetariano', 'keto', 'sin_lactosa',
          'sin_azucar', 'kosher', 'halal', 'organico'}
TEXTO = {'nombre', 'direccion', 'barrio', 'descripcion', 'horario', 'telefono',
         'instagram', 'web', 'carta', 'place_id', 'verificacion', 'alerta', 'alerta_tipo'}
NUMEROS = {'lat', 'lng'}
MIGRACIONES = Path(__file__).resolve().parent.parent / 'migrations'


def q(v):
    if v is None or str(v).strip() == '':
        return 'NULL'
    return "'" + str(v).strip().replace("'", "''") + "'"


def valor(campo, v):
    if campo in DIETAS:
        v = (str(v).strip().lower() if v is not None else '')
        if v not in ('', '100', 'opciones'):
            sys.exit(f'Valor inválido para {campo}: {v!r} (usar "100", "opciones" o "")')
        return q(v)
    if campo in NUMEROS:
        if v in (None, ''):
            return 'NULL'
        return repr(float(str(v).replace(',', '.')))
    if campo == 'verificacion' and v not in ('autodeclarado', 'verificado'):
        sys.exit(f'verificacion debe ser "autodeclarado" o "verificado", no {v!r}')
    if campo == 'alerta_tipo' and v not in ('', None, 'cierre', 'dato'):
        sys.exit(f'alerta_tipo debe ser "cierre" o "dato", no {v!r}')
    if campo in TEXTO:
        return q(v)
    sys.exit(f'Campo desconocido: {campo}')


def donde(a):
    if not a.get('nombre') or 'direccion' not in a:
        sys.exit(f'Falta nombre o direccion para ubicar el local: {a}')
    return (f"lower(nombre) = lower({q(a['nombre'])}) AND "
            f"lower(coalesce(direccion, '')) = lower({q(a.get('direccion') or '')})")


def sql(a):
    acc = a.get('accion')
    if acc == 'agregar':
        campos = {k: v for k, v in a.items() if k != 'accion'}
        if not campos.get('nombre'):
            sys.exit('Para agregar hace falta el nombre')
        lid = str(uuid.uuid5(NS, campos['nombre'].strip().lower() + '|' + (campos.get('direccion') or '').strip().lower()))
        cols = ['id'] + list(campos)
        vals = [q(lid)] + [valor(k, v) for k, v in campos.items()]
        return (f"INSERT INTO locales ({', '.join(cols)}) SELECT {', '.join(vals)} "
                f"WHERE NOT EXISTS (SELECT 1 FROM locales WHERE {donde(campos)});")
    if acc == 'actualizar':
        cambios = a.get('cambios') or {}
        if not cambios:
            sys.exit(f'"actualizar" sin cambios: {a}')
        sets = ', '.join(f'{k} = {valor(k, v)}' for k, v in cambios.items())
        return f"UPDATE locales SET {sets}, actualizado = datetime('now') WHERE {donde(a)};"
    if acc in ('ocultar', 'mostrar'):
        return (f"UPDATE locales SET activo = {0 if acc == 'ocultar' else 1}, "
                f"actualizado = datetime('now') WHERE {donde(a)};")
    sys.exit(f'Acción desconocida: {acc!r} (usar agregar, actualizar, ocultar o mostrar)')


def slug(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '_', s).strip('_')[:50] or 'cambios'


def main(origen, descripcion):
    acciones = json.loads(Path(origen).read_text(encoding='utf-8'))
    if isinstance(acciones, dict):
        acciones = [acciones]
    numeros = [int(m.group(1)) for f in MIGRACIONES.glob('*.sql') if (m := re.match(r'(\d+)_', f.name))]
    siguiente = (max(numeros) if numeros else 0) + 1
    destino = MIGRACIONES / f'{siguiente:04d}_{slug(descripcion)}.sql'
    lineas = [f'-- {descripcion}', '-- Generado con scripts/cambios.py', '']
    lineas += [sql(a) for a in acciones]
    destino.write_text('\n'.join(lineas) + '\n', encoding='utf-8')
    print(f'{len(acciones)} cambio(s) -> {destino.relative_to(MIGRACIONES.parent)}')


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
