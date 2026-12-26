// Pronunciation playback and the example-sentence block.

import { MAX_EXAMPLES } from './config.js';
import { exampleUnlocked, verifyPill, visible } from './mastery.js';
import { examples } from './store.js';
import { icon } from './util.js';

// ---------- Pronunciation (files made by tools/make_audio.py) ----------

export const setAudioFiles = list => { audioFiles = new Set(list); };
let audioFiles = new Set(); // names listed in audio/index.json
let currentAudio = null;

// Fetched as a blob first: Safari can't seek into audio served from the offline cache.
export async function playAudio(name) {
  try {
    const blob = await (await fetch(`audio/ur/${name}.mp3`)).blob();
    currentAudio?.pause();
    currentAudio = new Audio(URL.createObjectURL(blob));
    currentAudio.onended = () => URL.revokeObjectURL(currentAudio.src);
    await currentAudio.play();
  } catch { /* no file or playback blocked: stay silent */ }
}
export const speakBtn = name => audioFiles.has(name)
  ? `<button class="speak" aria-label="Play pronunciation" onclick="event.stopPropagation(); playAudio('${name}')">${icon('speaker')}</button>` : '';

// Up to MAX_EXAMPLES example sentences for a word (only verified ones in verified-only mode).
function exampleBlock(id) {
  const shown = (examples[id] || [])
    .map((e, n) => ({ e, n, key: `e:${id}:${n}` }))
    .filter(x => visible(x.key))
    .slice(0, MAX_EXAMPLES);
  if (!shown.length) return '<p class="note">No verified example yet.</p>';

  return shown.map(({ e, key, n }) => `
    <div class="example">
      <div class="ur small" dir="rtl">${e.ur}</div>
      <div class="tr">${e.urTr} ${speakBtn(`e-${id}-${n}`)}</div>
      <div class="pa"><span dir="rtl">${e.pa}</span> · ${e.paTr}</div>
      <div>${e.en}</div>
      ${verifyPill(key)}
    </div>`).join('');
}

const lockedHint = '<p class="note">Example sentences unlock at Proficient.</p>';
export const exampleFor = id => exampleUnlocked(id) ? exampleBlock(id) : lockedHint;
