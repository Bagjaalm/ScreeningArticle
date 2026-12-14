-- Faster row level security.
-- The old read policies called is_member(review_id) once for EVERY row, so loading or
-- counting a review with many thousands of articles hit Supabase's statement timeout
-- ("canceling statement due to statement timeout"). These versions look up the user's
-- reviews once per query instead. Who can see what does not change.

create or replace function public.my_review_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select review_id from public.review_members where user_id = auth.uid()
$$;

-- reviews where everyone's screening is visible (not blind)
create or replace function public.my_open_review_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select m.review_id from public.review_members m
  join public.reviews r on r.id = m.review_id
  where m.user_id = auth.uid() and not r.blind_mode
$$;

grant execute on function public.my_review_ids() to authenticated;
grant execute on function public.my_open_review_ids() to authenticated;

drop policy if exists "members read review" on public.reviews;
create policy "members read review" on public.reviews for select
  using (id in (select public.my_review_ids()) or owner_id = (select auth.uid()));

drop policy if exists "members read members" on public.review_members;
create policy "members read members" on public.review_members for select
  using (review_id in (select public.my_review_ids()));

do $$
declare t text;
begin
  foreach t in array array['import_batches', 'articles', 'duplicate_pairs', 'final_decisions',
                           'extraction_questions', 'extraction_answers', 'rob_assessments', 'screening_sessions']
  loop
    execute format('drop policy if exists "members read" on public.%I', t);
    execute format('drop policy if exists "members read sessions" on public.%I', t);
    execute format('create policy "members read" on public.%I for select using (review_id in (select public.my_review_ids()))', t);
  end loop;

  foreach t in array array['decisions', 'article_labels', 'notes']
  loop
    execute format('drop policy if exists "read own or not blind" on public.%I', t);
    execute format('create policy "read own or not blind" on public.%I for select using (
      (user_id = (select auth.uid()) and review_id in (select public.my_review_ids()))
      or review_id in (select public.my_open_review_ids()))', t);
  end loop;
end $$;

-- indexes the policies and the app's per-review queries use
create index if not exists article_labels_review_id_idx on public.article_labels (review_id);
create index if not exists final_decisions_review_id_idx on public.final_decisions (review_id);
create index if not exists notes_review_id_idx on public.notes (review_id);
create index if not exists import_batches_review_id_idx on public.import_batches (review_id);
