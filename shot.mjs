#!/usr/bin/env node
/* Capture a screenshot of a CDP page target.
 * Usage: node shot.mjs <main|url-substring> <out.png> [port]
 */
import fs from 'node:fs';
import path from 'node:path';
const which = process.argv[2] || 'main';
const out = process.argv[3] || 'shot.png';
const port = Number(process.argv[4] || process.env.WBFF_PORT || 9444);
const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const pages = list.filter((t) => t.type === 'page' || t.type === 'iframe');
const target = pages.find((t) => (which === 'main' ? /renderer\/index\.html/.test(t.url || '') : (t.url || '').includes(which)));
if (!target) { console.error('target not found', pages.map((p) => (p.url || '').slice(0, 80))); process.exit(2); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = () => res(); ws.onerror = () => rej(new Error('ws error')); });
let seq = 0; const pending = new Map();
ws.onmessage = (ev) => { try { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } } catch (e) {} };
const send = (method, params = {}) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
const r = await send('Page.captureScreenshot', { format: 'png' });
const data = r.result && r.result.data;
if (!data) { console.error('capture failed', JSON.stringify(r).slice(0, 500)); process.exit(3); }
fs.writeFileSync(out, Buffer.from(data, 'base64'));
console.log('saved', out, fs.statSync(out).size, 'bytes; target', (target.url || '').slice(0, 70));
ws.close();
