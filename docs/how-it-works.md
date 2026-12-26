# How LearnUrdu works (plain English)

## Overview
I'm a heritage learner of Urdu and Lahori Punjabi. Existing apps don't teach the two side by side, so I built one for myself. It is a web app installed to my iPhone home screen, with flashcards on a spaced-repetition schedule, grammar drills, and audio. I made the product decisions and built it with AI assistance (Claude Code).

## The pieces
| Piece | What it is | Where |
|---|---|---|
| App | One page, plain JavaScript split into ES modules, no framework. esbuild bundles it into one file. Tabs: Learn, Practice, Word Bank, Grammar, Guide, Profile. | `public/index.html`, `src/app/` |
| Content | Words, example sentences, and sentence breakdowns are JSON files, not code. | `public/data/*.json` |
| Verb challenge | The one TypeScript part: quiz questions about verb tenses, bundled with the rest of the app by esbuild. | `src/verbs/` |
| Offline | A service worker caches every file so the app works without internet. | `sw.js` |
| Sync | Optional. Signs in to Supabase and merges progress between devices. | `src/app/sync.js`, `docs/sync.md` |
| Hosting | Netlify serves the `public/` folder straight from GitHub. Pushing to `main` deploys. | `netlify.toml`, `public/_headers` |
| Tools | Python scripts that validate the data, add content in batches, and generate audio. | `tools/` |

## How data flows
1. The app loads the JSON files into memory when it opens.
2. Your progress (each card's box, right/wrong counts, XP, streak) is one object saved in the browser's `localStorage`.
3. If you're signed in, 4 seconds after any change the app pulls your row from Supabase, merges it with the local copy, saves the result, and uploads it.

No server of mine exists. The browser talks to Supabase directly, so the database has to protect itself (see "Security" below).

## Spaced repetition
- Each card has a `box` from 0 to 5. Higher box means you know it better.
- Each box has a wait before the card is due again: 0, 10 minutes, 1 day, 3 days, 5 days, 14 days (`GAPS` in `src/app/config.js`).
- Right answer on a due card: box goes up. Wrong answer: box drops by 2, and the card comes back 3 cards later in the same session.
- Only cards that are actually due can move up. Practicing early gives a little XP but never raises mastery. Without that rule, mastery would stop meaning anything.

## Sync and merging
Two devices can both change progress, so they need a merge rule (`mergeStates` in `src/app/sync.js`):
- For each card, keep the copy with more total answers.
- XP and best streak: take the larger.
- Everything else: take the more recently updated copy.

Known limit: verb-challenge progress isn't merged per item. The newest copy wins.

## Security
- The Supabase key in the repo is a *publishable* key. It is meant to be public. What stops anyone reading your data is **row-level security**: a database rule that says a row is only visible to the user whose id matches `auth.uid()`.
- The secret `service_role` key is never in the repo. A test checks for this.
- Login tokens are stored under a different key from progress, so they are never uploaded.
- The app builds HTML from strings, so anything typed by a user (an email, an imported backup) is escaped first, and imported backups only keep whitelisted fields.
- `_headers` sets a Content-Security-Policy: no framing, no scripts from other sites, and network calls only to the app itself and my Supabase project.

## Testing
- 198 JavaScript unit tests (`npm run test:unit`) run the real app modules behind a fake DOM, covering study scheduling, sync and merging, backups, escaping and the security headers.
- 35 Python tests cover the data tools, and `tools/validate.py` checks the data files for duplicates, missing fields, and sentences whose tokens don't add up.
- Headless-Chrome user-story tests per tab (`npm run test:accept`) and a smoke test (`npm run test:smoke`).

## Numbers
- 1,001 words, 3,003 example sentences, 129 breakdown sentences, 600 hand-written verb forms.
- About 4,280 pre-generated Urdu audio clips (Azure Pakistani Urdu voices, made by `tools/make_audio.py`).
- 233 unit tests (JavaScript and Python) plus browser tests.
- Zero runtime dependencies. Hosting cost: $0.
- Only 1 item has been verified by family so far. All Punjabi is still my draft.

## Decisions and why
- **Web app instead of native iOS:** no App Store, no Apple fee, and it does the same job as long as progress is saved.
- **PWA with offline cache:** it works on a plane and installs from Safari.
- **Plain JavaScript, no framework:** one user, small app, nothing to upgrade or break.
- **Pre-generated audio:** the Mac has no Urdu voice, and static files cost nothing to serve.
- **Data in JSON, not code:** I can add content without touching logic, and a validator can check it.
- **Family review step:** I can't verify Punjabi myself, so the app marks items "unverified" until relatives in Lahore approve them.
- **Hand-written verb forms:** the generator never conjugates anything itself, so a wrong ending can only come from data I can fix.

## What went wrong
- **"Sync failed: permission denied for table progress."** Row-level security was fine, but the database role had no `grant` on the table. Two layers control access: the grant says whether the role may touch the table at all, and the RLS policy says which rows. I fixed it with one SQL line and documented it.
- **Email sign-in failed.** Supabase's built-in mailer returned a 500, so I switched to email + password with email confirmation off.
- **Date rollover.** A UTC "today" flipped at 7 PM US Eastern, so streaks broke early. I changed it to local midnight.
- **Stale app on phones.** The service worker kept serving the old files until I added a cache version number to bump on every change.
