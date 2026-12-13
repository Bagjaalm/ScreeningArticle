-- Keep each imported record's original fields (cited references, affiliations,
-- Scopus / Web of Science ids, ...) so screened sets can be exported back to
-- tools like VOSviewer without losing data. Shape: {"format": "ris"|"ciw"|"csv", "fields": [[tag, value], ...]}
alter table public.articles add column if not exists raw jsonb;
