-- ocultar duplicados de campo bravo
-- Generado con scripts/cambios.py

UPDATE locales SET horario = 'Lunes: cerrado · Martes a Domingo: 11 a 0.30 h', actualizado = datetime('now') WHERE lower(nombre) = lower('Campo Bravo (Puerto Madero)') AND lower(coalesce(direccion, '')) = lower('Pierina Dealessi 340');
UPDATE locales SET activo = 0, actualizado = datetime('now') WHERE lower(nombre) = lower('CAMPOBRAVO Palermo') AND lower(coalesce(direccion, '')) = lower('Honduras 5600');
UPDATE locales SET activo = 0, actualizado = datetime('now') WHERE lower(nombre) = lower('CAMPOBRAVO Puerto Madero') AND lower(coalesce(direccion, '')) = lower('Pierina Dealessi 340');
