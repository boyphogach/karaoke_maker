import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('karaokeDesktop', {
  isDesktop: true,
  platform: process.platform,
  arch: process.arch,
  openYoutubeLogin: (): Promise<{ cookiesText: string; count: number }> =>
    ipcRenderer.invoke('youtube-login'),
});
