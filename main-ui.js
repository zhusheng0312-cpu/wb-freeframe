/* WorkBuddy FreeFrame - main-renderer overlay (for artifacts rendered INSIDE the main window).
 * Video previews (and other main-DOM media) are React-rendered <video> elements in
 * .detail-main__preview-slot--active .mediaPreviewContent, with no separate CDP target.
 * host.mjs injects this file into the WorkBuddy main renderer. The overlay is docked to the
 * active preview pane only, so the chat panel / composer stay fully usable.
 * The screenshot is taken by the host from the MAIN target using the selection rect in
 * main-page viewport coordinates.
 */
(() => {
  'use strict';
  if (window.__WBFF_MAIN_UI__) return 'already';
  window.__WBFF_MAIN_UI__ = true;

  const boot = window.__WBFF_BOOT__ || { targetId: '', kind: 'main', version: 1 };
  const sendToHost = (msg) => {
    try {
      if (typeof window.__wbffSend === 'function') window.__wbffSend(JSON.stringify(msg));
      else console.warn('[wbff] host binding missing', msg && msg.type);
    } catch (e) { /* ignore */ }
  };

  const CSS = `
    :host { all: initial; pointer-events: none; }
    * { box-sizing: border-box; font-family: "Microsoft YaHei UI", "Microsoft YaHei", system-ui, -apple-system, "Segoe UI", sans-serif; }
    .pill { position: absolute; top: 8px; right: 10px; z-index: 50; height: 30px; padding: 0 6px 0 9px;
            display: flex; align-items: center; gap: 6px; background: rgba(255,255,255,.96); color: #111827;
            border: 1px solid #d1d5db; border-radius: 8px; box-shadow: 0 2px 10px rgba(15,23,42,.16);
            font-size: 12.5px; line-height: 1; user-select: none; white-space: nowrap; pointer-events: auto; }
    .pill .ic { font-size: 13px; opacity: .75; }
    .pill .lab { font-weight: 500; }
    .switch { position: relative; width: 30px; height: 16px; border-radius: 999px; border: 0; padding: 0; margin: 0;
              background: #d1d5db; cursor: pointer; transition: background .15s; flex: none; }
    .switch .knob { position: absolute; top: 2px; left: 2px; width: 12px; height: 12px; border-radius: 50%;
                    background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.25); transition: transform .15s; }
    .switch.on { background: #2563eb; }
    .switch.on .knob { transform: translateX(14px); }
    .overlay { position: absolute; inset: 0; z-index: 10; display: none; cursor: crosshair; background: transparent; pointer-events: auto; }
    .sel { position: absolute; left: 0; top: 0; width: 0; height: 0; border: 1.5px dashed #2563eb;
           background: rgba(37, 99, 235, .08); display: none; pointer-events: none; }
    .pop { position: absolute; z-index: 20; width: 300px; max-width: calc(100% - 16px); background: #fff; color: #111827;
           border: 1px solid #d1d5db; border-radius: 10px; box-shadow: 0 8px 28px rgba(15,23,42,.28);
           padding: 8px; display: none; pointer-events: auto; }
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
    .hintbar { position: absolute; top: 44px; left: 50%; transform: translateX(-50%); z-index: 15; max-width: calc(100% - 24px);
               background: rgba(17,24,39,.88); color: #fff; font-size: 12px; line-height: 1.4; padding: 5px 12px; border-radius: 6px;
               pointer-events: none; display: none; text-align: center; }
    .toast { position: absolute; top: 84px; left: 50%; transform: translateX(-50%); z-index: 60; max-width: calc(100% - 24px);
             background: rgba(17,24,39,.92); color: #fff; font-size: 12px; line-height: 1.45; padding: 6px 14px; border-radius: 6px;
             pointer-events: none; display: none; text-align: center; }
  `;

  function build() {
    const hostEl = document.createElement('div');
    hostEl.id = '__wbff_main_host__';
    hostEl.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;z-index:2147483646;pointer-events:none;display:none;';
    hostEl.setAttribute('data-wbff', 'main-ui');
    const shadow = hostEl.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = CSS;
    shadow.appendChild(style);

    const pill = document.createElement('div');
    pill.className = 'pill';
    pill.innerHTML = '<span class="ic">◫</span><span class="lab">自由框选模式</span>';
    const sw = document.createElement('button');
    sw.className = 'switch';
    sw.type = 'button';
    sw.setAttribute('role', 'switch');
    sw.setAttribute('aria-checked', 'false');
    sw.title = '自由框选模式（视频/媒体预览）';
    sw.innerHTML = '<span class="knob"></span>';
    pill.appendChild(sw);
    shadow.appendChild(pill);

    const hintbar = document.createElement('div');
    hintbar.className = 'hintbar';
    hintbar.textContent = '在视频/预览画面上拖动框选要修改的部分，松开鼠标后填写修改意见；确认后汇总到对话框，不会直接发送';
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
    active: false,
    modeOn: false,
    draft: null,
    drag: null,
    sending: false,
    reqId: null,
    timer: 0,
    toastTimer: 0,
    rect: { x: 0, y: 0, w: 0, h: 0 },
  };

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const raf2 = () => new Promise((r) => {
    let done = false;
    const finish = () => { if (done) return; done = true; r(); };
    requestAnimationFrame(() => requestAnimationFrame(finish));
    setTimeout(finish, 130);
  });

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
    const rw = state.rect.w, rh = state.rect.h;
    const d = state.draft;
    const pw = ui.pop.offsetWidth || Math.min(300, rw - 16);
    const ph = ui.pop.offsetHeight || 150;
    let left = clamp(d.x, 8, Math.max(8, rw - 8 - pw));
    let top;
    if (d.y + d.h + 8 + ph <= rh - 8) top = d.y + d.h + 8;
    else if (d.y - 8 - ph >= 8) top = d.y - 8 - ph;
    else top = clamp(d.y + d.h + 8, 8, Math.max(8, rh - 8 - ph));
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
    if (on && !state.active) return;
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
    sendToHost({ type: 'log', msg: 'main mode ' + (state.modeOn ? 'on' : 'off') });
  }

  function hideAll() {
    if (state.sending) return;
    state.active = false;
    state.modeOn = false;
    state.draft = null;
    state.drag = null;
    ui.sw.classList.remove('on');
    ui.sw.setAttribute('aria-checked', 'false');
    clearSel();
    ui.pop.style.display = 'none';
    hideErr();
    ui.overlay.style.display = 'none';
    ui.hintbar.style.display = 'none';
    ui.hostEl.style.display = 'none';
  }

  /* ---- locate the active in-main media preview (video) ---- */
  function findTarget() {
    let roots = Array.from(document.querySelectorAll('.detail-main__preview-slot--active'));
    if (!roots.length) roots = Array.from(document.querySelectorAll('.detail-main__preview-slot'));
    if (!roots.length) roots = Array.from(document.querySelectorAll('.mediaPreviewContent'));
    let best = null, bestArea = 0, bestRect = null;
    const vw = window.innerWidth, vh = window.innerHeight;
    for (const root of roots) {
      const vids = root.querySelectorAll('video');
      for (const v of vids) {
        const cs = getComputedStyle(v);
        if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue;
        const r = v.getBoundingClientRect();
        if (r.width < 160 || r.height < 100) continue;
        if (r.bottom <= 0 || r.right <= 0 || r.top >= vh || r.left >= vw) continue;
        const area = r.width * r.height;
        if (area <= bestArea) continue;
        const cont = v.closest('.mediaPreviewContent') || v.closest('.artifact-body') || v.closest('.detail-main__preview-slot') || root;
        let cr = cont.getBoundingClientRect();
        let x = Math.max(0, cr.left), y = Math.max(0, cr.top);
        let w = Math.min(cr.right, vw) - x, h = Math.min(cr.bottom, vh) - y;
        if (!(w >= 160 && h >= 100)) {
          x = Math.max(0, r.left); y = Math.max(0, r.top);
          w = Math.min(r.right, vw) - x; h = Math.min(r.bottom, vh) - y;
        }
        if (!(w >= 160 && h >= 100)) continue;
        best = v; bestArea = area;
        bestRect = { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
      }
    }
    return best ? { video: best, rect: bestRect } : null;
  }

  function applyLayout() {
    const t = findTarget();
    if (!t) {
      if (state.active || state.modeOn) hideAll();
      else if (ui.hostEl.style.display !== 'none' && !state.sending) ui.hostEl.style.display = 'none';
      return;
    }
    const nr = t.rect;
    const or = state.rect;
    const changed = Math.abs(nr.x - or.x) > 1 || Math.abs(nr.y - or.y) > 1
      || Math.abs(nr.w - or.w) > 1 || Math.abs(nr.h - or.h) > 1;
    if (changed) {
      if (state.drag) { state.drag = null; clearSel(); }
      if (state.draft && !state.sending) cancelDraft('预览区域已变化，选区已取消，请重新框选');
      state.rect = nr;
      ui.hostEl.style.left = nr.x + 'px';
      ui.hostEl.style.top = nr.y + 'px';
      ui.hostEl.style.width = nr.w + 'px';
      ui.hostEl.style.height = nr.h + 'px';
      if (state.draft) positionPop();
    }
    if (!state.active) {
      state.active = true;
      ui.hostEl.style.display = 'block';
    } else if (ui.hostEl.style.display === 'none' && !state.sending) {
      ui.hostEl.style.display = 'block';
    }
  }

  /* ---- draft ---- */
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
      // MAIN-PAGE viewport coordinates (host captures the main target with this clip)
      rect: {
        x: Math.round(state.rect.x + state.draft.x),
        y: Math.round(state.rect.y + state.draft.y),
        w: Math.round(state.draft.w),
        h: Math.round(state.draft.h),
      },
      viewW: window.innerWidth,
      viewH: window.innerHeight,
      dpr: window.devicePixelRatio || 1,
      comment,
      title: document.title || '',
      url: location.href,
    };
    ui.hostEl.style.visibility = 'hidden';
    clearTimeout(state.timer);
    state.timer = setTimeout(() => {
      if (!state.sending || state.reqId !== payload.reqId) return;
      finishSubmit({ reqId: payload.reqId, ok: false, error: '添加超时，请重试' });
    }, 9000);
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
      if (state.draft) positionPop();
      showErr(res.error || '添加失败，请重试');
    }
  }
  window.__WBFF_ON_DONE__ = finishSubmit;
  window.__WBFF_MAIN_ON_DONE__ = finishSubmit;

  // ---- toggle ----
  ui.sw.addEventListener('click', (e) => { e.stopPropagation(); setMode(!state.modeOn); });

  // ---- selection drag (coordinates relative to the preview host) ----
  ui.overlay.addEventListener('pointerdown', (e) => {
    if (!state.modeOn || state.sending) return;
    if (e.button !== 0) return;
    if (e.composedPath().includes(ui.pop)) return;
    e.preventDefault();
    cancelDraft();
    const lx = clamp(e.clientX - state.rect.x, 0, state.rect.w);
    const ly = clamp(e.clientY - state.rect.y, 0, state.rect.h);
    state.drag = { x0: lx, y0: ly, x1: lx, y1: ly, id: e.pointerId };
    try { ui.overlay.setPointerCapture(e.pointerId); } catch (err) {}
    paintSel(normDrag(state.drag));
  });
  ui.overlay.addEventListener('pointermove', (e) => {
    if (!state.drag || state.sending) return;
    state.drag.x1 = clamp(e.clientX - state.rect.x, 0, state.rect.w);
    state.drag.y1 = clamp(e.clientY - state.rect.y, 0, state.rect.h);
    paintSel(normDrag(state.drag));
  });
  function endDrag(e) {
    if (!state.drag) return;
    const d = state.drag;
    if (e && typeof e.clientX === 'number') {
      d.x1 = clamp(e.clientX - state.rect.x, 0, state.rect.w);
      d.y1 = clamp(e.clientY - state.rect.y, 0, state.rect.h);
    }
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
    const rw = state.rect.w, rh = state.rect.h;
    const x1 = clamp(d.x0, 0, rw), x2 = clamp(d.x1, 0, rw);
    const y1 = clamp(d.y0, 0, rh), y2 = clamp(d.y1, 0, rh);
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

  window.addEventListener('keydown', (e) => {
    if (!state.modeOn) return;
    if (e.key === 'Escape') {
      if (state.draft && !state.sending) { e.preventDefault(); cancelDraft(); }
    }
  }, true);

  // ---- keep the overlay docked to the preview; cancel drafts when the layout moves ----
  let layoutTimer = 0;
  function scheduleLayout() {
    if (layoutTimer) return;
    layoutTimer = setTimeout(() => { layoutTimer = 0; try { applyLayout(); } catch (e) {} }, 160);
  }
  window.addEventListener('scroll', () => {
    if (state.modeOn && state.draft && !state.sending) cancelDraft('画面已滚动，选区已取消，请重新框选');
    scheduleLayout();
  }, true);
  window.addEventListener('resize', () => {
    if (state.modeOn && state.draft && !state.sending) cancelDraft();
    scheduleLayout();
  });
  try {
    new MutationObserver(scheduleLayout).observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) {}
  setInterval(() => { try { applyLayout(); } catch (e) {} }, 600);
  scheduleLayout();

  sendToHost({
    type: 'ready', targetId: boot.targetId || '', kind: 'main',
    viewW: window.innerWidth, viewH: window.innerHeight, dpr: window.devicePixelRatio || 1,
    title: document.title || '', href: location.href,
  });
  return 'ok';
})();
