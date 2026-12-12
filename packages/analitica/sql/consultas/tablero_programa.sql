-- Tablero del programa (specs §Programa, punto 6): una fila por entidad con agregados crudos.
-- Primero una fila por persona; los cocientes, la meta y el estado se terminan en TS.
-- Ventanas: todo hasta {corte}; 30 días = (desde30, corte]; 12 meses = (desde12m, corte];
-- año = [inicio, corte]. Semanas ISO en hora de Bogotá. Uso, recurrencia, sesiones y niveles
-- solo cuentan a quien tiene `acceso_activado`.
SELECT
    entity_id,
    countIf(p_acceso)                       AS con_acceso,
    countIf(p_acceso AND p_sesiones > 0)    AS activos,
    countIf(p_acceso AND p_semanas >= 2)    AS recurrentes,
    sumIf(p_sesiones, p_acceso)             AS sesiones_30d,
    sum(p_suma_puntaje)                     AS suma_satisfaccion,
    sum(p_n_puntaje)                        AS n_satisfaccion,
    countIf(p_graduado)                     AS graduados,
    countIf(p_acceso AND p_nivel_tecnica = 1)         AS tecnica_1,
    countIf(p_acceso AND p_nivel_tecnica = 2)         AS tecnica_2,
    countIf(p_acceso AND p_nivel_tecnica = 3)         AS tecnica_3,
    countIf(p_acceso AND p_nivel_socioemocional = 1)  AS socioemocional_1,
    countIf(p_acceso AND p_nivel_socioemocional = 2)  AS socioemocional_2,
    countIf(p_acceso AND p_nivel_socioemocional = 3)  AS socioemocional_3,
    countIf(p_acceso AND p_nivel_estrategica = 1)     AS estrategica_1,
    countIf(p_acceso AND p_nivel_estrategica = 2)     AS estrategica_2,
    countIf(p_acceso AND p_nivel_estrategica = 3)     AS estrategica_3,
    sum(p_apoyo_usos)                       AS apoyo_usos,
    sum(p_apoyo_respondidos)                AS apoyo_respondidos,
    sum(p_apoyo_si)                         AS apoyo_si,
    sum(p_reportes_enviados)                AS reportes_enviados,
    sum(p_reportes_convertidos)             AS reportes_convertidos,
    sum(p_reportes_riesgo)                  AS reportes_riesgo
FROM
(
    SELECT
        entity_id,
        user_id,
        countIf(tipo = 'acceso_activado') > 0 AS p_acceso,
        uniqExactIf(sesion_id, tipo = 'sesion_iniciada' AND creado_en > {desde30:DateTime64(3, 'UTC')}) AS p_sesiones,
        uniqExactIf(toMonday(creado_en, 'America/Bogota'), tipo = 'sesion_iniciada' AND creado_en > {desde30:DateTime64(3, 'UTC')}) AS p_semanas,
        sumIf(ifNull(puntaje, 0), tipo = 'sesion_calificada' AND creado_en >= {inicio:DateTime64(3, 'UTC')}) AS p_suma_puntaje,
        countIf(tipo = 'sesion_calificada' AND creado_en >= {inicio:DateTime64(3, 'UTC')}) AS p_n_puntaje,
        countIf(tipo = 'certificado_emitido' AND creado_en > {desde12m:DateTime64(3, 'UTC')}) > 0 AS p_graduado,
        if(countIf(tipo = 'nivel_subido' AND habilidad = 'tecnica') > 0,
           argMaxIf(ifNull(nivel, 1), (creado_en, evento_id), tipo = 'nivel_subido' AND habilidad = 'tecnica'), 1) AS p_nivel_tecnica,
        if(countIf(tipo = 'nivel_subido' AND habilidad = 'socioemocional') > 0,
           argMaxIf(ifNull(nivel, 1), (creado_en, evento_id), tipo = 'nivel_subido' AND habilidad = 'socioemocional'), 1) AS p_nivel_socioemocional,
        if(countIf(tipo = 'nivel_subido' AND habilidad = 'estrategica') > 0,
           argMaxIf(ifNull(nivel, 1), (creado_en, evento_id), tipo = 'nivel_subido' AND habilidad = 'estrategica'), 1) AS p_nivel_estrategica,
        countIf(tipo = 'apoyo_usado' AND creado_en >= {inicio:DateTime64(3, 'UTC')}) AS p_apoyo_usos,
        countIf(tipo = 'apoyo_usado' AND creado_en >= {inicio:DateTime64(3, 'UTC')} AND ayudo IS NOT NULL) AS p_apoyo_respondidos,
        countIf(tipo = 'apoyo_usado' AND creado_en >= {inicio:DateTime64(3, 'UTC')} AND ifNull(ayudo, 0) = 3) AS p_apoyo_si,
        uniqExactIf(report_id, tipo = 'reporte_enviado' AND creado_en >= {inicio:DateTime64(3, 'UTC')}) AS p_reportes_enviados,
        uniqExactIf(report_id, tipo = 'reporte_convertido' AND creado_en >= {inicio:DateTime64(3, 'UTC')}) AS p_reportes_convertidos,
        uniqExactIf(report_id, tipo = 'reporte_enviado' AND creado_en >= {inicio:DateTime64(3, 'UTC')} AND ifNull(riesgo, 0) = 1) AS p_reportes_riesgo
    FROM servigov.eventos FINAL
    WHERE has({entidades:Array(String)}, entity_id)
        AND creado_en <= {corte:DateTime64(3, 'UTC')}
    GROUP BY entity_id, user_id
)
GROUP BY entity_id
ORDER BY entity_id
