-- Reseñas de los usuarios de HealEat. Las de Google no se guardan: se piden en vivo.
CREATE TABLE IF NOT EXISTS resenas (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  local_id     TEXT NOT NULL REFERENCES locales (id) ON DELETE CASCADE,
  nombre       TEXT NOT NULL,
  puntaje      INTEGER NOT NULL CHECK (puntaje BETWEEN 1 AND 5),
  comentario   TEXT NOT NULL,
  dispositivo  TEXT NOT NULL,  -- hash: una reseña por dispositivo y local
  origen       TEXT,           -- hash de la IP, para frenar el spam
  visible      INTEGER NOT NULL DEFAULT 1,
  creado       TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (local_id, dispositivo)
);
CREATE INDEX IF NOT EXISTS idx_resenas_local ON resenas (local_id, visible, creado);
CREATE INDEX IF NOT EXISTS idx_resenas_origen ON resenas (origen, creado);

-- Consultas de reseñas a Google por mes, para no pasar nunca el cupo gratis.
CREATE TABLE IF NOT EXISTS google_uso (
  mes        TEXT PRIMARY KEY,
  consultas  INTEGER NOT NULL DEFAULT 0
);
