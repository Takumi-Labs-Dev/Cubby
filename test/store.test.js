'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Store, sanitize, defaults } = require('../store');

const ID = '3f2b8c1e-5a4d-4e6f-9a1b-0c2d3e4f5a6b';
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cubby-test-'));

test('sanitize keeps good data and caps sizes', () => {
  const d = sanitize({
    accounts: [{ id: ID, userId: '12345', name: 'x'.repeat(100), displayName: 'Pip', group: 'Alts', tag: 3, note: 'hi', lastPlayedAt: 5 }],
    games: [{ placeId: '920587237', name: 'Adopt Me' }],
    history: [{ at: 1, accountId: ID, accountName: 'Pip', placeId: '920587237', gameName: 'Adopt Me', mode: 'public' }],
    settings: { sfx: false, sfxVol: 9, autoLockMinutes: 5, currentGame: '920587237', server: '' },
  });
  assert.equal(d.accounts[0].name.length, 40);
  assert.equal(d.accounts[0].tag, 3);
  assert.equal(d.accounts[0].pet, 0);
  assert.equal(d.settings.theme, 'cocoa');
  assert.equal(d.games[0].name, 'Adopt Me');
  assert.equal(d.settings.sfx, false);
  assert.equal(d.settings.sfxVol, 1);
  assert.equal(d.settings.currentGame, '920587237');
});

test('sanitize drops anything unsafe', () => {
  const d = sanitize({
    accounts: [{ id: '../../etc', name: 'bad' }, { id: ID, avatar: 'javascript:alert(1)', tag: 99, status: 'weird' }, { id: ID }],
    games: [{ placeId: '12ab' }, { placeId: '7' }, { placeId: '7' }],
    history: [{ placeId: 'x' }],
    settings: { currentGame: 'x+y', autoLockMinutes: -4 },
    cookie: 'SECRET', extra: 1,
  });
  assert.equal(d.accounts.length, 1);               // bad id dropped, duplicate id dropped
  assert.equal(d.accounts[0].avatar, '');
  assert.equal(d.accounts[0].tag, 5);
  assert.equal(d.accounts[0].status, 'ok');
  assert.equal(d.games.length, 1);                  // bad place dropped, duplicate dropped
  assert.equal(d.history.length, 0);
  assert.equal(d.settings.currentGame, null);
  assert.equal(d.settings.autoLockMinutes, 0);
  assert.equal(JSON.stringify(d).includes('SECRET'), false);
});

test('sanitize survives garbage', () => {
  for (const g of [null, undefined, 5, 'x', [], { accounts: 'nope', games: 7 }]) {
    assert.deepEqual(sanitize(g).accounts, []);
  }
  assert.deepEqual(sanitize(null), defaults());
});

test('control characters are stripped from text', () => {
  const d = sanitize({ accounts: [{ id: ID, name: 'a\u0000b\nc', note: 'x\ty' }] });
  assert.equal(d.accounts[0].name, 'a b c');
  assert.equal(d.accounts[0].note, 'x y');
});

test('save then load round-trips', async () => {
  const dir = tmp();
  const s = new Store(dir);
  assert.deepEqual(await s.load(), defaults());
  const data = defaults();
  data.games.push({ placeId: '1', name: 'Cozy', icon: '', note: '' });
  await s.save(data);
  assert.equal((await new Store(dir).load()).games[0].name, 'Cozy');
  assert.equal(fs.existsSync(path.join(dir, 'cubby.json.tmp')), false);
});

test('a corrupt file loads as defaults instead of crashing', async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'cubby.json'), '{ not json');
  assert.deepEqual(await new Store(dir).load(), defaults());
});

test('lock: set, check, wrong password, clear', async () => {
  const s = new Store(tmp());
  assert.equal(s.hasLock(), false);
  await s.setLock('correct horse');
  assert.equal(s.hasLock(), true);
  assert.equal(await s.checkLock('correct horse'), true);
  assert.equal(await s.checkLock('wrong'), false);
  assert.equal(await s.checkLock(''), false);
  assert.equal(await s.checkLock(null), false);
  const file = fs.readFileSync(s.lockFile, 'utf8');
  assert.equal(file.includes('correct horse'), false);   // only a salted hash is stored
  await s.clearLock();
  assert.equal(s.hasLock(), false);
});

test('lock rejects short or huge passwords', async () => {
  const s = new Store(tmp());
  await assert.rejects(s.setLock('abc'), /bad-password/);
  await assert.rejects(s.setLock('x'.repeat(500)), /bad-password/);
});

test('pet and theme are clamped to known values', () => {
  const d = sanitize({ accounts: [{ id: ID, pet: 99 }], settings: { theme: '<script>', music: false, musicVol: 5 } });
  assert.equal(d.accounts[0].pet, 8);
  assert.equal(d.settings.theme, 'cocoa');
  assert.equal(d.settings.music, false);
  assert.equal(d.settings.musicVol, 1);
});
