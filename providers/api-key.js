/**
 * Generic API Key provider adapter for DSH pi-ai.
 *
 * API Key credentials are stored by DSH as `{kind:'api-key', key}` under
 * `llm-pi-ai/<providerId>` — the same record shape pi-ai's native API-key
 * providers read. This adapter only owns the credential and delegates model
 * discovery to pi-ai's installed catalog (`runtime` strategy); it has no
 * subscription quota of its own, so `fetchAccount` returns a minimal account.
 */

export function createApiKeyAdapter({ id, displayName, shortName, endpoint, plan = 'API Key', quotaNote = null, probeAvailability = false, probeGoogleModels = null }) {
  return {
    id,
    slug: id,
    displayName,
    shortName: shortName ?? displayName,
    authMethods: ['api-key'],
    // pi-ai already ships these providers; runtime strategy unions our (empty)
    // account catalog with pi-ai's installed catalog.
    catalogSource: 'runtime',
    ...(probeAvailability && typeof probeGoogleModels === 'function'
      ? { probeAvailability, probeGoogleModels }
      : {}),

    startApiKeyAuth({ key, label }) {
      return {
        type: 'api_key',
        key,
        loginHint: label || `${id}-key`,
      }
    },

    async fetchAccount(grant) {
      const key = grant?.key ?? grant?.payload?.key
      return {
        login: grant?.loginHint ?? (typeof key === 'string' && key ? `${id}-key` : `${id}-user`),
        plan,
        planName: plan,
        accessTypeSku: null,
        tokenBasedBilling: false,
        org: null,
        endpoint: endpoint ?? null,
        meters: [],
        ...(quotaNote ? { quotaNote } : {}),
        fetchedAt: Date.now(),
      }
    },

    async fetchCatalog() {
      // No account-scoped catalog endpoint; runtime strategy supplies pi-ai's
      // built-in models from the installed catalog.
      return { ids: [], facts: {} }
    },

    async reexchangeGrant(grant) {
      return grant
    },

    async verify(grant) {
      return { endpoint: endpoint ?? null, tokenExpiresInSec: null, catalog: { ids: [], facts: {} }, catalogOk: true }
    },
  }
}

export const openaiApiKeyAdapter = createApiKeyAdapter({
  id: 'openai',
  displayName: 'OpenAI',
  shortName: 'OpenAI',
  endpoint: 'https://api.openai.com/v1',
  plan: 'API Key',
})

export const googleApiKeyAdapter = createApiKeyAdapter({
  id: 'google',
  displayName: 'Google Gemini',
  shortName: 'Google',
  endpoint: 'https://generativelanguage.googleapis.com/v1beta',
  plan: 'API Key',
  // Gemini API 没有可编程的余额/用量/剩余配额端点（官方确认），用量明细只能在
  // Google AI Studio 控制台查看；面板据实说明，避免「暂未获取到额度信息」的误解。
  quotaNote: 'API Key 按量计费，无订阅额度。Gemini API 不提供可编程的用量查询；用量明细请到 Google AI Studio 控制台查看。',
  // 账号侧可用性探测：Gemini 无资格查询端点，countTokens/generateContent 是
  // 唯一可靠的判定手段（见 google-probe.js）。
  probeAvailability: true,
  probeGoogleModels: createGoogleModelProbe(),
})
import { createGoogleModelProbe } from './google-probe.js'
