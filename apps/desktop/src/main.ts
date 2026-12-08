import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, Tray } from "electron";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createMirageServer } from "@agy-mirage/core";

type MirageServer = ReturnType<typeof createMirageServer>;

const __dirname = dirname(fileURLToPath(import.meta.url));
const UI_DIST_INDEX = join(__dirname, "../../../packages/ui/dist/index.html");
const UI_DEV_URL = process.env.MIRAGE_UI_DEV_URL;
const PORT = Number(process.env.MIRAGE_PORT || 18765);

let mirage: MirageServer | null = null;
let deckWindow: BrowserWindow | null = null;
let trayWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;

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
  if (!existsSync(UI_DIST_INDEX)) {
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
  void win.loadFile(UI_DIST_INDEX, { query: { mode } });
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
  if (mirage) {
    const status = mirage.takeover.status();
    if (status.status === "bridged") {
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
  isQuitting = true;
  await mirage?.stop();
  app.quit();
}

function setupTray(): void {
  tray = new Tray(createTrayIcon());
  tray.setToolTip("Mirage — GenAI Gateway for Antigravity");
  tray.on("click", () => toggleTrayPopover());
  tray.on("right-click", () => {
    const menu = Menu.buildFromTemplate([
      { label: "打开 Mirage 控制台", click: () => createDeckWindow() },
      { label: "切换极速浮层", click: () => toggleTrayPopover() },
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
}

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
      dataDir: process.env.MIRAGE_DATA_DIR,
    });
    await mirage.start();

    setupIpc();
    setupTray();
    createDeckWindow();

    app.on("activate", () => createDeckWindow());
  }).catch(err => {
    console.error("[mirage-desktop] startup failed:", err);
    app.exit(1);
  });
}

app.on("before-quit", () => {
  isQuitting = true;
});
