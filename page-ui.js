/* WorkBuddy FreeFrame - in-page overlay for artifact preview targets.
 * Injected by host.mjs into each preview CDP target (PDF / docs / web iframe / viewer...).
 * Self-contained IIFE; runs inside a Shadow DOM so it never collides with page CSS.
 */
(() => {
  'use strict';
  if (window.__WBFF_UI__) return 'already';
  window.__WBFF_UI__ = true;

  const boot = window.__WBFF_BOOT__ || { targetId: '', kind: 'page', version: 1 };
  const sendToHost = (msg) => {
    try {
      if (typeof window.__wbffSend === 'function') window.__wbffSend(JSON.stringify(msg));
      else console.warn('[wbff] host binding missing', msg && msg.type);
    } catch (e) { /* ignore */ }
  };

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: "Microsoft YaHei UI", "Microsoft YaHei", system-ui, -apple-system, "Segoe UI", sans-serif; }
    .pill { position: fixed; top: 10px; right: 12px; z-index: 50; height: 30px; padding: 0 6px 0 9px;
            display: flex; align-items: center; gap: 6px; background: rgba(255,255,255,.96); color: #111827;
            border: 1px solid #d1d5db; border-radius: 8px; box-shadow: 0 2px 10px rgba(15,23,42,.16);
            font-size: 12.5px; line-height: 1; user-select: none; white-space: nowrap; }
    .pill .ic { font-size: 13px; opacity: .75; }
    .pill .lab { font-weight: 500; }
    .switch { position: relative; width: 30px; height: 16px; border-radius: 999px; border: 0; padding: 0; margin: 0;
              background: #d1d5db; cursor: pointer; transition: background .15s; flex: none; }
    .switch .knob { position: absolute; top: 2px; left: 2px; width: 12px; height: 12px; border-radius: 50%;
                    background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.25); transition: transform .15s; }
    .switch.on { background: #2563eb; }
    .switch.on .knob { transform: translateX(14px); }
    .overlay { position: fixed; inset: 0; z-index: 10; display: none; cursor: crosshair; background: transparent; pointer-events: auto; }
    .sel { position: absolute; left: 0; top: 0; width: 0; height: 0; border: 1.5px dashed #2563eb;
           background: rgba(37, 99, 235, .08); display: none; pointer-events: none; }
    .pop { position: absolute; z-index: 20; width: 300px; max-width: calc(100vw - 16px); background: #fff; color: #111827;
           border: 1px solid #d1d5db; border-radius: 10px; box-shadow: 0 8px 28px rgba(15,23,42,.28);
           padding: 8px; display: none; }
    .pop textarea { display: block; width: 100%; min-height: 62px; max-height: 180px; resize: vertical;
                    border: 1px solid #9ca3af; border-radius: 6px; padding: 7px 8px; font-size: 13px; line-height: 1.5;
                    color: #111827; background: #fff; outline: none; }
    .pop textarea:focus { border-color: #2563eb; box-shadow: 0 0 0 2px rgba(37,99,235,.15); }
    .pop .err { color: #dc2626; font-size: 12px; line-height: 1.4; min-height: 0; margin-top: 4px; display: none; }
    .pop .row { display: flex; align-items: center; gap: 6px; margin-top: 6px; }
    .pop .hint { flex: 1; color: #9ca3af; font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .btn { height: 26px; padding: 0 10px; border-radius: 5px; font-size: 12px; cursor: pointer; border: 1px solid transparent; white-space: nowrap; }
    .btn.ghost { background: #fff; color: #6b7280; border-color: transparent; }
    .btn.ghost:hover { color: #374151; }
    .btn.primary { background: #2563eb; color: #fff; }
    .btn.primary:hover { background: #1d4ed8; }
    .btn:disabled { opacity: .55; cursor: default; }
    .hintbar { position: fixed; top: 10px; left: 50%; transform: translateX(-50%); z-index: 15; max-width: min(720px, calc(100vw - 190px));
               background: rgba(17,24,39,.88); color: #fff; font-size: 12px; line-height: 1.4; padding: 5px 12px; border-radius: 6px;
               pointer-events: none; display: none; text-align: center; }
    .toast { position: fixed; top: 46px; left: 50%; transform: translateX(-50%); z-index: 60; max-width: min(640px, calc(100vw - 32px));
             background: rgba(17,24,39,.92); color: #fff; font-size: 12px; line-height: 1.45; padding: 6px 14px; border-radius: 6px;
             pointer-events: none; display: none; }
  `;

  function build() {
    const hostEl = document.createElement('div');
    hostEl.id = '__wbff_host__';
    hostEl.style.cssText = 'position:fixed;inset:0;z-index:2147483646;pointer-events:none;';
    hostEl.setAttribute('data-wbff', 'ui');
    const shadow = hostEl.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = CSS;
    shadow.appendChild(style);

    const pill = document.createElement('div');
    pill.className = 'pill';
    pill.innerHTML = '<span class="ic">◫</span><span class="lab">自由框选模式</span>';
    pill.style.pointerEvents = 'auto';
    const sw = document.createElement('button');
    sw.className = 'switch';
    sw.type = 'button';
    sw.setAttribute('role', 'switch');
    sw.setAttribute('aria-checked', 'false');
    sw.title = '自由框选模式';
    sw.innerHTML = '<span class="knob"></span>';
    pill.appendChild(sw);
    shadow.appendChild(pill);

    const hintbar = document.createElement('div');
    hintbar.className = 'hintbar';
    hintbar.textContent = '在内容上拖动框选要修改的部分（滚轮可上下滚动），松开鼠标后填写修改意见；确认后汇总到对话框，不会直接发送';
    shadow.appendChild(hintbar);

    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    const sel = document.createElement('div');
    sel.className = 'sel';
    overlay.appendChild(sel);

    const pop = document.createElement('div');
    pop.className = 'pop';
    pop.innerHTML = '<textarea placeholder="写下修改意见（可写多点需求）…"></textarea>'
      + '<div class="err"></div>'
      + '<div class="row"><span class="hint">Enter 添加 · Shift+Enter 换行</span>'
      + '<button type="button" class="btn ghost" data-act="cancel">取消</button>'
      + '<button type="button" class="btn primary" data-act="add">添加到对话框</button></div>';
    overlay.appendChild(pop);
    shadow.appendChild(overlay);

    const toast = document.createElement('div');
    toast.className = 'toast';
    shadow.appendChild(toast);

    document.documentElement.appendChild(hostEl);

    const ta = pop.querySelector('textarea');
    const errEl = pop.querySelector('.err');
    const btnCancel = pop.querySelector('[data-act="cancel"]');
    const btnAdd = pop.querySelector('[data-act="add"]');

    return { hostEl, shadow, pill, sw, hintbar, overlay, sel, pop, ta, errEl, btnCancel, btnAdd, toast };
  }

  const ui = build();
  const state = {
    modeOn: false,
    draft: null,          // { x, y, w, h, comment }
    drag: null,           // { x0, y0, x1, y1 }
    sending: false,
    reqId: null,
    timer: 0,
    toastTimer: 0,
  };

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  // Wait for a paint, but never hang when the window is occluded/backgrounded (rAF can be paused there).
  const raf2 = () => new Promise((r) => {
    let done = false;
    const finish = () => { if (done) return; done = true; r(); };
    requestAnimationFrame(() => requestAnimationFrame(finish));
    setTimeout(finish, 130);
  });

  // Capture the selection straight from a visible <video> element (video viewers such as Miora).
  // Drawing the frame in-page is instant and works even when the window is occluded/minimized,
  // where a top-level CDP screenshot can stall for tens of seconds. Returns PNG base64 or null.
  function captureVideoSelection(d) {
    try {
      const vids = Array.from(document.querySelectorAll('video'));
      for (const v of vids) {
        const vbW = v.videoWidth || 0, vbH = v.videoHeight || 0;
        if (!vbW || !vbH || v.readyState < 2) continue;
        const r = v.getBoundingClientRect();
        if (r.width < 40 || r.height < 40) continue;
        const cs = getComputedStyle(v);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
        const fit = cs.objectFit || 'contain';
        let cl, ct, cw, ch;
        if (fit === 'fill') {
          cl = r.left; ct = r.top; cw = r.width; ch = r.height;
        } else if (fit === 'cover') {
          const s = Math.max(r.width / vbW, r.height / vbH);
          cw = vbW * s; ch = vbH * s;
          cl = r.left + (r.width - cw) / 2; ct = r.top + (r.height - ch) / 2;
        } else if (fit === 'none') {
          cw = vbW; ch = vbH;
          cl = r.left + (r.width - cw) / 2; ct = r.top + (r.height - ch) / 2;
        } else { // contain / scale-down
          const s = Math.min(r.width / vbW, r.height / vbH);
          cw = vbW * s; ch = vbH * s;
          cl = r.left + (r.width - cw) / 2; ct = r.top + (r.height - ch) / 2;
        }
        if (cw < 40 || ch < 40) continue;
        // The whole selection must sit on the rendered video frame (else let the host screenshot do it).
        if (d.x < cl - 1 || d.y < ct - 1 || d.x + d.w > cl + cw + 1 || d.y + d.h > ct + ch + 1) continue;
        const sx = clamp((d.x - cl) / cw * vbW, 0, vbW - 1);
        const sy = clamp((d.y - ct) / ch * vbH, 0, vbH - 1);
        const sw = clamp(d.w / cw * vbW, 1, vbW - sx);
        const sh = clamp(d.h / ch * vbH, 1, vbH - sy);
        let scale = clamp(Math.min(vbW / cw, vbH / ch), 1, 2);
        let ow = Math.max(1, Math.round(d.w * scale));
        let oh = Math.max(1, Math.round(d.h * scale));
        const longest = Math.max(ow, oh);
        if (longest > 1600) { const k = 1600 / longest; ow = Math.max(1, Math.round(ow * k)); oh = Math.max(1, Math.round(oh * k)); }
        const cv = document.createElement('canvas');
        cv.width = ow; cv.height = oh;
        const ctx = cv.getContext('2d');
        if (!ctx) continue;
        ctx.drawImage(v, sx, sy, sw, sh, 0, 0, ow, oh);
        const out = cv.toDataURL('image/png');
        const comma = out.indexOf(',');
        if (comma > 0 && out.length - comma > 200) return { b64: out.slice(comma + 1), w: ow, h: oh };
      }
    } catch (e) {}
    return null;
  }

  function showToast(text, ms) {
    ui.toast.textContent = text;
    ui.toast.style.display = 'block';
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => { ui.toast.style.display = 'none'; }, ms || 2600);
  }
  function hideErr() { ui.errEl.style.display = 'none'; ui.errEl.textContent = ''; }
  function showErr(text) {
    ui.errEl.textContent = text;
    ui.errEl.style.display = 'block';
    positionPop();
  }

  function positionPop() {
    if (!state.draft) return;
    const vw = window.innerWidth, vh = window.innerHeight;
    const d = state.draft;
    const pw = ui.pop.offsetWidth || Math.min(300, vw - 16);
    const ph = ui.pop.offsetHeight || 150;
    let left = clamp(d.x, 8, Math.max(8, vw - 8 - pw));
    let top;
    if (d.y + d.h + 8 + ph <= vh - 8) top = d.y + d.h + 8;
    else if (d.y - 8 - ph >= 8) top = d.y - 8 - ph;
    else top = clamp(d.y + d.h + 8, 8, Math.max(8, vh - 8 - ph));
    ui.pop.style.left = Math.round(left) + 'px';
    ui.pop.style.top = Math.round(top) + 'px';
  }

  function paintSel(r) {
    ui.sel.style.display = 'block';
    ui.sel.style.left = Math.round(r.x) + 'px';
    ui.sel.style.top = Math.round(r.y) + 'px';
    ui.sel.style.width = Math.max(0, Math.round(r.w)) + 'px';
    ui.sel.style.height = Math.max(0, Math.round(r.h)) + 'px';
  }
  function clearSel() { ui.sel.style.display = 'none'; }

  function cancelDraft(notify) {
    if (state.sending) return;
    state.draft = null;
    clearSel();
    ui.pop.style.display = 'none';
    hideErr();
    if (state.modeOn) ui.hintbar.style.display = 'block';
    if (notify) showToast(notify, 2400);
  }

  function setMode(on) {
    state.modeOn = !!on;
    ui.sw.classList.toggle('on', state.modeOn);
    ui.sw.setAttribute('aria-checked', state.modeOn ? 'true' : 'false');
    if (state.modeOn) {
      ui.overlay.style.display = 'block';
      ui.hintbar.style.display = state.draft ? 'none' : 'block';
    } else {
      cancelDraft();
      ui.overlay.style.display = 'none';
      ui.hintbar.style.display = 'none';
    }
    sendToHost({ type: 'log', msg: 'mode ' + (state.modeOn ? 'on' : 'off') });
  }

  function openDraft(x, y, w, h) {
    state.draft = { x, y, w, h, comment: '' };
    ui.ta.value = '';
    hideErr();
    ui.btnAdd.disabled = false;
    ui.btnAdd.textContent = '添加到对话框';
    ui.pop.style.display = 'block';
    ui.hintbar.style.display = 'none';
    paintSel(state.draft);
    positionPop();
    setTimeout(() => { try { ui.ta.focus(); } catch (e) {} }, 0);
  }

  function submitDraft() {
    if (!state.draft || state.sending) return;
    const comment = state.draft.comment.trim();
    if (!comment) {
      showErr('请先填写修改意见');
      try { ui.ta.focus(); } catch (e) {}
      return;
    }
    state.sending = true;
    state.reqId = 'r' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
    hideErr();
    ui.btnAdd.disabled = true;
    ui.btnAdd.textContent = '添加中…';
    const payload = {
      type: 'submit',
      reqId: state.reqId,
      rect: { x: state.draft.x, y: state.draft.y, w: state.draft.w, h: state.draft.h },
      viewW: window.innerWidth,
      viewH: window.innerHeight,
      dpr: window.devicePixelRatio || 1,
      comment,
      title: document.title || '',
      url: location.href,
    };
    // Video previews: grab the frame from the <video> element itself. Falls back to the
    // host's CDP screenshot when the selection is not fully inside a video frame.
    const vf = captureVideoSelection(state.draft);
    if (vf && vf.b64) payload.image = vf.b64;
    // Hide all our UI so the screenshot captures only the page content.
    ui.hostEl.style.visibility = 'hidden';
    clearTimeout(state.timer);
    state.timer = setTimeout(() => {
      if (!state.sending || state.reqId !== payload.reqId) return;
      finishSubmit({ reqId: payload.reqId, ok: false, error: '添加超时，请重试' });
    }, 30000);
    raf2().then(() => sendToHost(payload));
  }

  function finishSubmit(res) {
    if (!res || res.reqId !== state.reqId) return;
    clearTimeout(state.timer);
    state.sending = false;
    ui.hostEl.style.visibility = 'visible';
    ui.btnAdd.disabled = false;
    ui.btnAdd.textContent = '添加到对话框';
    if (res.ok) {
      state.draft = null;
      clearSel();
      ui.pop.style.display = 'none';
      hideErr();
      if (state.modeOn) ui.hintbar.style.display = 'block';
      showToast(res.message || ('已添加到对话框（第 ' + res.n + ' 条），请确认后发送'), 2800);
    } else {
      if (state.draft) {
        // bring back the popover (it was left in sending state)
        positionPop();
      }
      showErr(res.error || '添加失败，请重试');
    }
  }
  window.__WBFF_ON_DONE__ = finishSubmit;

  // ---- toggle ----
  ui.sw.addEventListener('click', (e) => { e.stopPropagation(); setMode(!state.modeOn); });

  // ---- selection drag ----
  ui.overlay.addEventListener('pointerdown', (e) => {
    if (!state.modeOn || state.sending) return;
    if (e.button !== 0) return;
    if (e.composedPath().includes(ui.pop)) return;
    // ignore drags on inner textarea etc.
    e.preventDefault();
    cancelDraft();
    state.drag = { x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY, id: e.pointerId };
    try { ui.overlay.setPointerCapture(e.pointerId); } catch (err) {}
    paintSel(normDrag(state.drag));
  });
  ui.overlay.addEventListener('pointermove', (e) => {
    if (!state.drag || state.sending) return;
    state.drag.x1 = e.clientX; state.drag.y1 = e.clientY;
    paintSel(normDrag(state.drag));
  });
  function endDrag(e) {
    if (!state.drag) return;
    const d = state.drag;
    if (e && typeof e.clientX === 'number') { d.x1 = e.clientX; d.y1 = e.clientY; }
    state.drag = null;
    try { ui.overlay.releasePointerCapture(d.id); } catch (err) {}
    const r = normDrag(d);
    if (r.w < 8 || r.h < 8) { clearSel(); return; }
    openDraft(r.x, r.y, r.w, r.h);
  }
  ui.overlay.addEventListener('pointerup', endDrag);
  ui.overlay.addEventListener('pointercancel', () => {
    if (state.drag) { state.drag = null; clearSel(); }
  });
  function normDrag(d) {
    const vw = window.innerWidth, vh = window.innerHeight;
    const x1 = clamp(d.x0, 0, vw), x2 = clamp(d.x1, 0, vw);
    const y1 = clamp(d.y0, 0, vh), y2 = clamp(d.y1, 0, vh);
    return { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
  }

  // ---- popover controls ----
  ui.ta.addEventListener('input', () => {
    if (state.draft) state.draft.comment = ui.ta.value;
    if (ui.errEl.style.display === 'block' && ui.ta.value.trim()) hideErr();
  });
  ui.ta.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.isComposing) return;
    if (e.key === 'Escape') { e.preventDefault(); cancelDraft(); return; }
    if (e.key === 'Enter') {
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); submitDraft(); return; }
      if (!e.shiftKey) { e.preventDefault(); submitDraft(); }
    }
  });
  ui.btnCancel.addEventListener('click', (e) => { e.stopPropagation(); cancelDraft(); });
  ui.btnAdd.addEventListener('click', (e) => { e.stopPropagation(); submitDraft(); });

  // ---- window keyboard: Escape + scroll keys ----
  window.addEventListener('keydown', (e) => {
    if (!state.modeOn) return;
    const inPop = e.composedPath && e.composedPath().includes(ui.pop);
    if (e.key === 'Escape') {
      if (state.draft && !state.sending) { e.preventDefault(); cancelDraft(); }
      return;
    }
    if (inPop || state.draft || state.sending) return; // typing in textarea: let the textarea handle keys
    const code = e.code || '';
    const key = e.key || '';
    const scrollKeys = ['PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End', ' ', 'Spacebar'];
    if (scrollKeys.indexOf(key) < 0 && scrollKeys.indexOf(code) < 0) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const sc = mainScroller();
    if (!sc) return;
    const page = Math.max(120, Math.round((sc === document.scrollingElement ? window.innerHeight : sc.clientHeight) * 0.88));
    if (key === 'PageDown' || (key === ' ' && !e.shiftKey)) sc.scrollBy(0, page);
    else if (key === 'PageUp' || (key === ' ' && e.shiftKey)) sc.scrollBy(0, -page);
    else if (key === 'ArrowDown') sc.scrollBy(0, 48);
    else if (key === 'ArrowUp') sc.scrollBy(0, -48);
    else if (key === 'ArrowLeft') sc.scrollBy(-48, 0);
    else if (key === 'ArrowRight') sc.scrollBy(48, 0);
    else if (key === 'Home') sc.scrollTo(sc.scrollLeft, 0);
    else if (key === 'End') sc.scrollTo(sc.scrollLeft, sc.scrollHeight);
    else return;
    e.preventDefault();
  }, true);

  // ---- wheel forwarding (scroll the page under the overlay) ----
  window.addEventListener('wheel', (e) => {
    if (!state.modeOn) return;
    if (e.composedPath && e.composedPath().includes(ui.pop)) return; // let textarea scroll natively
    if (e.ctrlKey) return; // browser zoom
    let dy = e.deltaY, dx = e.deltaX;
    const unit = e.deltaMode === 1 ? 32 : (e.deltaMode === 2 ? (window.innerHeight || 600) : 1);
    dy *= unit; dx *= unit;
    if (!dy && !dx) return;
    const sc = scrollableAt(e.clientX, e.clientY, dx, dy) || mainScroller();
    if (!sc) return;
    e.preventDefault();
    if (sc === document.scrollingElement) window.scrollBy(dx, dy);
    else { try { sc.scrollBy(dx, dy); } catch (err) { sc.scrollTop += dy; sc.scrollLeft += dx; } }
  }, { capture: true, passive: false });

  function isVertScrollable(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el === document.documentElement || el === document.body) return false;
    const cs = getComputedStyle(el);
    const oy = cs.overflowY;
    return (oy === 'auto' || oy === 'scroll' || oy === 'overlay') && el.scrollHeight > el.clientHeight + 2;
  }
  function isHorizScrollable(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el === document.documentElement || el === document.body) return false;
    const cs = getComputedStyle(el);
    const ox = cs.overflowX;
    return (ox === 'auto' || ox === 'scroll' || ox === 'overlay') && el.scrollWidth > el.clientWidth + 2;
  }
  function scrollableAt(x, y, dx, dy) {
    let list = [];
    try { list = document.elementsFromPoint(x, y) || []; } catch (e) {}
    const seen = new Set();
    for (const start of list) {
      if (!start || start === document.documentElement || start === document.body) continue;
      if (start.id === '__wbff_host__') continue;
      let el = start;
      while (el && el !== document.documentElement && el !== document.body) {
        if (!seen.has(el)) {
          seen.add(el);
          if (dy && isVertScrollable(el)) {
            const atTop = el.scrollTop <= 0, atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
            if (!((dy < 0 && atTop) || (dy > 0 && atBottom))) return el;
          }
          if (!dy && dx && isHorizScrollable(el)) {
            const atLeft = el.scrollLeft <= 0, atRight = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1;
            if (!((dx < 0 && atLeft) || (dx > 0 && atRight))) return el;
          }
        }
        // pierce shadow boundaries upward
        const root = el.getRootNode && el.getRootNode();
        if (root && root.host) el = root.host; else el = el.parentElement;
      }
    }
    return null;
  }
  let cachedScroller = null;
  function mainScroller() {
    const se = document.scrollingElement || document.documentElement;
    if (se && se.scrollHeight > (window.innerHeight || 0) + 2) return se;
    // largest visible scrollable element
    let best = null, bestArea = 0;
    const all = document.querySelectorAll('*');
    for (let i = 0; i < all.length; i++) {
      const el = all[i];
      if (el.id === '__wbff_host__') continue;
      if (!isVertScrollable(el) && !isHorizScrollable(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 40 || r.height < 40) continue;
      const area = Math.min(r.width, window.innerWidth) * Math.min(r.height, window.innerHeight);
      if (area > bestArea) { bestArea = area; best = el; }
    }
    cachedScroller = best;
    return best;
  }

  // ---- cancel a draft if the viewport scrolls or resizes (selection would go stale) ----
  function onViewportChange() {
    if (state.modeOn && state.draft && !state.sending) cancelDraft('画面已滚动，选区已取消，请重新框选');
  }
  window.addEventListener('scroll', onViewportChange, true);
  window.addEventListener('resize', () => {
    if (state.modeOn && state.draft && !state.sending) cancelDraft();
  });
  // clicking on the underlying page in mode-off should not be blocked (overlay is hidden)

  sendToHost({ type: 'ready', targetId: boot.targetId || '', kind: boot.kind || 'page', viewW: window.innerWidth, viewH: window.innerHeight, dpr: window.devicePixelRatio || 1, title: document.title || '', href: location.href });
  return 'ok';
})();
