'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parsePlaceInput, parseServerInput, normalizeLaunch, buildLaunchUri } = require('../launch');

const ID = '3f2b8c1e-5a4d-4e6f-9a1b-0c2d3e4f5a6b';
const JOB = 'a1b2c3d4-e5f6-4789-8abc-def012345678';
const TICKET = 'v1.abcdefghijklmnopqrstuvwxyz0123456789==';

test('parsePlaceInput accepts ids and game page links', () => {
  assert.equal(parsePlaceInput('920587237'), '920587237');
  assert.equal(parsePlaceInput('  920587237  '), '920587237');
  assert.equal(parsePlaceInput('https://www.roblox.com/games/920587237/Adopt-Me'), '920587237');
  assert.equal(parsePlaceInput('https://www.roblox.com/en/games/920587237'), '920587237');
  assert.equal(parsePlaceInput('https://www.roblox.com/games/start?placeId=920587237&x=1'), '920587237');
});

test('parsePlaceInput rejects anything else', () => {
  for (const bad of ['', 'abc', '12a', '-5', '1+2', 'roblox-player:1+launchmode:play', 'https://evil.com/games/1x', null, undefined, {}]) {
    assert.equal(parsePlaceInput(bad), null, String(bad));
  }
});

test('parseServerInput: public, server id, private link', () => {
  assert.deepEqual(parseServerInput(''), { mode: 'public' });
  assert.deepEqual(parseServerInput('   '), { mode: 'public' });
  assert.deepEqual(parseServerInput(JOB.toUpperCase()), { mode: 'job', jobId: JOB });
  assert.deepEqual(parseServerInput('https://www.roblox.com/games/1/x?privateServerLinkCode=ABCDEF123456'), { mode: 'private', linkCode: 'ABCDEF123456' });
  assert.equal(parseServerInput('hello'), null);
  assert.equal(parseServerInput('?privateServerLinkCode=short'), null);
  assert.equal(parseServerInput(`${JOB}+extra`), null);
});

test('normalizeLaunch validates every field', () => {
  assert.deepEqual(normalizeLaunch({ accountId: ID, placeId: '1', server: { mode: 'public' } }), { accountId: ID, placeId: '1', mode: 'public' });
  assert.deepEqual(normalizeLaunch({ accountId: ID, placeId: '1' }), { accountId: ID, placeId: '1', mode: 'public' });
  assert.equal(normalizeLaunch({ accountId: ID, placeId: '1', server: { mode: 'job', jobId: JOB } }).jobId, JOB);
  for (const bad of [null, 'x', {}, { accountId: 'nope', placeId: '1' }, { accountId: ID, placeId: '1+2' },
    { accountId: ID, placeId: '1', server: { mode: 'job', jobId: 'x' } },
    { accountId: ID, placeId: '1', server: { mode: 'private', linkCode: 'a+b' } },
    { accountId: ID, placeId: '1', server: { mode: 'nope' } }]) {
    assert.throws(() => normalizeLaunch(bad), /bad-/);
  }
});

test('buildLaunchUri builds the public-server link', () => {
  const uri = buildLaunchUri({ ticket: TICKET, placeId: '920587237', now: 1700000000000, tracker: '12345678901' });
  const parts = uri.split('+');
  assert.equal(parts[0], 'roblox-player:1');
  assert.ok(parts.includes('launchmode:play'));
  assert.ok(parts.includes(`gameinfo:${TICKET}`));
  assert.ok(parts.includes('launchtime:1700000000000'));
  assert.ok(parts.includes('browsertrackerid:12345678901'));
  const launcher = decodeURIComponent(parts.find(p => p.startsWith('placelauncherurl:')).slice('placelauncherurl:'.length));
  assert.equal(launcher, 'https://assetgame.roblox.com/game/PlaceLauncher.ashx?request=RequestGame&browserTrackerId=12345678901&placeId=920587237&isPlayTogetherGame=false');
});

test('buildLaunchUri: specific server and private server', () => {
  const job = buildLaunchUri({ ticket: TICKET, placeId: '5', mode: 'job', jobId: JOB, tracker: '12345678901' });
  assert.match(decodeURIComponent(job), new RegExp(`request=RequestGameJob.*gameId=${JOB}`));
  const priv = buildLaunchUri({ ticket: TICKET, placeId: '5', mode: 'private', linkCode: 'ABCDEF123456', tracker: '12345678901' });
  assert.match(decodeURIComponent(priv), /request=RequestPrivateGame.*linkCode=ABCDEF123456/);
});

test('buildLaunchUri refuses anything that could smuggle extra parts into the link', () => {
  assert.throws(() => buildLaunchUri({ ticket: 'short', placeId: '1' }), /bad-ticket/);
  assert.throws(() => buildLaunchUri({ ticket: `${TICKET}+launchmode:evil`, placeId: '1' }), /bad-ticket/);
  assert.throws(() => buildLaunchUri({ ticket: `${TICKET}\n`, placeId: '1' }), /bad-ticket/);
  assert.throws(() => buildLaunchUri({ ticket: TICKET, placeId: '1+x' }), /bad-place/);
  assert.throws(() => buildLaunchUri({ ticket: TICKET, placeId: '1', mode: 'job', jobId: 'nope' }), /bad-server/);
  assert.throws(() => buildLaunchUri({ ticket: TICKET, placeId: '1', mode: 'private', linkCode: 'a&b=c-d-e-f' }), /bad-server/);
  assert.throws(() => buildLaunchUri({ ticket: TICKET, placeId: '1', tracker: '1+2' }), /bad-tracker/);
});

test('buildLaunchUri produces exactly the expected number of "+" separated parts', () => {
  const uri = buildLaunchUri({ ticket: TICKET, placeId: '1' });
  assert.equal(uri.split('+').length, 10);
});
