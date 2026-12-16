-- Server-created listing launch announcements share host_posts so they inherit feed moderation,
-- blocking and pagination. The partial index supports their newest-first feed lookup.
CREATE INDEX "host_posts_listing_published_created_at_idx"
  ON "host_posts" USING btree ("created_at")
  WHERE "kind" = 'listing_published';
