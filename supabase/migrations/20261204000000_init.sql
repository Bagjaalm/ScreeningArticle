-- Saring: systematic review screening app
-- Initial schema: reviews, members, invites, articles, duplicates, screening,
-- data extraction, risk of bias, PDF storage. Row level security everywhere.

create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text,
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, lower(new.email), coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- reviews
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  review_type text not null default 'Systematic review',
  domain text not null default 'Other',
  owner_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  blind_mode boolean not null default true,
  include_keywords text[] not null default '{}',
  exclude_keywords text[] not null default '{}',
  exclusion_reasons text[] not null default array[
    'Wrong population', 'Wrong intervention', 'Wrong comparator', 'Wrong outcome',
    'Wrong study design', 'Wrong publication type', 'Not in English', 'Full text not available'
  ],
  labels text[] not null default '{}',
  criteria text not null default '',
  prisma_overrides jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create type public.member_role as enum ('owner', 'collaborator', 'viewer');

create table public.review_members (
  review_id uuid not null references public.reviews (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.member_role not null default 'collaborator',
  joined_at timestamptz not null default now(),
  primary key (review_id, user_id)
);
create index on public.review_members (user_id);

create table public.review_invites (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.reviews (id) on delete cascade,
  email text not null,
  role public.member_role not null default 'collaborator',
  message text not null default '',
  invited_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  unique (review_id, email)
);
create index on public.review_invites (lower(email));

-- membership helpers (security definer so policies don't recurse)
create or replace function public.review_role(rid uuid)
returns public.member_role language sql stable security definer set search_path = public as $$
  select role from public.review_members where review_id = rid and user_id = auth.uid()
$$;

create or replace function public.is_member(rid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.review_members where review_id = rid and user_id = auth.uid())
$$;

create or replace function public.can_edit(rid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.review_members
                 where review_id = rid and user_id = auth.uid() and role in ('owner', 'collaborator'))
$$;

create or replace function public.is_owner(rid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.review_members
                 where review_id = rid and user_id = auth.uid() and role = 'owner')
$$;

create or replace function public.is_blind(rid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select blind_mode from public.reviews where id = rid), true)
$$;

-- the creator becomes owner automatically
create or replace function public.handle_new_review()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.review_members (review_id, user_id, role) values (new.id, new.owner_id, 'owner')
  on conflict do nothing;
  return new;
end $$;
create trigger on_review_created after insert on public.reviews
  for each row execute function public.handle_new_review();

-- accept every pending invite addressed to the signed-in user's email
create or replace function public.accept_invites()
returns integer language plpgsql security definer set search_path = public as $$
declare
  my_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  n integer := 0;
begin
  if auth.uid() is null or my_email = '' then return 0; end if;
  insert into public.review_members (review_id, user_id, role)
    select review_id, auth.uid(), role from public.review_invites
    where lower(email) = my_email and accepted_at is null
  on conflict (review_id, user_id) do nothing;
  get diagnostics n = row_count;
  update public.review_invites set accepted_at = now()
    where lower(email) = my_email and accepted_at is null;
  return n;
end $$;

-- member list with emails, for people in the same review
create or replace function public.review_member_list(rid uuid)
returns table (user_id uuid, email text, full_name text, role public.member_role, joined_at timestamptz)
language sql stable security definer set search_path = public as $$
  select m.user_id, p.email, p.full_name, m.role, m.joined_at
  from public.review_members m join public.profiles p on p.id = m.user_id
  where m.review_id = rid and public.is_member(rid)
  order by m.joined_at
$$;

-- ---------------------------------------------------------------- articles
create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.reviews (id) on delete cascade,
  filename text not null,
  format text not null,
  source text not null default '',
  record_count integer not null default 0,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.articles (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.reviews (id) on delete cascade,
  batch_id uuid references public.import_batches (id) on delete cascade,
  seq integer generated by default as identity,
  title text not null default '',
  abstract text not null default '',
  authors text[] not null default '{}',
  journal text not null default '',
  year integer,
  pub_date text not null default '',
  volume text not null default '',
  issue text not null default '',
  pages text not null default '',
  doi text not null default '',
  pmid text not null default '',
  url text not null default '',
  keywords text[] not null default '{}',
  publication_type text not null default '',
  language text not null default '',
  publisher text not null default '',
  -- duplicate handling: null = active; 'deleted' = removed as duplicate
  dup_status text check (dup_status in ('deleted')),
  -- full text
  pdf_path text,
  pdf_name text,
  pdf_source text,
  -- workflow membership
  in_extraction boolean not null default false,
  extraction_status text not null default 'not_started'
    check (extraction_status in ('not_started', 'in_progress', 'completed')),
  in_rob boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.articles (review_id);
create index on public.articles (review_id, doi);

create table public.duplicate_pairs (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.reviews (id) on delete cascade,
  a_id uuid not null references public.articles (id) on delete cascade,
  b_id uuid not null references public.articles (id) on delete cascade,
  score real not null,
  status text not null default 'unresolved' check (status in ('unresolved', 'not_duplicate', 'resolved')),
  kept_id uuid references public.articles (id) on delete set null,
  resolved_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (a_id, b_id)
);
create index on public.duplicate_pairs (review_id);

-- ---------------------------------------------------------------- screening
create type public.screen_stage as enum ('title_abstract', 'full_text');
create type public.screen_decision as enum ('include', 'maybe', 'exclude');

create table public.decisions (
  review_id uuid not null references public.reviews (id) on delete cascade,
  article_id uuid not null references public.articles (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  stage public.screen_stage not null,
  decision public.screen_decision not null,
  reasons text[] not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (article_id, stage, user_id)
);
create index on public.decisions (review_id, stage);

-- the agreed decision once a conflict is settled (or set by the owner)
create table public.final_decisions (
  review_id uuid not null references public.reviews (id) on delete cascade,
  article_id uuid not null references public.articles (id) on delete cascade,
  stage public.screen_stage not null,
  decision public.screen_decision not null,
  reasons text[] not null default '{}',
  decided_by uuid references auth.users (id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (article_id, stage)
);

create table public.article_labels (
  review_id uuid not null references public.reviews (id) on delete cascade,
  article_id uuid not null references public.articles (id) on delete cascade,
  label text not null,
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (article_id, label, user_id)
);

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.reviews (id) on delete cascade,
  article_id uuid not null references public.articles (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  stage public.screen_stage not null default 'title_abstract',
  body text not null,
  created_at timestamptz not null default now()
);
create index on public.notes (article_id);

-- time spent screening (for progress stats)
create table public.screening_sessions (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.reviews (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  seconds integer not null default 0,
  day date not null default current_date,
  unique (review_id, user_id, day)
);

create or replace function public.add_screening_time(rid uuid, secs integer)
returns void language sql security definer set search_path = public as $$
  insert into public.screening_sessions (review_id, user_id, seconds)
  select rid, auth.uid(), least(greatest(secs, 0), 600) where public.is_member(rid)
  on conflict (review_id, user_id, day) do update
    set seconds = public.screening_sessions.seconds + excluded.seconds
$$;

-- ---------------------------------------------------------------- data extraction
create table public.extraction_questions (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.reviews (id) on delete cascade,
  group_name text not null default 'General',
  column_title text not null,
  question text not null default '',
  answer_type text not null default 'text'
    check (answer_type in ('text', 'long_text', 'number', 'single_choice', 'multi_choice', 'yes_no', 'date')),
  options text[] not null default '{}',
  required boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.extraction_answers (
  review_id uuid not null references public.reviews (id) on delete cascade,
  article_id uuid not null references public.articles (id) on delete cascade,
  question_id uuid not null references public.extraction_questions (id) on delete cascade,
  answers text[] not null default '{}',
  updated_by uuid references auth.users (id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (article_id, question_id)
);

-- ---------------------------------------------------------------- risk of bias
create table public.rob_assessments (
  review_id uuid not null references public.reviews (id) on delete cascade,
  article_id uuid not null references public.articles (id) on delete cascade,
  tool text not null,          -- rob2 | mmat | nos | robins_i
  variant text not null default '',  -- e.g. MMAT study category, NOS design
  answers jsonb not null default '{}',
  judgements jsonb not null default '{}',
  overall text not null default '',
  status text not null default 'in_progress' check (status in ('in_progress', 'completed')),
  updated_by uuid references auth.users (id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (article_id)
);

-- ---------------------------------------------------------------- updated_at
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

create trigger t_reviews before update on public.reviews for each row execute function public.touch_updated_at();
create trigger t_decisions before update on public.decisions for each row execute function public.touch_updated_at();
create trigger t_final before update on public.final_decisions for each row execute function public.touch_updated_at();
create trigger t_extr before update on public.extraction_answers for each row execute function public.touch_updated_at();
create trigger t_rob before update on public.rob_assessments for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------- RLS
alter table public.profiles enable row level security;
alter table public.reviews enable row level security;
alter table public.review_members enable row level security;
alter table public.review_invites enable row level security;
alter table public.import_batches enable row level security;
alter table public.articles enable row level security;
alter table public.duplicate_pairs enable row level security;
alter table public.decisions enable row level security;
alter table public.final_decisions enable row level security;
alter table public.article_labels enable row level security;
alter table public.notes enable row level security;
alter table public.screening_sessions enable row level security;
alter table public.extraction_questions enable row level security;
alter table public.extraction_answers enable row level security;
alter table public.rob_assessments enable row level security;

create policy "own profile" on public.profiles for select using (id = auth.uid());
create policy "update own profile" on public.profiles for update using (id = auth.uid());

create policy "members read review" on public.reviews for select using (public.is_member(id) or owner_id = auth.uid());
create policy "anyone signed in creates review" on public.reviews for insert with check (owner_id = auth.uid());
create policy "editors update review" on public.reviews for update using (public.can_edit(id));
create policy "owner deletes review" on public.reviews for delete using (public.is_owner(id));

create policy "members read members" on public.review_members for select using (public.is_member(review_id));
create policy "owner manages members" on public.review_members for update using (public.is_owner(review_id));
create policy "owner removes members or self leave" on public.review_members for delete
  using (public.is_owner(review_id) or user_id = auth.uid());

create policy "members read invites" on public.review_invites for select using (public.is_member(review_id));
create policy "editors invite" on public.review_invites for insert with check (public.can_edit(review_id));
create policy "editors delete invites" on public.review_invites for delete using (public.can_edit(review_id));

-- generic member-read / editor-write tables
do $$
declare t text;
begin
  foreach t in array array['import_batches', 'articles', 'duplicate_pairs', 'final_decisions',
                           'extraction_questions', 'extraction_answers', 'rob_assessments']
  loop
    execute format('create policy "members read" on public.%I for select using (public.is_member(review_id))', t);
    execute format('create policy "editors insert" on public.%I for insert with check (public.can_edit(review_id))', t);
    execute format('create policy "editors update" on public.%I for update using (public.can_edit(review_id))', t);
    execute format('create policy "editors delete" on public.%I for delete using (public.can_edit(review_id))', t);
  end loop;
end $$;

-- personal screening data: blind mode hides other reviewers' work
do $$
declare t text;
begin
  foreach t in array array['decisions', 'article_labels', 'notes']
  loop
    execute format('create policy "read own or not blind" on public.%I for select using (
      public.is_member(review_id) and (user_id = auth.uid() or not public.is_blind(review_id)))', t);
    execute format('create policy "write own" on public.%I for insert with check (
      user_id = auth.uid() and public.can_edit(review_id))', t);
    execute format('create policy "update own" on public.%I for update using (user_id = auth.uid())', t);
    execute format('create policy "delete own" on public.%I for delete using (user_id = auth.uid())', t);
  end loop;
end $$;

create policy "members read sessions" on public.screening_sessions for select using (public.is_member(review_id));

-- explicit grants (new Supabase projects may not expose new tables automatically)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- ---------------------------------------------------------------- storage for PDFs
insert into storage.buckets (id, name, public) values ('pdfs', 'pdfs', false)
on conflict (id) do nothing;

create policy "members read pdfs" on storage.objects for select
  using (bucket_id = 'pdfs' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy "editors upload pdfs" on storage.objects for insert
  with check (bucket_id = 'pdfs' and public.can_edit(((storage.foldername(name))[1])::uuid));
create policy "editors update pdfs" on storage.objects for update
  using (bucket_id = 'pdfs' and public.can_edit(((storage.foldername(name))[1])::uuid));
create policy "editors delete pdfs" on storage.objects for delete
  using (bucket_id = 'pdfs' and public.can_edit(((storage.foldername(name))[1])::uuid));
