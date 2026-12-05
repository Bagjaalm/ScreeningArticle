-- Extraction workspace: a separate area of Saring for reading PDFs and
-- extracting data by highlighting. Projects stand on their own (no screening
-- needed) and can optionally point back to a review they were filled from.
-- Projects are personal for now: only the owner can see or change them.

create table public.ex_projects (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  owner_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  source_review_id uuid references public.reviews (id) on delete set null,
  summary text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.ex_projects (owner_id);

create or replace function public.ex_owns(pid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.ex_projects where id = pid and owner_id = auth.uid())
$$;

-- a template is an ordered list of form boxes: [{"id","label","color","findings"?}]
create table public.ex_templates (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.ex_projects (id) on delete cascade,
  name text not null,
  fields jsonb not null default '[]',
  position integer not null default 0,
  created_at timestamptz not null default now()
);
create index on public.ex_templates (project_id);

create table public.ex_articles (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.ex_projects (id) on delete cascade,
  title text not null default '',
  authors text[] not null default '{}',
  journal text not null default '',
  year integer,
  doi text not null default '',
  pdf_path text,
  pdf_name text,
  template_id uuid references public.ex_templates (id) on delete set null,
  status text not null default 'not_started' check (status in ('not_started', 'in_progress', 'completed')),
  source_article_id uuid references public.articles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.ex_articles (project_id);

create table public.ex_themes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.ex_projects (id) on delete cascade,
  name text not null,
  color text not null default '#1d4ed8',
  description text not null default '',
  position integer not null default 0,
  created_at timestamptz not null default now()
);
create index on public.ex_themes (project_id);

-- one highlight: text selected in the PDF (or an area box) filed under a form box.
-- rects are fractions of the page size: [{"p": page, "x", "y", "w", "h"}]
create table public.ex_highlights (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.ex_projects (id) on delete cascade,
  article_id uuid not null references public.ex_articles (id) on delete cascade,
  field_id text not null,
  kind text not null default 'text' check (kind in ('text', 'area')),
  page integer not null,
  rects jsonb not null default '[]',
  text text not null default '',
  note text not null default '',
  image_path text,  -- for an area box: the cropped picture, in the extract-pdfs bucket
  theme_id uuid references public.ex_themes (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index on public.ex_highlights (article_id);
create index on public.ex_highlights (project_id);

-- what was typed by hand into a box, and where in the PDF it came from
create table public.ex_values (
  project_id uuid not null references public.ex_projects (id) on delete cascade,
  article_id uuid not null references public.ex_articles (id) on delete cascade,
  field_id text not null,
  manual text not null default '',
  pin jsonb,  -- {"p": page, "x", "y"} as fractions of the page
  updated_at timestamptz not null default now(),
  primary key (article_id, field_id)
);
create index on public.ex_values (project_id);

create trigger t_ex_projects before update on public.ex_projects for each row execute function public.touch_updated_at();
create trigger t_ex_articles before update on public.ex_articles for each row execute function public.touch_updated_at();
create trigger t_ex_values before update on public.ex_values for each row execute function public.touch_updated_at();

alter table public.ex_projects enable row level security;
alter table public.ex_templates enable row level security;
alter table public.ex_articles enable row level security;
alter table public.ex_themes enable row level security;
alter table public.ex_highlights enable row level security;
alter table public.ex_values enable row level security;

create policy "owner reads" on public.ex_projects for select using (owner_id = auth.uid());
create policy "owner creates" on public.ex_projects for insert with check (owner_id = auth.uid());
create policy "owner updates" on public.ex_projects for update using (owner_id = auth.uid());
create policy "owner deletes" on public.ex_projects for delete using (owner_id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['ex_templates', 'ex_articles', 'ex_themes', 'ex_highlights', 'ex_values']
  loop
    execute format('create policy "owner reads" on public.%I for select using (public.ex_owns(project_id))', t);
    execute format('create policy "owner inserts" on public.%I for insert with check (public.ex_owns(project_id))', t);
    execute format('create policy "owner updates" on public.%I for update using (public.ex_owns(project_id))', t);
    execute format('create policy "owner deletes" on public.%I for delete using (public.ex_owns(project_id))', t);
  end loop;
end $$;

grant select, insert, update, delete on public.ex_projects, public.ex_templates, public.ex_articles,
  public.ex_themes, public.ex_highlights, public.ex_values to authenticated;
grant execute on function public.ex_owns(uuid) to authenticated;

-- PDFs for the extraction workspace live in their own bucket, one folder per project
insert into storage.buckets (id, name, public) values ('extract-pdfs', 'extract-pdfs', false)
on conflict (id) do nothing;

create policy "owner reads extract pdfs" on storage.objects for select
  using (bucket_id = 'extract-pdfs' and public.ex_owns(((storage.foldername(name))[1])::uuid));
create policy "owner uploads extract pdfs" on storage.objects for insert
  with check (bucket_id = 'extract-pdfs' and public.ex_owns(((storage.foldername(name))[1])::uuid));
create policy "owner updates extract pdfs" on storage.objects for update
  using (bucket_id = 'extract-pdfs' and public.ex_owns(((storage.foldername(name))[1])::uuid));
create policy "owner deletes extract pdfs" on storage.objects for delete
  using (bucket_id = 'extract-pdfs' and public.ex_owns(((storage.foldername(name))[1])::uuid));
