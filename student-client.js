// Loaded by pc.html. Does nothing unless the desktop was opened through Student join.
(function () {
  const raw = localStorage.getItem('awipsStudent');
  if (!raw) return;
  const me = JSON.parse(raw);
  let after = 0;

  // ---- Connection state ----
  // "connected" is true only after a recent successful poll. Pictures are sent only while connected.
  let connected = false, lastOk = 0, failures = 0, ended = false;
  const POLL_OK_MS = 20000;               // a poll this recent counts as connected
  const isLive = () => connected && (Date.now() - lastOk) < POLL_OK_MS && navigator.onLine !== false;

  const banner = document.createElement('div');
  banner.style.cssText = 'position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:99999;background:#144b96;color:#fff;padding:4px 14px;font:13px Segoe UI,sans-serif;border-radius:0 0 6px 6px;display:none';
  document.body.appendChild(banner);

  const note = document.createElement('div');
  note.style.cssText = 'position:fixed;left:8px;bottom:46px;z-index:9000;font:11px Segoe UI,sans-serif;color:#fff;background:#0b1a33cc;padding:3px 7px;border-radius:3px';
  document.body.appendChild(note);
  let watching = false;
  function setNote() {
    if (!connected) note.textContent = 'Offline: reconnecting to your instructor…';
    else note.textContent = watching ? 'Your instructor is watching this simulator window' : 'Live view: your instructor can see this simulator window when watching';
    note.style.background = connected ? '#0b1a33cc' : '#8a1c1cdd';
  }
  setNote();

  function lockScreen(on) {
    let o = document.getElementById('classLock');
    if (on && !o) {
      o = document.createElement('div');
      o.id = 'classLock';
      o.style.cssText = 'position:fixed;inset:0;z-index:99998;background:#0008;display:flex;align-items:center;justify-content:center;color:#fff;font:20px Segoe UI,sans-serif';
      o.textContent = 'Your instructor has locked your screen.';
      document.body.appendChild(o);
    } else if (!on && o) o.remove();
  }

  function handle(c) {
    if (c.type === 'message') { banner.textContent = 'Instructor: ' + c.payload; banner.style.display = 'block'; }
    if (c.type === 'lock') lockScreen(true);
    if (c.type === 'unlock') lockScreen(false);
    if (c.type === 'timer') startTimer(parseInt(c.payload, 10) || 0);
    if (c.type === 'open_app' && typeof APP === 'object' && APP[c.payload] && typeof openApp === 'function') openApp(c.payload);
    if (c.type === 'close_all' && typeof W === 'object') Object.keys(W).forEach(id => closeWin(id));
    if (c.type === 'restart') { banner.textContent = 'Your instructor is restarting the simulation.'; banner.style.display = 'block'; setTimeout(() => location.reload(), 3000); }
    if (c.type === 'screen') sendSnapshot(true);
    if (c.type === 'load_scenario') {
      const id = window.NWS_findScenario && NWS_findScenario(c.payload);
      banner.style.display = 'block';
      if (id) {
        banner.textContent = 'Instructor is loading "' + c.payload + '". Your desktop restarts in 5 seconds.';
        setTimeout(() => NWS_loadScenario(id), 5000);
      } else banner.textContent = 'Instructor set up scenario: ' + c.payload;
    }
    if (c.type === 'open_file') { banner.textContent = 'Instructor asks you to open: ' + c.payload; banner.style.display = 'block'; }
  }

  let timerEnd = 0, timerIv = null;
  function startTimer(minutes) {
    clearInterval(timerIv);
    if (minutes <= 0) { timerEnd = 0; banner.style.display = 'none'; return; }
    timerEnd = Date.now() + minutes * 60000;
    const tick = () => {
      const left = Math.max(0, Math.round((timerEnd - Date.now()) / 1000));
      banner.textContent = 'Class timer: ' + Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
      banner.style.display = 'block';
      if (left <= 0) { clearInterval(timerIv); banner.textContent = 'Time is up.'; }
    };
    tick();
    timerIv = setInterval(tick, 1000);
  }

  // ---- Poll: the heartbeat. Backs off when the connection fails. ----
  async function poll() {
    if (ended) return;
    let wait = 4000;
    try {
      const r = await fetch('api.php?action=poll', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: me.code, student_id: me.id, after }),
        cache: 'no-store'
      });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = await r.json();
      if (d.ended) { ended = true; banner.textContent = 'Class has ended.'; banner.style.display = 'block'; localStorage.removeItem('awipsStudent'); return; }
      lastOk = Date.now();
      failures = 0;
      if (!connected) { connected = true; setNote(); sendSnapshot(true); }
      d.commands.forEach(c => { after = Math.max(after, c.id); handle(c); });
      lockScreen(!!d.locked);
      if (watching !== !!d.watch) {
        watching = !!d.watch;
        setNote();
        if (watching) sendSnapshot(true);
      }
    } catch (err) {
      failures++;
      // One missed poll is not offline. Three in a row is.
      if (failures >= 3 && connected) { connected = false; setNote(); }
      wait = Math.min(30000, 4000 * Math.pow(2, Math.max(0, failures - 1)));
    }
    setTimeout(poll, wait);
  }

  // ---- Live view: send a small picture only while connected and visible ----
  let snapBusy = false, snapTimer = null;
  async function sendSnapshot(force) {
    clearTimeout(snapTimer);
    snapTimer = setTimeout(() => sendSnapshot(false), watching ? 5000 : 15000);
    if (snapBusy || !isLive() || document.hidden) return;   // offline or hidden: send nothing
    if (!force && !isLive()) return;
    snapBusy = true;
    try {
      if (typeof html2canvas === 'function' && document.getElementById('desk')) {
        const canvas = await html2canvas(document.getElementById('desk'), { scale: 0.4, useCORS: true, logging: false });
        const img = canvas.toDataURL('image/jpeg', 0.4);
        let score = null, grade = null, history = '[]';
        try {
          const h = JSON.parse(localStorage.getItem('nwsScores') || '[]');
          if (h[0]) { score = h[0].score; grade = h[0].grade; }
          history = JSON.stringify(h.slice(0, 10).map(x => ({ when: x.when, score: x.score, grade: x.grade })));
        } catch (e) { /* no scores yet */ }
        const info = window.NWS_currentScenario ? NWS_currentScenario() : '';
        const r = await fetch('api.php?action=snap_put', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: me.code, student_id: me.id, img, score, info, grade, history }),
          cache: 'no-store'
        });
        if (r.status === 409) connected = false;   // server says we are offline: stop sending
      }
    } catch (err) { /* try again on the next round */ }
    finally { snapBusy = false; }
  }

  // When the tab comes back into view, reconnect and send a picture right away.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { poll(); sendSnapshot(true); } });
  window.addEventListener('online', () => { poll(); });
  window.addEventListener('offline', () => { connected = false; setNote(); });

  poll();
  snapTimer = setTimeout(() => sendSnapshot(false), 5000);

  // ---- Live state: the simulator's own data (windows, radar, storms, mouse). No pictures. ----
  // Sent every 2 seconds while connected. Each update replaces the last one on the server.
  let mouse = null, awayCount = 0, leftNow = false, stateBusy = false, stateTimer = null;

  // Mouse position as a fraction of the simulator desk (0 to 1), or null when outside it.
  document.addEventListener('mousemove', e => {
    const d = document.getElementById('desk');
    if (!d) return;
    const r = d.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    mouse = inside ? { x: +((e.clientX - r.left) / r.width).toFixed(3), y: +((e.clientY - r.top) / r.height).toFixed(3) } : null;
  }, { passive: true });

  // Count each time the student leaves the simulator (tab hidden or focus moves to another program).
  function markAway() { if (!leftNow) { leftNow = true; awayCount++; } }
  function markBack() { leftNow = false; }
  document.addEventListener('visibilitychange', () => (document.hidden ? markAway() : markBack()));
  window.addEventListener('blur', markAway);
  window.addEventListener('focus', markBack);

  function buildState() {
    const out = {
      t: Date.now(), away: awayCount, tab: null, mouse: mouse,
      windows: [], radar: null, storms: [], warnings: 0
    };
    if (typeof S === 'object' && S) out.tab = S.active || null;
    if (typeof W === 'object') {
      Object.keys(W).forEach(id => {
        const el = W[id] && W[id].el;
        if (!el) return;
        out.windows.push({
          id, title: (typeof APP === 'object' && APP[id] && APP[id].t) || id,
          x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight,
          z: +el.style.zIndex || 0, min: el.classList.contains('hid')
        });
      });
    }
    if (typeof S === 'object' && S && typeof RADAR === 'object') {
      const f = S.frames && S.frames[S.fi];
      out.radar = {
        site: RADAR.id, lat: RADAR.lat, lng: RADAR.lng, dom: DOM, label: f ? f.label : '', frame: (S.fi || 0) + 1,
        frames: S.frames ? S.frames.length : 0, product: S.product, play: !!S.play, opacity: S.op
      };
      out.warnings = S.warnings ? S.warnings.length : 0;
    }
    if (typeof STORMS !== 'undefined' && typeof stormPos === 'function' && typeof stormEnv === 'function') {
      // Positions and strength only. The hidden storm type is not sent.
      out.storms = STORMS.map((s, i) => {
        const p = stormPos(s, S.m);
        const env = stormEnv(s, i, S.m);
        // Rotation tag follows what the radar draws (couplet), so it reveals nothing extra.
        const rot = s.type === 'TOR' || (typeof hookAmt === 'function' && hookAmt(s, S.m) > 0.05);
        return {
          id: s.id, name: s.name, lat: +p.lat.toFixed(4), lng: +p.lng.toFixed(4),
          env: +env.toFixed(2), dbz: Math.round(s.peak * (0.45 + 0.55 * env)), rot: !!rot,
          mv: [s.vlat, s.vlng]
        };
      });
    }
    const desk = document.getElementById('desk');
    out.desk = desk ? { w: desk.offsetWidth, h: desk.offsetHeight } : null;
    return out;
  }

  async function sendState() {
    clearTimeout(stateTimer);
    stateTimer = setTimeout(sendState, 2000);
    if (stateBusy || !isLive()) return;
    stateBusy = true;
    try {
      const r = await fetch('api.php?action=state_put', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store',
        body: JSON.stringify({ code: me.code, student_id: me.id, state: buildState() })
      });
      if (r.status === 409) connected = false;   // server says we are offline
    } catch (err) { /* skip this update */ }
    finally { stateBusy = false; }
  }
  stateTimer = setTimeout(sendState, 3000);

})();
