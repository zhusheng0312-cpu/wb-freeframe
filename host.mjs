#!/usr/bin/env node
/* WorkBuddy FreeFrame host daemon.
 *
 * Connects to a WorkBuddy instance started with --remote-debugging-port (default 9444),
 * injects page-ui.js into every artifact preview target (PDF / docs / web iframe / image/video viewer),
 * captures the selected region and stages "<screenshot> + <numbered comment>" into the WorkBuddy
 * composer draft. NOTHING is sent automatically: the user presses WorkBuddy's own send button.
 *
 * Usage: node host.mjs [port]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connect } from './cdp-eval.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.argv[2] || process.env.WBFF_PORT || 9444);
const PAGE_UI = fs.readFileSync(path.join(__dirname, 'page-ui.js'), 'utf8');
const MAIN_UI = fs.readFileSync(path.join(__dirname, 'main-ui.js'), 'utf8');
const LOG_DIR = path.join(__dirname, 'logs');
fs.mkdirSync(LOG_DIR, { recursive: true });

function log(...args) {
  const line = new Date().toLocaleTimeString('zh-CN', { hour12: false }) + ' ' + args.join(' ');
  console.log(line);
  try { fs.appendFileSync(path.join(LOG_DIR, 'host.log'), line + '\n'); } catch (e) {}
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const short = (s) => String(s || '').replace(/^.*\/\/[^/]*/, '').slice(0, 80);

const MAIN_PRED = (t) => t.type === 'page' && /renderer\/index\.html/.test(t.url || '');

function isPreviewTarget(t) {
  if (!t || !t.webSocketDebuggerUrl) return false;
  if (t.type !== 'page' && t.type !== 'iframe') return false;
  const u = t.url || '';
  if (!u || u === 'about:blank') return false;
  if (MAIN_PRED(t)) return false;
  if (/\/static\/slide\//.test(u)) return false;        // PPT has WorkBuddy's own native free-frame mode
  if (/^(devtools|chrome-extension|extension):/.test(u)) return false;
  if (t.type === 'iframe') return u.startsWith('about:') || /\/static\//.test(u) || /miora-viewer\.html/i.test(u) || /\/static-html\//.test(u);
  return /\/static\//.test(u) || /miora-viewer\.html/i.test(u) || /[?&]type=(video|audio)/i.test(u) || /preview/i.test(u);
}

async function evalRaw(conn, expression, timeoutMs = 10000) {
  const p = conn.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  const r = await Promise.race([p, sleep(timeoutMs).then(() => null)]);
  if (!r) throw new Error('evaluate timeout');
  if (r.error) throw new Error(r.error.message || JSON.stringify(r.error));
  const res = r.result || {};
  if (res.exceptionDetails) {
    const ex = res.exceptionDetails;
    throw new Error((ex.exception && (ex.exception.description || ex.exception.value)) || ex.text || 'evaluation exception');
  }
  return res.result ? res.result.value : undefined;
}

/* WorkBuddy may open extra 1440x900 HTML-preview windows that also load renderer/index.html.
 * The real main window is the one that owns the conversation list / composer. */
async function findMainConn() {
  let list;
  try { list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); } catch (e) { throw new Error(`CDP ${PORT} 不可达`); }
  const cands = list.filter((t) => t.type === 'page' && /renderer\/index\.html/.test(t.url || ''));
  for (const t of cands) {
    let c = null;
    try {
      c = await connect(PORT, (x) => x.id === t.id);
      const ok = await evalRaw(c, `!!(document.querySelector('.conversation-input__box') || document.querySelector('.conversation-list-content'))`, 3000);
      if (ok) return c;
      c.ws.close();
    } catch (e) {
      try { c && c.ws.close(); } catch (err) {}
    }
  }
  throw new Error('未找到 WorkBuddy 主窗口（请确认 WorkBuddy 主界面已打开）');
}

async function withMain(fn) {
  const mc = await findMainConn();
  try { return await fn(mc); } finally { try { mc.ws.close(); } catch (e) {} }
}

/* ------------------------------------------------------------------ capture */

async function capturePreview(conn, p, ent) {
  const rect = {
    x: clamp(Number(p.rect.x), 0, Math.max(0, p.viewW)),
    y: clamp(Number(p.rect.y), 0, Math.max(0, p.viewH)),
    w: Number(p.rect.w),
    h: Number(p.rect.h),
  };
  if (!(rect.w > 2 && rect.h > 2)) throw new Error('选区无效');
  rect.w = Math.min(rect.w, p.viewW - rect.x);
  rect.h = Math.min(rect.h, p.viewH - rect.y);
  const selfScale = clamp(Number(p.dpr) || 1, 1, 2);

  if (ent.type !== 'iframe') {
    const r = await conn.send('Page.captureScreenshot', {
      format: 'png',
      clip: { x: rect.x, y: rect.y, width: rect.w, height: rect.h, scale: selfScale },
      fromSurface: true,
      captureBeyondViewport: false,
    });
    if (r.error || !r.result || !r.result.data) throw new Error('预览截图失败：' + ((r.error && r.error.message) || '空结果'));
    return r.result.data;
  }

  // OOPIF iframe (WorkBuddy renders HTML artifacts in an out-of-process iframe):
  // Page.captureScreenshot is top-level only, so capture the same rectangle from the main renderer.
  return await withMain(async (mc) => {
    const json = await evalRaw(mc, `(() => {
      const dpr = window.devicePixelRatio || 1;
      const out = [];
      for (const el of document.querySelectorAll('iframe')) {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        if (r.width < 80 || r.height < 80 || cs.display === 'none' || cs.visibility === 'hidden') continue;
        out.push({ x: r.x, y: r.y, w: r.width, h: r.height, cls: String(el.className || '').slice(0, 90) });
      }
      return JSON.stringify({ dpr, ifs: out });
    })()`);
    const info = JSON.parse(json);
    let best = null, bestScore = Infinity;
    for (const c of info.ifs) {
      const score = Math.abs((c.w / p.viewW) - (c.h / p.viewH)) * 1000 + Math.abs(c.w / p.viewW - 1) * 100
        - (/html-editor|ai-page-html|preview/i.test(c.cls) ? 5 : 0);
      if (score < bestScore) { bestScore = score; best = c; }
    }
    if (!best) throw new Error('找不到网页预览区域（iframe）');
    const sx = best.w / p.viewW, sy = best.h / p.viewH;
    const scale = clamp(Number(info.dpr) || 1, 1, 2);
    const r = await mc.send('Page.captureScreenshot', {
      format: 'png',
      clip: { x: best.x + rect.x * sx, y: best.y + rect.y * sy, width: rect.w * sx, height: rect.h * sy, scale },
      fromSurface: true,
      captureBeyondViewport: false,
    });
    if (r.error || !r.result || !r.result.data) throw new Error('预览截图失败：' + ((r.error && r.error.message) || '空结果'));
    return r.result.data;
  });
}

/* ------------------------------------------------------------- stage in chat */

const FOCUS_END_EXPR = `(() => {
  const box = document.querySelector('.conversation-input__box');
  const ed = box && box.querySelector('[data-slate-editor="true"]');
  if (!ed) return '0';
  ed.focus();
  const sel = window.getSelection();
  const r = document.createRange(); r.selectNodeContents(ed); r.collapse(false);
  sel.removeAllRanges(); sel.addRange(r);
  return '1';
})()`;

const FOCUS_INFO_EXPR = `(() => {
  const box = document.querySelector('.conversation-input__box');
  const ed = box && box.querySelector('[data-slate-editor="true"]');
  if (!ed) return JSON.stringify({ ok: false, error: 'no-composer' });
  ed.focus();
  const sel = window.getSelection();
  const r = document.createRange(); r.selectNodeContents(ed); r.collapse(false);
  sel.removeAllRanges(); sel.addRange(r);
  const text = (ed.innerText || '').replace(/\\u200b/g, '').trim();
  const images = ed.querySelectorAll('[data-content-block-type="image"]').length;
  return JSON.stringify({ ok: true, hasText: text.length > 0, images, sample: text.slice(0, 40) });
})()`;

function pasteImageExpr(pngB64, name) {
  return `(async () => {
    const box = document.querySelector('.conversation-input__box');
    const ed = box && box.querySelector('[data-slate-editor="true"]');
    if (!ed) return JSON.stringify({ ok: false, error: 'no-composer' });
    ed.focus();
    const sel = window.getSelection();
    const rg = document.createRange(); rg.selectNodeContents(ed); rg.collapse(false);
    sel.removeAllRanges(); sel.addRange(rg);
    const before = ed.querySelectorAll('[data-content-block-type="image"]').length;
    const bin = atob(${JSON.stringify(pngB64)});
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const file = new File([bytes], ${JSON.stringify(name)}, { type: 'image/png' });
    const dt = new DataTransfer();
    dt.items.add(file);
    const ev = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt });
    ed.dispatchEvent(ev);
    await new Promise((r) => setTimeout(r, 280));
    const after = ed.querySelectorAll('[data-content-block-type="image"]').length;
    return JSON.stringify({ ok: after > before, before, after });
  })()`;
}

const READ_COMPOSER_EXPR = `(() => {
  const box = document.querySelector('.conversation-input__box');
  const ed = box && box.querySelector('[data-slate-editor="true"]');
  return ed ? (ed.innerText || '') : '';
})()`;

const normWs = (s) => String(s || '').replace(/\s+/g, '');

async function stageIntoWorkBuddy(pngB64, comment) {
  return await withMain(async (mc) => {
    const f1 = JSON.parse(await evalRaw(mc, FOCUS_INFO_EXPR));
    if (!f1.ok) throw new Error('找不到 WorkBuddy 对话框输入框，请先打开一个对话');
    const n = f1.images + 1;
    const filename = `freeframe-opinion-${n}-${Date.now()}.png`;

    const pasted = JSON.parse(await evalRaw(mc, pasteImageExpr(pngB64, filename), 20000));
    if (!pasted.ok) throw new Error('添加图片到 WorkBuddy 对话框失败');

    // put the caret at the end again, then insert the numbered comment through CDP (Slate accepts Input.insertText)
    await evalRaw(mc, FOCUS_END_EXPR);
    const lead = (f1.hasText || f1.images > 0) ? '\n' : '';
    const header = `【框选修改意见 ${n}｜对应图片 ${n}】`;
    const text = lead + header + '\n' + comment;
    const ins = await mc.send('Input.insertText', { text });
    if (ins && ins.error) throw new Error('写入意见文字失败：' + ins.error.message);
    await sleep(180);

    const now = await evalRaw(mc, READ_COMPOSER_EXPR);
    if (!normWs(now).includes(normWs(header)) || !normWs(now).includes(normWs(comment))) {
      throw new Error('意见文字写入校验失败');
    }
    return { n };
  });
}

/* ------------------------------------------------------------------ process */

let chain = Promise.resolve();
function enqueue(fn) {
  chain = chain.then(fn).catch((e) => log('queue error:', e && e.message));
  return chain;
}

async function processSubmit(ent, p) {
  let result;
  try {
    const comment = String(p.comment || '').trim();
    if (!comment) throw new Error('修改意见为空');
    // Prefer an image rendered in-page by page-ui.js (video frame capture). It is instant and
    // does not depend on the window being visible; fall back to a CDP screenshot otherwise.
    let png = null, source = 'cdp';
    if (typeof p.image === 'string' && p.image.length > 200) {
      const m = /^data:image\/[a-z0-9.+-]+;base64,([A-Za-z0-9+/=\s]+)$/i.exec(p.image);
      const cand = (m ? m[1] : p.image).replace(/\s+/g, '');
      if (/^iVBOR/.test(cand)) { png = cand; source = 'page-video-frame'; }
    }
    if (!png) png = await capturePreview(ent.conn, p, ent);
    if (process.env.WBFF_DEBUG) {
      try { fs.writeFileSync(path.join(LOG_DIR, 'last-capture.png'), Buffer.from(png, 'base64')); } catch (e) {}
    }
    const { n } = await stageIntoWorkBuddy(png, comment);
    result = { reqId: p.reqId, ok: true, n, message: `已添加到对话框（第 ${n} 条），请确认后发送` };
    log(`staged opinion #${n} from ${ent.type} ${short(ent.url)} via ${source} (png ${Math.round(png.length * 0.75 / 1024)} KB)`);
  } catch (e) {
    const error = (e && e.message) || String(e);
    result = { reqId: p.reqId, ok: false, error };
    log('submit failed:', error);
  }
  try {
    await evalRaw(ent.conn, `window.__WBFF_ON_DONE__ && window.__WBFF_ON_DONE__(${JSON.stringify(result)})`);
  } catch (e) {
    log('notify page failed:', e && e.message);
  }
}

/* ------------------------------------------------------------ main-window UI
 * Video (and other main-DOM media) previews are React-rendered inside the WorkBuddy main
 * renderer — they have no separate CDP target. main-ui.js is injected into the real main
 * window only (the renderer that owns the conversation list / composer) and docks to the
 * active preview pane. Its submit rect is already in main-page viewport coordinates.
 */
const mainUi = {
  conn: null, id: '', url: '', type: 'main', booted: false,
  ready: null, lastTry: 0, lastInjectTry: 0, lastVerify: 0,
};
let mainUiBusy = false;

function onMainEvent(m) {
  if (!m || !m.method) return;
  if (m.method === 'Runtime.executionContextsCleared' || m.method === 'Page.frameNavigated') {
    if (!mainUi.conn) return;
    mainUi.booted = false;
    mainUi.lastInjectTry = Date.now();
    setTimeout(() => {
      if (mainUi.conn && !mainUi.booted) injectMainUi().catch(() => {});
    }, 400);
    return;
  }
  if (m.method === 'Runtime.bindingCalled' && m.params && m.params.name === '__wbffSend') {
    let msg; try { msg = JSON.parse(m.params.payload); } catch (e) { return; }
    if (!msg || !msg.type) return;
    if (msg.type === 'ready') {
      mainUi.booted = true; mainUi.ready = msg; mainUi.lastVerify = Date.now();
      log(`ready: main "${msg.title || ''}" viewport ${msg.viewW}x${msg.viewH}`);
    } else if (msg.type === 'log') {
      log('[main]', msg.msg);
    } else if (msg.type === 'submit') {
      log(`submit req=${msg.reqId} from main rect=${JSON.stringify(msg.rect)} comment="${String(msg.comment || '').slice(0, 40)}"`);
      enqueue(() => processSubmit(mainUi, msg));
    }
  }
}

async function injectMainUi() {
  if (!mainUi.conn) return;
  mainUi.lastInjectTry = Date.now();
  const boot = { targetId: mainUi.id, kind: 'main', role: 'main', version: 1 };
  await evalRaw(mainUi.conn, `window.__WBFF_BOOT__ = ${JSON.stringify(boot)}; 1`);
  const r = await evalRaw(mainUi.conn, MAIN_UI);
  mainUi.booted = true;
  mainUi.lastVerify = Date.now();
  log('injected main ui ->', r);
}

async function ensureMainUi() {
  if (mainUiBusy) return;
  mainUiBusy = true;
  try {
    if (mainUi.conn) {
      if (Date.now() - mainUi.lastVerify < 5000) return;
      mainUi.lastVerify = Date.now();
      try {
        const ok = await evalRaw(mainUi.conn, '!!window.__WBFF_MAIN_UI__', 4000);
        if (!ok) { mainUi.booted = false; await injectMainUi(); }
      } catch (e) {
        if (Date.now() - mainUi.lastInjectTry > 2000) {
          try { await injectMainUi(); } catch (err) {}
        }
      }
      return;
    }
    if (Date.now() - mainUi.lastTry < 2000) return;
    mainUi.lastTry = Date.now();
    let list;
    try { list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); } catch (e) { return; }
    const cands = list.filter((t) => t.type === 'page' && /renderer\/index\.html/.test(t.url || ''));
    for (const t of cands) {
      let c = null;
      try {
        c = await connect(PORT, (x) => x.id === t.id);
        const ok = await evalRaw(c, `!!(document.querySelector('.conversation-input__box') || document.querySelector('.conversation-list-content'))`, 3000);
        if (!ok) { try { c.ws.close(); } catch (e) {} continue; }
        mainUi.conn = c; mainUi.id = t.id; mainUi.url = t.url; mainUi.booted = false;
        c.on((m) => onMainEvent(m));
        c.ws.onclose = () => { if (mainUi.conn === c) { mainUi.conn = null; mainUi.booted = false; } };
        try { await c.send('Runtime.enable'); } catch (e) {}
        try { await c.send('Runtime.addBinding', { name: '__wbffSend' }); } catch (e) { log('main addBinding failed:', e && e.message); }
        await injectMainUi();
        return;
      } catch (e) {
        try { c && c.ws.close(); } catch (err) {}
      }
    }
  } finally { mainUiBusy = false; }
}

/* ----------------------------------------------------------------- targets */

const entries = new Map();

function onEvent(ent, m) {
  if (!m || !m.method) return;
  if (m.method === 'Runtime.executionContextsCleared' || m.method === 'Page.frameNavigated') {
    if (!ent.conn) return;
    ent.booted = false;
    ent.lastInjectTry = Date.now();
    setTimeout(() => { if (ent.conn && !ent.booted) inject(ent).catch(() => {}); }, 350);
    return;
  }
  if (m.method === 'Runtime.bindingCalled' && m.params && m.params.name === '__wbffSend') {
    let msg; try { msg = JSON.parse(m.params.payload); } catch (e) { return; }
    if (!msg || !msg.type) return;
    if (msg.type === 'ready') {
      ent.booted = true; ent.ready = msg; ent.lastVerify = Date.now();
      log(`ready: ${ent.type} "${msg.title || ''}" ${short(ent.url)} viewport ${msg.viewW}x${msg.viewH}`);
    } else if (msg.type === 'log') {
      log('[page]', msg.msg, short(ent.url));
    } else if (msg.type === 'submit') {
      log(`submit req=${msg.reqId} from ${ent.type} ${short(ent.url)} rect=${JSON.stringify(msg.rect)} comment="${String(msg.comment || '').slice(0, 40)}"`);
      enqueue(() => processSubmit(ent, msg));
    }
  }
}

async function inject(ent) {
  if (!ent.conn) return;
  const conn = ent.conn;
  ent.lastInjectTry = Date.now();
  const boot = { targetId: ent.id, kind: ent.type, version: 1 };
  await evalRaw(conn, `window.__WBFF_BOOT__ = ${JSON.stringify(boot)}; 1`);
  const r = await evalRaw(conn, PAGE_UI);
  ent.booted = true;
  ent.lastVerify = Date.now();
  log(`injected ${ent.type} ${short(ent.url)} -> ${r}`);
}

async function attach(ent, t) {
  ent.lastTry = Date.now();
  ent.lastInjectTry = Date.now();
  try {
    const conn = await connect(PORT, (x) => x.id === ent.id);
    ent.conn = conn;
    ent.type = conn.target.type;
    ent.url = conn.target.url;
    conn.on((m) => onEvent(ent, m));
    conn.ws.onclose = () => {
      if (ent.conn === conn) { ent.conn = null; ent.booted = false; }
    };
    try { await conn.send('Runtime.enable'); } catch (e) {}
    try { await conn.send('Runtime.addBinding', { name: '__wbffSend' }); } catch (e) { log('addBinding failed:', e && e.message); }
    await inject(ent);
  } catch (e) {
    log(`attach failed ${short(t.url)}: ${e && e.message}`);
    try { ent.conn && ent.conn.ws.close(); } catch (err) {}
    ent.conn = null; ent.booted = false;
  }
}

async function verify(ent) {
  if (!ent.conn || !ent.booted) return;
  if (Date.now() - ent.lastVerify < 5000) return;
  ent.lastVerify = Date.now();
  try {
    const ok = await evalRaw(ent.conn, '!!window.__WBFF_UI__', 4000);
    if (!ok) { ent.booted = false; await inject(ent); }
  } catch (e) {
    ent.booted = false;
    if (Date.now() - ent.lastInjectTry > 2000) { try { await inject(ent); } catch (err) {} }
  }
}

let cdpDownLogged = false;
async function tick() {
  let list;
  try {
    list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    cdpDownLogged = false;
  } catch (e) {
    if (!cdpDownLogged) { cdpDownLogged = true; log(`CDP ${PORT} 不可达，等待 WorkBuddy 启动…`); }
    return;
  }
  const alive = new Set();
  for (const t of list) {
    if (!isPreviewTarget(t)) continue;
    alive.add(t.id);
    let ent = entries.get(t.id);
    if (!ent) {
      ent = { id: t.id, type: t.type, url: t.url, conn: null, booted: false, lastTry: 0, lastInjectTry: 0, lastVerify: 0 };
      entries.set(t.id, ent);
    }
    if (!ent.conn && Date.now() - ent.lastTry > 1200) attach(ent, t).catch(() => {});
    else if (ent.conn && ent.booted) verify(ent).catch(() => {});
    else if (ent.conn && !ent.booted && Date.now() - ent.lastInjectTry > 1500 && Date.now() - ent.lastTry > 1500) {
      ent.lastTry = Date.now();
      try { await inject(ent); } catch (e) { ent.booted = false; }
    }
  }
  for (const [id, ent] of entries) {
    if (!alive.has(id)) {
      try { ent.conn && ent.conn.ws.close(); } catch (e) {}
      entries.delete(id);
    }
  }
  ensureMainUi().catch((e) => log('main ui error:', e && e.message));
}

async function main() {
  log(`WorkBuddy FreeFrame host 启动，CDP 端口 ${PORT}`);
  log(`打开 WorkBuddy 后，本进程会给每个产物预览页（PDF/Word/网页）和主窗口的视频预览注入“自由框选模式”。`);
  for (;;) {
    await tick();
    await sleep(650);
  }
}
main().catch((e) => { log('fatal:', e && e.stack || e); process.exit(1); });
