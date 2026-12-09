import { contextBridge, ipcRenderer } from "electron";

export interface DesktopPrefs {
  autoLaunch: boolean;
  autoTakeoverOnLaunch: boolean;
  systemNotifications: boolean;
}

export interface MirageDesktopBridge {
  platform: NodeJS.Platform;
  version():Promise<string>;
  checkUpdate():Promise<{latest:string; available:boolean;ready?:boolean}|{error:string}>;
  downloadUpdate(version:string):Promise<'ready'|'saved'|{error:string}>;
  installUpdate(version:string):Promise<'ready'|'busy'|'installing'|'installFailed'>;
  getConnection(): Promise<{ baseUrl: string; adminToken: string; port: number; mode: "deck" | "tray" }>;
  showTray(): Promise<void>;
  manageBridge(): Promise<void>;
  setLanguage(lang:"zh"|"en"): Promise<void>;
  routesChanged(): Promise<void>;
  openDeck(): Promise<void>;
  hideWindow(): Promise<void>;
  quitApp(): Promise<void>;
  getPrefs(): Promise<DesktopPrefs>;
  setPrefs(patch: Partial<DesktopPrefs>): Promise<DesktopPrefs>;
  onNavigate(cb: (page: string) => void): () => void;
  onOpenDiagnostics(cb: () => void): () => void;
  onRefreshState(cb: () => void): () => void;
}

// Native notifications can open the first window before React subscribes.
let pendingPage: string | undefined;
let navigate: ((page: string) => void) | undefined;
let pendingDiagnostics=false;
let diagnostics:(()=>void)|undefined;
ipcRenderer.on("mirage:navigate", (_event,page:string)=>{if(navigate)navigate(page);else pendingPage=page});
ipcRenderer.on("mirage:open-diagnostics",()=>{if(diagnostics)diagnostics();else pendingDiagnostics=true});
const api: MirageDesktopBridge = {
  platform: process.platform,
  version: () => ipcRenderer.invoke("mirage:version"),
  checkUpdate: () => ipcRenderer.invoke("mirage:check-update"),
  downloadUpdate: version => ipcRenderer.invoke("mirage:download-update",version),
  installUpdate: version => ipcRenderer.invoke("mirage:install-update",version),
  getConnection: () => ipcRenderer.invoke("mirage:get-connection"),
  showTray: () => ipcRenderer.invoke("mirage:show-tray"),
  manageBridge: () => ipcRenderer.invoke("mirage:manage"),
  routesChanged: () => ipcRenderer.invoke("mirage:routes-changed"),
  setLanguage: lang => ipcRenderer.invoke("mirage:language", lang),
  openDeck: () => ipcRenderer.invoke("mirage:open-deck"),
  hideWindow: () => ipcRenderer.invoke("mirage:hide-window"),
  quitApp: () => ipcRenderer.invoke("mirage:quit-app"),
  getPrefs: () => ipcRenderer.invoke("mirage:get-prefs"),
  setPrefs: (patch: Partial<DesktopPrefs>) => ipcRenderer.invoke("mirage:set-prefs", patch),
  onNavigate: cb => {
    navigate=cb;
    if(pendingPage){cb(pendingPage);pendingPage=undefined}
    return ()=>{if(navigate===cb)navigate=undefined};
  },
  onOpenDiagnostics: cb => {
    diagnostics=cb;
    if(pendingDiagnostics){pendingDiagnostics=false;cb()}
    return ()=>{if(diagnostics===cb)diagnostics=undefined};
  },
  onRefreshState: cb => {
    const handler = () => cb();
    ipcRenderer.on("mirage:refresh-state", handler);
    return () => ipcRenderer.removeListener("mirage:refresh-state", handler);
  },
};

contextBridge.exposeInMainWorld("mirageDesktop", api);
