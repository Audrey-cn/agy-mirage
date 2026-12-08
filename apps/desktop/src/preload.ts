import { contextBridge, ipcRenderer } from "electron";

export interface MirageDesktopBridge {
  platform: NodeJS.Platform;
  getConnection(): Promise<{ baseUrl: string; adminToken: string; port: number; mode: "deck" | "tray" }>;
  openDeck(): Promise<void>;
  hideWindow(): Promise<void>;
  quitApp(): Promise<void>;
}

const api: MirageDesktopBridge = {
  platform: process.platform,
  getConnection: () => ipcRenderer.invoke("mirage:get-connection"),
  openDeck: () => ipcRenderer.invoke("mirage:open-deck"),
  hideWindow: () => ipcRenderer.invoke("mirage:hide-window"),
  quitApp: () => ipcRenderer.invoke("mirage:quit-app"),
};

contextBridge.exposeInMainWorld("mirageDesktop", api);
