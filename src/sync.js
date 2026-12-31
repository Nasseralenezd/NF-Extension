/*
 * Log in with Twitch: keeps your settings and favorites on the NF Extension
 * sync server (server/worker.js) under your Twitch account. Runs in the
 * service worker. chrome.storage.sync stays the working copy that everything
 * else reads and writes; this file only keeps it and the server equal.
 *
 * In chrome.storage.local:
 *   account      { login, userId, token }  the server's session key, not a Twitch token
 *   cloudBase    what this browser and the server last agreed on. Comparing both
 *                with it shows which side added, removed or changed something.
 *   cloudStatus  { at, error }  for the popup
 */
(function (root) {
  // The sync server's address, without a slash at the end. Empty hides the login.
  const SERVER = 'https://nf-extension-sync.rieekaan.workers.dev';

  const { normalizeLogin } = root.NFTwitchStorage;
  const LISTS = { favorites: 'twitch', kickFavorites: 'kick', youtubeFavorites: 'youtube' };
  const KEYS = ['settings', ...Object.keys(LISTS)];
  const MAX_VALUE = 8192; // chrome.storage.sync's limit per key, counting the key's name
  const ALARM = 'cloud-sync';
  const EVERY_MINUTES = 30;
  const AFTER_CHANGE_MS = 2000;

  /* ---------- merging ---------- */

  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  /** Stored values -> { settings, favorites, kickFavorites, youtubeFavorites } in one fixed shape, so copies can be compared. */
  function tidy(raw) {
    const settings = Object.fromEntries(Object.entries(raw?.settings || {}).sort(([a], [b]) => (a < b ? -1 : 1)));
    const out = { settings };
    for (const [key, platform] of Object.entries(LISTS)) {
      const list = Array.isArray(raw?.[key]) ? raw[key] : [];
      out[key] = [...new Set(list.map((f) => normalizeLogin(typeof f === 'string' ? f : f?.login, platform)).filter(Boolean))];
    }
    return out;
  }

  function mergeSettings(base, local, remote) {
    const out = {};
    for (const key of new Set([...Object.keys(remote), ...Object.keys(local)])) {
      const value = base && local[key] !== base[key] ? local[key] : key in remote || base ? remote[key] : local[key];
      if (value !== undefined) out[key] = value;
    }
    return out;
  }

  function mergeList(base, local, remote) {
    const before = new Set(base || []);
    const inLocal = new Set(local);
    const inRemote = new Set(remote);
    // Keep what both have, and what one side added. What was there before and is missing on one side was removed.
    const keep = (name) => (inLocal.has(name) && inRemote.has(name)) || !before.has(name);
    // Your order here wins only if you changed it here.
    const [first, second] = base && !same(local, base) ? [local, remote] : [remote, local];
    return [...new Set([...first, ...second])].filter(keep);
  }

  /** base is null on a first login: then lists are combined and saved settings win over this browser's. */
  function merge(base, local, remote) {
    const out = { settings: mergeSettings(base?.settings, local.settings, remote.settings) };
    for (const key of Object.keys(LISTS)) out[key] = mergeList(base?.[key], local[key], remote[key]);
    return tidy(out);
  }

  /* ---------- server ---------- */

  async function api(method, path, { token, body } = {}) {
    let res;
    try {
      res = await fetch(SERVER + path, {
        method,
        headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body && { 'Content-Type': 'application/json' }) },
        body: body && JSON.stringify(body),
        credentials: 'omit',
        cache: 'no-store',
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new Error("Couldn't reach the sync server.");
    }
    const answer = await res.json().catch(() => ({}));
    if (res.ok) return answer;
    throw Object.assign(new Error(`The sync server answered: ${answer.error || res.status}.`), { status: res.status });
  }

  const getAccount = async () => (await chrome.storage.local.get('account')).account || null;
  const setStatus = (error = null) => chrome.storage.local.set({ cloudStatus: { at: Date.now(), error } });
  const forget = () => chrome.storage.local.remove(['account', 'cloudBase', 'cloudStatus']);
  const readLocal = async () => tidy(await chrome.storage.sync.get(KEYS));

  /* ---------- syncing ---------- */

  let running = null;
  let again = false;
  let timer = 0;

  /** Runs one sync at a time; asking during one runs another right after it. */
  function sync() {
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      do {
        again = false;
        await syncOnce();
      } while (again);
    })().finally(() => (running = null));
    return running;
  }

  async function syncOnce() {
    const account = SERVER && (await getAccount());
    if (!account) return;
    const { token } = account;
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          await exchange(token);
          break;
        } catch (error) {
          // Another browser saved in between: start over from what it saved.
          if (error.status !== 409 || attempt >= 4) throw error;
        }
      }
      if ((await getAccount())?.token === token) await setStatus();
    } catch (error) {
      if ((await getAccount())?.token !== token) return; // logged out meanwhile
      if (error.status === 401) {
        await forget();
        await setStatus('Your login has ended. Log in again to keep syncing.');
      } else {
        await setStatus(error.message);
      }
    }
  }

  async function exchange(token) {
    const saved = await api('GET', '/data', { token });
    const { cloudBase } = await chrome.storage.local.get('cloudBase');
    const before = await readLocal();
    const remote = saved.data && tidy(saved.data);
    const merged = remote ? merge(cloudBase || null, before, remote) : before;

    const tooBig = KEYS.find((key) => key.length + JSON.stringify(merged[key]).length > MAX_VALUE);
    if (tooBig) throw new Error(tooBig === 'settings' ? 'Your settings are too large to sync.' : 'A favorites list is too long to sync (about 600 channels fit).');
    if (!same(merged, remote)) await api('PUT', '/data', { token, body: { rev: saved.rev, data: merged } });

    if ((await getAccount())?.token !== token) return; // logged out meanwhile
    // Something may have changed here while the server answered; keep that too.
    const now = await readLocal();
    const next = same(now, before) ? merged : merge(before, now, merged);
    const changed = KEYS.filter((key) => !same(next[key], now[key]));
    if (changed.length) await chrome.storage.sync.set(Object.fromEntries(changed.map((key) => [key, next[key]])));
    // Last, so stopping halfway can't make the server's changes look like removals here.
    await chrome.storage.local.set({ cloudBase: merged });
    if (!same(next, merged)) again = true;
  }

  async function onLocalChange() {
    if (!(await getAccount())) return;
    const { cloudBase } = await chrome.storage.local.get('cloudBase');
    if (cloudBase && same(await readLocal(), cloudBase)) return; // our own write
    clearTimeout(timer);
    timer = setTimeout(sync, AFTER_CHANGE_MS);
  }

  /* ---------- login ---------- */

  const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

  const CANCELLED = 'Login cancelled.';
  let loggingIn = null;
  const login = () =>
    (loggingIn ??= startLogin()
      .catch(async (error) => {
        // Kept for the next time the popup opens: it closed when the login window came up.
        if (error.message !== CANCELLED && !(await getAccount())) await setStatus(error.message);
        throw error;
      })
      .finally(() => (loggingIn = null)));

  async function startLogin() {
    if (!SERVER) throw new Error('Login is not set up in this version.');
    const verifier = random();
    const state = random();
    const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
    const url = `${SERVER}/authorize?${new URLSearchParams({ ext: chrome.runtime.id, state, challenge })}`;

    // The browser stops an idle service worker after 30 seconds; typing a password can take longer.
    const awake = setInterval(() => chrome.runtime.getPlatformInfo(), 20_000);
    try {
      let back;
      try {
        back = new URL(await chrome.identity.launchWebAuthFlow({ url, interactive: true }));
      } catch (error) {
        const message = String(error?.message || error);
        throw new Error(/not approve|cancel|closed/i.test(message) ? CANCELLED : `Couldn't open the Twitch login: ${message}`);
      }
      const answer = back.searchParams;
      if (answer.get('state') !== state) throw new Error('The login answer did not match. Try again.');
      if (answer.get('error') === 'access_denied') throw new Error(CANCELLED);
      const code = answer.get('code');
      if (!code) throw new Error(`Twitch refused the login (${answer.get('error')}).`);
      const { token, userId, login: name } = await api('POST', '/login', { body: { code, verifier } });
      await forget();
      await chrome.storage.local.set({ account: { token, userId, login: name } });
      await sync();
    } finally {
      clearInterval(awake);
    }
  }

  async function logout() {
    const account = await getAccount();
    if (!account) return;
    await sync(); // save the last changes first
    await forget();
    await api('POST', '/logout', { token: account.token }).catch(() => {});
  }

  async function deleteCloudData() {
    const account = await getAccount();
    if (!account) return;
    await api('DELETE', '/data', { token: account.token });
    await forget();
  }

  /** What the popup shows. The session key stays out of it. */
  async function status() {
    const { account, cloudStatus } = await chrome.storage.local.get(['account', 'cloudStatus']);
    return { available: !!SERVER, login: account?.login || null, at: cloudStatus?.at || null, error: cloudStatus?.error || null };
  }

  const ACTIONS = { status, sync, login, logout, delete: deleteCloudData };

  /** Runs a popup action and answers with the state after it. */
  async function handle(action) {
    if (!Object.hasOwn(ACTIONS, action)) throw new Error('Unknown action.');
    await ACTIONS[action]();
    return status();
  }

  if (SERVER) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'sync' && KEYS.some((key) => key in changes)) onLocalChange();
    });
    chrome.alarms.onAlarm.addListener((alarm) => {
      if (alarm.name === ALARM) sync();
    });
    chrome.alarms.get(ALARM).then((alarm) => alarm || chrome.alarms.create(ALARM, { periodInMinutes: EVERY_MINUTES }));
    chrome.runtime.onStartup.addListener(sync);
  }

  root.NFSync = { handle, merge, tidy };
})(globalThis);
