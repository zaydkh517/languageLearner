#!/usr/bin/env python3
"""Write public/data/verbs/verbs.json and public/data/verbs/forms.json from the hand-written tables below.

Every form the app can ask about is written out in forms.json, so the app never conjugates anything.
To add a verb: add one entry to VERBS (see docs/verbs.md), run this script, then tools/validate_verbs.py.
All Urdu here is an unverified draft until the family in Lahore checks it.

Run from the project root:  python3 tools/build_verb_forms.py
"""
import json

# subject id -> (script, roman, script+ne, roman+ne, english gloss, gender, number, present aux, past aux)
SUBJECTS = {
    'main_m': ('میں', 'main', 'میں نے', 'maine', 'I',  'm', 'sg', ('ہوں', 'hoon'), ('تھا', 'tha')),
    'main_f': ('میں', 'main', 'میں نے', 'maine', 'I',  'f', 'sg', ('ہوں', 'hoon'), ('تھی', 'thi')),
    'wo_m':   ('وہ', 'wo', 'اس نے', 'usne', 'he',  'm', 'sg', ('ہے', 'hai'),  ('تھا', 'tha')),
    'wo_f':   ('وہ', 'wo', 'اس نے', 'usne', 'she', 'f', 'sg', ('ہے', 'hai'),  ('تھی', 'thi')),
    'hum':    ('ہم', 'hum', 'ہم نے', 'humne', 'we', 'm', 'pl', ('ہیں', 'hain'), ('تھے', 'the')),
    'tum':    ('تم', 'tum', 'تم نے', 'tumne', 'you (friend)', 'm', 'pl', ('ہو', 'ho'), ('تھے', 'the')),
    'aap':    ('آپ', 'aap', 'آپ نے', 'aapne', 'you (respectful)', 'm', 'pl', ('ہیں', 'hain'), ('تھے', 'the')),
}
IMPERATIVE_SUBJECTS = ['tum', 'aap']

# raha / habitual ending by (gender, number)
RAHA = {('m', 'sg'): ('رہا', 'raha'), ('f', 'sg'): ('رہی', 'rahi'), ('m', 'pl'): ('رہے', 'rahe')}
HAB_END = {('m', 'sg'): ('تا', 'ta'), ('f', 'sg'): ('تی', 'ti'), ('m', 'pl'): ('تے', 'te')}
# past "was/were" for an object (used when the verb agrees with the object after "ne")
OBJ_PRESENT = {'sg': ('ہے', 'hai'), 'pl': ('ہیں', 'hain')}
OBJ_PAST = {('m', 'sg'): ('تھا', 'tha'), ('f', 'sg'): ('تھی', 'thi'), ('m', 'pl'): ('تھے', 'the'), ('f', 'pl'): ('تھیں', 'thin')}
# future ending by subject: "ga" agrees with the subject; the subjunctive part depends on the person
GA = {('m', 'sg'): ('گا', 'ga'), ('f', 'sg'): ('گی', 'gi'), ('m', 'pl'): ('گے', 'ge')}

# Each verb: en = (base, he-form, -ing, past, past participle); stem = used before "raha";
# hab = root before ta/ti/te; perf = (m sg, m pl, f sg, f pl); fut = subjunctive for (main, wo, hum/aap, tum);
# imp = (tum, aap); obj = (script, roman, english, gender, number) for verbs that take "ne" in the past.
V = lambda *a: a
VERBS = {
  'jaana':  dict(ur='جانا', tr='jaana', en='to go', eng=('go', 'goes', 'going', 'went', 'gone'),
                 stem=('جا', 'jaa'), hab=('جا', 'jaa'),
                 perf=(('گیا', 'gaya'), ('گئے', 'gaye'), ('گئی', 'gayi'), ('گئیں', 'gayin')),
                 fut=(('جاؤں', 'jaaun'), ('جائے', 'jaaye'), ('جائیں', 'jaayen'), ('جاؤ', 'jaao')),
                 imp=(('جاؤ', 'jao'), ('جائیے', 'jaiye')), obj=None),
  'aana':   dict(ur='آنا', tr='aana', en='to come', eng=('come', 'comes', 'coming', 'came', 'come'),
                 stem=('آ', 'aa'), hab=('آ', 'aa'),
                 perf=(('آیا', 'aaya'), ('آئے', 'aaye'), ('آئی', 'aayi'), ('آئیں', 'aayin')),
                 fut=(('آؤں', 'aaun'), ('آئے', 'aaye'), ('آئیں', 'aayen'), ('آؤ', 'aao')),
                 imp=(('آؤ', 'aao'), ('آئیے', 'aaiye')), obj=None),
  'khaana': dict(ur='کھانا', tr='khaana', en='to eat', eng=('eat', 'eats', 'eating', 'ate', 'eaten'),
                 stem=('کھا', 'khaa'), hab=('کھا', 'khaa'),
                 perf=(('کھایا', 'khaya'), ('کھائے', 'khaye'), ('کھائی', 'khayi'), ('کھائیں', 'khayin')),
                 fut=(('کھاؤں', 'khaaun'), ('کھائے', 'khaaye'), ('کھائیں', 'khaayen'), ('کھاؤ', 'khaao')),
                 imp=(('کھاؤ', 'khao'), ('کھائیے', 'khaiye')), obj=('روٹی', 'roti', 'roti', 'f', 'sg')),
  'karna':  dict(ur='کرنا', tr='karna', en='to do', eng=('do', 'does', 'doing', 'did', 'done'),
                 stem=('کر', 'kar'), hab=('کر', 'kar'),
                 perf=(('کیا', 'kiya'), ('کیے', 'kiye'), ('کی', 'ki'), ('کیں', 'kin')),
                 fut=(('کروں', 'karoon'), ('کرے', 'kare'), ('کریں', 'karen'), ('کرو', 'karo')),
                 imp=(('کرو', 'karo'), ('کیجیے', 'kijiye')), obj=('کام', 'kaam', 'the work', 'm', 'sg')),
  'peena':  dict(ur='پینا', tr='peena', en='to drink', eng=('drink', 'drinks', 'drinking', 'drank', 'drunk'),
                 stem=('پی', 'pee'), hab=('پی', 'pee'),
                 perf=(('پیا', 'piya'), ('پیے', 'piye'), ('پی', 'pi'), ('پیں', 'pin')),
                 fut=(('پیوں', 'peeyoon'), ('پیے', 'piye'), ('پئیں', 'piyen'), ('پیو', 'pio')),
                 imp=(('پیو', 'pio'), ('پیجیے', 'pijiye')), obj=('پانی', 'paani', 'water', 'm', 'sg')),
  'lena':   dict(ur='لینا', tr='leena', en='to take', eng=('take', 'takes', 'taking', 'took', 'taken'),
                 stem=('لے', 'le'), hab=('لی', 'le'),
                 perf=(('لیا', 'liya'), ('لیے', 'liye'), ('لی', 'li'), ('لیں', 'lin')),
                 fut=(('لوں', 'loon'), ('لے', 'le'), ('لیں', 'len'), ('لو', 'lo')),
                 imp=(('لو', 'lo'), ('لیجیے', 'lijiye')), obj=('کتاب', 'kitaab', 'a book', 'f', 'sg')),
  'dena':   dict(ur='دینا', tr='deena', en='to give', eng=('give', 'gives', 'giving', 'gave', 'given'),
                 stem=('دے', 'de'), hab=('دی', 'de'),
                 perf=(('دیا', 'diya'), ('دیے', 'diye'), ('دی', 'di'), ('دیں', 'din')),
                 fut=(('دوں', 'doon'), ('دے', 'de'), ('دیں', 'den'), ('دو', 'do')),
                 imp=(('دو', 'do'), ('دیجیے', 'dijiye')), obj=('پیسے', 'paise', 'the money', 'm', 'pl')),
  'dekhna': dict(ur='دیکھنا', tr='dekhna', en='to watch / see', eng=('watch', 'watches', 'watching', 'watched', 'watched'),
                 stem=('دیکھ', 'dekh'), hab=('دیکھ', 'dekh'),
                 perf=(('دیکھا', 'dekha'), ('دیکھے', 'dekhe'), ('دیکھی', 'dekhi'), ('دیکھیں', 'dekhin')),
                 fut=(('دیکھوں', 'dekhoon'), ('دیکھے', 'dekhe'), ('دیکھیں', 'dekhen'), ('دیکھو', 'dekho')),
                 imp=(('دیکھو', 'dekho'), ('دیکھیے', 'dekhiye')), obj=('فلم', 'film', 'a film', 'f', 'sg')),
  'bolna':  dict(ur='بولنا', tr='bolna', en='to speak / tell', eng=('tell', 'tells', 'telling', 'told', 'told'),
                 stem=('بول', 'bol'), hab=('بول', 'bol'),
                 perf=(('بولا', 'bola'), ('بولے', 'bole'), ('بولی', 'boli'), ('بولیں', 'bolin')),
                 fut=(('بولوں', 'boloon'), ('بولے', 'bole'), ('بولیں', 'bolen'), ('بولو', 'bolo')),
                 imp=(('بولو', 'bolo'), ('بولیے', 'boliye')), obj=('سچ', 'sach', 'the truth', 'm', 'sg')),
  'baithna': dict(ur='بیٹھنا', tr='baithna', en='to sit', eng=('sit', 'sits', 'sitting', 'sat', 'sat'),
                 stem=('بیٹھ', 'baith'), hab=('بیٹھ', 'baith'),
                 perf=(('بیٹھا', 'baitha'), ('بیٹھے', 'baithe'), ('بیٹھی', 'baithi'), ('بیٹھیں', 'baithin')),
                 fut=(('بیٹھوں', 'baithoon'), ('بیٹھے', 'baithe'), ('بیٹھیں', 'baithen'), ('بیٹھو', 'baitho')),
                 imp=(('بیٹھو', 'baitho'), ('بیٹھیے', 'baithiye')), obj=None),
}

PATTERNS = ['present_continuous', 'simple_past', 'present_perfect', 'past_perfect', 'future',
            'imperative', 'negative_imperative', 'present_habitual', 'past_continuous', 'past_habitual']
PERF_INDEX = {('m', 'sg'): 0, ('m', 'pl'): 1, ('f', 'sg'): 2, ('f', 'pl'): 3}


def tok(pair, pos, gloss):
    return [pair[0], pair[1], pos, gloss]


def build_form(vid, v, pattern, sid):
    """Return the token list for one (verb, pattern, subject), or None if that pairing does not exist."""
    s_ur, s_tr, ne_ur, ne_tr, s_en, gender, number, aux_now, aux_was = SUBJECTS[sid]
    agree = (gender, number)
    verb_en = v['en'].replace('to ', '')
    obj = v['obj']
    uses_ne = obj is not None and pattern in ('simple_past', 'present_perfect', 'past_perfect')
    subject = [ne_ur, ne_tr, 'pronoun', f'{s_en} (+ ne: the doer of a finished action)'] if uses_ne \
        else [s_ur, s_tr, 'pronoun', s_en]
    obj_tok = [[obj[0], obj[1], 'noun', obj[2]]] if obj else []
    stem = tok(v['stem'], 'verb', f'{verb_en} (stem)')

    if pattern in ('imperative', 'negative_imperative'):
        if sid not in IMPERATIVE_SUBJECTS: return None
        word = v['imp'][IMPERATIVE_SUBJECTS.index(sid)]
        form = tok(word, 'verb', f'{verb_en} ({"casual command" if sid == "tum" else "polite command"})')
        neg = []
        if pattern == 'negative_imperative':
            neg = [['مت', 'mat', 'particle', "don't"]] if sid == 'tum' else [['نہ', 'na', 'particle', "please don't"]]
        return [[s_ur, s_tr, 'pronoun', s_en]] + obj_tok + neg + [form]

    if pattern in ('present_continuous', 'past_continuous'):
        raha = tok(RAHA[agree], 'auxiliary', 'raha/rahi/rahe: ongoing (-ing)')
        aux = tok(aux_now, 'auxiliary', 'is/am/are') if pattern == 'present_continuous' else tok(aux_was, 'auxiliary', 'was/were')
        return [subject] + obj_tok + [stem, raha, aux]

    if pattern in ('present_habitual', 'past_habitual'):
        hab = (v['hab'][0] + HAB_END[agree][0], v['hab'][1] + HAB_END[agree][1])
        aux = tok(aux_now, 'auxiliary', 'is/am/are') if pattern == 'present_habitual' else tok(aux_was, 'auxiliary', 'was/were')
        return [subject] + obj_tok + [tok(hab, 'verb', f'{verb_en} (habit: ta/ti/te)'), aux]

    if pattern == 'future':
        part = v['fut'][{'main': 0, 'wo': 1, 'hum': 2, 'aap': 2, 'tum': 3}[s_tr]]
        return [subject] + obj_tok + [tok(part, 'verb', f'{verb_en} (will, part 1)'),
                                       tok(GA[agree], 'particle', 'ga/gi/ge: marks the future')]

    # Perfective patterns: with "ne" the verb agrees with the object, otherwise with the subject.
    ag = (obj[3], obj[4]) if uses_ne else agree
    perf = tok(v['perf'][PERF_INDEX[ag]], 'verb', f'{verb_en} (finished)')
    if pattern == 'simple_past':
        return [subject] + obj_tok + [perf]
    if uses_ne:
        aux = tok(OBJ_PRESENT[obj[4]], 'auxiliary', 'has/have') if pattern == 'present_perfect' \
            else tok(OBJ_PAST[ag], 'auxiliary', 'had')
    else:
        aux = tok(aux_now, 'auxiliary', 'has/have') if pattern == 'present_perfect' else tok(aux_was, 'auxiliary', 'had')
    return [subject] + obj_tok + [perf, aux]


def main():
    verbs_out, forms = [], []
    for vid, v in VERBS.items():
        o = v['obj']
        verbs_out.append({
            'id': vid, 'ur': v['ur'], 'tr': v['tr'], 'en': v['en'],
            'eng': dict(zip(['base', 'third', 'ing', 'past', 'pp'], v['eng'])),
            'object': None if not o else {'ur': o[0], 'tr': o[1], 'en': o[2], 'gender': o[3], 'number': o[4]},
        })
        for p in PATTERNS:
            for sid in SUBJECTS:
                tokens = build_form(vid, v, p, sid)
                if tokens: forms.append({'verb': vid, 'pattern': p, 'subject': sid, 'tokens': tokens})

    def dump(path, rows):  # one row per line so a human can read and diff it
        with open(path, 'w', encoding='utf-8') as f:
            f.write('[\n' + ',\n'.join(json.dumps(r, ensure_ascii=False) for r in rows) + '\n]\n')
    dump('public/data/verbs/verbs.json', verbs_out)
    dump('public/data/verbs/forms.json', forms)
    print(f'{len(verbs_out)} verbs, {len(forms)} forms written')


if __name__ == '__main__':
    main()
