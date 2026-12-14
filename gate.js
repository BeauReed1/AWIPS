// Sign-in gate for the NWS desktop (pc.html). Lives in the auth/ folder.
// 1. Opening pc.html sends people to the sign-in page (auth/index.html) if they are not signed in.
// 2. After sign-in, the user's saved data is loaded from the database before the desktop starts.
// 3. Every change is saved automatically every 10 seconds, and when the page is closed.
// Loaded in <head>, before the desktop script. Auth0 config values are safe to share.
(function () {
  const DOMAIN = 'dev-vpjmf2oqjflbf5gp.us.auth0.com';
  const CLIENT_ID = 'uYt4IEKTnxPLtXvHVN2x4Yf7HLwfNNfj';
  const API = 'api.php?action=';
  const SAVE_EVERY_MS = 10000;
  // The sign-in page lives at auth/index.html, one folder over from pc.html.
  const SIGNIN_PAGE = new URL('auth/index.html', location.href).href;

  let client = null, lastSaved = null, saveTimer = null;
  let resolveReady;
  window.NWS_READY = new Promise(r => (resolveReady = r));

  // ---------- Loading screen (covers the desktop until saved data is in place) ----------
  function gate(message, showRetry) {
    let el = document.getElementById('nws-gate');
    if (!el) {
      el = document.createElement('div');
      el.id = 'nws-gate';
      el.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:#0b1a33;color:#fff;font:15px Segoe UI,Tahoma,sans-serif;text-align:center;padding:20px';
      document.body.appendChild(el);
    }
    el.innerHTML = '<div></div>';
    el.firstChild.textContent = message;
    if (showRetry) {
      const b = document.createElement('button');
      b.textContent = 'Try again';
      b.style.cssText = 'height:34px;padding:0 14px;border:0;border-radius:4px;background:#fff;color:#144b96;cursor:pointer';
      b.onclick = () => location.reload();
      el.appendChild(b);
    }
    return el;
  }
  function hideGate() { const el = document.getElementById('nws-gate'); if (el) el.remove(); }

  // ---------- Account bar (top right: who is signed in, and sign out) ----------
  function showAccount(user) {
    const bar = document.createElement('div');
    bar.id = 'nws-acct';
    bar.style.cssText = 'position:fixed;top:6px;right:8px;z-index:9999;font:12px Segoe UI,sans-serif;color:#fff;background:#0b1a33cc;padding:4px 8px;border-radius:4px;display:flex;gap:8px;align-items:center';
    const who = document.createElement('span');
    who.textContent = user.email || user.name || 'Signed in';
    const out = document.createElement('button');
    out.textContent = 'Sign out';
    out.style.cssText = 'font-size:11px;height:22px;border:0;border-radius:3px;cursor:pointer';
    out.onclick = () => window.NWS_logout();
    bar.append(who, out);
    document.body.appendChild(bar);
  }

  // ---------- Server calls, always with the user's Auth0 token ----------
  async function api(action, body, keepalive) {
    const token = await client.getTokenSilently();
    const res = await fetch(API + action, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      keepalive: !!keepalive
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || ('Server error ' + res.status));
    return data;
  }

  // Everything the desktop saves starts with "nws" (scores, settings, notes, documents, stickies).
  function snapshot() {
    const out = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.indexOf('nws') === 0) out[k] = localStorage.getItem(k);
    }
    return out;
  }

  async function save(keepalive) {
    const now = JSON.stringify(snapshot());
    if (now === lastSaved) return;
    try {
      await api('progress_put', { data: JSON.parse(now) }, keepalive);
      lastSaved = now;
    } catch (e) { console.warn('Save failed, will retry:', e.message); }
  }

  // ---------- Sign out: save first, clear this browser's copy, then leave ----------
  window.NWS_logout = async function () {
    clearInterval(saveTimer);
    await save(false);
    Object.keys(snapshot()).forEach(k => localStorage.removeItem(k));
    sessionStorage.removeItem('nwsSynced');
    client.logout({ logoutParams: { returnTo: SIGNIN_PAGE } });
  };

  // ---------- Startup ----------
  async function init() {
    client = await auth0.createAuth0Client({
      domain: DOMAIN,
      clientId: CLIENT_ID,
      cacheLocation: 'localstorage',
      useRefreshTokens: true,
      authorizationParams: { redirect_uri: SIGNIN_PAGE }
    });

    // Not signed in: remember this page, then send the user to the sign-in page.
    // auth/index.html brings them back here after they sign in.
    if (!(await client.isAuthenticated())) {
      sessionStorage.setItem('nwsReturn', location.href);
      gate('Taking you to sign-in…');
      location.replace(SIGNIN_PAGE);
      return;
    }

    const user = await client.getUser();
    gate('Loading your saved work…');
    const saved = await api('progress_get');
    const data = saved.data;

    // Put the saved values into this browser before the desktop reads them.
    let changed = false;
    if (data) {
      for (const [k, v] of Object.entries(data)) {
        if (localStorage.getItem(k) !== v) { localStorage.setItem(k, v); changed = true; }
      }
    }
    // The desktop reads its data at startup, so reload once to pick up what we just loaded.
    if (changed && !sessionStorage.getItem('nwsSynced')) {
      sessionStorage.setItem('nwsSynced', '1');
      location.reload();
      return;
    }
    sessionStorage.removeItem('nwsSynced');

    lastSaved = JSON.stringify(snapshot());
    hideGate();
    showAccount(user);
    saveTimer = setInterval(() => save(false), SAVE_EVERY_MS);
    window.addEventListener('pagehide', () => save(true));
    resolveReady(user);
  }

  document.addEventListener('DOMContentLoaded', () => {
    gate('Starting…');
    init().catch(err => {
      console.error(err);
      gate('Could not sign you in or load your saved work: ' + err.message, true);
    });
  });
})();
