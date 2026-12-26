"""Tests for the Python tools: validate.py, validate_verbs.py, add_batch.py, apply_review.py.

Run:  python3 -m unittest discover -s tests/python -v
Every test works on a throwaway copy of tools/ and public/data/, so the real data is never touched.
"""
import json, shutil, subprocess, sys, tempfile, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class Sandbox(unittest.TestCase):
    """A temp copy of the project's tools and data, with helpers to edit data and run tools."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix='lu-tools-'))
        shutil.copytree(ROOT / 'tools', self.tmp / 'tools', ignore=shutil.ignore_patterns('__pycache__'))
        shutil.copytree(ROOT / 'public' / 'data', self.tmp / 'public' / 'data')
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)

    def path(self, name):
        return self.tmp / 'public' / 'data' / f'{name}.json'

    def load(self, name):
        return json.loads(self.path(name).read_text(encoding='utf-8'))

    def save(self, name, data):
        self.path(name).write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')

    def snapshot(self):
        return {p.name: p.read_bytes() for p in (self.tmp / 'public' / 'data').glob('*.json')}

    def run_tool(self, script, *args):
        return subprocess.run([sys.executable, f'tools/{script}', *map(str, args)], cwd=self.tmp, capture_output=True, text=True)

    def validate(self):
        return self.run_tool('validate.py')

    def assertInvalid(self, message):
        r = self.validate()
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn(message, r.stdout)


class ValidateTests(Sandbox):
    def test_real_data_passes(self):
        r = self.validate()
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn('OK', r.stdout)

    def test_duplicate_word_id(self):
        words = self.load('words'); words.append(dict(words[0])); self.save('words', words)
        self.assertInvalid(f"duplicate word id {words[0]['id']}")

    def test_bad_part_of_speech(self):
        words = self.load('words'); words[0]['pos'] = 'gerund'; self.save('words', words)
        self.assertInvalid('bad pos gerund')

    def test_missing_required_field(self):
        words = self.load('words'); words[0]['pa'] = ''; self.save('words', words)
        self.assertInvalid('missing pa')

    def test_word_without_example(self):
        examples = self.load('examples'); examples.pop(self.load('words')[0]['id']); self.save('examples', examples)
        self.assertInvalid('no example sentence')

    def test_examples_for_unknown_word(self):
        examples = self.load('examples'); examples['ghost'] = examples[next(iter(examples))]; self.save('examples', examples)
        self.assertInvalid('examples for unknown word ghost')

    def test_malformed_example(self):
        examples = self.load('examples'); first = next(iter(examples)); examples[first][0]['extra'] = 'x'; self.save('examples', examples)
        self.assertInvalid('malformed')

    def test_example_with_empty_field(self):
        examples = self.load('examples'); first = next(iter(examples)); examples[first][0]['paTr'] = ''; self.save('examples', examples)
        self.assertInvalid('malformed')

    def test_sentence_bad_type(self):
        s = self.load('sentences'); s[0]['type'] = 'exclamation'; self.save('sentences', s)
        self.assertInvalid('bad type')

    def test_sentence_tokens_must_rebuild_text(self):
        s = self.load('sentences'); s[0]['ur']['text'] += ' اضافی'; self.save('sentences', s)
        self.assertInvalid('do not rebuild the text')

    def test_sentence_token_with_bad_pos(self):
        s = self.load('sentences'); s[0]['pa']['tokens'][0][2] = 'wizard'; self.save('sentences', s)
        self.assertInvalid('bad token')

    def test_sentence_without_tokens(self):
        s = self.load('sentences'); s[0]['ur']['tokens'] = []; self.save('sentences', s)
        self.assertInvalid('no tokens')

    def test_duplicate_sentence_id(self):
        s = self.load('sentences'); s.append(dict(s[0])); self.save('sentences', s)
        self.assertInvalid('duplicate sentence id')

    def test_approval_for_nonexistent_item(self):
        self.save('verified', {'approved': ['w:no-such-word']})
        self.assertInvalid('unknown key w:no-such-word')

    def test_verb_form_duplicate(self):
        f = self.load('verbs/forms') if False else json.loads((self.tmp / 'public/data/verbs/forms.json').read_text(encoding='utf-8'))
        f.append(dict(f[0])); (self.tmp / 'public/data/verbs/forms.json').write_text(json.dumps(f, ensure_ascii=False), encoding='utf-8')
        self.assertInvalid('duplicate form')

    def test_verb_form_not_in_urdu_script(self):
        p = self.tmp / 'public/data/verbs/forms.json'; f = json.loads(p.read_text(encoding='utf-8'))
        f[0]['tokens'][0][0] = 'main'; p.write_text(json.dumps(f, ensure_ascii=False), encoding='utf-8')
        self.assertInvalid('not Urdu script')

    def test_verb_form_commands_only_for_tum_and_aap(self):
        p = self.tmp / 'public/data/verbs/forms.json'; f = json.loads(p.read_text(encoding='utf-8'))
        f.append({**next(x for x in f if x['pattern'] == 'imperative'), 'subject': 'hum'})
        p.write_text(json.dumps(f, ensure_ascii=False), encoding='utf-8')
        self.assertInvalid('commands only for tum/aap')


def word(i, **over):
    return {'id': f'batch{i}', 'en': f'thing {i}', 'pos': 'noun', 'ur': 'چیز', 'urTr': 'cheez', 'pa': 'شے', 'paTr': 'shay', **over}


def example(n=0):
    return {'en': f'This is thing {n}.', 'ur': 'یہ چیز ہے', 'urTr': 'yeh cheez hai', 'pa': 'ایہہ شے اے', 'paTr': 'eh shay ae'}


def sentence(i):
    toks = lambda a, b: [[a, b, 'pronoun', 'I'], ['ہوں', 'hoon', 'auxiliary', 'am']]
    return {'id': f'bs{i}', 'en': 'I am.', 'type': 'statement', 'tense': 'simple present', 'typeWhy': 'No question word.', 'tenseWhy': 'hoon is present.',
            'ur': {'text': 'میں ہوں', 'tr': 'main hoon', 'tokens': toks('میں', 'main')},
            'pa': {'text': 'میں آں', 'tr': 'main aan', 'tokens': [['میں', 'main', 'pronoun', 'I'], ['آں', 'aan', 'auxiliary', 'am']]}}


class AddBatchTests(Sandbox):
    def batch(self, **content):
        p = self.tmp / 'batch.json'; p.write_text(json.dumps(content, ensure_ascii=False), encoding='utf-8'); return p

    def good_batch(self):
        return self.batch(words=[word(1), word(2)], examples={'batch1': [example(1)], 'batch2': [example(2), example(3)]}, sentences=[sentence(1)])

    def test_adds_words_examples_and_sentences_and_stays_valid(self):
        before = (len(self.load('words')), len(self.load('sentences')))
        r = self.run_tool('add_batch.py', self.good_batch())
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn('added 2 words, 3 examples, 1 sentences', r.stdout)
        self.assertEqual((len(self.load('words')), len(self.load('sentences'))), (before[0] + 2, before[1] + 1))
        self.assertEqual(self.load('words')[-2]['id'], 'batch1', 'new words go at the END (bank order = learning order)')
        self.assertEqual(self.validate().returncode, 0)

    def test_keeps_the_one_item_per_line_layout(self):
        self.run_tool('add_batch.py', self.good_batch())
        lines = self.path('words').read_text(encoding='utf-8').splitlines()
        self.assertEqual(lines[0], '[')
        self.assertTrue(all(l.startswith('{') for l in lines[1:-1]))

    def test_rejects_duplicate_word_id_and_changes_nothing(self):
        before = self.snapshot()
        r = self.run_tool('add_batch.py', self.batch(words=[word(1, id=self.load('words')[0]['id'])]))
        self.assertNotEqual(r.returncode, 0); self.assertIn('already exists', r.stdout + r.stderr)
        self.assertEqual(self.snapshot(), before)

    def test_rejects_two_equal_ids_inside_one_batch(self):
        before = self.snapshot()
        r = self.run_tool('add_batch.py', self.batch(words=[word(1), word(1)]))
        self.assertNotEqual(r.returncode, 0); self.assertEqual(self.snapshot(), before)

    def test_rejects_examples_for_unknown_word(self):
        before = self.snapshot()
        r = self.run_tool('add_batch.py', self.batch(examples={'ghost': [example()]}))
        self.assertNotEqual(r.returncode, 0); self.assertIn('unknown word', r.stdout + r.stderr); self.assertEqual(self.snapshot(), before)

    def test_rejects_duplicate_sentence_id(self):
        before = self.snapshot()
        r = self.run_tool('add_batch.py', self.batch(sentences=[sentence(1, ), {**sentence(2), 'id': self.load('sentences')[0]['id']}]))
        self.assertNotEqual(r.returncode, 0); self.assertEqual(self.snapshot(), before)

    def test_skips_an_example_that_is_already_there(self):
        first = next(iter(self.load('examples').items()))
        r = self.run_tool('add_batch.py', self.batch(examples={first[0]: [first[1][0]]}))
        self.assertEqual(r.returncode, 0); self.assertIn('0 examples', r.stdout)
        self.assertEqual(len(self.load('examples')[first[0]]), len(first[1]))

    def test_running_the_same_batch_twice_is_refused(self):
        b = self.good_batch(); self.run_tool('add_batch.py', b)
        after_first = self.snapshot()
        self.assertNotEqual(self.run_tool('add_batch.py', b).returncode, 0)
        self.assertEqual(self.snapshot(), after_first)

    def test_a_batch_that_fails_validation_is_rolled_back(self):
        before = self.snapshot()
        r = self.run_tool('add_batch.py', self.batch(words=[word(1, pos='gerund')], examples={'batch1': [example()]}))
        self.assertNotEqual(r.returncode, 0)
        self.assertEqual(self.snapshot(), before, 'files were left modified although the batch is invalid')

    def test_a_word_without_examples_is_rolled_back(self):
        before = self.snapshot()
        r = self.run_tool('add_batch.py', self.batch(words=[word(1)]))
        self.assertNotEqual(r.returncode, 0); self.assertEqual(self.snapshot(), before)


class ApplyReviewTests(Sandbox):
    def results(self, **content):
        p = self.tmp / 'results.json'; p.write_text(json.dumps(content), encoding='utf-8'); return p

    def approved(self):
        return self.load('verified')['approved']

    def test_adds_approvals_sorted_and_unique(self):
        w = [x['id'] for x in self.load('words')[:3]]
        r = self.run_tool('apply_review.py', self.results(approved=[f'w:{w[2]}', f'w:{w[0]}', f'w:{w[0]}']))
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.approved(), sorted(set(self.approved())))
        self.assertIn(f'w:{w[0]}', self.approved()); self.assertIn(f'w:{w[2]}', self.approved())
        self.assertEqual(self.validate().returncode, 0)

    def test_lists_fixes_and_does_not_approve_them(self):
        wid = self.load('words')[5]['id']
        r = self.run_tool('apply_review.py', self.results(approved=[], fixes=[{'key': f'w:{wid}', 'note': 'should be paani'}]))
        self.assertIn('should be paani', r.stdout); self.assertNotIn(f'w:{wid}', self.approved())

    def test_a_fix_request_beats_an_approval_for_the_same_item(self):
        wid = self.load('words')[5]['id']
        self.run_tool('apply_review.py', self.results(approved=[f'w:{wid}'], fixes=[{'key': f'w:{wid}', 'note': 'wrong'}]))
        self.assertNotIn(f'w:{wid}', self.approved())

    def test_applying_twice_changes_nothing(self):
        r = self.results(approved=[f"w:{self.load('words')[1]['id']}"])
        self.run_tool('apply_review.py', r); once = self.snapshot()
        self.run_tool('apply_review.py', r); self.assertEqual(self.snapshot(), once)

    def test_existing_approvals_are_kept(self):
        before = set(self.approved())
        self.run_tool('apply_review.py', self.results(approved=[f"w:{self.load('words')[7]['id']}"]))
        self.assertTrue(before <= set(self.approved()))

    def test_revoke_removes_only_the_named_keys(self):
        ids = [f"w:{x['id']}" for x in self.load('words')[:3]]
        self.run_tool('apply_review.py', self.results(approved=ids))
        self.run_tool('apply_review.py', '--revoke', ids[0], 'w:never-approved')
        self.assertNotIn(ids[0], self.approved()); self.assertIn(ids[1], self.approved())

    def test_a_mistyped_key_is_caught_by_the_validator_afterwards(self):
        self.run_tool('apply_review.py', self.results(approved=['w:typo']))
        self.assertInvalid('unknown key w:typo')

    def test_output_file_format_is_stable(self):
        self.run_tool('apply_review.py', self.results(approved=[]))
        text = self.path('verified').read_text(encoding='utf-8')
        self.assertTrue(text.endswith('\n')); self.assertEqual(list(json.loads(text)), ['approved'])


if __name__ == '__main__':
    unittest.main()
