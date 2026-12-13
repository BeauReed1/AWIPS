// Enhancements for the AWIPS II training desktop.
// Loaded after pc.html's main script. Everything lives in one IIFE so it cannot
// collide with names in pc.html. It wraps initRadar and registers two new apps.
(function () {

  // ============================================================
  // 1. RADAR TOOLS: Probe, Measure, Step Back, keyboard shortcuts
  // ============================================================

  const RX = { mode: null, pts: [], lay: null, btns: {}, pxCache: new WeakMap() };

  const toRad = d => d * Math.PI / 180;
  const haversineKm = (a, b, c, d) => {
    const dLat = toRad(c - a), dLon = toRad(d - b);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a)) * Math.cos(toRad(c)) * Math.sin(dLon / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(h));
  };
  // Initial great-circle bearing from point 1 to point 2, in degrees clockwise from north.
  const bearingDeg = (a, b, c, d) => {
    const y = Math.sin(toRad(d - b)) * Math.cos(toRad(c));
    const x = Math.cos(toRad(a)) * Math.sin(toRad(c)) - Math.sin(toRad(a)) * Math.cos(toRad(c)) * Math.cos(toRad(d - b));
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  };
  // Byte offset of the radar grid cell under a lat/lng, or -1 if outside the domain.
  const cellOffset = (lat, lng) => {
    const dLon = (DOM.E - DOM.W) / NX, dLat = (DOM.N - DOM.S) / NY;
    const i = Math.floor((lng - DOM.W) / dLon), j = Math.floor((DOM.N - lat) / dLat);
    return (i < 0 || j < 0 || i >= NX || j >= NY) ? -1 : (j * NX + i) * 4;
  };

  // Decode a frame's PNG rasters back into pixel arrays (cached per frame).
  const decodePng = url => new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => {
      const c = document.createElement('canvas');
      c.width = NX; c.height = NY;
      const x = c.getContext('2d');
      x.drawImage(im, 0, 0);
      res(x.getImageData(0, 0, NX, NY).data);
    };
    im.onerror = () => rej(new Error('frame image failed to decode'));
    im.src = url;
  });
  const framePixels = f => {
    if (!RX.pxCache.has(f)) {
      RX.pxCache.set(f, Promise.all([decodePng(f.refl), decodePng(f.vel)]).then(([r, v]) => ({ r, v })));
    }
    return RX.pxCache.get(f);
  };

  // Reflectivity: find the nearest color in the dBZ palette and report its bin.
  function dbzBin(data, o) {
    if (data[o + 3] < 100) return null;               // transparent = no echo (below 15 dBZ)
    let bi = -1, bd = Infinity;
    REFL_T.forEach(([t, c], k) => {
      const d = (c[0] - data[o]) ** 2 + (c[1] - data[o + 1]) ** 2 + (c[2] - data[o + 2]) ** 2;
      if (d < bd) { bd = d; bi = k; }
    });
    if (bd > 4000) return null;
    const lo = REFL_T[bi][0], next = REFL_T[bi + 1];
    return next ? `${lo}–${next[0] - 1} dBZ` : `${lo}+ dBZ`;
  }
  // Velocity: green = inbound (toward radar), red = outbound (away). Brightness encodes speed.
  function velReading(data, o) {
    if (data[o + 3] < 100) return null;
    const r = data[o], g = data[o + 1];
    if (g > r + 40) return { dir: 'inbound, toward radar', kt: Math.round(5 + 50 * Math.min(1, Math.max(0, (60 - r) / 60))) };
    if (r > g + 40) return { dir: 'outbound, away from radar', kt: Math.round(5 + 50 * Math.min(1, Math.max(0, (255 - r) / 135))) };
    return null;
  }

  function setMode(m) {
    RX.mode = RX.mode === m ? null : m;
    RX.pts = [];
    if (RX.lay) RX.lay.clearLayers();
    if (RX.btns.probe) RX.btns.probe.classList.toggle('g', RX.mode !== 'probe');
    if (RX.btns.measure) RX.btns.measure.classList.toggle('g', RX.mode !== 'measure');
    const c = M.main && M.main.getContainer();
    if (c) c.style.cursor = RX.mode ? 'crosshair' : '';
  }

  function stepFrame(delta) {
    if (!S.frames.length) return;
    S.play = false;
    S.fi = (S.fi + delta + S.frames.length) % S.frames.length;
    paintRadar();
    const b = PANEL.radar && PANEL.radar.querySelector('[data-pl]');
    if (b) b.textContent = '▶ Play';
  }
  function togglePlay() {
    S.play = !S.play;
    const b = PANEL.radar && PANEL.radar.querySelector('[data-pl]');
    if (b) b.textContent = S.play ? '⏸ Pause' : '▶ Play';
  }

  function probeAt(ll) {
    const f = curFrame();
    if (!f || !M.main) return;
    const km = haversineKm(RADAR.lat, RADAR.lng, ll.lat, ll.lng);
    const az = bearingDeg(RADAR.lat, RADAR.lng, ll.lat, ll.lng);
    // Approximate beam center height above the radar (0.5 deg lowest elevation, 4/3 Earth model).
    const hKm = km * Math.sin(toRad(0.5)) + km * km / (2 * 8494.67);
    const kft = (hKm / 0.0003048 / 1000).toFixed(1);
    const warned = S.warnings.filter(w => inPoly(ll.lat, ll.lng, w.coords))
      .map(w => `${w.qlcs ? 'TOR (QLCS)' : w.type} #${w.n}`);
    const popup = L.popup({ maxWidth: 300 }).setLatLng(ll).setContent('Reading radar…').openOn(M.main);
    const base = `<b>Probe · ${f.label}</b><br>
      ${ll.lat.toFixed(3)}, ${ll.lng.toFixed(3)} · near ${esc(nearestCity(ll.lat, ll.lng))}<br>
      Range ${km.toFixed(1)} km (${(km * 0.539957).toFixed(1)} nm) from ${RADAR.id}<br>
      Azimuth ${az.toFixed(0)}° · beam center ≈ ${kft} kft AGL`;
    const o = cellOffset(ll.lat, ll.lng);
    if (o < 0) { popup.setContent(base + '<br><i>Outside the simulated radar domain.</i>'); return; }
    framePixels(f).then(px => {
      const dbz = dbzBin(px.r, o);
      const vel = velReading(px.v, o);
      popup.setContent(base + `<hr style="margin:4px 0">
        Reflectivity: ${dbz ? esc(dbz) : 'no echo (under 15 dBZ)'}<br>
        Velocity: ${vel ? `${vel.kt} kt ${vel.dir}` : 'no Doppler return'}<br>
        Warned polygon: ${warned.length ? esc(warned.join(', ')) : 'none'}`);
    }).catch(() => popup.setContent(base + '<br><i>Could not read this frame.</i>'));
  }

  function onMapClick(e) {
    if (!RX.mode) return;
    if (RX.mode === 'probe') { probeAt(e.latlng); return; }
    // Measure: two clicks give distance and bearing. The third click starts a new pair.
    RX.pts.push(e.latlng);
    if (RX.pts.length > 2) { RX.pts = [e.latlng]; }
    RX.lay.clearLayers();
    RX.pts.forEach(p => L.circleMarker(p, { radius: 4, color: '#fff', fillColor: '#38b6ff', fillOpacity: 1, weight: 1 }).addTo(RX.lay));
    if (RX.pts.length === 2) {
      const [a, b] = RX.pts;
      const km = haversineKm(a.lat, a.lng, b.lat, b.lng);
      L.polyline([a, b], { color: '#38b6ff', weight: 3, dashArray: '6 4' }).addTo(RX.lay);
      L.popup().setLatLng(b)
        .setContent(`<b>Measure</b><br>${km.toFixed(1)} km · ${(km * 0.539957).toFixed(1)} nm<br>Bearing ${bearingDeg(a.lat, a.lng, b.lat, b.lng).toFixed(0)}°`)
        .openOn(M.main);
    }
  }

  // Add the new toolbar buttons and map handlers to a freshly built radar panel.
  function enhanceRadar(d) {
    RX.mode = null; RX.pts = [];
    const bar = d.querySelector('.bar');
    const st = bar.querySelector('[data-st]');
    st.insertAdjacentHTML('afterend',
      '<button class="b g" data-back title="Previous frame">⏮ Back</button>' +
      '<button class="b g" data-probe title="Click the map to read values (P)">🔍 Probe</button>' +
      '<button class="b g" data-measure title="Click two points for range and bearing (M)">📏 Measure</button>' +
      '<span class="tag" title="Keyboard shortcuts">←/→ frames · Space play · P probe · M measure · Esc exit</span>');
    RX.btns = { probe: bar.querySelector('[data-probe]'), measure: bar.querySelector('[data-measure]') };
    RX.lay = L.layerGroup().addTo(M.main);
    bar.querySelector('[data-back]').onclick = () => stepFrame(-1);
    RX.btns.probe.onclick = () => setMode('probe');
    RX.btns.measure.onclick = () => setMode('measure');
    M.main.on('click', onMapClick);
    setMode(null);
  }

  // Wrap the existing builder. Function declarations in pc.html are plain global bindings, so this works.
  const baseInitRadar = initRadar;
  initRadar = function (d) { baseInitRadar(d); enhanceRadar(d); };

  // Keyboard shortcuts only while the AWIPS window is focused and the Radar tab is showing.
  document.addEventListener('keydown', e => {
    if (!W.awips || !PANEL.radar || S.active !== 'radar') return;
    if (W.awips.el.classList.contains('blur')) return;
    const tag = e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); stepFrame(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); stepFrame(1); }
    else if (e.key === ' ' && tag !== 'BUTTON') { e.preventDefault(); togglePlay(); }
    else if (e.key === 'p' || e.key === 'P') setMode('probe');
    else if (e.key === 'm' || e.key === 'M') setMode('measure');
    else if (e.key === 'Escape' && RX.mode) setMode(RX.mode);
  });

  // ============================================================
  // 2. TRAINING QUIZ (questions drawn from the training guides)
  // ============================================================

  const QUIZ_BANK = [
    { q: 'A storm has 1.75 inch hail and wind damage but no rotation. Which product fits?',
      o: ['Tornado Warning', 'Severe Thunderstorm Warning', 'Special Weather Statement', 'No warning'], a: 1,
      why: 'Tornado warnings require rotation or a confirmed tornado. Wind and hail alone are SVR.' },
    { q: 'What does a tight green/red couplet on Storm Relative Motion indicate?',
      o: ['Hail core', 'Rotation', 'Rain-cooled outflow', 'Ground clutter'], a: 1,
      why: 'Inbound (green) next to outbound (red) with strong values is the rotation check.' },
    { q: 'Which radar feature is a curl on the rear flank of a storm?',
      o: ['Bow echo', 'Pulse cell', 'Hook echo', 'Anvil'], a: 2,
      why: 'A hook echo is a strong tornado signal. A bow echo is a strong wind signal.' },
    { q: 'What reflectivity do you first check for a storm that may be severe?',
      o: ['Above 20 dBZ', 'Above 40 dBZ', 'Above 70 dBZ', 'Any echo'], a: 1,
      why: 'Start with cells at 40 dBZ and higher. Cells above 55 dBZ with a growing core come first.' },
    { q: 'What wind speed or hail size meets the severe thunderstorm criteria?',
      o: ['40 mph or 0.50 in', '58 mph or 1.00 in', '70 mph or 2.00 in', '50 mph or 0.75 in'], a: 1,
      why: 'Severe means 58 mph or higher wind, or 1.00 inch or larger hail.' },
    { q: 'Is rotation on radar a confirmed tornado?',
      o: ['Yes, always', 'Only at night', 'No, build the case from several frames', 'Only with a hook'], a: 2,
      why: 'Radar rotation is not confirmed. Use several frames and ground truth.' },
    { q: 'Which basis fits a law enforcement report of a funnel cloud?',
      o: ['Doppler radar indicated', 'Law Enforcement Reported', 'Public reported', 'Broadcast media reported'], a: 1,
      why: 'Ground truth from law enforcement is stronger than radar alone.' },
    { q: 'What should a spotter report always include?',
      o: ['Only the hazard', 'Time, location, what is happening, movement, and name', 'Only a photo', 'The radar frame number'], a: 1,
      why: 'Time, location, what you see, direction and speed, and your name or call sign.' },
    { q: 'How many points does a WarnGen box need at minimum?',
      o: ['1', '2', '3', '5'], a: 2,
      why: 'Draw at least 3 points, and keep the storm center inside the box when you issue.' },
    { q: 'In this simulation, what happens if you issue a TOR on a wind-only storm?',
      o: ['Full points', 'Overstated, minus 5 points', 'Nothing', 'Minus 25 points'], a: 1,
      why: 'Wind-only storms get SVR. A TOR there is an over-warning and costs points.' }
  ];

  function buildQuiz(bd) {
    const bank = QUIZ_BANK.slice().sort(() => Math.random() - 0.5);
    let i = 0, score = 0;
    bd.innerHTML = `<div class="app" style="padding:12px;gap:10px;overflow:auto">
      <div class="bar" style="border:0;background:transparent;padding:0"><b style="color:#58a6ff" data-h></b>
      <span style="flex:1"></span><span class="tag" data-s></span></div>
      <div data-body style="display:flex;flex-direction:column;gap:8px;font-size:13px"></div></div>`;
    const h = bd.querySelector('[data-h]'), s = bd.querySelector('[data-s]'), body = bd.querySelector('[data-body]');

    const finish = () => {
      h.textContent = 'Round complete';
      body.innerHTML = `<div style="font-size:16px">You scored ${score} of ${bank.length}.</div>`;
      const again = document.createElement('button');
      again.className = 'b'; again.textContent = 'New round';
      again.onclick = () => { bd.innerHTML = ''; buildQuiz(bd); };
      body.appendChild(again);
      s.textContent = `Final ${score}/${bank.length}`;
    };

    const ask = () => {
      if (i >= bank.length) return finish();
      const item = bank[i];
      h.textContent = `Question ${i + 1} of ${bank.length}`;
      s.textContent = `Score ${score}`;
      body.innerHTML = '';
      const qEl = document.createElement('div');
      qEl.style.cssText = 'font-size:14px;line-height:1.5';
      qEl.textContent = item.q;
      body.appendChild(qEl);
      const fb = document.createElement('div');
      fb.style.cssText = 'min-height:40px;line-height:1.5';
      const next = document.createElement('button');
      next.className = 'b'; next.textContent = i + 1 < bank.length ? 'Next' : 'See results';
      next.style.display = 'none';
      let answered = false;
      item.o.forEach((opt, k) => {
        const b = document.createElement('button');
        b.className = 'b g'; b.textContent = opt;
        b.style.cssText = 'text-align:left;white-space:normal';
        b.onclick = () => {
          if (answered) return;
          answered = true;
          if (k === item.a) { score++; fb.innerHTML = '<b style="color:#7ee787">Correct.</b> '; }
          else fb.innerHTML = `<b style="color:#ff7b72">Not quite.</b> The answer is "${esc(item.o[item.a])}". `;
          fb.append(item.why);
          body.querySelectorAll('button.b.g').forEach((x, j) => { if (j === item.a) x.classList.remove('g'); });
          s.textContent = `Score ${score}`;
          next.style.display = '';
        };
        body.appendChild(b);
      });
      body.appendChild(fb);
      next.onclick = () => { i++; ask(); };
      body.appendChild(next);
    };
    ask();
  }

  // ============================================================
  // 3. OPS REFERENCE: unit converter and warning criteria
  // ============================================================

  const UNITS = {
    'mph': ['speed', 0.44704], 'kt': ['speed', 0.514444], 'km/h': ['speed', 0.277778], 'm/s': ['speed', 1],
    'in': ['length', 25.4], 'mm': ['length', 1], 'cm': ['length', 10], 'ft': ['length', 304.8], 'mi': ['length', 1609344], 'km': ['length', 1e6],
    'inHg': ['pressure', 33.8639], 'hPa': ['pressure', 1], 'mb': ['pressure', 1],
    'F': ['temp', null], 'C': ['temp', null]
  };
  function convert(v, from, to) {
    const A = UNITS[from], B = UNITS[to];
    if (!A || !B || A[0] !== B[0]) return null;
    if (A[0] === 'temp') return from === to ? v : from === 'F' ? (v - 32) * 5 / 9 : v * 9 / 5 + 32;
    return v * A[1] / B[1];
  }

  const HAIL = [
    ['Pea', 0.25], ['Marble', 0.50], ['Penny', 0.75], ['Nickel', 0.88], ['Quarter', 1.00], ['Half dollar', 1.25],
    ['Walnut', 1.50], ['Golf ball', 1.75], ['Hen egg', 2.00], ['Tennis ball', 2.50], ['Baseball', 2.75],
    ['Teacup', 3.00], ['Grapefruit', 4.00], ['Softball', 4.50]
  ];

  function buildRef(bd) {
    const opts = Object.keys(UNITS).map(u => `<option>${u}</option>`).join('');
    bd.innerHTML = `<div class="app" style="padding:12px;gap:12px;overflow:auto;font-size:13px">
      <b style="color:#58a6ff">Unit Converter</b>
      <div class="row" style="align-items:center;flex-wrap:wrap">
        <input type="text" data-v value="60" style="max-width:110px">
        <select data-from>${opts}</select><span>→</span><select data-to>${opts}</select>
        <span class="tag" data-res style="min-width:160px"></span></div>
      <b style="color:#58a6ff">Warning criteria (training)</b>
      <table><tbody>
        <tr><td><span class="sev hi">SVR</span></td><td>Wind 58 mph or higher, or hail 1.00 in or larger, or both. No rotation needed.</td></tr>
        <tr><td><span class="sev hi">TOR</span></td><td>Radar rotation couplet with hook or strong rotation, or a spotter-confirmed tornado.</td></tr>
        <tr><td><span class="sev md">QLCS</span></td><td>Tornado spawned by a line of storms, with rotation at the leading edge.</td></tr>
        <tr><td>Box</td><td>At least 3 points. Storm center inside at issuance. Keep it tight.</td></tr>
        <tr><td>Duration</td><td>Usually 30 to 60 minutes. Shorter for fast-moving cells.</td></tr>
      </tbody></table>
      <b style="color:#58a6ff">Hail size reference (inches)</b>
      <table><tbody>${HAIL.map(([n, s]) => `<tr><td>${n}</td><td><b>${s.toFixed(2)}</b></td></tr>`).join('')}</tbody></table>
    </div>`;
    const v = bd.querySelector('[data-v]'), from = bd.querySelector('[data-from]'), to = bd.querySelector('[data-to]');
    const res = bd.querySelector('[data-res]');
    from.value = 'mph'; to.value = 'kt';
    const run = () => {
      const n = parseFloat(v.value);
      if (isNaN(n)) { res.textContent = 'Enter a number'; return; }
      const out = convert(n, from.value, to.value);
      res.textContent = out === null ? 'Different categories' : `${+out.toFixed(3)} ${to.value}`;
    };
    [v, from, to].forEach(el => { el.oninput = run; el.onchange = run; });
    run();
  }

  // ============================================================
  // Register the new apps with the desktop
  // ============================================================

  APP.quiz = { t: 'Training Quiz — Warning Ops', ic: '🎓', w: 560, h: 460 };
  APP.reference = { t: 'Ops Reference & Converter', ic: '📐', w: 640, h: 520 };
  BUILD.quiz = buildQuiz;
  BUILD.reference = buildRef;
  PROC.quiz = 'quiz.exe';
  PROC.reference = 'opsref.exe';
  ICONS.push(['🎓', 'Training_Quiz', () => openApp('quiz')]);
  ICONS.push(['📐', 'Ops_Reference', () => openApp('reference')]);

})();
