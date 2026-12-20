/**
 * GitHub Copilot OAuth provider adapter for dsh-ai-subscription.
 */

import { requestText } from '../core/http.js'

const CLIENT_ID = 'Iv1.b507a08c87ecfe98'
const SCOPE = 'read:user'
const REQUEST_TIMEOUT_MS = 15_000
const COPILOT_API_VERSION = '2026-06-01'
const QUOTA_ENDPOINT = 'https://api.github.com/copilot_internal/user'

export const COPILOT_HEADERS = {
  'User-Agent': 'GitHubCopilotChat/0.35.0',
  'Editor-Version': 'vscode/1.107.0',
  'Editor-Plugin-Version': 'copilot-chat/0.35.0',
  'Copilot-Integration-Id': 'vscode-chat',
}

function requestSignal(signal, timeoutMs = REQUEST_TIMEOUT_MS) {
  return signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs)
}

export function normalizeDomain(input) {
  const trimmed = String(input ?? '').trim()
  if (!trimmed) return null
  try {
    return new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`).hostname
  } catch {
    return null
  }
}

function urlsFor(domain) {
  return {
    deviceCodeUrl: `https://${domain}/login/device/code`,
    accessTokenUrl: `https://${domain}/login/oauth/access_token`,
    copilotTokenUrl: `https://api.${domain}/copilot_internal/v2/token`,
  }
}

export function baseUrlFromToken(token) {
  const match = /proxy-ep=([^;]+)/.exec(String(token ?? ''))
  if (!match) return null
  return `https://${match[1].replace(/^proxy\./, 'api.')}`
}

export function baseUrlFor(token, enterpriseDomain) {
  const fromToken = baseUrlFromToken(token)
  if (fromToken) return fromToken
  if (enterpriseDomain) return `https://copilot-api.${enterpriseDomain}`
  return 'https://api.individual.githubcopilot.com'
}

async function fetchJson(url, init, signal) {
  const { status, text } = await requestText(url, {
    method: init.method ?? 'GET',
    headers: init.headers,
    body: init.body,
    signal: requestSignal(signal),
  })
  let body = null
  try { body = text ? JSON.parse(text) : null } catch { body = null }
  if (status >= 400) {
    const detail = typeof body?.error === 'string'
      ? `${body.error}${body.error_description ? `: ${body.error_description}` : ''}`
      : text.slice(0, 300)
    throw new Error(`HTTP ${status}${detail ? ` — ${detail}` : ''}`)
  }
  return body
}

function domainOfGrant(grant) {
  const raw = grant?.enterpriseUrl
  return typeof raw === 'string' && raw ? normalizeDomain(raw) : null
}

function buildGrant({ githubToken, copilotToken, expiresAt, enterpriseDomain }) {
  const payload = {
    type: 'oauth',
    refresh: githubToken,
    access: copilotToken,
    expires: expiresAt * 1000 - 5 * 60_000,
  }
  if (enterpriseDomain) payload.enterpriseUrl = enterpriseDomain
  return payload
}

async function fetchCopilotToken(githubToken, enterpriseDomain, signal) {
  const { copilotTokenUrl } = urlsFor(enterpriseDomain || 'github.com')
  const data = await fetchJson(copilotTokenUrl, {
    headers: { Accept: 'application/json', Authorization: `Bearer ${githubToken}`, ...COPILOT_HEADERS },
  }, signal)
  if (typeof data?.token !== 'string' || typeof data?.expires_at !== 'number') {
    throw new Error('Invalid Copilot token response')
  }
  return data
}

const KNOWN_PRICE_CATEGORIES = new Set(['low', 'medium', 'high', 'very_high', 'legacy'])

function resolvePriceCategory(officialCategory, billing) {
  if (typeof officialCategory === 'string') {
    const norm = officialCategory.trim().toLowerCase()
    if (KNOWN_PRICE_CATEGORIES.has(norm)) return norm
  }
  const tier = billing?.tiers?.default ?? billing?.tiers?.long_context ?? null
  if (!tier) return null
  const input = Number(tier.input)
  const output = Number(tier.output)
  const ref = Number.isFinite(input) && input >= 0
    ? input
    : (Number.isFinite(output) && output >= 0 ? output / 5 : null)
  if (ref === null) return null
  if (ref <= 100) return 'low'
  if (ref <= 350) return 'medium'
  if (ref <= 600) return 'high'
  return 'very_high'
}

function catalogFacts(rows) {
  const facts = {}
  const count = value => {
    if (value === undefined || value === null || value === '') return null
    const n = Number(value)
    return Number.isFinite(n) && n >= 0 ? n : null
  }
  const positive = value => {
    const n = count(value)
    return n !== null && n > 0 ? n : null
  }
  for (const item of rows) {
    if (typeof item?.id !== 'string') continue
    const supports = item?.capabilities?.supports
    const limits = item?.capabilities?.limits
    const efforts = supports?.reasoning_effort
    const billing = item?.billing?.token_prices
    const promo = item?.billing?.promo
    const discount = count(promo?.discount_percent)
    const parsedBilling = billing && typeof billing === 'object'
      ? {
          batchSize: count(billing.batch_size) ?? 1_000_000,
          preferredTier: typeof billing.preferred_tier === 'string' ? billing.preferred_tier : null,
          tiers: ['default', 'long_context'].reduce((acc, tier) => {
            const prices = billing[tier]
            if (prices && typeof prices === 'object') {
              acc[tier] = {
                contextMax: positive(prices.context_max),
                input: count(prices.input_price),
                output: count(prices.output_price),
                cacheRead: count(prices.cache_price),
                cacheWrite: count(prices.cache_write_price),
              }
            }
            return acc
          }, {}),
        }
      : null
    const officialPrice = typeof item.model_picker_price_category === 'string'
      && KNOWN_PRICE_CATEGORIES.has(item.model_picker_price_category.trim().toLowerCase())
      ? item.model_picker_price_category.trim().toLowerCase()
      : null
    const resolvedPrice = resolvePriceCategory(officialPrice, parsedBilling)
    facts[item.id] = {
      name: typeof item.name === 'string' ? item.name : item.id,
      vendor: typeof item.vendor === 'string' ? item.vendor : null,
      category: typeof item.model_picker_category === 'string' ? item.model_picker_category : null,
      priceCategory: resolvedPrice,
      priceCategorySource: officialPrice ? 'official' : (resolvedPrice ? 'fallback' : null),
      isDefault: item.is_chat_default === true,
      contextWindow: positive(limits?.max_context_window_tokens),
      maxPromptTokens: positive(limits?.max_prompt_tokens),
      maxOutputTokens: positive(limits?.max_output_tokens),
      toolCalls: supports?.tool_calls === true,
      vision: supports?.vision === true,
      reasoningEfforts: Array.isArray(efforts) ? efforts.filter(e => typeof e === 'string') : null,
      billing: parsedBilling,
      promo: discount && discount > 0
        ? {
            discountPercent: discount,
            endsAt: typeof promo?.ends_at === 'string' ? promo.ends_at : null,
            message: typeof promo?.message === 'string' ? promo.message : null,
          }
        : null,
    }
  }
  return facts
}

function parseResetDate(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return null
  const value = raw.trim()
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(value)
  if (us) {
    const [, mm, dd, yyyy, hh = '0', mi = '0', ss = '0'] = us
    const ms = Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd), Number(hh), Number(mi), Number(ss))
    return Number.isFinite(ms) ? new Date(ms).toISOString() : null
  }
  const ms = Date.parse(value)
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null
}

export function toMeter(id, label, raw, resetAt) {
  if (!raw || typeof raw !== 'object') return null
  const num = key => (typeof raw[key] === 'number' && Number.isFinite(raw[key]) ? raw[key] : 0)
  const entitlement = num('entitlement')
  const remaining = num('remaining')
  // GitHub 的 quota_snapshots 用 -1/-1 表示「无额度上限」而非真实计数。
  const unlimited = raw.unlimited === true || (entitlement === -1 && remaining === -1)
  const overage = remaining < 0
  const hasQuota = raw.has_quota !== false
  const tokenBasedBilling = raw.token_based_billing === true
  const pct = !unlimited && entitlement > 0 && hasQuota
    ? Math.max(0, Math.min(100, Math.round((remaining / entitlement) * 100)))
    : null
  return {
    id,
    label,
    kind: unlimited ? 'unlimited' : (tokenBasedBilling ? 'credits' : 'requests'),
    unlimited,
    overage,
    overagePermitted: raw.overage_permitted === true,
    entitlement,
    remaining,
    percentRemaining: pct,
    resetAt,
    hasQuota,
    tokenBasedBilling,
  }
}

function formatPlan(plan) {
  if (typeof plan !== 'string' || plan.trim() === '') return null
  const key = plan.trim().toLowerCase()
  const names = {
    individual: 'Copilot Individual',
    pro: 'Copilot Pro',
    pro_plus: 'Copilot Pro+',
    business: 'Copilot Business',
    enterprise: 'Copilot Enterprise',
    free: 'Copilot Free',
  }
  return names[key] ?? plan.trim()
}

export const githubCopilotAdapter = {
  id: 'github-copilot',
  slug: 'github-copilot',
  displayName: 'GitHub Copilot',
  shortName: 'Copilot',
  authMethods: ['device-code'],
  // The account's /models endpoint is authoritative: pi-ai's generic catalog
  // would list models this subscription cannot use. Keep the adapter catalog.
  catalogSource: 'remote',

  async startAuth(body, signal) {
    const domainInput = typeof body?.enterpriseUrl === 'string' ? body.enterpriseUrl : ''
    const enterpriseDomain = domainInput ? normalizeDomain(domainInput) : null
    if (domainInput.trim() !== '' && !enterpriseDomain) {
      throw new Error('GitHub Enterprise 域名无效')
    }
    const domain = enterpriseDomain || 'github.com'
    const { deviceCodeUrl } = urlsFor(domain)
    const data = await fetchJson(deviceCodeUrl, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': COPILOT_HEADERS['User-Agent'],
      },
      body: new URLSearchParams({ client_id: CLIENT_ID, scope: SCOPE }),
    }, signal)
    if (typeof data?.device_code !== 'string' || typeof data?.user_code !== 'string' || typeof data?.verification_uri !== 'string') {
      throw new Error('Invalid device code response')
    }
    if (!/^https:\/\/[\w.-]+/.test(data.verification_uri)) throw new Error('Untrusted verification_uri')
    return {
      userCode: data.user_code,
      verificationUri: data.verification_uri,
      enterpriseDomain,
      authData: {
        domain,
        enterpriseDomain,
        deviceCode: data.device_code,
        userCode: data.user_code,
        verificationUri: data.verification_uri,
        intervalSeconds: typeof data.interval === 'number' ? data.interval : 5,
        expiresInSeconds: typeof data.expires_in === 'number' ? data.expires_in : 899,
      },
    }
  },

  async completeAuth(session, signal) {
    const device = session.authData
    const { accessTokenUrl } = urlsFor(device.domain)
    let intervalMs = Math.max(1, device.intervalSeconds) * 1000
    const deadline = Date.now() + Math.max(10, device.expiresInSeconds) * 1000
    const sleep = ms => new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, ms)
      if (signal) signal.addEventListener('abort', () => { clearTimeout(timer); reject(new Error('cancelled')) }, { once: true })
    })
    await sleep(intervalMs)
    let githubToken = null
    for (;;) {
      signal?.throwIfAborted()
      if (Date.now() > deadline) throw new Error('设备码已过期，请重新发起登录')
      const raw = await fetchJson(accessTokenUrl, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': COPILOT_HEADERS['User-Agent'],
        },
        body: new URLSearchParams({
          client_id: CLIENT_ID,
          device_code: device.deviceCode,
          grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
        }),
      }, signal)
      if (typeof raw?.access_token === 'string' && raw.access_token) {
        githubToken = raw.access_token
        break
      }
      const err = typeof raw?.error === 'string' ? raw.error : ''
      if (err === 'authorization_pending') { await sleep(intervalMs); continue }
      if (err === 'slow_down') { intervalMs += 5000; await sleep(intervalMs); continue }
      if (err === 'expired_token') throw new Error('设备码已过期，请重新发起登录')
      throw new Error(`Device flow failed: ${err || 'invalid response'}`)
    }
    const token = await fetchCopilotToken(githubToken, device.enterpriseDomain, signal)
    return buildGrant({
      githubToken,
      copilotToken: token.token,
      expiresAt: token.expires_at,
      enterpriseDomain: device.enterpriseDomain ?? undefined,
    })
  },

  async reexchangeGrant(grant, signal) {
    const domain = domainOfGrant(grant)
    const token = await fetchCopilotToken(grant.refresh, domain ?? undefined, signal)
    return buildGrant({
      githubToken: grant.refresh,
      copilotToken: token.token,
      expiresAt: token.expires_at,
      enterpriseDomain: domain ?? undefined,
    })
  },

  async fetchAccount(grant, signal) {
    const result = await requestText(QUOTA_ENDPOINT, {
      headers: {
        Authorization: `token ${grant.refresh}`,
        Accept: 'application/json',
        'User-Agent': 'dsh-ai-subscription/1.0.0',
      },
      signal: requestSignal(signal),
    })
    if (result.status >= 400) throw new Error(`GitHub API 返回 ${result.status}`)
    const body = JSON.parse(result.text)
    const snapshots = body?.quota_snapshots && typeof body.quota_snapshots === 'object' ? body.quota_snapshots : {}
    const orgs = Array.isArray(body?.organization_list) ? body.organization_list : []
    const org = orgs[0]?.name ?? orgs[0]?.login ?? null
    const planRaw = typeof body?.copilot_plan === 'string' ? body.copilot_plan : null
    const resetAt = parseResetDate(body?.quota_reset_date_utc)
    const domain = domainOfGrant(grant)
    const meters = [
      toMeter('premium', 'Premium 额度', snapshots.premium_interactions, resetAt),
      toMeter('chat', 'Chat 额度', snapshots.chat, resetAt),
      toMeter('completions', 'Completions 额度', snapshots.completions, resetAt),
    ].filter(Boolean)
    return {
      login: typeof body?.login === 'string' ? body.login : null,
      plan: planRaw,
      planName: formatPlan(planRaw),
      accessTypeSku: typeof body?.access_type_sku === 'string' ? body.access_type_sku : null,
      tokenBasedBilling: body?.token_based_billing === true,
      org: org ?? null,
      endpoint: baseUrlFor(grant.access, domain ?? undefined),
      resetAt,
      fetchedAt: Date.now(),
      meters,
    }
  },

  async fetchCatalog(grant, signal) {
    const domain = domainOfGrant(grant)
    const bearer = grant.access || (await fetchCopilotToken(grant.refresh, domain ?? undefined, signal)).token
    const baseUrl = baseUrlFor(bearer, domain ?? undefined)
    const { status, text } = await requestText(`${baseUrl}/models`, {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${bearer}`,
        ...COPILOT_HEADERS,
        'X-GitHub-Api-Version': COPILOT_API_VERSION,
      },
      signal: requestSignal(signal),
    })
    if (status >= 400) throw new Error(`HTTP ${status}`)
    const body = JSON.parse(text)
    const rows = (Array.isArray(body?.data) ? body.data : []).filter(item => {
      if (!item || typeof item.id !== 'string') return false
      if (item?.capabilities?.supports?.tool_calls === false) return false
      return item?.model_picker_enabled === true && item?.policy?.state !== 'disabled'
    })
    const ids = [...new Set(rows.map(item => item.id))]
    return { ids, facts: catalogFacts(rows) }
  },

  async verify(grant, signal) {
    const domain = domainOfGrant(grant)
    const token = await fetchCopilotToken(grant.refresh, domain ?? undefined, signal)
    const endpoint = baseUrlFor(token.token, domain ?? undefined)
    let catalog = null
    let catalogOk = null
    let catalogError = null
    try {
      catalog = await this.fetchCatalog({ ...grant, access: token.token }, signal)
      catalogOk = true
    } catch (error) {
      catalogOk = false
      catalogError = error?.message ?? String(error)
    }
    return {
      endpoint,
      tokenExpiresInSec: Math.max(0, Math.round((token.expires_at * 1000 - Date.now()) / 1000)),
      catalog,
      catalogOk,
      catalogError,
    }
  },
}
