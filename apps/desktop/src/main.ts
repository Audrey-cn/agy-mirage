import {launchSwap, markReady, stageUpdate, updateArg, writableBundle} from './mac-update.js';
import { clearUpdateRetry, scheduleUpdateRetry } from './update-retry.js';
import { inspectRelease, downloadRelease, UpdateCheckError, type CheckTrace, type VerifiedDownload } from './updates.js';
import { app, screen, BrowserWindow, dialog, ipcMain, Menu, nativeImage, Notification, shell, Tray } from "electron";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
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
  autoCheckUpdates: boolean;
  skippedUpdateVersion?: string;
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const UI_DEV_URL = process.env.MIRAGE_UI_DEV_URL;
const PORT = Number(process.env.MIRAGE_PORT || 18765);
const DATA_DIR = process.env.MIRAGE_DATA_DIR || join(homedir(), ".agy-mirage");
const LANGUAGE_PATH = join(DATA_DIR, "language.txt");
let language = "zh";
try { if (readFileSync(LANGUAGE_PATH, "utf8") === "en") language = "en"; } catch { /* first run */ }
const L = (zh: string, en: string) => language === "en" ? en : zh;
const PREFS_PATH = join(DATA_DIR, "desktop-prefs.json");
const LINUX_AUTOSTART_PATH = join(homedir(), ".config", "autostart", "mirage.desktop");
const NOTIFY_THROTTLE_MS = 60_000;

let mirage: MirageServer | null = null;
let activeConfigPath: string | undefined;
let deckWindow: BrowserWindow | null = null;
let trayWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let quitConfirmed = false;
let quitPromptOpen = false;
let installing = false;
const rolledBack = process.argv.includes('--mirage-rollback');
const lastNotifiedAt = new Map<string, number>();

function getUiDistIndex(): string {
  return app.isPackaged
    ? join(process.resourcesPath, "ui", "index.html")
    : join(__dirname, "../../../packages/ui/dist/index.html");
}

let cachedUpdate: { latest: string; available: boolean; ready?: boolean } | undefined;
let notifiedUpdateVersion: string | undefined;

function readDesktopPrefs(): DesktopPrefs {
  const defaults: DesktopPrefs = { autoLaunch: false, autoTakeoverOnLaunch: false, systemNotifications: true, autoCheckUpdates: true };
  try {
    if (existsSync(PREFS_PATH)) {
      const parsed = JSON.parse(readFileSync(PREFS_PATH, "utf8")) as Partial<DesktopPrefs>;
      defaults.autoLaunch = Boolean(parsed.autoLaunch);
      defaults.autoTakeoverOnLaunch = Boolean(parsed.autoTakeoverOnLaunch);
      if (typeof parsed.systemNotifications === "boolean") {
        defaults.systemNotifications = parsed.systemNotifications;
      }
      if (typeof parsed.autoCheckUpdates === "boolean") {
        defaults.autoCheckUpdates = parsed.autoCheckUpdates;
      }
      if (typeof parsed.skippedUpdateVersion === "string" && parsed.skippedUpdateVersion.trim()) {
        defaults.skippedUpdateVersion = parsed.skippedUpdateVersion.trim();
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
    autoCheckUpdates: typeof patch.autoCheckUpdates === "boolean"
      ? patch.autoCheckUpdates
      : current.autoCheckUpdates,
    ...(patch.skippedUpdateVersion !== undefined
      ? (patch.skippedUpdateVersion ? { skippedUpdateVersion: patch.skippedUpdateVersion } : {})
      : (current.skippedUpdateVersion ? { skippedUpdateVersion: current.skippedUpdateVersion } : {})),
  };
  try {
    mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
    writeFileSync(PREFS_PATH, JSON.stringify(next, null, 2) + "\n", { mode: 0o600 });
  } catch (err) {
    throw new Error(L("无法保存桌面偏好，请检查数据目录权限","Cannot save preferences. Check data directory permissions."));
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
        throw new Error(L("系统未能更新登录项，请检查系统设置","Login item update failed. Check system settings."));
      }
    } else {
      try {
        app.setLoginItemSettings({
          openAtLogin: next.autoLaunch,
          openAsHidden: true,
        });
      } catch (err) {
        throw new Error(L("系统未能更新登录项，请检查系统设置","Login item update failed. Check system settings."));
      }
    }
  }
  const actual=readDesktopPrefs();
  if (typeof patch.autoLaunch === "boolean" && actual.autoLaunch!==next.autoLaunch) throw new Error(L("系统未允许自动启动，请检查登录项","Check login item permissions."));
  return actual;
}

function menuPreference(patch:Partial<DesktopPrefs>){
  try { updateDesktopPrefs(patch); broadcastRefresh(); }
  catch { dialog.showErrorBox(L("设置未保存","Settings not saved"), L("请检查登录项与数据目录权限。","Check login items and data directory permissions.")); }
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
    n.once("failed", () => { lastNotifiedAt.delete(throttleKey); });
    n.show();
  } catch (err) {
    lastNotifiedAt.delete(throttleKey);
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
      installMirageMcpConfig(mcpPath, mcpUrl, server.mcpToken);
    } catch { /* best-effort */ }
  }
  broadcastRefresh();
}

function restoreTakeoverWithMcp(server: MirageServer, source = "previous"): void {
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

function attachInspectorNotifications(server: MirageServer): void {
  server.inspector.subscribe((r: InspectorRecord) => {
    // Foreground errors already have an actionable notice in the workspace.
    if (deckWindow?.isVisible() && deckWindow.isFocused() && !deckWindow.isMinimized()) return;
    if (r.continuity && r.statusCode < 400) {
      const task = r.continuity;
      if (["blocked", "stalled", "unconfirmed", "incomplete"].includes(task.state)) {
        sendSystemNotification(
          "task:" + task.id,
          L("Mirage 任务需要核对", "Mirage task needs review"),
          task.state === "blocked" ? L("已拦截重复操作，请核对工具回执。", "Duplicate action blocked. Check tool results.")
            : task.state === "unconfirmed" ? L("30 秒内未收到 Desktop 的后续请求。", "No follow-up from Desktop within 30 seconds.")
            : L("任务未正常结束，请核对已完成的步骤。", "The task stopped. Check completed steps."),
          () => openDeckAt("request:" + r.id),
        );
      }
      return;
    }
    const rescue = r.sanitizations.find(a => a.rule === "thinking_runaway_rescued" || a.rule === "continuation_stopped");
    if (rescue && (!rescue.continuation || ["incomplete", "failed"].includes(rescue.continuation.outcome)) && r.statusCode<400 && !r.sanitizations.some(a=>a.rule==="image_sidecar_unconfigured")) {
      sendSystemNotification(
        `thought-rescue:${r.targetModel || r.slotId}`,
        L(`Mirage 思考守护介入 · ${r.targetModel || r.slotId}`, `Mirage Thought Guard · ${r.targetModel || r.slotId}`),
        rescue.continuation
          ? L("自动处理已结束，请查看请求记录并核对未完成项。", "Check Requests for unfinished work.")
          : rescue.detail.includes("repetition_loop")
          ? L("检测到重复推理，已请求模型接续回答。", "Repeated reasoning detected. Continuation requested.")
          : rescue.detail.includes("max_tokens")
            ? L("输出额度已耗尽，已请求模型接续回答。", "Output budget exhausted. Continuation requested.")
            : L("达到思考字符上限，已请求模型接续回答。", "Reasoning character limit reached. Continuation requested."),
        () => openDeckAt("request:"+r.id),
      );
      return;
    }
    if (r.statusCode<400 && r.sanitizations.some(a => a.rule === "image_sidecar_unconfigured")) {
      sendSystemNotification(
        "image-unconfigured",
        L("Mirage 生图请求已安全拦截", "Image request paused"),
        L("当前未绑定生图模型，点击前往「扩展能力 → 图片生成」一键配置。", "No image model is configured. Open Capabilities to set one up."),
        () => openDeckAt("image"),
      );
      return;
    }
    if ([401,402,403,429].includes(r.statusCode)) {
      const kind = r.statusCode===429 ? L("请求受限，请稍后重试 (429)", "Rate limited, retry later (429)") : r.statusCode===403 ? L("请检查模型权限 (403)", "Check model access (403)") : r.statusCode === 401 ? L("API Key 鉴权失效 (401)", "API key rejected (401)") : L("账户余额/额度不足 (402)", "Insufficient credit or quota (402)");
      sendSystemNotification(
        `auth-err:${r.upstreamId}:${r.statusCode}`,
        L(`Mirage 上游异常 · ${r.upstreamName || r.upstreamId}`, `Mirage provider alert · ${r.upstreamName || r.upstreamId}`),
        L(`${kind}，点击查看该请求的诊断详情。`, `${kind}. Open Requests for details.`),
        () => openDeckAt("request:"+r.id),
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

const brandingDir = app.isPackaged ? join(process.resourcesPath, "branding") : join(__dirname, "../branding");
const windowIcon = join(brandingDir, process.platform === "win32" ? "icon.ico" : "icon.png");

function createTrayIcon(): Electron.NativeImage {
  if (process.platform === "win32") return nativeImage.createFromPath(windowIcon);
  if (process.platform === "linux") return nativeImage.createFromPath(windowIcon).resize({ width: 32 });

  // Electron loads the adjacent @2x PNG automatically. macOS supplies the menu bar tint.
  const icon = nativeImage.createFromPath(join(brandingDir, "MirageTemplate.png"));
  icon.setTemplateImage(true);
  return icon;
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
    icon: windowIcon,
    width: 1190,
    height: 755,
    minWidth: 880,
    minHeight: 580,
    title: "Mirage — Universal GenAI Gateway for Antigravity",
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    trafficLightPosition: process.platform === "darwin" ? { x: 18, y: 19 } : undefined,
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
      icon: windowIcon,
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
  const area = screen.getDisplayMatching(bounds).workArea;
  const clamp = (n:number, min:number, max:number) => Math.max(min, Math.min(max,n));
  const left = clamp(x,area.x+6,area.x+area.width-374);
  const top = clamp(y+460>area.y+area.height ? bounds.y-466:y,area.y+6,area.y+area.height-466);
  trayWindow.setPosition(left,top,false);
  trayWindow.webContents.send("mirage:refresh-state");
  trayWindow.show();
  trayWindow.focus();
}

async function requestQuit(): Promise<void> {
  if (quitConfirmed) {
    app.quit();
    return;
  }
  if (quitPromptOpen || installing) return;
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
          title: L("退出 Mirage 前确认", "Quit Mirage?"),
          message: L("Antigravity 当前正由 Mirage 本地网关接管。", "Antigravity is configured to use Mirage."),
          detail: L("直接退出会导致 Antigravity 无法连接本地端口。建议先还原配置，或保持后台运行。", "Quitting will disconnect the local gateway. Restore the previous configuration or keep Mirage running."),
          buttons: [L("还原为接管前快照并退出", "Restore previous and quit"), L("直接退出", "Quit anyway"), L("取消", "Cancel")],
          defaultId: 0,
          cancelId: 2,
        });
        if (choice.response === 2) return;
        if (choice.response === 0) {
          try {
            restoreTakeoverWithMcp(mirage, "previous");
          } catch (error) {
            await dialog.showMessageBox({
              type: "error",
              title: L("还原配置失败", "Restore failed"),
              message: L("无法还原 Antigravity 原始配置，Mirage 网关已保持在线以免中断连接。", "Mirage is still running to avoid interrupting the connection."),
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
    let statusKind: string = "unknown";
    let routes = { version: 1 as const, defaultSlotId: "", slots: [] as Array<{ slotId: string; displayName: string }> };
    if (mirage) {
      try {
        const state = mirage.takeover.status();
        statusKind = state.configInvalid ? "invalid" : state.status === "unmanaged" && state.gatewayEnabled ? "external" : state.status;
      } catch { /* ignore */ }
      try { routes = mirage.store.getRoutes(); } catch { /* ignore */ }
    }
    const isBridged = statusKind === "bridged";
    const isDrift = statusKind === "external_drift";
    const statusHeader = isBridged
      ? L(`🟢 Mirage 接管中 · 127.0.0.1:${mirage?.port ?? PORT}`, `🟢 Mirage bridge · 127.0.0.1:${mirage?.port ?? PORT}`)
      : isDrift
        ? L("🟡 外部配置已变更 · 建议重新接管", "🟡 External changes detected")
        : statusKind === "external" ? L("🟡 第三方网关已启用", "🟡 External gateway enabled")
        : statusKind === "unmanaged" ? L("⚪ Antigravity 官方直连", "⚪ Antigravity direct")
        : statusKind === "missing" ? L("⚪ 尚未配置", "⚪ Not configured") : L("🟡 请检查配置文件", "🟡 Check the configuration file");

    const slotSubmenu: Electron.MenuItemConstructorOptions[] = routes.slots.length > 0
      ? routes.slots.map(s => ({
          label: s.displayName || s.slotId,
          type: "radio" as const,
          checked: routes.defaultSlotId === s.slotId,
          click: () => {
            if (!mirage) return;
            try {
              const latest = mirage.store.getRoutes();
              if(!latest.slots.some(x=>x.slotId===s.slotId)) throw new Error("Removed slot");
              if (latest.defaultSlotId===s.slotId) return;
              mirage.store.setRoutes({ ...latest, defaultSlotId: s.slotId });
              if (mirage.takeover.status().status === "bridged") {
                if(deckWindow && !deckWindow.isDestroyed())deckWindow.webContents.send("mirage:navigate","routes-updated");
                if(!deckWindow?.isFocused())sendSystemNotification("default-slot",L("默认模型已更改","Default model changed"),L("重启 Antigravity 以应用更改。","Restart Antigravity to apply changes."),()=>openDeckAt("routing"));
              }
              broadcastRefresh();
            } catch (err) {
              broadcastRefresh();
              dialog.showErrorBox(L("默认模型同步失败","Default model sync failed"),L("请在模型路由中核对默认槽位和接管状态。","Review the default slot and bridge status in Model routing."));
            }
          },
        }))
      : [{ label: L("尚未配置模型槽位", "No model slots"), enabled: false }];

    const hasNewUpdate = Boolean(cachedUpdate?.available && cachedUpdate.latest !== prefs.skippedUpdateVersion);
    const menu = Menu.buildFromTemplate([
      { label: statusHeader, enabled: false },
      ...(hasNewUpdate && cachedUpdate
        ? [{
            label: L(`⬆️ 新版本 v${cachedUpdate.latest} 可用 · 前往更新…`, `⬆️ Mirage v${cachedUpdate.latest} available…`),
            click: () => openDeckAt("updates"),
          }]
        : []),
      { type: "separator" },
      { label: L("打开 Mirage 控制台", "Open Mirage"), click: () => openDeckAt() },
      { label: L("切换极速浮层", "Toggle quick panel"), click: () => toggleTrayPopover() },
      { label: L("默认模型槽位", "Default model slot"), submenu: slotSubmenu },
      { type: "separator" },
      {
        label: isBridged ? L("恢复配置…","Restore configuration…") : L("开启 Mirage 接管…","Enable Mirage bridge…"),
        enabled: statusKind !== "invalid" && statusKind !== "unknown",
        click: () => openDeckAt("manage"),
      },
      ...(process.platform === "darwin"
        ? [{ label: L("重启 Antigravity Desktop", "Restart Antigravity Desktop"), click: () => { openDeckAt("restart"); } }]
        : []),
      { type: "separator" },
      { label: L("实时观测与诊断", "Requests and diagnostics"), click: () => openDeckAt("inspector") },
      { label: L("一键全局体检", "Health check"), click: () => openDeckAt(undefined, true) },
      { type: "separator" },
      {
        label: L("开机静默自启动", "Launch at login"),
        type: "checkbox",
        checked: prefs.autoLaunch,
        click: item => { menuPreference({ autoLaunch: item.checked }); },
      },
      {
        label: L("启动时自动接管 Antigravity", "Enable bridge on launch"),
        type: "checkbox",
        checked: prefs.autoTakeoverOnLaunch,
        click: item => { menuPreference({ autoTakeoverOnLaunch: item.checked }); },
      },
      {
        label: L("系统级事件通知", "System notifications"),
        type: "checkbox",
        checked: prefs.systemNotifications,
        click: item => { menuPreference({ systemNotifications: item.checked }); },
      },
      {
        label: L("自动检查更新", "Auto-check updates"),
        type: "checkbox",
        checked: prefs.autoCheckUpdates,
        click: item => { menuPreference({ autoCheckUpdates: item.checked }); },
      },
      { type: "separator" },
      { label: L("退出 Mirage", "Quit Mirage"), click: () => { void requestQuit(); } },
    ]);
    tray?.popUpContextMenu(menu);
  });
}

// Keep one bounded, credential-free diagnostic, including recoveries after a retry.
function recordUpdateIssue(trace: CheckTrace): void {
  try {
    const entry = {time:new Date().toISOString(),version:app.getVersion(),...trace};
    writeFileSync(join(DATA_DIR, "last-update-issue.json"), JSON.stringify(entry)+"\n", {mode:0o600});
  } catch { /* Diagnostics must not prevent an update. */ }
}

function recordUpdateSuccess(): void {
  clearUpdateRetry();
  try {
    writeFileSync(join(DATA_DIR, "last-update-success.json"), JSON.stringify({
      time: new Date().toISOString(), version: app.getVersion(),
    }) + "\n", { mode: 0o600 });
  } catch { /* Diagnostics must not affect the update check. */ }
}

function setupIpc(): void {
  let downloading = false;
  let pending: VerifiedDownload | undefined;
  const installTarget = async () => {
    if (!app.isPackaged || process.platform !== "darwin" || UI_DEV_URL ||
        process.env.MIRAGE_DATA_DIR || process.env.MIRAGE_CONFIG_PATH || process.env.MIRAGE_PORT) return;
    return writableBundle(process.execPath, homedir()).catch(() => undefined);
  };
  ipcMain.handle("mirage:version", () => app.getVersion());
  ipcMain.handle("mirage:get-update-state", () => cachedUpdate ?? null);
  ipcMain.handle("mirage:check-update", async event => {
    if (event.sender !== deckWindow?.webContents) throw Error("Invalid sender");
    try {
      const {latest,available} = await inspectRelease(app.getVersion(),process.platform,process.arch,!process.env.APPIMAGE,recordUpdateIssue);
      const state = {latest,available,ready:available && pending?.version===latest};
      recordUpdateSuccess();
      cachedUpdate = state;
      if (deckWindow && !deckWindow.isDestroyed()) {
        deckWindow.webContents.send("mirage:update-available", state);
      }
      return state;
    } catch (error) {
      if (error instanceof UpdateCheckError) return {error:error.kind};
      throw error;
    }
  });
  ipcMain.handle("mirage:download-update", async (event, version:string) => {
    if (event.sender !== deckWindow?.webContents || downloading || installing) throw Error("Update unavailable");
    downloading = true;
    try {
      pending = undefined;
      const verified = await downloadRelease(app.getVersion(),version,app.getPath("downloads"),recordUpdateIssue);
      if (await installTarget()) {
        pending = verified;
        return "ready";
      }
      shell.showItemInFolder(verified.file);
      return "saved";
    } catch (error) {
      if (error instanceof UpdateCheckError) return {error:error.kind};
      throw error;
    } finally { downloading = false; }
  });
  ipcMain.handle("mirage:install-update", async (event, version:string) => {
    const download = pending;
    if (!deckWindow || event.sender !== deckWindow.webContents || event.senderFrame !== event.sender.mainFrame ||
        !download || download.version !== version || installing || downloading || isQuitting || quitPromptOpen) {
      throw Error("No verified update");
    }
    installing = true;
    try {
      const {response} = await dialog.showMessageBox(deckWindow, {
        type: "question",
        message: L(`安装 Mirage v${version} 并重启？`, `Install Mirage v${version} and restart?`),
        detail: L("已校验安装包。重启时本地网关将短暂离线，接管设置保持不变。请先保存工作。",
                  "Installer verified. The gateway will briefly go offline. Your routing settings will stay in place. Save your work first."),
        buttons: [L("安装并重启","Install and restart"), L("稍后","Later")],
        defaultId: 1, cancelId: 1,
      });
      if (response !== 0) return "ready";
      if (mirage?.activeRequests) return "busy";
      const bundle = await installTarget();
      if (!bundle) throw Error("Cannot replace bundle");
      const stage = await stageUpdate(download,app.getVersion(),bundle);
      if (mirage?.activeRequests) {
        rmSync(stage,{recursive:true,force:true});
        return "busy";
      }
      await launchSwap(bundle,stage);
      isQuitting = quitConfirmed = true;
      await mirage?.stop().catch(() => {});
      app.quit();
      return "installing";
    } catch {
      pending = undefined;
      shell.showItemInFolder(download.file);
      return "installFailed";
    } finally { installing = false; }
  });
  ipcMain.handle("mirage:language", (event,lang:unknown) => {
    if (event.sender!==deckWindow?.webContents || (lang!=="zh" && lang!=="en") || language===lang) return;
    language=lang;
    mkdirSync(DATA_DIR,{recursive:true,mode:0o700});
    writeFileSync(LANGUAGE_PATH, lang, {mode:0o600});
  });
  ipcMain.handle("mirage:show-tray", () => toggleTrayPopover());
  ipcMain.handle("mirage:manage", () => openDeckAt("manage"));
  ipcMain.handle("mirage:routes-changed", (event, restart?: boolean) => {
    if (restart === true && event.sender === trayWindow?.webContents && deckWindow && !deckWindow.isDestroyed()) {
      deckWindow.webContents.send("mirage:navigate", "routes-updated");
    }
    const other=event.sender===deckWindow?.webContents ? trayWindow : deckWindow;
    if (other && !other.isDestroyed()) other.webContents.send("mirage:refresh-state");
  });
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
    if (!app.isPackaged && process.platform === "darwin") app.dock?.setIcon(join(brandingDir, "MirageDock.png"));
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
    if (prefs.autoTakeoverOnLaunch && !updateArg && !rolledBack) {
      try {
        const routes = mirage.store.getRoutes();
        const status = mirage.takeover.status();
        if (routes.slots.length > 0 && !status.configInvalid && !status.gatewayEnabled && (status.status === "unmanaged" || status.status === "missing")) {
          applyTakeoverWithMcp(mirage);
          sendSystemNotification("auto-takeover", L("Mirage 已自动接管 Antigravity", "Mirage bridge enabled"), L("配置已写入，如客户端已打开请重启。", "Configuration saved. Restart Antigravity if already running."),()=>openDeckAt("routing"));
        }
      } catch (err) {
        sendSystemNotification("auto-takeover-failed",L("自动接管失败","Auto-takeover failed"),L("请打开体检查看配置状态。","Open Health to review the configuration."),()=>openDeckAt("routing",true));
      }
    }

    setupIpc();
    setupTray();

    let bgChecking = false;
    let lastBgCheckAt = 0;
    const runBackgroundUpdateCheck = async (force = false, retry = false): Promise<void> => {
      if (bgChecking || !app.isPackaged || isQuitting) return;
      const now = Date.now();
      if (!force && lastBgCheckAt && now - lastBgCheckAt < 30 * 60 * 1000) return;
      const p = readDesktopPrefs();
      if (!p.autoCheckUpdates) return;
      if (!retry) clearUpdateRetry();
      bgChecking = true;
      lastBgCheckAt = now;
      try {
        const { latest, available } = await inspectRelease(
          app.getVersion(),
          process.platform,
          process.arch,
          !process.env.APPIMAGE,
          recordUpdateIssue,
        );
        const state = { latest, available, ready: available && cachedUpdate?.ready && cachedUpdate.latest === latest };
        recordUpdateSuccess();
        cachedUpdate = state;
        if (deckWindow && !deckWindow.isDestroyed()) {
          deckWindow.webContents.send("mirage:update-available", state);
        }
        if (available && latest !== p.skippedUpdateVersion && latest !== notifiedUpdateVersion) {
          notifiedUpdateVersion = latest;
          sendSystemNotification(
            `app-update-${latest}`,
            L(`发现 Mirage 新版本 v${latest}`, `Mirage v${latest} available`),
            L("点击前往设置即可校验并一键安装更新。", "Click to open Settings and install the update."),
            () => openDeckAt("updates"),
          );
        }
      } catch (error) {
        if (!retry) scheduleUpdateRetry(error, () => runBackgroundUpdateCheck(true, true));
      } finally {
        bgChecking = false;
      }
    };
    const initialUpdateTimer = setTimeout(() => { void runBackgroundUpdateCheck(true); }, 15_000);
    initialUpdateTimer.unref();
    const periodicUpdateTimer = setInterval(() => { void runBackgroundUpdateCheck(true); }, 2 * 60 * 60 * 1000);
    periodicUpdateTimer.unref();
    app.on("browser-window-focus", () => { void runBackgroundUpdateCheck(false); });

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
    if (updateArg) await markReady();
    if (rolledBack) void dialog.showMessageBox({
      type: "warning",
      message: L("新版未能启动，已恢复原版本。","Startup failed. Your previous version was restored."),
      detail: L("请检查系统安装权限，或从下载目录手动安装。","Check macOS permissions or install manually from Downloads."),
    });
  }).catch(err => {
    console.error("[mirage-desktop] startup failed:", err);
    const msg = err instanceof Error ? err.message : String(err);
    const detail = /EADDRINUSE/i.test(msg)
      ? L(`本地端口 ${PORT} 已被其他进程占用。请关闭冲突进程或通过 MIRAGE_PORT 指定其他端口后重试。\n\n原始错误：${msg}`, `Port ${PORT} is in use. Close the conflicting application or set MIRAGE_PORT.\n\n${msg}`)
      : msg;
    if (!updateArg) dialog.showErrorBox(L("Mirage 启动失败", "Mirage failed to start"), detail);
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
