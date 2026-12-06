'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const on = (channel) => (cb) => {
  const handler = (_e, payload) => cb(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

contextBridge.exposeInMainWorld('doubao', {
  flags: {
    shots: process.argv.includes('--shots'),
    smoke: process.argv.includes('--smoke'),
  },
  info: () => ipcRenderer.invoke('app:info'),

  acp: {
    ensure: () => ipcRenderer.invoke('acp:ensure'),
    listSessions: () => ipcRenderer.invoke('acp:listSessions'),
    newSession: () => ipcRenderer.invoke('acp:newSession'),
    loadSession: (id) => ipcRenderer.invoke('acp:loadSession', id),
    prompt: (text) => ipcRenderer.invoke('acp:prompt', { text }),
    cancel: () => ipcRenderer.invoke('acp:cancel'),
    setConfig: (configId, value) => ipcRenderer.invoke('acp:setConfig', { configId, value }),
    setMode: (modeId) => ipcRenderer.invoke('acp:setMode', { modeId }),
    permissionResult: (id, optionId, allow) => ipcRenderer.invoke('acp:permissionResult', { id, optionId, allow }),
  },

  cli: {
    authStatus: () => ipcRenderer.invoke('cli:authStatus'),
    loginStart: () => ipcRenderer.invoke('cli:loginStart'),
  },

  onUpdate: on('acp:update'),
  onReady: on('acp:ready'),
  onPermission: on('acp:permission'),
  onLog: on('acp:log'),
  onExit: on('acp:exit'),
  onPromptStart: on('acp:prompt-start'),
  onPromptEnd: on('acp:prompt-end'),
});
