CREATE TABLE "diagnostics" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"route_id" uuid NOT NULL,
	"modo" text NOT NULL,
	"casos" jsonb NOT NULL,
	"caso_actual" integer DEFAULT 0 NOT NULL,
	"transcripciones" jsonb NOT NULL,
	"estado" text DEFAULT 'en_curso' NOT NULL,
	"fortalezas" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"focos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sugerencia_json" jsonb,
	"ruta_estado" text,
	"ruta_revisada_por" uuid,
	"ruta_revisada_en" timestamp with time zone,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"terminado_en" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "diagnostics" ADD CONSTRAINT "diagnostics_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagnostics" ADD CONSTRAINT "diagnostics_route_id_routes_id_fk" FOREIGN KEY ("route_id") REFERENCES "public"."routes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagnostics" ADD CONSTRAINT "diagnostics_ruta_revisada_por_users_id_fk" FOREIGN KEY ("ruta_revisada_por") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "diagnostics_user_idx" ON "diagnostics" USING btree ("user_id","creado_en");