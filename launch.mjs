#!/usr/bin/env node
/*
 * wb-freeframe launcher
 *
 * Starts WorkBuddy with --remote-debugging-port=<PORT>, waits for the CDP endpoint,
 * then runs host.mjs in the foreground. host.mjs injects the FreeFrame overlay into
 * artifact previews (PDF / Word / web iframe) and into the main-window video preview.
 *
 * Usage:
 *   node launch.mjs              start WorkBuddy with the debug port if needed, then run the host
 *   node launch.mjs --restart    close running WorkBuddy processes first, then start + run the host
 *   node launch.mjs --host-only  only run the host (WorkBuddy must already be running with the port)
 *   node launch.mjs status       print WorkBuddy / CDP / host-port status
 *
 * Env:
 *   WBFF_PORT         CDP port (default 9444)
 *   WORKBUDDY_EXE     explicit path to WorkBuddy-app.exe
 *   WBFF_DEBUG=1      host saves the last captured selection to logs/last-capture.png
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, execFileSync } from 'node:child_process';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const LOG_DIR = path.join(ROOT, 'logs');
const PORT = Number(process.env.WBFF_PORT || 9444);
const args = process.argv.slice(2);
const RESTART = args.includes('--restart') || args.includes('-r');
const HOST_ONLY = args.includes('--host-only');
const STATUS = args.includes('status') || args.includes('--status');
const DEBUG = args.includes('--debug') || process.env.WBFF_DEBUG === '1';

try { fs.mkdirSync(LOG_DIR, { recursive: true }); } catch (e) {}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stamp = () => new Date().toISOString();
function launcherLog(text) {
  try { fs.appendFileSync(path.join(LOG_DIR, 'launcher.log'), '[' + stamp() + '] ' + text + '\n'); } catch (e) {}
  if (text) console.log(text);
}

function psJson(script) {
  try {
    const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      encoding: 'utf8', windowsHide: true,
    }).trim();
    if (!out) return [];
    const v = JSON.parse(out);
    return Array.isArray(v) ? v : [v];
  } catch (e) {
    return [];
  }
}

function findExe() {
  const envExe = process.env.WORKBUDDY_EXE;
  if (envExe && fs.existsSync(envExe)) return envExe;
  // 1) A running WorkBuddy process knows its own executable.
  const procs = psJson("Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'WorkBuddy-app.exe' } | Select-Object ProcessId,ExecutablePath | ConvertTo-Json -Compress");
  if (procs.length && procs[0].ExecutablePath && fs.existsSync(procs[0].ExecutablePath)) return procs[0].ExecutablePath;
  // 2) Newest version directory under the WorkBuddy install root.
  const base = path.join('E:', 'wb', 'WorkBuddy', 'versions');
  if (fs.existsSync(base)) {
    const dirs = fs.readdirSync(base)
      .map((name) => ({ name, dir: path.join(base, name) }))
      .filter((x) => fs.existsSync(path.join(x.dir, 'WorkBuddy-app.exe')))
      .sort((a, b) => {
        const pa = a.name.split('.').map((n) => parseInt(n, 10) || 0);
        const pb = b.name.split('.').map((n) => parseInt(n, 10) || 0);
        for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
          if ((pa[i] || 0) !== (pb[i] || 0)) return (pb[i] || 0) - (pa[i] || 0);
        }
        return b.name.localeCompare(a.name);
      });
    if (dirs.length) return path.join(dirs[0].dir, 'WorkBuddy-app.exe');
  }
  return null;
}

function workbuddyProcs() {
  const list = psJson("Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^WorkBuddy' } | Select-Object ProcessId,ExecutablePath,Name | ConvertTo-Json -Compress");
  return list.filter((p) => p && p.ProcessId);
}

async function cdpInfo(timeoutMs = 900) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const r = await fetch(`http://127.0.0.1:${PORT}/json/version`, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!r.ok) return null;
    return await r.json();
  } catch (e) {
    return null;
  }
}

async function waitCdp(totalMs) {
  const until = Date.now() + totalMs;
  while (Date.now() < until) {
    const info = await cdpInfo(700);
    if (info) return info;
    await sleep(300);
  }
  return null;
}

function killWorkBuddy() {
  const procs = workbuddyProcs();
  if (!procs.length) return;
  console.log('正在关闭正在运行的 WorkBuddy 进程 ' + procs.map((p) => p.ProcessId).join(',') + ' ...');
  try {
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      "Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^WorkBuddy' } | ForEach-Object { try { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue } catch {} }"
    ], { windowsHide: true });
  } catch (e) {}
}

async function ensureWorkBuddy() {
  let procs = workbuddyProcs();
  let info = await cdpInfo();
  if (info && !RESTART) {
    launcherLog(`WorkBuddy 已在带调试端口运行（CDP ${PORT}）`);
    return true;
  }
  if (procs.length) {
    if (!RESTART) {
      console.error('WorkBuddy 正在运行（PID ' + procs.map((p) => p.ProcessId).join(',') + '），但没有开启调试端口。');
      console.error('请先完全退出 WorkBuddy（托盘里也退出），或运行：node launch.mjs --restart');
      return false;
    }
    killWorkBuddy();
    for (let i = 0; i < 40; i++) {
      await sleep(250);
      procs = workbuddyProcs();
      if (!procs.length) break;
    }
    if (procs.length) {
      console.error('仍有 WorkBuddy 进程未退出：' + procs.map((p) => p.ProcessId).join(','));
      return false;
    }
    await sleep(800);
  }
  const exe = findExe();
  if (!exe) {
    console.error('找不到 WorkBuddy-app.exe。可设置环境变量 WORKBUDDY_EXE 指向它。');
    return false;
  }
  launcherLog('WorkBuddy: ' + exe);
  const child = spawn(exe, ['--remote-debugging-port=' + PORT], {
    detached: true,
    stdio: 'ignore',
    cwd: path.dirname(exe),
    env: process.env,
  });
  child.unref();
  launcherLog(`已启动 WorkBuddy（pid ${child.pid}，--remote-debugging-port=${PORT}）`);
  const up = await waitCdp(25000);
  if (!up) {
    console.error(`WorkBuddy 已启动，但 ${PORT} 端口在 25 秒内没有就绪。`);
    console.error('可能被更新提示或其它弹窗挡住了；请查看 WorkBuddy 窗口后重新运行本命令。');
    return false;
  }
  launcherLog(`CDP 已就绪：${String(up.Browser || '').slice(0, 80)}`);
  return true;
}

function runHost() {
  return new Promise((resolve) => {
    const env = Object.assign({}, process.env, { WBFF_PORT: String(PORT) });
    if (DEBUG) env.WBFF_DEBUG = '1';
    console.log(`启动框选 host（Ctrl+C 结束；WorkBuddy 保持运行）…`);
    const h = spawn(process.execPath, [path.join(ROOT, 'host.mjs'), String(PORT)], { stdio: 'inherit', env, cwd: ROOT });
    h.on('exit', (code, signal) => resolve(code === null ? 0 : code));
    h.on('error', (e) => { console.error('无法启动 host：' + (e && e.message)); resolve(1); });
  });
}

async function status() {
  const procs = workbuddyProcs();
  const exe = findExe();
  const info = await cdpInfo(1200);
  let targets = [];
  if (info) {
    try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); } catch (e) {}
  }
  console.log('WorkBuddy 可执行文件: ' + (exe || '未找到'));
  console.log('WorkBuddy 进程: ' + (procs.length ? procs.map((p) => p.ProcessId).join(',') : '未运行'));
  console.log(`CDP ${PORT}: ` + (info ? `已开启（${String(info.Browser || '').split('/').slice(0, 2).join('/')}）` : '未开启'));
  if (info) {
    const pages = targets.filter((t) => t.type === 'page' || t.type === 'iframe');
    console.log('当前页面 target: ' + pages.length);
    for (const t of pages.slice(0, 8)) console.log('  - [' + t.type + '] ' + String(t.url || '').slice(0, 90));
  }
  return info ? 0 : 1;
}

const main = (async () => {
  if (STATUS) {
    process.exitCode = await status();
    return;
  }
  if (HOST_ONLY) {
    process.exitCode = await runHost();
    return;
  }
  const ok = await ensureWorkBuddy();
  if (!ok) { process.exitCode = 1; return; }
  process.exitCode = await runHost();
})();
await main;
