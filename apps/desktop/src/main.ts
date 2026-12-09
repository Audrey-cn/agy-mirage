import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, Notification, shell, Tray } from "electron";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  createMirageServer,
  getMirageMcpStatus,
  installMirageMcpConfig,
  resolveAntigravityMcpConfigPath,
  uninstallMirageMcpConfig,
  type InspectorRecord,
} from "@agy-mirage/core";

type MirageServer = ReturnType<typeof createMirageServer>;

export interface DesktopPrefs {
  autoLaunch: boolean;
  autoTakeoverOnLaunch: boolean;
  systemNotifications: boolean;
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const UI_DEV_URL = process.env.MIRAGE_UI_DEV_URL;
const PORT = Number(process.env.MIRAGE_PORT || 18765);
const DATA_DIR = process.env.MIRAGE_DATA_DIR || join(homedir(), ".agy-mirage");
const PREFS_PATH = join(DATA_DIR, "desktop-prefs.json");
const LINUX_AUTOSTART_PATH = join(homedir(), ".config", "autostart", "mirage.desktop");
const NOTIFY_THROTTLE_MS = 60_000;
const execFileAsync = promisify(execFile);

let mirage: MirageServer | null = null;
let activeConfigPath: string | undefined;
let deckWindow: BrowserWindow | null = null;
let trayWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let quitConfirmed = false;
let quitPromptOpen = false;
const lastNotifiedAt = new Map<string, number>();

function getUiDistIndex(): string {
  return app.isPackaged
    ? join(process.resourcesPath, "ui", "index.html")
    : join(__dirname, "../../../packages/ui/dist/index.html");
}

function readDesktopPrefs(): DesktopPrefs {
  const defaults: DesktopPrefs = { autoLaunch: false, autoTakeoverOnLaunch: false, systemNotifications: true };
  try {
    if (existsSync(PREFS_PATH)) {
      const parsed = JSON.parse(readFileSync(PREFS_PATH, "utf8")) as Partial<DesktopPrefs>;
      defaults.autoLaunch = Boolean(parsed.autoLaunch);
      defaults.autoTakeoverOnLaunch = Boolean(parsed.autoTakeoverOnLaunch);
      if (typeof parsed.systemNotifications === "boolean") {
        defaults.systemNotifications = parsed.systemNotifications;
      }
    }
  } catch {
    // Fall back to safe defaults if prefs file is unreadable
  }
  if (process.platform === "linux") {
    defaults.autoLaunch = existsSync(LINUX_AUTOSTART_PATH);
  } else if (app.isPackaged) {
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
    systemNotifications: typeof patch.systemNotifications === "boolean"
      ? patch.systemNotifications
      : current.systemNotifications,
  };
  try {
    mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
    writeFileSync(PREFS_PATH, JSON.stringify(next, null, 2) + "\n", { mode: 0o600 });
  } catch (err) {
    console.error("[mirage-desktop] failed to save desktop prefs:", err);
  }
  if (typeof patch.autoLaunch === "boolean") {
    if (process.platform === "linux") {
      try {
        if (next.autoLaunch) {
          mkdirSync(dirname(LINUX_AUTOSTART_PATH), { recursive: true });
          const execPath = process.env.APPIMAGE || process.execPath;
          writeFileSync(
            LINUX_AUTOSTART_PATH,
            `[Desktop Entry]\nType=Application\nName=Mirage\nComment=Universal GenAI Gateway for Antigravity\nExec="${execPath}" --hidden\nX-GNOME-Autostart-enabled=true\n`,
          );
        } else if (existsSync(LINUX_AUTOSTART_PATH)) {
          rmSync(LINUX_AUTOSTART_PATH, { force: true });
        }
      } catch (err) {
        console.error("[mirage-desktop] failed to update Linux autostart entry:", err);
      }
    } else {
      try {
        app.setLoginItemSettings({
          openAtLogin: next.autoLaunch,
          openAsHidden: true,
        });
      } catch (err) {
        console.error("[mirage-desktop] failed to update login item settings:", err);
      }
    }
  }
  return next;
}

function sendSystemNotification(
  throttleKey: string,
  title: string,
  body: string,
  onClick?: () => void,
): void {
  const prefs = readDesktopPrefs();
  if (!prefs.systemNotifications) return;
  if (!Notification.isSupported()) return;
  const now = Date.now();
  const prev = lastNotifiedAt.get(throttleKey) ?? 0;
  if (now - prev < NOTIFY_THROTTLE_MS) return;
  lastNotifiedAt.set(throttleKey, now);
  try {
    const n = new Notification({ title, body, silent: false });
    if (onClick) {
      n.on("click", () => {
        try { onClick(); } catch { /* ignore */ }
      });
    }
    n.show();
  } catch (err) {
    console.warn("[mirage-desktop] notification failed:", err);
  }
}

function openDeckAt(page?: string, openDiag = false): void {
  trayWindow?.hide();
  const win = createDeckWindow();
  const dispatch = () => {
    if (page) win.webContents.send("mirage:navigate", page);
    if (openDiag) win.webContents.send("mirage:open-diagnostics");
  };
  if (win.webContents.isLoading()) {
    win.webContents.once("did-finish-load", dispatch);
  } else {
    dispatch();
  }
}

function broadcastRefresh(): void {
  if (deckWindow && !deckWindow.isDestroyed()) {
    deckWindow.webContents.send("mirage:refresh-state");
  }
  if (trayWindow && !trayWindow.isDestroyed()) {
    trayWindow.webContents.send("mirage:refresh-state");
  }
}

function applyTakeoverWithMcp(server: MirageServer): void {
  const routes = server.store.getRoutes();
  server.takeover.takeover(routes, server.bridgeToken);
  const flagPath = join(server.store.dataDir, "mcp-image-auto.flag");
  if (existsSync(flagPath)) {
    try {
      const mcpPath = resolveAntigravityMcpConfigPath(activeConfigPath);
      const mcpUrl = `http://127.0.0.1:${server.port}/mcp`;
      installMirageMcpConfig(mcpPath, mcpUrl);
    } catch { /* best-effort */ }
  }
  broadcastRefresh();
}

function restoreTakeoverWithMcp(server: MirageServer, source = "baseline"): void {
  server.takeover.restore(source);
  try {
    const mcpPath = resolveAntigravityMcpConfigPath(activeConfigPath);
    const mcpUrl = `http://127.0.0.1:${server.port}/mcp`;
    if (getMirageMcpStatus(mcpPath, mcpUrl).installed) {
      mkdirSync(server.store.dataDir, { recursive: true, mode: 0o700 });
      writeFileSync(join(server.store.dataDir, "mcp-image-auto.flag"), "1\n", { mode: 0o600 });
      uninstallMirageMcpConfig(mcpPath);
    }
  } catch { /* best-effort */ }
  broadcastRefresh();
}

async function restartAntigravityApp(): Promise<void> {
  if (process.platform !== "darwin") {
    sendSystemNotification("restart-manual", "请手动重启 Antigravity", "当前系统暂不支持一键自动重启，请手动重启 Antigravity Desktop 使配置生效。");
    return;
  }
  try {
    await execFileAsync("osascript", ["-e", 'tell application "Antigravity" to quit'], { timeout: 5000 }).catch(() => {});
    for (let i = 0; i < 16; i++) {
      await new Promise(r => setTimeout(r, 250));
      const running = await execFileAsync("pgrep", ["-x", "Antigravity"]).then(() => true, () => false);
      if (!running) break;
    }
    await execFileAsync("open", ["-a", "Antigravity"], { timeout: 8000 });
    sendSystemNotification("restart-ok", "Antigravity 已重启", "最新 Mirage 接管与 MCP 配置已生效。");
  } catch (err) {
    sendSystemNotification(
      "restart-err",
      "重启 Antigravity 失败",
      err instanceof Error ? err.message : String(err),
    );
  }
}

function attachInspectorNotifications(server: MirageServer): void {
  server.inspector.subscribe((r: InspectorRecord) => {
    const rescue = r.sanitizations.find(a => a.rule === "thinking_runaway_rescued");
    if (rescue) {
      sendSystemNotification(
        `thought-rescue:${r.targetModel || r.slotId}`,
        `Mirage 思考守护介入 · ${r.targetModel || r.slotId}`,
        "检测到模型纯思考超限/复读，已通过「思考接续收敛」保智抢救本次回复。",
        () => openDeckAt("inspector"),
      );
      return;
    }
    if (r.sanitizations.some(a => a.rule === "image_sidecar_unconfigured")) {
      sendSystemNotification(
        "image-unconfigured",
        "Mirage 生图请求已安全拦截",
        "当前未绑定生图模型，点击前往「能力补齐 → 图片生成」一键配置。",
        () => openDeckAt("capabilities"),
      );
      return;
    }
    if (r.statusCode === 401 || r.statusCode === 402) {
      const kind = r.statusCode === 401 ? "API Key 鉴权失效 (401)" : "账户余额/额度不足 (402)";
      sendSystemNotification(
        `auth-err:${r.upstreamId}:${r.statusCode}`,
        `Mirage 上游异常 · ${r.upstreamName || r.upstreamId}`,
        `${kind}，点击查看实时观测诊断详情。`,
        () => openDeckAt("inspector"),
      );
    }
  });
}

function attachExternalLinkHandler(win: BrowserWindow): void {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });
}

// Pre-rendered Zero-G Horizon monochrome template PNGs (18x18 @1x, 36x36 @2x).
// Electron's nativeImage does NOT decode data:image/svg+xml on macOS, so real PNG buffers are required.
const TRAY_PNG_1X = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAABIAAAASCAYAAABWzo5XAAABJUlEQVR42q3UP0oDURAG8N9uIgi2WkhKq2ARbUwavYCdF/AG9p5CsPEQgpWHSBcEK1OKWqhgYSFiXJtZeWw26wYcGPb9mW/mmzczyz9J1uK+E+sZCuQJbtYmSN7yjCRaHZMC6zjENl7wjgEusIqbcF40MTnAQxgVeMIOzmP/jG4EzeqYZFjDfQA+QwvcYRdXOG5Kt0x1P4BfCaNyvWeJx/uIb1HRtJIrf5U7D6NJjaNJ3OUtWuc30iau8Rp6HWfq2HQqaRb4jv0GHmN/i8togbfEZq70Kc0jjJN0ZpVHH4fNHLZcDBIHU5xiiK3QYZxNE4eD1EeGURL9JBptkXTDppy9UcqqhzP0K4C8ommAfmB6TfOXtfwj1F52m6Z7QTN32/TTUvIDykVLQARRwo4AAAAASUVORK5CYII=",
  "base64",
);
const TRAY_PNG_2X = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAACQAAAAkCAYAAADhAJiYAAACd0lEQVR42u2Xv2sUURDHP7sXIpfYKKaKaWITsBDOkEIQJK0RbCOBNIr/hFhIGouUFmolWKRJZ2MKESwCQY3apRSJpEuVkLvbu7X5Phhe9uftbhpvYHiPt/P7zZuZhTGMoRoEF6gn1DoUNmJQyyhBSmNgkMMXphnVquCx9TYWun3gIcAq8BA4Af7WeTtW0DKwCXwUburMd/idMToCVioG5JwxV4Fto8THbeCaaJd01gfOtN/3Il0pMS8D3423fa12HwM/gDbQacogF97XEtrNiJD79kY87+u+slDrrJQNvGT2cSiaHnBdvI+AZ8DtOl74hNZ142Wcg45mPcPBVEVFYd4ozANHN69oTJrIDusyqDtCdLumWEZFc6OItwBfzWsrIjsQDwWjWroyt4FDk7Rp+eOu5lA8QRN90z3RNVNXopRk7mu/VldFzjNqI8EI37iNpo3BvBbXLH95VzfQ2apoJsteVUC5tjFIeKX3gBuK0G/gc8JraplCWsmgQMIiI3gJmAPuyqD7wDeNFA+ADzL8C/AH2DOOTJiIjpwvANPAY2BHws4yKnbk0eyId3rUOSwwDFPAc2AXOE5QXuZsV7KmvGkz88rsaPkUeGKaoYMT4CfwSVd1DJxKwSXginiWgVteZBDPW00NmeOsM25GY0Ns6k0MHAAvgIUS0V4Qz4Eny40mM2m57Mr8HeDIy4Ee8EqJ7L+wVgr6PXJOMnqe7CPpPNeOnIAtEZ6aya7j0YWUm6OscR3JtDq2khq9S+IV051fqg854qBiQXUK25LtJsvU6dEpvAks1vCrlFdKFqUrsx6GCXnV1F9s4REoLJknVeb0i9Azhv8M/gG+6vR/YUq2RAAAAABJRU5ErkJggg==",
  "base64",
);

function createTrayIcon(): Electron.NativeImage {
  const img = nativeImage.createEmpty();
  img.addRepresentation({ scaleFactor: 1, width: 18, height: 18, buffer: TRAY_PNG_1X });
  img.addRepresentation({ scaleFactor: 2, width: 36, height: 36, buffer: TRAY_PNG_2X });
  if (process.platform === "darwin") {
    img.setTemplateImage(true);
  }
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
            restoreTakeoverWithMcp(mirage, "baseline");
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
    let statusKind: string = "unmanaged";
    let routes = { version: 1 as const, defaultSlotId: "", slots: [] as Array<{ slotId: string; displayName: string }> };
    if (mirage) {
      try { statusKind = mirage.takeover.status().status; } catch { /* ignore */ }
      try { routes = mirage.store.getRoutes(); } catch { /* ignore */ }
    }
    const isBridged = statusKind === "bridged";
    const isDrift = statusKind === "external_drift";
    const statusHeader = isBridged
      ? `🟢 Mirage 接管中 · 127.0.0.1:${mirage?.port ?? PORT}`
      : isDrift
        ? "🟡 外部配置已变更 · 建议重新接管"
        : `⚪ Antigravity 官方原生 · 网关待命 :${mirage?.port ?? PORT}`;

    const slotSubmenu: Electron.MenuItemConstructorOptions[] = routes.slots.length > 0
      ? routes.slots.map(s => ({
          label: s.displayName || s.slotId,
          type: "radio" as const,
          checked: routes.defaultSlotId === s.slotId,
          click: () => {
            if (!mirage) return;
            try {
              const latest = mirage.store.getRoutes();
              mirage.store.setRoutes({ ...latest, defaultSlotId: s.slotId });
              if (mirage.takeover.status().status === "bridged") {
                mirage.takeover.takeover(mirage.store.getRoutes(), mirage.bridgeToken);
              }
              broadcastRefresh();
            } catch (err) {
              console.warn("[mirage-desktop] tray switch default slot failed:", err);
            }
          },
        }))
      : [{ label: "尚未配置模型槽位", enabled: false }];

    const menu = Menu.buildFromTemplate([
      { label: statusHeader, enabled: false },
      { type: "separator" },
      { label: "打开 Mirage 控制台", click: () => openDeckAt() },
      { label: "切换极速浮层", click: () => toggleTrayPopover() },
      { label: "默认模型槽位", submenu: slotSubmenu },
      { type: "separator" },
      {
        label: isBridged ? "恢复 Antigravity 官方原生" : "开启 Mirage 接管",
        click: () => {
          if (!mirage) return;
          try {
            if (isBridged) {
              restoreTakeoverWithMcp(mirage, "baseline");
              sendSystemNotification("tray-restore", "已恢复 Antigravity 官方原生", "已还原原始配置并清理 mirage-image MCP，重启 Antigravity 生效。");
            } else {
              applyTakeoverWithMcp(mirage);
              sendSystemNotification("tray-bridge", "已开启 Mirage 接管", "Antigravity 网关配置已写入，重启 Antigravity Desktop 生效。");
            }
          } catch (err) {
            sendSystemNotification("tray-toggle-err", "切换接管状态失败", err instanceof Error ? err.message : String(err));
          }
        },
      },
      ...(process.platform === "darwin"
        ? [{ label: "重启 Antigravity Desktop", click: () => { void restartAntigravityApp(); } }]
        : []),
      { type: "separator" },
      { label: "实时观测与诊断", click: () => openDeckAt("inspector") },
      { label: "一键全局体检", click: () => openDeckAt(undefined, true) },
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
      {
        label: "系统级事件通知",
        type: "checkbox",
        checked: prefs.systemNotifications,
        click: item => { updateDesktopPrefs({ systemNotifications: item.checked }); },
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
    activeConfigPath = resolvedConfigPath;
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
    attachInspectorNotifications(mirage);

    const prefs = readDesktopPrefs();
    // Optional Auto-Takeover on Launch: engages when slots exist and config is Official Direct or Missing
    if (prefs.autoTakeoverOnLaunch) {
      try {
        const routes = mirage.store.getRoutes();
        const status = mirage.takeover.status();
        if (routes.slots.length > 0 && (status.status === "unmanaged" || status.status === "missing")) {
          applyTakeoverWithMcp(mirage);
          sendSystemNotification("auto-takeover", "Mirage 已自动接管 Antigravity", "本地网关已在后台就绪并自动恢复 MCP 生图配置。");
        }
      } catch (err) {
        console.warn("[mirage-desktop] auto-takeover on launch skipped:", err);
      }
    }

    setupIpc();
    setupTray();

    let launchedHidden = process.argv.includes("--hidden");
    try {
      launchedHidden = launchedHidden || Boolean(app.getLoginItemSettings().wasOpenedAsHidden);
    } catch {
      // ignore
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
