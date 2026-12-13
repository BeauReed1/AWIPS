// Sample radar scenarios for the AWIPS II training desktop.
// Each scenario is a storm set. pc.html reads the chosen set at load time.
// Storm types: TOR = tornadic supercell, SVR = wind/hail (bow or line), NONE = non-severe cell.
// Positions must stay inside the radar domain (lat 34.3 to 36.5, lng -98.9 to -96.0).
(function () {

  const SCENARIOS = {
    mixed: {
      name: 'Mixed Storm Day', level: 'Intermediate',
      desc: 'The default day: one tornadic supercell, a bow echo, a line segment, and two weak cells.',
      storms: [
        { id: 'S1', name: 'Moore / Norman Supercell', type: 'TOR',  lat: 35.36, lng: -97.52, vlat: 0.0075, vlng: 0.0105, peak: 64 },
        { id: 'S2', name: 'Shawnee Bow Echo',         type: 'SVR',  lat: 35.30, lng: -96.98, vlat: 0.0060, vlng: 0.0140, peak: 58 },
        { id: 'S3', name: 'El Reno Supercell',        type: 'TOR',  lat: 35.55, lng: -97.95, vlat: 0.0090, vlng: 0.0080, peak: 62 },
        { id: 'S4', name: 'Guthrie Pulse Cell',       type: 'NONE', lat: 35.88, lng: -97.42, vlat: 0.0040, vlng: 0.0060, peak: 50 },
        { id: 'S5', name: 'Enid Line Segment',        type: 'SVR',  lat: 36.35, lng: -97.85, vlat: 0.0070, vlng: 0.0110, peak: 56 },
        { id: 'S6', name: 'Lawton Weak Cell',         type: 'NONE', lat: 34.62, lng: -98.35, vlat: 0.0030, vlng: 0.0045, peak: 47 }
      ]
    },
    okc: {
      name: 'OKC Supercell Drill', level: 'Beginner',
      desc: 'One tornadic supercell heading for Moore, with a pulse cell nearby. Practice confirming rotation before you warn.',
      storms: [
        { id: 'S1', name: 'Moore Supercell',     type: 'TOR',  lat: 35.36, lng: -97.52, vlat: 0.0075, vlng: 0.0105, peak: 64 },
        { id: 'S2', name: 'Norman Pulse Cell',   type: 'NONE', lat: 35.22, lng: -97.10, vlat: 0.0040, vlng: 0.0060, peak: 48 }
      ]
    },
    bow: {
      name: 'Bow Echo Drill', level: 'Beginner',
      desc: 'A fast bow echo rolling toward Shawnee. Wind damage, no rotation. A TOR here is an over-warning.',
      storms: [
        { id: 'S1', name: 'Shawnee Bow Echo', type: 'SVR',  lat: 35.30, lng: -97.20, vlat: 0.0060, vlng: 0.0140, peak: 58 },
        { id: 'S2', name: 'Lake Cell',        type: 'NONE', lat: 35.70, lng: -97.60, vlat: 0.0035, vlng: 0.0050, peak: 49 }
      ]
    },
    qlcs: {
      name: 'QLCS Tornado Drill', level: 'Intermediate',
      desc: 'A line of storms with a spin-up embedded in the middle. Use the QLCS product for the tornado and SVR for the rest.',
      storms: [
        { id: 'S1', name: 'Line North Segment', type: 'SVR', lat: 36.10, lng: -97.90, vlat: 0.0065, vlng: 0.0120, peak: 57 },
        { id: 'S2', name: 'Line Spin-up',       type: 'TOR', lat: 35.80, lng: -97.60, vlat: 0.0065, vlng: 0.0120, peak: 62 },
        { id: 'S3', name: 'Line South Segment', type: 'SVR', lat: 35.50, lng: -97.30, vlat: 0.0065, vlng: 0.0120, peak: 56 }
      ]
    },
    outbreak: {
      name: 'Tornado Outbreak', level: 'Advanced',
      desc: 'Four tornadic supercells across central Oklahoma and a wind-producing cell to the east. Many warnings, little room for error.',
      storms: [
        { id: 'S1', name: 'El Reno Supercell',  type: 'TOR', lat: 35.55, lng: -97.95, vlat: 0.0090, vlng: 0.0080, peak: 62 },
        { id: 'S2', name: 'Moore Supercell',    type: 'TOR', lat: 35.36, lng: -97.52, vlat: 0.0075, vlng: 0.0105, peak: 64 },
        { id: 'S3', name: 'Guthrie Supercell',  type: 'TOR', lat: 35.88, lng: -97.42, vlat: 0.0070, vlng: 0.0090, peak: 61 },
        { id: 'S4', name: 'Enid Supercell',     type: 'TOR', lat: 36.35, lng: -97.85, vlat: 0.0080, vlng: 0.0100, peak: 60 },
        { id: 'S5', name: 'Shawnee Bow Echo',   type: 'SVR', lat: 35.30, lng: -96.98, vlat: 0.0060, vlng: 0.0140, peak: 58 }
      ]
    },
    trap: {
      name: 'False Alarm Trap', level: 'Advanced',
      desc: 'Mostly pulse cells and one weak wind-only bow. Warning every strong-looking echo costs points.',
      storms: [
        { id: 'S1', name: 'Pulse Cell A',   type: 'NONE', lat: 35.45, lng: -97.70, vlat: 0.0040, vlng: 0.0070, peak: 52 },
        { id: 'S2', name: 'Pulse Cell B',   type: 'NONE', lat: 35.90, lng: -97.20, vlat: 0.0035, vlng: 0.0055, peak: 50 },
        { id: 'S3', name: 'Pulse Cell C',   type: 'NONE', lat: 34.80, lng: -97.80, vlat: 0.0030, vlng: 0.0060, peak: 49 },
        { id: 'S4', name: 'Weak Wind Bow',  type: 'SVR',  lat: 35.20, lng: -97.30, vlat: 0.0050, vlng: 0.0110, peak: 56 }
      ]
    }
  };

  const KEY = 'nwsScenario';
  const ORDER = ['mixed', 'okc', 'bow', 'qlcs', 'outbreak', 'trap'];

  // Apply the chosen scenario. Runs before the desktop boots, so the new storms are used from the start.
  const chosen = localStorage.getItem(KEY);
  if (chosen && SCENARIOS[chosen]) STORMS = SCENARIOS[chosen].storms.map(s => ({ ...s }));

  // Helpers used by the instructor link and the Scenarios app.
  window.NWS_findScenario = name => {
    const hit = ORDER.find(id => SCENARIOS[id].name.toLowerCase() === String(name || '').trim().toLowerCase());
    return hit || null;
  };
  window.NWS_loadScenario = id => {
    if (!SCENARIOS[id]) return false;
    localStorage.setItem(KEY, id);
    location.reload();
    return true;
  };
  window.NWS_currentScenario = () => (chosen && SCENARIOS[chosen] ? chosen : 'mixed');

  // Desktop app: pick a scenario and restart the simulation with it.
  const typeLabel = t => ({ TOR: 'Tornadic', SVR: 'Wind/hail', NONE: 'Non-severe' }[t] || t);
  function buildScenarios(bd) {
    const cur = window.NWS_currentScenario();
    bd.innerHTML = `<div class="app" style="padding:12px;gap:10px;overflow:auto;font-size:13px">
      <b style="color:#58a6ff">Radar Scenarios — pick a training day</b>
      <div class="tag" style="font-size:11px">Loading a scenario restarts the simulation: score, warnings, and spotter reports reset.</div>
      <div data-list style="display:flex;flex-direction:column;gap:8px"></div></div>`;
    const list = bd.querySelector('[data-list]');
    ORDER.forEach(id => {
      const sc = SCENARIOS[id];
      const row = document.createElement('div');
      row.style.cssText = 'border:1px solid #2b3544;border-radius:6px;padding:10px;background:#161d27';
      const counts = sc.storms.reduce((a, s) => (a[s.type] = (a[s.type] || 0) + 1, a), {});
      row.innerHTML = `<div style="display:flex;align-items:center;gap:8px">
          <b style="flex:1">${esc(sc.name)}</b><span class="tag">${esc(sc.level)}</span>
          ${id === cur ? '<span class="badge">ACTIVE</span>' : ''}</div>
        <div style="margin:4px 0;color:#c9d6e6">${esc(sc.desc)}</div>
        <div class="tag" style="font-size:11px;margin-bottom:6px">${Object.entries(counts).map(([t, n]) => `${n} ${typeLabel(t)}`).join(' · ')}</div>`;
      const b = document.createElement('button');
      b.className = 'b'; b.textContent = id === cur ? 'Restart this scenario' : 'Load scenario';
      b.onclick = () => {
        if (confirm(`Load "${sc.name}"? The current simulation will restart.`)) window.NWS_loadScenario(id);
      };
      row.appendChild(b);
      list.appendChild(row);
    });
  }

  function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  APP.scenarios = { t: 'Radar Scenarios', ic: '🗺️', w: 620, h: 480 };
  BUILD.scenarios = buildScenarios;
  PROC.scenarios = 'scenarios.exe';
  ICONS.push(['🗺️', 'Radar_Scenarios', () => openApp('scenarios')]);
})();
