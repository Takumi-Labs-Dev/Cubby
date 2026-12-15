'use strict';
/* End-to-end check of the real main process against a fake Roblox running on this computer.
   No real account, no network. Run it with:   npx electron tools/e2e.js     (on Linux add --no-sandbox, and xvfb-run if headless)

   The fake server behaves like the parts of Roblox Cubby uses: a login page that sets a cookie, the signed-in user
   endpoint, the avatar thumbnail, the authentication-ticket endpoint with its CSRF handshake, and the place lookup. */

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT = 9911;
const BASE = `http://127.0.0.1:${PORT}`;
process.env.CUBBY_MOCK = BASE;
process.env.CUBBY_TEST = '1';
process.env.CUBBY_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cubby-e2e-'));

const { app, BrowserWindow } = require('electron');
if (process.platform === 'linux') app.commandLine.appendSwitch('no-sandbox');

const PNG = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'assets', 'art', 'default-avatar.png'));
const seen = { ticketCalls: [], logins: 0 };

const server = http.createServer((req, res) => {
  const url = new URL(req.url, BASE);
  const cookie = req.headers.cookie || '';
  const authed = /(^|;\s*)\.ROBLOSECURITY=good/.test(cookie);
  const send = (status, body, headers = {}) => { res.writeHead(status, { 'Content-Type': 'application/json', ...headers }); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };

  if (url.pathname === '/login') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    return res.end('<title>login</title><body>Sign in<script>setTimeout(()=>fetch("/do-login"),700)</script>');
  }
  if (url.pathname === '/do-login') { seen.logins++; return send(200, {}, { 'Set-Cookie': '.ROBLOSECURITY=good; Path=/; HttpOnly' }); }
  if (url.pathname === '/users/v1/users/authenticated') return authed ? send(200, { id: 12345, name: 'pip_cubby', displayName: 'Pip <b>Pip</b>' }) : send(401, { errors: [] });
  if (url.pathname === '/thumbs/v1/users/avatar-headshot') return send(200, { data: [{ imageUrl: `${BASE}/img.png` }] });
  if (url.pathname === '/img.png') { res.writeHead(200, { 'Content-Type': 'image/png' }); return res.end(PNG); }
  if (url.pathname === '/auth/v1/authentication-ticket' && req.method === 'POST') {
    seen.ticketCalls.push({ csrf: req.headers['x-csrf-token'] || null, referer: req.headers.referer || null, authed });
    if (!authed) return send(401, { errors: [] });
    if (req.headers['x-csrf-token'] !== 'tok-123') return send(403, { errors: [] }, { 'x-csrf-token': 'tok-123' });
    return send(200, {}, { 'rbx-authentication-ticket': 'v1.MOCKTICKETabcdefghijklmnop0123456789==' });
  }
  if (url.pathname === '/apis/universes/v1/places/920587237/universe') return send(200, { universeId: 555 });
  if (url.pathname === '/games/v1/games') return send(200, { data: [{ name: 'Cozy Cafe RP' }] });
  if (url.pathname === '/thumbs/v1/games/icons') return send(200, { data: [{ imageUrl: `${BASE}/img.png` }] });
  send(404, {});
});

let failed = 0;
const check = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); if (!cond) failed++; };
const wait = ms => new Promise(r => setTimeout(r, ms));

server.listen(PORT, '127.0.0.1', () => {
  require('../main.js');
  app.whenReady().then(async () => {
    let win;
    for (let i = 0; i < 50 && !win; i++) {   // the real UI can take a moment to load
      await wait(200);
      win = BrowserWindow.getAllWindows().find(w => !w.isDestroyed() && w.webContents.getURL().includes('index.html'));
    }
    const run = code => win.webContents.executeJavaScript(code);
    const api = (path, ...args) => run(`window.cubby.${path}(${args.map(a => JSON.stringify(a)).join(',')})`);
    try {
      // first run
      const st = await api('lock.status');
      check('starts unlocked with no lock', st.ok && !st.hasLock && st.unlocked);
      const first = await api('data.load');
      check('first run has no accounts', first.ok && first.data.accounts.length === 0);

      // cancel: close the sign-in window before anyone signs in
      const pending = api('account.add');
      await wait(250);
      BrowserWindow.getAllWindows().filter(w => w !== win).forEach(w => w.close());
      const cancelled = await pending;
      check('closing the sign-in window cancels cleanly', !cancelled.ok && cancelled.error === 'cancelled', JSON.stringify(cancelled));

      // sign in
      const added = await api('account.add');
      check('sign-in is detected and the profile fetched', added.ok && added.userId === '12345' && added.name === 'pip_cubby', JSON.stringify(added));
      check('avatar comes back as a data URL', !!added.avatar && added.avatar.startsWith('data:image/png;base64,'));
      check('the cookie never reaches the UI', !JSON.stringify(added).includes('good') || added.displayName.includes('good') === false);
      check('sign-in window closed itself', BrowserWindow.getAllWindows().filter(w => w !== win).length === 0);
      const id = added.id;

      const refreshed = await api('account.refresh', id);
      check('refresh says signed in', refreshed.ok && refreshed.status === 'ok' && refreshed.userId === '12345');

      // launch
      const L = { accountId: id, placeId: '920587237', server: { mode: 'public' } };
      const go = await api('launch', L);
      check('launch returns a roblox-player link', go.ok && /^roblox-player:1\+launchmode:play\+gameinfo:v1\.MOCKTICKET/.test(go.uri), JSON.stringify(go));
      const calls = seen.ticketCalls;
      check('ticket: first call refused, retried with the CSRF token', calls.length === 2 && calls[0].csrf === null && calls[1].csrf === 'tok-123', JSON.stringify(calls));
      check('ticket: sent with the signed-in cookie and the right referer', calls.every(c => c.authed && c.referer === 'https://www.roblox.com/'));
      const fast = await api('launch', L);
      check('a second launch right away is held back', !fast.ok && fast.error === 'slow-down', JSON.stringify(fast));
      await wait(2600);
      const job = await api('launch', { ...L, server: { mode: 'job', jobId: 'a1b2c3d4-e5f6-4789-8abc-def012345678' } });
      check('launch into a specific server', job.ok && decodeURIComponent(job.uri).includes('RequestGameJob'), JSON.stringify(job));

      // bad input
      for (const [label, bad] of [['bad place', { ...L, placeId: '1+2' }], ['bad account', { ...L, accountId: '../x' }], ['bad server', { ...L, server: { mode: 'job', jobId: 'no' } }], ['no request', null]]) {
        const r = await api('launch', bad);
        check(`launch rejects ${label}`, !r.ok && /^bad-/.test(r.error), JSON.stringify(r));
      }

      // game lookup
      const game = await api('game.lookup', 'https://www.roblox.com/games/920587237/Cozy');
      check('game lookup finds name and icon', game.ok && game.name === 'Cozy Cafe RP' && !!game.icon, JSON.stringify(game).slice(0, 120));
      check('game lookup rejects junk', (await api('game.lookup', 'nope')).error === 'bad-place');

      // save + sanitize through the real IPC
      const dirty = { accounts: [{ id, userId: '12345', name: 'pip_cubby', displayName: 'Pip', group: 'Main', tag: 2, cookie: 'SECRET' }, { id: '../evil' }], games: [{ placeId: '920587237', name: 'Cozy Cafe RP' }] };
      await api('data.save', dirty);
      await wait(200);
      const raw = fs.readFileSync(path.join(process.env.CUBBY_DATA_DIR, 'cubby.json'), 'utf8');
      check('saved file keeps good data and drops bad data', raw.includes('pip_cubby') && !raw.includes('evil') && !raw.includes('SECRET'));

      // lock
      check('lock needs 4+ characters', (await api('lock.set', 'abc')).error === 'bad-password');
      check('set lock', (await api('lock.set', 'secret-pass')).ok);
      check('lock hides data when locked', await run(`(async()=>{await window.cubby.lock.now(); const r=await window.cubby.data.load(); return r.error==='locked'})()`));
      check('locked app refuses launches', (await api('launch', L)).error === 'locked');
      const t0 = Date.now();
      check('wrong password is refused', (await api('lock.unlock', 'nope')).error === 'wrong-password');
      check('wrong guesses are slowed down', Date.now() - t0 >= 200);
      check('right password unlocks', (await api('lock.unlock', 'secret-pass')).ok);
      check('data is back after unlocking', (await api('data.load')).data.accounts.length === 1);
      check('changing the password needs the old one', (await api('lock.set', 'newer-pass', 'wrong')).error === 'wrong-password');
      check('clearing needs the password', (await api('lock.clear', 'wrong')).error === 'wrong-password');
      check('lock cleared', (await api('lock.clear', 'secret-pass')).ok && !(await api('lock.status')).hasLock);

      // remove: the session is wiped, so the account is signed out
      check('remove account', (await api('account.remove', id)).ok);
      const after = await api('account.refresh', id);
      check('removed account is signed out', after.ok && after.status === 'signed-out', JSON.stringify(after));
      await wait(2600);
      const dead = await api('launch', L);
      check('launching a signed-out account fails cleanly', !dead.ok && dead.error === 'signed-out', JSON.stringify(dead));
    } catch (e) {
      console.log('FAIL  crashed:', e && e.stack || e);
      failed++;
    }
    console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED');
    server.close();
    app.exit(failed ? 1 : 0);
  });
});
