// Loaded by pc.html. Does nothing unless the desktop was opened through Student join.
(function () {
  const raw = localStorage.getItem('awipsStudent');
  if (!raw) return;
  const me = JSON.parse(raw);
  let after = 0;

  const banner = document.createElement('div');
  banner.style.cssText = 'position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:99999;background:#144b96;color:#fff;padding:4px 14px;font:13px Segoe UI,sans-serif;border-radius:0 0 6px 6px;display:none';
  document.body.appendChild(banner);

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
    // Scenario and file switching are not wired into the simulator yet, so students see a notice.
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

  async function poll() {
    try {
      const r = await fetch('api.php?action=poll', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({ code: me.code, student_id: me.id, after })
      });
      const d = await r.json();
      if (d.ended) { banner.textContent = 'Class has ended.'; banner.style.display = 'block'; localStorage.removeItem('awipsStudent'); return; }
      d.commands.forEach(c => { after = Math.max(after, c.id); handle(c); });
      lockScreen(!!d.locked);
    } catch (err) { /* network hiccup, try again next tick */ }
    setTimeout(poll, 3000);
  }
  poll();
})();
