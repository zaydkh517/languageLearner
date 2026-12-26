#!/usr/bin/env python3
"""Generate Urdu pronunciation files with Azure Speech and save them in public/audio/ur/.

The app plays these saved files; it never calls Azure. Run this on your Mac when words change.
Needs a free Azure Speech resource. Set the key in your own terminal, never in chat:
    export AZURE_SPEECH_KEY=...   AZURE_SPEECH_REGION=eastus

    python3 tools/make_audio.py --sample              two sample files (both voices) to pick a voice
    python3 tools/make_audio.py --voice ur-PK-UzmaNeural [--limit N]   make missing files, skip existing
Files: w-<word id>.mp3, e-<word id>-<n>.mp3, s-<sentence id>.mp3 and v-<verb>-<pattern>-<subject>.mp3 (verb forms), g-<example id> (Guide rule examples) and p-<phrase id> (Guide phrases). public/audio/index.json lists what exists (the app hides 🔊 for the rest).
"""
import argparse, json, os, sys, time
from xml.sax.saxutils import escape
import requests

VOICES = ['ur-PK-UzmaNeural', 'ur-PK-AsadNeural']
OUT = 'public/audio/ur'
key, region = os.environ.get('AZURE_SPEECH_KEY'), os.environ.get('AZURE_SPEECH_REGION')

def speak(text, voice):
    ssml = f'<speak version="1.0" xml:lang="ur-PK"><voice name="{voice}">{escape(text)}</voice></speak>'
    for attempt in range(4):
        r = requests.post(f'https://{region}.tts.speech.microsoft.com/cognitiveservices/v1', data=ssml.encode('utf-8'), timeout=30,
            headers={'Ocp-Apim-Subscription-Key': key, 'Content-Type': 'application/ssml+xml',
                     'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3', 'User-Agent': 'learnurdu-audio'})
        if r.status_code == 200: return r.content
        if r.status_code in (429, 503): time.sleep(2 ** attempt); continue
        sys.exit(f'Azure said {r.status_code}: {r.text[:200]}')
    sys.exit('Azure kept refusing (rate limit). Run again later; finished files are kept.')

ap = argparse.ArgumentParser()
ap.add_argument('--sample', action='store_true')
ap.add_argument('--voice', choices=VOICES)
ap.add_argument('--limit', type=int, default=0, help='stop after N new files')
a = ap.parse_args()
if not key or not region: sys.exit('Set AZURE_SPEECH_KEY and AZURE_SPEECH_REGION first (see the top of this file).')
os.makedirs(OUT, exist_ok=True)

words = json.load(open('public/data/words.json', encoding='utf-8'))
if a.sample:
    for v in VOICES:
        path = f'public/audio/sample-{v}.mp3'
        open(path, 'wb').write(speak(words[0]['ur'] + '، ' + words[1]['ur'], v)); print('wrote', path)
    sys.exit()
if not a.voice: sys.exit('Pick a voice with --voice (try --sample first).')

examples = json.load(open('public/data/examples.json', encoding='utf-8'))
jobs = [(f"w-{w['id']}", w['ur']) for w in words]
jobs += [(f"e-{w['id']}-{n}", e['ur']) for w in words for n, e in enumerate(examples.get(w['id'], []))]
sentences = json.load(open('public/data/sentences.json', encoding='utf-8'))
forms = json.load(open('public/data/verbs/forms.json', encoding='utf-8'))
jobs += [(f"s-{x['id']}", x['ur']['text']) for x in sentences]
jobs += [(f"v-{f['verb']}-{f['pattern']}-{f['subject']}", ' '.join(t[0] for t in f['tokens'])) for f in forms]
guide = json.load(open('public/data/guide.json', encoding='utf-8'))
jobs += [(f"g-{e['id']}", e['ur']) for t in guide['topics'] for s in t['sections'] for e in s.get('ex', [])]
jobs += [(f"p-{p['id']}", p['ur']) for pl in guide['places'] for p in pl['phrases']]
made = 0
for name, text in jobs:
    path = f'{OUT}/{name}.mp3'
    if os.path.exists(path): continue
    if a.limit and made >= a.limit: break
    open(path, 'wb').write(speak(text, a.voice)); made += 1
    print(f'{made}: {name}')
have = sorted(f[:-4] for f in os.listdir(OUT) if f.endswith('.mp3'))
json.dump(have, open('public/audio/index.json', 'w'))
print(f'{made} new, {len(have)} files in total')
