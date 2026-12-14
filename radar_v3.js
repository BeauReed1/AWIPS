// radar_v3.js — loads AFTER radar_v2.js.
// 1. A spotter tornado report arms a storm. Over about 3 volume scans its radar
//    signature develops into a hook echo with a rotation couplet, then weakens.
// 2. Each time a storm dies and re-forms, it appears at a new random location.
// Requires in pc.html: change `const stormPos` to `let stormPos`.

// ---------- Tornado signature ----------
// 0 = no hook, ramps to 1 over ~9 sim-minutes (3 scans), fades out by about 40 minutes.
function hookAmt(s, m) {
  if (s._torAt === undefined) return 0;
  const t = m - s._torAt;
  return smoothstep(0, 9, t) * (1 - smoothstep(30, 42, t));
}

// Pick an active storm and start its hook ramp.
function armTornado() {
  const active = STORMS.map((s, i) => ({ s, env: stormEnv(s, i, S.m) }))
    .filter(x => x.env > 0.25 && x.s.type !== 'NONE');
  const pool = active.length ? active : STORMS.map((s, i) => ({ s, env: stormEnv(s, i, S.m) })).filter(x => x.env > 0.05);
  if (!pool.length) return;
  pool.sort((a, b) => b.env - a.env);
  const pick2 = pool[Math.floor(Math.random() * Math.min(2, pool.length))];
  pick2.s._torAt = S.m;
}

// Wrap the spotter report generator: a tornado report arms a storm.
const baseGenReport = genReport;
genReport = function (...args) {
  const before = S.reports.length;
  const out = baseGenReport.apply(this, args);
  S.reports.slice(before).forEach(r => {
    const txt = JSON.stringify(r);
    if (/tornado|funnel/i.test(txt)) armTornado();
  });
  return out;
};

// ---------- Randomized origins per life cycle ----------
// Cycle 0 uses the storm's own starting point. Every later cycle starts at a random
// spot near the radar, so a re-formed storm never appears where the last one died.
stormPos = function (s, m) {
  const i = s._i ?? 0;
  const { birth, period } = stormCycle(s, i);
  const k = Math.floor((m - birth) / period);
  const t0 = birth + k * period;
  let lat = s.lat, lng = s.lng;
  if (k !== 0) {
    lat = RADAR.lat + (hash2(k * 37 + i * 101 + 3, 7) - 0.5) * 1.8;
    lng = RADAR.lng + (hash2(k * 53 + i * 67 + 5, 11) - 0.5) * 2.6;
  }
  return { lat: lat + s.vlat * (m - t0), lng: lng + s.vlng * (m - t0) };
};

// ---------- Volume scan builder (replaces the v2 version) ----------
function genFrame(m) {
  const R = new Float32Array(NX * NY), V = new Float32Array(NX * NY);
  const dLon = (DOM.E - DOM.W) / NX, dLat = (DOM.N - DOM.S) / NY;

  STORMS.forEach((s, si) => {
    if (s._i === undefined) s._i = si;
    const env = stormEnv(s, si, m);
    const hk = hookAmt(s, m);
    if (env < 0.01 && hk < 0.01) return;

    const act = Math.max(env, hk);                   // signature strength
    const sz = 0.25 + 1.35 * env;
    const pk = s.peak * (0.45 + 0.55 * env);
    const p = stormPos(s, m);
    const dl = Math.hypot(s.vlng, s.vlat) || 1, ux = s.vlng / dl, uy = s.vlat / dl;
    const tor = s.type === 'TOR' || hk > 0.05;
    const svr = s.type === 'SVR' && !tor;
    const hkAmp = s.type === 'TOR' ? 1 : hk;         // hook fades in for non-TOR cells
    const su = (tor ? 0.062 : svr ? 0.085 : 0.042) * sz;
    const sv = (tor ? 0.042 : svr ? 0.026 : 0.038) * sz;
    const arcs = [];

    if (tor && env > 0.2 && hkAmp > 0.02) {         // hook echo on the rear-right flank
      const cx = p.lng - (ux * 0.035 - uy * 0.03) * sz, cy = p.lat - (uy * 0.035 + ux * 0.03) * sz;
      for (let a = 150; a <= 330; a += 8) {
        const t = a * Math.PI / 180;
        arcs.push([cx + 0.03 * sz * Math.cos(t), cy + 0.03 * sz * Math.sin(t), pk * 0.92 * hkAmp, 0.0065 * sz]);
      }
    }
    if (svr && env > 0.2) {                          // bow echo
      const phi = Math.atan2(uy, ux);
      for (let a = -60; a <= 60; a += 8) {
        const t = phi + a * Math.PI / 180;
        arcs.push([p.lng + 0.07 * sz * Math.cos(t), p.lat + 0.07 * sz * Math.sin(t), pk * 0.95, 0.0065 * sz]);
      }
    }
    for (let k = 0; k < 4; k++) {                    // satellite cells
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

        if (v >= 20 && (tor || svr)) {
          const mx = dx * 111 * Math.cos(p.lat * Math.PI / 180), my = dy * 111;
          const r = Math.hypot(mx, my) + 1e-6;
          const lx = (x - RADAR.lng) * 111 * Math.cos(RADAR.lat * Math.PI / 180), ly = (y - RADAR.lat) * 111;
          const ll = Math.hypot(lx, ly) + 1e-6;
          let vms = 0;
          if (tor) {
            const core = 1.2 * sz;
            const vt = (r < core ? 40 * r / core : 40 * core / r) * Math.min(1, act * 1.6) * (s.type === 'TOR' ? 1 : hkAmp);
            vms = vt * ((-my / r) * lx + (mx / r) * ly) / ll;
          } else {
            vms = 14 * env * Math.exp(-(r * r) / (2 * 0.3 * 0.3)) * (mx * lx + my * ly) / (r * ll);
          }
          V[k] += vms * 1.944;
        }
      }
    }
  });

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
