"use strict";
var Verbs = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
  var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

  // src/verbs/index.ts
  var index_exports = {};
  __export(index_exports, {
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
  function english(pool2, verbId, subject, pattern, rng) {
    const verb = pool2.data.verbs.find((v) => v.id === verbId);
    const s = pool2.data.scenarios.subjects[subject];
    const template = pick(pool2.data.scenarios.templates[pattern], rng);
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
  function makeQuestion(pool2, o) {
    const enabled = pool2.enabled(o.level);
    const subjects = Object.keys(pool2.data.scenarios.subjects);
    for (let attempt = 0; attempt < 60; attempt++) {
      const pattern = weightedPick(enabled, o.weight ?? (() => 1), o.rng);
      const verb = pick(pool2.data.verbs, o.rng);
      const subject = pick(subjects.filter((s) => pool2.form(verb.id, pattern.id, s)), o.rng);
      if (!subject) continue;
      const right = pool2.form(verb.id, pattern.id, subject);
      const rightText = textOf(right.tokens);
      const seen = /* @__PURE__ */ new Set([rightText.ur]);
      const take = (f) => {
        if (!f || seen.has(textOf(f.tokens).ur)) return null;
        seen.add(textOf(f.tokens).ur);
        return f;
      };
      const otherPatterns = enabled.filter((p) => p.id !== pattern.id);
      const ordered = [...otherPatterns.filter((p) => pattern.near.includes(p.id)), ...shuffle(otherPatterns.filter((p) => !pattern.near.includes(p.id)), o.rng)];
      let wrong = ordered.map((p) => take(pool2.form(verb.id, p.id, subject))).filter((f) => !!f);
      if (o.mode === "target") {
        const sameSubjectOthers = wrong.slice(0, 2);
        const otherSubject = shuffle(subjects.filter((s) => s !== subject), o.rng).map((s) => take(pool2.form(verb.id, pattern.id, s))).find((f) => f) ?? null;
        wrong = otherSubject ? [otherSubject, ...sameSubjectOthers] : wrong;
      }
      wrong = wrong.slice(0, 3);
      if (wrong.length < 2) continue;
      const subjectLabel = (id) => pool2.data.scenarios.subjects[id].lower;
      const describe = (f) => {
        const p = pool2.patterns.get(f.pattern);
        const who = f.subject === subject ? "" : `Subject here is "${subjectLabel(f.subject)}". `;
        return { pattern: f.pattern, subject: f.subject, why: `${who}${p.name}: ${p.short}` };
      };
      const meaning = (f) => english(pool2, verb.id, f.subject, f.pattern, o.rng);
      const urduOption = (f) => ({ label: textOf(f.tokens).ur, sub: textOf(f.tokens).tr, meaning: meaning(f), ...describe(f) });
      let options;
      let prompt;
      let shown = null;
      const englishRight = english(pool2, verb.id, subject, pattern.id, o.rng);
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
          options = [right, ...wrong].map((f) => ({ label: pool2.patterns.get(f.pattern).name, meaning: meaning(f), ...describe(f) }));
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
  return __toCommonJS(index_exports);
})();
