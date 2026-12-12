-- Certificados emitidos por entidad, ruta y mes (D11).
SELECT
    entity_id,
    route_id,
    formatDateTime(creado_en, '%Y-%m', 'UTC') AS mes,
    count() AS certificados
FROM servigov.eventos FINAL
WHERE tipo = 'certificado_emitido'
    AND ({entidad:String} = '' OR entity_id = {entidad:String})
    AND ({ruta:String} = '' OR route_id = {ruta:String})
    AND creado_en BETWEEN {desde:DateTime64(3, 'UTC')} AND {hasta:DateTime64(3, 'UTC')}
GROUP BY entity_id, route_id, mes
ORDER BY entity_id, route_id, mes
