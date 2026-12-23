# Cloud sync (Supabase)

Code: `sync.js`. Project: qbtauoqmiepqkgiexuyl. The publishable key in `sync.js` is public by design;
the row-level-security policy below is what protects data. Never put the `service_role` key in this repo.

## One-time setup (Supabase dashboard)
1. SQL editor, run:

       create table progress (
         user_id uuid primary key references auth.users on delete cascade,
         data jsonb not null,
         updated_at timestamptz not null default now()
       );
       alter table progress enable row level security;
       create policy "own row" on progress for all
         using (auth.uid() = user_id) with check (auth.uid() = user_id);

2. Authentication > Email Templates > "Magic Link": make the body show the code, e.g.
   `Your LearnUrdu code: {{ .Token }}`. (A link would open Safari, not the home-screen app.)
3. Authentication > URL Configuration: Site URL = https://learnurdu69.netlify.app

## How it merges
Per card the copy with more answers wins; XP is the max; everything else comes from the newer copy.
Syncs on app open, 4 s after any change, and from Profile > Sync now.
