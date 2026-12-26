#!/usr/bin/env python3
"""Merge a content batch into the data files, keep their formatting, then validate.

  python3 tools/add_batch.py batch.json

batch.json: {"words": [...], "examples": {"word_id": [...]}, "sentences": [...]}
 - words are appended to public/data/words.json (bank order = learning order)
 - examples are appended to a word's list (new or existing word); exact duplicates are skipped
 - sentences are appended to public/data/sentences.json
Nothing is written if an id clashes or the result fails tools/validate.py.
"""
import json, subprocess, sys

batch = json.load(open(sys.argv[1]))
words = json.load(open('public/data/words.json'))
examples = json.load(open('public/data/examples.json'))
sentences = json.load(open('public/data/sentences.json'))

have = {w['id'] for w in words}
for w in batch.get('words', []):
    if w['id'] in have: sys.exit(f"word id already exists: {w['id']}")
    have.add(w['id'])
words += batch.get('words', [])

added = 0
for wid, lst in batch.get('examples', {}).items():
    if wid not in have: sys.exit(f'examples for unknown word: {wid}')
    cur = examples.setdefault(wid, [])
    for e in lst:
        if e not in cur: cur.append(e); added += 1

sids = {s['id'] for s in sentences}
for s in batch.get('sentences', []):
    if s['id'] in sids: sys.exit(f"sentence id already exists: {s['id']}")
sentences += batch.get('sentences', [])

dump = lambda x: json.dumps(x, ensure_ascii=False)
def sentence_text(s):
    def lang(l):
        toks = ',\n  '.join(dump(t) for t in s[l]['tokens'])
        return f'{{"text":{dump(s[l]["text"])},"tr":{dump(s[l]["tr"])},"tokens":[\n  {toks}]}}'
    return (f'{{"id":{dump(s["id"])},"en":{dump(s["en"])},"type":{dump(s["type"])},"tense":{dump(s["tense"])},\n'
            f' "typeWhy":{dump(s["typeWhy"])},\n "tenseWhy":{dump(s["tenseWhy"])},\n'
            f' "ur":{lang("ur")},\n "pa":{lang("pa")}}}')

PATHS = [f'public/data/{n}.json' for n in ('words', 'examples', 'sentences')]
originals = {p: open(p, 'rb').read() for p in PATHS}  # to roll back if the batch fails validation

open('public/data/words.json', 'w').write('[\n' + ',\n'.join(dump(w) for w in words) + '\n]\n')
open('public/data/examples.json', 'w').write('{\n' + ',\n'.join(f'{dump(k)}:{dump(v)}' for k, v in examples.items()) + '\n}\n')
open('public/data/sentences.json', 'w').write('[\n' + ',\n\n'.join(sentence_text(s) for s in sentences) + '\n]\n')
print(f"added {len(batch.get('words', []))} words, {added} examples, {len(batch.get('sentences', []))} sentences")
status = subprocess.call([sys.executable, 'tools/validate.py'])
if status:
    for p, content in originals.items(): open(p, 'wb').write(content)
    print('Batch rejected: data files restored to how they were.')
sys.exit(status)
