#!/usr/bin/env node
/* Shared tiny CDP helper for WorkBuddy targets.
 * CLI usage: node cdp-eval.mjs <expr.js> [port]   (evaluates in the WorkBuddy main renderer)
 */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export async function connect(port, match) {
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  let pred = match;
  if (!pred) pred = (t) => t.type === 'page' && /renderer\/index\.html/.test(t.url || '');
  else if (typeof pred === 'string') {
    const m = pred;
    pred = m.startsWith('type:') ? (t) => t.type === m.slice(5) : (t) => (t.url || '').includes(m);
  }
  const target = list.find(pred);
  if (!target) throw new Error('no matching CDP target');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = () => res(); ws.onerror = () => rej(new Error('ws error')); });
  let seq = 0;
  const pending = new Map();
  const listeners = [];
  ws.onmessage = (ev) => {
    try {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
      if (m.method) for (const fn of listeners) fn(m);
    } catch (e) {}
  };
  const send = (method, params = {}) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
  const on = (fn) => listeners.push(fn);
  return { ws, send, target, on };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const file = process.argv[2];
  const port = Number(process.argv[3] || process.env.WBFF_PORT || 9444);
  if (!file) { console.error('usage: node cdp-eval.mjs <expr.js> [port]'); process.exit(2); }
  const expression = fs.readFileSync(file, 'utf8');
  const { ws, send } = await connect(port, process.argv[4]);
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  const res = r.result || {};
  if (res.exceptionDetails) {
    console.error('EXCEPTION', JSON.stringify(res.exceptionDetails).slice(0, 900));
    process.exitCode = 3;
  } else {
    const v = res.result && res.result.value;
    if (typeof v === 'string') console.log(v); else console.log(JSON.stringify(v, null, 2));
  }
  ws.close();
}
