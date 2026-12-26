"use strict";
(() => {
  var __defProp = Object.defineProperty;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

  // src/verbs/index.ts
  var verbs_exports = {};
  __export(verbs_exports, {
    answer: () => answer,
    emptyProgress: () => emptyProgress,
    init: () => init,
    next: () => next,
    render: () => render,
    sanitize: () => sanitize,
    setLevel: () => setLevel,
    setMode: () => setMode,
    setSub: () => setSub
  });

  // src/verbs/generator.ts
  var LEVEL_ORDER = ["beginner", "intermediate", "advanced"];
  var pick = (items, rng) => items[Math.floor(rng() * items.length)];
  function shuffle(items, rng) {
    const a = [...items];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  var textOf = (tokens) => ({
    ur: tokens.map((t) => t[0]).join(" "),
    tr: tokens.map((t) => t[1]).join(" ")
  });
  var Pool = class {
    // (written out, not "public data" in the constructor: node's built-in TS support rejects that)
    constructor(data) {
      __publicField(this, "byKey", /* @__PURE__ */ new Map());
      __publicField(this, "patterns", /* @__PURE__ */ new Map());
      __publicField(this, "data");
      this.data = data;
      for (const f of data.forms) this.byKey.set(`${f.verb}|${f.pattern}|${f.subject}`, f);
      for (const p of data.patterns) this.patterns.set(p.id, p);
    }
    form(verb, pattern, subject) {
      return this.byKey.get(`${verb}|${pattern}|${subject}`);
    }
    /** Patterns the learner has unlocked: this level and every easier one. */
    enabled(level) {
      const max = LEVEL_ORDER.indexOf(level);
      return this.data.patterns.filter((p) => LEVEL_ORDER.indexOf(p.level) <= max);
    }
  };
  function english(pool3, verbId, subject, pattern, rng) {
    const verb = pool3.data.verbs.find((v) => v.id === verbId);
    const s = pool3.data.scenarios.subjects[subject];
    const template = pick(pool3.data.scenarios.templates[pattern], rng);
    const fields = {
      S: s.en,
      s: s.lower,
      be: s.be,
      was: s.was,
      have: s.have,
      addr: s.addr ?? "",
      base: verb.eng.base,
      ing: verb.eng.ing,
      past: verb.eng.past,
      pp: verb.eng.pp,
      hab: s.third ? verb.eng.third : verb.eng.base,
      O: verb.object ? " " + verb.object.en : ""
    };
    return template.replace(/\{(\w+)\}/g, (_, k) => fields[k]);
  }
  function weightedPick(patterns, weight, rng) {
    const weights = patterns.map((p) => weight(p.id));
    let r = rng() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < patterns.length; i++) {
      r -= weights[i];
      if (r <= 0) return patterns[i];
    }
    return patterns[patterns.length - 1];
  }
  function makeQuestion(pool3, o) {
    const enabled = pool3.enabled(o.level);
    const subjects = Object.keys(pool3.data.scenarios.subjects);
    for (let attempt = 0; attempt < 60; attempt++) {
      const pattern = weightedPick(enabled, o.weight ?? (() => 1), o.rng);
      const verb = pick(pool3.data.verbs, o.rng);
      const subject = pick(subjects.filter((s) => pool3.form(verb.id, pattern.id, s)), o.rng);
      if (!subject) continue;
      const right = pool3.form(verb.id, pattern.id, subject);
      const rightText = textOf(right.tokens);
      const seen = /* @__PURE__ */ new Set([rightText.ur]);
      const take = (f) => {
        if (!f || seen.has(textOf(f.tokens).ur)) return null;
        seen.add(textOf(f.tokens).ur);
        return f;
      };
      const otherPatterns = enabled.filter((p) => p.id !== pattern.id);
      const ordered = [...otherPatterns.filter((p) => pattern.near.includes(p.id)), ...shuffle(otherPatterns.filter((p) => !pattern.near.includes(p.id)), o.rng)];
      let wrong = ordered.map((p) => take(pool3.form(verb.id, p.id, subject))).filter((f) => !!f);
      if (o.mode === "target") {
        const sameSubjectOthers = wrong.slice(0, 2);
        const otherSubject = shuffle(subjects.filter((s) => s !== subject), o.rng).map((s) => take(pool3.form(verb.id, pattern.id, s))).find((f) => f) ?? null;
        wrong = otherSubject ? [otherSubject, ...sameSubjectOthers] : wrong;
      }
      wrong = wrong.slice(0, 3);
      if (wrong.length < 2) continue;
      const subjectLabel = (id) => pool3.data.scenarios.subjects[id].lower;
      const describe = (f) => {
        const p = pool3.patterns.get(f.pattern);
        const who = f.subject === subject ? "" : `Subject here is "${subjectLabel(f.subject)}". `;
        return { pattern: f.pattern, subject: f.subject, why: `${who}${p.name}: ${p.short}` };
      };
      const meaning = (f) => english(pool3, verb.id, f.subject, f.pattern, o.rng);
      const urduOption = (f) => ({ label: textOf(f.tokens).ur, sub: textOf(f.tokens).tr, meaning: meaning(f), ...describe(f) });
      let options;
      let prompt;
      let shown = null;
      const englishRight = english(pool3, verb.id, subject, pattern.id, o.rng);
      if (o.mode === "scenario") {
        options = [urduOption(right), ...wrong.map(urduOption)];
        prompt = englishRight;
      } else if (o.mode === "target") {
        options = [urduOption(right), ...wrong.map(urduOption)];
        prompt = `Pattern: ${pattern.name} \xB7 Verb: ${verb.tr} (${verb.en}) \xB7 Subject: ${subjectLabel(subject)}`;
      } else {
        shown = right.tokens;
        if (o.sub === "meaning") {
          options = [
            { label: englishRight, meaning: englishRight, ...describe(right) },
            ...wrong.map((f) => ({ label: meaning(f), meaning: meaning(f), ...describe(f) }))
          ];
          prompt = "What does this sentence mean?";
        } else {
          options = [right, ...wrong].map((f) => ({ label: pool3.patterns.get(f.pattern).name, meaning: meaning(f), ...describe(f) }));
          prompt = "Which form is this?";
        }
      }
      const order = shuffle(options.map((_, i) => i), o.rng);
      const shuffled = order.map((i) => options[i]);
      return {
        mode: o.mode,
        sub: o.sub,
        verb: verb.id,
        subject,
        pattern: pattern.id,
        prompt,
        shown,
        options: shuffled,
        correct: order.indexOf(0),
        answer: null,
        english: englishRight,
        tokens: right.tokens
      };
    }
    return null;
  }

  // src/verbs/progress.ts
  var WINDOW = 10;
  var emptyProgress = () => ({ level: "beginner", patterns: {}, verbs: {}, modes: {}, confusions: {} });
  function bump(map, key, ok) {
    const s = map[key] ?? (map[key] = { right: 0, wrong: 0, recent: "" });
    if (ok) s.right++;
    else s.wrong++;
    s.recent = (s.recent + (ok ? "1" : "0")).slice(-WINDOW);
  }
  function record(p, q2, picked) {
    const ok = picked === q2.correct;
    bump(p.patterns, q2.pattern, ok);
    bump(p.verbs, q2.verb, ok);
    bump(p.modes, q2.mode, ok);
    if (!ok) {
      const other = q2.options[picked].pattern;
      const key = `${q2.pattern}>${other === q2.pattern ? "subject" : other}`;
      p.confusions[key] = (p.confusions[key] ?? 0) + 1;
    }
  }
  function masteryOf(s) {
    if (!s || s.recent.length < 3) return s ? "learning" : "new";
    const right = [...s.recent].filter((c) => c === "1").length;
    const accuracy = right / s.recent.length;
    if (s.recent.length >= WINDOW && accuracy >= 0.9) return "mastered";
    if (accuracy < 0.6) return "needs work";
    return "learning";
  }
  var weightFor = (p) => (id) => ({ new: 2, "needs work": 4, learning: 2, mastered: 0.5 })[masteryOf(p.patterns[id])];
  function repeatedMistakes(p) {
    return Object.entries(p.confusions).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 5);
  }
  var ID = /^[a-z_]{1,40}$/;
  var num = (v) => Math.max(0, Math.trunc(Number(v)) || 0);
  function cleanStats(raw) {
    const out = {};
    if (!raw || typeof raw !== "object") return out;
    for (const [k, v] of Object.entries(raw)) {
      if (!ID.test(k) || !v) continue;
      const recent = typeof v.recent === "string" ? v.recent.replace(/[^01]/g, "").slice(-WINDOW) : "";
      out[k] = { right: num(v.right), wrong: num(v.wrong), recent };
    }
    return out;
  }
  function sanitize(raw) {
    const r = raw && typeof raw === "object" ? raw : {};
    const confusions = {};
    if (r.confusions && typeof r.confusions === "object") {
      for (const [k, v] of Object.entries(r.confusions)) {
        if (/^[a-z_]{1,40}>[a-z_]{1,40}$/.test(k)) confusions[k] = num(v);
      }
    }
    return {
      level: LEVEL_ORDER.includes(r.level) ? r.level : "beginner",
      patterns: cleanStats(r.patterns),
      verbs: cleanStats(r.verbs),
      modes: cleanStats(r.modes),
      confusions
    };
  }

  // src/verbs/ui.ts
  var host;
  var pool = null;
  var loadState = "idle";
  var mode = "scenario";
  var sub = "meaning";
  var q = null;
  var esc = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  var MODES = [["scenario", "English \u2192 Urdu"], ["identify", "Urdu \u2192 meaning"], ["target", "Build a pattern"]];
  function init(h) {
    host = h;
  }
  async function load() {
    loadState = "loading";
    try {
      const [verbs, patterns, forms, scenarios] = await Promise.all(
        ["verbs", "patterns", "forms", "scenarios"].map((n) => fetch(`data/verbs/${n}.json`).then((r) => r.json()))
      );
      pool = new Pool({ verbs, patterns, forms, scenarios });
      loadState = "idle";
    } catch {
      loadState = "failed";
    }
    host.rerender();
  }
  function nextQuestion() {
    const p = host.progress();
    q = makeQuestion(pool, { mode, sub, level: p.level, rng: Math.random, weight: weightFor(p) });
  }
  var setMode = (m) => {
    mode = m;
    q = null;
    host.rerender();
  };
  var setSub = (s) => {
    sub = s;
    q = null;
    host.rerender();
  };
  var setLevel = (l) => {
    host.progress().level = l;
    host.save();
    q = null;
    host.rerender();
  };
  var next = () => {
    q = null;
    host.rerender();
  };
  function answer(i) {
    if (!q || q.answer !== null) return;
    q.answer = i;
    record(host.progress(), q, i);
    const ok = i === q.correct;
    if (ok) host.addXp(5);
    else host.buzz(40);
    host.save();
    host.rerender();
    if (ok) host.cheer("+5 XP");
  }
  function render() {
    if (!pool) {
      if (loadState === "idle") load();
      return loadState === "failed" ? '<p class="note">Could not load the verb data.</p>' : '<p class="note">Loading\u2026</p>';
    }
    const p = host.progress();
    if (!q) nextQuestion();
    return `
    <div class="row verb-filters">
      ${select("Verbs.setMode(this.value)", MODES.map(([m, label]) => [m, label, m === mode]))}
      ${select("Verbs.setLevel(this.value)", LEVEL_ORDER.map((l) => [l, l, l === p.level]))}
      ${mode === "identify" ? select("Verbs.setSub(this.value)", [["meaning", "Meaning", sub === "meaning"], ["grammar", "Grammar form", sub === "grammar"]]) : ""}
    </div>
    ${q ? questionHtml(q) : '<p class="note">No question available at this level.</p>'}
    ${progressHtml(p)}`;
  }
  var select = (onchange, opts) => `<select onchange="${onchange}">${opts.map(([v, l, on]) => `<option value="${v}"${on ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  var say = (q2) => host.speakBtn(`v-${q2.verb}-${q2.pattern}-${q2.subject}`);
  function questionHtml(q2) {
    const done = q2.answer !== null;
    const showsUrdu = q2.mode !== "identify";
    const options = q2.options.map((o, i) => {
      const style = done && i === q2.correct ? "" : done && i === q2.answer ? "red" : "grey";
      const body = showsUrdu ? `<span class="ur-opt">${esc(o.label)}</span><br><small>${esc(o.sub ?? "")}</small>` : esc(o.label);
      return `<button class="btn ${style}" ${done ? "disabled" : ""} onclick="Verbs.answer(${i})">${body}</button>`;
    }).join("");
    const ok = done && q2.answer === q2.correct;
    const pattern = pool.patterns.get(q2.pattern);
    let feedback = "";
    if (done) {
      const picked = q2.options[q2.answer];
      const tempting = ok ? q2.options.find((_, i) => i !== q2.correct && pattern.near.includes(q2.options[i].pattern)) : picked;
      const wrongList = q2.options.map((o, i) => ({ o, i })).filter((x) => x.i !== q2.correct).map(({ o }) => `<li>${q2.mode === "identify" && q2.sub === "grammar" ? "" : `<b>${esc(o.label)}</b> `}means "${esc(o.meaning)}". ${esc(o.why)}</li>`).join("");
      feedback = `
      <div class="card ${ok ? "right" : "wrong"}">
        <h3>${ok ? "Correct! +5 XP" : "Not quite"}</h3>
        ${host.chipsHtml(q2.tokens)}
        <p><b>${esc(pattern.name)}</b> (${[pattern.tense, pattern.aspect, pattern.mood].filter(Boolean).join(" \xB7 ")}): ${esc(pattern.short)}</p>
        <p class="tr">${esc(q2.english)} ${say(q2)}</p>
        ${tempting ? `<p>Easy to mix up with: <b>${esc(pool.patterns.get(tempting.pattern).name)}</b>. ${esc(tempting.why)}</p>` : ""}
        <details><summary>The other options</summary><ul>${wrongList}</ul></details>
      </div>
      <button class="btn" onclick="Verbs.next()">Next</button>`;
    }
    const shown = q2.shown ? `<div class="ur" dir="rtl">${esc(q2.shown.map((t) => t[0]).join(" "))}</div><div class="tr">${esc(q2.shown.map((t) => t[1]).join(" "))} ${say(q2)}</div>` : "";
    return `<div class="card">${shown}<h3>${esc(q2.prompt)}</h3></div>${options}${feedback}`;
  }
  function progressHtml(p) {
    const rows = pool.enabled(p.level).map((pt) => {
      const s = p.patterns[pt.id];
      const total = s ? s.right + s.wrong : 0;
      return `<tr><td>${esc(pt.name)}</td><td>${s ? `${s.right}/${total}` : "\u2013"}</td><td>${masteryOf(s)}</td></tr>`;
    }).join("");
    const weak = pool.enabled(p.level).filter((pt) => masteryOf(p.patterns[pt.id]) === "needs work").map((pt) => esc(pt.name));
    const mistakes = repeatedMistakes(p).map(([k, n]) => {
      const [a, b] = k.split(">");
      const name = (id) => id === "subject" ? "the wrong subject" : esc(pool.patterns.get(id)?.name ?? id);
      return `<li>${name(a)} mixed up with ${name(b)} (${n}\xD7)</li>`;
    }).join("");
    const byVerb = pool.data.verbs.filter((v) => p.verbs[v.id]).map((v) => `${esc(v.tr)} ${p.verbs[v.id].right}/${p.verbs[v.id].right + p.verbs[v.id].wrong}`).join(" \xB7 ");
    return `
    <div class="card">
      <b>Your patterns</b>
      <table class="mini">${rows}</table>
      ${weak.length ? `<p>Needs revision: ${weak.join(", ")}</p>` : ""}
      ${mistakes ? `<p>Repeated mistakes:</p><ul>${mistakes}</ul>` : ""}
      ${byVerb ? `<p class="note">By verb: ${byVerb}</p>` : ""}
    </div>`;
  }

  // src/app/config.js
  var STORAGE_KEY = "learnurdu1";
  var MIN = 6e4;
  var DAY = 864e5;
  var GAPS = [0, 10 * MIN, DAY, 3 * DAY, 5 * DAY, 14 * DAY];
  var LEVELS = ["needs work", "basic", "basic", "proficient", "proficient", "mastered"];
  var LEVEL_ORDER2 = ["new", "needs work", "basic", "proficient", "mastered"];
  var MAX_BOX = GAPS.length - 1;
  var EXAMPLE_LEVELS = ["proficient", "mastered"];
  var RETRY_AFTER = 3;
  var MAX_REVIEWS = 20;
  var AHEAD_SIZE = 10;
  var PAGE_SIZE = 50;
  var MAX_EXAMPLES = 3;

  // src/app/mastery.js
  var mastery_exports = {};
  __export(mastery_exports, {
    exampleUnlocked: () => exampleUnlocked,
    isVerified: () => isVerified,
    levelCounts: () => levelCounts,
    levelOf: () => levelOf,
    pool: () => pool2,
    sentencePool: () => sentencePool,
    verifyPill: () => verifyPill,
    visible: () => visible
  });

  // src/app/store.js
  var store_exports = {};
  __export(store_exports, {
    examples: () => examples,
    grammar: () => grammar,
    guideData: () => guideData,
    guideUi: () => guideUi,
    migrate: () => migrate,
    onSave: () => onSave,
    posList: () => posList,
    revealed: () => revealed,
    save: () => save,
    sentences: () => sentences,
    session: () => session,
    setData: () => setData,
    setRevealed: () => setRevealed,
    setSession: () => setSession,
    setState: () => setState,
    setWordLimit: () => setWordLimit,
    state: () => state,
    today: () => today,
    verified: () => verified,
    wordLimit: () => wordLimit,
    words: () => words
  });

  // src/app/avatar.js
  var AVATAR_TYPES = {
    jpeg: { exts: ["jpg", "jpeg"], mime: "image/jpeg" },
    png: { exts: ["png"], mime: "image/png" },
    gif: { exts: ["gif"], mime: "image/gif" },
    webp: { exts: ["webp"], mime: "image/webp" }
  };
  var AVATAR_MAX_BYTES = 5 * 1024 * 1024;
  var AVATAR_SIZE = 128;
  function sniffImageType(b) {
    const at = (i, s) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));
    if (b[0] === 255 && b[1] === 216 && b[2] === 255) return "jpeg";
    if (b[0] === 137 && at(1, "PNG")) return "png";
    if (at(0, "GIF8")) return "gif";
    if (at(0, "RIFF") && at(8, "WEBP")) return "webp";
    return null;
  }
  function validateAvatar(file, head) {
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    const kind = Object.keys(AVATAR_TYPES).find((k) => AVATAR_TYPES[k].exts.includes(ext));
    if (!kind) return { ok: false, error: "Use a JPG, PNG, GIF or WebP picture." };
    if (file.type !== AVATAR_TYPES[kind].mime) return { ok: false, error: "That file is not really a " + kind.toUpperCase() + " picture." };
    if (file.size > AVATAR_MAX_BYTES) return { ok: false, error: "Picture is over 5 MB." };
    if (sniffImageType(head) !== kind) return { ok: false, error: "That file is not really a " + kind.toUpperCase() + " picture." };
    return { ok: true };
  }
  var THEMES = {
    // [brand, brand-edge]
    azure: ["#2b7fff", "#1559d6"],
    green: ["#58cc02", "#46a302"],
    purple: ["#8a4fff", "#6a35d1"],
    rose: ["#ff4b8b", "#d12f6a"],
    teal: ["#00b3a4", "#008a7e"]
  };
  var GOALS = [5, 10, 20, 30];
  var FOCUS = { both: "Urdu and Punjabi", ur: "Urdu only" };
  var AVATAR_URL = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]{1,60000}$/;
  function cleanProfile(p) {
    p = p || {};
    return {
      name: String(p.name ?? "").trim().slice(0, 30),
      goal: GOALS.includes(+p.goal) ? +p.goal : 10,
      focus: Object.hasOwn(FOCUS, p.focus) ? p.focus : "both",
      theme: Object.hasOwn(THEMES, p.theme) ? p.theme : "azure",
      avatar: AVATAR_URL.test(p.avatar) ? p.avatar : ""
    };
  }

  // src/app/util.js
  var icon = (name, cls = "") => `<svg class="ic ${cls}"><use href="#i-${name}"/></svg>`;
  var slug = (s) => s.replace(" ", "-");
  var posPill = (pos) => `<span class="pill pos-${pos}">${pos}</span>`;
  var levelPill = (level) => `<span class="pill lvl-${slug(level)}">${level}</span>`;
  var typePill = (type) => `<span class="pill type-${type}">${type}</span>`;
  var pick2 = (arr) => arr[Math.floor(Math.random() * arr.length)];
  var shuffle2 = (arr) => arr.map((x) => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map((p) => p[1]);
  var esc2 = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  var count = (v) => Number.isFinite(+v) && +v > 0 ? +v : 0;

  // src/app/store.js
  var words = [];
  var sentences = [];
  var examples = {};
  var verified = /* @__PURE__ */ new Set();
  var posList = [];
  var session = null;
  var revealed = false;
  var wordLimit = PAGE_SIZE;
  var grammar = { mode: "learn", lang: "ur", token: null, q: null, m: null };
  var guideData = { topics: [], places: [] };
  var guideUi = { part: "rules", topic: null, place: "all", q: "" };
  var setSession = (s) => {
    session = s;
  };
  var setRevealed = (v) => {
    revealed = v;
  };
  var setWordLimit = (n) => {
    wordLimit = n;
  };
  function setData(data) {
    ({ words, sentences, examples, guideData } = data);
    verified = new Set(data.approved);
    posList = [...new Set(words.map((w) => w.pos))];
  }
  var afterSave = () => {
  };
  var onSave = (fn) => {
    afterSave = fn;
  };
  var state = loadState2();
  var setState = (s) => {
    state = s;
  };
  function save() {
    state.updated = Date.now();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    afterSave();
  }
  function loadState2() {
    try {
      return migrate(JSON.parse(localStorage.getItem(STORAGE_KEY)));
    } catch {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) localStorage.setItem(STORAGE_KEY + "-corrupt", raw);
      return migrate({ cards: {}, xp: 0, streak: 0, last: 0 });
    }
  }
  function migrate(s) {
    for (const c of Object.values(s.cards)) {
      if (c.due < 1e11) c.due *= DAY;
      c.right ?? (c.right = 0);
      c.wrong ?? (c.wrong = 0);
      c.miss ?? (c.miss = false);
    }
    s.quiz ?? (s.quiz = { right: 0, wrong: 0 });
    s.verifiedOnly ?? (s.verifiedOnly = false);
    s.best = Math.max(count(s.best), count(s.streak));
    s.profile = cleanProfile(s.profile);
    s.goalDay ?? (s.goalDay = 0);
    s.goalCount ?? (s.goalCount = 0);
    s.verbs = sanitize(s.verbs);
    return s;
  }
  function today() {
    const now = /* @__PURE__ */ new Date();
    return Math.floor((now.getTime() - now.getTimezoneOffset() * MIN) / DAY);
  }

  // src/app/mastery.js
  var isVerified = (key) => verified.has(key);
  var visible = (key) => !state.verifiedOnly || isVerified(key);
  var pool2 = () => words.filter((w) => visible("w:" + w.id));
  var sentencePool = () => sentences.filter((s) => visible("s:" + s.id));
  var verifyPill = (key) => isVerified(key) ? '<span class="pill ok">\u2713 verified</span>' : '<span class="pill unverified">unverified</span>';
  function levelOf(id) {
    const card = state.cards[id];
    if (!card) return "new";
    return card.miss ? "needs work" : LEVELS[card.box];
  }
  var exampleUnlocked = (id) => EXAMPLE_LEVELS.includes(levelOf(id));
  function levelCounts() {
    const counts = Object.fromEntries(LEVEL_ORDER2.map((l) => [l, 0]));
    pool2().forEach((w) => counts[levelOf(w.id)]++);
    return counts;
  }

  // src/app/audio.js
  var setAudioFiles = (list) => {
    audioFiles = new Set(list);
  };
  var audioFiles = /* @__PURE__ */ new Set();
  var currentAudio = null;
  async function playAudio(name) {
    try {
      const blob = await (await fetch(`audio/ur/${name}.mp3`)).blob();
      currentAudio?.pause();
      currentAudio = new Audio(URL.createObjectURL(blob));
      currentAudio.onended = () => URL.revokeObjectURL(currentAudio.src);
      await currentAudio.play();
    } catch {
    }
  }
  var speakBtn = (name) => audioFiles.has(name) ? `<button class="speak" aria-label="Play pronunciation" onclick="event.stopPropagation(); playAudio('${name}')">${icon("speaker")}</button>` : "";
  function exampleBlock(id) {
    const shown = (examples[id] || []).map((e, n) => ({ e, n, key: `e:${id}:${n}` })).filter((x) => visible(x.key)).slice(0, MAX_EXAMPLES);
    if (!shown.length) return '<p class="note">No verified example yet.</p>';
    return shown.map(({ e, key, n }) => `
    <div class="example">
      <div class="ur small" dir="rtl">${e.ur}</div>
      <div class="tr">${e.urTr} ${speakBtn(`e-${id}-${n}`)}</div>
      <div class="pa"><span dir="rtl">${e.pa}</span> \xB7 ${e.paTr}</div>
      <div>${e.en}</div>
      ${verifyPill(key)}
    </div>`).join("");
  }
  var lockedHint = '<p class="note">Example sentences unlock at Proficient.</p>';
  var exampleFor = (id) => exampleUnlocked(id) ? exampleBlock(id) : lockedHint;

  // src/app/backup.js
  var backup_exports = {};
  __export(backup_exports, {
    exportBackup: () => exportBackup,
    importBackup: () => importBackup,
    sanitizeState: () => sanitizeState
  });

  // src/app/sync.js
  var sync_exports = {};
  __export(sync_exports, {
    accessToken: () => accessToken,
    api: () => api,
    escapeText: () => escapeText,
    getAuth: () => getAuth,
    mergeStates: () => mergeStates,
    saveSession: () => saveSession,
    scheduleSync: () => scheduleSync,
    signInWith: () => signInWith,
    signOut: () => signOut,
    sync: () => sync,
    syncCardHtml: () => syncCardHtml,
    syncNow: () => syncNow
  });
  var SUPABASE_URL = "https://qbtauoqmiepqkgiexuyl.supabase.co";
  var SUPABASE_KEY = "sb_publishable_IwQWJm26NOkFBJR9YsBv5w_7zsbUlfh";
  var AUTH_KEY = "learnurdu-auth";
  var SYNC_DELAY = 4e3;
  var sync = { email: "", msg: "", busy: false, timer: null };
  var getAuth = () => {
    try {
      return JSON.parse(localStorage.getItem(AUTH_KEY));
    } catch {
      return null;
    }
  };
  async function api(path, { method = "GET", body, token, headers = {} } = {}) {
    const res = await fetch(SUPABASE_URL + path, {
      method,
      headers: {
        apikey: SUPABASE_KEY,
        "Content-Type": "application/json",
        Authorization: "Bearer " + (token || SUPABASE_KEY),
        ...headers
      },
      body: body && JSON.stringify(body)
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.msg || data?.message || data?.error_description || "Error " + res.status);
    return data;
  }
  function saveSession(r) {
    localStorage.setItem(AUTH_KEY, JSON.stringify({
      access: r.access_token,
      refresh: r.refresh_token,
      expires: Date.now() + (r.expires_in - 60) * 1e3,
      userId: r.user.id,
      email: r.user.email
    }));
  }
  async function accessToken() {
    const auth = getAuth();
    if (!auth) throw new Error("Not signed in");
    if (Date.now() < auth.expires) return auth.access;
    saveSession(await api("/auth/v1/token?grant_type=refresh_token", { method: "POST", body: { refresh_token: auth.refresh } }));
    return getAuth().access;
  }
  function mergeStates(a, b) {
    const [newer, older] = a.updated >= b.updated ? [a, b] : [b, a];
    const cards = {};
    for (const id of /* @__PURE__ */ new Set([...Object.keys(a.cards), ...Object.keys(b.cards)])) {
      const x = newer.cards[id], y = older.cards[id];
      cards[id] = !y || x && x.right + x.wrong >= y.right + y.wrong ? x : y;
    }
    return { ...newer, cards, xp: Math.max(a.xp, b.xp), best: Math.max(a.best, b.best), updated: newer.updated };
  }
  async function syncNow() {
    if (sync.busy || !getAuth() || !words.length) return;
    sync.busy = true;
    sync.msg = "Syncing\u2026";
    refreshSyncCard();
    try {
      const token = await accessToken();
      const rows = await api("/rest/v1/progress?select=data", { token });
      if (rows.length) setState(mergeStates(state, sanitizeState(rows[0].data)));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      await api("/rest/v1/progress?on_conflict=user_id", {
        method: "POST",
        token,
        headers: { Prefer: "resolution=merge-duplicates" },
        body: { user_id: getAuth().userId, data: state, updated_at: (/* @__PURE__ */ new Date()).toISOString() }
      });
      sync.msg = "Synced " + (/* @__PURE__ */ new Date()).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    } catch (e) {
      sync.msg = "Sync failed: " + e.message;
    }
    sync.busy = false;
    refreshSyncCard();
  }
  function scheduleSync() {
    if (!getAuth()) return;
    clearTimeout(sync.timer);
    sync.timer = setTimeout(syncNow, SYNC_DELAY);
  }
  async function signInWith(create) {
    const email = document.querySelector("#syncEmail").value.trim();
    const password = document.querySelector("#syncPassword").value;
    sync.email = email;
    try {
      const r = await api(
        create ? "/auth/v1/signup" : "/auth/v1/token?grant_type=password",
        { method: "POST", body: { email, password } }
      );
      if (!r.access_token) throw new Error('Turn off "Confirm email" in Supabase (Authentication > Providers > Email)');
      saveSession(r);
      sync.msg = "";
      showTab("profile");
      syncNow();
    } catch (e) {
      sync.msg = e.message;
      showTab("profile");
    }
  }
  function signOut() {
    localStorage.removeItem(AUTH_KEY);
    sync.msg = "";
    showTab("profile");
  }
  var escapeText = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  function syncCardHtml() {
    const auth = getAuth();
    const msg = sync.msg ? `<p class="note" id="syncMsg">${escapeText(sync.msg)}</p>` : '<p id="syncMsg"></p>';
    let body;
    if (auth) {
      body = `<p class="note">Signed in as ${escapeText(auth.email)}. Progress syncs by itself.</p>
      <button class="btn" onclick="syncNow()">Sync now</button>
      <button class="btn grey" onclick="signOut()">Sign out</button>`;
    } else {
      body = `<p class="note">Same email and password on every device. First time: Create account.</p>
      <input id="syncEmail" type="email" autocomplete="email" placeholder="Email" value="${escapeText(sync.email)}">
      <input id="syncPassword" type="password" autocomplete="current-password" placeholder="Password (6+ characters)">
      <button class="btn" onclick="signInWith(false)">Sign in</button>
      <button class="btn grey" onclick="signInWith(true)">Create account</button>`;
    }
    return `<div class="card"><b>Sync across devices</b>${body}${msg}</div>`;
  }
  function refreshSyncCard() {
    const el = document.querySelector("#syncMsg");
    if (el) el.textContent = sync.msg;
  }

  // src/app/profile.js
  function applyProfile() {
    const [brand, edge] = THEMES[state.profile.theme];
    document.documentElement.style.setProperty("--brand", brand);
    document.documentElement.style.setProperty("--brand-edge", edge);
    document.body.dataset.focus = state.profile.focus;
  }
  function setProfile(key, value) {
    state.profile = cleanProfile({ ...state.profile, [key]: value });
    save();
    showTab("profile");
  }
  async function shrinkAvatar(file) {
    const bmp = await createImageBitmap(file);
    const side = Math.min(bmp.width, bmp.height);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = AVATAR_SIZE;
    canvas.getContext("2d").drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
    return canvas.toDataURL("image/jpeg", 0.85);
  }
  async function setAvatar(file) {
    if (!file) return;
    const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    const check = validateAvatar(file, head);
    sync.msg = check.ok ? "" : check.error;
    if (!check.ok) return showTab("profile");
    try {
      setProfile("avatar", await shrinkAvatar(file));
    } catch {
      sync.msg = "Could not read that picture.";
      showTab("profile");
    }
  }
  var selectHtml = (id, current, options, onchange) => `<select id="${id}" onchange="${onchange}">${options.map(([v, label]) => `<option value="${v}" ${String(v) === String(current) ? "selected" : ""}>${label}</option>`).join("")}</select>`;
  function profileCardHtml() {
    const p = state.profile;
    const img = p.avatar ? `<img class="avatar" src="${p.avatar}" alt="Your profile picture">` : `<div class="avatar">${escapeText((p.name[0] || "?").toUpperCase())}</div>`;
    const picture = getAuth() ? `<label class="btn grey">${p.avatar ? "Change picture" : "Add picture"}
         <input type="file" hidden accept=".jpg,.jpeg,.png,.gif,.webp,image/jpeg,image/png,image/gif,image/webp" onchange="setAvatar(this.files[0])">
       </label>${p.avatar ? `<button class="btn grey" onclick="setProfile('avatar', '')">Remove</button>` : ""}` : '<span class="note">Sign in below to add a picture.</span>';
    const swatches = Object.entries(THEMES).map(([k, [c]]) => `<button class="swatch ${k === p.theme ? "on" : ""}" style="background:${c}" aria-label="${k} theme" onclick="setProfile('theme', '${k}')"></button>`).join("");
    return `<div class="card">
    <div class="avatar-row">${img}<h2>${p.name ? "Hi, " + escapeText(p.name) : "Your profile"}</h2></div>
    <div class="avatar-row">${picture}</div>
    <p class="note">Display name</p>
    <input id="profName" maxlength="30" placeholder="Your name" value="${escapeText(p.name)}" onchange="setProfile('name', this.value)">
    <p class="note">Daily goal (cards a day)</p>
    ${selectHtml("profGoal", p.goal, GOALS.map((g) => [g, g]), "setProfile('goal', this.value)")}
    <p class="note">Languages shown</p>
    ${selectHtml("profFocus", p.focus, Object.entries(FOCUS), "setProfile('focus', this.value)")}
    <p class="note">Colour</p>
    <div class="avatar-row">${swatches}</div>
  </div>`;
  }
  function statsCardHtml() {
    const cards = Object.entries(state.cards);
    const right = cards.reduce((n, [, c]) => n + c.right, 0), wrong = cards.reduce((n, [, c]) => n + c.wrong, 0);
    const rows = [["Reviews", right + wrong], ["Accuracy", right + wrong ? Math.round(right / (right + wrong) * 100) + "%" : "\u2013"], ["Best streak", state.best + " days"]];
    const weak = cards.filter(([, c]) => c.wrong).sort((a, b) => b[1].wrong - a[1].wrong).slice(0, 5).map(([id, c]) => [words.find((w) => w.id === id), c.wrong]).filter(([w]) => w);
    return `<div class="card"><b>Stats</b>
    <div class="levels">${rows.map(([l, v]) => `<div><b>${v}</b><span class="note">${l}</span></div>`).join("")}</div>
    ${weak.length ? `<p class="note">Most missed</p>` + weak.map(([w, n]) => `<div class="tr">${escapeText(w.en)} \xB7 ${escapeText(w.urTr)} \xB7 missed ${n}\xD7</div>`).join("") : ""}
  </div>`;
  }
  function badgesCardHtml() {
    const lv = levelCounts(), started = pool2().length - lv.new;
    const badges = [
      ["3-day streak", state.best >= 3],
      ["7-day streak", state.best >= 7],
      ["30-day streak", state.best >= 30],
      ["First word mastered", lv.mastered >= 1],
      ["100 words started", started >= 100],
      ["500 XP", state.xp >= 500]
    ];
    return `<div class="card"><b>Badges</b><div class="badges">${badges.map(([n, got]) => `<span class="pill ${got ? "ok" : ""}">${got ? "\u2605 " : ""}${n}</span>`).join("")}</div></div>`;
  }

  // src/app/render.js
  var view = document.querySelector("#view");
  var tabs = {};
  var registerTabs = (t) => {
    tabs = t;
  };
  var lastScreen = "";
  var lastStats = "";
  function showTab(name) {
    applyProfile();
    document.querySelectorAll("nav button").forEach((b) => b.classList.toggle("on", b.dataset.t === name));
    const stats = document.querySelector("#stats");
    const chip = (text) => `<span class="stat ${lastStats && lastStats !== `${state.streak}|${state.xp}` ? "pop" : ""}">${text}</span>`;
    stats.innerHTML = chip(icon("flame") + state.streak) + chip(icon("star") + state.xp);
    lastStats = `${state.streak}|${state.xp}`;
    const screen = name + (name === "practice" ? session?.queue[0]?.id : "") + grammar.mode;
    view.classList.toggle("enter", screen !== lastScreen);
    lastScreen = screen;
    tabs[name]();
  }

  // src/app/backup.js
  function exportBackup() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(state)]));
    link.download = "learnurdu-backup.json";
    link.click();
  }
  function sanitizeState(data) {
    if (!data?.cards) throw new Error("missing cards");
    const cards = {};
    for (const w of words) {
      const c = data.cards[w.id];
      if (!c) continue;
      cards[w.id] = {
        box: Math.min(MAX_BOX, Math.max(0, Math.trunc(+c.box) || 0)),
        due: count(c.due),
        right: count(c.right),
        wrong: count(c.wrong),
        miss: !!c.miss
      };
    }
    return migrate({
      cards,
      xp: count(data.xp),
      streak: count(data.streak),
      last: count(data.last),
      quiz: { right: count(data.quiz?.right), wrong: count(data.quiz?.wrong) },
      verifiedOnly: !!data.verifiedOnly,
      best: count(data.best),
      profile: cleanProfile(data.profile),
      verbs: sanitize(data.verbs),
      updated: count(data.updated)
    });
  }
  async function importBackup(file) {
    try {
      setState(sanitizeState(JSON.parse(await file.text())));
      save();
      showTab("profile");
    } catch {
      alert("Not a valid backup file");
    }
  }

  // src/app/effects.js
  var reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var buzz = (ms) => navigator.vibrate?.(ms);
  function spawn(className, text = "", style = {}) {
    if (reducedMotion) return;
    const el = document.createElement("div");
    el.className = className;
    el.textContent = text;
    Object.assign(el.style, style);
    el.onanimationend = () => el.remove();
    document.body.append(el);
  }
  function floatText(text) {
    spawn("float-xp", text);
    buzz(15);
  }
  function confetti() {
    const colors = ["#2b7fff", "#5a9dff", "#ff8a00", "#ffb347", "#ffffff"];
    for (let i = 0; i < 40; i++) {
      spawn("confetti", "", {
        left: Math.random() * 100 + "vw",
        background: pick2(colors),
        "--dx": Math.random() * 160 - 80 + "px",
        "--t": 1.6 + Math.random() * 1.4 + "s"
      });
    }
    buzz([20, 40, 20]);
  }
  function formatWait(ms) {
    if (ms < 60 * MIN) return `${Math.max(1, Math.round(ms / MIN))} min`;
    if (ms < 2 * DAY) return `${Math.round(ms / (60 * MIN))} hours`;
    return `${Math.round(ms / DAY)} days`;
  }

  // src/app/grammar.js
  var grammar_exports = {};
  __export(grammar_exports, {
    answerMeaning: () => answerMeaning,
    answerQuiz: () => answerQuiz,
    chipsHtml: () => chipsHtml,
    meaningView: () => meaningView,
    nextMeaningQ: () => nextMeaningQ,
    nextQuiz: () => nextQuiz,
    pickToken: () => pickToken,
    quizView: () => quizView,
    setLang: () => setLang,
    setMode: () => setMode2
  });
  function chipsHtml(tokens, { showPos = true, selected = -1, onPick = false } = {}) {
    return `<div class="chips" dir="rtl">` + tokens.map(([text, tr, pos], i) => {
      const tag = onPick ? "button" : "div";
      return `<${tag} class="chip pos-${pos} ${i === selected ? "sel" : ""}"
                ${onPick ? `onclick="pickToken(${i})"` : ""}>
      <span class="ur">${text}</span><small>${tr}</small>
      ${showPos ? `<small class="posname">${pos}</small>` : ""}
    </${tag}>`;
    }).join("") + `</div>`;
  }
  function nextMeaning() {
    const pool3 = sentencePool();
    const s = pick2(pool3);
    const wordSet = (x) => new Set(x[grammar.lang].tokens.map((t) => t[0]));
    const mine = wordSet(s);
    const score = (x) => [...wordSet(x)].filter((w) => mine.has(w)).length * 2 + (x.type === s.type) + (x.tense === s.tense);
    const seen = /* @__PURE__ */ new Set([s.en]);
    const decoys = shuffle2(pool3.filter((x) => x.id !== s.id)).sort((a, b) => score(b) - score(a)).filter((x) => !seen.has(x.en) && seen.add(x.en)).slice(0, 3);
    const toEnglish = Math.random() < 0.5;
    const options = shuffle2([s, ...decoys]);
    grammar.m = { s, toEnglish, options, correct: options.indexOf(s), answer: null };
    grammar.token = null;
  }
  var sentenceSpeak = (s) => grammar.lang === "ur" ? speakBtn("s-" + s.id) : "";
  var tokenSpeak = (token) => {
    const w = grammar.lang === "ur" && words.find((x) => x.ur === token[0]);
    return w ? speakBtn("w-" + w.id) : "";
  };
  function meaningView() {
    if (sentencePool().length < 2) return '<p class="note">Need at least 2 verified sentences.</p>';
    if (!grammar.m) nextMeaning();
    const m = grammar.m;
    const lang = m.s[grammar.lang];
    const done = m.answer !== null;
    const options = m.options.map((o, i) => {
      let style = "grey";
      if (done && i === m.correct) style = "";
      else if (done && i === m.answer) style = "red";
      const label = m.toEnglish ? o.en : `<span class="ur" dir="rtl">${o[grammar.lang].text}</span><br><small>${o[grammar.lang].tr}</small>`;
      return `<button class="btn ${style}" ${done ? "disabled" : ""} onclick="answerMeaning(${i})">${label}</button>`;
    }).join("");
    const prompt = m.toEnglish ? `<div class="ur" dir="rtl">${lang.text}</div><div class="tr">${lang.tr} ${sentenceSpeak(m.s)}</div>` : `<h3>${m.s.en}</h3>`;
    let breakdown = "";
    if (done) {
      const picked = lang.tokens[grammar.token];
      const detail = picked ? `<div class="card"><b>${picked[1]}</b> ${tokenSpeak(picked)} = ${picked[3]} ${posPill(picked[2])}
           ${picked[4] ? `<p class="note">${picked[4]}</p>` : ""}</div>` : `<p class="tr">Tap a word to see what it means.</p>`;
      const draftNote = grammar.lang === "pa" && !isVerified("s:" + m.s.id) ? `<p class="note">Punjabi is a draft until family checks it.</p>` : "";
      const ok = m.answer === m.correct;
      breakdown = `
      <div class="card ${ok ? "right" : "wrong"}">
        <h3>${ok ? "Correct! +5 XP" : "Not quite"}</h3>
        ${chipsHtml(lang.tokens, { selected: grammar.token, onPick: true })}
        <div class="tr">${lang.tr} ${sentenceSpeak(m.s)}</div>
        <p>${m.s.en}</p>
        <div>${typePill(m.s.type)} <span class="pill tense">${m.s.tense}</span> ${verifyPill("s:" + m.s.id)}</div>
        <p class="note"><b>${m.s.type}:</b> ${m.s.typeWhy}</p>
        <p class="note"><b>${m.s.tense}:</b> ${m.s.tenseWhy}</p>
        ${draftNote}
      </div>
      ${detail}
      <button class="btn" onclick="nextMeaningQ()">Next</button>`;
    }
    return `
    <p class="tr">Pick the meaning \xB7 ${state.quiz.right} right \xB7 ${state.quiz.wrong} wrong</p>
    <div class="card">${prompt}</div>
    ${options}${breakdown}`;
  }
  function answerMeaning(i) {
    const m = grammar.m;
    if (m.answer !== null) return;
    m.answer = i;
    const ok = i === m.correct;
    if (ok) {
      state.quiz.right++;
      state.xp += 5;
    } else {
      state.quiz.wrong++;
      buzz(40);
    }
    save();
    showTab("grammar");
    if (ok) floatText("+5 XP");
  }
  function nextMeaningQ() {
    grammar.m = null;
    showTab("grammar");
  }
  function pickToken(i) {
    grammar.token = i;
    showTab("grammar");
  }
  function setLang(lang) {
    grammar.lang = lang;
    grammar.token = null;
    grammar.q = null;
    grammar.m = null;
    showTab("grammar");
  }
  function setMode2(mode2) {
    grammar.mode = mode2;
    grammar.q = null;
    grammar.m = null;
    showTab("grammar");
  }
  var hideMarks = (text) => text.replace(/[?؟]/g, "");
  var distinct = (list, avoid) => [...new Set(list)].filter((x) => x !== avoid);
  var wordOrder = (tokens) => tokens.map((t) => t[1]).join(" ");
  var questionKinds = {
    type: (s) => ({
      prompt: "Is this a statement, a question or a command?",
      options: ["statement", "question", "command"],
      correct: s.type,
      why: s.typeWhy
    }),
    tense: (s) => {
      const options = shuffle2([s.tense, ...shuffle2(distinct(sentences.map((x) => x.tense), s.tense)).slice(0, 3)]);
      return { prompt: "Which tense is this?", options, correct: s.tense, why: s.tenseWhy };
    },
    pos: (s, tokens) => {
      const target = Math.floor(Math.random() * tokens.length);
      const [, tr, pos, gloss, note] = tokens[target];
      return {
        target,
        prompt: `What kind of word is "${tr}" (highlighted)?`,
        options: shuffle2([pos, ...shuffle2(distinct(posList, pos)).slice(0, 3)]),
        correct: pos,
        why: `${tr} = ${gloss}.${note ? " " + note : ""}`
      };
    },
    // What does one highlighted word mean?
    word: (s, tokens) => {
      const target = Math.floor(Math.random() * tokens.length);
      const [, tr, , gloss] = tokens[target];
      const others = distinct(sentencePool().flatMap((x) => x[grammar.lang].tokens.map((t) => t[3])), gloss);
      if (others.length < 3) return null;
      return {
        target,
        prompt: `What does "${tr}" (highlighted) mean?`,
        options: shuffle2([gloss, ...shuffle2(others).slice(0, 3)]),
        correct: gloss,
        why: `${tr} = ${gloss}.`
      };
    },
    // Fill the blank: the English is given, pick the missing word.
    blank: (s, tokens) => {
      const target = Math.floor(Math.random() * tokens.length);
      const [, tr, pos, gloss] = tokens[target];
      const others = distinct(sentencePool().flatMap((x) => x[grammar.lang].tokens.filter((t) => t[2] === pos).map((t) => t[1])), tr);
      if (others.length < 3) return null;
      const line = tokens.map((t, i) => i === target ? "____" : t[1]).join(" ");
      return {
        target,
        hideChips: true,
        line,
        prompt: `Which word fills the blank? (${s.en})`,
        options: shuffle2([tr, ...shuffle2(others).slice(0, 3)]),
        correct: tr,
        why: `${tr} = ${gloss}, a ${pos}.`
      };
    },
    // Which shuffled version of the sentence has the words in the right order?
    order: (s, tokens) => {
      const correct = wordOrder(tokens);
      const wrong = /* @__PURE__ */ new Set();
      for (let tries = 0; tries < 20 && wrong.size < 3; tries++) {
        const shuffled = wordOrder(shuffle2(tokens));
        if (shuffled !== correct) wrong.add(shuffled);
      }
      if (wrong.size < 3) return null;
      return {
        hideChips: true,
        prompt: `Which is the right word order for "${s.en}"?`,
        options: shuffle2([correct, ...wrong]),
        correct,
        why: "Urdu and Punjabi put the verb at the end, and the helper (hoon, hai...) after it."
      };
    },
    // Find the one word with a given job, e.g. "Which word is the verb?".
    job: (s, tokens) => {
      const count2 = (pos2) => tokens.filter((t) => t[2] === pos2).length;
      const unique = tokens.filter((t) => count2(t[2]) === 1);
      if (!unique.length) return null;
      const [, tr, pos, gloss] = pick2(unique);
      const others = distinct(tokens.filter((t) => t[2] !== pos).map((t) => t[1]), tr);
      if (others.length < 2) return null;
      return {
        prompt: `Which word is the ${pos}?`,
        options: shuffle2([tr, ...shuffle2(others).slice(0, 3)]),
        correct: tr,
        why: `${tr} = ${gloss}, a ${pos}.`
      };
    },
    // Pick, from four sentences, the one that is a statement / question / command.
    which: (s, tokens) => {
      const line = (x) => x[grammar.lang].tr;
      const others = distinct(sentencePool().filter((x) => x.type !== s.type).map(line), line(s));
      if (others.length < 3) return null;
      return {
        hideChips: true,
        prompt: `Which of these is a ${s.type}?`,
        options: shuffle2([line(s), ...shuffle2(others).slice(0, 3)]),
        correct: line(s),
        why: s.typeWhy
      };
    }
  };
  function nextQuestion2() {
    const s = pick2(sentencePool());
    const tokens = s[grammar.lang].tokens;
    for (const kind of shuffle2(Object.keys(questionKinds))) {
      const q2 = questionKinds[kind](s, tokens);
      if (q2) {
        grammar.q = { s, kind, answer: null, target: -1, ...q2 };
        return;
      }
    }
  }
  function quizView() {
    if (!sentencePool().length) return '<p class="note">No verified sentences yet.</p>';
    if (!grammar.q) nextQuestion2();
    const q2 = grammar.q;
    const done = q2.answer !== null;
    const lang = q2.s[grammar.lang];
    const showSentence = done || !q2.hideChips;
    const options = q2.options.map((opt, i) => {
      let style = "grey";
      if (done && opt === q2.correct) style = "";
      else if (done && i === q2.answer) style = "red";
      return `<button class="btn ${style}" ${done ? "disabled" : ""} onclick="answerQuiz(${i})">${done ? opt : hideMarks(opt)}</button>`;
    }).join("");
    const ok = done && q2.options[q2.answer] === q2.correct;
    const feedback = done ? `<div class="card ${ok ? "right" : "wrong"}">
         <h3>${ok ? "Correct! +5 XP" : `Not quite: ${q2.correct}`}</h3>
         <p>${q2.why} ${q2.target >= 0 ? tokenSpeak(lang.tokens[q2.target]) : ""}</p>
         <p class="tr">${q2.s.en} ${sentenceSpeak(q2.s)}</p>
       </div>
       <button class="btn" onclick="nextQuiz()">Next</button>` : "";
    const sentence = showSentence ? `${chipsHtml(lang.tokens, { showPos: done, selected: q2.target })}<div class="tr">${done ? lang.tr : hideMarks(lang.tr)}</div>` : q2.line ? `<div class="tr">${q2.line}</div>` : "";
    return `
    <p class="tr">Quiz score: ${state.quiz.right} right \xB7 ${state.quiz.wrong} wrong</p>
    <div class="card">
      ${sentence}
      <h3>${q2.prompt}</h3>
    </div>
    ${options}${feedback}`;
  }
  function answerQuiz(i) {
    const q2 = grammar.q;
    if (q2.answer !== null) return;
    q2.answer = i;
    const ok = q2.options[i] === q2.correct;
    if (ok) {
      state.quiz.right++;
      state.xp += 5;
    } else {
      state.quiz.wrong++;
      buzz(40);
    }
    save();
    showTab("grammar");
    if (ok) floatText("+5 XP");
  }
  function nextQuiz() {
    grammar.q = null;
    showTab("grammar");
  }

  // src/app/guide.js
  var guidePick = (on, click, label) => `<button class="pick ${on ? "on" : ""}" onclick="${click}">${label}</button>`;
  var guideLine = (p, audioName) => `
  <div class="example">
    <div>${esc2(p.en)}</div>
    <div class="ur small" dir="rtl">${esc2(p.ur)}</div>
    <div class="tr">${esc2(p.urTr)} ${speakBtn(audioName)}</div>
    <div class="pa"><span dir="rtl">${esc2(p.pa)}</span> \xB7 ${esc2(p.paTr)}</div>
  </div>`;
  var guideTable = (t) => `
  <div class="tbl-wrap"><table class="tbl">
    <tr>${t.head.map((h) => `<th>${esc2(h)}</th>`).join("")}</tr>
    ${t.rows.map((r) => `<tr>${r.map((c) => `<td>${esc2(c)}</td>`).join("")}</tr>`).join("")}
  </table></div>`;
  var guideSection = (s, open) => `
  <details class="card guide-sec" ${open ? "open" : ""}>
    <summary>${esc2(s.h)}</summary>
    ${s.text ? `<p class="note">${esc2(s.text)}</p>` : ""}
    ${s.table ? guideTable(s.table) : ""}
    ${(s.ex || []).map((e) => guideLine(e, "g-" + e.id)).join("")}
  </details>`;
  function guideRulesView() {
    const topic = guideData.topics.find((t) => t.id === guideUi.topic);
    if (!topic) {
      return guideData.topics.map((t) => `
      <div class="card" onclick="openGuideTopic('${t.id}')">
        <h2>${esc2(t.title)}</h2>
        <p class="tr">${esc2(t.blurb)}</p>
        <span class="pill">${t.sections.length} sections</span>
      </div>`).join("");
    }
    return `
    <div class="picks">
      ${guidePick(false, "openGuideTopic(null)", "\u2190 All")}
      ${guideData.topics.map((t) => guidePick(t.id === topic.id, `openGuideTopic('${t.id}')`, esc2(t.title))).join("")}
    </div>
    ${topic.sections.map((s, i) => guideSection(s, i === 0)).join("")}`;
  }
  function guidePhrasesView() {
    return `
    <input id="guide-search" type="search" placeholder="Search phrases (English, Urdu or Punjabi)" value="${esc2(guideUi.q)}" oninput="searchGuide(this.value)">
    <div class="picks">
      ${guidePick(guideUi.place === "all", "setGuidePlace('all')", "All")}
      ${guideData.places.map((p) => guidePick(guideUi.place === p.id, `setGuidePlace('${p.id}')`, esc2(p.title))).join("")}
    </div>
    <div id="guide-list">${guidePhraseList()}</div>`;
  }
  function guidePhraseList() {
    const q2 = guideUi.q.trim().toLowerCase();
    const match = (p) => !q2 || [p.en, p.urTr, p.paTr, p.ur, p.pa].some((t) => t.toLowerCase().includes(q2));
    const html = guideData.places.filter((pl) => guideUi.place === "all" || pl.id === guideUi.place).map((pl) => {
      const list = pl.phrases.filter(match);
      return list.length ? `<div class="card"><h2>${esc2(pl.title)}</h2>${list.map((p) => guideLine(p, "p-" + p.id)).join("")}</div>` : "";
    }).join("");
    return html || '<p class="note">No phrases match.</p>';
  }
  function setGuidePart(part) {
    guideUi.part = part;
    showTab("guide");
  }
  function openGuideTopic(id) {
    guideUi.topic = id;
    showTab("guide");
    window.scrollTo(0, 0);
  }
  function setGuidePlace(id) {
    guideUi.place = id;
    showTab("guide");
  }
  function searchGuide(text) {
    guideUi.q = text;
    document.querySelector("#guide-list").innerHTML = guidePhraseList();
  }

  // src/app/study.js
  var study_exports = {};
  __export(study_exports, {
    buildSession: () => buildSession,
    grade: () => grade,
    openPractice: () => openPractice,
    reveal: () => reveal,
    startSession: () => startSession
  });
  function buildSession(kind, n = 0) {
    const now = Date.now();
    const card = (w) => state.cards[w.id];
    let list = [];
    if (kind === "due") {
      list = pool2().filter((w) => card(w)?.due <= now).sort((a, b) => card(a).due - card(b).due).slice(0, MAX_REVIEWS);
    } else if (kind === "new") {
      list = pool2().filter((w) => !card(w)).slice(0, n);
    } else if (kind === "ahead") {
      list = pool2().filter((w) => card(w)?.due > now).sort((a, b) => card(a).box - card(b).box || card(a).due - card(b).due).slice(0, AHEAD_SIZE);
    }
    return { queue: list, total: list.length, right: 0, wrong: 0 };
  }
  function startSession(kind, n) {
    setSession(buildSession(kind, n));
    setRevealed(false);
    showTab("practice");
  }
  function openPractice() {
    setSession(null);
    showTab("practice");
  }
  function reveal() {
    setRevealed(true);
    showTab("practice");
  }
  function grade(correct) {
    const word = session.queue.shift();
    const card = state.cards[word.id] || { box: 0, due: 0, right: 0, wrong: 0, miss: false };
    const wasDue = card.due <= Date.now();
    let gained = 0;
    if (correct) {
      card.right++;
      card.miss = false;
      session.right++;
      if (wasDue) {
        card.box = Math.min(card.box + 1, MAX_BOX);
        card.due = Date.now() + GAPS[card.box];
        gained = 10;
      } else {
        gained = 2;
      }
      state.xp += gained;
    } else {
      card.wrong++;
      card.miss = true;
      card.box = Math.max(0, card.box - 2);
      card.due = Date.now();
      session.wrong++;
      session.queue.splice(Math.min(RETRY_AFTER, session.queue.length), 0, word);
    }
    state.cards[word.id] = card;
    if (state.last !== today()) {
      state.streak = state.last === today() - 1 ? state.streak + 1 : 1;
      state.last = today();
      state.best = Math.max(state.best, state.streak);
    }
    if (state.goalDay !== today()) {
      state.goalDay = today();
      state.goalCount = 0;
    }
    state.goalCount++;
    save();
    setRevealed(false);
    showTab("practice");
    if (correct) floatText(`+${gained} XP`);
    else buzz(40);
    if (state.goalCount === state.profile.goal) confetti();
  }

  // src/app/tabs.js
  var tabs2 = {
    learn() {
      const counts = levelCounts();
      const dueNow = pool2().filter((w) => state.cards[w.id]?.due <= Date.now()).length;
      const goalDone = state.goalDay === today() ? state.goalCount : 0;
      const wp = pool2();
      const wod = wp[Math.floor((/* @__PURE__ */ new Date()).setHours(0, 0, 0, 0) / 864e5) % wp.length];
      view.innerHTML = `
      ${wod ? `<div class="card wod">
        <small>WORD OF THE DAY</small>
        <div class="wod-pair">
          <div><div class="ur">${wod.ur}</div><div class="tr">${wod.urTr} \xB7 Urdu</div></div>
          <div><div class="ur">${wod.pa}</div><div class="tr">${wod.paTr} \xB7 Punjabi</div></div>
        </div>
        <h2>${wod.en}</h2>
      </div>` : ""}
      <div class="card hero">
        <div class="ring ${goalDone >= state.profile.goal ? "done" : ""}" style="--p:${Math.min(100, goalDone / state.profile.goal * 100)}">
          <b>${Math.min(goalDone, state.profile.goal)}/${state.profile.goal}</b>
        </div>
        <div>
          <h2>${goalDone >= state.profile.goal ? "Goal complete" : "Daily goal"}</h2>
          <div class="tr">${state.streak ? `${icon("flame", "flame")} ${state.streak}-day streak` : "Answer a card to start a streak"}</div>
          <div class="tr">${dueNow} due now</div>
        </div>
      </div>
      <div class="card">
        <h2>Your words</h2>
        <div class="stack">${LEVEL_ORDER2.map((l) => `<i class="lvl-${slug(l)}" style="flex-grow:${counts[l]}"></i>`).join("")}</div>
        <div class="levels">
          ${LEVEL_ORDER2.map((l) => `<div><b>${counts[l]}</b>${levelPill(l)}</div>`).join("")}
        </div>
        <p class="tr">${pool2().length} words \xB7 ${dueNow} due for review now</p>
        ${state.verifiedOnly ? '<p class="note">Showing verified content only.</p>' : ""}
      </div>
      <button class="btn" onclick="openPractice()">${dueNow ? `Practice \xB7 ${dueNow} due` : "Practice"}</button>
      <button class="btn alt" onclick="showTab('grammar')">Grammar</button>`;
    },
    practice() {
      if (!session) setSession(buildSession("due"));
      if (!session.queue.length) return sessionEnd();
      const word = session.queue[0];
      const answer2 = revealed ? `<hr>
         <h3 class="answer">${word.en}</h3>
         ${posPill(word.pos)} ${levelPill(levelOf(word.id))} ${verifyPill("w:" + word.id)}
         ${word.note ? `<p class="note">${word.note}</p>` : ""}
         <div class="pa">Punjabi: <span dir="rtl">${word.pa}</span> (${word.paTr})</div>
         ${exampleFor(word.id)}` : "";
      const buttons = revealed ? `<div class="row">
           <button class="btn red" onclick="grade(false)">Again</button>
           <button class="btn" onclick="grade(true)">Got it</button>
         </div>` : `<button class="btn grey" onclick="reveal()">Show answer</button>`;
      view.innerHTML = `
      <div class="bar"><i style="width:${session.right / session.total * 100}%"></i></div>
      <div class="card flash" ${revealed ? "" : `onclick="reveal()"`}>
        <div class="ur">${word.ur}</div>
        <div class="tr">${word.urTr} ${speakBtn("w-" + word.id)}</div>
        ${revealed ? "" : '<div class="tap-hint">tap to reveal</div>'}
        <div class="answer-slot">${answer2}</div>
      </div>
      ${buttons}`;
    },
    words() {
      const options = (list) => list.map((x) => `<option value="${x}">${x}</option>`).join("");
      const filter = "resetWordList()";
      view.innerHTML = `
      <input id="search" type="search" placeholder="Search..." oninput="${filter}">
      <div class="row">
        <select id="posFilter" onchange="${filter}">
          <option value="all">All types</option>${options(posList)}
        </select>
        <select id="levelFilter" onchange="${filter}">
          <option value="all">All levels</option>${options(LEVEL_ORDER2)}
        </select>
      </div>
      <div id="wordList"></div>`;
      renderWordList();
    },
    grammar() {
      let body;
      if (grammar.mode === "verbs") body = render();
      else if (grammar.mode === "quiz") body = quizView();
      else body = meaningView();
      view.innerHTML = `
      <div class="row">
        <button class="btn ${grammar.mode === "learn" ? "" : "grey"}" onclick="setMode('learn')">Meaning</button>
        <button class="btn ${grammar.mode === "quiz" ? "" : "grey"}" onclick="setMode('quiz')">Quiz</button>
        <button class="btn ${grammar.mode === "verbs" ? "" : "grey"}" onclick="setMode('verbs')">Verbs</button>
      </div>
      <div class="row" ${grammar.mode === "verbs" ? "hidden" : ""}>
        <button class="btn small ${grammar.lang === "ur" ? "" : "grey"}" onclick="setLang('ur')">Urdu</button>
        <button class="btn small ${grammar.lang === "pa" ? "" : "grey"}" onclick="setLang('pa')">Punjabi</button>
      </div>
      ${body}`;
    },
    guide() {
      const pick3 = (on, click, label) => `<button class="btn small ${on ? "" : "grey"}" onclick="${click}">${label}</button>`;
      view.innerHTML = `
      <div class="row">
        ${pick3(guideUi.part === "rules", "setGuidePart('rules')", "Rules")}
        ${pick3(guideUi.part === "phrases", "setGuidePart('phrases')", "Phrases")}
      </div>
      <p class="note">Read-only reference. Punjabi here is my draft until family in Lahore checks it.</p>
      ${guideUi.part === "rules" ? guideRulesView() : guidePhrasesView()}`;
    },
    profile() {
      const counts = levelCounts();
      const quizTotal = state.quiz.right + state.quiz.wrong;
      const total = pool2().length;
      view.innerHTML = `
      ${syncCardHtml()}
      ${profileCardHtml()}
      <div class="card">
        <h2>${state.xp} XP \xB7 ${state.streak}-day streak</h2>
        <div class="levels">
          ${LEVEL_ORDER2.map((l) => `<div><b>${counts[l]}</b>${levelPill(l)}</div>`).join("")}
        </div>
        <p class="tr">Grammar quiz: ${state.quiz.right} of ${quizTotal} right</p>
      </div>
      <div class="card">
        <b>Words learned</b>
        <p class="note">${total - counts.new} of ${total} words started \xB7 ${counts.proficient + counts.mastered} proficient or mastered</p>
        <div class="bar"><i style="width:${total ? (total - counts.new) / total * 100 : 0}%"></i></div>
      </div>
      ${statsCardHtml()}
      ${badgesCardHtml()}
      <div class="card">
        <b>Verified only</b>
        <p class="note">Hide everything your family hasn't approved yet.
          ${verified.size} of ${words.length + sentences.length + Object.values(examples).flat().length} items are approved.</p>
        <button class="btn ${state.verifiedOnly ? "" : "grey"}" onclick="toggleVerifiedOnly()">
          ${state.verifiedOnly ? "On: showing verified only" : "Off: showing everything"}</button>
      </div>
      <div class="card">
        <b>Family review</b>
        <p class="note">Send this link to family so they can check the Punjabi and Urdu.</p>
        <a href="review.html">${location.origin}/review.html</a>
      </div>
      <p class="note">Progress is saved on this device. Back it up now and then.</p>
      <button class="btn" onclick="exportBackup()">Export backup</button>
      <label class="btn grey" style="text-align:center">
        Import backup
        <input type="file" hidden accept=".json" onchange="importBackup(this.files[0])">
      </label>`;
    }
  };
  function toggleVerifiedOnly() {
    state.verifiedOnly = !state.verifiedOnly;
    setSession(null);
    grammar.q = null;
    grammar.m = null;
    save();
    showTab("profile");
  }
  function sessionEnd() {
    const unseen = pool2().filter((w) => !state.cards[w.id]).length;
    const upcoming = pool2().filter((w) => state.cards[w.id]?.due > Date.now());
    const nextDue = upcoming.length ? Math.min(...upcoming.map((w) => state.cards[w.id].due)) - Date.now() : null;
    const summary = session.total ? `${icon("trophy", "big")}<h2>Session complete</h2><p>${session.right} right \xB7 ${session.wrong} missed</p>` : `<h2>Nothing due right now</h2>`;
    const wait = nextDue !== null ? `<p class="tr">Next review is due in ${formatWait(nextDue)}.</p>` : "";
    const sizes = unseen > 5 ? [5, Math.min(10, unseen)] : unseen ? [unseen] : [];
    const newButtons = sizes.map((n) => `<button class="btn" onclick="startSession('new', ${n})">Learn ${n} new words</button>`).join("");
    const ahead = upcoming.length ? `<button class="btn grey" onclick="startSession('ahead')">Review ahead (weakest first)</button>` : "";
    if (session.total && !session.celebrated) {
      session.celebrated = true;
      confetti();
    }
    view.innerHTML = `
    <div class="card ${session.total ? "celebrate" : ""}">${summary}${wait}<p>${unseen} new words left to learn.</p></div>
    ${newButtons}${ahead}
    <button class="btn grey" onclick="showTab('grammar'); setMode('quiz')">Take the grammar quiz</button>`;
  }
  function resetWordList() {
    setWordLimit(PAGE_SIZE);
    renderWordList();
  }
  function moreWords() {
    setWordLimit(wordLimit + PAGE_SIZE);
    renderWordList();
  }
  function renderWordList() {
    const query = document.querySelector("#search").value.toLowerCase();
    const pos = document.querySelector("#posFilter").value;
    const level = document.querySelector("#levelFilter").value;
    const matches = pool2().filter((w) => (pos === "all" || w.pos === pos) && (level === "all" || levelOf(w.id) === level) && `${w.en} ${w.urTr} ${w.paTr}`.toLowerCase().includes(query));
    const more = matches.length > wordLimit ? `<button class="btn grey" onclick="moreWords()">
         Show more (${matches.length - wordLimit} left)</button>` : "";
    document.querySelector("#wordList").innerHTML = `<p class="tr">${matches.length} words</p>` + matches.slice(0, wordLimit).map((w) => `
      <div class="card word">
        <div class="w">
          <div>
            <b>${w.en}</b>
            <div class="pills">${posPill(w.pos)} ${levelPill(levelOf(w.id))} ${verifyPill("w:" + w.id)}</div>
            <div class="tr">${w.urTr} ${speakBtn("w-" + w.id)}</div>
            <div class="tr pa">${w.paTr}</div>
            ${w.note ? `<div class="note">${w.note}</div>` : ""}
          </div>
          <div class="scripts">
            <div class="ur" dir="rtl">${w.ur}</div>
            <div class="ur pa" dir="rtl">${w.pa}</div>
          </div>
        </div>
        ${exampleFor(w.id)}
      </div>`).join("") + more;
  }

  // src/app/main.js
  Object.assign(window, {
    Verbs: verbs_exports,
    showTab,
    playAudio,
    startSession,
    openPractice,
    reveal,
    grade,
    setMode: setMode2,
    setLang,
    pickToken,
    answerMeaning,
    nextMeaningQ,
    answerQuiz,
    nextQuiz,
    setGuidePart,
    setGuidePlace,
    openGuideTopic,
    searchGuide,
    setProfile,
    setAvatar,
    exportBackup,
    importBackup,
    syncNow,
    signInWith,
    signOut,
    toggleVerifiedOnly,
    renderWordList,
    resetWordList,
    moreWords
  });
  window.__app = { store: store_exports, mastery: mastery_exports, grammar: grammar_exports, backup: backup_exports, sync: sync_exports, study: study_exports };
  onSave(scheduleSync);
  registerTabs(tabs2);
  init({
    progress: () => state.verbs,
    save,
    addXp: (n) => {
      state.xp += n;
    },
    chipsHtml,
    rerender: () => showTab("grammar"),
    cheer: floatText,
    buzz,
    speakBtn
  });
  document.querySelectorAll("nav button").forEach((b) => b.onclick = () => {
    if (b.dataset.t === "practice") setSession(null);
    showTab(b.dataset.t);
  });
  fetch("audio/index.json").then((r) => r.json()).then(setAudioFiles).catch(() => {
  });
  var DATA_FILES = ["words", "sentences", "examples", "verified", "guide"];
  Promise.all(DATA_FILES.map((name) => fetch(`data/${name}.json`).then((r) => r.json()))).then(([words2, sentences2, examples2, verified2, guide]) => {
    setData({ words: words2, sentences: sentences2, examples: examples2, guideData: guide, approved: verified2.approved });
    showTab("learn");
    syncNow().then(() => showTab(document.querySelector("nav .on").dataset.t));
  });
  navigator.storage?.persist?.();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
})();
