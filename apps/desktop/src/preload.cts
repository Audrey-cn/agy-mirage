import { contextBridge, ipcRenderer } from "electron";

export interface DesktopPrefs {
  autoLaunch: boolean;
  autoTakeoverOnLaunch: boolean;
}

export interface MirageDesktopBridge {
  platform: NodeJS.Platform;
  getConnection(): Promise<{ baseUrl: string; adminToken: string; port: number; mode: "deck" | "tray" }>;
  openDeck(): Promise<void>;
  hideWindow(): Promise<void>;
  quitApp(): Promise<void>;
  getPrefs(): Promise<DesktopPrefs>;
  setPrefs(patch: Partial<DesktopPrefs>): Promise<DesktopPrefs>;
}

const api: MirageDesktopBridge = {
  platform: process.platform,
  getConnection: () => ipcRenderer.invoke("mirage:get-connection"),
  openDeck: () => ipcRenderer.invoke("mirage:open-deck"),
  hideWindow: () => ipcRenderer.invoke("mirage:hide-window"),
  quitApp: () => ipcRenderer.invoke("mirage:quit-app"),
  getPrefs: () => ipcRenderer.invoke("mirage:get-prefs"),
  setPrefs: (patch: Partial<DesktopPrefs>) => ipcRenderer.invoke("mirage:set-prefs", patch),
};

contextBridge.exposeInMainWorld("mirageDesktop", api);
