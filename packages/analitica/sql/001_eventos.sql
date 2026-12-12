-- Analítica de Servigov: copia de solo lectura de la tabla `events` de Postgres.
-- Una fila por evento; solo ids y puntajes (sin correos ni nombres).
-- ReplacingMergeTree + ORDER BY con evento_id: re-copiar un evento no lo duplica
-- (las consultas usan FINAL).
CREATE DATABASE IF NOT EXISTS servigov;

CREATE TABLE IF NOT EXISTS servigov.eventos
(
    evento_id   String,
    tipo        LowCardinality(String),
    creado_en   DateTime64(3, 'UTC'),
    user_id     String,
    entity_id   String,
    route_id    String,
    unit_id     String,
    attempt_id  String,
    decision    LowCardinality(String),
    confianza   Nullable(Float64),
    total_ia    Nullable(UInt8),
    total_final Nullable(UInt8),
    ia_empatia                   Nullable(UInt8),
    ia_claridad                  Nullable(UInt8),
    ia_informacion_correcta      Nullable(UInt8),
    ia_cierre                    Nullable(UInt8),
    mentora_empatia              Nullable(UInt8),
    mentora_claridad             Nullable(UInt8),
    mentora_informacion_correcta Nullable(UInt8),
    mentora_cierre               Nullable(UInt8),
    copiado_en  DateTime64(3, 'UTC') DEFAULT now64(3)
)
ENGINE = ReplacingMergeTree(copiado_en)
PARTITION BY toYYYYMM(creado_en)
ORDER BY (entity_id, tipo, evento_id);
