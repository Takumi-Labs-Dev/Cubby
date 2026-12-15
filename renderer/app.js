'use strict';
/* Cubby UI. Everything that comes from Roblox (names, notes, game titles) is shown with textContent, never innerHTML. */

const api = window.cubby;
const L = window.CubbyLaunch;
const $ = id => document.getElementById(id);

const state = {
  data: { accounts: [], games: [], history: [], settings: { sfx: true, sfxVol: 0.7, music: true, musicVol: 0.4, theme: 'cocoa', autoLockMinutes: 0, currentGame: '', server: '' } },
  hasLock: false,
  view: 'accounts',
  group: '',
  query: '',
  busy: new Set(),
};

/* ── tiny helpers ─────────────────────────────────────────── */

/** "a:b;c:url(\"x;y\")" -> [[a,b],[c,url("x;y")]]. Splits on ; only outside quotes and brackets. */
function splitDecls(text) {
  const out = []; let cur = '', q = '', depth = 0;
  for (const ch of String(text)) {
    if (q) { if (ch === q) q = ''; }
    else if (ch === '"' || ch === "'") q = ch;
    else if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ';' && !depth) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  out.push(cur);
  return out.map(d => { const i = d.indexOf(':'); return i < 0 ? null : [d.slice(0, i).trim(), d.slice(i + 1).trim()]; }).filter(Boolean);
}

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'style') for (const decl of splitDecls(v)) el.style.setProperty(decl[0], decl[1]);   // CSSOM, so the strict CSP allows it
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null) el.append(kid.nodeType ? kid : document.createTextNode(kid));
  return el;
}
const icon = name => h('img', { src: `assets/art/icon-${name}.png`, alt: '' });
const btn = (label, ic, onclick, cls = '') => h('button', { class: `btn ${cls}`, onclick }, ic ? icon(ic) : null, h('span', { text: label }));

const ERRORS = {
  'signed-out': 'This account is signed out. Open its edit menu and sign in again.',
  'rate-limited': 'Roblox says to slow down. Try again in a minute.',
  refused: "Roblox refused the direct launch. Try 'Open window' on that cubby instead.",
  network: "Couldn't reach Roblox. Check your internet.",
  'no-ticket': "Roblox didn't hand back a launch ticket. Try 'Open window' instead.",
  'slow-down': 'One at a time! Give it a couple of seconds.',
  'bad-place': 'Pick a game first.',
  'bad-server': "That server doesn't look right. Use a server ID or a private server link.",
  'wrong-password': 'Wrong password.',
  locked: 'Cubby is locked.',
};
const errText = e => ERRORS[e] || 'Something went wrong. Please try again.';

let toastTimer = 0;
function toast(text, { err = false, action = null } = {}) {
  $('toast-text').textContent = text;
  $('toast').classList.toggle('err', err);
  const a = $('toast-action');
  a.classList.toggle('hidden', !action);
  a.onclick = action ? () => { action.run(); $('toast').classList.add('hidden'); } : null;
  if (action) a.textContent = action.label;
  $('toast').classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.add('hidden'), action ? 7000 : 4000);
  if (err) SFX.play('error');
}

let saveTimer = 0;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => api.data.save(state.data), 250);
}

/** Roblox headshot → crisp 32×32 pixel art (shown at exactly 3x). Contrast and colour are lifted a little so the
    pixels stay readable instead of washing out. */
function pixelate(dataUrl, size = 32) {
  return new Promise(resolve => {
    if (!dataUrl) return resolve('');
    const img = new Image();
    img.onload = () => {
      const big = document.createElement('canvas');          // halve in steps: much sharper than one big jump
      let w = img.width;
      big.width = big.height = w;
      big.getContext('2d').drawImage(img, 0, 0, w, w);
      let src = big;
      while (w / 2 >= size * 2) {
        const c = document.createElement('canvas'); w = Math.round(w / 2); c.width = c.height = w;
        const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, w, w); src = c;
      }
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const x = c.getContext('2d');
      x.imageSmoothingQuality = 'high';
      x.drawImage(src, 0, 0, size, size);
      const d = x.getImageData(0, 0, size, size);
      const q = v => Math.max(0, Math.min(255, Math.round(v / 36) * 36));       // 8 shades per channel
      for (let i = 0; i < d.data.length; i += 4) {
        const r = d.data[i], g = d.data[i + 1], b = d.data[i + 2];
        const l = 0.3 * r + 0.59 * g + 0.11 * b;
        const f = v => (l + (v - l) * 1.25 - 128) * 1.15 + 128;                  // saturation 1.25, contrast 1.15
        d.data[i] = q(f(r)); d.data[i + 1] = q(f(g)); d.data[i + 2] = q(f(b)); d.data[i + 3] = 255;
      }
      x.putImageData(d, 0, 0);
      resolve(c.toDataURL('image/png'));
    };
    img.onerror = () => resolve('');
    img.src = dataUrl;
  });
}

/** An avatar box: the Roblox face, or one of the comfy animals when the account has one picked. */
function avatarEl(a, small = false) {
  const pet = a.pet || (a.avatar ? 0 : 1);
  const el = h('div', { class: `avatar t${a.tag || 0}${pet ? ` pet pet${pet}` : ''}${small ? ' sm' : ''}` });
  if (!pet) el.style.backgroundImage = `url("${a.avatar}")`;
  return el;
}

/* ── sound ────────────────────────────────────────────────── */

const THEMES = [['cocoa', 'Cocoa', ['#3b2e2a', '#a9744a', '#9ad1a1']], ['matcha', 'Matcha', ['#2b3a30', '#b59a63', '#ffd98a']],
  ['sakura', 'Sakura', ['#43303a', '#d99aa6', '#f4a582']], ['midnight', 'Midnight', ['#262b42', '#7d7fb8', '#b9a2e0']]];

function applySfx() {
  const s = state.data.settings;
  SFX.configure({ enabled: s.sfx, volume: s.sfxVol, music: s.music !== false, musicVolume: s.musicVol ?? 0.4 });
  $('sfx-icon').src = `assets/art/icon-${s.sfx ? 'volume' : 'mute'}.png`;
  $('sfx-vol').value = Math.round(s.sfxVol * 100);
  $('music-icon').src = `assets/art/icon-${s.music !== false ? 'star' : 'mute'}.png`;
  $('music-vol').value = Math.round((s.musicVol ?? 0.4) * 100);
  document.documentElement.dataset.theme = THEMES.some(t => t[0] === s.theme) ? s.theme : 'cocoa';
}
document.addEventListener('pointerdown', () => SFX.unlock(), { once: true });
document.addEventListener('mouseover', e => {
  const t = e.target.closest && e.target.closest('.btn, .chip, .rail-btn, .pick, .game-pick, .win-btn, .tb-btn');
  if (t && t !== document.__hov) { document.__hov = t; SFX.play('hover', { vol: 0.35 }); }
});
document.addEventListener('click', e => {
  const t = e.target.closest && e.target.closest('button');
  if (!t) return;
  const s = t.dataset.sfx;
  if (s === 'none') return;
  SFX.play(s || 'tap');
});
document.addEventListener('input', e => { if (e.target.matches('input[type=text], input[type=password]') && e.inputType) SFX.play('type', { vol: 0.3, jitter: 0.12 }); });

/* ── navigation ───────────────────────────────────────────── */

function show(view) {
  state.view = view;
  for (const b of document.querySelectorAll('.rail-btn')) b.classList.toggle('on', b.dataset.view === view);
  for (const v of document.querySelectorAll('.view')) v.classList.toggle('hidden', v.id !== `view-${view}`);
  render();
}
for (const b of document.querySelectorAll('.rail-btn')) b.addEventListener('click', () => show(b.dataset.view));
for (const b of document.querySelectorAll('[data-win]')) b.addEventListener('click', () => api.win(b.dataset.win));

/* ── modal ────────────────────────────────────────────────── */

function modal(title, body, actions) {
  $('modal-title').textContent = title;
  const mb = $('modal-body'); mb.replaceChildren(...[].concat(body));
  const ma = $('modal-actions'); ma.replaceChildren(...actions);
  $('modal').classList.remove('hidden');
  SFX.play('open');
  const first = mb.querySelector('input'); if (first) first.focus();
}
function closeModal() { $('modal').classList.add('hidden'); }
$('modal').addEventListener('mousedown', e => { if (e.target === $('modal')) closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('modal').classList.contains('hidden')) closeModal(); });

/* ── data helpers ─────────────────────────────────────────── */

const settings = () => state.data.settings;
const acct = id => state.data.accounts.find(a => a.id === id);
const currentGame = () => state.data.games.find(g => g.placeId === settings().currentGame);

function launchRequest(accountId) {
  const place = settings().currentGame;
  if (!place) { toast('Pick a game first.', { err: true }); show('accounts'); return null; }
  const server = L.parseServerInput(settings().server);
  if (!server) { toast(errText('bad-server'), { err: true }); return null; }
  return { accountId, placeId: place, server };
}

async function play(a) {
  const req = launchRequest(a.id);
  if (!req || state.busy.has(a.id)) return;
  state.busy.add(a.id); render();
  const r = await api.launch(req);
  state.busy.delete(a.id);
  if (!r.ok) {
    if (r.error === 'signed-out') { a.status = 'signed-out'; save(); }
    toast(errText(r.error), { err: true });
    render();
    return;
  }
  SFX.play('launch');
  const g = currentGame();
  a.lastPlayedAt = Date.now();
  state.data.history.unshift({ at: Date.now(), accountId: a.id, accountName: a.name, placeId: req.placeId, gameName: g ? g.name : '', mode: req.server.mode });
  state.data.history = state.data.history.slice(0, 100);
  save();
  toast(`Starting Roblox as ${a.name}…`);
  render();
}

async function openWindow(a) {
  const r = await api.account.openWindow(a.id, settings().currentGame || null);
  if (!r.ok) toast(errText(r.error), { err: true });
}

/* ── accounts view ────────────────────────────────────────── */

function renderHero() {
  const { accounts } = state.data;
  const hr = new Date().getHours();
  $('hero-title').textContent = hr < 5 ? 'Still up?' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  const ok = accounts.filter(a => a.status !== 'signed-out').length;
  $('hero-sub').textContent = accounts.length ? `${accounts.length} cubb${accounts.length === 1 ? 'y' : 'ies'} · ${ok} signed in` : 'Your cubbies are waiting.';
}

function renderAccounts() {
  const { accounts } = state.data;
  renderHero();
  // group chips
  const groups = [...new Set(accounts.map(a => a.group).filter(Boolean))].sort();
  if (state.group && !groups.includes(state.group)) state.group = '';
  const chips = $('groups');
  chips.replaceChildren(...(groups.length ? [['', 'All'], ...groups.map(g => [g, g])] : []).map(([v, label]) =>
    h('button', { class: `chip${state.group === v ? ' on' : ''}`, 'data-sfx': 'select', text: label, onclick: () => { state.group = v; render(); } })));

  // launch bar
  const g = currentGame();
  $('game-name').textContent = g ? g.name || `Place ${g.placeId}` : 'No game chosen';
  $('game-sub').textContent = g ? `Place ${g.placeId}` : 'Pick one to play';
  $('game-icon').style.backgroundImage = g && g.icon ? `url("${g.icon}")` : '';
  if (document.activeElement !== $('server')) $('server').value = settings().server;
  $('launchbar').classList.toggle('hidden', !accounts.length);
  $('groups').classList.toggle('hidden', !accounts.length);

  // cells
  const q = state.query.trim().toLowerCase();
  const shown = accounts.filter(a => (!state.group || a.group === state.group) &&
    (!q || [a.name, a.displayName, a.group, a.note].some(s => (s || '').toLowerCase().includes(q))));
  $('grid').replaceChildren(...shown.map(cell));
  $('empty').classList.toggle('hidden', accounts.length > 0);
}

function cell(a) {
  const out = a.status === 'signed-out';
  const busy = state.busy.has(a.id);
  return h('div', { class: `cell${out ? ' signed-out' : ''}` },
    h('div', { style: 'position:relative' },
      avatarEl(a),
      h('span', { class: 'dot', title: out ? 'Signed out' : 'Signed in' })),
    h('div', { class: 'plate' },
      h('b', { text: a.displayName || a.name }),
      h('small', { text: '@' + a.name })),
    h('div', { class: 'row' }, a.group ? h('span', { class: 'badge', text: a.group }) : null),
    h('div', { class: 'note', text: a.note || '' }),
    h('div', { class: 'actions' },
      out
        ? btn('Sign in again', 'key', () => reSignIn(a), 'small primary play')
        : h('button', { class: 'btn small primary play', 'data-sfx': 'none', disabled: busy, onclick: () => play(a) }, icon('play'), h('span', { text: busy ? 'Starting…' : 'Play' })),
      h('button', { class: 'btn small square', title: 'Open a Roblox window as this account', 'aria-label': 'Open window', onclick: () => openWindow(a) }, icon('window')),
      h('button', { class: 'btn small square', title: 'Edit', 'aria-label': 'Edit', onclick: () => editAccount(a) }, icon('edit'))));
}

$('search').addEventListener('input', e => { state.query = e.target.value; renderAccounts(); });
$('server').addEventListener('input', e => { settings().server = e.target.value.slice(0, 160); save(); });
$('game-pick').addEventListener('click', pickGame);

async function addAccount() {
  const r = await api.account.add();
  if (!r.ok) { if (r.error !== 'cancelled') toast(errText(r.error), { err: true }); return; }
  const dupe = state.data.accounts.find(a => a.userId === r.userId);
  if (dupe) {
    await api.account.remove(r.id);   // keep the existing cubby; drop the duplicate session
    toast(`${r.name} already has a cubby.`, { err: true });
    return;
  }
  const a = {
    id: r.id, userId: r.userId, name: r.name, displayName: r.displayName, avatar: await pixelate(r.avatar),
    group: '', tag: 0, pet: 0, note: '', status: 'ok', addedAt: Date.now(), lastPlayedAt: 0,
  };
  state.data.accounts.push(a);
  save(); render();
  SFX.play('on');
  toast(`${r.name} moved in.`);
}

async function reSignIn(a) {
  const r = await api.account.add();
  if (!r.ok) { if (r.error !== 'cancelled') toast(errText(r.error), { err: true }); return; }
  if (r.userId !== a.userId) {
    await api.account.remove(r.id);
    toast(`That was ${r.name}, not ${a.name}.`, { err: true });
    return;
  }
  // the fresh login lives in the new partition, so the new id replaces the old one
  const old = a.id;
  a.id = r.id; a.status = 'ok'; a.avatar = (await pixelate(r.avatar)) || a.avatar;
  await api.account.remove(old);
  save(); render();
  toast(`${a.name} is signed in again.`);
}

function editAccount(a) {
  const name = h('input', { class: 'input', type: 'text', maxlength: 40, value: a.group || '', placeholder: 'Group (for example: alts)' });
  const note = h('input', { class: 'input', type: 'text', maxlength: 120, value: a.note || '', placeholder: 'A little note' });
  let tag = a.tag || 0;
  let pet = a.pet || 0;
  const tags = h('div', { class: 'tags' });
  const drawTags = () => tags.replaceChildren(...[0, 1, 2, 3, 4, 5].map(i =>
    h('button', { class: `tagpick${i === tag ? ' on' : ''}`, style: `background:var(--tag${i})`, 'aria-label': `Colour ${i}`, 'data-sfx': 'select', onclick: () => { tag = i; drawTags(); } })));
  drawTags();
  const pets = h('div', { class: 'tags pets' });
  const drawPets = () => pets.replaceChildren(...[0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => {
    const b = h('button', { class: `petpick${i === pet ? ' on' : ''}`, 'aria-label': i ? `Animal ${i}` : 'Roblox face', title: i ? '' : 'Roblox face', 'data-sfx': 'select', onclick: () => { pet = i; drawPets(); } });
    if (i) b.classList.add('avatar', 'pet', `pet${i}`, 'sm'); else b.append(icon('accounts'));
    return b;
  }));
  drawPets();
  modal(a.displayName || a.name, [
    h('label', { text: 'Group' }), name,
    h('label', { text: 'Note' }), note,
    h('label', { text: 'Avatar' }), pets,
    h('label', { text: 'Colour' }), tags,
  ], [
    btn('Remove', 'trash', () => confirmRemove(a), 'danger'),
    btn('Refresh', 'refresh', async () => { closeModal(); await refresh(a, true); }),
    btn('Save', 'check', () => {
      a.group = name.value.trim().slice(0, 40); a.note = note.value.trim().slice(0, 120); a.tag = tag; a.pet = pet;
      save(); closeModal(); render();
    }, 'primary'),
  ]);
}

function confirmRemove(a) {
  modal(`Remove ${a.name}?`, [h('p', { class: 'sub', text: "This signs the account out of Cubby and deletes its private login from this PC. Your Roblox account itself isn't touched." })], [
    btn('Keep it', null, closeModal),
    btn('Remove', 'trash', async () => {
      await api.account.remove(a.id);
      state.data.accounts = state.data.accounts.filter(x => x !== a);
      save(); closeModal(); render(); SFX.play('remove');
    }, 'danger'),
  ]);
}

async function refresh(a, verbose) {
  const r = await api.account.refresh(a.id);
  if (!r.ok) { if (verbose) toast(errText(r.error), { err: true }); return; }
  a.status = r.status;
  if (r.status === 'ok') {
    a.name = r.name; a.displayName = r.displayName;
    const av = await pixelate(r.avatar); if (av) a.avatar = av;
  }
  save(); render();
  if (verbose) toast(r.status === 'ok' ? 'Up to date.' : errText('signed-out'));
}

/* ── games view ───────────────────────────────────────────── */

function pickGame() {
  const games = state.data.games;
  if (!games.length) { toast('Add a game first.'); show('games'); return; }
  modal('Choose a game', h('div', { class: 'pick-list' }, games.map(g =>
    h('button', { class: 'pick', 'data-sfx': 'select', onclick: () => { settings().currentGame = g.placeId; save(); closeModal(); render(); } },
      h('span', { class: 'game-icon', style: g.icon ? `background-image:url("${g.icon}");width:40px;height:40px` : 'width:40px;height:40px' }),
      h('span', { class: 'game-text' }, h('b', { text: g.name || `Place ${g.placeId}` }), h('small', { text: g.placeId }))))),
  [btn('Close', null, closeModal)]);
}

function renderGames() {
  const list = $('game-list');
  if (!state.data.games.length) { list.replaceChildren(h('p', { class: 'sub', text: 'No games yet. Add one above.' })); return; }
  list.replaceChildren(...state.data.games.map(g => {
    const on = settings().currentGame === g.placeId;
    return h('div', { class: 'item frame' },
      h('div', { class: 'game-icon', style: g.icon ? `background-image:url("${g.icon}")` : '' }),
      h('div', { class: 'text' }, h('b', { text: g.name || `Place ${g.placeId}` }), h('small', { text: `Place ${g.placeId}` })),
      btn(on ? 'In use' : 'Use', on ? 'check' : 'star', () => { settings().currentGame = g.placeId; save(); render(); }, `small${on ? ' primary' : ''}`),
      btn('Play as…', 'play', () => playAs(g), 'small'),
      h('button', { class: 'btn small square', 'aria-label': 'Remove game', onclick: () => {
        state.data.games = state.data.games.filter(x => x !== g);
        if (settings().currentGame === g.placeId) settings().currentGame = '';
        save(); render(); SFX.play('remove');
      } }, icon('trash')));
  }));
}

function playAs(g) {
  const accounts = state.data.accounts.filter(a => a.status !== 'signed-out');
  if (!accounts.length) { toast('No signed-in accounts yet.', { err: true }); return; }
  modal(`Play ${g.name || g.placeId} as…`, h('div', { class: 'pick-list' }, accounts.map(a =>
    h('button', { class: 'pick', 'data-sfx': 'select', onclick: () => { closeModal(); settings().currentGame = g.placeId; save(); play(a); } },
      avatarEl(a, true),
      h('span', { class: 'game-text' }, h('b', { text: a.displayName || a.name }), h('small', { text: '@' + a.name }))))),
  [btn('Close', null, closeModal)]);
}

async function addGame() {
  const input = $('game-input');
  const r = await api.game.lookup(input.value);
  if (!r.ok) { toast(r.error === 'bad-place' ? "That doesn't look like a game link or place ID." : errText(r.error), { err: true }); return; }
  if (state.data.games.some(g => g.placeId === r.placeId)) { toast('Already in your list.'); return; }
  state.data.games.push({ placeId: r.placeId, name: r.name || '', icon: r.icon || '', note: '' });
  if (!settings().currentGame) settings().currentGame = r.placeId;
  input.value = '';
  save(); render(); SFX.play('on');
}
$('btn-game-add').addEventListener('click', addGame);
$('game-input').addEventListener('keydown', e => { if (e.key === 'Enter') addGame(); });

/* ── history ──────────────────────────────────────────────── */

function renderHistory() {
  const hs = state.data.history;
  $('history-sub').textContent = hs.length ? `Your last ${hs.length} launches.` : 'Nothing yet. Press Play on a cubby.';
  $('history-list').replaceChildren(...hs.map(e => h('div', { class: 'item frame' },
    h('div', { class: 'text' },
      h('b', { text: `${e.accountName} → ${e.gameName || e.placeId}` }),
      h('small', { text: `${new Date(e.at).toLocaleString()} · ${e.mode === 'public' ? 'any server' : e.mode === 'job' ? 'specific server' : 'private server'}` })))));
}

/* ── settings ─────────────────────────────────────────────── */

function renderThemes() {
  $('themes').replaceChildren(...THEMES.map(([id, label, sw]) =>
    h('button', { class: `theme${settings().theme === id ? ' on' : ''}`, 'data-sfx': 'select', onclick: () => { settings().theme = id; save(); applySfx(); renderThemes(); } },
      h('div', { class: 'sw' }, sw.map(c => { const i = h('i'); i.style.background = c; return i; })), label)));
}

function renderSettings() {
  renderThemes();
  $('lock-sub').textContent = state.hasLock ? 'A password is set. Cubby asks for it when it opens.' : 'Ask for a password when Cubby opens.';
  $('btn-lock-set').querySelector('span').textContent = state.hasLock ? 'Change password' : 'Set password';
  $('btn-lock-clear').classList.toggle('hidden', !state.hasLock);
  $('autolock').classList.toggle('hidden', !state.hasLock);
  for (const c of document.querySelectorAll('[data-min]')) c.classList.toggle('on', Number(c.dataset.min) === settings().autoLockMinutes);
  $('btn-lock').classList.toggle('hidden', !state.hasLock);
}

$('btn-music').addEventListener('click', () => { settings().music = settings().music === false; applySfx(); save(); SFX.play('tap'); });
$('music-vol').addEventListener('input', e => { settings().musicVol = Number(e.target.value) / 100; applySfx(); save(); });
$('btn-sfx').addEventListener('click', () => { settings().sfx = !settings().sfx; applySfx(); save(); SFX.play('tap'); });
$('sfx-vol').addEventListener('input', e => { settings().sfxVol = Number(e.target.value) / 100; applySfx(); save(); });
$('sfx-vol').addEventListener('change', () => SFX.play('pop'));
for (const c of document.querySelectorAll('[data-min]')) c.addEventListener('click', () => { settings().autoLockMinutes = Number(c.dataset.min); save(); renderSettings(); resetIdle(); });

function passwordModal(title, fields, onSubmit) {
  const inputs = fields.map(f => h('input', { class: 'input', type: 'password', maxlength: 128, placeholder: f, autocomplete: 'off' }));
  const err = h('p', { class: 'error hidden' });
  const submit = async () => {
    const r = await onSubmit(inputs.map(i => i.value));
    if (r.ok) { closeModal(); return; }
    err.textContent = r.error === 'short' ? 'Use at least 4 characters.' : r.error === 'mismatch' ? "Those don't match." : errText(r.error);
    err.classList.remove('hidden'); SFX.play('error');
  };
  inputs.forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') submit(); }));
  modal(title, [...inputs, err], [btn('Cancel', null, closeModal), btn('Save', 'check', submit, 'primary')]);
}

$('btn-lock-set').addEventListener('click', () => {
  const fields = state.hasLock ? ['Current password', 'New password', 'New password again'] : ['New password', 'New password again'];
  passwordModal(state.hasLock ? 'Change password' : 'Set a password', fields, async v => {
    const old = state.hasLock ? v[0] : undefined, [p1, p2] = state.hasLock ? v.slice(1) : v;
    if (p1.length < 4) return { ok: false, error: 'short' };
    if (p1 !== p2) return { ok: false, error: 'mismatch' };
    const r = await api.lock.set(p1, old);
    if (r.ok) { state.hasLock = true; renderSettings(); SFX.play('lock'); resetIdle(); }
    return r;
  });
});
$('btn-lock-clear').addEventListener('click', () => passwordModal('Remove the lock', ['Current password'], async v => {
  const r = await api.lock.clear(v[0]);
  if (r.ok) { state.hasLock = false; settings().autoLockMinutes = 0; save(); renderSettings(); SFX.play('unlock'); }
  return r;
}));

/* ── lock screen and idle lock ────────────────────────────── */

let idleTimer = 0;
function resetIdle() {
  clearTimeout(idleTimer);
  const m = settings().autoLockMinutes;
  if (state.hasLock && m > 0) idleTimer = setTimeout(lockNow, m * 60000);
}
['pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, resetIdle, true));

async function lockNow() {
  if (!state.hasLock) return;
  const r = await api.lock.now();
  if (!r.ok) return;
  clearTimeout(saveTimer); clearTimeout(idleTimer);
  state.data = { accounts: [], games: [], history: [], settings: state.data.settings };   // nothing stays in memory behind the lock screen
  closeModal(); $('toast').classList.add('hidden');
  render();
  $('lock-input').value = ''; $('lock-error').classList.add('hidden');
  $('lockscreen').classList.remove('hidden');
  SFX.play('lock');
  $('lock-input').focus();
}
$('btn-lock').addEventListener('click', lockNow);

async function tryUnlock() {
  const b = $('btn-unlock'); b.disabled = true;
  const r = await api.lock.unlock($('lock-input').value);
  b.disabled = false;
  if (!r.ok) {
    $('lock-error').textContent = errText(r.error); $('lock-error').classList.remove('hidden');
    const card = document.querySelector('.lock-card'); card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake');
    SFX.play('error'); $('lock-input').select();
    return;
  }
  $('lockscreen').classList.add('hidden');
  SFX.play('unlock');
  await loadData();
  resetIdle();
}
$('btn-unlock').addEventListener('click', tryUnlock);
$('lock-input').addEventListener('keydown', e => { if (e.key === 'Enter') tryUnlock(); });

/* ── boot ─────────────────────────────────────────────────── */

function render() {
  renderAccounts();
  if (state.view === 'games') renderGames();
  if (state.view === 'history') renderHistory();
  if (state.view === 'settings') renderSettings();
  applySfx();
}

async function loadData() {
  const r = await api.data.load();
  if (r.ok && r.data) state.data = r.data;
  render();
  // quietly check which accounts are still signed in
  for (const a of state.data.accounts) refresh(a, false);
}

$('btn-add').addEventListener('click', addAccount);
$('btn-add-empty').addEventListener('click', addAccount);

(async () => {
  const s = await api.lock.status();
  state.hasLock = !!(s && s.hasLock);
  if (s && !s.unlocked) {
    renderSettings();
    $('lockscreen').classList.remove('hidden');
    $('lock-input').focus();
  } else {
    await loadData();
  }
  renderSettings();
  resetIdle();
})();
