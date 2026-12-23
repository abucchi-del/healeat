-- Esquema inicial de HealEat.

CREATE TABLE IF NOT EXISTS locales (
  id            TEXT PRIMARY KEY,
  nombre        TEXT NOT NULL,
  direccion     TEXT,
  barrio        TEXT,
  descripcion   TEXT,
  horario       TEXT,
  telefono      TEXT,
  instagram     TEXT,
  web           TEXT,
  carta         TEXT,
  -- Dietas: '100' = cocina 100% dedicada, 'opciones' = tiene opciones, NULL = no aplica
  celiaco       TEXT CHECK (celiaco     IN ('100','opciones')),
  vegano        TEXT CHECK (vegano      IN ('100','opciones')),
  vegetariano   TEXT CHECK (vegetariano IN ('100','opciones')),
  keto          TEXT CHECK (keto        IN ('100','opciones')),
  sin_lactosa   TEXT CHECK (sin_lactosa IN ('100','opciones')),
  sin_azucar    TEXT CHECK (sin_azucar  IN ('100','opciones')),
  kosher        TEXT CHECK (kosher      IN ('100','opciones')),
  halal         TEXT CHECK (halal       IN ('100','opciones')),
  organico      TEXT CHECK (organico    IN ('100','opciones')),
  lat           REAL,
  lng           REAL,
  -- autodeclarado = lo dice el local; verificado = lo comprobamos nosotros
  verificacion  TEXT NOT NULL DEFAULT 'autodeclarado' CHECK (verificacion IN ('autodeclarado','verificado')),
  place_id      TEXT,
  activo        INTEGER NOT NULL DEFAULT 1,
  creado        TEXT NOT NULL DEFAULT (datetime('now')),
  actualizado   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_locales_activo ON locales (activo);
CREATE INDEX IF NOT EXISTS idx_locales_nombre ON locales (nombre);

-- "¿Algún dato está mal? Avisanos"
CREATE TABLE IF NOT EXISTS reportes (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  local_id  TEXT REFERENCES locales (id) ON DELETE SET NULL,
  mensaje   TEXT NOT NULL,
  contacto  TEXT,
  resuelto  INTEGER NOT NULL DEFAULT 0,
  creado    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_reportes_resuelto ON reportes (resuelto, creado);
