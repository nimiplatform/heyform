import { contextBridge, ipcRenderer } from 'electron';
import { installNimiElectronRuntimeBridge } from '@nimiplatform/kit/shell/electron/preload-cjs';

installNimiElectronRuntimeBridge({ contextBridge, ipcRenderer });

contextBridge.exposeInMainWorld('heyformNimiHost', {
  getConnection: () => ipcRenderer.invoke('heyform:get-connection'),
  getReconnectHint: () => ipcRenderer.invoke('heyform:get-reconnect-hint'),
  getSafetyState: () => ipcRenderer.invoke('heyform:get-safety-state'),
  setDestructiveUnlocked: (unlocked: boolean) =>
    ipcRenderer.invoke('heyform:set-destructive-unlocked', { unlocked }),
  testConnection: (input: {
    serverUrl: string;
    authMode: 'api-key' | 'cookie';
    credential: string;
  }) => ipcRenderer.invoke('heyform:test-connection', input),
  saveConnection: (input: {
    serverUrl: string;
    authMode: 'api-key' | 'cookie';
    credential: string;
    label?: string;
  }) => ipcRenderer.invoke('heyform:save-connection', input),
  openPublicForm: (url: string) => ipcRenderer.invoke('heyform:open-public-form', { url }),
  disconnect: () => ipcRenderer.invoke('heyform:disconnect'),
});
