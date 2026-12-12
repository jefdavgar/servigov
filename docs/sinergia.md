# Sinergia de herramientas

Un solo recorrido conecta las herramientas. Cada una aporta algo que las demás usan; ninguna está «de adorno».

```
Croma (SUIT, SIGEP) ──► casos con trámites reales ──► Claude (ciudadano simulado, Sofía, evaluador)
                                                         │                │
                                             ElevenLabs (voz)      «información correcta» se compara con la ficha SUIT
                                                         │
servidor practica ──► evaluación propuesta ──► Jev prioriza ──► mentora valida ──► certificado
        │                         │                   │
        └─────────── events (Postgres, fuente de verdad) ──────────┘
                                   │
                         ClickHouse (tablero /admin en vivo)
                                   │
                         MotherDuck (corte para la entidad / análisis ad hoc)

Composio: avisos fuera de la app (código al correo, «tienes N revisiones pendientes», certificado emitido).
GCP: Cloud Run + Cloud SQL + Secret Manager alojan todo.
```

| Herramienta | Qué aporta | Dónde vive | Sin llave |
|---|---|---|---|
| Croma | Fichas SUIT (requisitos, costos, canales) y entidades SIGEP de Bogotá | `packages/fuentes` | Copias guardadas en `content/fuentes/` |
| Claude | Sofía, ciudadano simulado y evaluador; redacta casos a partir de una ficha SUIT | `packages/ai` | Modo mock |
| ElevenLabs | Voz del ciudadano y de Sofía; transcripción | `packages/ai` | Modo mock |
| ClickHouse | Analítica del tablero: avance por entidad, criterios débiles, tiempo de revisión | `packages/analitica` | Consultas sobre Postgres |
| MotherDuck | Exportar el corte de una entidad y análisis puntual con DuckDB | `packages/analitica` | Archivo Parquet local |
| Composio | Correo del código, recordatorios a la mentora, aviso de certificado | `apps/api` (mensajería) | Consola en dev |
| GCP | Hosting, base y secretos | `infra/` | Local |
| TypeSafe (Jev) | Preguntas sí/no con probabilidad + tabla de reglas: ordena la bandeja de la mentora y sugiere la ruta desde el diagnóstico; lo dudoso (30–70 %) va a una persona | `packages/decisiones` | Modo mock |

## La regla que no cambia
Ninguna herramienta salta la validación humana: los datos de Croma alimentan la rúbrica y los casos, Jev solo ordena y sugiere (nunca aprueba ni califica), la analítica solo lee, y Composio solo avisa. El certificado sigue saliendo únicamente con la mentora.
