window.__ModuleLoader__.load({
  id: 'dsh-ai-subscription',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const PANEL_ID = 'dsh-ai-subscription'
    const BASE = '/plugins/dsh-ai-subscription'
    const ORIGIN = typeof location !== 'undefined' && location.origin && location.origin !== 'null' ? location.origin : ''
    const STATUS_PATH = `${ORIGIN}${BASE}/status`
    const ACTION_PATH = `${ORIGIN}${BASE}/action`
    const DIAGNOSTICS_BASE = `${ORIGIN}${BASE}/diagnostics`
    const STYLE_ID = 'dsh-ai-subscription-styles'
    const MODEL_LABEL_SLOT = 'conversation.input.model.label'
    // This slot is `single` on DSH 0.3.0-rc.4: the lowest priority renders
    // every provider's rows and a duplicate priority throws. We deliberately
    // take the winning seat just below WorkBuddy's -105 (trae -102, qoder
    // -101) so our own rows get our label; foreign rows are re-drawn from
    // host catalog data (`model.name` + `model.badge`) instead of being
    // blanked. Component-only decorations another plugin computes itself
    // (load icons, "new" marks, discounted-rate substitution) are not host
    // data and cannot be reproduced by the winner.
    const MODEL_LABEL_PRIORITY = -105
    const OWN_PROVIDER_IDS = new Set(['github-copilot', 'openai-codex'])
    // Provider 品牌图标（SVG path，fill: currentColor）。github-copilot 用 GitHub
    // mark（octicon mark-github-16），openai-codex 用 OpenAI mark（simple-icons）。
    // 与 workbuddy 的 "WB CN" 文字区域标记不同：那是同品牌双网关需要文字消歧，
    // 这里两个 provider 是不同品牌，品牌图形的辨识度高于文字缩写。
    const PROVIDER_ICON_PATHS = {
      'github-copilot': {
        viewBox: '0 0 16 16',
        d: 'M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z',
      },
      'openai-codex': {
        viewBox: '0 0 24 24',
        d: 'M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058l.2878-.0413a6.0462 6.0462 0 0 0 5.0898-4.925 5.9847 5.9847 0 0 0-2.1275-5.0068Zm-9.922 12.808a4.4756 4.4756 0 0 1-2.8762-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783-2.7582a.7712.7712 0 0 0 .7802 0l5.8428-3.3685v2.3328a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6761l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872v.0236zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7762.7762 0 0 0-.7851 0L9.409 9.2297V6.897a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.6628zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0803L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.5 2.6069 1.5v3l-2.5974 1.5-2.6067-1.5z',
      },
    }

    const isZh = typeof navigator !== 'undefined' && /^zh/i.test(String(navigator.language || ''))
    const L = isZh
      ? {
          navLabel: 'AI订阅中心',
          title: 'AI订阅中心',
          subtitle: '统一管理 GitHub Copilot、OpenAI Codex 等 OAuth 订阅提供商，支持多账号隔离归档、原生模型路由与额度监控（不含 API Key 提供商）。',
          builtinTitle: '订阅供应商',
          builtinHint: 'pi-ai 内置供应商一览；已接入的可直接登录，其余施工中。',
          builtinSummary: (ready, total) => `${ready} 个已接入 · 共 ${total} 个内置`,
          builtinReady: '可直接登录',
          builtinWip: '施工中',
          builtinGo: '切换到该供应商并登录',
          loading: '正在加载状态…',
          loadFailed: '状态加载失败',
          retry: '重试',
          signIn: '登录账号',
          addAccount: '添加账号',
          addAccountNote: '当前已有活跃账号。新增账号授权后将立即生效并归档，原账号仍保留在账号列表中，可随时一键切换。',
          tabApiKey: 'API Key',
          tabOAuth: 'OAuth 登录',
          apiKeyHint: 'API Key 按量计费，凭据保存到 DSH 凭据库（llm-pi-ai/<provider>），不写入项目文件。',
          apiKeyLabel: '账号标签（可选，用于区分多个 Key）',
          apiKeyPlaceholder: '粘贴 API Key',
          apiKeyAdd: '添加 API Key',
          apiKeyAdding: '添加中…',
          apiKeyOnly: '该供应商仅支持 API Key 模式',
          oauthOnly: '该供应商仅支持 OAuth 登录',
          modeOAuth: 'OAuth 订阅',
          modeApiKey: 'API Key',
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
          quotaCreditsBalance: n => `余额 ${Number(n).toLocaleString()}`,
          quotaOverage: n => `已超额 ${Number(n).toLocaleString()}`,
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
          providerDisable: '停用',
          providerEnable: '启用',
          providerDisabledDone: '已停用该 Provider，路由已撤回',
          providerEnabledDone: '已启用该 Provider',
          providerDisabledBanner: '该 Provider 已停用：模型路由已撤回，模型选择器与配额胶囊不再显示它。凭据与账号归档全部保留。',
          accountDisable: '停用',
          accountEnable: '启用',
          accountDisabledDone: '已停用该账号，路由已撤回，可随时启用并切回',
          accountEnabledDone: '已启用该账号，可一键切换',
          accountDisabledTag: '已停用',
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
          pillTitle: '订阅中心 · 账号与额度',
          pillCurrentModel: '当前模型',
          pillStatusStandby: '待机',
          pillStatusNoModels: '无模型',
          pillInactiveNoModels: name => `当前 ${name} 账号无可用模型，路由已停用；请在下方切换其他账号。`,
          pillUnavailable: '当前账号凭据暂不可用，请重新登录或点击「校验连通性」。',
          pillSwitchAccount: '快速切换账号',
          pillNoModelSelected: '未选择模型',
          pillPriceStd: '标准',
          pillPriceLong: '长上下文',
          priceCategory: c => ({ low: '低价', medium: '标准', high: '高价', very_high: '超高价', legacy: '旧版' }[c] ?? c),
          mpDefault: '默认',
          modelsPromoTitle: p => p?.message || '限时优惠',
          priceCategoryTitle: (cat, tier, source) => {
            const label = { low: '低价', medium: '标准', high: '高价', very_high: '超高价', legacy: '旧版' }[cat] ?? cat
            const unit = tier && (tier.input != null || tier.output != null)
              ? `In $${fmtUnitPrice(tier.input)} / Out $${fmtUnitPrice(tier.output)} (每 1M tokens)`
              : null
            const origin = source === 'fallback'
              ? '按单价区间自动归档（≤100 低价 / 100~350 标准 / 350~600 高价 / >600 超高价）'
              : 'Copilot 官方价位档位'
            return [label, unit, origin].filter(Boolean).join(' · ')
          },
          dismiss: '关闭',
          copy: '复制',
          copied: '已复制',
          loginStep1: '1. 复制一次性设备码',
          loginStep2: '2. 打开浏览器输入设备码完成授权',
          diagTitle: '诊断日志',
          diagEmpty: '暂无诊断事件。',
          diagToggle: '查看诊断',
          footnote: '凭据保存在 DSH 凭据存储中（llm-pi-ai/<provider> 记录），绝不写入项目文件。',
        }
      : {
          navLabel: 'AI Subscriptions',
          title: 'AI Subscription Hub',
          subtitle: 'Unified OAuth subscription management for GitHub Copilot, OpenAI Codex, and more (API-key providers stay in DSH Settings).',
          builtinTitle: 'Subscription providers',
          builtinHint: 'Providers shipped by pi-ai. Connected ones can sign in directly; the rest are under construction.',
          builtinSummary: (ready, total) => `${ready} connected · ${total} built-in`,
          builtinReady: 'Sign in available',
          builtinWip: 'WIP',
          builtinGo: 'Switch to this provider to sign in',
          loading: 'Loading status…',
          loadFailed: 'Failed to load status',
          retry: 'Retry',
          signIn: 'Sign in',
          addAccount: 'Add account',
          addAccountNote: 'An account is already signed in. Adding another account activates and archives it immediately while keeping existing accounts for one-click switching.',
          tabApiKey: 'API Key',
          tabOAuth: 'OAuth sign-in',
          apiKeyHint: 'API keys are billed per use. The credential is stored in the DSH credential store (llm-pi-ai/<provider>), never in project files.',
          apiKeyLabel: 'Account label (optional, to distinguish multiple keys)',
          apiKeyPlaceholder: 'Paste API key',
          apiKeyAdd: 'Add API Key',
          apiKeyAdding: 'Adding…',
          apiKeyOnly: 'This provider supports API Key only',
          oauthOnly: 'This provider supports OAuth sign-in only',
          modeOAuth: 'OAuth subscription',
          modeApiKey: 'API Key',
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
          quotaCreditsBalance: n => `Balance ${Number(n).toLocaleString()}`,
          quotaOverage: n => `${Number(n).toLocaleString()} overage`,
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
          providerDisable: 'Disable',
          providerEnable: 'Enable',
          providerDisabledDone: 'Provider disabled; route withdrawn',
          providerEnabledDone: 'Provider enabled',
          providerDisabledBanner: 'This provider is disabled: its model route is withdrawn, so it no longer appears in the model picker or the quota pill. Credentials and account archives are kept.',
          accountDisable: 'Disable',
          accountEnable: 'Enable',
          accountDisabledDone: 'Account disabled; route withdrawn. Re-enable and switch back anytime.',
          accountEnabledDone: 'Account enabled; switch to it anytime.',
          accountDisabledTag: 'Disabled',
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
          pillTitle: 'Subscription accounts & quota',
          pillCurrentModel: 'Selected model',
          pillStatusStandby: 'Standby',
          pillStatusNoModels: 'No models',
          pillInactiveNoModels: name => `${name} account has no eligible models; route disabled. Switch accounts below.`,
          pillUnavailable: 'Account credentials are unavailable; sign in again or click Verify.',
          pillSwitchAccount: 'Quick switch account',
          pillNoModelSelected: 'No model selected',
          pillPriceStd: 'Std',
          pillPriceLong: 'Long',
          priceCategory: c => ({ low: 'low', medium: 'medium', high: 'high', very_high: 'very high', legacy: 'legacy' }[c] ?? c),
          mpDefault: 'default',
          modelsPromoTitle: p => p?.message || 'Limited-time offer',
          priceCategoryTitle: (cat, tier, source) => {
            const label = { low: 'low', medium: 'medium', high: 'high', very_high: 'very high', legacy: 'legacy' }[cat] ?? cat
            const unit = tier && (tier.input != null || tier.output != null)
              ? `In $${fmtUnitPrice(tier.input)} / Out $${fmtUnitPrice(tier.output)} (per 1M tokens)`
              : null
            const origin = source === 'fallback'
              ? 'bucketed from unit price (≤100 low / 100~350 medium / 350~600 high / >600 very high)'
              : 'Copilot official price tier'
            return [label, unit, origin].filter(Boolean).join(' · ')
          },
          dismiss: 'Dismiss',
          copy: 'Copy',
          copied: 'Copied',
          loginStep1: '1. Copy one-time code',
          loginStep2: '2. Open browser and authorize',
          diagTitle: 'Diagnostics',
          diagEmpty: 'No diagnostic events yet.',
          diagToggle: 'Diagnostics',
          footnote: 'Credentials are stored in the DSH credential store under llm-pi-ai/<provider>.',
        }

    const css = `
      .piac-page{padding:0;max-width:1160px;width:100%;height:100%;overflow:hidden;box-sizing:border-box;margin:0 auto;display:flex;flex-direction:column}
      .piac-topbar{flex:none;padding:16px 24px 12px;display:flex;flex-direction:column;gap:12px;border-bottom:1px solid var(--dsw-alias-border-secondary,rgba(127,127,127,.14))}
      .piac-scroll{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;scrollbar-gutter:stable;padding:14px 24px 36px;display:flex;flex-direction:column;gap:14px}
      .piac-header{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
      .piac-title{font-size:19px;font-weight:650;margin:0;display:flex;align-items:center;gap:8px}
      .piac-title-icon{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4c9aff) 14%,transparent);color:var(--dsw-alias-brand-primary,#4c9aff)}
      .piac-version{font-size:11px;opacity:.7;border:1px solid var(--dsw-alias-border-secondary,rgba(127,127,127,.25));border-radius:999px;padding:1px 7px}
      .piac-sub{font-size:12px;opacity:.62;margin-top:4px;line-height:1.5}
      .piac-tabs{display:flex;align-items:center;gap:8px;min-width:0;overflow:visible}
      .piac-tabs-list{display:flex;align-items:center;gap:8px;flex-wrap:nowrap;overflow-x:auto;min-width:0;flex:1}
      .piac-tab{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:999px;border:1px solid var(--dsw-alias-border-secondary,rgba(127,127,127,.24));background:transparent;color:inherit;font:inherit;font-size:12.5px;font-weight:550;cursor:pointer;opacity:.78;transition:all .15s ease;white-space:nowrap;flex:none}
      .piac-tab:hover{opacity:1;background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.1))}
      .piac-tab.active{opacity:1;border-color:var(--dsw-alias-brand-primary,#4c9aff);background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4c9aff) 12%,transparent);color:var(--dsw-alias-brand-primary,#4c9aff)}
      .piac-tab.off{opacity:.5;border-style:dashed}
      .piac-tab-sub{font-size:11px;opacity:.72}
      .piac-dot{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-state-neutral-primary,#888);display:inline-block;flex:none}
      .piac-dot.on{background:var(--dsw-alias-state-success-primary,#2ea043)}
      .piac-dot.load{background:var(--dsw-alias-state-warn-primary,#d4a72c)}
      .piac-builtin{position:relative;flex:none}
      .piac-builtin-trigger{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--dsw-alias-border-secondary,rgba(127,127,127,.26));border-radius:999px;padding:5px 10px;font:inherit;font-size:12px;font-weight:550;color:inherit;background:transparent;cursor:pointer;white-space:nowrap}
      .piac-builtin-trigger:hover,.piac-builtin-trigger.open{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.1))}
      .piac-builtin-count{font-size:10.5px;opacity:.65;border:1px solid var(--dsw-alias-border-secondary,rgba(127,127,127,.24));border-radius:999px;padding:0 5px}
      .piac-builtin-caret{font-size:10px;opacity:.6}
      .piac-builtin-pop{position:absolute;right:0;top:calc(100% + 8px);z-index:1200;width:min(340px,86vw);border:1px solid var(--dsw-alias-border-secondary,rgba(127,127,127,.24));border-radius:11px;background:var(--dsw-alias-bg-module-platform,#1f2329);box-shadow:0 14px 36px rgba(0,0,0,.34);padding:9px 10px}
      .piac-builtin-pop-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px}
      .piac-builtin-pop-list{display:flex;flex-direction:column;gap:2px;max-height:280px;overflow-y:auto;padding-right:3px}
      .piac-builtin-title{font-size:11px;font-weight:650;letter-spacing:.5px;text-transform:uppercase;opacity:.72}
      .piac-builtin-summary{font-size:11px;opacity:.6}
      .piac-builtin-chip{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;box-sizing:border-box;border-radius:7px;border:1px solid transparent;padding:5px 8px;font-size:12px;color:inherit;background:transparent;white-space:nowrap;line-height:1.5;text-align:left}
      .piac-builtin-chip.ready{cursor:pointer;border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary,#2ea043) 32%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#2ea043) 6%,transparent)}
      .piac-builtin-chip.ready:hover,.piac-builtin-chip.ready.active{background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#2ea043) 16%,transparent)}
      .piac-builtin-chip.wip{opacity:.5;cursor:default;border-style:dashed}
      .piac-builtin-badge{font-size:9.5px;font-weight:650;border-radius:999px;padding:0 5px;line-height:15px}
      .piac-builtin-badge.ready{background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#2ea043) 18%,transparent);color:var(--dsw-alias-state-success-primary,#2ea043)}
      .piac-dock{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:6px 10px;border:1px solid var(--dsw-alias-border-secondary,rgba(127,127,127,.22));border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-bg-module-platform,#1f2329) 92%,transparent)}
      .piac-dock-list{display:flex;align-items:center;gap:6px;overflow-x:auto;flex:1;min-width:0}
      .piac-chip{display:inline-flex;align-items:center;gap:8px;padding:4px 10px 4px 6px;border-radius:999px;border:1px solid transparent;cursor:pointer;flex:none;max-width:260px}
      .piac-chip:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
      .piac-chip.selected{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary,#4c9aff) 55%,transparent);background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4c9aff) 12%,transparent)}
      .piac-chip.selected.active{border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary,#2ea043) 65%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#2ea043) 10%,transparent)}
      .piac-chip.off{opacity:.55;border-style:dashed}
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
      .piac-bar-fill.warn{background:var(--dsw-alias-state-warn-primary,#d4a72c)}
      .piac-bar-fill.crit{background:var(--dsw-alias-state-error-primary,#e5534b)}
      .piac-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px}
      .piac-kv{border:1px solid var(--dsw-alias-border-secondary,rgba(127,127,127,.16));border-radius:8px;padding:8px 10px}
      .piac-kv-k{font-size:10.5px;opacity:.55;margin-bottom:2px}
      .piac-kv-v{font-size:12.5px;font-weight:550;overflow-wrap:anywhere}
      .piac-model-row{display:grid;grid-template-columns:34px minmax(150px,1.2fr) 70px 90px minmax(200px,1.6fr) 90px;align-items:center;column-gap:12px;padding:7px 8px;min-height:40px;border-bottom:1px solid rgba(127,127,127,.08);font-size:12.5px}
      .piac-model-row:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08))}
      .piac-model-official{display:inline-flex;align-items:center;font-size:10.5px;line-height:1.5;font-weight:600;border:1px dashed color-mix(in srgb,var(--dsw-alias-brand-primary,#4c9aff) 55%,transparent);border-radius:999px;padding:2px 8px;color:var(--dsw-alias-brand-primary,#4c9aff);background:transparent;cursor:default;white-space:nowrap}
      .piac-tag-warn{display:inline-flex;align-items:center;font-size:10.5px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-warn-primary,#d4a72c) 50%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#d4a72c) 12%,transparent);color:var(--dsw-alias-state-warn-primary,#d4a72c);border-radius:999px;padding:1px 7px;font-weight:600}
      .piac-tag{display:inline-flex;align-items:center;font-size:10.5px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-success-primary,#2ea043) 50%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#2ea043) 12%,transparent);color:var(--dsw-alias-state-success-primary,#2ea043);border-radius:999px;padding:1px 7px;font-weight:600}
      .piac-note{font-size:12px;opacity:.65;line-height:1.55}
      .piac-modal-mask{position:fixed;inset:0;background:rgba(0,0,0,.48);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;z-index:1000}
      .piac-modal{width:min(460px,92vw);border-radius:14px;background:var(--dsw-alias-bg-module-platform,#1f2329);border:1px solid var(--dsw-alias-border-secondary,rgba(127,127,127,.28));padding:20px;box-shadow:0 16px 48px rgba(0,0,0,.32)}
      .piac-code-value{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:24px;font-weight:700;letter-spacing:5px;background:rgba(127,127,127,.1);border:1px dashed rgba(127,127,127,.35);padding:10px 16px;border-radius:10px;cursor:pointer;user-select:all}
      .piac-input{width:100%;box-sizing:border-box;border:1px solid var(--dsw-alias-border-secondary,rgba(127,127,127,.3));border-radius:8px;padding:7px 10px;font-size:12.5px;background:transparent;color:inherit;outline:none}
      .piac-input option{background:var(--dsw-alias-bg-module-platform,#1f2329);color:var(--dsw-alias-label-primary,inherit)}
      .piac-toast{position:fixed;bottom:20px;right:20px;display:flex;align-items:center;gap:9px;border-radius:10px;padding:10px 14px;font-size:12.5px;z-index:1300;background:var(--dsw-alias-bg-module-platform,#1f2329);border:1px solid var(--dsw-alias-border-secondary,rgba(127,127,127,.28));box-shadow:0 10px 28px rgba(0,0,0,.24)}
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
      .piac-pill-bar-fill.warn{background:var(--dsw-alias-state-warn-primary,#d4a72c)}
      .piac-pill-bar-fill.crit{background:var(--dsw-alias-state-error-primary,#e5534b)}
      .piac-pill-panel{position:absolute;right:0;bottom:calc(100% + 8px);z-index:1200;width:332px;max-width:calc(100vw - 24px);max-height:min(520px,calc(100vh - 96px));overflow-y:auto;display:flex;flex-direction:column;gap:7px;padding:10px 12px;border:1px solid var(--dsw-alias-border-secondary,rgba(127,127,127,.28));border-radius:12px;background:var(--dsw-alias-bg-module-platform,#1f2329);box-shadow:0 14px 36px rgba(0,0,0,.32)}
      .piac-pill-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:6px;border-bottom:1px solid rgba(127,127,127,.16)}
      .piac-pill-model-box{display:flex;flex-direction:column;gap:4px;padding:7px 9px;border-radius:9px;background:rgba(127,127,127,.08);border:1px solid rgba(127,127,127,.16)}
      .piac-pill-row{display:flex;align-items:baseline;justify-content:space-between;gap:10px;font-size:11.5px}
      .piac-pill-accts{display:flex;flex-direction:column;gap:3px;padding-top:6px;border-top:1px solid rgba(127,127,127,.16)}
      .piac-pill-acct-btn{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;padding:4px 7px;border-radius:7px;border:1px solid transparent;background:transparent;color:inherit;font:inherit;font-size:11.5px;cursor:pointer;text-align:left}
      .piac-pill-acct-btn:hover:not(:disabled){background:rgba(127,127,127,.12)}
      .piac-pill-acct-btn.active{border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary,#2ea043) 45%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#2ea043) 10%,transparent);font-weight:600}
      .piac-mp-label{display:inline-flex;align-items:center;justify-content:space-between;gap:10px;min-width:0;width:100%}
      .piac-mp-trigger{display:inline-flex;align-items:center;gap:6px;min-width:0;width:auto}
      .piac-mp-name-wrap{display:inline-flex;align-items:center;gap:6px;min-width:0;flex:1}
      .piac-mp-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
      .piac-mp-badges{display:inline-flex;align-items:center;gap:5px;flex:none;margin-left:auto}
      .piac-mp-promo{font-size:10.5px;line-height:1.4;font-weight:600;border:1px solid color-mix(in srgb,var(--dsw-alias-state-warn-primary,#d19a66) 55%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#d19a66) 12%,transparent);color:var(--dsw-alias-state-warn-primary,#d19a66);border-radius:999px;padding:1px 6px;white-space:nowrap;flex:none}
      .piac-mp-price{font-size:10.5px;line-height:1.4;font-weight:500;border:1px solid var(--dsw-alias-border-secondary,rgba(127,127,127,.28));background:var(--dsw-alias-bg-layer-3,rgba(127,127,127,.08));border-radius:999px;padding:1px 6px;opacity:.92;white-space:nowrap;flex:none}
      .piac-mp-price-low{color:var(--dsw-alias-state-success-primary,#2ea043);border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary,#2ea043) 45%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#2ea043) 12%,transparent);opacity:1}
      .piac-mp-price-medium{color:#2cb1bc;border-color:color-mix(in srgb,#2cb1bc 45%,transparent);background:color-mix(in srgb,#2cb1bc 12%,transparent);opacity:1}
      .piac-mp-price-high{color:var(--dsw-alias-state-error-primary,#e5534b);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary,#e5534b) 45%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#e5534b) 12%,transparent);opacity:1}
      .piac-mp-price-very-high{color:#d966ff;border-color:color-mix(in srgb,#d966ff 50%,transparent);background:color-mix(in srgb,#d966ff 14%,transparent);font-weight:600;opacity:1}
      .piac-mp-price-legacy{color:var(--dsw-alias-label-secondary,rgba(127,127,127,.85));opacity:1}
      .piac-mp-default{font-size:10.5px;line-height:1.4;font-weight:600;border-radius:999px;padding:1px 6px;white-space:nowrap;flex:none;border:1px solid color-mix(in srgb,var(--dsw-alias-brand-primary,#4c9aff) 42%,transparent);background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4c9aff) 14%,transparent);color:var(--dsw-alias-brand-primary,#4c9aff)}
      .piac-mp-host-row{justify-content:flex-start;gap:5px}
      .piac-mp-host-badge{flex:none;display:inline-flex;align-items:center;border-radius:999px;padding:1px 8px;font-size:11px;line-height:17px;font-weight:500;white-space:nowrap}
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

    async function loadStatus(force = false, { silent = false } = {}) {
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
          // silent：403 重取 mutateKey 用。只刷新缓存不广播——此刻广播的是
          // 「不含本次操作结果」的旧快照，会把乐观 UI 当场打回去（表现为
          // 点击后先变又弹回，像要按两次才生效）。
          if (changed && !silent) publishStatus()
          return statusCache
        } catch (error) {
          const nextErr = String(error?.message || error)
          const changed = nextErr !== statusError
          statusError = nextErr
          if (changed && !silent) publishStatus()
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
        headers: { 'content-type': 'application/json', 'x-dsh-ai-subscription-key': statusCache?.mutateKey || '' },
        body: JSON.stringify(body),
      })
      if (res.status === 403 && !retried) {
        await loadStatus(true, { silent: true }).catch(() => {})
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
      if (meter.overage && Number(meter.remaining) < 0) return L.quotaOverage(Math.abs(meter.remaining))
      if (meter.kind === 'credits' && !(meter.entitlement > 0)) return L.quotaCreditsBalance(meter.remaining)
      if (meter.entitlement > 0 && meter.hasQuota !== false) {
        return `${Number(meter.remaining).toLocaleString()} / ${Number(meter.entitlement).toLocaleString()}`
      }
      return L.quotaNoQuotaHint
    }

    function pickPrimaryMeter(account) {
      const meters = Array.isArray(account?.meters) ? account.meters : []
      return meters.find(m => m.unlimited || (m.entitlement > 0 && m.hasQuota !== false)) ?? meters[0] ?? null
    }

    function fmtUnitPrice(value) {
      if (value === null || value === undefined || value === '') return '—'
      const n = Number(value)
      if (!Number.isFinite(n)) return '—'
      return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(4)))
    }

    /** 仅展示仍在有效期内的促销（目录快照可能是缓存的）。 */
    function activePromoOf(facts) {
      const promo = facts?.promo
      if (!promo || !(Number(promo.discountPercent) > 0)) return null
      if (promo.endsAt) {
        const ends = Date.parse(promo.endsAt)
        if (Number.isFinite(ends) && ends <= Date.now()) return null
      }
      return promo
    }

    function compactInputPriceText(facts) {
      const tier = facts?.billing?.tiers?.default ?? facts?.billing?.tiers?.long_context ?? null
      if (!tier) return null
      const input = Number(tier.input)
      if (Number.isFinite(input) && input >= 0) return `$${fmtUnitPrice(input)}`
      const output = Number(tier.output)
      if (Number.isFinite(output) && output >= 0) return `$${fmtUnitPrice(output / 5)}`
      return null
    }

    function priceChipClass(category) {
      if (category === 'low') return 'piac-mp-price piac-mp-price-low'
      if (category === 'medium') return 'piac-mp-price piac-mp-price-medium'
      if (category === 'high') return 'piac-mp-price piac-mp-price-high'
      if (category === 'very_high') return 'piac-mp-price piac-mp-price-very-high'
      if (category === 'legacy') return 'piac-mp-price piac-mp-price-legacy'
      return 'piac-mp-price'
    }

    function formatPriceBadgeText(category, facts) {
      const label = L.priceCategory(category)
      const price = compactInputPriceText(facts)
      return price ? `${label} · ${price}` : label
    }

    function formatPromoBadgeText(promo, facts) {
      const price = compactInputPriceText(facts)
      const text = `${Math.round(Number(promo.discountPercent))}% off`
      return price ? `${text} · ${price}` : text
    }

    /** host catalog badge 的 text 可能是字符串或 {en, zh, ...} 本地化字典。 */
    function resolveHostBadgeText(text) {
      if (typeof text === 'string') return text.trim() === '' ? null : text
      if (text === null || typeof text !== 'object') return null
      const language = typeof navigator !== 'undefined' ? String(navigator.language || '').toLowerCase() : ''
      const base = language.split('-')[0] ?? ''
      const picked = text[language] ?? (base ? text[base] : undefined) ?? text.en
      return typeof picked === 'string' && picked.trim() !== '' ? picked : null
    }

    // 与 host 的 Tag 组件相同的 tone 取色（见 WorkBuddy HostBadgeChip / dsh-client-ui-primitives Tag）。
    const HOST_BADGE_TONES = {
      neutral: { color: 'var(--dsw-alias-label-secondary)', background: 'var(--dsw-alias-bg-module-platform)' },
      info: { color: 'var(--dsw-alias-state-business-primary)', background: 'color-mix(in srgb, var(--dsw-alias-state-business-primary) 10%, transparent)' },
      success: { color: 'var(--dsw-alias-state-success-primary)', background: 'color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, transparent)' },
      warning: { color: 'var(--dsw-alias-state-warn-primary)', background: 'color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, transparent)' },
    }

    /** 非自有 provider 行：透传 host catalog badge，避免抢占 single 插槽后吞掉别人的徽标。 */
    function hostBadgeNode(badge) {
      if (badge === null || typeof badge !== 'object') return null
      const label = resolveHostBadgeText(badge.text)
      if (!label) return null
      const tone = Object.hasOwn(HOST_BADGE_TONES, badge.tone) ? HOST_BADGE_TONES[badge.tone] : HOST_BADGE_TONES.neutral
      return h('span', { className: 'piac-mp-host-badge', title: label, style: { color: tone.color, background: tone.background } }, label)
    }

    function declaredSlotKind(slots, key) {
      try {
        const spec = typeof slots?.spec === 'function' ? slots.spec(key) : undefined
        const kind = spec?.kind
        if (kind === 'single' || kind === 'list' || kind === 'keyed' || kind === 'chain') return kind
      } catch {}
      return undefined
    }

    function slotEntries(slots, key) {
      try {
        if (typeof slots?.entries === 'function') return Array.from(slots.entries(key) ?? [])
      } catch {}
      try {
        if (typeof slots?.entriesOfSlot === 'function') return Array.from(slots.entriesOfSlot(key) ?? [])
      } catch {}
      return []
    }

    /**
     * 规划模型标签席位：
     * - keyed：按自有 provider id 各注册一个独立 cell；
     * - list / chain：标签插槽不是这两类语义，不注册；
     * - single（以及未声明 kind 的旧宿主）：只有最低 priority 渲染。本插件从 -105 再低
     *   一档开始抢占最低位，并在撞到已用 priority 时继续下探，保证无论加载顺序都能胜出。
     *   胜出后非自有 provider 行按 host catalog 数据（name + badge）重画，不吞掉别的插件
     *   通过 `model.badge` 发布的徽标；组件内部自算的装饰不在 catalog 里，无法透传。
     */
    function modelLabelSeats(slots, kind) {
      if (kind === 'list' || kind === 'chain') return []
      const entries = slotEntries(slots, MODEL_LABEL_SLOT)
      const claim = used => {
        let priority = MODEL_LABEL_PRIORITY - 1
        while (used.has(priority)) priority -= 1
        return priority
      }
      if (kind === 'keyed') {
        return [...OWN_PROVIDER_IDS].map(id => ({
          key: id,
          // 同 key 同 priority 会抛错；撞到已用 priority 就继续下探，保证自有 provider 行胜出。
          priority: claim(new Set(entries.filter(e => e?.options?.key === id).map(e => e?.options?.priority ?? 0))),
        }))
      }
      return [{ priority: claim(new Set(entries.map(e => e?.options?.priority ?? 0))) }]
    }

    function PanelIcon({ size = 18, active } = {}) {
      // 与 icon.svg 一致：三个订阅节点汇入中心枢纽（AI 订阅中心）。
      return h('svg', { viewBox: '0 0 36 36', width: size, height: size, fill: 'none', style: { opacity: active ? 1 : 0.85 }, 'aria-hidden': true },
        h('path', { d: 'M18 12.4V9.2M13.5 20.6L10.3 23M22.5 20.6L25.7 23', stroke: '#6b7c93', strokeWidth: 1.7, strokeLinecap: 'round' }),
        h('circle', { cx: 18, cy: 18, r: 5.3, stroke: '#4c9aff', strokeWidth: 2.8 }),
        h('circle', { cx: 18, cy: 18, r: 1.9, fill: '#4c9aff' }),
        h('circle', { cx: 18, cy: 6.2, r: 2.9, fill: '#2ea043' }),
        h('circle', { cx: 8.2, cy: 25, r: 2.9, fill: '#2ea043' }),
        h('circle', { cx: 27.8, cy: 25, r: 2.9, fill: '#2ea043' }))
    }

    /** Provider 品牌图标；未知 provider 返回 null，调用方自行决定兜底。 */
    function ProviderIcon({ providerId, size = 13 }) {
      const icon = PROVIDER_ICON_PATHS[providerId]
      if (!icon) return null
      return h('svg', {
        viewBox: icon.viewBox,
        width: size,
        height: size,
        fill: 'currentColor',
        'aria-hidden': true,
        style: { flex: 'none', display: 'inline-block' },
      }, h('path', { d: icon.d }))
    }

    function LoginModal({ providerId, members, brandLabel, providerStatus, onClose }) {
      // 品牌组入口时 members 为成员列表，弹窗内切换登录方式；单 provider 时恒定。
      const [pid, setPid] = React.useState(providerId)
      const pStatus = pid === providerId
        ? providerStatus
        : (typeof statusCache === 'object' && statusCache?.providers?.[pid]) ?? null
      const authMethods = Array.isArray(pStatus?.authMethods) ? pStatus.authMethods : ['device-code']
      const apiKeyEnabled = authMethods.includes('api-key')
      const oauthEnabled = authMethods.includes('device-code')
      const defaultTab = apiKeyEnabled && !oauthEnabled ? 'api-key' : 'oauth'
      const [tab, setTab] = React.useState(defaultTab)
      const signedInInitially = pStatus?.record?.usable === true
      const rawLogin = pStatus?.login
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
      const [apiKey, setApiKey] = React.useState('')
      const [apiKeyLabel, setApiKeyLabel] = React.useState('')
      const [apiKeyBusy, setApiKeyBusy] = React.useState(false)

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
          const res = await postAction({ providerId: pid, action: 'login-start', enterpriseUrl: enterprise })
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
          await postAction({ providerId: pid, action: 'login-cancel' })
        } catch (e) {
          setError(String(e?.message || e))
        } finally {
          setCancelBusy(false)
        }
      }

      React.useEffect(() => {
        // api-key-only 成员没有设备码流程，不自动发起；OAuth 成员保持原自动弹出行为。
        if (oauthEnabled && !signedInInitially && !rawBusy) void start()
      }, [])

      const addApiKey = async () => {
        if (apiKeyBusy) return
        setError(null)
        setApiKeyBusy(true)
        try {
          const res = await postAction({ providerId: pid, action: 'login-api-key', key: apiKey, label: apiKeyLabel })
          if (res?.login) setApiKeyLabel(res.login)
          setApiKey('')
          void loadStatus(true).catch(() => {})
          onClose('done')
        } catch (e) {
          console.error('[dsh-ai-subscription] addApiKey failed:', e)
          setError(String(e?.message || e))
        } finally {
          setApiKeyBusy(false)
        }
      }

      const isOAuthTab = tab === 'oauth'

      // 认证模式由品牌（一级）聚合决定，而不是按二级 provider 拆分再各自限制：
      // 组内任一成员支持 OAuth → 品牌有 OAuth 模式；任一支持 API Key → 有 API Key 模式。
      // 模式 tab 切换时把请求路由到支持该模式的成员 provider。
      const memberMethodPid = mode => (Array.isArray(members) ? members : [pid]).find(mid => {
        const ms = mid === providerId ? providerStatus : (typeof statusCache === 'object' ? statusCache?.providers?.[mid] : null) ?? null
        return Array.isArray(ms?.authMethods) && ms.authMethods.includes(mode)
      })
      const oauthPid = oauthEnabled ? pid : memberMethodPid('device-code')
      const apiKeyPid = apiKeyEnabled ? pid : memberMethodPid('api-key')
      const hasModeSwitch = Boolean(oauthPid && apiKeyPid)

      return h('div', {
        className: 'piac-modal-mask',
        role: 'dialog',
        'aria-modal': 'true',
        onClick: e => { if (e.target === e.currentTarget && !busy) close() },
      },
        h('div', { className: 'piac-modal' },
          h('h3', { style: { margin: '0 0 10px', fontSize: '16px' } }, `${brandLabel ?? pStatus?.displayName ?? pid} · ${signedInInitially ? L.addAccount : L.signIn}`),
          hasModeSwitch
            ? h('div', { className: 'piac-tabs', style: { marginBottom: '12px' } },
                h('button', {
                  type: 'button', className: `piac-tab${isOAuthTab ? ' active' : ''}`,
                  onClick: () => { setPid(oauthPid); setTab('oauth'); setError(null); setAttemptStartedAt(null) },
                }, L.tabOAuth),
                h('button', {
                  type: 'button', className: `piac-tab${!isOAuthTab ? ' active' : ''}`,
                  onClick: () => { setPid(apiKeyPid); setTab('api-key'); setError(null); setAttemptStartedAt(null) },
                }, L.tabApiKey))
            : null,
          !isOAuthTab && apiKeyEnabled && h('div', null,
            h('div', { className: 'piac-note', style: { marginBottom: '10px' } }, L.apiKeyHint),
            error ? h('div', { style: { color: '#e5534b', fontSize: '12px', marginBottom: '10px', fontWeight: 600 } }, `${L.loginFailed}: ${error}`) : null,
            h('label', { style: { display: 'block', fontSize: '12px', opacity: 0.7, marginBottom: '4px' } }, L.apiKeyLabel),
            h('input', {
              className: 'piac-input', value: apiKeyLabel, placeholder: L.apiKeyPlaceholder,
              style: { marginBottom: '10px' }, onChange: e => setApiKeyLabel(e.target.value),
            }),
            h('label', { style: { display: 'block', fontSize: '12px', opacity: 0.7, marginBottom: '4px' } }, L.tabApiKey),
            h('input', {
              className: 'piac-input', type: 'password', value: apiKey, placeholder: L.apiKeyPlaceholder,
              onChange: e => setApiKey(e.target.value),
            }),
            h('div', { style: { display: 'flex', gap: '8px', marginTop: '12px' } },
              h('button', {
                type: 'button', className: 'piac-btn piac-btn-primary', disabled: apiKeyBusy || !apiKey.trim(),
                onClick: () => void addApiKey(),
              }, apiKeyBusy ? L.apiKeyAdding : L.apiKeyAdd),
              h('button', { type: 'button', className: 'piac-btn', onClick: close }, L.cancel))),
          isOAuthTab && h('div', null,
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
            pid === 'github-copilot'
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
          error ? h('div', { style: { color: '#e5534b', fontSize: '12px', marginTop: '8px' } }, error) : null)))
    }

    // 推理档位显示名（首字母大写的驼峰，XHigh 特判双大写）。
    const EFFORT_LABELS = { off: 'Off', minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'XHigh', max: 'Max' }

    /**
     * 模型配置表：搜索是本组件的局部状态。输入、勾选、设默认只重渲染本子树，
     * 不再把顶栏、账号 dock、额度卡整页拖进 reconciliation（对齐 copilot-connector
     * 的 CopilotModelsTable 交互：点击只变自己以及受影响的 UI 交互部分）。
     */
    function PiAiModelsTable({ modelIds, enabledIds, modelFacts, isActive, defaultModelId, defaultReasoningEffort, onToggle, onSetDefault, onSetReasoning }) {
      const [search, setSearch] = React.useState('')
      // 行级 pending + 乐观状态：勾选/设默认只锁正在操作的那一行，其余行保持可用，
      // 不再整表集体禁用再集体恢复。请求落地后丢弃乐观值——成功由快照接管，失败自动回弹。
      const [pendingIds, setPendingIds] = React.useState(() => new Set())
      const [pendingDefaultId, setPendingDefaultId] = React.useState(null)
      const [pendingReasoning, setPendingReasoning] = React.useState(false)
      const [optimisticChecked, setOptimisticChecked] = React.useState(() => ({}))
      const [optimisticDefaultId, setOptimisticDefaultId] = React.useState(null)

      const enabledSet = new Set(Array.isArray(enabledIds) ? enabledIds : [])
      const filteredModels = (Array.isArray(modelIds) ? modelIds : []).filter(id => {
        if (!search.trim()) return true
        const q = search.trim().toLowerCase()
        const name = String(modelFacts?.[id]?.name ?? '').toLowerCase()
        return id.toLowerCase().includes(q) || name.includes(q)
      })
      const interactive = Boolean(isActive)
      const effectiveDefaultId = optimisticDefaultId ?? defaultModelId ?? null

      const trackRow = async (id, run) => {
        setPendingIds(prev => { const next = new Set(prev); next.add(id); return next })
        try { await run() } finally {
          setPendingIds(prev => { const next = new Set(prev); next.delete(id); return next })
        }
      }

      const toggleRow = (id, enabled) => {
        if (pendingIds.has(id)) return
        setOptimisticChecked(prev => ({ ...prev, [id]: enabled }))
        void trackRow(id, onToggle(id, enabled)).finally(() => {
          setOptimisticChecked(({ [id]: _drop, ...rest }) => rest)
        })
      }

      const setDefaultRow = (id, name, isDiyDefault) => {
        if (pendingDefaultId === id) return
        setPendingDefaultId(id)
        setOptimisticDefaultId(isDiyDefault ? null : id)
        void Promise.resolve(onSetDefault(id, name, isDiyDefault)).finally(() => {
          setPendingDefaultId(null)
          setOptimisticDefaultId(null)
        })
      }

      const setReasoning = effort => {
        if (pendingReasoning) return
        setPendingReasoning(true)
        void Promise.resolve(onSetReasoning(effort)).finally(() => setPendingReasoning(false))
      }

      return h('section', null,
        h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '8px', flexWrap: 'wrap' } },
          h('div', { className: 'piac-section-title', style: { margin: 0 } }, L.modelsTitle),
          Array.isArray(modelIds) && modelIds.length > 0
            ? h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
                h('input', { className: 'piac-input', style: { width: '200px', padding: '4px 8px' }, value: search, placeholder: L.modelsSearch, onChange: e => setSearch(e.target.value) }),
                isActive
                  ? h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '6px' } },
                      h('span', { className: 'piac-note' }, L.modelsDefaultReasoning),
                      h('select', {
                        className: 'piac-input',
                        style: { width: 'auto', padding: '4px 8px' },
                        value: defaultReasoningEffort ?? 'medium',
                        disabled: pendingReasoning,
                        onChange: e => setReasoning(e.target.value),
                      }, ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'].map(eff => h('option', { key: eff, value: eff }, EFFORT_LABELS[eff] ?? eff))))
                  : null)
            : null),
        !modelIds
          ? h('div', { className: 'piac-note' }, L.modelsEmpty)
          : modelIds.length === 0
            ? h('div', { className: 'piac-note' }, L.modelsNoEligible)
            : h('div', null,
                filteredModels.map(id => {
                  const f = modelFacts?.[id] ?? {}
                  const checked = optimisticChecked[id] ?? enabledSet.has(id)
                  const rowPending = pendingIds.has(id)
                  const isDiyDefault = effectiveDefaultId === id
                  const isOfficialDefault = effectiveDefaultId === null && f.isDefault === true
                  return h('div', { key: id, className: 'piac-model-row' },
                    h('input', { type: 'checkbox', checked, disabled: !interactive || rowPending, onChange: e => toggleRow(id, e.target.checked) }),
                    h('span', { style: { fontWeight: 550 } }, f.name ?? id),
                    h('span', { className: 'piac-note' }, fmtContext(f.contextWindow)),
                    h('span', { className: 'piac-note' }, Array.isArray(f.reasoningEfforts) ? `${f.reasoningEfforts.length} 档` : '—'),
                    h('span', { className: 'piac-note' }, f.billing?.tiers?.default ? `In $${f.billing.tiers.default.input} / Out $${f.billing.tiers.default.output}` : '订阅包含'),
                    // 按钮必须常驻挂载：busy 时若整批卸载，每个模型行都会塌陷
                    // 一个按钮的高度，滚动高度骤变导致滚动条消失/出现，
                    // Windows 经典滚动条占宽 → 整页横向抖动。busy 只降级为 disabled。
                    isActive
                      ? isDiyDefault
                        ? h('button', {
                            type: 'button',
                            className: 'piac-btn piac-btn-primary',
                            style: { padding: '2px 7px', fontSize: '11px' },
                            disabled: pendingDefaultId === id,
                            title: L.modelsClearDefault,
                            onClick: () => setDefaultRow(id, f.name ?? id, true),
                          }, L.modelsDiyDefaultTag)
                        : isOfficialDefault
                          ? h('span', { className: 'piac-model-official', title: L.modelsDefaultTag }, L.modelsDefaultTag)
                          : h('button', {
                              type: 'button',
                              className: 'piac-btn',
                              style: { padding: '2px 7px', fontSize: '11px' },
                              disabled: pendingDefaultId === id,
                              onClick: () => setDefaultRow(id, f.name ?? id, false),
                            }, L.modelsSetDefault)
                      : null)
                })))
    }

    /**
     * 诊断日志：事件环不随 /status 常态下发（后台事件会让快照 rawText 持续变化、
     * 触发全页重渲染），展开时才按 provider 单独拉取专用路由。
     */
    function PiAiDiagnostics({ providerId }) {
      const [open, setOpen] = React.useState(false)
      const [events, setEvents] = React.useState(null)
      const [error, setError] = React.useState(null)
      const [loading, setLoading] = React.useState(false)
      const toggle = async () => {
        const next = !open
        setOpen(next)
        if (!next) return
        setLoading(true)
        setError(null)
        try {
          const res = await fetch(`${DIAGNOSTICS_BASE}/${encodeURIComponent(providerId)}`, { cache: 'no-store' })
          if (!res.ok) throw new Error(String(res.status))
          const doc = await res.json()
          setEvents(Array.isArray(doc?.events) ? doc.events : [])
        } catch (e) {
          setError(String(e?.message || e))
          setEvents([])
        } finally {
          setLoading(false)
        }
      }
      const shown = Array.isArray(events) ? events.slice(-30).reverse() : []
      return h(React.Fragment, null,
        h('div', { style: { display: 'flex', justifyContent: 'center', padding: '4px 0 8px' } },
          h('button', { type: 'button', className: 'piac-btn', onClick: () => void toggle() },
            open ? L.diagTitle : L.diagToggle)),
        open ? h('div', { className: 'piac-card', style: { maxHeight: 'min(480px, 55vh)', overflowY: 'auto' } },
          loading ? h('div', { className: 'piac-note' }, L.loading)
            : error ? h('div', { className: 'piac-note' }, `${L.loadFailed}: ${error}`)
              : shown.length === 0 ? h('div', { className: 'piac-note' }, L.diagEmpty)
                : shown.map((e, i) => h('div', {
                    key: `${e.at}-${i}`,
                    style: { display: 'flex', gap: '8px', padding: '3px 0', borderBottom: '1px solid rgba(127,127,127,.08)', fontSize: '11.5px' },
                  },
                    h('span', { className: 'piac-note', style: { flex: 'none', width: '110px' } }, fmtDateTime(e.at)),
                    h('span', { style: { flex: 'none', width: '36px', color: e.level === 'warn' || e.level === 'error' ? '#e5534b' : 'inherit' } }, e.level),
                    h('span', null, `${e.scope}: ${e.message}${e.detail ? ` — ${JSON.stringify(e.detail).slice(0, 160)}` : ''}`)))) : null)
    }

    const DEFAULT_PROVIDER_META = {
      'github-copilot': { displayName: 'GitHub Copilot' },
      'openai-codex': { displayName: 'OpenAI Codex' },
      'openai': { displayName: 'OpenAI' },
      'google': { displayName: 'Google Gemini' },
    }
    const DEFAULT_PROVIDER_ORDER = ['github-copilot', 'openai-codex']
    /**
     * 品牌归组：同一家的订阅 OAuth 与 API Key 在底层是两个 provider（pi-ai 的
     * provider id、凭据、模型路由都分开），但 UI 上合并为一个品牌入口——
     * tab 栏单 chip，添加账号弹窗内切换登录方式，面板内子切换。
     */
    const PROVIDER_BRAND_GROUPS = {
      openai: { label: 'OpenAI', members: ['openai-codex', 'openai'] },
    }

    /** 折叠 providerOrder 为显示条目：组内成员齐全才合并，保持原有出现顺序。 */
    function foldProviderTabs(providerOrder) {
      const folded = []
      const foldedGroups = new Set()
      for (const pid of providerOrder) {
        const gKey = Object.keys(PROVIDER_BRAND_GROUPS).find(key =>
          PROVIDER_BRAND_GROUPS[key].members.includes(pid)
          && PROVIDER_BRAND_GROUPS[key].members.every(m => providerOrder.includes(m)))
        if (gKey) {
          if (!foldedGroups.has(gKey)) {
            foldedGroups.add(gKey)
            folded.push({ kind: 'brand', key: gKey, tabKey: `brand:${gKey}`, ...PROVIDER_BRAND_GROUPS[gKey] })
          }
        } else {
          folded.push({ kind: 'single', id: pid, tabKey: pid })
        }
      }
      return folded
    }

    function PiAiPanel() {
      const { status, error } = usePiAiStatus()
      const providerOrder = (Array.isArray(status?.providerOrder) && status.providerOrder.length > 0)
        ? status.providerOrder
        : DEFAULT_PROVIDER_ORDER
      const piProviderEntries = Array.isArray(status?.piProviders) ? status.piProviders : []
      const readyProviderCount = piProviderEntries.filter(entry =>
        entry?.support === 'ready' && providerOrder.includes(entry.id)).length
      const [activeTab, setActiveTab] = React.useState(null)
      const foldedTabs = foldProviderTabs(providerOrder)
      // 品牌组内当前子 provider：记忆用户选择，默认取已登录成员，再退第一个。
      const [brandSub, setBrandSub] = React.useState({})
      const resolveBrandMember = entry => {
        const saved = brandSub[entry.key]
        if (saved && entry.members.includes(saved)) return saved
        const usable = entry.members.find(id => status?.providers?.[id]?.record?.usable === true)
        return usable ?? entry.members.find(id => providerOrder.includes(id)) ?? entry.members[0]
      }
      const activeEntry = foldedTabs.find(entry => entry.tabKey === activeTab) ?? foldedTabs[0] ?? null
      const currentProviderId = activeEntry
        ? (activeEntry.kind === 'brand' ? resolveBrandMember(activeEntry) : activeEntry.id)
        : providerOrder[0]
      const activeBrandEntry = activeEntry?.kind === 'brand' ? activeEntry : null
      const pStatus = status?.providers?.[currentProviderId] ?? DEFAULT_PROVIDER_META[currentProviderId] ?? null
      // 停用分两层，语义不同：
      // - providerDisabled（横幅）：Provider 级停用，所有账号停用、撤整个路由；
      // - 账号停用（account-toggle）：只关停单个账号，凭据与归档保留，可启用后切回。
      // Provider 停用时账号卡仍保留账号级操作（刷新/校验/退出登录/删除），模型表可继续编辑。
      const [notice, setNotice] = React.useState(null)
      const [builtinOpen, setBuiltinOpen] = React.useState(false)
      const builtinRef = React.useRef(null)
      const [showLogin, setShowLogin] = React.useState(false)
      const [confirmSignOut, setConfirmSignOut] = React.useState(false)
      const [removeConfirm, setRemoveConfirm] = React.useState(null)
      const [selectedLogin, setSelectedLogin] = React.useState(null)
      const [selectedPid, setSelectedPid] = React.useState(null)
      const [switchTarget, setSwitchTarget] = React.useState(null)
      // busy 按动作分片：一个请求只禁用触发它的控件，其余按钮/勾选保持原样，
      // 不再整页联动变灰（对齐 copilot-connector 的 per-action busy）。
      const [refreshBusy, setRefreshBusy] = React.useState(false)
      const [verifyBusy, setVerifyBusy] = React.useState(false)
      const [signOutBusy, setSignOutBusy] = React.useState(false)
      const [providerToggleBusy, setProviderToggleBusy] = React.useState(false)
      const [removeBusy, setRemoveBusy] = React.useState(false)
      const [accountToggleBusy, setAccountToggleBusy] = React.useState(false)

      React.useEffect(() => {
        if (!notice) return undefined
        const timer = setTimeout(() => setNotice(null), notice.type === 'error' ? 6000 : 3500)
        return () => clearTimeout(timer)
      }, [notice])

      React.useEffect(() => {
        if (!builtinOpen || typeof document === 'undefined') return undefined
        const onPointerDown = event => {
          if (builtinRef.current && !builtinRef.current.contains?.(event.target)) setBuiltinOpen(false)
        }
        const onKeyDown = event => { if (event.key === 'Escape') setBuiltinOpen(false) }
        document.addEventListener('pointerdown', onPointerDown)
        document.addEventListener('keydown', onKeyDown)
        return () => {
          document.removeEventListener('pointerdown', onPointerDown)
          document.removeEventListener('keydown', onKeyDown)
        }
      }, [builtinOpen])

      const runAction = async (body, { success, busySetter, pid } = {}) => {
        busySetter?.(true)
        try {
          const res = await postAction({ providerId: pid ?? focusedPid ?? currentProviderId, ...body })
          if (success) setNotice({ type: 'ok', text: success })
          return res
        } catch (e) {
          setNotice({ type: 'error', text: String(e?.message || e) })
          return null
        } finally {
          busySetter?.(false)
        }
      }

      const switchAccount = async (loginName, pid) => {
        if (switchTarget || removeBusy) return
        setSelectedLogin(loginName)
        if (pid) setSelectedPid(pid)
        setSwitchTarget(loginName)
        try {
          const targetPid = pid ?? focusedPid ?? currentProviderId
          const res = await postAction({ providerId: targetPid, action: 'account-switch', login: loginName })
          const actual = res?.snapshot?.providers?.[targetPid]?.activeLogin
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

      const toggleAccount = async (loginName, enabled, pid) => {
        await runAction(
          { action: 'account-toggle', login: loginName, enabled },
          { success: enabled ? L.accountEnabledDone : L.accountDisabledDone, busySetter: setAccountToggleBusy, pid })
      }

      // 品牌组：账号 dock 聚合组内全部成员的账号（订阅 + API Key 一列），点击
      // 自动切到所属子 provider；单 provider 行为不变。_pid 标记账号归属，
      // 详情与操作发往该成员，不再需要独立的分组切换行。
      const memberPids = activeBrandEntry ? activeBrandEntry.members : [currentProviderId]
      const accounts = memberPids.flatMap(pid => {
        const ps = pid === currentProviderId ? pStatus : (status?.providers?.[pid] ?? null)
        return (Array.isArray(ps?.accounts) ? ps.accounts : []).map(a => ({ ...a, _pid: pid }))
      })
      const activeRow = accounts.find(a => a.active) ?? null
      const focusedPid = (selectedLogin && selectedPid && accounts.some(a => a.login === selectedLogin && a._pid === selectedPid))
        ? selectedPid
        : (activeRow?._pid ?? memberPids[0])
      const focusedSource = focusedPid === currentProviderId ? pStatus : (status?.providers?.[focusedPid] ?? null)
      const focusedLogin = (selectedLogin && accounts.some(a => a.login === selectedLogin && a._pid === focusedPid))
        ? selectedLogin
        : (activeRow?.login ?? accounts[0]?.login ?? null)
      const focusedRow = accounts.find(a => a.login === focusedLogin && a._pid === focusedPid) ?? null
      const focusedView = focusedRow
        ? (focusedRow.active
            ? { account: focusedSource?.account, models: focusedSource?.models, modelFacts: focusedSource?.modelFacts, lastVerify: focusedSource?.lastVerify, cached: false }
            : (focusedSource?.accountViews?.[focusedLogin] ? { ...focusedSource.accountViews[focusedLogin], cached: true } : null))
        : null
      const activeLogin = focusedSource?.activeLogin ?? null
      // 聚焦账号所属成员被停用时显示横幅（组内成员独立启停）。
      const providerDisabled = focusedSource?.enabled === false
      const loginInFlight = pStatus?.login?.phase === 'awaiting-approval' || pStatus?.login?.phase === 'exchanging'

      const modelIds = Array.isArray(focusedView?.models?.ids) ? focusedView.models.ids : null
      const enabledIds = Array.isArray(focusedRow?.modelIds) ? focusedRow.modelIds : (modelIds ?? [])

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
            h('div', { className: 'piac-tabs-list' },
              foldedTabs.map(entry => {
                const isAct = entry.tabKey === activeTab || (activeTab === null && entry === foldedTabs[0])
                const memberStatuses = entry.kind === 'brand'
                  ? entry.members.map(mid => ({ id: mid, ps: status?.providers?.[mid] }))
                  : [{ id: entry.id, ps: status?.providers?.[entry.id] }]
                const usableMember = memberStatuses.find(m => m.ps?.record?.usable === true)
                const ps = entry.kind === 'brand' ? (usableMember?.ps ?? memberStatuses[0]?.ps) : memberStatuses[0]?.ps
                const displayId = entry.kind === 'brand' ? (usableMember?.id ?? memberStatuses[0]?.id) : entry.id
                return h('button', {
                  key: entry.tabKey,
                  type: 'button',
                  role: 'tab',
                  'aria-selected': isAct,
                  className: `piac-tab${isAct ? ' active' : ''}${memberStatuses.every(m => m.ps && m.ps.enabled === false) ? ' off' : ''}`,
                  onClick: () => { setActiveTab(entry.tabKey); setSelectedLogin(null) },
                },
                  h(ProviderIcon, { providerId: entry.kind === 'brand' ? displayId : entry.id, size: 14 }),
                  h('span', { className: `piac-dot${ps?.record?.usable ? ' on' : ''}` }),
                  h('span', null, entry.kind === 'brand' ? entry.label : (ps?.displayName ?? entry.id)),
                  h('span', { className: 'piac-tab-sub' }, ps?.activeLogin ? `@${ps.activeLogin}` : L.notLoggedIn))
              })),
            piProviderEntries.length > 0
              ? h('div', { className: 'piac-builtin', ref: builtinRef },
                  h('button', {
                    type: 'button',
                    className: `piac-builtin-trigger${builtinOpen ? ' open' : ''}`,
                    title: L.builtinHint,
                    onClick: () => setBuiltinOpen(value => !value),
                  },
                    h('span', null, L.builtinTitle),
                    h('span', { className: 'piac-builtin-count' }, `${readyProviderCount}/${piProviderEntries.length}`),
                    h('span', { className: 'piac-builtin-caret' }, '▾')),
                  builtinOpen
                    ? h('div', { className: 'piac-builtin-pop' },
                        h('div', { className: 'piac-builtin-pop-head' },
                          h('span', { className: 'piac-builtin-title' }, L.builtinTitle),
                          h('span', { className: 'piac-builtin-summary' }, L.builtinSummary(readyProviderCount, piProviderEntries.length))),
                        h('div', { className: 'piac-builtin-pop-list' },
                          piProviderEntries.map(entry => {
                            const canLogin = entry.support === 'ready' && providerOrder.includes(entry.id)
                            const isActiveTab = entry.id === currentProviderId
                            return h('button', {
                              key: entry.id,
                              type: 'button',
                              className: `piac-builtin-chip ${canLogin ? 'ready' : 'wip'}${isActiveTab ? ' active' : ''}`,
                              disabled: !canLogin,
                              title: canLogin ? L.builtinGo : `${entry.name} · ${L.builtinWip}`,
                              onClick: canLogin ? () => {
                                setActiveTab(entry.id)
                                setSelectedLogin(null)
                                setBuiltinOpen(false)
                                const target = status?.providers?.[entry.id]
                                if (target?.enabled !== false && !target?.record?.usable) setShowLogin(true)
                              } : undefined,
                            },
                              h('span', null, entry.name),
                              h('span', { className: `piac-builtin-badge ${canLogin ? 'ready' : 'wip'}` }, canLogin ? L.builtinReady : L.builtinWip))
                          })))
                    : null)
              : null),
          h('div', { className: 'piac-dock' },
            h('div', { className: 'piac-dock-list' },
              accounts.map(row => {
                const isAct = row.active === true
                const isSel = row.login === focusedLogin && row._pid === focusedPid
                const rowModeLabel = activeBrandEntry
                  ? ((() => {
                      const rowPs = row._pid === currentProviderId ? pStatus : (status?.providers?.[row._pid] ?? null)
                      return Array.isArray(rowPs?.authMethods) && rowPs.authMethods.includes('api-key') ? L.modeApiKey : L.modeOAuth
                    })())
                  : null
                return h('div', {
                  key: `${row._pid}/${row.login}`,
                  className: `piac-chip${isAct ? ' active' : ''}${isSel ? ' selected' : ''}${row.disabled ? ' off' : ''}`,
                  onClick: () => {
                    setSelectedLogin(row.login)
                    setSelectedPid(row._pid)
                    if (activeBrandEntry) setBrandSub(prev => ({ ...prev, [activeBrandEntry.key]: row._pid }))
                  },
                },
                  h('span', { className: 'piac-avatar' }, row.login.slice(0, 1).toUpperCase()),
                  h('span', { style: { fontSize: '12.5px', fontWeight: 600 } }, `@${row.login}`),
                  rowModeLabel ? h('span', { className: 'piac-note', style: { fontSize: '10px' } }, rowModeLabel) : null,
                  isAct && providerDisabled ? h('span', { className: 'piac-tag-warn' }, L.accountDisabledTag) : isAct ? h('span', { className: 'piac-tag' }, L.accountsActive) : null,
                  !isAct && row.disabled ? h('span', { className: 'piac-note' }, L.accountDisabledTag) : null,
                  !isAct ? h('button', {
                    type: 'button',
                    className: 'piac-btn',
                    style: { padding: '2px 7px', fontSize: '11px' },
                    disabled: row.disabled ? accountToggleBusy : (Boolean(switchTarget) || removeBusy || providerDisabled),
                    onClick: e => {
                      e.stopPropagation()
                      if (row.disabled) void toggleAccount(row.login, true, row._pid)
                      else void switchAccount(row.login, row._pid)
                    },
                  }, row.disabled ? L.accountEnable : (switchTarget === row.login ? L.accountsSwitching : L.accountsSwitch)) : null)
               })),
            h('button', {
              type: 'button',
              className: 'piac-btn piac-btn-primary',
              disabled: loginInFlight || providerDisabled,
              onClick: () => setShowLogin(true),
            }, accounts.length > 0 ? `+ ${L.addAccount}` : L.signIn))),
        h('div', { className: 'piac-scroll' },
          pStatus?.enabled === false
            ? h('div', { className: 'piac-card', style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' } },
                h('span', { className: 'piac-note' }, L.providerDisabledBanner),
                h('button', {
                  type: 'button',
                  className: 'piac-btn piac-btn-primary',
                  disabled: providerToggleBusy,
                  onClick: () => void runAction({ action: 'provider-toggle', enabled: true }, { success: L.providerEnabledDone, busySetter: setProviderToggleBusy }),
                }, L.providerEnable))
            : null,
          error && !status
            ? h('div', { className: 'piac-card' }, `${L.loadFailed}: ${error} `, h('button', { className: 'piac-btn', onClick: () => void loadStatus(true) }, L.retry))
            : !focusedRow
              ? h('div', { className: 'piac-card piac-note' }, L.accountsEmpty)
              : h('article', { className: 'piac-card', style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
                  h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' } },
                    h('div', null,
                      h('div', { style: { fontSize: '15px', fontWeight: 650, display: 'flex', alignItems: 'center', gap: '8px' } },
                        `@${focusedRow.login}`,
                        focusedRow.active
                          ? (providerDisabled ? h('span', { className: 'piac-tag-warn' }, L.accountDisabledTag) : h('span', { className: 'piac-tag' }, L.accountsActive))
                          : null,
                        focusedRow.disabled && !focusedRow.active ? h('span', { className: 'piac-note', style: { border: '1px dashed rgba(127,127,127,.45)', borderRadius: '999px', padding: '1px 7px' } }, L.accountDisabledTag) : null,
                        focusedView?.account?.planName ? h('span', { className: 'piac-note' }, focusedView.account.planName) : null),
                      h('div', { className: 'piac-note' }, L.accountsModels(focusedRow.modelCount, focusedRow.catalogCount))),
                    h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
                      // Provider 停用（横幅层）：账号级操作照常可用，Provider 级启停只在横幅。
                      providerDisabled
                        ? h(React.Fragment, null,
                            focusedRow.active
                              ? h(React.Fragment, null,
                                  h('button', { type: 'button', className: 'piac-btn', disabled: refreshBusy, onClick: () => void runAction({ action: 'refresh' }, { success: L.refreshed, busySetter: setRefreshBusy }) }, L.refresh),
                                  h('button', { type: 'button', className: 'piac-btn', disabled: verifyBusy, onClick: () => void runAction({ action: 'verify' }, { busySetter: setVerifyBusy }) }, L.verify),
                                  h('button', { type: 'button', className: 'piac-btn', onClick: () => setConfirmSignOut(true) }, L.signOut))
                              : null,
                            h('button', { type: 'button', className: 'piac-btn piac-btn-danger', onClick: () => setRemoveConfirm(focusedRow.login) }, L.accountsRemove))
                        : h(React.Fragment, null,
                            focusedRow.active
                              ? h(React.Fragment, null,
                                  h('button', { type: 'button', className: 'piac-btn', disabled: refreshBusy, onClick: () => void runAction({ action: 'refresh' }, { success: L.refreshed, busySetter: setRefreshBusy }) }, L.refresh),
                                  h('button', { type: 'button', className: 'piac-btn', disabled: verifyBusy, onClick: () => void runAction({ action: 'verify' }, { busySetter: setVerifyBusy }) }, L.verify),
                                  h('button', { type: 'button', className: 'piac-btn', onClick: () => setConfirmSignOut(true) }, L.signOut),
                                  // 账号级停用：只关停当前账号（撤下活跃凭据与路由，归档保留），不动 Provider。
                                  h('button', {
                                    type: 'button',
                                    className: 'piac-btn piac-btn-danger',
                                    disabled: accountToggleBusy,
                                    title: L.accountDisabledDone,
                                    onClick: () => void toggleAccount(focusedRow.login, false, focusedRow._pid),
                                  }, L.accountDisable))
                              : focusedRow.disabled
                                 ? h('button', { type: 'button', className: 'piac-btn piac-btn-primary', disabled: accountToggleBusy, onClick: () => void toggleAccount(focusedRow.login, true, focusedRow._pid) }, L.accountEnable)
                                 : h('button', { type: 'button', className: 'piac-btn piac-btn-primary', disabled: Boolean(switchTarget), onClick: () => void switchAccount(focusedRow.login, focusedRow._pid) }, L.accountsSwitch),
                            h('button', { type: 'button', className: 'piac-btn piac-btn-danger', onClick: () => setRemoveConfirm(focusedRow.login) }, L.accountsRemove)))),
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
                        : focusedView?.account?.quotaNote
                          ? h('div', { className: 'piac-note' }, focusedView.account.quotaNote)
                          : h('div', { className: 'piac-note' }, L.quotaNoData)),
                    h('section', { className: 'piac-bento-card' },
                      h('div', { className: 'piac-section-title' }, L.connectionTitle),
                      h('div', { className: 'piac-grid' },
                        h('div', { className: 'piac-kv' }, h('div', { className: 'piac-kv-k' }, L.account), h('div', { className: 'piac-kv-v' }, `@${focusedRow.login}`)),
                        h('div', { className: 'piac-kv' }, h('div', { className: 'piac-kv-k' }, L.plan), h('div', { className: 'piac-kv-v' }, focusedView?.account?.planName ?? focusedRow.plan ?? '—')),
                        focusedView?.account?.org ? h('div', { className: 'piac-kv' }, h('div', { className: 'piac-kv-k' }, L.org), h('div', { className: 'piac-kv-v' }, focusedView.account.org)) : null,
                        h('div', { className: 'piac-kv' }, h('div', { className: 'piac-kv-k' }, L.endpoint), h('div', { className: 'piac-kv-v' }, focusedView?.account?.endpoint ?? focusedRow.endpoint ?? '—'))))),
                  h(PiAiModelsTable, {
                    key: `${currentProviderId}:${focusedRow.login}`,
                    modelIds,
                    enabledIds,
                    modelFacts: focusedView?.modelFacts ?? null,
                    isActive: focusedRow.login === activeLogin,
                    defaultModelId: pStatus?.modelPreferences?.defaultModelId ?? null,
                    defaultReasoningEffort: pStatus?.modelPreferences?.defaultReasoningEffort ?? 'medium',
                    onToggle: (id, enabled) => runAction({ action: 'model-toggle', id, enabled }),
                    onSetDefault: (id, name, isDiyDefault) => runAction(
                      { action: 'model-set-default', id: isDiyDefault ? null : id },
                      { success: isDiyDefault ? L.modelsDefaultCleared : L.modelsDefaultSaved(name) }),
                    onSetReasoning: effort => runAction(
                      { action: 'model-set-reasoning', reasoningEffort: effort },
                      { success: L.modelsDefaultReasoningSaved(effort) }),
                  })),
          h(PiAiDiagnostics, { key: currentProviderId, providerId: currentProviderId }),
          h('div', { className: 'piac-note', style: { textAlign: 'center' } }, L.footnote)),
        showLogin ? h(LoginModal, {
          providerId: currentProviderId,
          // 品牌组入口：弹窗内可切换登录方式（订阅 OAuth / API Key），
          // 每个成员各自的凭据与路由互不影响。
          members: activeBrandEntry ? activeBrandEntry.members : null,
          brandLabel: activeBrandEntry ? activeBrandEntry.label : null,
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
              h('button', { type: 'button', className: 'piac-btn piac-btn-danger', disabled: signOutBusy, onClick: async () => { await runAction({ action: 'logout' }, { success: L.loggedOut, busySetter: setSignOutBusy }); setConfirmSignOut(false) } }, L.signOut),
              h('button', { type: 'button', className: 'piac-btn', onClick: () => setConfirmSignOut(false) }, L.cancel)))) : null,
        removeConfirm ? h('div', { className: 'piac-modal-mask', onClick: () => setRemoveConfirm(null) },
          h('div', { className: 'piac-modal', onClick: e => e.stopPropagation() },
            h('h3', { style: { margin: '0 0 8px' } }, L.accountsRemoveTitle),
            h('div', { className: 'piac-note' }, L.accountsRemoveConfirm(removeConfirm, removeConfirm === activeLogin, null)),
            h('div', { style: { display: 'flex', gap: '8px', marginTop: '14px' } },
              h('button', { type: 'button', className: 'piac-btn piac-btn-danger', disabled: removeBusy, onClick: async () => { await runAction({ action: 'account-remove', login: removeConfirm }, { success: L.removedAccount(removeConfirm), busySetter: setRemoveBusy }); setRemoveConfirm(null) } }, L.accountsRemove),
              h('button', { type: 'button', className: 'piac-btn', onClick: () => setRemoveConfirm(null) }, L.cancel)))) : null,
        notice ? h('div', { className: `piac-toast ${notice.type}` },
          h('span', null, notice.text),
          h('button', { type: 'button', className: 'piac-toast-close', onClick: () => setNotice(null) }, '×')) : null)
    }

    function PiAiModelLabel(props) {
      ensureStyles()
      const { provider, model, placement } = props
      const name = model?.name ?? model?.id ?? ''
      const providerId = typeof provider?.id === 'string' ? provider.id : ''
      const isOwn = OWN_PROVIDER_IDS.has(providerId)
      const [snap, setSnap] = React.useState(() => statusCache)
      React.useEffect(() => {
        if (!isOwn) return undefined
        let alive = true
        const listener = next => { if (alive && next?.status) setSnap(next.status) }
        statusListeners.add(listener)
        if (!statusCache) void loadStatus(false).catch(() => {})
        return () => { alive = false; statusListeners.delete(listener) }
      }, [isOwn])

      // 别的 provider 的行：只补 host catalog badge（官方/其他插件发布在
      // props.model.badge 上的徽标），绝不吞掉它，也不假装是本插件的模型。
      if (!isOwn) {
        const badge = hostBadgeNode(model?.badge)
        if (!badge) return h('span', null, name)
        return h('span', { className: 'piac-mp-label piac-mp-host-row' },
          h('span', { className: 'piac-mp-name' }, name),
          badge)
      }

      const liveStatus = snap ?? statusCache
      const pStatus = liveStatus?.providers?.[providerId]
      // Provider 被停用（路由已撤回）时只保留纯名称，不做任何装饰。
      if (!pStatus || pStatus.enabled === false) return h('span', null, name)
      const facts = pStatus.modelFacts?.[model?.id] ?? null
      const isDef = facts ? (pStatus.modelPreferences?.defaultModelId ? model?.id === pStatus.modelPreferences.defaultModelId : Boolean(facts.isDefault)) : false
      const price = facts?.priceCategory ? L.priceCategory(facts.priceCategory) : null
      const promo = activePromoOf(facts)

      // 输入框 trigger 上保持克制：只在促销进行时显示折扣徽标（与 copilot-connector 一致）。
      if (placement === 'trigger') {
        if (!promo) return h('span', { className: 'piac-mp-label piac-mp-trigger' },
          h(ProviderIcon, { providerId, size: 12 }),
          h('span', { className: 'piac-mp-name' }, name))
        return h('span', { className: 'piac-mp-label piac-mp-trigger' },
          h(ProviderIcon, { providerId, size: 12 }),
          h('span', { className: 'piac-mp-name' }, name),
          h('span', { key: 'promo', className: 'piac-mp-promo', title: L.modelsPromoTitle(promo) }, formatPromoBadgeText(promo, facts)))
      }

      const badges = []
      if (facts) {
        if (promo) {
          badges.push(h('span', { key: 'promo', className: 'piac-mp-promo', title: L.modelsPromoTitle(promo) }, formatPromoBadgeText(promo, facts)))
        } else if (price) {
          badges.push(h('span', {
            key: 'price',
            className: priceChipClass(facts.priceCategory),
            title: L.priceCategoryTitle(facts.priceCategory, facts.billing?.tiers?.default ?? facts.billing?.tiers?.long_context ?? null, facts.priceCategorySource),
          }, formatPriceBadgeText(facts.priceCategory, facts)))
        }
      }
      return h('span', { className: 'piac-mp-label' },
        h('span', { key: 'left', className: 'piac-mp-name-wrap' },
          h(ProviderIcon, { providerId, size: 12 }),
          h('span', { key: 'name', className: 'piac-mp-name' }, name),
          isDef ? h('span', { key: 'def', className: 'piac-mp-default' }, L.mpDefault) : null),
        badges.length > 0 ? h('span', { key: 'badges', className: 'piac-mp-badges' }, badges) : null)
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
      // 与 dsh-connect-workbuddy 的 ComposerCreditsGate 同一交互：胶囊只在当前
      // 模型选择指向本插件 provider 时渲染。selectedProviderId 取自宿主
      // `modelSelection` 投影（next 优先于 lastUsed，-vision 路由已映射回源路由），
      // 未选择模型或选择了其他 provider 一律返回 null——不再长期驻留一个
      // 「待机」胶囊占输入框位置。
      if (!selectedProviderId || !OWN_PROVIDER_IDS.has(selectedProviderId)) return null
      const targetPid = selectedProviderId
      const pStatus = providers[targetPid]
      if (!pStatus || pStatus.enabled === false) return null
      const modelCount = Array.isArray(pStatus?.models?.ids) ? pStatus.models.ids.length : null
      const hasZeroModels = modelCount === 0
      const isUsable = !hasZeroModels && pStatus?.record?.usable === true
      const account = pStatus?.account
      const primaryMeter = pickPrimaryMeter(account)
      const pct = primaryMeter?.percentRemaining ?? null
      const lvl = quotaLevel(pct)
      const selectedFacts = selectedModelId ? (pStatus?.modelFacts?.[selectedModelId] ?? null) : null
      const selectedPromo = activePromoOf(selectedFacts)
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
                h(ProviderIcon, { providerId: targetPid, size: 13 }),
                h('span', { className: `piac-dot${account?.login ? ' on' : ''}` }),
                h('span', null, account?.login ? `@${account.login}` : L.notLoggedIn),
                h('span', { className: 'piac-pill-status' }, pStatus?.shortName ?? targetPid)),
              h('div', { style: { display: 'inline-flex', gap: '4px' } },
                h('button', { type: 'button', className: 'piac-btn', style: { padding: '2px 7px', fontSize: '11px' }, disabled: busy, onClick: () => void handleAction({ action: 'refresh' }, L.refreshed) }, '↻ ', busy ? L.refreshing : L.refreshShort),
                h('button', { type: 'button', className: 'piac-btn', style: { padding: '2px 6px', fontSize: '11.5px' }, onClick: () => setOpen(false) }, '✕'))),
            !isUsable
              ? h('div', { className: 'piac-pill-model-box' },
                  h('div', { style: { fontSize: '10.5px', opacity: 0.6, fontWeight: 600 } }, L.pillCurrentModel),
                  h('div', { className: 'piac-note', style: { fontSize: '11.5px' } },
                    hasZeroModels ? L.pillInactiveNoModels(pStatus?.shortName ?? targetPid) : L.pillUnavailable))
              : h('div', { className: 'piac-pill-model-box' },
                  h('div', { style: { fontSize: '10.5px', opacity: 0.6, fontWeight: 600 } }, L.pillCurrentModel),
                  h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' } },
                    h('span', { style: { fontSize: '12px', fontWeight: 650 } }, selectedFacts?.name || selectedModelId || L.pillNoModelSelected),
                    selectedPromo
                      ? h('span', { className: 'piac-mp-promo', title: L.modelsPromoTitle(selectedPromo) }, formatPromoBadgeText(selectedPromo, selectedFacts))
                      : (selectedFacts?.priceCategory
                          ? h('span', { className: priceChipClass(selectedFacts.priceCategory), title: L.priceCategoryTitle(selectedFacts.priceCategory, selectedFacts.billing?.tiers?.default ?? selectedFacts.billing?.tiers?.long_context ?? null, selectedFacts.priceCategorySource) }, formatPriceBadgeText(selectedFacts.priceCategory, selectedFacts))
                          : null),
                    selectedFacts?.isDefault ? h('span', { className: 'piac-mp-default' }, L.mpDefault) : null)),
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
          h(ProviderIcon, { providerId: targetPid, size: 14 }),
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
      // 侧栏图标由 sidebar.panel.icon 工厂渲染；只注册 panellist 会被宿主默认图标兜底。
      try {
        ctx.slots.inject('sidebar.panel.icon', () => ctx.slots.register({
          name: 'sidebar.panel.icon', id: PANEL_ID,
        }, props => PanelIcon(props)))
      } catch {}
      try {
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 15,
          label: () => L.navLabel,
        }, props => PanelIcon(props)))
      } catch {}
      try {
        ctx.slots.inject(MODEL_LABEL_SLOT, () => {
          void loadStatus(false).catch(() => {})
          const kind = declaredSlotKind(ctx.slots, MODEL_LABEL_SLOT)
          const seats = modelLabelSeats(ctx.slots, kind)
          const claimed = []
          try {
            for (const seat of seats) {
              claimed.push(ctx.slots.register({ name: MODEL_LABEL_SLOT, ...seat }, PiAiModelLabel))
            }
          } catch (error) {
            // 注册失败不能拖垮其他插件的模型选择器：撤销已占席位并保持宿主原样。
            console.warn('[dsh-ai-subscription] model label slot registration skipped (host picker unaffected):', error)
            for (const dispose of claimed.reverse()) { try { dispose() } catch {} }
            return () => {}
          }
          return () => { for (const dispose of claimed.reverse()) { try { dispose() } catch {} } }
        })
      } catch (error) {
        console.warn('[dsh-ai-subscription] model label slot inject failed:', error)
      }
      try {
        ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
          name: 'conversation.input.right',
          id: 'dsh-ai-subscription-quota-pill',
          order: 3,
        }, PiAiPill))
      } catch {}
    }

    return { inject: ['slots'], apply }
  },
})
