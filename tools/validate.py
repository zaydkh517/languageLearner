#!/usr/bin/env python3
"""Check the data files before pushing. Exit code 1 if anything is wrong.

Run from the project root:  python3 tools/validate.py
"""
import json, re, sys

POS = {'noun', 'pronoun', 'verb', 'adjective', 'adverb', 'postposition',
       'conjunction', 'question', 'auxiliary', 'particle', 'interjection', 'number'}
TYPES = {'statement', 'question', 'command'}
errors = []

def err(msg): errors.append(msg)

words = json.load(open('public/data/words.json'))
examples = json.load(open('public/data/examples.json'))
sentences = json.load(open('public/data/sentences.json'))
approved = set(json.load(open('public/data/verified.json'))['approved'])

# Words: unique ids, required fields, valid part of speech.
ids = [w['id'] for w in words]
for dup in {i for i in ids if ids.count(i) > 1}: err(f'duplicate word id {dup}')
for w in words:
    for f in ('id', 'en', 'pos', 'ur', 'urTr', 'pa', 'paTr'):
        if not w.get(f): err(f"word {w.get('id')}: missing {f}")
    if w.get('pos') not in POS: err(f"word {w['id']}: bad pos {w.get('pos')}")

# Examples: every word has at least one, with all five fields; no orphans.
for w in words:
    if not examples.get(w['id']): err(f"word {w['id']}: no example sentence")
for wid, lst in examples.items():
    if wid not in ids: err(f'examples for unknown word {wid}')
    for n, e in enumerate(lst):
        if set(e) != {'en', 'ur', 'urTr', 'pa', 'paTr'} or not all(e.values()):
            err(f'example {wid}:{n} malformed')

# Sentences: valid type, tokens rebuild the sentence text, valid pos on every token.
sids = [s['id'] for s in sentences]
for dup in {i for i in sids if sids.count(i) > 1}: err(f'duplicate sentence id {dup}')
for s in sentences:
    if s.get('type') not in TYPES: err(f"sentence {s['id']}: bad type")
    for f in ('en', 'tense', 'typeWhy', 'tenseWhy'):
        if not s.get(f): err(f"sentence {s['id']}: missing {f}")
    for lang in ('ur', 'pa'):
        block = s.get(lang) or {}
        toks = block.get('tokens', [])
        if not toks: err(f"sentence {s['id']}.{lang}: no tokens"); continue
        for t in toks:
            if len(t) not in (4, 5) or t[2] not in POS: err(f"sentence {s['id']}.{lang}: bad token {t}")
        rebuilt = ' '.join(t[0] for t in toks).rstrip('؟')
        if rebuilt != block['text'].rstrip('؟'): err(f"sentence {s['id']}.{lang}: tokens do not rebuild the text")

# Verified keys must point at real items.
valid = {f'w:{w["id"]}' for w in words} | {f's:{s["id"]}' for s in sentences}
valid |= {f'e:{wid}:{n}' for wid, lst in examples.items() for n in range(len(lst))}
valid |= {f"v:{f['verb']}|{f['pattern']}|{f['subject']}" for f in json.load(open('public/data/verbs/forms.json'))}
for k in sorted(approved - valid): err(f'verified.json has unknown key {k}')

few = sum(1 for w in words if len(examples.get(w['id'], [])) < 3)
print(f'{few} words have fewer than 3 examples')
print(f'{len(words)} words, {sum(map(len, examples.values()))} examples, '
      f'{len(sentences)} sentences, {len(approved)} approved')
if errors:
    print(f'{len(errors)} PROBLEMS:'); [print(' -', e) for e in errors]; sys.exit(1)
print('OK')
import subprocess; sys.exit(subprocess.call([sys.executable, 'tools/validate_verbs.py']))
