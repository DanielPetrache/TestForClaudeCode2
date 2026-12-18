CREATE TABLE "numbering_series" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"document_type" text NOT NULL,
	"prefix" text NOT NULL,
	"pad_width" smallint DEFAULT 4 NOT NULL,
	"initial_next_number" integer NOT NULL,
	"next_number" integer NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "numbering_series_company_prefix_unique" UNIQUE("company_id","prefix"),
	CONSTRAINT "numbering_series_document_type_check" CHECK ("numbering_series"."document_type" in ('invoice', 'proforma')),
	CONSTRAINT "numbering_series_prefix_check" CHECK ("numbering_series"."prefix" ~ '^[A-Z0-9]{1,10}$'),
	CONSTRAINT "numbering_series_pad_width_check" CHECK ("numbering_series"."pad_width" between 1 and 10),
	CONSTRAINT "numbering_series_counter_check" CHECK ("numbering_series"."initial_next_number" >= 1 and "numbering_series"."next_number" >= "numbering_series"."initial_next_number")
);
--> statement-breakpoint
ALTER TABLE "numbering_series" ADD CONSTRAINT "numbering_series_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;