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
const JWT_AUTH_CLAIM = 'https://api.openai.com/auth'
const JWT_PROFILE_CLAIM = 'https://api.openai.com/profile'
const DEVICE_CODE_TIMEOUT_MS = 15 * 60_000
const REQUEST_TIMEOUT_MS = 15_000

const CODEX_CATALOG = [
  { id: 'gpt-5.3-codex', name: 'GPT-5.3 Codex', contextWindow: 400_000, maxOutputTokens: 128_000, efforts: ['low', 'medium', 'high', 'xhigh'], isDefault: true },
  { id: 'gpt-5.2-codex', name: 'GPT-5.2 Codex', contextWindow: 400_000, maxOutputTokens: 128_000, efforts: ['low', 'medium', 'high', 'xhigh'] },
  { id: 'gpt-5.1-codex-max', name: 'GPT-5.1 Codex Max', contextWindow: 400_000, maxOutputTokens: 128_000, efforts: ['low', 'medium', 'high', 'xhigh'] },
  { id: 'gpt-5.1-codex', name: 'GPT-5.1 Codex', contextWindow: 400_000, maxOutputTokens: 128_000, efforts: ['low', 'medium', 'high'] },
  { id: 'gpt-5.1-codex-mini', name: 'GPT-5.1 Codex Mini', contextWindow: 400_000, maxOutputTokens: 128_000, efforts: ['low', 'medium', 'high'] },
  { id: 'gpt-5.2', name: 'GPT-5.2', contextWindow: 400_000, maxOutputTokens: 128_000, efforts: ['low', 'medium', 'high', 'xhigh'] },
]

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

function buildCodexCatalog() {
  const ids = CODEX_CATALOG.map(m => m.id)
  const facts = {}
  for (const m of CODEX_CATALOG) {
    facts[m.id] = {
      name: m.name,
      vendor: 'OpenAI',
      category: 'codex',
      priceCategory: null,
      priceCategorySource: null,
      isDefault: m.isDefault === true,
      contextWindow: m.contextWindow,
      maxPromptTokens: null,
      maxOutputTokens: m.maxOutputTokens,
      toolCalls: true,
      vision: true,
      reasoningEfforts: m.efforts,
      billing: null,
      promo: null,
    }
  }
  return { ids, facts }
}

function windowMeter(id, label, win) {
  if (!win || typeof win !== 'object') return null
  const used = Number(win.used_percent)
  if (!Number.isFinite(used)) return null
  const remaining = Math.max(0, Math.min(100, Math.round(100 - used)))
  const resetAt = typeof win.reset_at === 'number' && Number.isFinite(win.reset_at)
    ? new Date(win.reset_at * 1000).toISOString()
    : (typeof win.reset_at === 'string' ? win.reset_at : null)
  return {
    id,
    label,
    kind: 'percent',
    unlimited: false,
    entitlement: 100,
    remaining,
    percentRemaining: remaining,
    resetAt,
    hasQuota: true,
    tokenBasedBilling: false,
  }
}

export const openaiCodexAdapter = {
  id: 'openai-codex',
  slug: 'openai-codex',
  displayName: 'OpenAI Codex',
  shortName: 'Codex',
  authMethods: ['device-code'],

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

  async fetchAccount(grant, signal) {
    const identity = extractCodexIdentity(grant.access)
    const accountId = grant.accountId ?? identity.accountId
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
        const body = JSON.parse(res.text)
        if (typeof body?.plan_type === 'string') planRaw = body.plan_type
        const rl = body?.rate_limit ?? {}
        meters = [
          windowMeter('window_5h', '5 小时滚动额度', rl.primary_window),
          windowMeter('window_7d', '7 天周限额', rl.secondary_window),
        ].filter(Boolean)
      }
    } catch {
      // Usage endpoint is best-effort; keep JWT identity when unreachable.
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

  async fetchCatalog() {
    return buildCodexCatalog()
  },

  async verify(grant, signal) {
    const account = await this.fetchAccount(grant, signal)
    const catalog = await this.fetchCatalog(grant, signal)
    return {
      endpoint: account.endpoint ?? CODEX_ENDPOINT,
      tokenExpiresInSec: typeof grant.expires === 'number' ? Math.max(0, Math.round((grant.expires - Date.now()) / 1000)) : null,
      catalog,
      catalogOk: true,
      catalogError: null,
    }
  },
}
