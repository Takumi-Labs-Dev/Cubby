'use strict';
/* Pure helpers: turn what a person types into a safe, validated launch request.
   Nothing here touches the network or Electron, so it is fully unit-tested (test/launch.test.js).

   Why so strict: the launch link is built by joining parts with "+". If a part could contain a "+" or a
   newline, it could smuggle extra instructions into the link. Every part is checked against a small allow-list. */

const PLACE_RE = /^\d{1,19}$/;
const JOB_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LINK_RE = /^[A-Za-z0-9_-]{8,64}$/;
const TICKET_RE = /^[A-Za-z0-9_\-.=:/]{16,4096}$/;
const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** "920587237", or a game page address, or a link with ?placeId=…  →  "920587237" (or null). */
function parsePlaceInput(text) {
  const s = String(text ?? '').trim();
  if (PLACE_RE.test(s)) return s;
  const m = s.match(/roblox\.com\/(?:[a-z]{2}\/)?games\/(\d{1,19})(?:[/?#]|$)/i) || s.match(/[?&]placeId=(\d{1,19})(?:&|$)/i);
  return m ? m[1] : null;
}

/** Empty → public server. A server ID → that exact server. A private-server link → that private server. Else null. */
function parseServerInput(text) {
  const s = String(text ?? '').trim();
  if (!s) return { mode: 'public' };
  if (JOB_RE.test(s)) return { mode: 'job', jobId: s.toLowerCase() };
  const m = s.match(/[?&]privateServerLinkCode=([A-Za-z0-9_-]{8,64})(?:&|$)/);
  if (m) return { mode: 'private', linkCode: m[1] };
  return null;
}

/** Checks a launch request that came from the UI. Throws Error('bad-…') if anything is off. */
function normalizeLaunch(input) {
  if (!input || typeof input !== 'object') throw new Error('bad-request');
  const { accountId, placeId, server = { mode: 'public' } } = input;
  if (typeof accountId !== 'string' || !ID_RE.test(accountId)) throw new Error('bad-account');
  if (typeof placeId !== 'string' || !PLACE_RE.test(placeId)) throw new Error('bad-place');
  const mode = server && server.mode;
  if (mode === 'public') return { accountId, placeId, mode };
  if (mode === 'job' && typeof server.jobId === 'string' && JOB_RE.test(server.jobId)) return { accountId, placeId, mode, jobId: server.jobId };
  if (mode === 'private' && typeof server.linkCode === 'string' && LINK_RE.test(server.linkCode)) return { accountId, placeId, mode, linkCode: server.linkCode };
  throw new Error('bad-server');
}

/** The roblox-player: link that starts the game as the account the ticket belongs to. */
function buildLaunchUri({ ticket, placeId, mode = 'public', jobId, linkCode, now = Date.now(), tracker }) {
  if (typeof ticket !== 'string' || !TICKET_RE.test(ticket)) throw new Error('bad-ticket');
  if (typeof placeId !== 'string' || !PLACE_RE.test(placeId)) throw new Error('bad-place');
  tracker = String(tracker ?? Math.floor(Math.random() * 9e10) + 1e10);
  if (!/^\d{5,16}$/.test(tracker)) throw new Error('bad-tracker');

  const q = [`browserTrackerId=${tracker}`, `placeId=${placeId}`];
  if (mode === 'job') {
    if (!JOB_RE.test(jobId)) throw new Error('bad-server');
    q.unshift('request=RequestGameJob');
    q.push(`gameId=${jobId}`, 'isPlayTogetherGame=false');
  } else if (mode === 'private') {
    if (!LINK_RE.test(linkCode)) throw new Error('bad-server');
    q.unshift('request=RequestPrivateGame');
    q.push(`linkCode=${linkCode}`, 'isPlayTogetherGame=false');
  } else {
    q.unshift('request=RequestGame');
    q.push('isPlayTogetherGame=false');
  }
  const launcher = `https://assetgame.roblox.com/game/PlaceLauncher.ashx?${q.join('&')}`;
  return [
    'roblox-player:1',
    'launchmode:play',
    `gameinfo:${ticket}`,
    `launchtime:${Math.floor(now)}`,
    `placelauncherurl:${encodeURIComponent(launcher)}`,
    `browsertrackerid:${tracker}`,
    'robloxLocale:en_us',
    'gameLocale:en_us',
    'channel:',
    'LaunchExp:InApp',
  ].join('+');
}

const exported = { parsePlaceInput, parseServerInput, normalizeLaunch, buildLaunchUri, ID_RE, PLACE_RE };
if (typeof module !== 'undefined' && module.exports) module.exports = exported;   // main process and tests
else globalThis.CubbyLaunch = exported;                                            // the UI, via <script src="../launch.js">
