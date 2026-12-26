-- Alertas visibles para los usuarios (posible cierre, cambio de menú, dato sin confirmar).
-- alerta_tipo: 'cierre' = puede estar cerrado; 'dato' = otra advertencia.
ALTER TABLE locales ADD COLUMN alerta TEXT;
ALTER TABLE locales ADD COLUMN alerta_tipo TEXT CHECK (alerta_tipo IN ('cierre','dato'));
