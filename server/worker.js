/*
 * NF Extension sync: a Cloudflare Worker that keeps a user's settings and
 * favorites under their Twitch id. Setup is in README.md.
 *
 * Logging in (OAuth authorization code with PKCE, so there is no secret):
 *   1. The extension opens /authorize, which goes on to Twitch's login page.
 *   2. Twitch comes back to /callback, which passes the one-time code to the
 *      extension that started it. The code is useless without the verifier
 *      only that extension knows.
 *   3. The extension posts code + verifier to /login. The Worker trades them
 *      for a Twitch token, asks Twitch who it belongs to, revokes the token,
 *      and answers with a session key of its own.
 * The Twitch token is never stored and never reaches the extension.
 *
 * With "Authorization: Bearer <session key>":
 *   GET /data      { rev, data }  (data is null before the first save)
 *   PUT /data      { rev, data } -> { rev }, or 409 when rev is out of date
 *   DELETE /data   deletes the user's data and logs out all their browsers
 *   POST /logout   logs out this browser
 */
const TWITCH = 'https://id.twitch.tv/oauth2';
const DAY = 86_400_000;
const SESSION_MS = 180 * DAY; // since last use
const MAX_SESSIONS = 20; // browsers per user
const MAX_BODY = 64 * 1024;
const MAX_VALUE = 8192; // chrome.storage.sync's own limit per key

const LISTS = {
  favorites: /^[a-z0-9_]{1,25}$/,
  kickFavorites: /^[a-z0-9_-]{1,32}$/,
  youtubeFavorites: /^(@[\w.-]{3,30}|UC[\w-]{22})$/,
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export default {
  async fetch(request, env, ctx) {
    const cors = corsHeaders(request);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    try {
      const response = await route(request, env, ctx);
      for (const [name, value] of Object.entries(cors)) response.headers.set(name, value);
      return response;
    } catch (error) {
      if (!(error instanceof HttpError)) console.error(error);
      const known = error instanceof HttpError;
      return json({ error: known ? error.message : 'server error' }, known ? error.status : 500, cors);
    }
  },
};

async function route(request, env, ctx) {
  if (env.LIMITER) {
    const { success } = await env.LIMITER.limit({ key: request.headers.get('CF-Connecting-IP') || 'unknown' });
    if (!success) throw new HttpError(429, 'too many requests');
  }
  const url = new URL(request.url);
  switch (`${request.method} ${url.pathname}`) {
    case 'GET /authorize': return authorize(url, env);
    case 'GET /callback': return callback(url);
    case 'POST /login': return login(request, url, env, ctx);
    case 'POST /logout': return logout(request, env);
    case 'GET /data': return readData(request, env);
    case 'PUT /data': return writeData(request, env);
    case 'DELETE /data': return deleteData(request, env);
    default: throw new HttpError(404, 'not found');
  }
}

/* ---------- login ---------- */

function authorize(url, env) {
  const ext = url.searchParams.get('ext') || '';
  const state = url.searchParams.get('state') || '';
  const challenge = url.searchParams.get('challenge') || '';
  if (!/^[a-p]{32}$/.test(ext) || !/^[\w-]{20,64}$/.test(state) || !/^[\w-]{43}$/.test(challenge)) throw new HttpError(400, 'bad request');
  if (!env.TWITCH_CLIENT_ID) throw new HttpError(500, 'TWITCH_CLIENT_ID is not set');
  const params = new URLSearchParams({
    client_id: env.TWITCH_CLIENT_ID,
    redirect_uri: `${url.origin}/callback`,
    response_type: 'code',
    scope: '', // who you are is all we need
    state: `${ext}.${state}`,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    force_verify: 'true', // shows which account it is, and lets you switch
  });
  return redirect(`${TWITCH}/authorize?${params}`);
}

// Only ever goes on to an extension's own chromiumapp.org address, never to another site.
function callback(url) {
  const [, ext, state] = (url.searchParams.get('state') || '').match(/^([a-p]{32})\.([\w-]{20,64})$/) || [];
  if (!ext) throw new HttpError(400, 'bad request');
  const params = new URLSearchParams({ state });
  const code = url.searchParams.get('code');
  if (code) params.set('code', code);
  else params.set('error', url.searchParams.get('error') || 'no_code');
  return redirect(`https://${ext}.chromiumapp.org/?${params}`);
}

async function login(request, url, env, ctx) {
  const { code, verifier } = await body(request);
  if (typeof code !== 'string' || !/^\w{1,200}$/.test(code) || typeof verifier !== 'string' || !/^[\w-]{43,128}$/.test(verifier)) throw new HttpError(400, 'bad request');

  const client_id = env.TWITCH_CLIENT_ID;
  const traded = await fetch(`${TWITCH}/token`, {
    method: 'POST',
    body: new URLSearchParams({ client_id, code, code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: `${url.origin}/callback` }),
  });
  if (traded.status >= 500) throw new HttpError(502, "Twitch didn't answer");
  if (!traded.ok) throw new HttpError(401, 'Twitch did not accept the login');
  const { access_token } = await traded.json();

  const checked = await fetch(`${TWITCH}/validate`, { headers: { Authorization: `OAuth ${access_token}` } });
  const who = checked.ok ? await checked.json() : {};
  ctx.waitUntil(fetch(`${TWITCH}/revoke`, { method: 'POST', body: new URLSearchParams({ client_id, token: access_token }) }).catch(() => {}));
  if (who.client_id !== client_id || !who.user_id) throw new HttpError(401, 'Twitch did not accept the login');

  const token = randomKey();
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires < ?').bind(now),
    env.DB.prepare('INSERT OR IGNORE INTO users (user_id) VALUES (?)').bind(who.user_id),
    env.DB.prepare('INSERT INTO sessions (key_hash, user_id, expires) VALUES (?, ?, ?)').bind(await hash(token), who.user_id, now + SESSION_MS),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?1 AND key_hash NOT IN (SELECT key_hash FROM sessions WHERE user_id = ?1 ORDER BY expires DESC LIMIT ?2)').bind(who.user_id, MAX_SESSIONS),
  ]);
  return json({ token, userId: who.user_id, login: who.login });
}

async function session(request, env) {
  const token = (request.headers.get('Authorization') || '').match(/^Bearer ([\w-]{43})$/)?.[1];
  if (!token) throw new HttpError(401, 'not logged in');
  const key = await hash(token);
  const now = Date.now();
  const row = await env.DB.prepare('SELECT user_id, expires FROM sessions WHERE key_hash = ? AND expires > ?').bind(key, now).first();
  if (!row) throw new HttpError(401, 'not logged in');
  // Used today: push the expiry back, at most once a day.
  if (row.expires < now + SESSION_MS - DAY) await env.DB.prepare('UPDATE sessions SET expires = ? WHERE key_hash = ?').bind(now + SESSION_MS, key).run();
  return { key, userId: row.user_id };
}

async function logout(request, env) {
  const { key } = await session(request, env);
  await env.DB.prepare('DELETE FROM sessions WHERE key_hash = ?').bind(key).run();
  return json({});
}

/* ---------- data ---------- */

async function readData(request, env) {
  const { userId } = await session(request, env);
  const row = await env.DB.prepare('SELECT rev, data FROM users WHERE user_id = ?').bind(userId).first();
  if (!row) throw new HttpError(401, 'not logged in');
  return json({ rev: row.rev, data: row.data ? JSON.parse(row.data) : null });
}

async function writeData(request, env) {
  const { userId } = await session(request, env);
  const { rev, data } = await body(request);
  if (!Number.isInteger(rev)) throw new HttpError(400, 'bad request');
  const clean = JSON.stringify(checkData(data));
  // Saves only on top of the version the browser last saw, so two browsers can't undo each other.
  const { meta } = await env.DB.prepare('UPDATE users SET data = ?, rev = rev + 1 WHERE user_id = ? AND rev = ?').bind(clean, userId, rev).run();
  if (!meta.changes) throw new HttpError(409, 'out of date');
  return json({ rev: rev + 1 });
}

async function deleteData(request, env) {
  const { userId } = await session(request, env);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM users WHERE user_id = ?').bind(userId),
  ]);
  return json({});
}

const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

/** Keeps only what the extension saves, in the shape it saves it. */
function checkData(data) {
  if (!isObject(data) || !isObject(data.settings)) throw new HttpError(400, 'bad data');
  const settings = Object.entries(data.settings);
  if (!settings.every(([key, value]) => /^\w{1,64}$/.test(key) && ['string', 'number', 'boolean'].includes(typeof value))) throw new HttpError(400, 'bad data');
  const out = { settings: data.settings };
  for (const [key, name] of Object.entries(LISTS)) {
    const list = data[key];
    if (!Array.isArray(list) || !list.every((item) => typeof item === 'string' && name.test(item))) throw new HttpError(400, 'bad data');
    out[key] = [...new Set(list)];
  }
  for (const value of Object.values(out)) if (JSON.stringify(value).length > MAX_VALUE) throw new HttpError(413, 'too much data');
  return out;
}

/* ---------- helpers ---------- */

async function body(request) {
  const text = await request.text();
  if (text.length > MAX_BODY) throw new HttpError(413, 'too much data');
  let value;
  try {
    value = JSON.parse(text);
  } catch {}
  if (!isObject(value)) throw new HttpError(400, 'bad request');
  return value;
}

const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomKey = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
const hash = async (text) => base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));

const redirect = (location) => new Response(null, { status: 302, headers: { Location: location, 'Cache-Control': 'no-store' } });
const json = (value, status = 200, headers = {}) =>
  new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });

// Browser extensions may call this; web pages may not. Requests carry a
// session key, never cookies, so a request without one gets nothing.
function corsHeaders(request) {
  const origin = request.headers.get('Origin') || '';
  if (!/^chrome-extension:\/\/[a-p]{32}$/.test(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}
