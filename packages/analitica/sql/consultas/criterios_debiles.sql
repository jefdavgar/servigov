-- Criterios más débiles (D13): promedio de la nota VALIDADA por la mentora, nunca la de la IA.
SELECT criterio, sum(puntaje) AS suma, count() AS n
FROM
(
    SELECT
        arrayJoin([
            ('empatia', mentora_empatia),
            ('claridad', mentora_claridad),
            ('informacion_correcta', mentora_informacion_correcta),
            ('cierre', mentora_cierre)
        ]) AS par,
        par.1 AS criterio,
        par.2 AS puntaje
    FROM servigov.eventos FINAL
    WHERE tipo = 'practica_validada'
    AND ({entidad:String} = '' OR entity_id = {entidad:String})
    AND ({ruta:String} = '' OR route_id = {ruta:String})
    AND creado_en BETWEEN {desde:DateTime64(3, 'UTC')} AND {hasta:DateTime64(3, 'UTC')}
)
WHERE puntaje IS NOT NULL
GROUP BY criterio
