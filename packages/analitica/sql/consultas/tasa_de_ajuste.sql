-- Tasa de ajuste de la mentora frente a la IA (D13), por entidad.
SELECT
    entity_id,
    countIf(total_ia IS NOT NULL)                                                  AS con_propuesta,
    countIf(total_ia IS NOT NULL AND decision = 'ajusta')                          AS ajustadas,
    sumIf(toInt32(total_final) - toInt32(total_ia), total_ia IS NOT NULL)          AS suma_delta,
    countIf(total_ia IS NULL)                                                      AS sin_propuesta
FROM servigov.eventos FINAL
WHERE tipo = 'practica_validada'
    AND ({entidad:String} = '' OR entity_id = {entidad:String})
    AND ({ruta:String} = '' OR route_id = {ruta:String})
    AND creado_en BETWEEN {desde:DateTime64(3, 'UTC')} AND {hasta:DateTime64(3, 'UTC')}
GROUP BY entity_id
ORDER BY entity_id
