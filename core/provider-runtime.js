import {
  DEFAULT_REASONING_EFFORT,
  getProviderPreferences,
  normalizeDefaultModelId,
  normalizeReasoningEffort,
  saveProviderPreferences,
  selectEnabledModelIds,
} from './prefs.js'
import { persistAllCache, sanitizeAccount, sanitizeAccountView } from './cache.js'
import {
  accessRemainingMs,
  createProviderVault,
  grantSummary,
  isUsableOAuthGrant,
} from './vault.js'

const EXPIRY_MARGIN_MS = 5 * 60_000

export class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export function sanitizeMessage(error) {
  const raw = typeof error === 'string' ? error : (error?.message ?? String(error ?? '未知错误'))
  return raw
    .replace(/(gh[opu]_[A-Za-z0-9_]{6,}|Bearer\s+\S+|tid=[A-Za-z0-9._-]+|eyJ[A-Za-z0-9._-]{10,}|rft_[A-Za-z0-9._-]{6,})/gi, '[REDACTED]')
    .slice(0, 400)
}

function emitModelsUpdated(ctx, providerId) {
  try {
    if (typeof ctx.emit === 'function') ctx.emit('llm/models-updated', providerId)
  } catch {
    // purely advisory
  }
}

export function createProviderRuntime({ ctx, adapter, dataDir, sharedState }) {
  const providerId = adapter.id
  const vault = createProviderVault(providerId, adapter.slug ?? providerId)

  let routeRegistration = null
  let registeredReasoning = null
  let registeredModelKey = null
  let login = null
  let cachedAccount = null
  let cachedModels = null
  let cachedModelFacts = null
  let lastVerify = null
  let disposed = false
  let switchEpoch = 0
  let pendingFollowUpTimer = null
  let mutationChain = Promise.resolve()
  let backgroundRefresh = null
  let backgroundRefreshKey = null

  const state = { record: null, lastError: null }

  const getPrefs = () => getProviderPreferences(sharedState.allPrefs, providerId)
  const setPrefs = nextPrefs => {
    saveProviderPreferences(dataDir, sharedState.allPrefs, providerId, nextPrefs)
    sharedState.allPrefs = {
      ...sharedState.allPrefs,
      providers: { ...(sharedState.allPrefs.providers ?? {}), [providerId]: nextPrefs },
    }
  }
  const getAccountCacheMap = () => {
    if (!sharedState.allCache.providers[providerId]) sharedState.allCache.providers[providerId] = {}
    return sharedState.allCache.providers[providerId]
  }

  const loginIsBusy = () => Boolean(login && (login.phase === 'awaiting-approval' || login.phase === 'exchanging'))

  const effectiveReasoningEffort = () =>
    normalizeReasoningEffort(getPrefs().defaultReasoningEffort) ?? DEFAULT_REASONING_EFFORT

  const refreshRecord = async () => {
    state.record = await vault.readActiveRecord(ctx).catch(error => {
      ctx.logger?.warn?.(`dsh-pi-ai-connector[${providerId}]: 读取凭据失败`, sanitizeMessage(error))
      return state.record
    })
    return state.record
  }

  const syncAgentDefaultModel = async ({ modelId, reasoningEffort } = {}) => {
    try {
      const adm = typeof ctx.get === 'function' ? ctx.get('agentDefaultModel') : null
      if (!adm || typeof adm.saveSelection !== 'function') return
      const current = typeof adm.currentSelection === 'function' ? adm.currentSelection() : null
      const nextModel = modelId ?? (current?.provider === providerId ? current.model : null)
      if (!nextModel) return
      const nextEffort = reasoningEffort ?? effectiveReasoningEffort()
      if (current?.provider === providerId && current.model === nextModel && current.reasoningEffort === nextEffort) return
      await adm.saveSelection({ provider: providerId, model: nextModel, reasoningEffort: nextEffort })
    } catch (error) {
      ctx.logger?.warn?.(`dsh-pi-ai-connector[${providerId}]: 同步默认模型失败`, sanitizeMessage(error))
    }
  }

  const withdrawRoute = () => {
    if (routeRegistration === null) return
    const dispose = routeRegistration
    routeRegistration = null
    registeredReasoning = null
    registeredModelKey = null
    try { dispose() } catch {}
  }

  const enabledRouteModelIds = () => {
    const grantIds = Array.isArray(state.record?.payload?.availableModelIds)
      ? state.record.payload.availableModelIds.filter(id => typeof id === 'string' && id.length > 0)
      : []
    const baseIds = grantIds.length > 0
      ? grantIds
      : (Array.isArray(cachedModels?.ids) ? cachedModels.ids.filter(id => typeof id === 'string' && id.length > 0) : [])
    return baseIds.length > 0 ? selectEnabledModelIds(baseIds, getPrefs().disabledModels) : []
  }

  const pickPreferredRouteModelId = () => {
    const enabled = enabledRouteModelIds()
    if (enabled.length === 0) return null
    const diyDefault = normalizeDefaultModelId(getPrefs().defaultModelId)
    if (diyDefault && enabled.includes(diyDefault)) return diyDefault
    if (cachedModelFacts && typeof cachedModelFacts === 'object') {
      const catalogDefault = enabled.find(id => cachedModelFacts[id]?.isDefault)
      if (catalogDefault) return catalogDefault
    }
    return enabled[0]
  }

  const ensureRouteRegistration = () => {
    if (disposed) return
    const registry = ctx.piAiProviders
    if (!registry || typeof registry.register !== 'function') return
    if (isUsableOAuthGrant(state.record)) {
      const reasoning = effectiveReasoningEffort()
      const targetIds = enabledRouteModelIds()
      if (targetIds.length === 0 && Array.isArray(cachedModels?.ids) && cachedModels.ids.length === 0 && !cachedModels.error) {
        if (routeRegistration !== null) {
          withdrawRoute()
          emitModelsUpdated(ctx, providerId)
          ctx.logger?.info?.(`dsh-pi-ai-connector[${providerId}]: 当前账号无可用模型，已撤回路由`)
        }
        return
      }
      const targetKey = targetIds.join('\n')
      if (routeRegistration !== null && registeredReasoning === reasoning && registeredModelKey === targetKey) return
      if (routeRegistration !== null) withdrawRoute()
      let candidateIds = [...targetIds]
      while (true) {
        const profile = candidateIds.length > 0
          ? { displayName: adapter.displayName, reasoning, models: candidateIds.map(id => ({ id })) }
          : { displayName: adapter.displayName, reasoning }
        try {
          routeRegistration = registry.register(providerId, profile)
          registeredReasoning = reasoning
          registeredModelKey = targetKey
          emitModelsUpdated(ctx, providerId)
          void syncAgentDefaultModel({ reasoningEffort: reasoning })
          return
        } catch (error) {
          const msg = String(error?.message ?? error ?? '')
          const match = /cannot serve model "([^"]+)"/.exec(msg) || /model "([^"]+)"/.exec(msg)
          const badId = match?.[1]
          if (badId && candidateIds.includes(badId)) {
            candidateIds = candidateIds.filter(id => id !== badId)
            continue
          }
          routeRegistration = null
          registeredReasoning = null
          registeredModelKey = null
          ctx.logger?.warn?.(`dsh-pi-ai-connector[${providerId}]: 注册路由失败`, sanitizeMessage(error))
          return
        }
      }
    } else if (routeRegistration !== null) {
      withdrawRoute()
      emitModelsUpdated(ctx, providerId)
    }
  }

  const cacheAccountFromMeta = meta => {
    if (!meta?.login) return null
    return {
      login: meta.login,
      plan: meta.planRaw ?? null,
      planName: meta.plan ?? null,
      org: meta.org ?? null,
      endpoint: meta.endpoint ?? null,
      meters: [],
      resetAt: null,
      fetchedAt: null,
      fromArchive: true,
    }
  }

  const persistActiveView = () => {
    if (!cachedAccount?.login) return
    const view = sanitizeAccountView({
      account: cachedAccount,
      models: cachedModels,
      modelFacts: cachedModelFacts,
      lastVerify,
      updatedAt: Date.now(),
    })
    if (!view) return
    getAccountCacheMap()[cachedAccount.login] = view
    persistAllCache(dataDir, sharedState.allCache)
  }

  const restoreCachedView = (loginName, fallbackMeta) => {
    const stored = getAccountCacheMap()[loginName]
    if (stored?.account?.login === loginName) {
      cachedAccount = { ...stored.account, login: loginName }
      cachedModels = stored.models ? { ...stored.models, ids: [...stored.models.ids] } : null
      cachedModelFacts = stored.modelFacts ? { ...stored.modelFacts } : null
      lastVerify = stored.lastVerify ?? null
      return true
    }
    cachedAccount = cacheAccountFromMeta(fallbackMeta)
    cachedModels = Array.isArray(fallbackMeta?.catalogIds)
      ? { ids: [...fallbackMeta.catalogIds], fetchedAt: null, error: null }
      : null
    cachedModelFacts = null
    lastVerify = null
    return false
  }

  const forgetCachedView = loginName => {
    const map = getAccountCacheMap()
    if (!loginName || !Object.prototype.hasOwnProperty.call(map, loginName)) return
    delete map[loginName]
    persistAllCache(dataDir, sharedState.allCache)
  }

  const syncActiveArchive = async ({ grant = state.record?.payload, account = cachedAccount, catalogIds, touch = false } = {}) => {
    if (!account?.login || !isUsableOAuthGrant({ kind: 'grant', payload: grant })) return null
    try {
      const previous = await vault.readAccountRecord(ctx, account.login).catch(() => null)
      const prevMeta = previous?.meta ?? {}
      const effectiveCatalog = Array.isArray(catalogIds)
        ? catalogIds
        : (Array.isArray(prevMeta.catalogIds) ? prevMeta.catalogIds : (Array.isArray(cachedModels?.ids) ? cachedModels.ids : undefined))
      return await vault.archiveAccount(ctx, {
        grant,
        login: account.login,
        plan: account.planName ?? prevMeta.plan ?? null,
        planRaw: account.plan ?? prevMeta.planRaw ?? null,
        org: account.org ?? prevMeta.org ?? null,
        endpoint: account.endpoint ?? prevMeta.endpoint ?? null,
        modelCount: Array.isArray(grant.availableModelIds) ? grant.availableModelIds.length : prevMeta.modelCount,
        catalogIds: effectiveCatalog,
        catalogCount: prevMeta.catalogCount,
        archivedAt: Number.isFinite(prevMeta.archivedAt) ? prevMeta.archivedAt : undefined,
        lastUsedAt: touch ? Date.now() : (Number.isFinite(prevMeta.lastUsedAt) ? prevMeta.lastUsedAt : undefined),
      })
    } catch (error) {
      ctx.logger?.warn?.(`dsh-pi-ai-connector[${providerId}]: 归档同步失败`, sanitizeMessage(error))
      return null
    }
  }

  const backgroundRefreshActive = ({ forceCatalog = false, touch = false } = {}) => {
    const myEpoch = switchEpoch
    const key = `${myEpoch}:${state.record?.payload?.refresh ?? ''}`
    if (backgroundRefresh && backgroundRefreshKey === key) return backgroundRefresh
    let runPromise
    runPromise = (async () => {
      try {
        if (disposed || switchEpoch !== myEpoch) return
        const record = await refreshRecord()
        if (disposed || switchEpoch !== myEpoch || !isUsableOAuthGrant(record)) return
        const payload = record.payload
        const startingRefresh = payload.refresh
        const stillActive = () => !disposed && switchEpoch === myEpoch && state.record?.payload?.refresh === startingRefresh

        if (!cachedAccount || !cachedAccount.fetchedAt) {
          try {
            const quota = await adapter.fetchAccount(payload)
            if (!stillActive()) return
            if (quota?.login) cachedAccount = sanitizeAccount(quota)
          } catch (error) {
            ctx.logger?.warn?.(`dsh-pi-ai-connector[${providerId}]: 背景订阅查询失败`, sanitizeMessage(error))
          }
        }
        let loginName = cachedAccount?.login ?? null
        if (!loginName) {
          loginName = await vault.findAccountLoginByRefresh(ctx, payload.refresh).catch(() => null)
          if (!stillActive()) return
          if (loginName && !cachedAccount) {
            const archived = await vault.readAccountRecord(ctx, loginName).catch(() => null)
            if (archived) cachedAccount = cacheAccountFromMeta(archived.meta)
          }
        }
        if (!stillActive()) return

        if (forceCatalog || !cachedModels || !Array.isArray(cachedModels.ids) || !cachedModelFacts) {
          try {
            const catalog = await adapter.fetchCatalog(payload)
            if (!stillActive()) return
            cachedModels = { ids: catalog.ids, fetchedAt: Date.now(), error: null }
            cachedModelFacts = catalog.facts ?? {}
            ensureRouteRegistration()
          } catch (error) {
            ctx.logger?.warn?.(`dsh-pi-ai-connector[${providerId}]: 背景模型目录补抓失败`, sanitizeMessage(error))
          }
        }
        if (!stillActive()) return
        if (cachedAccount?.login) {
          persistActiveView()
          const current = await refreshRecord()
          if (stillActive() && isUsableOAuthGrant(current)) {
            await syncActiveArchive({
              grant: current.payload,
              account: cachedAccount,
              catalogIds: Array.isArray(cachedModels?.ids) ? cachedModels.ids : undefined,
              touch,
            })
          }
        }
      } finally {
        if (backgroundRefresh === runPromise) {
          backgroundRefresh = null
          backgroundRefreshKey = null
        }
      }
    })()
    backgroundRefresh = runPromise
    backgroundRefreshKey = key
    return runPromise
  }

  const activeAccountForGrant = async payload => {
    if (cachedAccount?.login) return cachedAccount
    const loginName = await vault.findAccountLoginByRefresh(ctx, payload?.refresh).catch(() => null)
    if (!loginName) return null
    const archived = await vault.readAccountRecord(ctx, loginName).catch(() => null)
    if (archived) cachedAccount = cacheAccountFromMeta(archived.meta)
    return cachedAccount
  }

  const finishLogin = (phase, result, error) => {
    if (!login) return
    login.phase = phase
    login.finishedAt = Date.now()
    login.result = result ?? null
    login.error = error ?? null
    if (error) state.lastError = error
  }

  const runLoginChain = async session => {
    const { controller } = session
    try {
      session.phase = 'awaiting-approval'
      const rawGrant = await adapter.completeAuth(session, controller.signal)
      session.phase = 'exchanging'

      let modelIds = []
      let facts = {}
      let catalogError = null
      try {
        const catalog = await adapter.fetchCatalog(rawGrant, controller.signal)
        modelIds = catalog.ids
        facts = catalog.facts ?? {}
      } catch (error) {
        catalogError = sanitizeMessage(error)
        ctx.logger?.warn?.(`dsh-pi-ai-connector[${providerId}]: 登录后获取模型目录失败`, catalogError)
      }

      const enabledModelIds = selectEnabledModelIds(modelIds, getPrefs().disabledModels)
      const grant = {
        ...rawGrant,
        ...(enabledModelIds.length > 0 ? { availableModelIds: enabledModelIds } : {}),
      }
      if (enabledModelIds.length === 0) delete grant.availableModelIds

      switchEpoch++
      if (pendingFollowUpTimer) {
        clearTimeout(pendingFollowUpTimer)
        pendingFollowUpTimer = null
      }

      await vault.commitActiveGrant(ctx, grant)
      await vault.syncActiveMirror(ctx)
      cachedModels = { ids: modelIds, fetchedAt: Date.now(), error: catalogError }
      cachedModelFacts = facts

      let quotaAccount = null
      try {
        quotaAccount = await adapter.fetchAccount(grant, controller.signal)
      } catch (error) {
        ctx.logger?.warn?.(`dsh-pi-ai-connector[${providerId}]: 登录后订阅信息查询失败`, sanitizeMessage(error))
      }

      const fallbackLogin = rawGrant.loginHint ?? null
      if (quotaAccount?.login) {
        cachedAccount = sanitizeAccount(quotaAccount)
        await syncActiveArchive({ grant, account: cachedAccount, catalogIds: modelIds, touch: true })
        persistActiveView()
      } else if (fallbackLogin) {
        cachedAccount = sanitizeAccount({ login: fallbackLogin, meters: [] })
        await syncActiveArchive({ grant, account: cachedAccount, catalogIds: modelIds, touch: true })
        persistActiveView()
      } else {
        cachedAccount = null
      }

      await refreshRecord()
      ensureRouteRegistration()
      emitModelsUpdated(ctx, providerId)
      if ((catalogError || !quotaAccount) && !disposed) {
        const timer = setTimeout(() => { if (!disposed) void backgroundRefreshActive().catch(() => {}) }, 2500)
        timer.unref?.()
      }
      finishLogin('done', { modelCount: modelIds.length, catalogError })
    } catch (error) {
      const message = sanitizeMessage(error)
      if (controller.signal.aborted || /cancelled/i.test(message)) {
        finishLogin('cancelled', null, null)
      } else {
        ctx.logger?.warn?.(`dsh-pi-ai-connector[${providerId}]: 登录流程失败`, message)
        finishLogin('failed', null, message)
      }
    }
  }

  const startLogin = body => {
    if (loginIsBusy()) {
      throw new HttpError(409, '已有一个登录流程正在进行；请先取消或在浏览器完成授权')
    }
    const controller = new AbortController()
    const session = {
      controller,
      authData: null,
      userCode: null,
      verificationUri: null,
      enterpriseDomain: null,
      phase: 'exchanging',
      startedAt: Date.now(),
      finishedAt: null,
      error: null,
      result: null,
    }
    login = session
    Promise.resolve()
      .then(() => adapter.startAuth(body, controller.signal))
      .then(started => {
        session.authData = started.authData ?? started
        session.userCode = started.userCode ?? null
        session.verificationUri = started.verificationUri ?? null
        session.enterpriseDomain = started.enterpriseDomain ?? null
        session.phase = 'awaiting-approval'
        void runLoginChain(session)
      })
      .catch(error => {
        finishLogin('failed', null, sanitizeMessage(error))
      })
    return { started: true, phase: session.phase, startedAt: session.startedAt }
  }

  const cancelLogin = () => {
    if (!loginIsBusy()) return { cancelled: false }
    login.controller.abort()
    finishLogin('cancelled', null, null)
    return { cancelled: true }
  }

  const doLogout = async () => {
    switchEpoch++
    if (pendingFollowUpTimer) {
      clearTimeout(pendingFollowUpTimer)
      pendingFollowUpTimer = null
    }
    if (loginIsBusy()) {
      login.controller.abort()
      finishLogin('cancelled', null, null)
    }
    persistActiveView()
    await vault.deleteActiveRecord(ctx)
    await vault.syncActiveMirror(ctx)
    state.record = null
    state.lastError = null
    cachedAccount = null
    cachedModels = null
    cachedModelFacts = null
    lastVerify = null
    ensureRouteRegistration()
    emitModelsUpdated(ctx, providerId)
    return { loggedOut: true }
  }

  const activateArchivedAccount = async (loginName, { activateProvider = false } = {}) => {
    const archived = await vault.readAccountRecord(ctx, loginName)
    if (!archived) throw new HttpError(404, `账号库中没有 ${loginName} 的存档`)
    let grant = archived.grant
    const duplicateLogin = await vault.findDuplicateRefreshLogin(ctx, loginName, grant?.refresh).catch(() => null)
    if (duplicateLogin) {
      throw new HttpError(409, `@${loginName} 的归档凭据与 @${duplicateLogin} 相同，无法切换。请先移除 @${loginName} 后再重新登录授权。`)
    }
    const myEpoch = ++switchEpoch
    if (pendingFollowUpTimer) {
      clearTimeout(pendingFollowUpTimer)
      pendingFollowUpTimer = null
    }
    const catalogIds = Array.isArray(archived.meta?.catalogIds) ? archived.meta.catalogIds : null
    const candidates = catalogIds ?? (Array.isArray(grant.availableModelIds) && grant.availableModelIds.length > 0 ? grant.availableModelIds : null)
    if (candidates && candidates.length > 0) {
      const enabled = selectEnabledModelIds(candidates, getPrefs().disabledModels)
      const previous = Array.isArray(grant.availableModelIds) ? grant.availableModelIds : null
      const same = previous && previous.length === enabled.length && previous.every((c, i) => c === enabled[i])
      if (!same) grant = { ...grant, availableModelIds: enabled }
    }
    persistActiveView()
    await vault.activateAccount(ctx, loginName, grant)
    state.record = { kind: 'grant', payload: grant }
    state.lastError = null
    restoreCachedView(loginName, archived.meta)
    if (cachedAccount && !cachedAccount.endpoint && archived.meta?.endpoint) cachedAccount = { ...cachedAccount, endpoint: archived.meta.endpoint }
    ensureRouteRegistration()
    if (activateProvider) {
      const preferredModel = pickPreferredRouteModelId()
      if (preferredModel) void syncAgentDefaultModel({ modelId: preferredModel, reasoningEffort: effectiveReasoningEffort() })
    }
    pendingFollowUpTimer = setTimeout(() => {
      pendingFollowUpTimer = null
      if (disposed || switchEpoch !== myEpoch) return
      void (async () => {
        try { await vault.syncActiveMirror(ctx) } catch {}
        if (disposed || switchEpoch !== myEpoch) return
        try { await doRefresh({ skipArchive: true }) } catch {}
        if (disposed || switchEpoch !== myEpoch) return
        try { await backgroundRefreshActive({ forceCatalog: true, touch: true }) } catch {}
      })()
    }, 0)
    pendingFollowUpTimer.unref?.()
    return { login: loginName, grant }
  }

  const doAccountSwitch = async body => {
    const loginName = typeof body?.login === 'string' ? body.login.trim() : ''
    if (!loginName || /[\s/]/.test(loginName)) throw new HttpError(400, '账号参数无效')
    if (loginIsBusy()) throw new HttpError(409, '登录流程进行中，请先取消再切换账号')
    await activateArchivedAccount(loginName, { activateProvider: body?.activateProvider === true })
    return { switchedTo: loginName }
  }

  const doAccountRemove = async body => {
    const loginName = typeof body?.login === 'string' ? body.login.trim() : ''
    if (!loginName || /[\s/]/.test(loginName)) throw new HttpError(400, '账号参数无效')
    if (loginIsBusy()) throw new HttpError(409, '登录流程进行中，请先完成或取消后再删除账号')
    const current = await refreshRecord()
    const activeRefresh = isUsableOAuthGrant(current) ? current.payload.refresh : null
    const accounts = await vault.listAccounts(ctx, { activeRefresh })
    const target = accounts.find(a => a.login === loginName)
    if (!target) throw new HttpError(404, '账号库中没有该账号的存档')
    const wasActive = target.active
    if (wasActive) persistActiveView()
    const removed = await vault.deleteAccount(ctx, loginName)
    if (!removed) throw new HttpError(404, '账号库中没有该账号的存档')
    forgetCachedView(loginName)
    let switchedTo = null
    if (wasActive) {
      switchEpoch++
      if (pendingFollowUpTimer) {
        clearTimeout(pendingFollowUpTimer)
        pendingFollowUpTimer = null
      }
      await vault.deleteActiveRecord(ctx)
      await vault.syncActiveMirror(ctx)
      state.record = null
      cachedAccount = null
      cachedModels = null
      cachedModelFacts = null
      lastVerify = null
      ensureRouteRegistration()
      emitModelsUpdated(ctx, providerId)
      const remaining = await vault.listAccounts(ctx)
      const next = remaining[0]
      if (next) {
        await activateArchivedAccount(next.login)
        switchedTo = next.login
      }
    }
    return { removed: loginName, switchedTo, deactivated: wasActive }
  }

  const reexchangeAccess = async (signal, { withModels = true } = {}) => {
    const record = await refreshRecord()
    if (!isUsableOAuthGrant(record)) throw new HttpError(409, `尚未登录 ${adapter.displayName}`)
    const payload = record.payload
    const nextRawGrant = await adapter.reexchangeGrant(payload, signal)
    let modelIds = Array.isArray(payload.availableModelIds) ? payload.availableModelIds : []
    let freshCatalogIds = null
    if (withModels) {
      try {
        const catalog = await adapter.fetchCatalog(nextRawGrant, signal)
        if (Array.isArray(catalog.ids)) {
          freshCatalogIds = catalog.ids
          cachedModels = { ids: catalog.ids, fetchedAt: Date.now(), error: null }
          cachedModelFacts = catalog.facts ?? {}
        }
      } catch (error) {
        ctx.logger?.warn?.(`dsh-pi-ai-connector[${providerId}]: 模型目录刷新失败`, sanitizeMessage(error))
      }
    }
    const enabled = freshCatalogIds !== null
      ? selectEnabledModelIds(freshCatalogIds, getPrefs().disabledModels)
      : modelIds
    const grant = {
      ...nextRawGrant,
      ...(enabled.length > 0 ? { availableModelIds: enabled } : {}),
    }
    if (enabled.length === 0) delete grant.availableModelIds
    await vault.commitActiveGrant(ctx, grant)
    await vault.syncActiveMirror(ctx)
    await refreshRecord()
    ensureRouteRegistration()
    emitModelsUpdated(ctx, providerId)
    const owner = await activeAccountForGrant(payload)
    if (owner?.login) {
      await syncActiveArchive({ grant, account: owner, catalogIds: freshCatalogIds ?? (Array.isArray(cachedModels?.ids) ? cachedModels.ids : undefined) })
      persistActiveView()
    }
    return grant
  }

  const doRefresh = async ({ skipArchive = false } = {}) => {
    const myEpoch = switchEpoch
    let record = await refreshRecord()
    if (disposed || switchEpoch !== myEpoch) return { refreshed: false }
    if (!isUsableOAuthGrant(record)) throw new HttpError(409, `尚未登录 ${adapter.displayName}`)
    const remaining = accessRemainingMs(record)
    let refreshed = false
    if (remaining <= EXPIRY_MARGIN_MS) {
      await reexchangeAccess(undefined)
      if (disposed || switchEpoch !== myEpoch) return { refreshed: false }
      refreshed = true
      record = await refreshRecord()
    }
    if (disposed || switchEpoch !== myEpoch || !isUsableOAuthGrant(record)) return { refreshed }
    const refresh = record.payload.refresh
    const stillActive = () => !disposed && switchEpoch === myEpoch && state.record?.payload?.refresh === refresh
    try {
      const quota = await adapter.fetchAccount(record.payload)
      if (!stillActive()) return { refreshed }
      if (quota?.login) cachedAccount = sanitizeAccount(quota)
    } catch (error) {
      ctx.logger?.warn?.(`dsh-pi-ai-connector[${providerId}]: 订阅信息查询失败`, sanitizeMessage(error))
    }
    if (!stillActive()) return { refreshed }
    if (isUsableOAuthGrant(record) && cachedAccount?.login) {
      persistActiveView()
      if (!skipArchive) {
        await syncActiveArchive({ grant: record.payload, account: cachedAccount, catalogIds: Array.isArray(cachedModels?.ids) ? cachedModels.ids : undefined })
      }
    }
    if (!skipArchive && !cachedModels && isUsableOAuthGrant(record)) void backgroundRefreshActive().catch(() => {})
    return { refreshed }
  }

  const doVerify = async () => {
    const record = await refreshRecord()
    if (!isUsableOAuthGrant(record)) {
      lastVerify = { at: Date.now(), ok: false, stage: 'record', error: '尚未登录' }
      return lastVerify
    }
    try {
      const result = await adapter.verify(record.payload)
      if (result.catalog) {
        cachedModels = { ids: result.catalog.ids, fetchedAt: Date.now(), error: null }
        cachedModelFacts = result.catalog.facts ?? {}
        ensureRouteRegistration()
      }
      lastVerify = {
        at: Date.now(),
        ok: true,
        endpoint: result.endpoint ?? cachedAccount?.endpoint ?? null,
        tokenExpiresInSec: result.tokenExpiresInSec ?? null,
        modelCount: Array.isArray(cachedModels?.ids) ? cachedModels.ids.length : null,
        catalogOk: result.catalogOk ?? true,
        catalogError: result.catalogError ?? null,
      }
      const owner = await activeAccountForGrant(record.payload)
      if (owner?.login) {
        await syncActiveArchive({ grant: record.payload, account: owner, catalogIds: Array.isArray(cachedModels?.ids) ? cachedModels.ids : undefined })
        persistActiveView()
      }
      return lastVerify
    } catch (error) {
      lastVerify = { at: Date.now(), ok: false, stage: 'verify', error: sanitizeMessage(error) }
      return lastVerify
    }
  }

  const setModelEnabled = async body => {
    const id = typeof body?.id === 'string' ? body.id.trim() : ''
    if (!id || id.length > 200 || /\s/.test(id)) throw new HttpError(400, '模型参数无效')
    if (typeof body?.enabled !== 'boolean') throw new HttpError(400, 'enabled 必须是布尔值')
    const record = await refreshRecord()
    if (!isUsableOAuthGrant(record)) throw new HttpError(409, `尚未登录 ${adapter.displayName}`)
    const payload = record.payload
    const catalog = new Set([
      ...(Array.isArray(cachedModels?.ids) ? cachedModels.ids : []),
      ...(cachedModelFacts ? Object.keys(cachedModelFacts) : []),
    ])
    if (catalog.size === 0) throw new HttpError(409, '模型目录尚未载入；请先校验连通性')
    const currentlyEnabled = new Set(Array.isArray(payload.availableModelIds) ? payload.availableModelIds : [...catalog])
    if (body.enabled) {
      if (!catalog.has(id)) throw new HttpError(404, '当前模型目录中没有该模型')
      currentlyEnabled.add(id)
    } else {
      if (!currentlyEnabled.has(id)) return { model: id, enabled: false }
      if (currentlyEnabled.size <= 1) throw new HttpError(409, '至少保留一个模型在模型选择器中')
      currentlyEnabled.delete(id)
    }
    const ordered = [...catalog].filter(candidate => currentlyEnabled.has(candidate))
    if (ordered.length === 0) throw new HttpError(409, '至少保留一个模型在模型选择器中')
    const disabled = [...catalog].filter(candidate => !currentlyEnabled.has(candidate))
    const prefs = getPrefs()
    setPrefs({ ...prefs, disabledModels: disabled })
    const nextGrant = { ...payload, availableModelIds: ordered }
    await vault.commitActiveGrant(ctx, nextGrant)
    await vault.syncActiveMirror(ctx)
    await refreshRecord()
    ensureRouteRegistration()
    emitModelsUpdated(ctx, providerId)
    const owner = await activeAccountForGrant(payload)
    if (owner?.login) {
      await syncActiveArchive({ grant: nextGrant, account: owner, catalogIds: [...catalog] })
      persistActiveView()
    }
    return { model: id, enabled: body.enabled, enabledCount: ordered.length }
  }

  const batchToggleModels = async body => {
    const mode = body?.mode === 'keep-default' ? 'keep-default' : (body?.mode === 'enable-all' ? 'enable-all' : null)
    if (!mode) throw new HttpError(400, 'mode 必须是 keep-default 或 enable-all')
    const record = await refreshRecord()
    if (!isUsableOAuthGrant(record)) throw new HttpError(409, `尚未登录 ${adapter.displayName}`)
    const catalog = [
      ...new Set([
        ...(Array.isArray(cachedModels?.ids) ? cachedModels.ids : []),
        ...(cachedModelFacts ? Object.keys(cachedModelFacts) : []),
      ]),
    ]
    if (catalog.length === 0) throw new HttpError(409, '模型目录尚未载入；请先校验连通性')
    let nextDisabled = []
    let keptModelId = null
    const prefs = getPrefs()
    if (mode === 'keep-default') {
      const diyDefault = normalizeDefaultModelId(prefs.defaultModelId)
      keptModelId = (diyDefault && catalog.includes(diyDefault))
        ? diyDefault
        : (catalog.find(id => cachedModelFacts?.[id]?.isDefault) ?? catalog[0])
      nextDisabled = catalog.filter(id => id !== keptModelId)
    }
    setPrefs({ ...prefs, disabledModels: nextDisabled })
    const ordered = selectEnabledModelIds(catalog, nextDisabled)
    const nextGrant = { ...record.payload, availableModelIds: ordered }
    await vault.commitActiveGrant(ctx, nextGrant)
    await vault.syncActiveMirror(ctx)
    await refreshRecord()
    ensureRouteRegistration()
    emitModelsUpdated(ctx, providerId)
    const owner = await activeAccountForGrant(record.payload)
    if (owner?.login) {
      await syncActiveArchive({ grant: nextGrant, account: owner, catalogIds: catalog })
      persistActiveView()
    }
    return { mode, keptModelId, enabledCount: ordered.length }
  }

  const setDefaultModel = async body => {
    const rawId = body?.id
    const id = (rawId === null || rawId === undefined || rawId === '') ? null : normalizeDefaultModelId(rawId)
    if (rawId !== null && rawId !== undefined && rawId !== '' && !id) throw new HttpError(400, '模型参数无效')
    const prefs = getPrefs()
    setPrefs({ ...prefs, defaultModelId: id ?? undefined })
    if (id && isUsableOAuthGrant(state.record)) {
      void syncAgentDefaultModel({ modelId: id, reasoningEffort: effectiveReasoningEffort() })
    }
    return { defaultModelId: id }
  }

  const setDefaultReasoning = async body => {
    const effort = normalizeReasoningEffort(body?.reasoningEffort)
    if (!effort) throw new HttpError(400, '推理档位无效')
    const prefs = getPrefs()
    setPrefs({ ...prefs, defaultReasoningEffort: effort })
    ensureRouteRegistration()
    if (isUsableOAuthGrant(state.record)) await syncAgentDefaultModel({ reasoningEffort: effort })
    return { defaultReasoningEffort: effort }
  }

  const activateProvider = async () => {
    if (!isUsableOAuthGrant(state.record)) throw new HttpError(409, `尚未登录 ${adapter.displayName}`)
    ensureRouteRegistration()
    const preferredModel = pickPreferredRouteModelId()
    if (!preferredModel) throw new HttpError(409, `当前 ${adapter.displayName} 账号无可用模型，无法切换`)
    await syncAgentDefaultModel({ modelId: preferredModel, reasoningEffort: effectiveReasoningEffort() })
    return { provider: providerId, model: preferredModel }
  }

  const buildSnapshot = async () => {
    await mutationChain.catch(() => {})
    const startEpoch = switchEpoch
    try {
      const latest = (await vault.readActiveRecord(ctx)) ?? null
      if (switchEpoch === startEpoch) state.record = latest
    } catch {}
    const activeRefresh = isUsableOAuthGrant(state.record) ? state.record.payload.refresh : null
    let accounts = []
    let activeLogin = null
    let accountsError = null
    try {
      accounts = await vault.listAccounts(ctx, { activeRefresh })
      activeLogin = accounts.find(a => a.active)?.login ?? null
      const activeAccount = accounts.find(a => a.active)
      if (activeAccount) {
        if (cachedAccount?.login !== activeAccount.login) {
          if (!restoreCachedView(activeAccount.login, null)) {
            const archived = await vault.readAccountRecord(ctx, activeAccount.login).catch(() => null)
            cachedAccount = archived ? cacheAccountFromMeta(archived.meta) : null
          }
        }
      } else if (!activeRefresh) {
        cachedAccount = null
      }
    } catch (error) {
      accountsError = sanitizeMessage(error)
    }

    const views = {}
    if (!accountsError) {
      for (const account of accounts) {
        if (account.active) continue
        const view = sanitizeAccountView(getAccountCacheMap()[account.login])
        if (view) views[account.login] = view
      }
    }

    return {
      id: providerId,
      displayName: adapter.displayName,
      shortName: adapter.shortName ?? adapter.displayName,
      authMethods: adapter.authMethods ?? ['device-code'],
      record: {
        key: vault.recordKey,
        present: Boolean(state.record),
        usable: isUsableOAuthGrant(state.record),
        summary: grantSummary(state.record),
      },
      routeRegistered: routeRegistration !== null,
      login: login
        ? {
            phase: login.phase,
            startedAt: login.startedAt,
            finishedAt: login.finishedAt,
            userCode: login.userCode,
            verificationUri: login.verificationUri,
            enterpriseDomain: login.enterpriseDomain,
            error: login.error,
            result: login.result,
          }
        : null,
      activeLogin,
      account: cachedAccount,
      accounts,
      accountViews: views,
      ...(accountsError ? { accountsError } : {}),
      models: cachedModels,
      modelFacts: cachedModelFacts,
      modelPreferences: {
        disabledModels: [...getPrefs().disabledModels],
        defaultModelId: getPrefs().defaultModelId ?? null,
        defaultReasoningEffort: effectiveReasoningEffort(),
      },
      lastVerify,
      lastError: state.lastError,
    }
  }

  const dispatchAction = body => {
    const run = async () => {
      const action = typeof body?.action === 'string' ? body.action : ''
      if (action === 'login-start') return startLogin(body)
      if (action === 'login-cancel') return cancelLogin()
      if (action === 'logout') return doLogout()
      if (action === 'account-switch') return doAccountSwitch(body)
      if (action === 'account-remove') return doAccountRemove(body)
      if (action === 'activate-provider') return activateProvider()
      if (action === 'model-toggle') return setModelEnabled(body)
      if (action === 'model-batch') return batchToggleModels(body)
      if (action === 'model-set-default') return setDefaultModel(body)
      if (action === 'model-set-reasoning') return setDefaultReasoning(body)
      if (action === 'refresh') return doRefresh()
      if (action === 'verify') return doVerify()
      throw new HttpError(400, '未知操作')
    }
    const next = mutationChain.then(run, run)
    mutationChain = next.catch(() => {})
    return next
  }

  const bootstrap = async () => {
    await refreshRecord()
    if (isUsableOAuthGrant(state.record)) {
      const activeLogin = await vault.findAccountLoginByRefresh(ctx, state.record.payload.refresh).catch(() => null)
      if (activeLogin) {
        const archived = await vault.readAccountRecord(ctx, activeLogin).catch(() => null)
        restoreCachedView(activeLogin, archived?.meta ?? null)
      }
      ensureRouteRegistration()
      if (!disposed) void backgroundRefreshActive().catch(() => {})
    }
  }

  const dispose = () => {
    disposed = true
    if (pendingFollowUpTimer) {
      clearTimeout(pendingFollowUpTimer)
      pendingFollowUpTimer = null
    }
    if (loginIsBusy()) {
      login.controller.abort()
      finishLogin('cancelled', null, null)
    }
    withdrawRoute()
  }

  return {
    providerId,
    bootstrap,
    dispose,
    buildSnapshot,
    dispatchAction,
  }
}
