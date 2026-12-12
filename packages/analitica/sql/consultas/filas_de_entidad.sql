-- Corte de una entidad (para MotherDuck).
SELECT
    evento_id, tipo, creado_en, user_id, entity_id, route_id, unit_id, attempt_id, decision,
    confianza, total_ia, total_final,
    ia_empatia, ia_claridad, ia_informacion_correcta, ia_cierre,
    mentora_empatia, mentora_claridad, mentora_informacion_correcta, mentora_cierre
FROM servigov.eventos FINAL
WHERE entity_id = {entidad:String}
ORDER BY creado_en, evento_id
