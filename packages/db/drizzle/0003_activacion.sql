ALTER TABLE "users" ADD COLUMN "invitado_en" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "datos_autorizados_en" timestamp with time zone;