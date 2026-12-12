# Despliegue en GCP (proyecto temporal del hackathon)

Una imagen (`Dockerfile` en la raíz) corre en Cloud Run. La API sirve la web en el mismo dominio, así la cookie de sesión funciona sin CORS. Postgres va en Cloud SQL y las llaves en Secret Manager.

| Pieza | Dónde |
|---|---|
| Web + API | Cloud Run `servigov` (us-east1), 1 instancia mínima |
| Base de datos | Cloud SQL Postgres 16 `servigov-db`, base `servigov` (conector de Cloud SQL, socket Unix) |
| Imagen | Artifact Registry `servigov` |
| Secretos | Secret Manager: `DATABASE_URL`, `SESSION_SECRET`, `DEMO_CODIGO`, `ELEVENLABS_API_KEY`, `CLICKHOUSE_URL`, `CLICKHOUSE_PASSWORD` y, cuando lleguen, `ANTHROPIC_API_KEY` y las demás |
| Siembra | Cloud Run Job `servigov-seed` (misma imagen, `db:seed`) |

## Comandos (siempre con `--configuration=servigov`; nunca cambiar la configuración activa de gcloud)

```bash
gcloud builds submit . --tag us-east1-docker.pkg.dev/$P/servigov/app:latest --region=us-east1 --configuration=servigov
gcloud run deploy servigov --image=us-east1-docker.pkg.dev/$P/servigov/app:latest --configuration=servigov   # usa la config ya guardada
gcloud run jobs execute servigov-seed --wait --configuration=servigov   # siembra la demo (idempotente)
```

Agregar una llave nueva (sin salto de línea final):

```bash
printf '%s' "$VALOR" | gcloud secrets create NOMBRE --data-file=- --configuration=servigov
gcloud run services update servigov --update-secrets=NOMBRE=NOMBRE:latest --configuration=servigov
```

## Demo

- Las cuentas ficticias (`@tramites.example`) entran con `DEMO_CODIGO`. Los correos reales nunca usan ese código.
- Sin `ANTHROPIC_API_KEY`, la IA corre simulada.
- `ANALITICA_DEMO=1` muestra en el tablero los datos de ejemplo de ClickHouse.
- El día de la demo, vuelve a correr `servigov-seed` para reiniciar la racha de Julián.

## Cierre

Al cerrar el hackathon, borra el proyecto. Queda recuperable 30 días.
