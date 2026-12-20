/**
 * OpenAI Codex (ChatGPT Plus / Pro / Team) OAuth provider adapter.
 *
 * Uses OpenAI's official Device Authorization Flow (`auth.openai.com`) and
 * writes `llm-pi-ai/openai-codex` grants compatible with `@earendil-works/pi-ai`.
 */

import { requestText } from '../core/http.js'

const CLIENT_ID = 'app_EMoamEEZ73f0CkXaXp7hrann'
const AUTH_BASE_URL = 'https://auth.openai.com'
const TOKEN_URL = `${AUTH_BASE_URL}/oauth/token`
const DEVICE_USER_CODE_URL = `${AUTH_BASE_URL}/api/accounts/deviceauth/usercode`
const DEVICE_TOKEN_URL = `${AUTH_BASE_URL}/api/accounts/deviceauth/token`
const DEVICE_VERIFICATION_URI = `${AUTH_BASE_URL}/codex/device`
const DEVICE_REDIRECT_URI = `${AUTH_BASE_URL}/deviceauth/callback`
const USAGE_ENDPOINT = 'https://chatgpt.com/backend-api/wham/usage'
const CODEX_ENDPOINT = 'https://chatgpt.com/backend-api/codex'
const MODELS_ENDPOINT = 'https://chatgpt.com/backend-api/codex/models'
const JWT_AUTH_CLAIM = 'https://api.openai.com/auth'
const JWT_PROFILE_CLAIM = 'https://api.openai.com/profile'
const DEVICE_CODE_TIMEOUT_MS = 15 * 60_000
const REQUEST_TIMEOUT_MS = 15_000
const CATALOG_TTL_MS = 5 * 60_000
const CATALOG_CACHE_LIMIT = 32

// `/codex/models` requires a `client_version` query parameter — without it the
// backend answers 400. This connector is a pure OAuth client and must never
// read a codex-cli version from the local machine, so it declares a fixed
// identifier of its own. The value is only a client marker; the backend accepts
// version-shaped strings from different clients (e.g. 0.111.0, 26.1007.71326).
export const CODEX_CLIENT_VERSION = '0.166.0'

export function buildCodexModelsUrl(clientVersion = CODEX_CLIENT_VERSION) {
  return `${MODELS_ENDPOINT}?client_version=${encodeURIComponent(clientVersion)}`
}

// Account-scoped Codex model discovery is shared by every refresh path. A
// short TTL mirrors Codex CLI's own 300s catalog cache; an account switch keys
// a fresh entry so the picker never reuses another subscription's list.
const catalogCache = new Map()

function requestSignal(signal, timeoutMs = REQUEST_TIMEOUT_MS) {
  return signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs)
}

export function decodeJwtPayload(token) {
  if (typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length < 2) return null
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const pad = b64.length % 4 === 0 ? b64 : b64 + '='.repeat(4 - (b64.length % 4))
    return JSON.parse(Buffer.from(pad, 'base64').toString('utf8'))
  } catch {
    return null
  }
}

export function extractCodexIdentity(accessToken) {
  const payload = decodeJwtPayload(accessToken)
  if (!payload || typeof payload !== 'object') return { accountId: null, login: null, plan: null }
  const auth = payload[JWT_AUTH_CLAIM] && typeof payload[JWT_AUTH_CLAIM] === 'object' ? payload[JWT_AUTH_CLAIM] : {}
  const profile = payload[JWT_PROFILE_CLAIM] && typeof payload[JWT_PROFILE_CLAIM] === 'object' ? payload[JWT_PROFILE_CLAIM] : {}
  const accountId = typeof auth.chatgpt_account_id === 'string' && auth.chatgpt_account_id ? auth.chatgpt_account_id : null
  const plan = typeof auth.chatgpt_plan_type === 'string' && auth.chatgpt_plan_type ? auth.chatgpt_plan_type : null
  const email = typeof profile.email === 'string' && profile.email ? profile.email : (typeof payload.email === 'string' ? payload.email : null)
  const login = email ? email.split('@')[0] : (accountId ? `codex-${accountId.slice(0, 8)}` : null)
  return { accountId, login, plan }
}

function formatPlan(plan) {
  if (typeof plan !== 'string' || !plan.trim()) return 'ChatGPT Codex'
  const key = plan.trim().toLowerCase()
  const names = {
    plus: 'ChatGPT Plus',
    pro: 'ChatGPT Pro',
    team: 'ChatGPT Team',
    enterprise: 'ChatGPT Enterprise',
    free: 'ChatGPT Free',
  }
  return names[key] ?? `ChatGPT ${plan.trim()}`
}

const CODEX_WINDOW_LABELS = {
  18000: '5 小时滚动额度',
  604800: '7 天周限额',
  10800: '3 小时滚动额度',
  86400: '24 小时滚动额度',
}

function codexWindowLabel(seconds, fallback) {
  if (Number.isFinite(seconds) && seconds > 0) {
    if (CODEX_WINDOW_LABELS[seconds]) return CODEX_WINDOW_LABELS[seconds]
    if (seconds % 86400 === 0) return `${seconds / 86400} 天滚动额度`
    if (seconds % 3600 === 0) return `${seconds / 3600} 小时滚动额度`
    return `${Math.round(seconds / 60)} 分钟滚动额度`
  }
  return fallback
}

function codexResetAt(win, now) {
  if (!win || typeof win !== 'object') return null
  if (typeof win.reset_at === 'number' && Number.isFinite(win.reset_at)) {
    return new Date(win.reset_at * 1000).toISOString()
  }
  if (typeof win.reset_at === 'string') return win.reset_at
  const after = Number(win.reset_after_seconds)
  if (Number.isFinite(after) && after >= 0) return new Date(now + after * 1000).toISOString()
  return null
}

function windowMeter(id, win, { labelHint = '', namePrefix = '', now = Date.now() } = {}) {
  if (!win || typeof win !== 'object') return null
  const used = Number(win.used_percent)
  if (!Number.isFinite(used)) return null
  const remaining = Math.max(0, Math.min(100, Math.round(100 - used)))
  const seconds = Number(win.limit_window_seconds)
  const windowLabel = codexWindowLabel(Number.isFinite(seconds) ? seconds : null, labelHint)
  return {
    id,
    label: namePrefix ? `${namePrefix} · ${windowLabel}` : windowLabel,
    kind: 'percent',
    unlimited: false,
    entitlement: 100,
    remaining,
    percentRemaining: remaining,
    resetAt: codexResetAt(win, now),
    hasQuota: true,
    tokenBasedBilling: false,
  }
}

/**
 * 解析 Codex `/backend-api/wham/usage`。该端点未文档化，字段随版本浮动：
 * 重置时间可能是 reset_at（Unix 秒）或 reset_after_seconds（剩余秒），
 * 窗口时长由 limit_window_seconds 给出，模型专属额度在 additional_rate_limits[]，
 * 积分余额在 credits。任何单项字段缺失都不拖垮整个快照。
 */
export function parseCodexUsage(body, now = Date.now()) {
  const planType = typeof body?.plan_type === 'string' ? body.plan_type : null
  const rl = body?.rate_limit && typeof body.rate_limit === 'object' ? body.rate_limit : {}
  const meters = [
    windowMeter('window_5h', rl.primary_window, { labelHint: '5 小时滚动额度', now }),
    windowMeter('window_7d', rl.secondary_window, { labelHint: '7 天周限额', now }),
  ].filter(Boolean)

  const additional = Array.isArray(body?.additional_rate_limits) ? body.additional_rate_limits : []
  for (let i = 0; i < additional.length; i++) {
    const entry = additional[i]
    if (!entry || typeof entry !== 'object') continue
    const name = typeof entry.limit_name === 'string' && entry.limit_name.trim()
      ? entry.limit_name.trim()
      : (typeof entry.metered_feature === 'string' ? entry.metered_feature : `附加额度 ${i + 1}`)
    const arl = entry.rate_limit && typeof entry.rate_limit === 'object' ? entry.rate_limit : {}
    const primary = windowMeter(`additional_${i}_p`, arl.primary_window, { labelHint: '5 小时滚动额度', namePrefix: name, now })
    const secondary = windowMeter(`additional_${i}_s`, arl.secondary_window, { labelHint: '7 天周限额', namePrefix: name, now })
    if (primary) meters.push(primary)
    if (secondary) meters.push(secondary)
  }

  const credits = body?.credits && typeof body.credits === 'object' ? body.credits : null
  if (credits) {
    const unlimited = credits.unlimited === true
    const balance = Number(credits.balance)
    if (unlimited || Number.isFinite(balance)) {
      meters.push({
        id: 'credits',
        label: '积分余额',
        kind: 'credits',
        unlimited,
        entitlement: 0,
        remaining: unlimited ? 0 : Math.max(0, balance),
        percentRemaining: null,
        resetAt: null,
        hasQuota: true,
        tokenBasedBilling: true,
      })
    }
  }
  return { planType, meters }
}

/** Human-readable fallback for a backend row without display_name. */
export function formatCodexModelName(slug) {
  if (typeof slug !== 'string' || slug.length === 0) return slug
  const versioned = /^([a-z]+)-(\d+(?:\.\d+)?)(?:-(.*))?$/i.exec(slug)
  if (versioned) {
    const suffix = versioned[3]
      ? ` ${versioned[3].split('-').map(part => part ? part.charAt(0).toUpperCase() + part.slice(1) : part).join(' ')}`
      : ''
    return `${versioned[1].toUpperCase()}-${versioned[2]}${suffix}`
  }
  return slug.split('-').map((part, index) => {
    if (!part) return part
    return index === 0 ? part.toUpperCase() : part.charAt(0).toUpperCase() + part.slice(1)
  }).join(' ')
}

/**
 * Translate `GET /backend-api/codex/models` into the connector's catalog shape.
 * Only `visibility: "list"` rows are pickable; hidden backend-only rows are
 * intentionally dropped (they are not offered to a ChatGPT account).
 */
export function parseCodexModelsResponse(text) {
  let body
  try { body = JSON.parse(text) } catch { return { ids: [], facts: {}, error: '模型目录响应不是合法 JSON' } }
  const rows = Array.isArray(body?.models) ? body.models : (Array.isArray(body) ? body : [])
  const ids = []
  const facts = {}
  for (const row of rows) {
    const id = typeof row?.slug === 'string' ? row.slug.trim() : ''
    if (!id || ids.includes(id)) continue
    if (row.visibility && row.visibility !== 'list') continue
    ids.push(id)
    const contextWindow = Number.isFinite(row.context_window) && row.context_window > 0
      ? Math.round(row.context_window)
      : null
    const inputModalities = Array.isArray(row.input_modalities)
      ? row.input_modalities.filter(modality => modality === 'text' || modality === 'image')
      : null
    facts[id] = {
      name: typeof row.display_name === 'string' && row.display_name.trim()
        ? row.display_name.trim()
        : formatCodexModelName(id),
      contextWindow,
      maxOutputTokens: null,
      inputModalities: inputModalities && inputModalities.length > 0 ? inputModalities : null,
      fromAccountCatalog: true,
      isDefault: false,
    }
  }
  if (ids.length > 0) facts[ids[0]].isDefault = true
  return { ids, facts }
}

function catalogCacheKey(grant) {
  if (typeof grant?.refresh === 'string' && grant.refresh) return grant.refresh
  if (typeof grant?.accountId === 'string' && grant.accountId) return `acct:${grant.accountId}`
  return null
}

export const openaiCodexAdapter = {
  id: 'openai-codex',
  slug: 'openai-codex',
  displayName: 'OpenAI Codex',
  shortName: 'Codex',
  authMethods: ['device-code'],
  // Injectable so tests can exercise the URL without touching a real account.
  clientVersion: CODEX_CLIENT_VERSION,
  // The Codex backend account catalog is authoritative for what a ChatGPT
  // subscription can actually serve. core still intersects it with pi-ai's
  // installed catalog so only models both sides know get a route.
  catalogSource: 'account',

  async startAuth(_body, signal) {
    const { status, text } = await requestText(DEVICE_USER_CODE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ client_id: CLIENT_ID }),
      signal: requestSignal(signal),
    })
    if (status >= 400) {
      throw new Error(`OpenAI Codex 设备码请求失败 (HTTP ${status}): ${text.slice(0, 200)}`)
    }
    const json = JSON.parse(text)
    const intervalSeconds = typeof json?.interval === 'string' ? Number(json.interval.trim()) : Number(json?.interval ?? 5)
    if (!json?.device_auth_id || !json?.user_code || !Number.isFinite(intervalSeconds)) {
      throw new Error('OpenAI Codex 返回了无效的设备码响应')
    }
    return {
      userCode: json.user_code,
      verificationUri: DEVICE_VERIFICATION_URI,
      enterpriseDomain: null,
      authData: {
        deviceAuthId: json.device_auth_id,
        userCode: json.user_code,
        intervalSeconds: Math.max(1, intervalSeconds),
      },
    }
  },

  async completeAuth(session, signal) {
    const device = session.authData
    const intervalMs = Math.max(1, device.intervalSeconds) * 1000
    const deadline = Date.now() + DEVICE_CODE_TIMEOUT_MS
    const sleep = ms => new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, ms)
      if (signal) signal.addEventListener('abort', () => { clearTimeout(timer); reject(new Error('cancelled')) }, { once: true })
    })
    await sleep(intervalMs)
    let authCode = null
    let codeVerifier = null
    for (;;) {
      signal?.throwIfAborted()
      if (Date.now() > deadline) throw new Error('设备码已过期，请重新发起登录')
      const { status, text } = await requestText(DEVICE_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ device_auth_id: device.deviceAuthId, user_code: device.userCode }),
        signal: requestSignal(signal),
      })
      if (status >= 200 && status < 300) {
        const json = JSON.parse(text)
        if (!json?.authorization_code || !json?.code_verifier) {
          throw new Error('OpenAI Codex 设备授权返回缺少 authorization_code')
        }
        authCode = json.authorization_code
        codeVerifier = json.code_verifier
        break
      }
      if (status === 403 || status === 404) {
        await sleep(intervalMs)
        continue
      }
      throw new Error(`OpenAI Codex 设备授权失败 (HTTP ${status}): ${text.slice(0, 200)}`)
    }

    const tokenRes = await requestText(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: CLIENT_ID,
        code: authCode,
        code_verifier: codeVerifier,
        redirect_uri: DEVICE_REDIRECT_URI,
      }),
      signal: requestSignal(signal),
    })
    if (tokenRes.status >= 400) {
      throw new Error(`OpenAI Token 换取失败 (HTTP ${tokenRes.status}): ${tokenRes.text.slice(0, 200)}`)
    }
    const tokenJson = JSON.parse(tokenRes.text)
    if (!tokenJson?.access_token || !tokenJson?.refresh_token) {
      throw new Error('OpenAI Token 响应缺少 access_token 或 refresh_token')
    }
    const { accountId, login } = extractCodexIdentity(tokenJson.access_token)
    const expiresIn = Number(tokenJson.expires_in) || 3600
    const grant = {
      type: 'oauth',
      access: tokenJson.access_token,
      refresh: tokenJson.refresh_token,
      expires: Date.now() + expiresIn * 1000,
      ...(accountId ? { accountId } : {}),
      ...(login ? { loginHint: login } : {}),
    }
    return grant
  },

  async reexchangeGrant(grant, signal) {
    const res = await requestText(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: grant.refresh,
        client_id: CLIENT_ID,
      }),
      signal: requestSignal(signal),
    })
    if (res.status >= 400) throw new Error(`OpenAI Token 刷新失败 (HTTP ${res.status})`)
    const json = JSON.parse(res.text)
    if (!json?.access_token) throw new Error('OpenAI Token 刷新响应无效')
    const { accountId } = extractCodexIdentity(json.access_token)
    const expiresIn = Number(json.expires_in) || 3600
    return {
      type: 'oauth',
      access: json.access_token,
      refresh: json.refresh_token || grant.refresh,
      expires: Date.now() + expiresIn * 1000,
      ...(accountId ?? grant.accountId ? { accountId: accountId ?? grant.accountId } : {}),
    }
  },

  async fetchAccount(grant, signal, report) {
    const identity = extractCodexIdentity(grant.access)
    // JWT claim 的 chatgpt_account_id 才是稳定账号标识；grant.accountId 可能是
    // org-* 工作区 ID，拿它当 ChatGPT-Account-Id 会拿到错误/空的额度。
    const accountId = identity.accountId ?? grant.accountId
    let planRaw = identity.plan
    let meters = []
    try {
      const headers = {
        Authorization: `Bearer ${grant.access}`,
        Accept: 'application/json',
        ...(accountId ? { 'ChatGPT-Account-Id': accountId } : {}),
      }
      const res = await requestText(USAGE_ENDPOINT, { headers, signal: requestSignal(signal) })
      if (res.status >= 200 && res.status < 300) {
        const usage = parseCodexUsage(res.text ? JSON.parse(res.text) : {})
        if (usage.planType) planRaw = usage.planType
        meters = usage.meters
      } else {
        if (typeof report === 'function') report('订阅用量查询失败', { status: res.status })
      }
    } catch (error) {
      // Usage endpoint is best-effort; keep JWT identity when unreachable,
      // but surface the failure to diagnostics instead of swallowing silently.
      if (typeof report === 'function') {
        report('订阅用量查询失败', { reason: sanitizeCatalogError(error) })
      }
    }
    return {
      login: identity.login ?? grant.loginHint ?? 'codex-user',
      plan: planRaw,
      planName: formatPlan(planRaw),
      accessTypeSku: null,
      tokenBasedBilling: false,
      org: null,
      endpoint: CODEX_ENDPOINT,
      resetAt: meters[0]?.resetAt ?? null,
      fetchedAt: Date.now(),
      meters,
    }
  },

  async fetchCatalog(grant, signal) {
    const access = typeof grant?.access === 'string' ? grant.access : ''
    if (!access) return { ids: [], facts: {} }
    const key = catalogCacheKey(grant)
    const cached = key ? catalogCache.get(key) : null
    if (cached && Date.now() - cached.at < CATALOG_TTL_MS) return { ...cached.value }

    const headers = {
      Authorization: `Bearer ${access}`,
      Accept: 'application/json',
      originator: 'Codex Desktop',
      'User-Agent': 'Codex Desktop/26.1007.71326',
      'x-openai-internal-codex-residency': 'us',
    }
    const accountId = extractCodexIdentity(access).accountId ?? grant?.accountId
    if (accountId) headers['ChatGPT-Account-Id'] = accountId

    let response
    try {
      response = await requestText(buildCodexModelsUrl(this.clientVersion), { headers, signal: requestSignal(signal) })
    } catch (error) {
      if (cached?.value?.ids?.length) return { ...cached.value, stale: true }
      return { ids: [], facts: {}, error: sanitizeCatalogError(error) }
    }
    if (response.status < 200 || response.status >= 300) {
      if (cached?.value?.ids?.length) return { ...cached.value, stale: true }
      return { ids: [], facts: {}, error: `模型目录请求失败 (HTTP ${response.status})` }
    }
    const catalog = parseCodexModelsResponse(response.text)
    if (catalog.error) {
      if (cached?.value?.ids?.length) return { ...cached.value, stale: true }
      return catalog
    }
    if (catalog.ids.length === 0) {
      if (cached?.value?.ids?.length) return { ...cached.value, stale: true }
      return { ids: [], facts: {}, error: '账号模型目录为空' }
    }
    if (key) {
      catalogCache.set(key, { at: Date.now(), value: catalog })
      while (catalogCache.size > CATALOG_CACHE_LIMIT) {
        catalogCache.delete(catalogCache.keys().next().value)
      }
    }
    return catalog
  },

  async verify(grant, signal, report) {
    const account = await this.fetchAccount(grant, signal, report)
    const catalog = await this.fetchCatalog(grant, signal)
    return {
      endpoint: account.endpoint ?? CODEX_ENDPOINT,
      tokenExpiresInSec: typeof grant.expires === 'number' ? Math.max(0, Math.round((grant.expires - Date.now()) / 1000)) : null,
      catalog,
      catalogOk: !catalog.error,
      catalogError: catalog.error ?? null,
    }
  },
}

function sanitizeCatalogError(error) {
  const raw = typeof error === 'string' ? error : (error?.message ?? String(error ?? '未知错误'))
  return raw.replace(/(Bearer\s+\S+|eyJ[A-Za-z0-9._-]{10,})/gi, '[REDACTED]').slice(0, 200)
}
