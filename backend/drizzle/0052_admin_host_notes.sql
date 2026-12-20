CREATE TABLE "admin_host_notes" (
	"id" text PRIMARY KEY NOT NULL,
	"provider_id" text NOT NULL,
	"listing_id" text,
	"admin_id" text NOT NULL,
	"admin_name" text DEFAULT '' NOT NULL,
	"text" text NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "listings" ADD COLUMN "hidden_at" text;--> statement-breakpoint
ALTER TABLE "admin_host_notes" ADD CONSTRAINT "admin_host_notes_provider_id_providers_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."providers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_host_notes" ADD CONSTRAINT "admin_host_notes_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_host_notes_provider_created_at_idx" ON "admin_host_notes" USING btree ("provider_id","created_at");