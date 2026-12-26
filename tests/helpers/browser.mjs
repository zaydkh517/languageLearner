// Acceptance-test harness: a static server for public/ that applies the REAL _headers file (so the
// Content-Security-Policy is enforced like on Netlify) plus a fresh headless Chrome driven over CDP.
// Starts and stops only its own processes. Set CHROME_PATH if Chrome is not in the default place.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';

export const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export const chromeAvailable = existsSync(CHROME);
const PUBLIC = new URL('../../public/', import.meta.url).pathname;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2' };
export const wait = ms => new Promise(r => setTimeout(r, ms));

// Headers from public/_headers (a single "/*" block).
const siteHeaders = Object.fromEntries(readFileSync(PUBLIC + '_headers', 'utf8').split('\n').slice(1)
  .map(l => l.trim()).filter(Boolean).map(l => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1).trim()]));

function startServer() {
  const server = createServer((req, res) => {
    let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (path.endsWith('/')) path += 'index.html';
    const file = join(PUBLIC, path);
    if (!file.startsWith(PUBLIC) || !existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404, siteHeaders).end('not found'); return; }
    res.writeHead(200, { ...siteHeaders, 'Content-Type': MIME[extname(file)] || 'application/octet-stream' }).end(readFileSync(file));
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ server, port: server.address().port })));
}

export async function launch({ width = 390, height = 844 } = {}) {
  const { server, port } = await startServer();
  const dir = mkdtempSync(join(tmpdir(), 'lu-accept-'));
  const cdpPort = 20000 + Math.floor(Math.random() * 20000);
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' });
  let targets;
  for (let i = 0; i < 60 && !targets; i++) { await wait(250); targets = await fetch(`http://127.0.0.1:${cdpPort}/json`).then(r => r.json()).catch(() => null); }
  if (!targets) throw new Error('Chrome did not start');
  const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise(r => { ws.onopen = r; });

  let id = 0; const pending = {}, problems = [];
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && pending[m.id]) pending[m.id](m);
    if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    // 'intervention' = Chrome refusing vibrate() for a scripted click: not an app defect.
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && m.params.entry.source !== 'intervention') problems.push(`${m.params.entry.source}: ${m.params.entry.text} ${m.params.entry.url || ''}`);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + m.params.args.map(a => a.value ?? a.description).join(' '));
  };
  const send = (method, params = {}) => new Promise(r => { pending[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
  for (const d of ['Runtime', 'Page', 'Log', 'Network']) await send(d + '.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true });

  const origin = `http://localhost:${port}`;
  const api = {
    origin, problems, send,
    /** Evaluate JS in the page and return its value (promises are awaited). Throws on a page-side error. */
    async run(js) {
      const m = await send('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true });
      if (m.error) throw new Error(JSON.stringify(m.error));
      const r = m.result;
      if (r.exceptionDetails) throw new Error(`page error in: ${js}\n${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
      return r.result.value;
    },
    /** Open a page and wait until the app has drawn something. */
    async open(path = '') {
      await send('Page.navigate', { url: `${origin}/${path}` });
      await api.until(`document.readyState === 'complete' && document.querySelector('#view').innerText.length > 20`, 10000, 'page to render');
      await api.run('window.alert = m => { (window.__alerts ||= []).push(String(m)); }');
    },
    /** Fresh learner: wipe this site's saved data and open the app. */
    async fresh(path = '') { await api.open(path); await api.run('localStorage.clear()'); await api.open(path); },
    async until(js, timeout = 5000, what = js) {
      const end = Date.now() + timeout;
      while (Date.now() < end) { if (await api.run(`!!(${js})`).catch(() => false)) return; await wait(50); }
      throw new Error(`timed out waiting for: ${what}`);
    },
    text: (sel = '#view') => api.run(`document.querySelector(${JSON.stringify(sel)})?.innerText ?? ''`),
    count: sel => api.run(`document.querySelectorAll(${JSON.stringify(sel)}).length`),
    /** Click the first visible button/link/card whose text contains `label` (case-insensitive). */
    async click(label, scope = 'body') {
      const ok = await api.run(`(() => { const want = ${JSON.stringify(label.toLowerCase())};
        const el = [...document.querySelector(${JSON.stringify(scope)}).querySelectorAll('button, a, label, .card[onclick], summary')].find(e => e.innerText.toLowerCase().includes(want) && !e.disabled && e.offsetParent !== null);
        if (!el) return false; el.click(); return true; })()`);
      if (!ok) throw new Error(`no clickable "${label}" in ${scope}. Screen says: ${(await api.text()).slice(0, 200)}`);
    },
    tab: name => api.run(`document.querySelector('nav button[data-t="${name}"]').click()`),
    /** Reload the current page (saved progress stays) and wait for it to draw. */
    async reload() { await send('Page.reload'); await wait(300); await api.until(`document.readyState === 'complete' && document.querySelector('#view').innerText.length > 20`, 10000, 'reload'); await api.run('window.alert = m => { (window.__alerts ||= []).push(String(m)); }'); },
    state: () => api.run('JSON.parse(localStorage.getItem("learnurdu1"))'),
    async close() { try { ws.close(); } catch {} chrome.kill(); server.close(); await wait(200); rmSync(dir, { recursive: true, force: true }); },
  };
  return api;
}
