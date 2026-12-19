window.__ModuleLoader__.load({
  id: 'dsh-pi-ai-connector',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const PANEL_ID = 'dsh-pi-ai-connector'
    const BASE = '/plugins/dsh-pi-ai-connector'
    const ORIGIN = typeof location !== 'undefined' && location.origin && location.origin !== 'null' ? location.origin : ''
    const STATUS_PATH = `${ORIGIN}${BASE}/status`
    const ACTION_PATH = `${ORIGIN}${BASE}/action`
    const STYLE_ID = 'dsh-pi-ai-connector-styles'

    const isZh = typeof navigator !== 'undefined' && /^zh/i.test(String(navigator.language || ''))
    const L = isZh
      ? {
          navLabel: 'pi-ai 订阅',
          title: 'pi-ai OAuth 订阅直连',
          subtitle: '统一管理 GitHub Copilot、OpenAI Codex 等 OAuth 订阅提供商，支持多账号隔离归档、原生模型路由与额度监控（不含 API Key 提供商）。',
          loading: '正在加载状态…',
          loadFailed: '状态加载失败',
          retry: '重试',
          signIn: '登录账号',
          addAccount: '添加账号',
          addAccountNote: '当前已有活跃账号。新增账号授权后将立即生效并归档，原账号仍保留在账号列表中，可随时一键切换。',
          signOut: '退出登录',
          refresh: '刷新额度',
          refreshShort: '刷新',
          refreshing: '刷新中…',
          verify: '校验连通性',
          notLoggedIn: '未登录',
          loginPending: '等待浏览器完成授权…',
          loginConnecting: '正在连接授权服务…',
          loginDone: '登录成功',
          loginCancelled: '已取消登录',
          loginFailed: '登录失败',
          openAuthPage: '打开授权页面',
          codeLabel: '一次性设备码',
          codeHint: '点击下方按钮打开授权页面并输入此设备码完成授权（约 15 分钟内有效）。',
          enterpriseLabel: 'GitHub Enterprise 域名（可选，留空为 github.com）',
          enterprisePlaceholder: 'company.ghe.com',
          cancel: '取消',
          close: '关闭',
          tryAgain: '重试登录',
          confirmTitle: '退出当前账号',
          confirmSignOut: '退出登录仅移除当前活跃路由凭据，账号归档仍保留，可随时切换回来。',
          account: '账号',
          plan: '订阅',
          org: '组织',
          endpoint: 'API 端点',
          recordExpires: 'Token 有效期至',
          lastVerifyAt: '上次校验',
          verifyOk: '连通性正常',
          verifyFail: '校验失败',
          quotaTitle: '订阅与额度',
          quotaNoData: '暂未获取到额度信息。',
          quotaReset: '额度重置于',
          quotaUnlimited: '无限制',
          quotaTokenTip: '按 Token 计费',
          quotaNoQuotaHint: '受限/无额度',
          connectionTitle: '连接信息',
          modelsTitle: '模型配置',
          modelsEmpty: '模型目录尚未载入，请稍候或点击「校验连通性」。',
          modelsNoEligible: '当前账号无可用模型，已自动撤回模型选择器路由。',
          modelsReadOnly: '只读快照，切换到此账号后可编辑模型开关。',
          modelsSearch: '搜索模型名称或 ID…',
          filterAll: '全部',
          filterEnabled: '已启用',
          filterReasoning: '支持推理',
          filterPromo: '限时折扣',
          modelsColModel: '模型',
          modelsColContext: '上下文',
          modelsColReasoning: '推理档位',
          modelsColPricing: 'Token 单价 (USD / 1M)',
          modelsColCaps: '能力',
          modelsToggleAll: '全选模型',
          modelsDefaultTag: '官方默认',
          modelsDiyDefaultTag: 'DIY 默认',
          modelsSetDefault: '设为默认',
          modelsClearDefault: '取消 DIY 默认',
          modelsDefaultSaved: n => `已将 ${n} 设为默认模型`,
          modelsDefaultCleared: '已恢复官方默认模型',
          modelsKeptDefault: n => `已仅保留默认模型 ${n}`,
          modelsEnabledAll: '已启用全部模型',
          modelsLastOne: '至少保留一个模型',
          modelsDefaultReasoning: '默认推理档位',
          modelsDefaultReasoningSaved: e => `默认推理档位已设为 ${e}`,
          accountsTitle: '多账号管理',
          accountsHint: '每个账号独立保存配额、模型开关与连接信息，切换无需重新授权。',
          accountsEmpty: '暂无已保存账号，点击右上角登录你的首个 OAuth 订阅账号。',
          accountsActive: '使用中',
          accountsSwitch: '切换',
          accountsSwitching: '切换中…',
          accountsRemove: '删除',
          accountsRemoveTitle: '删除账号',
          accountsRemoveConfirm: (l, act, next) => act
            ? (next ? `删除 @${l} 的活跃凭据与归档，并自动切换到 @${next}？` : `删除最后一个活跃账号 @${l} 并退出登录？`)
            : `删除 @${l} 的本地归档？当前活跃账号不受影响。`,
          accountsModels: (en, tot) => tot === 0 ? '无可用模型' : (tot != null ? `${en ?? tot} / ${tot} 模型` : (en != null ? `${en} 模型` : '目录未加载')),
          accountsCachedNotice: t => `快照于 ${t} · 切换后自动刷新`,
          switched: l => `已切换到 @${l}`,
          switchMismatch: (t, a) => `切换未生效：目标 @${t}，当前仍为 @${a}`,
          removedAccount: l => `已删除 @${l}`,
          removedAndSwitched: (l, n) => `已删除 @${l} 并切换到 @${n}`,
          removedActiveLast: l => `已删除 @${l} 并退出登录`,
          refreshed: '订阅与额度已刷新',
          loggedOut: '已退出当前账号',
          pillTitle: 'pi-ai 订阅额度与账号切换',
          pillCurrentModel: '当前模型',
          pillStatusStandby: '待机',
          pillStatusNoModels: '无模型',
          pillInactiveNoModels: name => `当前 ${name} 账号无可用模型，路由已停用；请在下方切换其他账号。`,
          pillInactiveOtherProvider: (cur, name) => cur ? `当前正在使用 ${cur}，${name} 处于待机状态。` : `当前正在使用其他模型，${name} 处于待机状态。`,
          pillSwitchTo: name => `切回 ${name}`,
          pillSwitchAccount: '快速切换账号',
          pillNoModelSelected: '未选择模型',
          pillPriceStd: '标准',
          pillPriceLong: '长上下文',
          priceCategory: c => ({ low: '低价', medium: '标准', high: '高价', very_high: '超高价', legacy: '旧版' }[c] ?? c),
          dismiss: '关闭',
          copy: '复制',
          copied: '已复制',
          loginStep1: '1. 复制一次性设备码',
          loginStep2: '2. 打开浏览器输入设备码完成授权',
          footnote: '凭据保存在 DSH 凭据存储（~/.dsh/.credentials.yaml，记录 llm-pi-ai/<provider>），绝不写入项目文件。',
        }
      : {
          navLabel: 'pi-ai Auth',
          title: 'pi-ai OAuth Subscription Connector',
          subtitle: 'Unified OAuth subscription management for GitHub Copilot, OpenAI Codex, and more (API-key providers stay in DSH Settings).',
          loading: 'Loading status…',
          loadFailed: 'Failed to load status',
          retry: 'Retry',
          signIn: 'Sign in',
          addAccount: 'Add account',
          addAccountNote: 'An account is already signed in. Adding another account activates and archives it immediately while keeping existing accounts for one-click switching.',
          signOut: 'Sign out',
          refresh: 'Refresh quota',
          refreshShort: 'Refresh',
          refreshing: 'Refreshing…',
          verify: 'Verify',
          notLoggedIn: 'Not signed in',
          loginPending: 'Waiting for browser authorization…',
          loginConnecting: 'Connecting to auth server…',
          loginDone: 'Signed in',
          loginCancelled: 'Sign-in cancelled',
          loginFailed: 'Sign-in failed',
          openAuthPage: 'Open authorization page',
          codeLabel: 'One-time code',
          codeHint: 'Open the authorization page below and enter this code (valid for ~15 minutes).',
          enterpriseLabel: 'GitHub Enterprise domain (optional; leave empty for github.com)',
          enterprisePlaceholder: 'company.ghe.com',
          cancel: 'Cancel',
          close: 'Close',
          tryAgain: 'Retry',
          confirmTitle: 'Sign out',
          confirmSignOut: 'Signing out removes only the active route credential; the archive is kept so you can switch back anytime.',
          account: 'Account',
          plan: 'Plan',
          org: 'Organization',
          endpoint: 'Endpoint',
          recordExpires: 'Token expires',
          lastVerifyAt: 'Last verify',
          verifyOk: 'OK',
          verifyFail: 'Failed',
          quotaTitle: 'Subscription & quota',
          quotaNoData: 'No quota data yet.',
          quotaReset: 'Resets at',
          quotaUnlimited: 'Unlimited',
          quotaTokenTip: 'Token-based billing',
          quotaNoQuotaHint: 'Limited / no quota',
          connectionTitle: 'Connection',
          modelsTitle: 'Models',
          modelsEmpty: 'Catalog not loaded yet; click Verify to fetch.',
          modelsNoEligible: 'No eligible models on this account; route withdrawn.',
          modelsReadOnly: 'Read-only snapshot; switch to this account to edit model toggles.',
          modelsSearch: 'Search model name or ID…',
          filterAll: 'All',
          filterEnabled: 'Enabled',
          filterReasoning: 'Reasoning',
          filterPromo: 'Promo',
          modelsColModel: 'Model',
          modelsColContext: 'Context',
          modelsColReasoning: 'Reasoning',
          modelsColPricing: 'Prices (USD / 1M)',
          modelsColCaps: 'Caps',
          modelsToggleAll: 'Enable all',
          modelsDefaultTag: 'default',
          modelsDiyDefaultTag: 'DIY default',
          modelsSetDefault: 'Set default',
          modelsClearDefault: 'Reset default',
          modelsDefaultSaved: n => `Set ${n} as default`,
          modelsDefaultCleared: 'Restored catalog default',
          modelsKeptDefault: n => `Kept only ${n}`,
          modelsEnabledAll: 'Enabled all models',
          modelsLastOne: 'Keep at least one model',
          modelsDefaultReasoning: 'Default reasoning',
          modelsDefaultReasoningSaved: e => `Default reasoning set to ${e}`,
          accountsTitle: 'Accounts',
          accountsHint: 'Each account keeps its own quota, model toggles, and connection state.',
          accountsEmpty: 'No saved accounts yet. Sign in to add your first OAuth subscription.',
          accountsActive: 'Active',
          accountsSwitch: 'Switch',
          accountsSwitching: 'Switching…',
          accountsRemove: 'Remove',
          accountsRemoveTitle: 'Remove account',
          accountsRemoveConfirm: (l, act, next) => act
            ? (next ? `Remove @${l} and auto-switch to @${next}?` : `Remove @${l} and sign out?`)
            : `Remove archive for @${l}?`,
          accountsModels: (en, tot) => tot === 0 ? 'No models' : (tot != null ? `${en ?? tot}/${tot} models` : (en != null ? `${en} models` : 'Pending')),
          accountsCachedNotice: t => `Snapshot ${t} · switch to refresh`,
          switched: l => `Switched to @${l}`,
          switchMismatch: (t, a) => `Switch did not take effect: requested @${t}, active is @${a}`,
          removedAccount: l => `Removed @${l}`,
          removedAndSwitched: (l, n) => `Removed @${l} and switched to @${n}`,
          removedActiveLast: l => `Removed @${l} and signed out`,
          refreshed: 'Quota refreshed',
          loggedOut: 'Signed out',
          pillTitle: 'pi-ai subscription & quota',
          pillCurrentModel: 'Selected model',
          pillStatusStandby: 'Standby',
          pillStatusNoModels: 'No models',
          pillInactiveNoModels: name => `${name} account has no eligible models; route disabled. Switch accounts below.`,
          pillInactiveOtherProvider: (cur, name) => cur ? `Using ${cur}; ${name} is on standby.` : `Using another provider; ${name} is on standby.`,
          pillSwitchTo: name => `Switch to ${name}`,
          pillSwitchAccount: 'Quick switch account',
          pillNoModelSelected: 'No model selected',
          pillPriceStd: 'Std',
          pillPriceLong: 'Long',
          priceCategory: c => c,
          dismiss: 'Dismiss',
          copy: 'Copy',
          copied: 'Copied',
          loginStep1: '1. Copy one-time code',
          loginStep2: '2. Open browser and authorize',
          footnote: 'Credentials are stored in DSH credential store (~/.dsh/.credentials.yaml under llm-pi-ai/<provider>).',
        }

    const css = `
      .piac-page{padding:0;max-width:1160px;width:100%;height:100%;overflow:hidden;box-sizing:border-box;margin:0 auto;display:flex;flex-direction:column}
      .piac-topbar{flex:none;padding:16px 24px 12px;display:flex;flex-direction:column;gap:12px;border-bottom:1px solid var(--dsw-alias-border-secondary,rgba(127,127,127,.14))}
      .piac-scroll{flex:1;min-height:0;overflow-y:auto;padding:14px 24px 36px;display:flex;flex-direction:column;gap:14px}
      .piac-header{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
      .piac-title{font-size:19px;font-weight:650;margin:0;display:flex;align-items:center;gap:8px}
      .piac-title-icon{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4c9aff) 14%,transparent);color:var(--dsw-alias-brand-primary,#4c9aff)}
      .piac-version{font-size:11px;opacity:.7;border:1px solid var(--dsw-alias-border-secondary,rgba(127,127,127,.25));border-radius:999px;padding:1px 7px}
      .piac-sub{font-size:12px;opacity:.62;margin-top:4px;line-height:1.5}
      .piac-tabs{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
      .piac-tab{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:999px;border:1px solid var(--dsw-alias-border-secondary,rgba(127,127,127,.24));background:transparent;color:inherit;font:inherit;font-size:12.5px;font-weight:550;cursor:pointer;opacity:.78;transition:all .15s ease}
      .piac-tab:hover{opacity:1;background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.1))}
      .piac-tab.active{opacity:1;border-color:var(--dsw-alias-brand-primary,#4c9aff);background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4c9aff) 12%,transparent);color:var(--dsw-alias-brand-primary,#4c9aff)}
      .piac-tab-sub{font-size:11px;opacity:.72}
      .piac-dot{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-state-neutral-primary,#888);display:inline-block;flex:none}
      .piac-dot.on{background:var(--dsw-alias-state-success-primary,#2ea043)}
      .piac-dot.load{background:var(--dsw-alias-state-warning-primary,#d4a72c)}
      .piac-dock{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:6px 10px;border:1px solid var(--dsw-alias-border-secondary,rgba(127,127,127,.22));border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-bg-module-platform,#1f2329) 92%,transparent)}
      .piac-dock-list{display:flex;align-items:center;gap:6px;overflow-x:auto;flex:1;min-width:0}
      .piac-chip{display:inline-flex;align-items:center;gap:8px;padding:4px 10px 4px 6px;border-radius:999px;border:1px solid transparent;cursor:pointer;flex:none;max-width:260px}
      .piac-chip:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
      .piac-chip.selected{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary,#4c9aff) 55%,transparent);background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4c9aff) 12%,transparent)}
      .piac-chip.selected.active{border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary,#2ea043) 65%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#2ea043) 10%,transparent)}
      .piac-avatar{position:relative;width:26px;height:26px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4c9aff) 18%,transparent);color:var(--dsw-alias-brand-primary,#4c9aff)}
      .piac-chip.active .piac-avatar{background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#2ea043) 18%,transparent);color:var(--dsw-alias-state-success-primary,#2ea043)}
      .piac-btn{border:1px solid var(--dsw-alias-border-secondary,rgba(127,127,127,.28));border-radius:8px;padding:5px 12px;font-size:12.5px;font-weight:500;background:transparent;color:inherit;cursor:pointer;display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
      .piac-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
      .piac-btn:disabled{opacity:.42;cursor:not-allowed}
      .piac-btn-primary{background:var(--dsw-alias-state-business-primary,#1f6feb);border-color:transparent;color:#fff}
      .piac-btn-danger{color:var(--dsw-alias-state-error-primary,#e5534b)}
      .piac-card{border:1px solid var(--dsw-alias-border-secondary,rgba(127,127,127,.22));border-radius:12px;background:var(--dsw-alias-bg-module-platform);padding:14px 16px}
      .piac-bento{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:12px}
      .piac-bento-card{border:1px solid var(--dsw-alias-border-secondary,rgba(127,127,127,.18));border-radius:10px;padding:12px 14px;background:var(--dsw-alias-bg-layer-3,rgba(127,127,127,.03))}
      .piac-section-title{font-size:11px;opacity:.58;text-transform:uppercase;letter-spacing:.6px;margin:0 0 8px;font-weight:650}
      .piac-quota-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px}
      .piac-quota-item{border:1px solid var(--dsw-alias-border-secondary,rgba(127,127,127,.16));border-radius:8px;padding:9px 11px}
      .piac-bar{height:6px;border-radius:999px;background:rgba(127,127,127,.18);overflow:hidden;margin-top:6px}
      .piac-bar-fill{height:100%;border-radius:999px;background:var(--dsw-alias-state-success-primary,#2ea043);transition:width .3s ease}
      .piac-bar-fill.warn{background:var(--dsw-alias-state-warning-primary,#d4a72c)}
      .piac-bar-fill.crit{background:var(--dsw-alias-state-error-primary,#e5534b)}
      .piac-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px}
      .piac-kv{border:1px solid var(--dsw-alias-border-secondary,rgba(127,127,127,.16));border-radius:8px;padding:8px 10px}
      .piac-kv-k{font-size:10.5px;opacity:.55;margin-bottom:2px}
      .piac-kv-v{font-size:12.5px;font-weight:550;word-break:break-all}
      .piac-model-row{display:grid;grid-template-columns:34px minmax(150px,1.2fr) 70px 90px minmax(200px,1.6fr) 90px;align-items:center;column-gap:12px;padding:7px 8px;border-bottom:1px solid rgba(127,127,127,.08);font-size:12.5px}
      .piac-model-row:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08))}
      .piac-tag{display:inline-flex;align-items:center;font-size:10.5px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-success-primary,#2ea043) 50%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#2ea043) 12%,transparent);color:var(--dsw-alias-state-success-primary,#2ea043);border-radius:999px;padding:1px 7px;font-weight:600}
      .piac-note{font-size:12px;opacity:.65;line-height:1.55}
      .piac-modal-mask{position:fixed;inset:0;background:rgba(0,0,0,.48);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;z-index:1000}
      .piac-modal{width:min(460px,92vw);border-radius:14px;background:var(--dsw-alias-bg-module-platform,#1f2329);border:1px solid var(--dsw-alias-border-secondary,rgba(127,127,127,.28));padding:20px;box-shadow:0 16px 48px rgba(0,0,0,.32)}
      .piac-code-value{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:24px;font-weight:700;letter-spacing:5px;background:rgba(127,127,127,.1);border:1px dashed rgba(127,127,127,.35);padding:10px 16px;border-radius:10px;cursor:pointer;user-select:all}
      .piac-input{width:100%;box-sizing:border-box;border:1px solid var(--dsw-alias-border-secondary,rgba(127,127,127,.3));border-radius:8px;padding:7px 10px;font-size:12.5px;background:transparent;color:inherit;outline:none}
      .piac-toast{position:fixed;right:20px;bottom:20px;display:flex;align-items:center;gap:9px;border-radius:10px;padding:10px 14px;font-size:12.5px;z-index:1300;background:var(--dsw-alias-bg-module-platform,#1f2329);border:1px solid var(--dsw-alias-border-secondary,rgba(127,127,127,.28));box-shadow:0 10px 28px rgba(0,0,0,.24)}
      .piac-toast.ok{border-left:3.5px solid var(--dsw-alias-state-success-primary,#2ea043)}
      .piac-toast.error{border-left:3.5px solid var(--dsw-alias-state-error-primary,#e5534b)}
      .piac-toast-close{background:none;border:none;color:inherit;cursor:pointer;font-size:16px;opacity:.6;padding:0 0 0 4px}
      .piac-spin{width:13px;height:13px;border:2px solid rgba(127,127,127,.35);border-top-color:var(--dsw-alias-state-business-primary,#1f6feb);border-radius:50%;animation:piac-rot .8s linear infinite;display:inline-block}
      @keyframes piac-rot{to{transform:rotate(360deg)}}
      .piac-pill-wrap{position:relative;display:inline-flex;align-items:center}
      .piac-pill{display:inline-flex;align-items:center;gap:6px;height:26px;border:1px solid var(--dsw-alias-border-secondary,rgba(127,127,127,.26));border-radius:999px;background:var(--dsw-alias-bg-layer-3,rgba(127,127,127,.08));color:inherit;cursor:pointer;font:inherit;font-size:12px;padding:0 10px;line-height:1;white-space:nowrap}
      .piac-pill.inactive{opacity:.76;border-style:dashed}
      .piac-pill.inactive:hover{opacity:1;border-style:solid}
      .piac-pill-status{font-size:10.5px;padding:1px 6px;border-radius:999px;background:rgba(127,127,127,.16)}
      .piac-pill-status.warn{color:var(--dsw-alias-state-warn-primary,#d4a72c);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#d4a72c) 14%,transparent)}
      .piac-pill-bar{width:42px;height:4px;border-radius:999px;background:rgba(127,127,127,.26);overflow:hidden}
      .piac-pill-bar-fill{display:block;height:100%;background:var(--dsw-alias-state-success-primary,#2ea043)}
      .piac-pill-bar-fill.warn{background:var(--dsw-alias-state-warning-primary,#d4a72c)}
      .piac-pill-bar-fill.crit{background:var(--dsw-alias-state-error-primary,#e5534b)}
      .piac-pill-panel{position:absolute;right:0;bottom:calc(100% + 8px);z-index:1200;width:332px;max-width:calc(100vw - 24px);max-height:min(520px,calc(100vh - 96px));overflow-y:auto;display:flex;flex-direction:column;gap:7px;padding:10px 12px;border:1px solid var(--dsw-alias-border-secondary,rgba(127,127,127,.28));border-radius:12px;background:var(--dsw-alias-bg-module-platform,#1f2329);box-shadow:0 14px 36px rgba(0,0,0,.32)}
      .piac-pill-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:6px;border-bottom:1px solid rgba(127,127,127,.16)}
      .piac-pill-model-box{display:flex;flex-direction:column;gap:4px;padding:7px 9px;border-radius:9px;background:rgba(127,127,127,.08);border:1px solid rgba(127,127,127,.16)}
      .piac-pill-row{display:flex;align-items:baseline;justify-content:space-between;gap:10px;font-size:11.5px}
      .piac-pill-accts{display:flex;flex-direction:column;gap:3px;padding-top:6px;border-top:1px solid rgba(127,127,127,.16)}
      .piac-pill-acct-btn{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;padding:4px 7px;border-radius:7px;border:1px solid transparent;background:transparent;color:inherit;font:inherit;font-size:11.5px;cursor:pointer;text-align:left}
      .piac-pill-acct-btn:hover:not(:disabled){background:rgba(127,127,127,.12)}
      .piac-pill-acct-btn.active{border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary,#2ea043) 45%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#2ea043) 10%,transparent);font-weight:600}
      .piac-mp-label{display:inline-flex;align-items:center;justify-content:space-between;gap:8px;width:100%;min-width:0}
      .piac-mp-badge{font-size:10px;border-radius:999px;padding:0 6px;border:1px solid rgba(127,127,127,.3);opacity:.85}
    `

    function ensureStyles() {
      if (typeof document === 'undefined') return
      let el = document.getElementById(STYLE_ID)
      if (!el) {
        el = document.createElement('style')
        el.id = STYLE_ID
        el.textContent = css
        ;(document.head || document.documentElement).appendChild(el)
      } else if (el.textContent !== css) {
        el.textContent = css
      }
    }

    let statusCache = null
    let statusSignature = ''
    let statusError = null
    let lastFetchAt = 0
    let pendingFetch = null
    let mutationSeq = 0
    const statusListeners = new Set()

    function publishStatus() {
      lastFetchAt = Date.now()
      for (const listener of [...statusListeners]) {
        try { listener({ status: statusCache, error: statusError }) } catch {}
      }
    }

    async function loadStatus(force = false) {
      if (!force && statusCache && Date.now() - lastFetchAt < 4000) return statusCache
      if (pendingFetch) return pendingFetch
      const seqAtStart = mutationSeq
      pendingFetch = (async () => {
        try {
          const res = await fetch(STATUS_PATH, { cache: 'no-store' })
          if (!res.ok) throw new Error(String(res.status))
          const rawText = await res.text()
          if (mutationSeq !== seqAtStart) return statusCache
          const nextStatus = JSON.parse(rawText)
          const changed = rawText !== statusSignature || statusError !== null
          statusCache = nextStatus
          statusSignature = rawText
          statusError = null
          lastFetchAt = Date.now()
          if (changed) publishStatus()
          return statusCache
        } catch (error) {
          const nextErr = String(error?.message || error)
          statusError = nextErr
          publishStatus()
          throw error
        } finally {
          pendingFetch = null
        }
      })()
      return pendingFetch
    }

    async function postAction(body, retried = false) {
      mutationSeq++
      const res = await fetch(ACTION_PATH, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-dsh-pi-ai-connector-key': statusCache?.mutateKey || '' },
        body: JSON.stringify(body),
      })
      if (res.status === 403 && !retried) {
        await loadStatus(true).catch(() => {})
        return postAction(body, true)
      }
      const doc = await res.json().catch(() => ({}))
      if (!res.ok || doc.status === 'error') {
        throw new Error(doc.error || `HTTP ${res.status}`)
      }
      if (doc.snapshot) {
        mutationSeq++
        statusCache = doc.snapshot
        try { statusSignature = JSON.stringify(doc.snapshot) } catch { statusSignature = '' }
        statusError = null
        publishStatus()
      }
      return doc
    }

    function usePiAiStatus() {
      const [state, setState] = React.useState(() => ({ status: statusCache, error: statusError }))
      React.useEffect(() => {
        let alive = true
        const listener = next => { if (alive) setState({ ...next }) }
        statusListeners.add(listener)
        void loadStatus(false).catch(() => {})
        const timer = setInterval(() => {
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
          void loadStatus(false).catch(() => {})
        }, 10000)
        return () => { alive = false; statusListeners.delete(listener); clearInterval(timer) }
      }, [])
      return state
    }

    function fmtDateTime(value) {
      if (!value) return '—'
      const d = new Date(value)
      if (Number.isNaN(d.getTime())) return String(value)
      const p = n => String(n).padStart(2, '0')
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
    }

    function fmtContext(n) {
      if (!n) return '—'
      if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`
      if (n >= 1_000) return `${Math.round(n / 1_000)}K`
      return String(n)
    }

    function quotaLevel(pct) {
      if (pct === null || pct === undefined) return 'ok'
      if (pct <= 10) return 'crit'
      if (pct <= 25) return 'warn'
      return 'ok'
    }

    function formatMeterValue(meter) {
      if (!meter) return '—'
      if (meter.unlimited) return L.quotaUnlimited
      if (meter.kind === 'percent') return `${meter.remaining}%`
      if (meter.entitlement > 0 && meter.hasQuota !== false) {
        return `${Number(meter.remaining).toLocaleString()} / ${Number(meter.entitlement).toLocaleString()}`
      }
      return L.quotaNoQuotaHint
    }

    function pickPrimaryMeter(account) {
      const meters = Array.isArray(account?.meters) ? account.meters : []
      return meters.find(m => m.unlimited || (m.entitlement > 0 && m.hasQuota !== false)) ?? meters[0] ?? null
    }

    function PanelIcon() {
      return h('svg', { viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8 },
        h('circle', { cx: 12, cy: 12, r: 9 }),
        h('path', { d: 'M8 12h8M12 8v8' }))
    }

    function LoginModal({ providerId, providerStatus, onClose }) {
      const signedInInitially = providerStatus?.record?.usable === true
      const rawLogin = providerStatus?.login
      const rawBusy = rawLogin?.phase === 'awaiting-approval' || rawLogin?.phase === 'exchanging'
      const [attemptStartedAt, setAttemptStartedAt] = React.useState(() => (rawBusy ? (rawLogin?.startedAt ?? 0) : null))
      const login = (rawBusy || (attemptStartedAt !== null && rawLogin && (rawLogin.startedAt ?? 0) >= attemptStartedAt))
        ? rawLogin
        : null
      const phase = login?.phase
      const busy = phase === 'awaiting-approval' || phase === 'exchanging'
      const finished = Boolean(login?.finishedAt)
      const [enterprise, setEnterprise] = React.useState('')
      const [error, setError] = React.useState(null)
      const [copied, setCopied] = React.useState(false)
      const [cancelBusy, setCancelBusy] = React.useState(false)

      const close = () => onClose(login?.phase === 'done' ? 'done' : null)
      const copyCode = () => {
        if (!login?.userCode) return
        try {
          void navigator.clipboard?.writeText(login.userCode)
          setCopied(true)
          setTimeout(() => setCopied(false), 1600)
        } catch {}
      }

      React.useEffect(() => {
        if (phase === 'done') onClose('done')
      }, [phase])

      const start = async () => {
        setError(null)
        setAttemptStartedAt(Date.now() - 5000)
        try {
          const res = await postAction({ providerId, action: 'login-start', enterpriseUrl: enterprise })
          if (res?.startedAt) setAttemptStartedAt(res.startedAt)
          void loadStatus(true).catch(() => {})
        } catch (e) {
          setError(String(e?.message || e))
        }
      }

      const cancelInFlight = async () => {
        if (cancelBusy) return
        setCancelBusy(true)
        try {
          await postAction({ providerId, action: 'login-cancel' })
        } catch (e) {
          setError(String(e?.message || e))
        } finally {
          setCancelBusy(false)
        }
      }

      React.useEffect(() => {
        if (!signedInInitially && !rawBusy) void start()
      }, [])

      return h('div', {
        className: 'piac-modal-mask',
        role: 'dialog',
        'aria-modal': 'true',
        onClick: e => { if (e.target === e.currentTarget && !busy) close() },
      },
        h('div', { className: 'piac-modal' },
          h('h3', { style: { margin: '0 0 10px', fontSize: '16px' } }, `${providerStatus?.displayName ?? providerId} · ${signedInInitially ? L.addAccount : L.signIn}`),
          busy && login?.verificationUri && h('div', null,
            h('div', { className: 'piac-note', style: { display: 'flex', alignItems: 'center', gap: '8px' } },
              h('span', { className: 'piac-spin' }),
              phase === 'exchanging' ? L.loginConnecting : L.loginPending),
            h('div', { style: { fontSize: '11.5px', fontWeight: 600, margin: '10px 0 6px' } }, L.loginStep1),
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' } },
              h('span', { className: 'piac-code-value', onClick: copyCode }, login.userCode ?? '------'),
              h('button', { type: 'button', className: 'piac-btn', onClick: copyCode }, copied ? `✓ ${L.copied}` : L.copy)),
            h('div', { style: { fontSize: '11.5px', fontWeight: 600, marginBottom: '4px' } }, L.loginStep2),
            h('div', { className: 'piac-note' }, L.codeHint),
            h('div', { style: { display: 'flex', gap: '8px', marginTop: '12px' } },
              h('a', { className: 'piac-btn piac-btn-primary', href: login.verificationUri, target: '_blank', rel: 'noreferrer noopener' }, `${L.openAuthPage} ↗`),
              h('button', { type: 'button', className: 'piac-btn', disabled: cancelBusy, onClick: () => void cancelInFlight() }, L.cancel))),
          !busy && !finished && h('div', null,
            signedInInitially ? h('div', { className: 'piac-note', style: { marginBottom: '10px' } }, L.addAccountNote) : null,
            providerId === 'github-copilot'
              ? h('div', { style: { marginBottom: '12px' } },
                  h('label', { style: { display: 'block', fontSize: '12px', opacity: 0.7, marginBottom: '4px' } }, L.enterpriseLabel),
                  h('input', { className: 'piac-input', value: enterprise, placeholder: L.enterprisePlaceholder, onChange: e => setEnterprise(e.target.value) }))
              : null,
            h('div', { style: { display: 'flex', gap: '8px' } },
              h('button', { type: 'button', className: 'piac-btn piac-btn-primary', onClick: () => void start() }, L.signIn),
              h('button', { type: 'button', className: 'piac-btn', onClick: close }, L.cancel))),
          busy && !login?.verificationUri && h('div', { className: 'piac-note' }, h('span', { className: 'piac-spin' })),
          finished && h('div', null,
            login.phase === 'cancelled' ? h('div', { className: 'piac-note' }, L.loginCancelled) : null,
            login.phase === 'failed' ? h('div', { style: { color: '#e5534b', fontSize: '12.5px' } }, `${L.loginFailed}: ${login.error ?? ''}`) : null,
            h('div', { style: { display: 'flex', gap: '8px', marginTop: '12px' } },
              login.phase !== 'done' ? h('button', { type: 'button', className: 'piac-btn piac-btn-primary', onClick: () => void start() }, L.tryAgain) : null,
              h('button', { type: 'button', className: 'piac-btn', onClick: close }, L.close))),
          error ? h('div', { style: { color: '#e5534b', fontSize: '12px', marginTop: '8px' } }, error) : null))
    }

    const DEFAULT_PROVIDER_META = {
      'github-copilot': { displayName: 'GitHub Copilot' },
      'openai-codex': { displayName: 'OpenAI Codex' },
    }
    const DEFAULT_PROVIDER_ORDER = ['github-copilot', 'openai-codex']

    function PiAiPanel() {
      const { status, error } = usePiAiStatus()
      const providerOrder = (Array.isArray(status?.providerOrder) && status.providerOrder.length > 0)
        ? status.providerOrder
        : DEFAULT_PROVIDER_ORDER
      const [activeTab, setActiveTab] = React.useState(null)
      const currentProviderId = (activeTab && providerOrder.includes(activeTab)) ? activeTab : providerOrder[0]
      const pStatus = status?.providers?.[currentProviderId] ?? DEFAULT_PROVIDER_META[currentProviderId] ?? null

      const [notice, setNotice] = React.useState(null)
      const [showLogin, setShowLogin] = React.useState(false)
      const [confirmSignOut, setConfirmSignOut] = React.useState(false)
      const [removeConfirm, setRemoveConfirm] = React.useState(null)
      const [selectedLogin, setSelectedLogin] = React.useState(null)
      const [switchTarget, setSwitchTarget] = React.useState(null)
      const [busy, setBusy] = React.useState(false)
      const [search, setSearch] = React.useState('')

      React.useEffect(() => {
        if (!notice) return undefined
        const timer = setTimeout(() => setNotice(null), notice.type === 'error' ? 6000 : 3500)
        return () => clearTimeout(timer)
      }, [notice])

      const runAction = async (body, okText) => {
        if (busy) return
        setBusy(true)
        try {
          const res = await postAction({ providerId: currentProviderId, ...body })
          if (okText) setNotice({ type: 'ok', text: okText })
          return res
        } catch (e) {
          setNotice({ type: 'error', text: String(e?.message || e) })
          return null
        } finally {
          setBusy(false)
        }
      }

      const switchAccount = async loginName => {
        if (switchTarget || busy) return
        setSelectedLogin(loginName)
        setSwitchTarget(loginName)
        try {
          const res = await postAction({ providerId: currentProviderId, action: 'account-switch', login: loginName })
          const actual = res?.snapshot?.providers?.[currentProviderId]?.activeLogin
          if (actual && actual !== loginName) {
            setNotice({ type: 'error', text: L.switchMismatch(loginName, actual) })
          } else {
            setNotice({ type: 'ok', text: L.switched(res?.switchedTo ?? loginName) })
          }
        } catch (e) {
          setNotice({ type: 'error', text: String(e?.message || e) })
        } finally {
          setSwitchTarget(null)
        }
      }

      const accounts = Array.isArray(pStatus?.accounts) ? pStatus.accounts : []
      const activeLogin = pStatus?.activeLogin ?? null
      const effectiveActive = switchTarget ?? activeLogin
      const focusedLogin = (selectedLogin && accounts.some(a => a.login === selectedLogin))
        ? selectedLogin
        : (effectiveActive ?? accounts[0]?.login ?? null)
      const focusedRow = accounts.find(a => a.login === focusedLogin) ?? null
      const focusedView = focusedLogin
        ? (focusedLogin === activeLogin
            ? { account: pStatus?.account, models: pStatus?.models, modelFacts: pStatus?.modelFacts, lastVerify: pStatus?.lastVerify, cached: false }
            : (pStatus?.accountViews?.[focusedLogin] ? { ...pStatus.accountViews[focusedLogin], cached: true } : null))
        : null
      const loginInFlight = pStatus?.login?.phase === 'awaiting-approval' || pStatus?.login?.phase === 'exchanging'

      const modelIds = Array.isArray(focusedView?.models?.ids) ? focusedView.models.ids : null
      const enabledIds = Array.isArray(focusedRow?.modelIds) ? focusedRow.modelIds : (modelIds ?? [])
      const enabledSet = new Set(enabledIds)
      const filteredModels = (modelIds ?? []).filter(id => {
        if (!search.trim()) return true
        const q = search.trim().toLowerCase()
        const name = String(focusedView?.modelFacts?.[id]?.name ?? '').toLowerCase()
        return id.toLowerCase().includes(q) || name.includes(q)
      })

      return h('div', { className: 'piac-page' },
        h('style', null, css),
        h('div', { className: 'piac-topbar' },
          h('header', { className: 'piac-header' },
            h('div', null,
              h('h1', { className: 'piac-title' },
                h('span', { className: 'piac-title-icon' }, PanelIcon()),
                L.title,
                status?.version ? h('span', { className: 'piac-version' }, `v${status.version}`) : null),
              h('div', { className: 'piac-sub' }, L.subtitle))),
          h('div', { className: 'piac-tabs', role: 'tablist' },
            providerOrder.map(pid => {
              const ps = status?.providers?.[pid]
              const isAct = pid === currentProviderId
              return h('button', {
                key: pid,
                type: 'button',
                role: 'tab',
                'aria-selected': isAct,
                className: `piac-tab${isAct ? ' active' : ''}`,
                onClick: () => { setActiveTab(pid); setSelectedLogin(null); setSearch('') },
              },
                h('span', { className: `piac-dot${ps?.record?.usable ? ' on' : ''}` }),
                h('span', null, ps?.displayName ?? pid),
                h('span', { className: 'piac-tab-sub' }, ps?.activeLogin ? `@${ps.activeLogin}` : L.notLoggedIn))
            })),
          h('div', { className: 'piac-dock' },
            h('div', { className: 'piac-dock-list' },
              accounts.map(row => {
                const isAct = row.login === effectiveActive
                const isSel = row.login === focusedLogin
                return h('div', {
                  key: row.login,
                  className: `piac-chip${isAct ? ' active' : ''}${isSel ? ' selected' : ''}`,
                  onClick: () => setSelectedLogin(row.login),
                },
                  h('span', { className: 'piac-avatar' }, row.login.slice(0, 1).toUpperCase()),
                  h('span', { style: { fontSize: '12.5px', fontWeight: 600 } }, `@${row.login}`),
                  isAct ? h('span', { className: 'piac-tag' }, L.accountsActive) : null,
                  !isAct ? h('button', {
                    type: 'button',
                    className: 'piac-btn',
                    style: { padding: '2px 7px', fontSize: '11px' },
                    disabled: Boolean(switchTarget) || busy,
                    onClick: e => { e.stopPropagation(); void switchAccount(row.login) },
                  }, switchTarget === row.login ? L.accountsSwitching : L.accountsSwitch) : null)
              })),
            h('button', {
              type: 'button',
              className: 'piac-btn piac-btn-primary',
              disabled: loginInFlight,
              onClick: () => setShowLogin(true),
            }, accounts.length > 0 ? `+ ${L.addAccount}` : L.signIn))),
        h('div', { className: 'piac-scroll' },
          error && !status
            ? h('div', { className: 'piac-card' }, `${L.loadFailed}: ${error} `, h('button', { className: 'piac-btn', onClick: () => void loadStatus(true) }, L.retry))
            : !focusedRow
              ? h('div', { className: 'piac-card piac-note' }, L.accountsEmpty)
              : h('article', { className: 'piac-card', style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
                  h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' } },
                    h('div', null,
                      h('div', { style: { fontSize: '15px', fontWeight: 650, display: 'flex', alignItems: 'center', gap: '8px' } },
                        `@${focusedRow.login}`,
                        focusedRow.login === activeLogin ? h('span', { className: 'piac-tag' }, L.accountsActive) : null,
                        focusedView?.account?.planName ? h('span', { className: 'piac-note' }, focusedView.account.planName) : null),
                      h('div', { className: 'piac-note' }, L.accountsModels(focusedRow.modelCount, focusedRow.catalogCount))),
                    h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
                      focusedRow.login === activeLogin
                        ? h(React.Fragment, null,
                            h('button', { type: 'button', className: 'piac-btn', disabled: busy, onClick: () => void runAction({ action: 'refresh' }, L.refreshed) }, L.refresh),
                            h('button', { type: 'button', className: 'piac-btn', disabled: busy, onClick: () => void runAction({ action: 'verify' }, null) }, L.verify),
                            h('button', { type: 'button', className: 'piac-btn', disabled: busy, onClick: () => setConfirmSignOut(true) }, L.signOut))
                        : h('button', { type: 'button', className: 'piac-btn piac-btn-primary', disabled: busy || Boolean(switchTarget), onClick: () => void switchAccount(focusedRow.login) }, L.accountsSwitch),
                      h('button', { type: 'button', className: 'piac-btn piac-btn-danger', disabled: busy, onClick: () => setRemoveConfirm(focusedRow.login) }, L.accountsRemove))),
                  focusedView?.cached ? h('div', { className: 'piac-note' }, L.accountsCachedNotice(fmtDateTime(focusedView.updatedAt))) : null,
                  h('div', { className: 'piac-bento' },
                    h('section', { className: 'piac-bento-card' },
                      h('div', { className: 'piac-section-title' }, L.quotaTitle),
                      Array.isArray(focusedView?.account?.meters) && focusedView.account.meters.length > 0
                        ? h('div', { className: 'piac-quota-list' },
                            focusedView.account.meters.map(m => {
                              const pct = m.percentRemaining
                              const lvl = quotaLevel(pct)
                              return h('div', { key: m.id, className: 'piac-quota-item' },
                                h('div', { style: { display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 600 } },
                                  h('span', null, m.label),
                                  h('span', null, formatMeterValue(m))),
                                pct !== null ? h('div', { className: 'piac-bar' }, h('div', { className: `piac-bar-fill ${lvl === 'ok' ? '' : lvl}`, style: { width: `${pct}%` } })) : null,
                                m.resetAt ? h('div', { className: 'piac-note', style: { fontSize: '11px', marginTop: '4px' } }, `${L.quotaReset} ${fmtDateTime(m.resetAt)}`) : null)
                            }))
                        : h('div', { className: 'piac-note' }, L.quotaNoData)),
                    h('section', { className: 'piac-bento-card' },
                      h('div', { className: 'piac-section-title' }, L.connectionTitle),
                      h('div', { className: 'piac-grid' },
                        h('div', { className: 'piac-kv' }, h('div', { className: 'piac-kv-k' }, L.account), h('div', { className: 'piac-kv-v' }, `@${focusedRow.login}`)),
                        h('div', { className: 'piac-kv' }, h('div', { className: 'piac-kv-k' }, L.plan), h('div', { className: 'piac-kv-v' }, focusedView?.account?.planName ?? focusedRow.plan ?? '—')),
                        focusedView?.account?.org ? h('div', { className: 'piac-kv' }, h('div', { className: 'piac-kv-k' }, L.org), h('div', { className: 'piac-kv-v' }, focusedView.account.org)) : null,
                        h('div', { className: 'piac-kv' }, h('div', { className: 'piac-kv-k' }, L.endpoint), h('div', { className: 'piac-kv-v' }, focusedView?.account?.endpoint ?? focusedRow.endpoint ?? '—'))))),
                  h('section', null,
                    h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '8px', flexWrap: 'wrap' } },
                      h('div', { className: 'piac-section-title', style: { margin: 0 } }, L.modelsTitle),
                      modelIds && modelIds.length > 0
                        ? h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
                            h('input', { className: 'piac-input', style: { width: '200px', padding: '4px 8px' }, value: search, placeholder: L.modelsSearch, onChange: e => setSearch(e.target.value) }),
                            focusedRow.login === activeLogin
                              ? h('select', {
                                  className: 'piac-input',
                                  style: { width: 'auto', padding: '4px 8px' },
                                  value: pStatus?.modelPreferences?.defaultReasoningEffort ?? 'medium',
                                  onChange: e => void runAction({ action: 'model-set-reasoning', reasoningEffort: e.target.value }, L.modelsDefaultReasoningSaved(e.target.value)),
                                }, ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'].map(eff => h('option', { key: eff, value: eff }, `${L.modelsDefaultReasoning}: ${eff}`)))
                              : null)
                        : null),
                    !modelIds
                      ? h('div', { className: 'piac-note' }, L.modelsEmpty)
                      : modelIds.length === 0
                        ? h('div', { className: 'piac-note' }, L.modelsNoEligible)
                        : h('div', null,
                            filteredModels.map(id => {
                              const f = focusedView?.modelFacts?.[id] ?? {}
                              const checked = enabledSet.has(id)
                              const isInteractive = focusedRow.login === activeLogin && !busy
                              const isDiyDefault = pStatus?.modelPreferences?.defaultModelId === id
                              return h('div', { key: id, className: 'piac-model-row' },
                                h('input', { type: 'checkbox', checked, disabled: !isInteractive, onChange: e => void runAction({ action: 'model-toggle', id, enabled: e.target.checked }) }),
                                h('span', { style: { fontWeight: 550 } }, f.name ?? id),
                                h('span', { className: 'piac-note' }, fmtContext(f.contextWindow)),
                                h('span', { className: 'piac-note' }, Array.isArray(f.reasoningEfforts) ? `${f.reasoningEfforts.length} 档` : '—'),
                                h('span', { className: 'piac-note' }, f.billing?.tiers?.default ? `In $${f.billing.tiers.default.input} / Out $${f.billing.tiers.default.output}` : '订阅包含'),
                                isInteractive
                                  ? h('button', {
                                      type: 'button',
                                      className: 'piac-btn',
                                      style: { padding: '2px 7px', fontSize: '11px' },
                                      onClick: () => void runAction({ action: 'model-set-default', id: isDiyDefault ? null : id }, isDiyDefault ? L.modelsDefaultCleared : L.modelsDefaultSaved(f.name ?? id)),
                                    }, isDiyDefault ? L.modelsDiyDefaultTag : L.modelsSetDefault)
                                  : null)
                            })))),
          h('div', { className: 'piac-note', style: { textAlign: 'center' } }, L.footnote)),
        showLogin ? h(LoginModal, {
          providerId: currentProviderId,
          providerStatus: pStatus,
          onClose: outcome => {
            setShowLogin(false)
            if (outcome === 'done') {
              setSelectedLogin(null)
              setNotice({ type: 'ok', text: L.loginDone })
            }
            void loadStatus(true).catch(() => {})
          },
        }) : null,
        confirmSignOut ? h('div', { className: 'piac-modal-mask', onClick: () => setConfirmSignOut(false) },
          h('div', { className: 'piac-modal', onClick: e => e.stopPropagation() },
            h('h3', { style: { margin: '0 0 8px' } }, L.confirmTitle),
            h('div', { className: 'piac-note' }, L.confirmSignOut),
            h('div', { style: { display: 'flex', gap: '8px', marginTop: '14px' } },
              h('button', { type: 'button', className: 'piac-btn piac-btn-danger', onClick: async () => { await runAction({ action: 'logout' }, L.loggedOut); setConfirmSignOut(false) } }, L.signOut),
              h('button', { type: 'button', className: 'piac-btn', onClick: () => setConfirmSignOut(false) }, L.cancel)))) : null,
        removeConfirm ? h('div', { className: 'piac-modal-mask', onClick: () => setRemoveConfirm(null) },
          h('div', { className: 'piac-modal', onClick: e => e.stopPropagation() },
            h('h3', { style: { margin: '0 0 8px' } }, L.accountsRemoveTitle),
            h('div', { className: 'piac-note' }, L.accountsRemoveConfirm(removeConfirm, removeConfirm === activeLogin, null)),
            h('div', { style: { display: 'flex', gap: '8px', marginTop: '14px' } },
              h('button', { type: 'button', className: 'piac-btn piac-btn-danger', onClick: async () => { await runAction({ action: 'account-remove', login: removeConfirm }, L.removedAccount(removeConfirm)); setRemoveConfirm(null) } }, L.accountsRemove),
              h('button', { type: 'button', className: 'piac-btn', onClick: () => setRemoveConfirm(null) }, L.cancel)))) : null,
        notice ? h('div', { className: `piac-toast ${notice.type}` },
          h('span', null, notice.text),
          h('button', { type: 'button', className: 'piac-toast-close', onClick: () => setNotice(null) }, '×')) : null)
    }

    function PiAiModelLabel(props) {
      ensureStyles()
      const { provider, model, placement } = props
      const name = model?.name ?? model?.id ?? ''
      const [snap, setSnap] = React.useState(() => statusCache)
      React.useEffect(() => {
        let alive = true
        const listener = next => { if (alive && next?.status) setSnap(next.status) }
        statusListeners.add(listener)
        if (!statusCache) void loadStatus(false).catch(() => {})
        return () => { alive = false; statusListeners.delete(listener) }
      }, [])
      const liveStatus = snap ?? statusCache
      const pStatus = provider?.id ? liveStatus?.providers?.[provider.id] : null
      if (!pStatus) return h('span', null, name)
      const facts = pStatus.modelFacts?.[model?.id] ?? null
      if (placement === 'trigger') return h('span', null, name)
      const isDef = facts ? (pStatus.modelPreferences?.defaultModelId ? model?.id === pStatus.modelPreferences.defaultModelId : Boolean(facts.isDefault)) : false
      const price = facts?.priceCategory ? L.priceCategory(facts.priceCategory) : null
      return h('span', { className: 'piac-mp-label' },
        h('span', null, name),
        h('span', { style: { display: 'inline-flex', gap: '4px' } },
          isDef ? h('span', { className: 'piac-mp-badge' }, L.modelsDefaultTag) : null,
          price ? h('span', { className: 'piac-mp-badge' }, price) : null))
    }

    function PiAiPill(props) {
      ensureStyles()
      const { useProjection } = props
      const projection = typeof useProjection === 'function' ? useProjection('modelSelection') : null
      const selection = projection?.next ?? projection?.lastUsed
      const rawProv = selection?.provider
      const selectedProviderId = typeof rawProv === 'string' && rawProv ? (rawProv.endsWith('-vision') ? rawProv.slice(0, -7) : rawProv) : undefined
      const selectedModelId = typeof projection?.next?.model === 'string' ? projection.next.model : null

      const [open, setOpen] = React.useState(false)
      const [busy, setBusy] = React.useState(false)
      const [switchTarget, setSwitchTarget] = React.useState(null)
      const [pillNotice, setPillNotice] = React.useState(null)
      const [snap, setSnap] = React.useState(() => statusCache)
      const triggerRef = React.useRef(null)
      const panelRef = React.useRef(null)

      React.useEffect(() => {
        let alive = true
        const listener = next => { if (alive && next?.status) setSnap(next.status) }
        statusListeners.add(listener)
        if (!statusCache) void loadStatus(false).catch(() => {})
        const timer = setInterval(() => {
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
          void loadStatus(false).catch(() => {})
        }, 15000)
        return () => { alive = false; statusListeners.delete(listener); clearInterval(timer) }
      }, [])

      React.useEffect(() => {
        if (!pillNotice) return undefined
        const timer = setTimeout(() => setPillNotice(null), pillNotice.type === 'error' ? 6000 : 3000)
        return () => clearTimeout(timer)
      }, [pillNotice])

      React.useEffect(() => {
        if (!open || typeof document === 'undefined') return undefined
        const onDown = e => {
          if (triggerRef.current?.contains(e.target) || panelRef.current?.contains(e.target)) return
          setOpen(false)
        }
        const onKey = e => { if (e.key === 'Escape') setOpen(false) }
        document.addEventListener('mousedown', onDown)
        document.addEventListener('keydown', onKey)
        return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
      }, [open])

      const liveStatus = snap ?? statusCache
      const providers = liveStatus?.providers ?? {}
      const order = Array.isArray(liveStatus?.providerOrder) ? liveStatus.providerOrder : Object.keys(providers)
      const anyWithAccounts = order.find(pid => {
        const ps = providers[pid]
        return ps?.record?.usable || ps?.activeLogin || (Array.isArray(ps?.accounts) && ps.accounts.length > 0)
      })
      const targetPid = (selectedProviderId && providers[selectedProviderId]) ? selectedProviderId : anyWithAccounts
      if (!targetPid) return null

      const pStatus = providers[targetPid]
      const isSelectedProvider = selectedProviderId === targetPid
      const modelCount = Array.isArray(pStatus?.models?.ids) ? pStatus.models.ids.length : null
      const hasZeroModels = modelCount === 0
      const isUsable = isSelectedProvider && !hasZeroModels && pStatus?.record?.usable === true
      const account = pStatus?.account
      const primaryMeter = pickPrimaryMeter(account)
      const pct = primaryMeter?.percentRemaining ?? null
      const lvl = quotaLevel(pct)
      const savedAccounts = Array.isArray(pStatus?.accounts) ? pStatus.accounts : []
      const activeLogin = pStatus?.activeLogin ?? account?.login ?? null

      const handleAction = async (body, okText) => {
        if (busy || switchTarget) return
        setBusy(true)
        try {
          await postAction({ providerId: targetPid, ...body })
          if (okText) setPillNotice({ type: 'ok', text: okText })
        } catch (e) {
          setPillNotice({ type: 'error', text: String(e?.message || e) })
        } finally {
          setBusy(false)
        }
      }

      const handleSwitch = async loginName => {
        if (busy || switchTarget || loginName === activeLogin) return
        setSwitchTarget(loginName)
        try {
          const res = await postAction({ providerId: targetPid, action: 'account-switch', login: loginName, activateProvider: !isUsable })
          const actual = res?.snapshot?.providers?.[targetPid]?.activeLogin
          if (actual && actual !== loginName) {
            setPillNotice({ type: 'error', text: L.switchMismatch(loginName, actual) })
          } else {
            setPillNotice({ type: 'ok', text: L.switched(res?.switchedTo ?? loginName) })
          }
        } catch (e) {
          setPillNotice({ type: 'error', text: String(e?.message || e) })
        } finally {
          setSwitchTarget(null)
        }
      }

      const panelNode = open
        ? h('div', { ref: panelRef, className: 'piac-pill-panel', role: 'dialog', onClick: e => e.stopPropagation() },
            h('div', { className: 'piac-pill-head' },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', fontWeight: 650 } },
                h('span', { className: `piac-dot${account?.login ? ' on' : ''}` }),
                h('span', null, account?.login ? `@${account.login}` : L.notLoggedIn),
                h('span', { className: 'piac-pill-status' }, pStatus?.shortName ?? targetPid)),
              h('div', { style: { display: 'inline-flex', gap: '4px' } },
                h('button', { type: 'button', className: 'piac-btn', style: { padding: '2px 7px', fontSize: '11px' }, disabled: busy, onClick: () => void handleAction({ action: 'refresh' }, L.refreshed) }, '↻ ', busy ? L.refreshing : L.refreshShort),
                h('button', { type: 'button', className: 'piac-btn', style: { padding: '2px 6px', fontSize: '11.5px' }, onClick: () => setOpen(false) }, '✕'))),
            !isUsable
              ? h('div', { className: 'piac-pill-model-box' },
                  h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' } },
                    h('span', { style: { fontSize: '10.5px', opacity: 0.6, fontWeight: 600 } }, L.pillCurrentModel),
                    !isSelectedProvider && pStatus?.record?.usable && (modelCount === null || modelCount > 0)
                      ? h('button', { type: 'button', className: 'piac-btn piac-btn-primary', style: { padding: '2px 7px', fontSize: '11px' }, disabled: busy, onClick: () => void handleAction({ action: 'activate-provider' }, null) }, L.pillSwitchTo(pStatus?.shortName ?? targetPid))
                      : null),
                  h('div', { className: 'piac-note', style: { fontSize: '11.5px' } },
                    hasZeroModels ? L.pillInactiveNoModels(pStatus?.shortName ?? targetPid) : L.pillInactiveOtherProvider(selectedProviderId, pStatus?.shortName ?? targetPid)))
              : h('div', { className: 'piac-pill-model-box' },
                  h('div', { style: { fontSize: '10.5px', opacity: 0.6, fontWeight: 600 } }, L.pillCurrentModel),
                  h('div', { style: { fontSize: '12px', fontWeight: 650 } }, (selectedModelId && pStatus?.modelFacts?.[selectedModelId]?.name) || selectedModelId || L.pillNoModelSelected)),
            primaryMeter ? h('div', { className: 'piac-pill-row' },
              h('span', { style: { opacity: 0.6 } }, primaryMeter.label),
              h('span', { style: { fontWeight: 600 } }, pct !== null && primaryMeter.kind !== 'percent' ? `${formatMeterValue(primaryMeter)} (${pct}%)` : formatMeterValue(primaryMeter))) : null,
            pct !== null ? h('div', { className: 'piac-bar', style: { marginTop: 0 } }, h('div', { className: `piac-bar-fill ${lvl === 'ok' ? '' : lvl}`, style: { width: `${pct}%` } })) : null,
            modelCount !== null ? h('div', { className: 'piac-pill-row' }, h('span', { style: { opacity: 0.6 } }, L.modelsTitle), h('span', { style: { fontWeight: 600 } }, String(modelCount))) : null,
            savedAccounts.length > 1 ? h('div', { className: 'piac-pill-accts' },
              h('div', { style: { fontSize: '10px', opacity: 0.6, fontWeight: 600 } }, L.pillSwitchAccount),
              savedAccounts.map(row => {
                const isAct = row.login === activeLogin
                return h('button', {
                  key: row.login,
                  type: 'button',
                  className: `piac-pill-acct-btn${isAct ? ' active' : ''}`,
                  disabled: Boolean(switchTarget) || isAct,
                  onClick: () => void handleSwitch(row.login),
                },
                  h('span', null, `@${row.login}`),
                  switchTarget === row.login ? h('span', null, L.accountsSwitching) : (isAct ? h('span', { className: 'piac-tag' }, L.accountsActive) : h('span', { style: { opacity: 0.7 } }, row.plan || L.accountsSwitch)))
              })) : null)
        : null

      return h('span', { className: 'piac-pill-wrap' },
        h('button', {
          ref: triggerRef,
          type: 'button',
          className: `piac-pill${isUsable ? '' : ' inactive'}`,
          title: L.pillTitle,
          onClick: e => { e.stopPropagation(); setOpen(v => !v) },
        },
          PanelIcon(),
          h('span', { style: { fontWeight: 600 } }, account?.login ? `@${account.login}` : (pStatus?.shortName ?? targetPid)),
          isUsable
            ? h(React.Fragment, null,
                primaryMeter ? h('span', { style: { opacity: 0.85 } }, formatMeterValue(primaryMeter)) : null,
                pct !== null ? h('span', { className: 'piac-pill-bar' }, h('span', { className: `piac-pill-bar-fill ${lvl === 'ok' ? '' : lvl}`, style: { width: `${pct}%` } })) : null)
            : h('span', { className: `piac-pill-status${hasZeroModels ? ' warn' : ''}` }, hasZeroModels ? L.pillStatusNoModels : L.pillStatusStandby)),
        panelNode,
        pillNotice ? h('div', { className: `piac-toast ${pillNotice.type}`, onClick: e => e.stopPropagation() },
          h('span', null, pillNotice.text),
          h('button', { type: 'button', className: 'piac-toast-close', onClick: () => setPillNotice(null) }, '×')) : null)
    }

    function apply(ctx) {
      ensureStyles()
      try { ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL_ID }, PiAiPanel)) } catch {}
      try {
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 15,
          label: () => L.navLabel,
        }, PanelIcon))
      } catch {}
      try {
        ctx.slots.inject('conversation.input.model.label', () => {
          void loadStatus(false).catch(() => {})
          return ctx.slots.register({ name: 'conversation.input.model.label', priority: -105 }, PiAiModelLabel)
        })
      } catch {}
      try {
        ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
          name: 'conversation.input.right',
          id: 'dsh-pi-ai-connector-quota-pill',
          order: 3,
        }, PiAiPill))
      } catch {}
    }

    return { inject: ['slots'], apply }
  },
})
