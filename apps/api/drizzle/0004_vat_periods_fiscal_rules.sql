CREATE TABLE "company_vat_periods" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"valid_from" date NOT NULL,
	"status" text NOT NULL,
	"vat_number" text,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_vat_periods_company_valid_from_unique" UNIQUE("company_id","valid_from"),
	CONSTRAINT "company_vat_periods_status_check" CHECK ("company_vat_periods"."status" in ('non_payer', 'payer')),
	CONSTRAINT "company_vat_periods_payer_vat_number_check" CHECK (("company_vat_periods"."status" = 'payer') = ("company_vat_periods"."vat_number" is not null))
);
--> statement-breakpoint
CREATE TABLE "fiscal_parameters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"value" numeric(14, 2) NOT NULL,
	"valid_from" date NOT NULL,
	"source" text NOT NULL,
	CONSTRAINT "fiscal_parameters_key_valid_from_unique" UNIQUE("key","valid_from")
);
--> statement-breakpoint
CREATE TABLE "vat_rates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"category" text NOT NULL,
	"rate" numeric(5, 2) NOT NULL,
	"valid_from" date NOT NULL,
	"source" text NOT NULL,
	CONSTRAINT "vat_rates_category_valid_from_unique" UNIQUE("category","valid_from"),
	CONSTRAINT "vat_rates_category_check" CHECK ("vat_rates"."category" in ('standard', 'reduced'))
);
--> statement-breakpoint
ALTER TABLE "company_vat_periods" ADD CONSTRAINT "company_vat_periods_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;