import path from 'node:path'
import { readJsonFile, writeJsonAtomic } from './fsutil.js'

export const CACHE_FILE = 'account-cache.json'
export const CACHE_VERSION = 1

function sanitizeQuotaMeter(meter) {
  if (!meter || typeof meter !== 'object' || typeof meter.id !== 'string') return null
  return {
    id: meter.id,
    label: typeof meter.label === 'string' ? meter.label : meter.id,
    kind: typeof meter.kind === 'string' ? meter.kind : 'requests',
    unlimited: meter.unlimited === true,
    overage: meter.overage === true,
    overagePermitted: meter.overagePermitted === true,
    entitlement: Number(meter.entitlement) || 0,
    remaining: Number(meter.remaining) || 0,
    percentRemaining: Number.isFinite(Number(meter.percentRemaining)) ? Number(meter.percentRemaining) : null,
    resetAt: typeof meter.resetAt === 'string' ? meter.resetAt : null,
    hasQuota: meter.hasQuota !== false,
    tokenBasedBilling: meter.tokenBasedBilling === true,
  }
}

export function sanitizeAccount(account) {
  if (!account || typeof account !== 'object' || typeof account.login !== 'string') return null
  const meters = Array.isArray(account.meters)
    ? account.meters.map(sanitizeQuotaMeter).filter(Boolean)
    : []
  return {
    login: account.login,
    plan: account.plan ?? null,
    planName: account.planName ?? null,
    accessTypeSku: account.accessTypeSku ?? null,
    tokenBasedBilling: account.tokenBasedBilling === true,
    org: account.org ?? null,
    endpoint: account.endpoint ?? null,
    resetAt: account.resetAt ?? null,
    // API Key provider 的额度说明（如 Gemini 无用量端点的提示）。
    quotaNote: typeof account.quotaNote === 'string' && account.quotaNote ? account.quotaNote : null,
    fetchedAt: Number.isFinite(account.fetchedAt) ? account.fetchedAt : null,
    meters,
  }
}

export function sanitizeAccountView(view) {
  if (!view || typeof view !== 'object') return null
  const account = sanitizeAccount(view.account)
  if (!account) return null
  const models = view.models && typeof view.models === 'object' && Array.isArray(view.models.ids)
    ? {
        ids: [...new Set(view.models.ids.filter(id => typeof id === 'string' && id.length > 0))],
        fetchedAt: Number.isFinite(view.models.fetchedAt) ? view.models.fetchedAt : null,
        error: typeof view.models.error === 'string' ? view.models.error : null,
      }
    : null
  const modelFacts = view.modelFacts && typeof view.modelFacts === 'object' ? view.modelFacts : null
  const lastVerify = view.lastVerify && typeof view.lastVerify === 'object' ? view.lastVerify : null
  return {
    updatedAt: Number.isFinite(view.updatedAt) ? view.updatedAt : Date.now(),
    account,
    models,
    modelFacts,
    lastVerify,
  }
}

export function loadAllCache(dataDir) {
  const empty = { version: CACHE_VERSION, providers: {} }
  if (!dataDir) return empty
  const raw = readJsonFile(path.join(dataDir, CACHE_FILE), null)
  if (!raw || typeof raw !== 'object' || typeof raw.providers !== 'object' || !raw.providers) return empty
  const providers = {}
  for (const [providerId, entries] of Object.entries(raw.providers)) {
    if (!entries || typeof entries !== 'object') continue
    providers[providerId] = {}
    for (const [login, view] of Object.entries(entries)) {
      const clean = sanitizeAccountView(view)
      if (clean && clean.account.login === login) providers[providerId][login] = clean
    }
  }
  return { version: CACHE_VERSION, providers }
}

export function persistAllCache(dataDir, cache) {
  if (!dataDir) return false
  try {
    writeJsonAtomic(path.join(dataDir, CACHE_FILE), cache)
    return true
  } catch {
    return false
  }
}
