-- Programa «Cuidadores de la Confianza» (12-dic): columnas de los eventos nuevos.
-- Idempotente: ADD COLUMN IF NOT EXISTS sobre la tabla que ya existe en el servicio real.
-- Solo ids, tipos y números (sin correos, nombres ni el texto de un reporte).
ALTER TABLE servigov.eventos
    ADD COLUMN IF NOT EXISTS case_id         String                 DEFAULT '',
    ADD COLUMN IF NOT EXISTS sesion_id       String                 DEFAULT '',
    ADD COLUMN IF NOT EXISTS sesion_tipo     LowCardinality(String) DEFAULT '',
    ADD COLUMN IF NOT EXISTS dispositivo     LowCardinality(String) DEFAULT '',
    ADD COLUMN IF NOT EXISTS puntaje         Nullable(UInt8),
    ADD COLUMN IF NOT EXISTS habilidad       LowCardinality(String) DEFAULT '',
    ADD COLUMN IF NOT EXISTS nivel           Nullable(UInt8),
    ADD COLUMN IF NOT EXISTS aciertos        Nullable(UInt16),
    ADD COLUMN IF NOT EXISTS total_preguntas Nullable(UInt16),
    ADD COLUMN IF NOT EXISTS ejercicio       LowCardinality(String) DEFAULT '',
    ADD COLUMN IF NOT EXISTS completado      Nullable(UInt8),
    ADD COLUMN IF NOT EXISTS ayudo           Nullable(UInt8),
    ADD COLUMN IF NOT EXISTS report_id       String                 DEFAULT '',
    ADD COLUMN IF NOT EXISTS categoria       LowCardinality(String) DEFAULT '',
    ADD COLUMN IF NOT EXISTS riesgo          Nullable(UInt8),
    ADD COLUMN IF NOT EXISTS activity_id     String                 DEFAULT '';
