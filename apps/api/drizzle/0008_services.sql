CREATE TABLE "services" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"name" text NOT NULL,
	"name_key" text NOT NULL,
	"description" text,
	"unit_code" text DEFAULT 'C62' NOT NULL,
	"unit_price" numeric(14, 4) NOT NULL,
	"currency" char(3) DEFAULT 'RON' NOT NULL,
	"vat_category" text NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "services_unit_code_check" CHECK ("services"."unit_code" in ('C62', 'HUR', 'DAY', 'MON')),
	CONSTRAINT "services_unit_price_check" CHECK ("services"."unit_price" >= 0),
	CONSTRAINT "services_currency_check" CHECK ("services"."currency" = 'RON'),
	CONSTRAINT "services_vat_category_check" CHECK ("services"."vat_category" in ('standard', 'reduced', 'zero', 'exempt'))
);
--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "services_company_name_key_active_idx" ON "services" USING btree ("company_id","name_key") WHERE "services"."archived_at" is null;