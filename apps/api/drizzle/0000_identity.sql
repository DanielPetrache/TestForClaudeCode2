CREATE TABLE "companies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"legal_name" text NOT NULL,
	"entity_type" text DEFAULT 'pfa' NOT NULL,
	"fiscal_code" text,
	"registration_number" text,
	"caen_code" text,
	"country" char(2) DEFAULT 'RO' NOT NULL,
	"county_code" text,
	"sector" smallint,
	"city" text,
	"street" text,
	"street_number" text,
	"address_details" text,
	"postal_code" text,
	"email" text,
	"phone" text,
	"fiscal_lock_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "companies_entity_type_check" CHECK ("companies"."entity_type" in ('pfa')),
	CONSTRAINT "companies_fiscal_code_check" CHECK ("companies"."fiscal_code" is null or "companies"."fiscal_code" ~ '^[0-9]{2,13}$'),
	CONSTRAINT "companies_caen_code_check" CHECK ("companies"."caen_code" is null or "companies"."caen_code" ~ '^[0-9]{4}$'),
	CONSTRAINT "companies_sector_check" CHECK ("companies"."sector" is null or ("companies"."county_code" = 'B' and "companies"."sector" between 1 and 6))
);
--> statement-breakpoint
CREATE TABLE "company_members" (
	"user_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"role" text DEFAULT 'owner' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_members_user_id_company_id_pk" PRIMARY KEY("user_id","company_id"),
	CONSTRAINT "company_members_role_check" CHECK ("company_members"."role" in ('owner'))
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "company_members" ADD CONSTRAINT "company_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_members" ADD CONSTRAINT "company_members_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_unique" ON "users" USING btree (lower("email"));