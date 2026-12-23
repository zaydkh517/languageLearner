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
       -- newer projects don't expose new tables to the API roles; without this: "permission denied for table progress"
       grant select, insert, update on table public.progress to authenticated;

2. Authentication > Providers > Email: turn OFF "Confirm email" (Supabase's built-in mailer failed with a 500, so no email is used).
3. Authentication > URL Configuration: Site URL = https://learnurdu69.netlify.app

Sign-in is email + password: "Create account" once, "Sign in" on other devices. Forgotten password: reset it in the dashboard (Authentication > Users).

## How it merges
Per card the copy with more answers wins; XP is the max; everything else comes from the newer copy.
Syncs on app open, 4 s after any change, and from Profile > Sync now.
