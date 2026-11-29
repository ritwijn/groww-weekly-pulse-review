ALTER TABLE "run_reviews" ADD COLUMN "ordinal" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "run_reviews" ADD COLUMN "in_sample" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "run_reviews_ordinal" ON "run_reviews" USING btree ("run_id","ordinal");