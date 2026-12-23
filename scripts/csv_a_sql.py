#!/usr/bin/env python3
"""Convierte el CSV de locales (separado por ;) en una migración SQL para D1.

Uso:
    python3 scripts/csv_a_sql.py datos/locales.csv migrations/0002_carga_inicial.sql

El id de cada local sale de su nombre y dirección (uuid5), así que volver a
generar la migración con el mismo CSV da los mismos ids.
"""
import csv
import sys
import uuid

NS = uuid.UUID('6f1b8c1e-4a52-4c8e-9a7e-1e2a3c4d5e6f')
DIETAS = ['celiaco', 'vegano', 'vegetariano', 'keto', 'sin_lactosa',
          'sin_azucar', 'kosher', 'halal', 'organico']
TEXTO = ['nombre', 'direccion', 'barrio', 'descripcion', 'horario',
         'telefono', 'instagram', 'web', 'carta']


def q(v):
    """Valor SQL: NULL si está vacío, si no string con comillas escapadas."""
    v = (v or '').strip()
    return 'NULL' if v == '' else "'" + v.replace("'", "''") + "'"


def num(v):
    v = (v or '').strip().replace(',', '.')
    try:
        return repr(float(v))
    except ValueError:
        return 'NULL'


def dieta(v):
    v = (v or '').strip().lower()
    return q(v) if v in ('100', 'opciones') else 'NULL'


def main(src, dst):
    filas = list(csv.DictReader(open(src, encoding='utf-8-sig'), delimiter=';'))
    cols = ['id'] + TEXTO + DIETAS + ['lat', 'lng', 'verificacion']
    out = ['-- Carga inicial de locales, generada con scripts/csv_a_sql.py', '']
    vistos = set()
    for f in filas:
        nombre = (f.get('nombre') or '').strip()
        if not nombre:
            continue
        lid = str(uuid.uuid5(NS, nombre.lower() + '|' + (f.get('direccion') or '').strip().lower()))
        if lid in vistos:
            continue
        vistos.add(lid)
        ver = (f.get('verificacion') or '').strip().lower()
        vals = ([q(lid)] + [q(f.get(c)) for c in TEXTO] + [dieta(f.get(d)) for d in DIETAS]
                + [num(f.get('latitud')), num(f.get('longitud')),
                   q(ver if ver in ('autodeclarado', 'verificado') else 'autodeclarado')])
        out.append(f"INSERT OR IGNORE INTO locales ({', '.join(cols)}) VALUES ({', '.join(vals)});")
    open(dst, 'w', encoding='utf-8').write('\n'.join(out) + '\n')
    print(f'{len(vistos)} locales -> {dst}')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
