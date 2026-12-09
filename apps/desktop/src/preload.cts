import { contextBridge, ipcRenderer } from "electron";

export interface DesktopPrefs {
  autoLaunch: boolean;
  autoTakeoverOnLaunch: boolean;
  systemNotifications: boolean;
}

export interface MirageDesktopBridge {
  platform: NodeJS.Platform;
  getConnection(): Promise<{ baseUrl: string; adminToken: string; port: number; mode: "deck" | "tray" }>;
  openDeck(): Promise<void>;
  hideWindow(): Promise<void>;
  quitApp(): Promise<void>;
  getPrefs(): Promise<DesktopPrefs>;
  setPrefs(patch: Partial<DesktopPrefs>): Promise<DesktopPrefs>;
  onNavigate(cb: (page: string) => void): () => void;
  onOpenDiagnostics(cb: () => void): () => void;
  onRefreshState(cb: () => void): () => void;
}

const api: MirageDesktopBridge = {
  platform: process.platform,
  getConnection: () => ipcRenderer.invoke("mirage:get-connection"),
  openDeck: () => ipcRenderer.invoke("mirage:open-deck"),
  hideWindow: () => ipcRenderer.invoke("mirage:hide-window"),
  quitApp: () => ipcRenderer.invoke("mirage:quit-app"),
  getPrefs: () => ipcRenderer.invoke("mirage:get-prefs"),
  setPrefs: (patch: Partial<DesktopPrefs>) => ipcRenderer.invoke("mirage:set-prefs", patch),
  onNavigate: cb => {
    const handler = (_ev: Electron.IpcRendererEvent, page: string) => cb(page);
    ipcRenderer.on("mirage:navigate", handler);
    return () => ipcRenderer.removeListener("mirage:navigate", handler);
  },
  onOpenDiagnostics: cb => {
    const handler = () => cb();
    ipcRenderer.on("mirage:open-diagnostics", handler);
    return () => ipcRenderer.removeListener("mirage:open-diagnostics", handler);
  },
  onRefreshState: cb => {
    const handler = () => cb();
    ipcRenderer.on("mirage:refresh-state", handler);
    return () => ipcRenderer.removeListener("mirage:refresh-state", handler);
  },
};

contextBridge.exposeInMainWorld("mirageDesktop", api);
