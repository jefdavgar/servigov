-- Avance por entidad y ruta (D11). Intentos y servidores contados sin repetir.
SELECT
    entity_id,
    route_id,
    uniqExactIf(user_id, tipo = 'ruta_asignada')                                AS inscritos,
    countIf(tipo = 'leccion_completada')                                        AS lecciones,
    uniqExactIf(attempt_id, tipo IN ('practica_enviada', 'evaluacion_invalida')) AS enviadas,
    uniqExactIf(attempt_id, tipo = 'practica_validada')                         AS validadas,
    uniqExactIf(user_id, tipo = 'practica_validada')                            AS servidores_validados,
    countIf(tipo = 'certificado_emitido')                                       AS certificados
FROM servigov.eventos FINAL
WHERE 1 = 1
    AND ({entidad:String} = '' OR entity_id = {entidad:String})
    AND ({ruta:String} = '' OR route_id = {ruta:String})
    AND creado_en BETWEEN {desde:DateTime64(3, 'UTC')} AND {hasta:DateTime64(3, 'UTC')}
GROUP BY entity_id, route_id
ORDER BY entity_id, route_id
