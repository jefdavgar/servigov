-- Métricas del reto (docs/metricas-reto.md): acceso, uso, recurrencia, satisfacción y recertificación.
-- Una fila por entidad con agregados crudos; primero una fila por persona. Los cocientes se terminan en TS.
-- Semanas móviles contra el corte: s0 = (desde7, corte], s1 = (desde14, desde7], s2 = (desde21, desde14].
-- 30 días = (desde30, corte]; satisfacción del año = [inicio, corte]; certificado vigente = último en
-- (desde12m, corte]; vence en 60 días = último en (desde12m, vence_hasta]; vencido = último <= desde12m.
-- Uso, recurrencia y tiempo a la primera lección solo cuentan a quien tiene `acceso_activado`.
SELECT
    entity_id,
    countIf(p_acceso)                                   AS con_acceso,
    countIf(p_acceso AND p_s0)                          AS activos_7d,
    countIf(p_acceso AND p_s30)                         AS activos_30d,
    countIf(p_acceso AND p_s1)                          AS previos_7d,
    countIf(p_acceso AND p_s1 AND p_s0)                 AS volvieron_7d,
    countIf(p_acceso AND p_s0 AND p_s1 AND p_s2)        AS racha_3s,
    sumIf(p_lecciones, p_acceso)                        AS lecciones_30d,
    sumIf(p_practicas, p_acceso)                        AS practicas_30d,
    countIf(p_pl_ms >= 0)                               AS pl_n,
    sumIf(p_pl_ms, p_pl_ms >= 0)                        AS pl_suma_ms,
    countIf(p_pl_ms >= 0 AND p_pl_ms <= 604800000)      AS pl_7d,
    sum(p_n_cal)                                        AS n_cal,
    sum(p_suma_cal)                                     AS suma_cal,
    sum(p_cal_4)                                        AS cal_4,
    countIf(p_cert AND p_ult > {desde12m:DateTime64(3, 'UTC')})                                                    AS cert_vigentes,
    countIf(p_cert AND p_ult > {desde12m:DateTime64(3, 'UTC')} AND p_ult <= {vence_hasta:DateTime64(3, 'UTC')})  AS cert_por_vencer,
    countIf(p_cert AND p_ult <= {desde12m:DateTime64(3, 'UTC')})                                                   AS cert_vencidos
FROM
(
    SELECT
        entity_id,
        user_id,
        countIf(tipo = 'acceso_activado') > 0 AS p_acceso,
        countIf(tipo = 'sesion_iniciada' AND creado_en > {desde7:DateTime64(3, 'UTC')}) > 0 AS p_s0,
        countIf(tipo = 'sesion_iniciada' AND creado_en > {desde14:DateTime64(3, 'UTC')} AND creado_en <= {desde7:DateTime64(3, 'UTC')}) > 0 AS p_s1,
        countIf(tipo = 'sesion_iniciada' AND creado_en > {desde21:DateTime64(3, 'UTC')} AND creado_en <= {desde14:DateTime64(3, 'UTC')}) > 0 AS p_s2,
        countIf(tipo = 'sesion_iniciada' AND creado_en > {desde30:DateTime64(3, 'UTC')}) > 0 AS p_s30,
        uniqExactIf(sesion_id, tipo = 'sesion_iniciada' AND sesion_tipo IN ('leccion', 'clase') AND creado_en > {desde30:DateTime64(3, 'UTC')}) AS p_lecciones,
        uniqExactIf(sesion_id, tipo = 'sesion_iniciada' AND sesion_tipo = 'practica' AND creado_en > {desde30:DateTime64(3, 'UTC')}) AS p_practicas,
        -- Milisegundos desde activar la cuenta hasta la primera lección o clase; -1 si no aplica.
        if(countIf(tipo = 'acceso_activado') > 0
           AND countIf(tipo = 'sesion_iniciada' AND sesion_tipo IN ('leccion', 'clase')) > 0
           AND minIf(creado_en, tipo = 'sesion_iniciada' AND sesion_tipo IN ('leccion', 'clase')) >= minIf(creado_en, tipo = 'acceso_activado'),
           toUnixTimestamp64Milli(minIf(creado_en, tipo = 'sesion_iniciada' AND sesion_tipo IN ('leccion', 'clase')))
             - toUnixTimestamp64Milli(minIf(creado_en, tipo = 'acceso_activado')),
           -1) AS p_pl_ms,
        countIf(tipo = 'sesion_calificada' AND creado_en >= {inicio:DateTime64(3, 'UTC')}) AS p_n_cal,
        sumIf(ifNull(puntaje, 0), tipo = 'sesion_calificada' AND creado_en >= {inicio:DateTime64(3, 'UTC')}) AS p_suma_cal,
        countIf(tipo = 'sesion_calificada' AND creado_en >= {inicio:DateTime64(3, 'UTC')} AND ifNull(puntaje, 0) >= 4) AS p_cal_4,
        countIf(tipo = 'certificado_emitido') > 0 AS p_cert,
        maxIf(creado_en, tipo = 'certificado_emitido') AS p_ult
    FROM servigov.eventos FINAL
    WHERE has({entidades:Array(String)}, entity_id)
        AND creado_en <= {corte:DateTime64(3, 'UTC')}
    GROUP BY entity_id, user_id
)
GROUP BY entity_id
ORDER BY entity_id
