CREATE TABLE "agenda_sesiones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"entity_id" uuid NOT NULL,
	"numero" integer NOT NULL,
	"fecha" text NOT NULL,
	"hora" text NOT NULL,
	"estado" text DEFAULT 'agendada' NOT NULL,
	"externo_id" text,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agenda_numero_ck" CHECK ("agenda_sesiones"."numero" between 1 and 3)
);
--> statement-breakpoint
ALTER TABLE "agenda_sesiones" ADD CONSTRAINT "agenda_sesiones_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agenda_sesiones" ADD CONSTRAINT "agenda_sesiones_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agenda_user_numero_uq" ON "agenda_sesiones" USING btree ("user_id","numero") WHERE "agenda_sesiones"."estado" = 'agendada';--> statement-breakpoint
CREATE UNIQUE INDEX "agenda_user_fecha_uq" ON "agenda_sesiones" USING btree ("user_id","fecha") WHERE "agenda_sesiones"."estado" = 'agendada';--> statement-breakpoint
CREATE INDEX "agenda_slot_idx" ON "agenda_sesiones" USING btree ("fecha","hora");--> statement-breakpoint
CREATE INDEX "agenda_entity_idx" ON "agenda_sesiones" USING btree ("entity_id","fecha");