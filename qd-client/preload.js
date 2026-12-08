const { contextBridge, ipcRenderer: i } = require('electron');
contextBridge.exposeInMainWorld('api', {
  json: u => i.invoke('json', u), get: () => i.invoke('settings:get'), set: s => i.invoke('settings:set', s),
  pick: () => i.invoke('pickFolder'), open: d => i.invoke('openFolder', d), list: d => i.invoke('listMods', d),
  remove: (d, f) => i.invoke('removeMod', d, f), install: o => i.invoke('install', o),
  cfSearch: (q, o) => i.invoke('cf:search', q, o), cfInstall: o => i.invoke('cf:install', o), pack: o => i.invoke('pack', o),
  scan: () => i.invoke('scan'), folderInst: () => i.invoke('folderInst'), importPack: () => i.invoke('importPack')
});
