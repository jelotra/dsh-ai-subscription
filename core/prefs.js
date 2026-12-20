import path from 'node:path'
import { readJsonFile, writeJsonAtomic } from './fsutil.js'

export const PREFS_FILE = 'preferences.json'
export const PREFS_VERSION = 1
export const DEFAULT_REASONING_EFFORT = 'medium'
export const VALID_REASONING_EFFORTS = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']
const VALID_REASONING_SET = new Set(VALID_REASONING_EFFORTS)
const MAX_DISABLED_MODELS = 1000
const MAX_MODEL_ID_LENGTH = 200

export function normalizeDisabledModels(value) {
  if (!Array.isArray(value)) return []
  const out = []
  const seen = new Set()
  for (const entry of value) {
    if (typeof entry !== 'string') continue
    const id = entry.trim()
    if (!id || id.length > MAX_MODEL_ID_LENGTH || /\s/.test(id) || seen.has(id)) continue
    seen.add(id)
    out.push(id)
    if (out.length >= MAX_DISABLED_MODELS) break
  }
  return out
}

export function normalizeDefaultModelId(value) {
  if (typeof value !== 'string') return null
  const id = value.trim()
  if (!id || id.length > MAX_MODEL_ID_LENGTH || /\s/.test(id)) return null
  return id
}

export function normalizeReasoningEffort(value) {
  if (typeof value !== 'string') return null
  const effort = value.trim().toLowerCase()
  return VALID_REASONING_SET.has(effort) ? effort : null
}

function normalizeProviderPrefs(raw) {
  const out = {
    disabledModels: normalizeDisabledModels(raw?.disabledModels),
    // 账号级停用标记：停用仅是偏好记录，凭据与归档全部保留（与 Provider 级
    // disabled 的语义分层：Provider 停用撤整个路由，账号停用只关停单个账号）。
    disabledAccounts: normalizeDisabledModels(raw?.disabledAccounts),
  }
  if (raw?.disabled === true) out.disabled = true
  const defaultModelId = normalizeDefaultModelId(raw?.defaultModelId)
  if (defaultModelId) out.defaultModelId = defaultModelId
  const defaultReasoningEffort = normalizeReasoningEffort(raw?.defaultReasoningEffort)
  if (defaultReasoningEffort) out.defaultReasoningEffort = defaultReasoningEffort
  return out
}

export function loadAllPreferences(dataDir) {
  const empty = { version: PREFS_VERSION, providers: {} }
  if (!dataDir) return empty
  const raw = readJsonFile(path.join(dataDir, PREFS_FILE), null)
  if (!raw || typeof raw !== 'object' || typeof raw.providers !== 'object' || !raw.providers) return empty
  const providers = {}
  for (const [providerId, entry] of Object.entries(raw.providers)) {
    if (typeof providerId === 'string' && providerId) {
      providers[providerId] = normalizeProviderPrefs(entry)
    }
  }
  return { version: PREFS_VERSION, providers }
}

export function getProviderPreferences(allPrefs, providerId) {
  return allPrefs?.providers?.[providerId] ?? { disabledModels: [], disabledAccounts: [] }
}

export function saveProviderPreferences(dataDir, allPrefs, providerId, prefs) {
  if (!dataDir) throw new Error('无法定位插件数据目录，模型偏好未保存')
  const next = {
    version: PREFS_VERSION,
    providers: {
      ...(allPrefs?.providers ?? {}),
      [providerId]: normalizeProviderPrefs(prefs),
    },
  }
  writeJsonAtomic(path.join(dataDir, PREFS_FILE), next)
  return next
}

export function selectEnabledModelIds(catalogIds, disabledModels) {
  if (!Array.isArray(catalogIds)) return []
  const ids = [...new Set(catalogIds.filter(id => typeof id === 'string' && id.length > 0))]
  if (ids.length === 0) return []
  const disabled = new Set(normalizeDisabledModels(disabledModels))
  const enabled = ids.filter(id => !disabled.has(id))
  return enabled.length > 0 ? enabled : ids
}
