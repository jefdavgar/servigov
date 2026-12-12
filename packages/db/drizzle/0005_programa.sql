CREATE TABLE "activities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entity_id" uuid NOT NULL,
	"autor_id" uuid NOT NULL,
	"idea" text NOT NULL,
	"campos_json" jsonb NOT NULL,
	"estado" text DEFAULT 'borrador' NOT NULL,
	"propuesta_ia" boolean DEFAULT true NOT NULL,
	"revisada_por" uuid,
	"revisada_en" timestamp with time zone,
	"motivo_rechazo" text,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "activity_attendance" (
	"activity_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activity_attendance_activity_id_user_id_pk" PRIMARY KEY("activity_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "puntos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	"tipo" text NOT NULL,
	"localidad" text
);
--> statement-breakpoint
CREATE TABLE "reminder_prefs" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"hora" text DEFAULT '07:30' NOT NULL,
	"canal" text DEFAULT 'app' NOT NULL,
	"dias" jsonb DEFAULT '[1,2,3,4,5,6]'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "repasos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"unit_id" uuid NOT NULL,
	"ronda" integer NOT NULL,
	"vence_en" timestamp with time zone NOT NULL,
	"hecho_en" timestamp with time zone,
	"aciertos" integer,
	"total" integer,
	"recordado_en" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entity_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"mostrar_nombre" boolean DEFAULT false NOT NULL,
	"texto_redactado" text NOT NULL,
	"modo" text DEFAULT 'chat' NOT NULL,
	"canal" text,
	"punto_id" uuid,
	"triage_json" jsonb,
	"estado" text DEFAULT 'nuevo' NOT NULL,
	"respuesta" text,
	"atendido_por" uuid,
	"case_id" text,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"dispositivo" text NOT NULL,
	"ref_id" text,
	"iniciada_en" timestamp with time zone DEFAULT now() NOT NULL,
	"puntaje" integer
);
--> statement-breakpoint
CREATE TABLE "xp_ledger" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"motivo" text NOT NULL,
	"xp" integer NOT NULL,
	"ref_id" text NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "tramite_json" jsonb;--> statement-breakpoint
ALTER TABLE "certificates" ADD COLUMN "vence_en" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "units" ADD COLUMN "habilidad" text DEFAULT 'tecnica' NOT NULL;--> statement-breakpoint
ALTER TABLE "units" ADD COLUMN "nivel" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "punto_id" uuid;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_autor_id_users_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_revisada_por_users_id_fk" FOREIGN KEY ("revisada_por") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_attendance" ADD CONSTRAINT "activity_attendance_activity_id_activities_id_fk" FOREIGN KEY ("activity_id") REFERENCES "public"."activities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_attendance" ADD CONSTRAINT "activity_attendance_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminder_prefs" ADD CONSTRAINT "reminder_prefs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repasos" ADD CONSTRAINT "repasos_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repasos" ADD CONSTRAINT "repasos_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_punto_id_puntos_id_fk" FOREIGN KEY ("punto_id") REFERENCES "public"."puntos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_atendido_por_users_id_fk" FOREIGN KEY ("atendido_por") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "xp_ledger" ADD CONSTRAINT "xp_ledger_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activities_entity_idx" ON "activities" USING btree ("entity_id","estado");--> statement-breakpoint
CREATE UNIQUE INDEX "repasos_uq" ON "repasos" USING btree ("user_id","unit_id","ronda");--> statement-breakpoint
CREATE INDEX "repasos_vence_idx" ON "repasos" USING btree ("vence_en");--> statement-breakpoint
CREATE INDEX "reports_estado_idx" ON "reports" USING btree ("estado","creado_en");--> statement-breakpoint
CREATE INDEX "reports_user_idx" ON "reports" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id","iniciada_en");--> statement-breakpoint
CREATE UNIQUE INDEX "xp_ledger_uq" ON "xp_ledger" USING btree ("user_id","motivo","ref_id");--> statement-breakpoint
CREATE INDEX "xp_ledger_user_idx" ON "xp_ledger" USING btree ("user_id","creado_en");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_punto_id_puntos_id_fk" FOREIGN KEY ("punto_id") REFERENCES "public"."puntos"("id") ON DELETE no action ON UPDATE no action;