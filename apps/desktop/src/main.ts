import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, shell, Tray } from "electron";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createMirageServer } from "@agy-mirage/core";

type MirageServer = ReturnType<typeof createMirageServer>;

export interface DesktopPrefs {
  autoLaunch: boolean;
  autoTakeoverOnLaunch: boolean;
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const UI_DEV_URL = process.env.MIRAGE_UI_DEV_URL;
const PORT = Number(process.env.MIRAGE_PORT || 18765);
const DATA_DIR = process.env.MIRAGE_DATA_DIR || join(homedir(), ".agy-mirage");
const PREFS_PATH = join(DATA_DIR, "desktop-prefs.json");

let mirage: MirageServer | null = null;
let deckWindow: BrowserWindow | null = null;
let trayWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let quitConfirmed = false;
let quitPromptOpen = false;

function getUiDistIndex(): string {
  return app.isPackaged
    ? join(process.resourcesPath, "ui", "index.html")
    : join(__dirname, "../../../packages/ui/dist/index.html");
}

function readDesktopPrefs(): DesktopPrefs {
  const defaults: DesktopPrefs = { autoLaunch: false, autoTakeoverOnLaunch: false };
  try {
    if (existsSync(PREFS_PATH)) {
      const parsed = JSON.parse(readFileSync(PREFS_PATH, "utf8")) as Partial<DesktopPrefs>;
      defaults.autoLaunch = Boolean(parsed.autoLaunch);
      defaults.autoTakeoverOnLaunch = Boolean(parsed.autoTakeoverOnLaunch);
    }
  } catch {
    // Fall back to safe defaults if prefs file is unreadable
  }
  if (app.isPackaged) {
    try {
      defaults.autoLaunch = Boolean(app.getLoginItemSettings().openAtLogin);
    } catch {
      // Ignore login-item query failures on unsupported platforms
    }
  }
  return defaults;
}

function updateDesktopPrefs(patch: Partial<DesktopPrefs>): DesktopPrefs {
  const current = readDesktopPrefs();
  const next: DesktopPrefs = {
    autoLaunch: typeof patch.autoLaunch === "boolean" ? patch.autoLaunch : current.autoLaunch,
    autoTakeoverOnLaunch: typeof patch.autoTakeoverOnLaunch === "boolean"
      ? patch.autoTakeoverOnLaunch
      : current.autoTakeoverOnLaunch,
  };
  try {
    mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
    writeFileSync(PREFS_PATH, JSON.stringify(next, null, 2) + "\n", { mode: 0o600 });
  } catch (err) {
    console.error("[mirage-desktop] failed to save desktop prefs:", err);
  }
  if (typeof patch.autoLaunch === "boolean") {
    try {
      app.setLoginItemSettings({
        openAtLogin: next.autoLaunch,
        openAsHidden: true,
      });
    } catch (err) {
      console.error("[mirage-desktop] failed to update login item settings:", err);
    }
  }
  return next;
}

function attachExternalLinkHandler(win: BrowserWindow): void {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });
}

function createTrayIcon(): Electron.NativeImage {
  // Zero-G Horizon 18x18 monochrome template icon (levitating orb + horizon arc)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="1.9">
    <circle cx="12" cy="9.2" r="4.1" fill="black"/>
    <circle cx="17.8" cy="6.2" r="1.4" fill="black" stroke="none"/>
    <path d="M3.8 17.6C8.2 13.8 15.8 13.8 20.2 17.6" stroke-linecap="round"/>
  </svg>`;
  const img = nativeImage.createFromDataURL(`data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`);
  img.setTemplateImage(true);
  return img;
}

function loadUi(win: BrowserWindow, mode: "deck" | "tray"): void {
  if (UI_DEV_URL) {
    const url = new URL(UI_DEV_URL);
    url.searchParams.set("mode", mode);
    void win.loadURL(url.toString());
    return;
  }
  const uiIndex = getUiDistIndex();
  if (!existsSync(uiIndex)) {
    void win.loadURL(
      `data:text/html;charset=utf-8,${encodeURIComponent(
        `<body style="font-family:-apple-system,sans-serif;padding:24px;background:#0d1017;color:#e5e7eb">
          <h3>Mirage UI not built</h3>
          <p>Run <code>npm run build --workspace=@agy-mirage/ui</code> first.</p>
        </body>`,
      )}`,
    );
    return;
  }
  void win.loadFile(uiIndex, { query: { mode } });
}

function createDeckWindow(): BrowserWindow {
  if (deckWindow && !deckWindow.isDestroyed()) {
    deckWindow.show();
    deckWindow.focus();
    return deckWindow;
  }
  deckWindow = new BrowserWindow({
    width: 1040,
    height: 700,
    minWidth: 880,
    minHeight: 580,
    title: "Mirage — Universal GenAI Gateway for Antigravity",
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    trafficLightPosition: process.platform === "darwin" ? { x: 18, y: 30 } : undefined,
    vibrancy: process.platform === "darwin" ? "under-window" : undefined,
    backgroundColor: "#0d1017",
    show: false,
    webPreferences: {
      preload: join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  attachExternalLinkHandler(deckWindow);
  loadUi(deckWindow, "deck");
  deckWindow.once("ready-to-show", () => deckWindow?.show());
  deckWindow.on("close", event => {
    if (!isQuitting) {
      event.preventDefault();
      deckWindow?.hide();
    }
  });
  return deckWindow;
}

function toggleTrayPopover(): void {
  if (!tray) return;
  if (trayWindow && !trayWindow.isDestroyed() && trayWindow.isVisible()) {
    trayWindow.hide();
    return;
  }
  if (!trayWindow || trayWindow.isDestroyed()) {
    trayWindow = new BrowserWindow({
      width: 368,
      height: 460,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      frame: false,
      transparent: false,
      backgroundColor: "#0d1017",
      alwaysOnTop: true,
      skipTaskbar: true,
      show: false,
      webPreferences: {
        preload: join(__dirname, "preload.cjs"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    attachExternalLinkHandler(trayWindow);
    loadUi(trayWindow, "tray");
    trayWindow.on("blur", () => trayWindow?.hide());
  }
  const bounds = tray.getBounds();
  const x = Math.round(bounds.x + bounds.width / 2 - 184);
  const y = Math.round(bounds.y + bounds.height + 6);
  trayWindow.setPosition(Math.max(8, x), Math.max(8, y), false);
  trayWindow.show();
  trayWindow.focus();
}

async function requestQuit(): Promise<void> {
  if (quitConfirmed) {
    app.quit();
    return;
  }
  if (quitPromptOpen) return;
  quitPromptOpen = true;
  try {
    if (mirage) {
      let isBridged = false;
      try {
        isBridged = mirage.takeover.status().status === "bridged";
      } catch {
        isBridged = false;
      }
      if (isBridged) {
        const choice = await dialog.showMessageBox({
          type: "question",
          title: "退出 Mirage 前确认",
          message: "Antigravity 当前正由 Mirage 本地网关接管。",
          detail: "直接退出会导致 Antigravity 无法连接本地端口。建议先还原配置，或保持后台运行。",
          buttons: ["还原为接管前快照并退出", "直接退出", "取消"],
          defaultId: 0,
          cancelId: 2,
        });
        if (choice.response === 2) return;
        if (choice.response === 0) {
          try {
            mirage.takeover.restore("baseline");
          } catch (error) {
            await dialog.showMessageBox({
              type: "error",
              title: "还原配置失败",
              message: "无法还原 Antigravity 原始配置，Mirage 网关已保持在线以免中断连接。",
              detail: error instanceof Error ? error.message : String(error),
            });
            return;
          }
        }
      }
    }
    quitConfirmed = true;
    isQuitting = true;
    await mirage?.stop();
    app.quit();
  } finally {
    quitPromptOpen = false;
  }
}

function setupTray(): void {
  tray = new Tray(createTrayIcon());
  tray.setToolTip("Mirage — GenAI Gateway for Antigravity");
  tray.on("click", () => toggleTrayPopover());
  tray.on("right-click", () => {
    const prefs = readDesktopPrefs();
    const menu = Menu.buildFromTemplate([
      { label: "打开 Mirage 控制台", click: () => createDeckWindow() },
      { label: "切换极速浮层", click: () => toggleTrayPopover() },
      { type: "separator" },
      {
        label: "开机静默自启动",
        type: "checkbox",
        checked: prefs.autoLaunch,
        click: item => { updateDesktopPrefs({ autoLaunch: item.checked }); },
      },
      {
        label: "启动时自动接管 Antigravity",
        type: "checkbox",
        checked: prefs.autoTakeoverOnLaunch,
        click: item => { updateDesktopPrefs({ autoTakeoverOnLaunch: item.checked }); },
      },
      { type: "separator" },
      { label: "退出 Mirage", click: () => { void requestQuit(); } },
    ]);
    tray?.popUpContextMenu(menu);
  });
}

function setupIpc(): void {
  ipcMain.handle("mirage:get-connection", event => {
    const isTray = trayWindow && !trayWindow.isDestroyed() && event.sender === trayWindow.webContents;
    return {
      baseUrl: `http://127.0.0.1:${mirage?.port ?? PORT}`,
      adminToken: mirage?.adminToken ?? "",
      port: mirage?.port ?? PORT,
      mode: isTray ? "tray" : "deck",
    };
  });
  ipcMain.handle("mirage:open-deck", () => {
    trayWindow?.hide();
    createDeckWindow();
  });
  ipcMain.handle("mirage:hide-window", event => {
    BrowserWindow.fromWebContents(event.sender)?.hide();
  });
  ipcMain.handle("mirage:quit-app", () => requestQuit());
  ipcMain.handle("mirage:get-prefs", () => readDesktopPrefs());
  ipcMain.handle("mirage:set-prefs", (_event, patch: Partial<DesktopPrefs>) => updateDesktopPrefs(patch ?? {}));
}

process.on("uncaughtException", err => {
  console.error("[mirage-desktop] uncaughtException:", err);
});
process.on("unhandledRejection", reason => {
  console.error("[mirage-desktop] unhandledRejection:", reason);
});

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    createDeckWindow();
  });

  app.whenReady().then(async () => {
    const resolvedConfigPath =
      process.env.MIRAGE_CONFIG_PATH ??
      (app.isPackaged ? join(homedir(), ".gemini", "config", "config.json") : undefined);
    if (app.isPackaged && !process.env.MIRAGE_ALLOW_REAL_CONFIG) {
      process.env.MIRAGE_ALLOW_REAL_CONFIG = "1";
    }
    mirage = createMirageServer({
      port: PORT,
      watch: true,
      adminToken: process.env.MIRAGE_ADMIN_TOKEN,
      configPath: resolvedConfigPath,
      dataDir: DATA_DIR,
    });
    await mirage.start();

    const prefs = readDesktopPrefs();
    // Optional Auto-Takeover on Launch: only engages when slots exist and config is currently Official Direct
    if (prefs.autoTakeoverOnLaunch) {
      try {
        const routes = mirage.store.getRoutes();
        const status = mirage.takeover.status();
        if (routes.slots.length > 0 && status.status === "unmanaged") {
          mirage.takeover.takeover(routes, mirage.bridgeToken);
        }
      } catch (err) {
        console.warn("[mirage-desktop] auto-takeover on launch skipped:", err);
      }
    }

    setupIpc();
    setupTray();

    let launchedHidden = false;
    try {
      launchedHidden = Boolean(app.getLoginItemSettings().wasOpenedAsHidden);
    } catch {
      launchedHidden = false;
    }
    if (!launchedHidden) {
      createDeckWindow();
    }

    app.on("activate", () => createDeckWindow());
  }).catch(err => {
    console.error("[mirage-desktop] startup failed:", err);
    const msg = err instanceof Error ? err.message : String(err);
    const detail = /EADDRINUSE/i.test(msg)
      ? `本地端口 ${PORT} 已被其他进程占用。请关闭冲突进程或通过 MIRAGE_PORT 指定其他端口后重试。\n\n原始错误：${msg}`
      : msg;
    dialog.showErrorBox("Mirage 启动失败", detail);
    quitConfirmed = true;
    app.exit(1);
  });
}

app.on("before-quit", event => {
  if (!quitConfirmed) {
    event.preventDefault();
    void requestQuit();
  }
});
