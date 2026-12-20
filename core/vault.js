/**
 * Unified multi-account vault for `llm-pi-ai/<providerId>` OAuth grants.
 *
 * Strictly enforces DSH's two-segment credential key grammar `<scope>/<id>`
 * where both segments match `^[a-z][a-z0-9-]*$`:
 *   - Active route record (read by pi-ai): `llm-pi-ai/<providerId>`
 *   - Active mirror: `dsh-pi-ai-connector/active-<providerSlug>`
 *   - Account archive: `dsh-pi-ai-connector/acct-<providerSlug>-<loginSlug>`
 *
 * VAULT_OWNER 保留旧包名：这是已存账号的凭据 key 命名空间，改名会导致
 * 既有归档全部读不到。它只是内部 key 前缀，不对外显示。
 */

export const VAULT_OWNER = 'dsh-pi-ai-connector'
export const PI_AI_SCOPE = 'llm-pi-ai'
const VALID_ID = /^[a-z][a-z0-9-]*$/

function credentialsOf(ctx) {
  const credentials = ctx.get?.('credentials')
  if (!credentials) throw new Error('当前环境没有凭据服务（credentials），无法操作账号库')
  return credentials
}

export function slugifySegment(value, fallback = 'unknown') {
  const raw = typeof value === 'string' ? value.trim().toLowerCase() : ''
  const slug = raw.replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48)
  return slug || fallback
}

export function piAiRecordKey(providerId) {
  return `${PI_AI_SCOPE}/${providerId}`
}

export function activeMirrorKey(providerSlug) {
  return `${VAULT_OWNER}/active-${slugifySegment(providerSlug, 'provider')}`
}

export function archiveRecordKey(providerSlug, login) {
  return `${VAULT_OWNER}/acct-${slugifySegment(providerSlug, 'provider')}-${slugifySegment(login, 'unknown')}`
}

export function archivePrefix(providerSlug) {
  return `${VAULT_OWNER}/acct-${slugifySegment(providerSlug, 'provider')}-`
}

export function isUsableOAuthGrant(record) {
  const payload = record?.kind === 'grant' ? record.payload : undefined
  return Boolean(
    payload
    && payload.type === 'oauth'
    && typeof payload.refresh === 'string' && payload.refresh.length > 0
    && typeof payload.access === 'string' && payload.access.length > 0,
  )
}

/** API Key 凭据：DSH 的 credentials-local 把 api-key 存为 {kind:'api-key', key} 顶层记录。 */
export function isUsableApiKeyGrant(record) {
  return Boolean(record && record.kind === 'api-key' && typeof record.key === 'string' && record.key.length > 0)
}

export function isUsableGrant(record) {
  return isUsableOAuthGrant(record) || isUsableApiKeyGrant(record)
}

/** 内存中的 grant → DSH 凭据记录形状（api-key 走顶层 key，oauth 走 grant payload）。 */
function toActiveRecord(grant) {
  if (grant && grant.type === 'api_key' && typeof grant.key === 'string' && grant.key.length > 0) {
    return { kind: 'api-key', key: grant.key }
  }
  return { kind: 'grant', payload: grant }
}

function grantIdentity(grant) {
  if (!grant) return null
  // 裸 grant（type:'api_key'）与 DSH 原生记录（kind:'api-key'）都按 key 识别。
  if (grant.type === 'api_key' || grant.kind === 'api-key') return typeof grant.key === 'string' ? `key:${grant.key}` : null
  return typeof grant.refresh === 'string' ? grant.refresh : null
}

export function accessRemainingMs(record) {
  const payload = record?.kind === 'grant' ? record.payload : undefined
  if (!payload || payload.type !== 'oauth' || typeof payload.expires !== 'number') return 0
  return payload.expires - Date.now()
}

export function grantSummary(record) {
  if (isUsableApiKeyGrant(record)) {
    return { hasKey: true, keyPrefix: record.key.slice(0, 4) + '…' }
  }
  const payload = record?.kind === 'grant' ? record.payload : undefined
  if (!payload || payload.type !== 'oauth') return null
  return {
    hasRefresh: typeof payload.refresh === 'string' && payload.refresh.length > 0,
    hasAccess: typeof payload.access === 'string' && payload.access.length > 0,
    expiresAt: typeof payload.expires === 'number' ? payload.expires : null,
    enterpriseUrl: typeof payload.enterpriseUrl === 'string' ? payload.enterpriseUrl : null,
    accountId: typeof payload.accountId === 'string' ? payload.accountId : null,
    modelCount: Array.isArray(payload.availableModelIds) ? payload.availableModelIds.length : null,
    modelIds: Array.isArray(payload.availableModelIds) && payload.availableModelIds.every(id => typeof id === 'string')
      ? payload.availableModelIds
      : null,
  }
}

export function createProviderVault(providerId, providerSlug = providerId) {
  const recordKey = piAiRecordKey(providerId)
  const mirrorKey = activeMirrorKey(providerSlug)
  const prefix = archivePrefix(providerSlug)

  const readActiveRecord = async ctx => {
    const credentials = ctx.get?.('credentials')
    if (!credentials?.readRecord) return undefined
    return credentials.readRecord(recordKey)
  }

  const commitActiveGrant = async (ctx, grant) => {
    const credentials = credentialsOf(ctx)
    const previous = await credentials.readRecord(recordKey)
    if (previous && previous.kind === 'grant' && previous.payload && previous.payload.type !== 'oauth' && previous.payload.type !== 'api_key') {
      throw new Error(`凭据记录 ${recordKey} 已存在且不是受支持的凭据类型，已拒绝覆盖`)
    }
    await credentials.modifyRecord(recordKey, () => toActiveRecord(grant))
  }

  /** 写入 DSH 原生 api-key 记录 {kind:'api-key', key}，让 llm-pi-ai 直接读取。 */
  const commitActiveApiKey = async (ctx, key) => {
    if (typeof key !== 'string' || key.length === 0) throw new Error('API Key 不能为空')
    const credentials = credentialsOf(ctx)
    await credentials.modifyRecord(recordKey, () => ({ kind: 'api-key', key }))
  }

  const deleteActiveRecord = async ctx => {
    const credentials = ctx.get?.('credentials')
    if (!credentials?.deleteRecord) return false
    await credentials.deleteRecord(recordKey)
    return true
  }

  const syncActiveMirror = async ctx => {
    const credentials = credentialsOf(ctx)
    const current = await credentials.readRecord(recordKey)
    if (current) {
      const mirrored = current.kind === 'api-key'
        ? { kind: 'api-key', key: current.key }
        : { kind: 'grant', payload: current.payload }
      await credentials.modifyRecord(mirrorKey, () => mirrored)
    } else if (typeof credentials.deleteRecord === 'function') {
      await credentials.deleteRecord(mirrorKey)
    } else {
      await credentials.modifyRecord(mirrorKey, () => undefined)
    }
    return current?.payload ?? undefined
  }

  const archiveAccount = async (ctx, { grant, login, plan, planRaw, org, endpoint, modelCount, catalogIds, catalogCount, archivedAt, lastUsedAt }) => {
    const credentials = credentialsOf(ctx)
    if (typeof login !== 'string' || login.trim() === '') throw new Error('账号归档需要有效的登录名')
    const normalizedLogin = login.trim()
    const key = archiveRecordKey(providerSlug, normalizedLogin)
    const enabled = Array.isArray(grant?.availableModelIds) ? grant.availableModelIds : null
    const cleanCatalog = Array.isArray(catalogIds)
      ? [...new Set(catalogIds.filter(id => typeof id === 'string' && id.length > 0))]
      : null
    const meta = {
      providerId,
      login: normalizedLogin,
      plan: plan ?? null,
      planRaw: planRaw ?? null,
      org: org ?? null,
      endpoint: endpoint ?? null,
      archivedAt: Number.isFinite(archivedAt) ? archivedAt : Date.now(),
      lastUsedAt: Number.isFinite(lastUsedAt) ? lastUsedAt : Date.now(),
      modelCount: enabled ? enabled.length : (Number.isFinite(modelCount) ? modelCount : null),
    }
    if (cleanCatalog) meta.catalogIds = cleanCatalog
    else if (Number.isFinite(catalogCount)) meta.catalogCount = catalogCount
    await credentials.modifyRecord(key, () => ({ kind: 'grant', payload: { grant, meta } }))
    return key
  }

  const readAccountRecord = async (ctx, login) => {
    const credentials = credentialsOf(ctx)
    const stored = await credentials.readRecord(archiveRecordKey(providerSlug, login))
    if (stored?.kind !== 'grant') return undefined
    const payload = stored.payload
    // slug 前缀可能互为前缀（openai / openai-codex），必须按归档 meta 的
    // providerId 精确校验归属，否则 openai 会把 openai-codex 的归档误认。
    const ownerId = payload?.meta?.providerId
    if (typeof ownerId === 'string' && ownerId !== providerId) return undefined
    const grantType = payload?.grant?.type
    if (!payload || typeof payload !== 'object' || (grantType !== 'oauth' && grantType !== 'api_key')) return undefined
    const meta = payload.meta && typeof payload.meta === 'object' ? payload.meta : {}
    return {
      grant: payload.grant,
      meta: { ...meta, login: typeof meta.login === 'string' && meta.login ? meta.login : login },
    }
  }

  const deleteAccount = async (ctx, login) => {
    const credentials = credentialsOf(ctx)
    const key = archiveRecordKey(providerSlug, login)
    const stored = await credentials.readRecord(key)
    if (!stored) return false
    await credentials.deleteRecord(key)
    return true
  }

  const activateAccount = async (ctx, login, grantOverride) => {
    const credentials = credentialsOf(ctx)
    const record = await readAccountRecord(ctx, login)
    if (!record) throw new Error(`账号库中没有 ${login} 的存档`)
    const grant = grantOverride ?? record.grant
    await credentials.modifyRecord(recordKey, () => toActiveRecord(grant))
    return { grant, meta: record.meta }
  }

  const listAccounts = async (ctx, { activeRefresh = null, activeIdentity = null } = {}) => {
    const credentials = credentialsOf(ctx)
    if (typeof credentials.listRecords !== 'function') return []
    const entries = await credentials.listRecords()
    const accounts = []
    for (const entry of entries) {
      const key = String(entry?.key ?? '')
      if (!key.startsWith(prefix)) continue
      const id = key.slice(VAULT_OWNER.length + 1)
      if (!VALID_ID.test(id)) continue
      let stored
      try { stored = await credentials.readRecord(key) } catch { continue }
      if (stored?.kind !== 'grant') continue
      const payload = stored.payload
      const grant = payload?.grant
      // 前缀匹配会扫到更长的兄弟 slug（acct-openai- 命中 acct-openai-codex-*），
      // 归档 meta.providerId 是唯一可靠的归属标记。
      const ownerId = payload?.meta?.providerId
      if (typeof ownerId === 'string' && ownerId !== providerId) continue
      const grantType = grant?.type
      if (!grant || (grantType !== 'oauth' && grantType !== 'api_key')) continue
      const meta = payload?.meta && typeof payload.meta === 'object' ? payload.meta : {}
      const login = typeof meta.login === 'string' && meta.login ? meta.login : key.slice(prefix.length)
      const enabledCount = Array.isArray(grant.availableModelIds) ? grant.availableModelIds.length : null
      const catalogCount = Array.isArray(meta.catalogIds) ? meta.catalogIds.length : (Number.isFinite(meta.catalogCount) ? meta.catalogCount : null)
      accounts.push({
        login,
        kind: entry.kind,
        plan: meta.plan ?? null,
        planRaw: meta.planRaw ?? null,
        org: meta.org ?? null,
        endpoint: meta.endpoint ?? null,
        modelCount: enabledCount ?? (Number.isFinite(meta.modelCount) ? meta.modelCount : null),
        catalogCount,
        modelIds: Array.isArray(grant.availableModelIds) ? [...grant.availableModelIds] : null,
        expiresAt: Number.isFinite(grant.expires) ? grant.expires : null,
        archivedAt: Number.isFinite(meta.archivedAt) ? meta.archivedAt : null,
        lastUsedAt: Number.isFinite(meta.lastUsedAt) ? meta.lastUsedAt : (Number.isFinite(meta.archivedAt) ? meta.archivedAt : null),
        active: Boolean(activeIdentity
          ? grantIdentity(grant) === activeIdentity
          : (activeRefresh && typeof grant.refresh === 'string' && grant.refresh === activeRefresh)),
      })
    }
    accounts.sort((a, b) => Number(b.active) - Number(a.active) || (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0))
    return accounts
  }

  const findAccountLoginByRefresh = async (ctx, refresh) => {
    if (typeof refresh !== 'string' || !refresh) return null
    const accounts = await listAccounts(ctx, { activeRefresh: refresh })
    return accounts.find(a => a.active)?.login ?? null
  }

  const findDuplicateRefreshLogin = async (ctx, login, refresh) => {
    if (typeof refresh !== 'string' || !refresh) return null
    const accounts = await listAccounts(ctx, { activeRefresh: refresh })
    const target = typeof login === 'string' ? login.trim().toLowerCase() : ''
    const dup = accounts.find(a => a.active && a.login.trim().toLowerCase() !== target)
    return dup?.login ?? null
  }

  const findDuplicateIdentityLogin = async (ctx, login, identity) => {
    if (!identity) return null
    const accounts = await listAccounts(ctx, { activeIdentity: identity })
    const target = typeof login === 'string' ? login.trim().toLowerCase() : ''
    const dup = accounts.find(a => a.active && a.login.trim().toLowerCase() !== target)
    return dup?.login ?? null
  }

  return {
    recordKey,
    mirrorKey,
    readActiveRecord,
    commitActiveGrant,
    deleteActiveRecord,
    syncActiveMirror,
    archiveAccount,
    readAccountRecord,
    deleteAccount,
    activateAccount,
    listAccounts,
    findAccountLoginByRefresh,
    findDuplicateRefreshLogin,
    findDuplicateIdentityLogin,
    grantIdentityOf: grantIdentity,
  }
}
