// radar_v2.js — loads after enhancements.js.
// 1. Storms now follow a life cycle: they form, intensify, grow to a large
//    footprint, weaken, shrink, and re-form on a repeating cycle.
// 2. Any WSR-88D site can be selected. Storms are generated around that site.
// Requires in pc.html: change `const DOM`, `const RADAR`, `const NX`/`NY` to `let`.

// ---------- Storm life cycle ----------
const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Each storm has a birth offset and a cycle length (minutes). Stable per storm index.
function stormCycle(s, i) {
  if (s._birth === undefined) {
    s._birth = s.birth ?? Math.round(hash2(i * 13 + 5, 3) * 240) - 120;
    s._period = s.period ?? Math.round(45 + hash2(i * 7 + 2, 9) * 30); // 45 to 75 sim-minutes
  }
  return { birth: s._birth, period: s._period };
}

// 0 = dissipated, 1 = peak. Grows over the first 40% of the cycle, weakens over the last 45%.
function stormEnv(s, i, m) {
  const { birth, period } = stormCycle(s, i);
  const u = ((((m - birth) / period) % 1) + 1) % 1;
  return smoothstep(0, 0.4, u) * (1 - smoothstep(0.55, 1, u));
}

// Full volume-scan builder. Replaces the one in pc.html.
function genFrame(m) {
  const R = new Float32Array(NX * NY), V = new Float32Array(NX * NY);
  const dLon = (DOM.E - DOM.W) / NX, dLat = (DOM.N - DOM.S) / NY;

  STORMS.forEach((s, si) => {
    const env = stormEnv(s, si, m);
    if (env < 0.01) return;

    const sz = 0.25 + 1.35 * env;                    // footprint: small -> about 1.6x at peak
    const pk = s.peak * (0.45 + 0.55 * env);         // intensity follows the same cycle
    const p = stormPos(s, m);
    const dl = Math.hypot(s.vlng, s.vlat) || 1, ux = s.vlng / dl, uy = s.vlat / dl;
    const tor = s.type === 'TOR', svr = s.type === 'SVR';
    const su = (tor ? 0.062 : svr ? 0.085 : 0.042) * sz;
    const sv = (tor ? 0.042 : svr ? 0.026 : 0.038) * sz;
    const arcs = [];

    if (tor && env > 0.25) {                         // hook echo on the rear-right flank
      const cx = p.lng - (ux * 0.035 - uy * 0.03) * sz, cy = p.lat - (uy * 0.035 + ux * 0.03) * sz;
      for (let a = 150; a <= 330; a += 8) {
        const t = a * Math.PI / 180;
        arcs.push([cx + 0.03 * sz * Math.cos(t), cy + 0.03 * sz * Math.sin(t), pk * 0.92, 0.0065 * sz]);
      }
    }
    if (svr && env > 0.2) {                          // bow echo bulging ahead of the storm
      const phi = Math.atan2(uy, ux);
      for (let a = -60; a <= 60; a += 8) {
        const t = phi + a * Math.PI / 180;
        arcs.push([p.lng + 0.07 * sz * Math.cos(t), p.lat + 0.07 * sz * Math.sin(t), pk * 0.95, 0.0065 * sz]);
      }
    }
    for (let k = 0; k < 4; k++) {                    // satellite cells that grow and fade
      const ox = (hash2(si * 7 + k, 11) - 0.5) * 0.16 * sz;
      const oy = (hash2(si * 7 + k, 29) - 0.5) * 0.16 * sz;
      arcs.push([p.lng + ox, p.lat + oy, Math.max(30, pk - 14), 0.028 * sz]);
    }

    const Rw = 0.2 + 0.2 * sz;
    const i0 = clampI(Math.floor((p.lng - Rw - DOM.W) / dLon)), i1 = clampI(Math.ceil((p.lng + Rw - DOM.W) / dLon));
    const j0 = clampJ(Math.floor((DOM.N - (p.lat + Rw)) / dLat)), j1 = clampJ(Math.ceil((DOM.N - (p.lat - Rw)) / dLat));

    for (let j = j0; j <= j1; j++) {
      const y = DOM.N - (j + 0.5) * dLat;
      for (let i = i0; i <= i1; i++) {
        const x = DOM.W + (i + 0.5) * dLon, dx = x - p.lng, dy = y - p.lat;
        const a = dx * ux + dy * uy, b = -dx * uy + dy * ux;
        let v = pk * Math.exp(-(a * a) / (2 * su * su) - (b * b) / (2 * sv * sv));
        for (const [ax, ay, apk, sg] of arcs) {
          const ex = x - ax, ey = y - ay, e = apk * Math.exp(-(ex * ex + ey * ey) / (2 * sg * sg));
          if (e > v) v = e;
        }
        const k = j * NX + i;
        if (v > R[k]) R[k] = v;

        if (v >= 20 && (tor || svr)) {               // Doppler couplet (TOR) or outflow (SVR)
          const mx = dx * 111 * Math.cos(p.lat * Math.PI / 180), my = dy * 111;
          const r = Math.hypot(mx, my) + 1e-6;
          const lx = (x - RADAR.lng) * 111 * Math.cos(RADAR.lat * Math.PI / 180), ly = (y - RADAR.lat) * 111;
          const ll = Math.hypot(lx, ly) + 1e-6;
          let vms = 0;
          if (tor) {
            const core = 1.2 * sz;
            const vt = (r < core ? 40 * r / core : 40 * core / r) * Math.min(1, env * 1.6);
            vms = vt * ((-my / r) * lx + (mx / r) * ly) / ll;
          } else {
            vms = 14 * env * Math.exp(-(r * r) / (2 * 0.3 * 0.3)) * (mx * lx + my * ly) / (r * ll);
          }
          V[k] += vms * 1.944;
        }
      }
    }
  });

  // Ragged texture, clamp
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const k = j * NX + i;
    if (R[k] > 8) {
      R[k] += (vnoise(i * 0.3 + m * 0.05, j * 0.3) - 0.5) * 6;
      V[k] += (vnoise(i * 0.6 + 90, j * 0.6 + m * 0.02) - 0.5) * 3;
    }
    if (R[k] < 0) R[k] = 0;
    if (R[k] > 78) R[k] = 78;
  }

  const rgba = new Uint8ClampedArray(NX * NY * 4), vgba = new Uint8ClampedArray(NX * NY * 4);
  for (let k = 0; k < NX * NY; k++) {
    const o = k * 4, d = R[k];
    if (d >= 15) {
      let c = REFL_T[0][1];
      for (const [t, cc] of REFL_T) if (d >= t) c = cc;
      rgba[o] = c[0]; rgba[o + 1] = c[1]; rgba[o + 2] = c[2]; rgba[o + 3] = 215;
    }
    const vv = V[k];
    if (d >= 15 && Math.abs(vv) >= 5) {
      const f = Math.min(1, (Math.abs(vv) - 5) / 50);
      if (vv < 0) { vgba[o] = 60 - 60 * f; vgba[o + 1] = 255 - 155 * f; vgba[o + 2] = 60 - 60 * f; }
      else        { vgba[o] = 255 - 135 * f; vgba[o + 1] = 60 - 60 * f; vgba[o + 2] = 60 - 60 * f; }
      vgba[o + 3] = 215;
    }
  }
  return { m, label: hhmm(m), refl: toUrl(rgba), vel: toUrl(vgba) };
}

// ---------- Site selection ----------
const HOME_STORMS = STORMS.map(s => ({ ...s }));

// Generated storm set for any site: 3 to 6 cells, placed 20 to 130 km from the radar,
// moving roughly east-northeast. Seeded by site id so the same site always looks the same.
function generateStorms(site) {
  const seed = [...site.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const r = k => hash2(seed + k * 17, k * 3 + 1);
  const n = 3 + Math.floor(r(0) * 4);
  const out = [];
  for (let i = 0; i < n; i++) {
    const roll = r(i * 5 + 1);
    const type = roll < 0.3 ? 'TOR' : roll < 0.6 ? 'SVR' : 'NONE';
    const ang = r(i * 5 + 2) * 2 * Math.PI;
    const distKm = 20 + r(i * 5 + 3) * 110;
    const lat = site.lat + (distKm * Math.cos(ang)) / 111;
    const lng = site.lng + (distKm * Math.sin(ang)) / (111 * Math.cos(site.lat * Math.PI / 180));
    const v = (0.4 + r(i * 5 + 4) * 0.5) * 0.012;   // degrees per minute
    out.push({
      id: 'S' + (i + 1),
      name: (type === 'TOR' ? 'Supercell ' : type === 'SVR' ? 'Bow/Line ' : 'Pulse cell ') + (i + 1),
      type, lat, lng,
      vlat: v * 0.6, vlng: v * 0.8,
      peak: type === 'TOR' ? 60 + Math.round(r(i * 5 + 4) * 6) : type === 'SVR' ? 54 + Math.round(r(i * 5 + 4) * 6) : 45 + Math.round(r(i * 5 + 4) * 7)
    });
  }
  return out;
}

// Switch the whole desktop to another radar site.
function setSite(id) {
  const site = RADAR_SITES.find(s => s.id === id);
  if (!site) return;
  RADAR = { id: site.id, lat: site.lat, lng: site.lng, name: site.name };
  DOM = { S: site.lat - 1.3, N: site.lat + 1.3, W: site.lng - 1.6, E: site.lng + 1.6 };
  NX = 300;
  NY = Math.round(NX * (DOM.N - DOM.S) / (DOM.E - DOM.W));
  CV.width = NX; CV.height = NY;
  STORMS = site.id === 'KTLX' ? HOME_STORMS.map(s => ({ ...s })) : generateStorms(site);
  SET.site = site.id; saveSet && saveSet();
  initFeed();
  if (PANEL.radar) initRadar(PANEL.radar);
  refreshAll();
}

// Add the site picker to the radar toolbar.
const prevInitRadar = initRadar;
initRadar = function (d) {
  prevInitRadar(d);
  const bar = d.querySelector('.bar');
  if (!bar || bar.querySelector('[data-site]')) return;
  const sel = document.createElement('select');
  sel.dataset.site = '1';
  sel.title = 'Radar site';
  sel.innerHTML = RADAR_SITES.map(s => `<option value="${s.id}">${s.id} — ${s.name}</option>`).join('');
  sel.value = RADAR.id;
  sel.onchange = e => setSite(e.target.value);
  bar.insertBefore(sel, bar.firstChild);
};

// Restore the last site the user picked.
if (SET.site && SET.site !== 'KTLX') setSite(SET.site);
