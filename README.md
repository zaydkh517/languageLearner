# LearnUrdu

A personal Urdu and Lahori Punjabi learning app: spaced-repetition flashcards, grammar drills, a verb and tense challenge, a phrase guide, and audio. It is a PWA (installable from Safari) with optional cross-device sync through Supabase.

**Live app:** https://learnurdu69.netlify.app  
**How it works** (design, sync, security, testing): [docs/how-it-works.md](docs/how-it-works.md)

## Layout
```
public/        What Netlify serves (netlify.toml: publish = "public")
  index.html, review.html, sw.js, manifest.webmanifest, _headers
  css/  fonts/  audio/  data/        styles, fonts, Urdu audio, JSON content
  js/app.js                          BUILT bundle of src/ (committed)
  js/review.js                       family review page script (plain, not bundled)
src/app/       The app as ES modules (entry: main.js)
src/verbs/     Verb & Tense Challenge (TypeScript)
tools/         Python scripts: validate data, add content batches, generate audio
tests/         unit/ (node:test, real modules behind a fake DOM), python/ (tool tests), acceptance/ (headless Chrome), smoke.mjs
docs/          how-it-works.md (start here), sync.md, verbs.md
```

## Set up
```
npm install
npm run build        # bundle src/ into public/js/app.js (commit the result)
cd public && python3 -m http.server 8137 --bind 127.0.0.1    # open http://localhost:8137
```

## Before every push
```
npm run build && npm run typecheck
npm test                 # JS unit tests + Python tool tests + data validation (no browser)
npm run test:accept      # user-story tests per tab in headless Chrome, with the real security headers
npm run test:smoke       # quick browser check; both browser suites start and stop their own server
npm run test:all         # everything above, in order
```
Bump `CACHE` in `public/sw.js` whenever a served file changes, or installed phones keep the old version.

## Notes
- Progress is stored per browser (`localStorage`); sync is optional and per account. Sign-up should stay invite-only (see `docs/sync.md`).
- All Punjabi is an unverified draft until family review is applied (`tools/apply_review.py`).

## License
Viewable, not reusable: all rights reserved. See [LICENSE](LICENSE).
