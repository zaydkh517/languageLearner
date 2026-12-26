// Entry point: src/app/main.js imports it and exposes it as window.Verbs (the verb screen's onclick attributes call it).
export { init, render, setMode, setSub, setLevel, answer, next, sanitize } from './ui.ts';
export { emptyProgress } from './progress.ts';
