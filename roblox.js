'use strict';
/* Everything that talks to Roblox. Runs in the main process only.

   The important design choice: Cubby never reads or copies the login cookie. Each account lives in its own
   Chromium "partition" (a private cookie jar the OS protects). Requests are sent through that partition with
   net.request({ session, useSessionCookies: true }), so the cookie is attached by the browser engine and
   never passes through our code, our files or the UI. */

const { net, session } = require('electron');

const HOSTS = {
  users: 'https://users.roblox.com',
  auth: 'https://auth.roblox.com',
  thumbs: 'https://thumbnails.roblox.com',
  games: 'https://games.roblox.com',
  apis: 'https://apis.roblox.com',
};

// For tests only: point everything at a local fake Roblox, e.g. CUBBY_MOCK=http://127.0.0.1:9911
const mock = () => (process.env.CUBBY_MOCK ? process.env.CUBBY_MOCK.replace(/\/$/, '') : null);
const host = name => (mock() ? `${mock()}/${name}` : HOSTS[name]);
const loginUrl = () => (mock() ? `${mock()}/login` : 'https://www.roblox.com/login');

const header = (res, name) => {
  const v = res.headers[name.toLowerCase()];
  return Array.isArray(v) ? v[0] : v;
};

/** Small promise wrapper around net.request. Resolves { status, headers, body } for any HTTP status. */
function request(ses, method, url, { headers = {}, body = null, cookies = true, timeout = 15000 } = {}) {
  return new Promise((resolve, reject) => {
    // referrerPolicy: without it Chromium cancels any request whose Referer header names a different site
    // (the ticket call sends Referer: https://www.roblox.com/ to auth.roblox.com).
    const req = net.request({ method, url, session: ses, useSessionCookies: cookies, redirect: 'follow', referrerPolicy: 'unsafe-url' });
    for (const [k, v] of Object.entries(headers)) req.setHeader(k, v);
    const timer = setTimeout(() => { req.abort(); reject(new Error('timeout')); }, timeout);
    const fail = e => { clearTimeout(timer); reject(e); };
    req.on('response', res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => { clearTimeout(timer); resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }); });
      res.on('error', fail);
    });
    req.on('error', fail);
    if (body) req.write(body);
    req.end();
  });
}

const json = res => { try { return JSON.parse(res.body.toString('utf8')); } catch { return null; } };

/** Who is signed in on this partition? */
async function getProfile(ses) {
  let r;
  try { r = await request(ses, 'GET', `${host('users')}/v1/users/authenticated`); }
  catch { return { ok: false, error: 'network' }; }
  if (r.status === 401 || r.status === 403) return { ok: false, error: 'signed-out' };
  const j = json(r);
  if (r.status !== 200 || !j || !/^\d{1,19}$/.test(String(j.id))) return { ok: false, error: 'network' };
  return { ok: true, userId: String(j.id), name: String(j.name || ''), displayName: String(j.displayName || j.name || '') };
}

const imageOk = u => {
  try {
    const url = new URL(u);
    if (mock()) return url.origin === new URL(mock()).origin;
    return url.protocol === 'https:' && (url.hostname === 'rbxcdn.com' || url.hostname.endsWith('.rbxcdn.com'));
  } catch { return false; }
};

async function fetchImage(u) {
  if (!imageOk(u)) return null;
  try {
    const r = await request(session.defaultSession, 'GET', u, { cookies: false });
    if (r.status !== 200 || r.body.length < 8 || r.body.length > 2_000_000) return null;
    return `data:image/png;base64,${r.body.toString('base64')}`;
  } catch { return null; }
}

/** A 150×150 headshot as a data URL, or null. The UI pixelates it. */
async function getAvatar(userId) {
  if (!/^\d{1,19}$/.test(String(userId))) return null;
  try {
    const r = await request(session.defaultSession, 'GET',
      `${host('thumbs')}/v1/users/avatar-headshot?userIds=${userId}&size=150x150&format=Png&isCircular=false`, { cookies: false });
    const j = json(r);
    const url = j && j.data && j.data[0] && j.data[0].imageUrl;
    return url ? await fetchImage(url) : null;
  } catch { return null; }
}

/** One-time ticket that lets the Roblox app start as this account. Handles the CSRF handshake. */
async function getTicket(ses) {
  // Referer only. An Origin header would make Chromium treat this as a cross-site request and hold back SameSite cookies.
  const base = { 'Content-Type': 'application/json', Referer: 'https://www.roblox.com/' };
  let csrf = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    let r;
    try {
      r = await request(ses, 'POST', `${host('auth')}/v1/authentication-ticket`, {
        headers: csrf ? { ...base, 'X-CSRF-TOKEN': csrf } : base, body: '{}',
      });
    } catch { return { ok: false, error: 'network' }; }
    if (r.status === 200) {
      const ticket = header(r, 'rbx-authentication-ticket');
      return ticket ? { ok: true, ticket } : { ok: false, error: 'no-ticket' };
    }
    const token = header(r, 'x-csrf-token');
    if (r.status === 403 && token && !csrf) { csrf = token; continue; }   // first call is always refused; retry with the token
    if (r.status === 401) return { ok: false, error: 'signed-out' };
    if (r.status === 429) return { ok: false, error: 'rate-limited' };
    return { ok: false, error: 'refused', status: r.status };
  }
  return { ok: false, error: 'refused' };
}

/** Name and icon for a place ID. Public data, no account needed. Best effort. */
async function lookupGame(placeId) {
  if (!/^\d{1,19}$/.test(String(placeId))) return { name: '', icon: null };
  const ses = session.defaultSession;
  try {
    const u = json(await request(ses, 'GET', `${host('apis')}/universes/v1/places/${placeId}/universe`, { cookies: false }));
    const universeId = u && /^\d{1,19}$/.test(String(u.universeId)) ? String(u.universeId) : null;
    if (!universeId) return { name: '', icon: null };
    const g = json(await request(ses, 'GET', `${host('games')}/v1/games?universeIds=${universeId}`, { cookies: false }));
    const name = g && g.data && g.data[0] ? String(g.data[0].name || '') : '';
    let icon = null;
    const t = json(await request(ses, 'GET',
      `${host('thumbs')}/v1/games/icons?universeIds=${universeId}&returnPolicy=PlaceHolder&size=128x128&format=Png&isCircular=false`, { cookies: false }));
    const url = t && t.data && t.data[0] && t.data[0].imageUrl;
    if (url) icon = await fetchImage(url);
    return { name, icon };
  } catch { return { name: '', icon: null }; }
}

module.exports = { getProfile, getAvatar, getTicket, lookupGame, loginUrl, request };
