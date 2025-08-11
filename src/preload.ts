import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('mnemo', {
  dump: () => ipcRenderer.invoke('mnemo-dump'),
  click: (path: string[]) => ipcRenderer.invoke('mnemo-click', path),
  hide: () => ipcRenderer.send('mnemo-hide'),
  onRefresh: (cb: () => void) => ipcRenderer.on('refresh-menu', cb),
});
