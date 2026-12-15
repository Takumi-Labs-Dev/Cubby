'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const call = (channel, ...args) => ipcRenderer.invoke(channel, ...args);

// The only door between the UI and the rest of the computer. Every call is checked again in main.js.
contextBridge.exposeInMainWorld('cubby', {
  lock: {
    status: () => call('lock:status'),
    unlock: password => call('lock:unlock', password),
    set: (password, oldPassword) => call('lock:set', password, oldPassword),
    clear: password => call('lock:clear', password),
    now: () => call('lock:now'),
  },
  data: {
    load: () => call('data:load'),
    save: data => call('data:save', data),
  },
  account: {
    add: () => call('acct:add'),
    refresh: id => call('acct:refresh', id),
    remove: id => call('acct:remove', id),
    openWindow: (id, placeId) => call('acct:window', id, placeId),
  },
  game: { lookup: input => call('game:lookup', input) },
  launch: request => call('launch', request),
  win: cmd => ipcRenderer.send(`window-${cmd}`), // 'minimize' | 'maximize' | 'close'
});
