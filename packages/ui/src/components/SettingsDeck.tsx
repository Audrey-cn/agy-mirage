import {useEffect, useState} from 'react';
import {Download, Eye, ShieldCheck, Upload} from 'lucide-react';
import type {DesktopPrefs, RecordEntry, Takeover} from '../api/client';
import {useI18n} from '../i18n.js';

export interface SettingsDeckProps {
  status: {host: string; port: number} | null;
  takeover: Takeover | null;
  preview: {before: unknown; after: unknown} | null;
  records: RecordEntry[];
  onPreviewSource: (source?: string) => Promise<void>;
  onRestore: (source: string) => Promise<void>;
  onExportBundle: () => Promise<void>;
  onImportBundle: (file: File) => Promise<void>;
  onOpenWelcome?: () => void;
  appearance?:React.ReactNode;
  backupRequest?:number;
  onBackupsOpened?:()=>void;
  connectionBar: React.ReactNode;
}

type SettingsTab = 'engine' | 'backups' | 'about';

export default function SettingsDeck({
  status,
  takeover,
  preview,
  records,
  onPreviewSource,
  onRestore,
  onExportBundle,
  onImportBundle,
  onOpenWelcome,
  appearance, backupRequest,onBackupsOpened,connectionBar,
}: SettingsDeckProps) {
  const {t, lang} = useI18n();
  const L = (zh: string, en: string) => (lang === 'zh' ? zh : en);
  const desktop = typeof window === 'undefined' ? undefined : window.mirageDesktop;
  const [version,setVersion] = useState('');
  const [update,setUpdate] = useState<{latest:string;available:boolean}>();
  const [failure,setFailure] = useState('check');
  const failureMessages:Record<string,string> = {
    check:L('无法检查更新，请重试。','Unable to check for updates. Try again.'),
    network:L('无法连接 GitHub，请检查网络后重试。','Cannot reach GitHub. Check your connection and retry.'),
    timeout:L('连接 GitHub 超时，请稍后重试。','GitHub timed out. Try again later.'),
    service:L('GitHub 服务暂时不可用，请稍后重试。','GitHub is temporarily unavailable. Try again later.'),
    limit:L('GitHub 已限制请求频率，请稍后再检查。','GitHub rate limit reached. Check again later.'),
    http:L('GitHub 未返回正式版信息，请稍后重试。','GitHub did not return a release. Try again later.'),
    metadata:L('正式版信息或安装文件不完整，请稍后再检查。','Release details or files are incomplete. Check again later.'),
    tls:L('无法验证 GitHub 的安全连接，请检查系统时间与网络设置。','Cannot verify the GitHub connection. Check the system clock and network settings.'),
    download:L('下载或校验未完成，请重新检查更新。','Download or verification failed. Check for updates again.'),
  };
  const [phase,setPhase] = useState<'idle'|'checking'|'downloading'|'saved'|'failed'|'ready'|'busy'|'installing'|'installFailed'>('idle');
  useEffect(()=>{ void desktop?.version?.().then(setVersion).catch(()=>setPhase('failed')); },[desktop]);
  useEffect(()=>{
    if(!desktop) return;
    const apply = (info: {latest:string; available:boolean; ready?:boolean} | null) => {
      if (!info) return;
      setUpdate(info);
      if (info.ready) setPhase('ready');
    };
    void desktop.getUpdateState?.().then(apply).catch(() => {});
    return desktop.onUpdateAvailable?.(apply);
  },[desktop]);
  const busyUpdate = phase==='checking' || phase==='downloading' || phase==='installing';
  const canInstall = phase==='ready' || phase==='busy';
  async function checkUpdate() {
    setPhase('checking');
    setUpdate(undefined);
    try {
      const info=await desktop!.checkUpdate!();
      if ('error' in info) { setFailure(info.error); setPhase('failed'); return; }
      setUpdate(info);
      setPhase(info.ready?'ready':'idle');
    } catch { setFailure('check'); setPhase('failed'); }
  }
  async function getUpdate() {
    if (!update?.available) return;
    try {
      if (!canInstall) {
        setPhase('downloading');
        const result=await desktop!.downloadUpdate!(update.latest);
        if (typeof result==='object') {
          setFailure(result.error); setUpdate(undefined); setPhase('failed'); return;
        }
        if (result!=='ready') { setPhase('saved'); return; }
      }
      setPhase('installing');
      setPhase(await desktop!.installUpdate!(update.latest));
    }
    catch { setFailure('download'); setUpdate(undefined); setPhase('failed'); }
  }
  const [tab, setTab] = useState<SettingsTab>(takeover?.configInvalid ? 'backups' : 'engine');
  useEffect(()=>{if(backupRequest){setTab('backups');onBackupsOpened?.()}},[backupRequest,onBackupsOpened]);
  const [diffSource, setDiffSource] = useState<string>('');
  const [diffLabel, setDiffLabel] = useState<string>('');
  const [desktopPrefs, setDesktopPrefs] = useState<DesktopPrefs>({autoLaunch: false, autoTakeoverOnLaunch: false, systemNotifications: true, autoCheckUpdates: true});
  const [prefsError,setPrefsError]=useState(false);
  const [updating,setUpdating]=useState(false);
  const hasDesktopBridge = typeof window !== 'undefined' && Boolean(window.mirageDesktop?.getPrefs);

  useEffect(() => {
    if (!hasDesktopBridge) return;
    const refresh=()=>void window.mirageDesktop?.getPrefs?.().then(setDesktopPrefs).catch(()=>setPrefsError(true));
    refresh();return window.mirageDesktop?.onRefreshState?.(refresh);
  }, [hasDesktopBridge]);

  const toggleDesktopPref = async (key: keyof DesktopPrefs) => {
    if (!window.mirageDesktop?.setPrefs) return;
    if(updating)return;
    setUpdating(true);
    try {setDesktopPrefs(await window.mirageDesktop.setPrefs({[key]: !desktopPrefs[key]}));setPrefsError(false)}
    catch {setPrefsError(true)}
    finally {setUpdating(false)}
  };

  const ruleCount = (rules: string[]) =>
    records.reduce(
      (sum, r) => sum + r.sanitizations.reduce((a, s) => a + (rules.includes(s.rule) ? s.count || 1 : 0), 0),
      0,
    );

  const engineCards = [
    {
      title: L('防断流指数退避重试', 'Anti-Drop Exponential Retry'),
      desc: L('单节点遇 429/502/503/529 首包前静默重试，防止长任务中断', 'Silently retries transient 429/5xx before first byte so long agent runs never break'),
      hits: ruleCount(['transient_retry', 'failover_triggered']),
    },
    {
      title: L('上游三态熔断器', 'Upstream Circuit Breaker'),
      desc: L('连续故障自动冷却 30s 并 0ms 跳过坏节点，到期半开自动恢复', 'Trips after 3 consecutive errors, skips at 0ms, and auto-recovers via half-open probe'),
      hits: ruleCount(['circuit_breaker_skipped']),
    },
    {
      title: L('全协议 Prompt Caching 省流', 'Auto Prompt Caching'),
      desc: L('自动为 Anthropic/MiniMax 注入 3 断点缓存，400 自动降级重试', 'Injects 3 ephemeral cache breakpoints for Anthropic/MiniMax with automatic 400 fallback'),
      hits: ruleCount(['prompt_cache_injected']),
    },
    {
      title: L('历史旧图自动瘦身', 'History Image Pruning'),
      desc: L('只保留最近 N 张高清原图、折叠历史旧图 base64，不伤文本缓存', 'Keeps the latest N images and folds older base64 turns without breaking text prefix cache'),
      hits: ruleCount(['history_images_pruned']),
    },
    {
      title: L('上下文爆窗自救 & 历史折叠', 'Context Overflow Self-Rescue'),
      desc: L('早期超长工具日志自动头尾折叠，遇 400/413 爆窗自动紧急压缩单节点重试或切大窗口备援', 'Folds oversized history tool logs, emergency-compacts on 400/413 overflow, and fails over if needed'),
      hits: ruleCount(['context_overflow_failover', 'context_overflow_compacted', 'history_tool_output_folded']),
    },
    {
      title: L('同厂商多 Key 配额池', 'Multi-Key Quota Pool'),
      desc: L('429 临时冷却无感轮转，401/402/403 持久标红提示替换失效 Key', 'Rotates on 429 with ephemeral cooldown and persists redacted alerts for dead 401/402/403 keys'),
      hits: ruleCount(['key_rotated']),
    },
  ];

  const modeBadge = (mode?: 'official' | 'bridged' | 'external') => {
    if (mode === 'bridged') return <span className="mini-tag green">{L('Mirage 接管', 'Mirage Bridged')}</span>;
    if (mode === 'external') return <span className="mini-tag amber">{L('外部网关', 'External Gateway')}</span>;
    return <span className="mini-tag">{L('官方直连', 'Official Direct')}</span>;
  };

  return (
    <div>
      <div className="view-heading">
        <h2>{L('设置与关于', 'Settings & About')}</h2>
        <div style={{display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap'}}>
          {onOpenWelcome && (
            <button type="button" className="secondary-button" style={{padding: '5px 10px', fontSize: 11.5}} onClick={onOpenWelcome}>
              {L('查看新手导览', 'Quick Guide')}
            </button>
          )}
          <div className="eco-tabs" role="tablist">
            {([
              ['engine', L('通用', 'General')],
              ['backups', L('配置与备份', 'Config & Backups')],
              ['about', L('关于与声明', 'About')],
            ] as [SettingsTab, string][]).map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {desktop?.checkUpdate && (
        <div
          className="panel"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
            marginBottom: 12,
            ...(update?.available ? { borderColor: 'var(--accent)', boxShadow: '0 0 0 1px color-mix(in srgb, var(--accent) 25%, transparent)' } : {}),
          }}
        >
          <div style={{display: 'grid', gap: 3, minWidth: 0}}>
            <div style={{display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap'}}>
              <strong style={{fontSize: 13.5}}>{L('软件更新', 'Software Updates')}</strong>
              {version && <span className="mini-tag tabular-nums">v{version}</span>}
              {update?.available && (
                <span className="mini-tag green tabular-nums">
                  {L(`发现新版本 v${update.latest}`, `v${update.latest} available`)}
                </span>
              )}
            </div>
            <span className="update-status" style={{fontSize: 12, color: 'var(--muted)'}} role={phase==='failed' || phase==='installFailed'?'alert':'status'}>
              {phase==='failed' ? (failureMessages[failure] ?? failureMessages.check)
                : phase==='ready' ? L('已校验','Verified')+' v'+update?.latest
                : phase==='busy' ? L('网关仍有请求，请在完成后重试安装。','Gateway requests are active. Retry after they finish.')
                : phase==='installing' ? L('准备安装','Preparing')+' v'+update?.latest+'…'
                : phase==='installFailed' ? L('无法安装，原版本仍在运行。请重新下载或检查安装权限。','Installation failed. Mirage is still running. Download again or check permissions.')
                : phase==='saved' ? L('已校验安装包。请在下载目录中打开并完成安装。','Verified. Open the installer in Downloads to finish.')
                : phase==='downloading' && update ? L('下载并校验','Downloading and verifying')+' v'+update.latest+'…'
                : update ? L('GitHub 正式版','GitHub release')+' v'+update.latest+(update.available?'':L(' · 已是最新版本',' · Up to date'))
                : desktopPrefs.autoCheckUpdates !== false
                  ? L('已开启后台静默巡检，发现新版本时主动提醒。','Checks GitHub silently in the background and notifies on new releases.')
                  : L('仅在手动点击后连接 GitHub 检查更新。','Connects to GitHub only when requested.')}
            </span>
          </div>
          <div className="actions" style={{flexWrap:'wrap',gap:10,alignItems:'center'}}>
            <label style={{display:'inline-flex',alignItems:'center',gap:6,fontSize:12,color:'var(--muted)',cursor:hasDesktopBridge?'pointer':'not-allowed'}}>
              <input
                type="checkbox"
                disabled={!hasDesktopBridge}
                checked={desktopPrefs.autoCheckUpdates !== false}
                onChange={() => void toggleDesktopPref('autoCheckUpdates')}
                style={{width:14,height:14,accentColor:'var(--accent)'}}
              />
              {L('自动检查更新', 'Auto-check')}
            </label>
            <div className="update-buttons">
              <button className="secondary-button check-update" disabled={busyUpdate} onClick={checkUpdate}>
                {phase==='checking' ? L('正在检查…','Checking…') : L('检查更新','Check for updates')}
              </button>
              {update?.available && phase!=='saved' && (
                <button className="primary-button download-update" disabled={busyUpdate} onClick={getUpdate}>
                  {phase==='installing' ? L('准备安装…','Preparing…') : canInstall ? L('安装并重启','Install and restart')
                  : phase==='downloading' ? L('下载中…','Downloading…') : L('下载并安装','Download update')}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'engine' && (
        <div style={{display: 'grid', gap: 12}}>
          {appearance}
          {prefsError&&<p role="alert" className="error">{L('系统设置未同步，请检查登录项和数据目录权限后重试。','Settings could not be synchronized. Check login permissions and data directory access, then retry.')}</p>}
          <div className="panel" style={{display: 'grid', gap: 10}}>
            <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap'}}>
              <div>
                <strong style={{fontSize: 13}}>{L('桌面端开机自启与自动接管', 'Desktop Auto-Launch & Auto-Takeover')}</strong>
                <small className="muted" style={{display: 'block', marginTop: 2}}>
                  {L('适合将 Mirage 作为日常主力网关常驻菜单栏，开机即用无需每次手动点击接管', 'Start Mirage in the background when you sign in.')}
                </small>
              </div>
              {!hasDesktopBridge && (
                <span className="mini-tag">{L('仅桌面客户端生效', 'Desktop App Only')}</span>
              )}
            </div>
            <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10}}>
              <label className="sub-card" style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 12px', cursor: hasDesktopBridge ? 'pointer' : 'not-allowed', opacity: hasDesktopBridge ? 1 : 0.65}}>
                <div>
                  <strong style={{fontSize: 12.5, display: 'block'}}>{L('开机静默自启动', 'Launch Silently at Login')}</strong>
                  <small className="muted">{L('登录后在后台启动网关，不打开主窗口', 'Start the gateway at login without opening the main window.')}</small>
                </div>
                <input
                  type="checkbox"
                  disabled={!hasDesktopBridge}
                  checked={desktopPrefs.autoLaunch}
                  onChange={() => void toggleDesktopPref('autoLaunch')}
                  style={{width: 16, height: 16, accentColor: 'var(--accent)', flex: 'none'}}
                />
              </label>
              <label className="sub-card" style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 12px', cursor: hasDesktopBridge ? 'pointer' : 'not-allowed', opacity: hasDesktopBridge ? 1 : 0.65}}>
                <div>
                  <strong style={{fontSize: 12.5, display: 'block'}}>{L('启动时自动接管 Antigravity', 'Auto-Takeover on Launch')}</strong>
                  <small className="muted">{L('网关就绪后自动接管官方直连配置（自动回挂 MCP 生图，不覆盖外部网关）', 'Use Mirage for direct connections when routes exist. Existing third-party gateways are preserved.')}</small>
                </div>
                <input
                  type="checkbox"
                  disabled={!hasDesktopBridge}
                  checked={desktopPrefs.autoTakeoverOnLaunch}
                  onChange={() => void toggleDesktopPref('autoTakeoverOnLaunch')}
                  style={{width: 16, height: 16, accentColor: 'var(--accent)', flex: 'none'}}
                />
              </label>
              <label className="sub-card" style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 12px', cursor: hasDesktopBridge ? 'pointer' : 'not-allowed', opacity: hasDesktopBridge ? 1 : 0.65}}>
                <div>
                  <strong style={{fontSize: 12.5, display: 'block'}}>{L('系统级事件通知', 'System OS Notifications')}</strong>
                  <small className="muted">{L('主窗口在后台时，提醒思考守护、生图配置和鉴权、额度或限流异常。同类通知每分钟最多一次。', 'When Mirage is in the background, notify about reasoning, images, access, quota and rate limits. Repeated alerts are limited to once a minute.')}</small>
                </div>
                <input
                  type="checkbox"
                  disabled={!hasDesktopBridge}
                  checked={desktopPrefs.systemNotifications !== false}
                  onChange={() => void toggleDesktopPref('systemNotifications')}
                  style={{width: 16, height: 16, accentColor: 'var(--accent)', flex: 'none'}}
                />
              </label>
            </div>
          </div>

          <div className="info-banner" style={{marginBottom: 0}}>
            {L(
              '以下 6 项内核守护默认在后台静默运行，无需繁琐配置即可保护你的每次长会话；单厂商微调可在「供应商 → 编辑 → 高级兼容」中调整。',
              'These 6 core guards run silently in the background with zero setup. Fine-tune per provider in Providers → Edit → Compatibility.',
            )}
          </div>
          <div className="engine-grid">
            {engineCards.map(c => (
              <div className="panel" key={c.title} style={{display: 'grid', gap: 6}}>
                <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8}}>
                  <strong style={{fontSize: 13}}>{c.title}</strong>
                  <span className="mini-tag green tabular-nums">
                    <i className="dot" style={{width: 5, height: 5, marginRight: 2}} />
                    {c.hits > 0 ? L(`已守护 ${c.hits} 次`, `${c.hits} hits`) : L('已启用', 'Active')}
                  </span>
                </div>
                <p style={{margin: 0, fontSize: 11.5}}>{c.desc}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'backups' && (
        <div style={{display: 'grid', gap: 12}}>
          <div className="panel" style={{display: 'grid', gap: 10}}>
            <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8}}>
              <div>
                <strong style={{fontSize: 13}}>{L('脱敏配置迁移', 'Redacted Config Migration')}</strong>
                <small className="muted">{L('跨设备导出/导入供应商骨架与槽位拓扑（绝不含明文密钥，本机已有密钥自动保留）', 'Export/import provider & slot topology across devices (zero raw keys; local keys preserved)')}</small>
              </div>
              <div className="actions">
                <button type="button" className="secondary-button" onClick={() => void onExportBundle()}>
                  <Download size={14} /> {L('导出脱敏 JSON', 'Export Redacted JSON')}
                </button>
                <label className="secondary-button" style={{cursor: 'pointer'}}>
                  <Upload size={14} /> {L('导入配置 JSON', 'Import JSON')}
                  <input
                    type="file"
                    accept=".json,application/json"
                    style={{display: 'none'}}
                    onChange={e => {
                      const f = e.target.files?.[0];
                      if (f) void onImportBundle(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </div>
          </div>

          <div className="panel" style={{display: 'grid', gap: 10}}>
            <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8}}>
              <div>
                <strong style={{fontSize: 13}}>{L('Antigravity 配置快照时间轴', 'Antigravity Config Backup Timeline')}</strong>
                <small className="muted">{takeover?.configPath || t.takeover.noPath}</small>
              </div>
              <div className="actions">
                <button type="button" className="secondary-button" onClick={() => void onRestore('baseline')}>
                  {t.takeover.restoreBaseline}
                </button>
                <button type="button" className="secondary-button" disabled={takeover?.configInvalid} onClick={() => {if(window.confirm(L('将移除网关与自定义模型列表，保留当前配置备份。继续吗？','Remove the gateway and custom model list after backing up?'))) void onRestore('official')}}>
                  {t.takeover.restoreOfficial}
                </button>
              </div>
            </div>

            {takeover?.backups.length ? (
              <div className="backup-list">
                {takeover.backups.map(b => {
                  const title = b.isBaseline ? t.takeover.baseline : t.takeover.snapshot;
                  const time = new Date(b.createdAt).toLocaleString(lang === 'zh' ? 'zh-CN' : 'en-US');
                  return (
                    <div className="backup-row" key={b.filename}>
                      <div style={{minWidth: 0, flex: 1}}>
                        <div style={{display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap'}}>
                          <strong style={{fontSize: 12}}>{title}</strong>
                          {modeBadge(b.summary?.mode)}
                          {b.summary && (
                            <span className="count tabular-nums">
                              {L(`${b.summary.modelCount} 个模型槽位`, `${b.summary.modelCount} model slot(s)`)}
                            </span>
                          )}
                        </div>
                        <small className="muted" style={{marginTop: 3}}>
                          {time}
                          {b.summary?.gatewayUrl ? ` · ${b.summary.gatewayUrl}` : ''}
                        </small>
                      </div>
                      <div className="actions">
                        <button
                          type="button"
                          className="secondary-button"
                          style={{padding: '5px 9px'}}
                          onClick={() => {
                            setDiffSource(b.filename);
                            setDiffLabel(`${title} (${time})`);
                            void onPreviewSource(b.filename);
                          }}
                        >
                          <Eye size={13} /> {L('对比差异', 'Diff')}
                        </button>
                        <button type="button" className="text-button" onClick={() => void onRestore(b.filename)}>
                          {t.takeover.restore}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="muted" style={{margin: 0}}>{t.takeover.noBackups}</p>
            )}
          </div>

          <div className="panel" style={{display: 'grid', gap: 8}}>
            <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between'}}>
              <strong style={{fontSize: 13}}>
                {diffSource ? L(`差异对比：当前配置 → ${diffLabel}`, `Diff: Current → ${diffLabel}`) : L('当前接管预览（脱敏）', 'Takeover Preview (Redacted)')}
              </strong>
              {diffSource && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    setDiffSource('');
                    setDiffLabel('');
                    void onPreviewSource(undefined);
                  }}
                >
                  {L('切回接管预览', 'Back to takeover preview')}
                </button>
              )}
            </div>
            <div className="diff" style={{marginTop: 4}}>
              <div>
                <span>{L('当前磁盘配置', 'Current on disk')}</span>
                <pre>{JSON.stringify(preview?.before ?? {}, null, 2)}</pre>
              </div>
              <div>
                <span>{diffSource ? L('目标快照内容', 'Selected snapshot') : L('接管后配置', 'After takeover')}</span>
                <pre>{JSON.stringify(preview?.after ?? {}, null, 2)}</pre>
              </div>
            </div>
          </div>

          <details className="disclosure">
            <summary>
              {L('高级：切换连接的网关地址', 'Advanced: Override Gateway Connection')}
              <small>{status ? `${status.host}:${status.port}` : t.shell.gatewayOffline}</small>
            </summary>
            <div className="disclosure-body">{connectionBar}</div>
          </details>
        </div>
      )}

      {tab === 'about' && (
        <div className="panel" style={{display: 'grid', gap: 12}}>
          <div style={{display: 'flex', alignItems: 'center', gap: 10}}>
            <ShieldCheck size={20} style={{color: '#12a77a'}} />
            <div>
              <strong style={{fontSize: 14}}>Mirage (agy-mirage){version && " · v"+version}</strong>
              <small className="muted">{L('Antigravity 专属全协议 GenAI 网关与热切换控制台', 'Universal GenAI Gateway & Hot-Switch Control Deck for Antigravity')}</small>
            </div>
          </div>
          <div style={{display: 'grid', gap: 6, fontSize: 12, color: 'var(--muted)', lineHeight: 1.7}}>
            <div>• {L('隐私与安全声明：所有 API 密钥与配置文件仅保存在本机 0600 权限目录（~/.agy-mirage），绝不上传任何第三方服务器；实时观测与统计仅保存结构化数值，不持久化对话原文。', 'Privacy & Security: All API keys and configs stay strictly on your machine (0600 permissions in ~/.agy-mirage). Zero cloud telemetry; stats store numeric counters only, never prompt text.')}</div>
            <div>• {L('配置安全承诺：首次接管前自动保存不可变初始基线快照（baseline-original.json），随时可一键无损还原官方直连或任意历史配置。', 'Config Safety: Immutable baseline snapshot is saved before first takeover; one-click lossless restore anytime.')}</div>
            <div>• {L('网关监听：严格绑定 127.0.0.1 回环地址，不对外网暴露端口。', 'Network Scope: Strictly bound to 127.0.0.1 loopback; never exposed to LAN or WAN.')}</div>
          </div>
        </div>
      )}
    </div>
  );
}
