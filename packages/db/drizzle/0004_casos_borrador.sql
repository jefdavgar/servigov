ALTER TABLE "cases" ADD COLUMN "estado" text DEFAULT 'aprobado' NOT NULL;--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "borrador_json" jsonb;--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "creado_por" uuid;--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "aprobado_por" uuid;--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "aprobado_en" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "cases_creado_por_users_id_fk" FOREIGN KEY ("creado_por") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "cases_aprobado_por_users_id_fk" FOREIGN KEY ("aprobado_por") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;