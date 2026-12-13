# Saring

Saring is a web app for screening studies in systematic reviews, made for teams.

- Import EndNote (XML, .enw), RIS / RefMan, CSV, BibTeX, PubMed XML, PubMed / MEDLINE (.nbib), Web of Science (.ciw) and PDF files
- Find duplicates and resolve them side by side, with differences highlighted and a similarity score
- Screen titles and abstracts: include / maybe / exclude, exclusion reasons, labels, notes, keyword highlighting, filters, keyboard shortcuts
- Work together: invite by email with roles, blind mode, conflict detection and resolution
- Full-text screening with PDF upload and open-access retrieval (Unpaywall, Europe PMC)
- Exports to CSV (with decisions), RIS and BibTeX, plus Web of Science (.txt) and Scopus (.csv) for VOSviewer: records keep their original fields, cited references included

Stack: Next.js (App Router) + Supabase (Postgres, Auth, Storage, row level security). Deploys on Vercel.

## Setup

1. Create a Supabase project. In **SQL Editor**, run `supabase/migrations/20261204000000_init.sql` once (or `supabase db push` with the CLI).
2. In Supabase **Authentication → URL Configuration**, set the Site URL to your Vercel URL and add `https://<your-app>.vercel.app/**` to Redirect URLs.
3. Copy `.env.example` to `.env.local` (local) or add the same variables in Vercel → Project → Settings → Environment Variables.
4. `npm install` and `npm run dev`.

| Variable | Where | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API | public |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | same page, "anon public" / publishable key | public, protected by row level security |
| `SUPABASE_SERVICE_ROLE_KEY` | same page, "service_role" / secret key | **server only, never share**. Optional: lets the app send invitation emails |
| `UNPAYWALL_EMAIL` | your email | optional, Unpaywall asks callers for a contact email |

## Development

```bash
npx supabase start        # local Supabase (Docker)
npm run dev
npm test                  # parser and duplicate-detection tests
```
