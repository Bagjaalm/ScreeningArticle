-- Indexes on foreign keys that point at articles / batches / reviews.
-- Without them, deleting an import or a review with thousands of references scans
-- whole tables once per deleted row and hits Supabase's statement timeout.
create index if not exists articles_batch_id_idx on public.articles (batch_id);
create index if not exists duplicate_pairs_b_id_idx on public.duplicate_pairs (b_id);
create index if not exists duplicate_pairs_kept_id_idx on public.duplicate_pairs (kept_id);
create index if not exists duplicate_pairs_a_id_idx on public.duplicate_pairs (a_id);
create index if not exists ex_articles_source_article_id_idx on public.ex_articles (source_article_id);
create index if not exists ex_projects_source_review_id_idx on public.ex_projects (source_review_id);
create index if not exists screening_sessions_review_id_idx on public.screening_sessions (review_id);
create index if not exists extraction_questions_review_id_idx on public.extraction_questions (review_id);
create index if not exists extraction_answers_review_id_idx on public.extraction_answers (review_id);
create index if not exists rob_assessments_review_id_idx on public.rob_assessments (review_id);
create index if not exists review_invites_review_id_idx on public.review_invites (review_id);
