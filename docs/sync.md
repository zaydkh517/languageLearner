# Cloud sync (Supabase)

Code: `src/app/sync.js`. Project: qbtauoqmiepqkgiexuyl. The publishable key in `src/app/sync.js` is public by design;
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

## Invite-only accounts (decided: a few people the owner knows)
1. Authentication > Sign In / Providers > Email: turn OFF "Allow new users to sign up". Strangers can then no longer create accounts (the app's "Create account" button fails for them).
2. For each person: Authentication > Users > Add user > Create new user. Enter their email and a password, tick "Auto Confirm User", and send them the password. They use "Sign in" on the Profile tab.
3. Forgotten password: Authentication > Users > pick the user > set a new password.
4. Optional, caps what one account can store (the data column is free-form JSON):

       alter table progress add constraint progress_size check (pg_column_size(data) < 200000);

Open sign-up would also need working SMTP (the built-in mailer is rate-limited), "Confirm email" on, and CAPTCHA; not done on purpose.

Sign-in is email + password, using "Sign in" on each device. ("Create account" only works while open sign-up is on, so it fails now.)

## How it merges
Per card the copy with more answers wins; XP is the max; everything else comes from the newer copy.
Syncs on app open, 4 s after any change, and from Profile > Sync now.
