#!/usr/bin/env python3
"""Check public/data/verbs/ before it ships. Exit code 1 if anything is wrong. Run from the project root:
    python3 tools/validate_verbs.py
Only forms that pass can enter the question pool, because the app reads forms.json directly.
"""
import json, re, sys
from collections import defaultdict

errors = []
def err(m): errors.append(m)
load = lambda n: json.load(open(f'public/data/verbs/{n}.json', encoding='utf-8'))
verbs, patterns, forms, sc = load('verbs'), load('patterns'), load('forms'), load('scenarios')

LEVELS = {'beginner', 'intermediate', 'advanced'}
POS = {'noun', 'pronoun', 'verb', 'auxiliary', 'particle'}
# Wrong things ChatGPT's draft contained, or that learners commonly get wrong. Add to this list as you find more.
KNOWN_BAD = ['main jao', 'main jaiye', 'main jaa', 'tum jaiye']
ARABIC = re.compile(r'^[\u0600-\u06FF\u200c ]+$')

vids = [v['id'] for v in verbs]
pids = [p['id'] for p in patterns]
sids = list(sc['subjects'])
for dup in {i for i in vids + pids if (vids + pids).count(i) > 1}: err(f'duplicate id {dup}')
for p in patterns:
    if p['level'] not in LEVELS: err(f"pattern {p['id']}: bad level")
    if not p.get('short') or not p.get('mood'): err(f"pattern {p['id']}: needs short and mood")
    for n in p['near']:
        if n not in pids: err(f"pattern {p['id']}: unknown near {n}")
    if p['id'] not in sc['templates'] or not sc['templates'][p['id']]: err(f"pattern {p['id']}: no scenario templates")
for pid, ts in sc['templates'].items():
    if pid not in pids: err(f'templates for unknown pattern {pid}')
    for t in ts:
        for ph in re.findall(r'\{(\w+)\}', t):
            if ph not in {'S', 's', 'be', 'was', 'have', 'addr', 'base', 'ing', 'past', 'pp', 'hab', 'O'}: err(f'{pid}: unknown placeholder {{{ph}}}')

seen = set(); by_vs = defaultdict(dict)
for f in forms:
    key = (f['verb'], f['pattern'], f['subject'])
    if key in seen: err(f'duplicate form {key}')
    seen.add(key)
    if f['verb'] not in vids or f['pattern'] not in pids or f['subject'] not in sids: err(f'form {key}: unknown verb/pattern/subject'); continue
    if not f['tokens']: err(f'form {key}: no tokens'); continue
    for t in f['tokens']:
        if len(t) != 4 or not all(t): err(f'form {key}: bad token {t}'); continue
        if t[2] not in POS: err(f'form {key}: bad pos {t[2]}')
        if not ARABIC.match(t[0]): err(f'form {key}: script token not Urdu script: {t[0]}')
        if not re.match(r'^[a-z]+$', t[1].replace(' ', '')): err(f'form {key}: roman token has odd characters: {t[1]}')
    roman = ' '.join(t[1] for t in f['tokens'])
    if roman in KNOWN_BAD: err(f'form {key}: known-bad sentence "{roman}"')
    by_vs[(f['verb'], f['subject'])][f['pattern']] = ' '.join(t[0] for t in f['tokens'])
    if f['pattern'] in ('imperative', 'negative_imperative') and f['subject'] not in ('tum', 'aap'): err(f'form {key}: commands only for tum/aap')

# Every verb/subject needs at least 4 distinct patterns so a question can have 3 wrong answers at the beginner level.
for (v, s), by_p in by_vs.items():
    texts = list(by_p.values())
    if len(set(texts)) != len(texts): err(f'{v}/{s}: two patterns have the same sentence')
    beginner = [p for p in by_p if next(x for x in patterns if x['id'] == p)['level'] == 'beginner']
    if len(beginner) < 4: err(f'{v}/{s}: only {len(beginner)} beginner patterns')
for v in vids:
    for p in pids:
        if not any((v, p, s) in seen for s in sids): err(f'verb {v}: no form for pattern {p}')

print(f'{len(verbs)} verbs, {len(patterns)} patterns, {len(forms)} forms')
if errors:
    print(f'{len(errors)} PROBLEMS:'); [print(' -', e) for e in errors[:40]]; sys.exit(1)
print('OK')
