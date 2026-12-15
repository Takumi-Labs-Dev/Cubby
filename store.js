'use strict';
/* Saved data and the app lock. No Electron in here, so it is unit-tested (test/store.test.js).

   cubby.json       accounts (names, avatars, notes), games, history, settings. No passwords, no cookies.
   cubby-lock.json  the lock password as a salted scrypt hash. The password itself is never stored.

   Roblox logins live in Chromium's own storage (one partition per account), not in these files. */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { promisify } = require('util');
const scrypt = promisify(crypto.scrypt);
const { ID_RE, PLACE_RE } = require('./launch');

const AVATAR_RE = /^data:image\/png;base64,[A-Za-z0-9+/=]{1,40000}$/;
const clip = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const num = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : d);

const THEMES = ['cocoa', 'matcha', 'sakura', 'midnight'];

function defaults() {
  return {
    v: 1,
    accounts: [],
    games: [],
    history: [],
    settings: { sfx: true, sfxVol: 0.7, music: true, musicVol: 0.4, theme: 'cocoa', autoLockMinutes: 0, currentGame: null, server: '' },
  };
}

/** Rebuilds the data from scratch, keeping only fields we know, with sizes capped. */
function sanitize(raw) {
  const out = defaults();
  if (!raw || typeof raw !== 'object') return out;

  const seen = new Set();
  for (const a of Array.isArray(raw.accounts) ? raw.accounts.slice(0, 200) : []) {
    if (!a || typeof a.id !== 'string' || !ID_RE.test(a.id) || seen.has(a.id)) continue;
    seen.add(a.id);
    out.accounts.push({
      id: a.id,
      userId: PLACE_RE.test(String(a.userId)) ? String(a.userId) : '',
      name: clip(a.name, 40),
      displayName: clip(a.displayName, 40),
      avatar: AVATAR_RE.test(a.avatar || '') ? a.avatar : '',
      group: clip(a.group, 24),
      tag: Math.round(num(a.tag, 0, 5, 0)),
      pet: Math.round(num(a.pet, 0, 8, 0)),   // 0 = the Roblox face, 1-8 = a comfy animal
      note: clip(a.note, 200),
      status: a.status === 'signed-out' ? 'signed-out' : 'ok',
      addedAt: num(a.addedAt, 0, 4e12, 0),
      lastPlayedAt: a.lastPlayedAt ? num(a.lastPlayedAt, 0, 4e12, 0) : null,
    });
  }
  const placeSeen = new Set();
  for (const g of Array.isArray(raw.games) ? raw.games.slice(0, 200) : []) {
    if (!g || !PLACE_RE.test(String(g.placeId)) || placeSeen.has(String(g.placeId))) continue;
    placeSeen.add(String(g.placeId));
    out.games.push({
      placeId: String(g.placeId),
      name: clip(g.name, 60) || `Place ${g.placeId}`,
      icon: AVATAR_RE.test(g.icon || '') ? g.icon : '',
      note: clip(g.note, 120),
    });
  }
  for (const h of Array.isArray(raw.history) ? raw.history.slice(0, 100) : []) {
    if (!h || !PLACE_RE.test(String(h.placeId))) continue;
    out.history.push({
      at: num(h.at, 0, 4e12, 0),
      accountId: typeof h.accountId === 'string' && ID_RE.test(h.accountId) ? h.accountId : '',
      accountName: clip(h.accountName, 40),
      placeId: String(h.placeId),
      gameName: clip(h.gameName, 60),
      mode: ['public', 'job', 'private'].includes(h.mode) ? h.mode : 'public',
    });
  }
  const s = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
  out.settings = {
    sfx: s.sfx !== false,
    sfxVol: num(s.sfxVol, 0, 1, 0.7),
    music: s.music !== false,
    musicVol: num(s.musicVol, 0, 1, 0.4),
    theme: THEMES.includes(s.theme) ? s.theme : 'cocoa',
    autoLockMinutes: Math.round(num(s.autoLockMinutes, 0, 120, 0)),
    currentGame: PLACE_RE.test(String(s.currentGame)) ? String(s.currentGame) : null,
    server: clip(s.server, 160),
  };
  return out;
}

class Store {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, 'cubby.json');
    this.lockFile = path.join(dir, 'cubby-lock.json');
    this.chain = Promise.resolve();
  }

  async load() {
    try { return sanitize(JSON.parse(await fs.promises.readFile(this.file, 'utf8'))); }
    catch { return defaults(); }
  }

  /** Writes are queued and atomic, so a crash never leaves half a file behind. */
  save(data) {
    const text = JSON.stringify(sanitize(data), null, 2);
    this.chain = this.chain.then(async () => {
      await fs.promises.mkdir(this.dir, { recursive: true });
      await fs.promises.writeFile(`${this.file}.tmp`, text);
      await fs.promises.rename(`${this.file}.tmp`, this.file);
    }).catch(e => console.error('Save failed:', e.message));
    return this.chain;
  }

  hasLock() { return fs.existsSync(this.lockFile); }

  async setLock(password) {
    if (typeof password !== 'string' || password.length < 4 || password.length > 128) throw new Error('bad-password');
    const salt = crypto.randomBytes(16);
    const hash = await scrypt(password, salt, 64);
    await fs.promises.mkdir(this.dir, { recursive: true });
    await fs.promises.writeFile(this.lockFile, JSON.stringify({ v: 1, salt: salt.toString('base64'), hash: hash.toString('base64') }));
  }

  async checkLock(password) {
    if (typeof password !== 'string' || password.length > 128) return false;
    try {
      const { salt, hash } = JSON.parse(await fs.promises.readFile(this.lockFile, 'utf8'));
      const want = Buffer.from(hash, 'base64');
      const got = await scrypt(password, Buffer.from(salt, 'base64'), want.length);
      return crypto.timingSafeEqual(got, want);
    } catch { return false; }
  }

  async clearLock() { await fs.promises.rm(this.lockFile, { force: true }); }
}

module.exports = { Store, sanitize, defaults };
