-- Tiempo desde la propuesta de la IA hasta la validación humana (D13), por entidad.
-- El periodo filtra por la fecha de la validación. Mediana baja = quantileExactLow(0.5).
SELECT
    entity_id,
    count() AS n,
    sum(segundos) AS suma_seg,
    quantileExactLow(0.5)(segundos) AS p50_seg,
    max(segundos) AS max_seg
FROM
(
    SELECT v.entity_id AS entity_id, dateDiff('second', p.propuesto_en, v.validado_en) AS segundos
    FROM
    (
        SELECT entity_id, attempt_id, min(creado_en) AS validado_en
        FROM servigov.eventos FINAL
        WHERE tipo = 'practica_validada'
        AND ({entidad:String} = '' OR entity_id = {entidad:String})
        AND ({ruta:String} = '' OR route_id = {ruta:String})
        AND creado_en BETWEEN {desde:DateTime64(3, 'UTC')} AND {hasta:DateTime64(3, 'UTC')}
        GROUP BY entity_id, attempt_id
    ) AS v
    INNER JOIN
    (
        SELECT attempt_id, min(creado_en) AS propuesto_en
        FROM servigov.eventos FINAL
        WHERE tipo = 'practica_enviada'
        AND ({entidad:String} = '' OR entity_id = {entidad:String})
        AND ({ruta:String} = '' OR route_id = {ruta:String})
        GROUP BY attempt_id
    ) AS p USING (attempt_id)
)
WHERE segundos >= 0
GROUP BY entity_id
ORDER BY entity_id
