CREATE TABLE "company_bank_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"iban" text NOT NULL,
	"bank_name" text,
	"currency" char(3) DEFAULT 'RON' NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_bank_accounts_company_iban_unique" UNIQUE("company_id","iban"),
	CONSTRAINT "company_bank_accounts_currency_check" CHECK ("company_bank_accounts"."currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
ALTER TABLE "company_bank_accounts" ADD CONSTRAINT "company_bank_accounts_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "company_bank_accounts_one_default_idx" ON "company_bank_accounts" USING btree ("company_id") WHERE "company_bank_accounts"."is_default" and "company_bank_accounts"."archived_at" is null;