// radar_v4.js — loads after radar_v3.js.
// Adds weather-style cell labels to the student's radar: cell ID and name, peak dBZ,
// echo-top estimate, VIL, motion (kt and direction), a 30-minute projected track,
// and ROT / HAIL tags. Everything shown is something the radar would show anyway.

(function addCellStyle() {
  if (document.getElementById('cellStyle')) return;
  const st = document.createElement('style');
  st.id = 'cellStyle';
  st.textContent = `.cellTag{background:rgba(8,16,30,.82);color:#fff;font:11px/1.35 Segoe UI,Tahoma,sans-serif;
    padding:3px 6px;border-left:3px solid #ffd24a;border-radius:2px;white-space:nowrap;pointer-events:none}
    .cellTag b{color:#ffd24a;font-weight:600}
    .cellTag .rot{color:#ff6b6b;font-weight:700}
    .cellTag .hail{color:#ff9bf0;font-weight:700}`;
  document.head.appendChild(st);
})();

function drawCells() {
  if (!M.main || !S.frames || !S.frames.length || typeof STORMS === 'undefined') return;
  if (!LYR.cells) LYR.cells = L.layerGroup();
  if (!M.main.hasLayer(LYR.cells)) LYR.cells.addTo(M.main);
  LYR.cells.clearLayers();

  const ms = S.m, cosLat = p => Math.cos(p * Math.PI / 180);
  STORMS.forEach((s, i) => {
    const env = stormEnv(s, i, ms);
    if (env < 0.05) return;
    const p = stormPos(s, ms);
    const sz = 0.25 + 1.35 * env;
    const dbz = Math.round(s.peak * (0.45 + 0.55 * env));
    const rot = s.type === 'TOR' || hookAmt(s, ms) > 0.05;
    const hail = dbz >= 60;
    const kmh = Math.hypot(s.vlat * 111, s.vlng * 111 * cosLat(p.lat)) * 60;
    const kt = Math.round(kmh * 0.54);
    const heading = (Math.atan2(s.vlng * cosLat(p.lat), s.vlat) * 180 / Math.PI + 360) % 360;
    const dirName = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'][Math.round(heading / 22.5) % 16];
    const echoTop = Math.round(25 + 35 * env);                 // kft, estimate from strength
    const vil = Math.round(dbz * dbz * env / 40);              // rough VIL estimate

    // Storm footprint
    L.circle([p.lat, p.lng], { radius: sz * 9000, color: rot ? '#ff6b6b' : '#e8e8e8',
      weight: 1, dashArray: '2 4', fill: false, interactive: false }).addTo(LYR.cells);
    // 30-minute projected track
    L.polyline([[p.lat, p.lng], [p.lat + s.vlat * 30, p.lng + s.vlng * 30]],
      { color: '#ffd24a', weight: 2, dashArray: '6 6', interactive: false }).addTo(LYR.cells);
    // Label block
    const tags = (rot ? '<span class="rot">ROT</span> ' : '') + (hail ? '<span class="hail">HAIL</span>' : '');
    const html = `<div class="cellTag"><b>${s.id} · ${s.name}</b><br>` +
      `${dbz} dBZ · ET ${echoTop} kft · VIL ${vil}<br>` +
      `Moving ${dirName} at ${kt} kt${tags ? '<br>' + tags : ''}</div>`;
    L.marker([p.lat, p.lng], { interactive: false,
      icon: L.divIcon({ className: '', html, iconSize: null, iconAnchor: [-12, 10] }) }).addTo(LYR.cells);
  });
}

// Run the normal radar paint first, then the cell labels on top.
const basePaintRadar = paintRadar;
paintRadar = function () {
  basePaintRadar();
  try { drawCells(); } catch (e) { console.warn('Cell labels skipped:', e.message); }
};
