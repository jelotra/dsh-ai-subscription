import {
  DEFAULT_REASONING_EFFORT,
  getProviderPreferences,
  normalizeDefaultModelId,
  normalizeReasoningEffort,
  saveProviderPreferences,
  selectEnabledModelIds,
} from './prefs.js'
import { normalizeEffortList, pickSupportedEffort, reasoningEffortsFromFact } from './reasoning.js'
import { createInstalledCatalogFetcher, resolveCatalogByStrategy } from './catalog.js'
import { createDiagnostics } from './diagnostics.js'
import { persistAllCache, sanitizeAccount, sanitizeAccountView } from './cache.js'
import {
  accessRemainingMs,
  createProviderVault,
  grantSummary,
  isUsableOAuthGrant,
} from './vault.js'

const EXPIRY_MARGIN_MS = 5 * 60_000
// `/status` 只重发缓存快照。若快照路径不主动刷新，额度会永远停在首次登录或
// 手动刷新的值——用户表现为「用了之后面板不联动」。默认 2 分钟刷新一次。
const DEFAULT_QUOTA_TTL_MS = 2 * 60_000
// 刷新失败后退避，避免每次轮询都重试造成请求风暴。
const QUOTA_RETRY_MS = 30_000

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

export function createProviderRuntime({ ctx, adapter, dataDir, sharedState, quotaTtlMs }) {
  const effectiveQuotaTtlMs = Number.isFinite(quotaTtlMs) ? quotaTtlMs : DEFAULT_QUOTA_TTL_MS
  const providerId = adapter.id
  const vault = createProviderVault(providerId, adapter.slug ?? providerId)
  const diagnostics = createDiagnostics({ dataDir, logger: ctx.logger })
  diagnostics.info(providerId, 'runtime 已创建', { dataDir: Boolean(dataDir) })
  diagnostics.persist()
  const fetchInstalledCatalog = createInstalledCatalogFetcher(ctx, diagnostics)
  const reportUsageError = (message, detail) => {
    diagnostics.warn(providerId, message, detail)
    diagnostics.persist()
  }

  /**
   * Resolve an adapter catalog into the final catalog used by the runtime.
   * The strategy belongs to the adapter (`catalogSource`), not to this runtime:
   * Copilot is `remote`, Codex is `account`, and the default is `runtime` union.
   * A new provider cannot change how an existing one resolves its catalog.
   */
  const resolveCatalog = async (baseCatalog, signal) => {
    if (!baseCatalog) return baseCatalog
    const installed = await fetchInstalledCatalog(providerId, signal)
    const { catalog, outcome } = resolveCatalogByStrategy(adapter.catalogSource, baseCatalog, installed)
    if (outcome) {
      diagnostics?.[outcome.level]?.(providerId, outcome.message, outcome.detail)
      diagnostics?.persist?.()
    }
    return catalog
  }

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
  let quotaRefreshInFlight = null
  let quotaRefreshKey = null
  let quotaRetryAfter = 0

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

  /**
   * Converge a preferred effort onto what a model actually supports.
   *
   * DSH's llm service exposes the exact model's reasoning metadata through
   * `resolveModelInfo`; that is authoritative (it reflects pi-ai's installed
   * catalog plus the profile this connector registered). When it is absent or
   * unavailable, fall back to the connector's own catalog facts.
   */
  const resolveCapableEffort = async (modelId, desired) => {
    if (!desired) return desired
    let supported = []
    let defaultEffort = null
    const llm = typeof ctx.get === 'function' ? ctx.get('llm') : null
    if (llm && typeof llm.resolveModelInfo === 'function' && modelId) {
      try {
        const info = await llm.resolveModelInfo(providerId, modelId)
        if (Array.isArray(info?.reasoning?.efforts)) {
          supported = info.reasoning.efforts
            .map(effort => effort?.id)
            .filter(id => typeof id === 'string')
        }
        if (typeof info?.reasoning?.defaultEffort === 'string') defaultEffort = info.reasoning.defaultEffort
      } catch {
        // Capability lookup is advisory; a failure must not break route registration.
      }
    }
    if (supported.length === 0) {
      supported = normalizeEffortList(cachedModelFacts?.[modelId]?.reasoningEfforts)
    }
    return pickSupportedEffort(desired, supported, defaultEffort) ?? desired
  }

  const refreshRecord = async () => {
    state.record = await vault.readActiveRecord(ctx).catch(error => {
      ctx.logger?.warn?.(`dsh-ai-subscription[${providerId}]: 读取凭据失败`, sanitizeMessage(error))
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
      const nextEffort = await resolveCapableEffort(nextModel, reasoningEffort ?? effectiveReasoningEffort())
      if (current?.provider === providerId && current.model === nextModel && current.reasoningEffort === nextEffort) return
      await adm.saveSelection({ provider: providerId, model: nextModel, reasoningEffort: nextEffort })
    } catch (error) {
      ctx.logger?.warn?.(`dsh-ai-subscription[${providerId}]: 同步默认模型失败`, sanitizeMessage(error))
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
    const catalogIds = Array.isArray(cachedModels?.ids)
      ? cachedModels.ids.filter(id => typeof id === 'string' && id.length > 0)
      : []
    // Runtime-following providers are fully dynamic: the catalog is the only
    // source of models, and disabledModels is the only exclusion. A stale grant
    // can never resurrect a model pi-ai no longer ships. Remote providers keep
    // their account-scoped grant as the authority.
    const baseIds = adapter.catalogSource === 'remote'
      ? (grantIds.length > 0 ? grantIds : catalogIds)
      : catalogIds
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

  /** Signature of the profile inputs, so a late catalog refresh re-registers. */
  const buildProfileKey = candidateIds => candidateIds.map(id => {
    const fact = cachedModelFacts?.[id]
    return [
      id,
      fact?.name ?? '',
      fact?.contextWindow ?? '',
      fact?.maxOutputTokens ?? '',
      Array.isArray(fact?.reasoningEfforts) ? fact.reasoningEfforts.join(',') : '',
      Array.isArray(fact?.inputModalities) ? fact.inputModalities.join(',') : '',
    ].join('\u0001')
  }).join('\n')

  const ensureRouteRegistration = () => {
    if (disposed) return
    const registry = ctx.piAiProviders
    if (!registry || typeof registry.register !== 'function') return
    if (getPrefs().disabled === true) {
      if (routeRegistration !== null) {
        withdrawRoute()
        emitModelsUpdated(ctx, providerId)
        ctx.logger?.info?.(`dsh-ai-subscription[${providerId}]: provider 已停用，已撤回模型路由`)
      }
      return
    }
    if (isUsableOAuthGrant(state.record)) {
      const reasoning = effectiveReasoningEffort()
      const targetIds = enabledRouteModelIds()
      if (targetIds.length === 0 && Array.isArray(cachedModels?.ids) && cachedModels.ids.length === 0 && !cachedModels.error) {
        if (routeRegistration !== null) {
          withdrawRoute()
          emitModelsUpdated(ctx, providerId)
          ctx.logger?.info?.(`dsh-ai-subscription[${providerId}]: 当前账号无可用模型，已撤回路由`)
        }
        return
      }
      const targetKey = buildProfileKey(targetIds)
      if (routeRegistration !== null && registeredReasoning === reasoning && registeredModelKey === targetKey) return
      if (routeRegistration !== null) withdrawRoute()
      let candidateIds = [...targetIds]
      while (true) {
        try {
          routeRegistration = registry.register(providerId, buildRouteProfile(reasoning, candidateIds))
          registeredReasoning = reasoning
          registeredModelKey = targetKey
          emitModelsUpdated(ctx, providerId)
          void syncAgentDefaultModel({ reasoningEffort: reasoning })
          void reconcileRouteReasoning(registry, reasoning, targetKey)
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
          ctx.logger?.warn?.(`dsh-ai-subscription[${providerId}]: 注册路由失败`, sanitizeMessage(error))
          diagnostics?.warn?.(providerId, '注册路由失败', { reason: sanitizeMessage(error) })
          diagnostics?.persist?.()
          return
        }
      }
    } else if (routeRegistration !== null) {
      withdrawRoute()
      emitModelsUpdated(ctx, providerId)
    }
  }

  /** Describe each model honestly so pi-ai does not materialize it as non-reasoning. */
  const buildRouteProfile = (reasoning, candidateIds) => {
    if (candidateIds.length === 0) return { displayName: adapter.displayName, reasoning }
    const models = candidateIds.map(id => {
      const fact = cachedModelFacts?.[id]
      const entry = { id }
      // DSH's model picker reads the materialized model name from the profile.
      // Without an explicit name, a model absent from pi-ai's catalog falls
      // back to its raw id, while the plugin page still shows modelFacts.name.
      if (typeof fact?.name === 'string' && fact.name) entry.name = fact.name
      if (Array.isArray(fact?.inputModalities) && fact.inputModalities.length > 0) {
        entry.input = fact.inputModalities.filter(modality => modality === 'text' || modality === 'image')
      }
      const efforts = reasoningEffortsFromFact(fact)
      if (efforts) entry.reasoningEfforts = efforts
      if (Number.isInteger(fact?.contextWindow) && fact.contextWindow > 0) entry.contextWindow = fact.contextWindow
      if (Number.isInteger(fact?.maxOutputTokens) && fact.maxOutputTokens > 0) entry.maxTokens = fact.maxOutputTokens
      return entry
    })
    return { displayName: adapter.displayName, reasoning, models }
  }

  /**
   * After registration, converge the route-level effort onto what the exact
   * model supports. DSH validates `options.reasoningEffort ?? profile.reasoning`
   * at request time, so a stale global default would still fail for requests
   * that do not carry an explicit effort (subagents, title generation, ...).
   */
  const reconcileRouteReasoning = (registry, reasoning, profileKey) => {
    void (async () => {
      const modelId = pickPreferredRouteModelId() ?? enabledRouteModelIds()[0]
      if (!modelId) return
      const safe = await resolveCapableEffort(modelId, reasoning)
      if (!safe || safe === reasoning) return
      if (routeRegistration === null || registeredReasoning !== reasoning || registeredModelKey !== profileKey) return
      const profile = buildRouteProfile(safe, enabledRouteModelIds())
      try {
        if (typeof routeRegistration.replace === 'function') {
          routeRegistration.replace(profile)
          registeredReasoning = safe
        } else {
          const dispose = routeRegistration
          routeRegistration = null
          try { dispose() } catch {}
          routeRegistration = registry.register(providerId, profile)
          registeredReasoning = safe
          emitModelsUpdated(ctx, providerId)
        }
        void syncAgentDefaultModel({ reasoningEffort: safe })
      } catch (error) {
        ctx.logger?.warn?.(`dsh-ai-subscription[${providerId}]: 推理档位自适应校正失败`, sanitizeMessage(error))
        diagnostics?.warn?.(providerId, '推理档位自适应校正失败', { reason: sanitizeMessage(error) })
        diagnostics?.persist?.()
      }
    })()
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
      ctx.logger?.warn?.(`dsh-ai-subscription[${providerId}]: 归档同步失败`, sanitizeMessage(error))
      return null
    }
  }

  /**
   * Keep the account's enabled-model list in step with a runtime-following
   * catalog. New models become enabled by default; an explicit user disable
   * (disabledModels) still wins. Remote providers keep their account-scoped list.
   */
  const syncAvailableModelIds = async (catalogIds, stillActive) => {
    if (adapter.catalogSource === 'remote' || !Array.isArray(catalogIds) || catalogIds.length === 0) return false
    const record = await refreshRecord()
    if (!stillActive() || !isUsableOAuthGrant(record)) return false
    const enabled = selectEnabledModelIds(catalogIds, getPrefs().disabledModels)
    const previous = Array.isArray(record.payload.availableModelIds) ? record.payload.availableModelIds : []
    const same = previous.length === enabled.length && previous.every((id, index) => id === enabled[index])
    if (same) return false
    await vault.commitActiveGrant(ctx, { ...record.payload, availableModelIds: enabled })
    await vault.syncActiveMirror(ctx)
    await refreshRecord()
    if (!stillActive()) return false
    ensureRouteRegistration()
    emitModelsUpdated(ctx, providerId)
    diagnostics?.info?.(providerId, '可用模型列表已更新', {
      added: enabled.filter(id => !previous.includes(id)),
      removed: previous.filter(id => !enabled.includes(id)),
    })
    diagnostics?.persist?.()
    return true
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
            const quota = await adapter.fetchAccount(payload, undefined, reportUsageError)
            if (!stillActive()) return
            if (quota?.login) cachedAccount = sanitizeAccount(quota)
          } catch (error) {
            ctx.logger?.warn?.(`dsh-ai-subscription[${providerId}]: 背景订阅查询失败`, sanitizeMessage(error))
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

        // A runtime-following catalog can change between DSH restarts even when
        // a cached view exists, so it must be re-resolved on every background pass.
        const followsRuntimeCatalog = adapter.catalogSource !== 'remote'
        if (forceCatalog || followsRuntimeCatalog || !cachedModels || !Array.isArray(cachedModels.ids) || !cachedModelFacts) {
          try {
            const catalog = await resolveCatalog(await adapter.fetchCatalog(payload))
            if (!stillActive()) return
            cachedModels = { ids: catalog.ids, fetchedAt: Date.now(), error: null }
            cachedModelFacts = catalog.facts ?? {}
            ensureRouteRegistration()
            try { await syncAvailableModelIds(cachedModels.ids, stillActive) } catch (error) {
              ctx.logger?.warn?.(`dsh-ai-subscription[${providerId}]: 同步可用模型列表失败`, sanitizeMessage(error))
              diagnostics?.warn?.(providerId, '同步可用模型列表失败', { reason: sanitizeMessage(error) })
              diagnostics?.persist?.()
            }
          } catch (error) {
            ctx.logger?.warn?.(`dsh-ai-subscription[${providerId}]: 背景模型目录补抓失败`, sanitizeMessage(error))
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
        const catalog = await resolveCatalog(await adapter.fetchCatalog(rawGrant, controller.signal), controller.signal)
        modelIds = catalog.ids
        facts = catalog.facts ?? {}
      } catch (error) {
        catalogError = sanitizeMessage(error)
        ctx.logger?.warn?.(`dsh-ai-subscription[${providerId}]: 登录后获取模型目录失败`, catalogError)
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
        quotaAccount = await adapter.fetchAccount(grant, controller.signal, reportUsageError)
      } catch (error) {
        ctx.logger?.warn?.(`dsh-ai-subscription[${providerId}]: 登录后订阅信息查询失败`, sanitizeMessage(error))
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
        ctx.logger?.warn?.(`dsh-ai-subscription[${providerId}]: 登录流程失败`, message)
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
    if (isAccountDisabled(loginName)) throw new HttpError(409, `@${loginName} 已停用，请先启用该账号再切换`)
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
        const catalog = await resolveCatalog(await adapter.fetchCatalog(nextRawGrant, signal), signal)
        if (Array.isArray(catalog.ids)) {
          freshCatalogIds = catalog.ids
          cachedModels = { ids: catalog.ids, fetchedAt: Date.now(), error: null }
          cachedModelFacts = catalog.facts ?? {}
        }
      } catch (error) {
        ctx.logger?.warn?.(`dsh-ai-subscription[${providerId}]: 模型目录刷新失败`, sanitizeMessage(error))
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
      const quota = await adapter.fetchAccount(record.payload, undefined, reportUsageError)
      if (!stillActive()) return { refreshed }
      if (quota?.login) cachedAccount = sanitizeAccount(quota)
    } catch (error) {
      ctx.logger?.warn?.(`dsh-ai-subscription[${providerId}]: 订阅信息查询失败`, sanitizeMessage(error))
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
    const refresh = record.payload.refresh
    const stillActive = () => !disposed && state.record?.payload?.refresh === refresh
    try {
      const result = await adapter.verify(record.payload, undefined, reportUsageError)
      if (result.catalog) {
        const catalog = await resolveCatalog(result.catalog)
        cachedModels = { ids: catalog.ids, fetchedAt: Date.now(), error: null }
        cachedModelFacts = catalog.facts ?? {}
        ensureRouteRegistration()
        try { await syncAvailableModelIds(cachedModels.ids, stillActive) } catch (error) {
          ctx.logger?.warn?.(`dsh-ai-subscription[${providerId}]: 同步可用模型列表失败`, sanitizeMessage(error))
          diagnostics?.warn?.(providerId, '同步可用模型列表失败', { reason: sanitizeMessage(error) })
          diagnostics?.persist?.()
        }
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

  /**
   * Provider 级停用/启用。停用是纯路由层操作：凭据、账号归档、模型偏好全部
   * 保留，只是撤回 pi-ai 路由（模型选择器分组、配额胶囊随之消失），恢复时
   * 重新注册并触发一次后台刷新把目录带回最新。
   */
  const setProviderEnabled = async body => {
    const enabled = body?.enabled === true
    const prefs = getPrefs()
    setPrefs({ ...prefs, disabled: !enabled || undefined })
    ensureRouteRegistration()
    emitModelsUpdated(ctx, providerId)
    if (enabled && isUsableOAuthGrant(state.record)) {
      void backgroundRefreshActive().catch(() => {})
    }
    return { enabled }
  }

  /** 账号级停用标记：停用中的账号不可被切换为活跃账号。 */
  const isAccountDisabled = loginName => (getPrefs().disabledAccounts ?? []).includes(loginName)

  /**
   * 账号级停用/启用：只关停单个账号，不动 Provider。语义分层于 provider-toggle：
   * - Provider 停用：所有账号停用，撤整个 pi-ai 路由（模型选择器/胶囊消失）；
   * - 账号停用：仅关停该账号——若它是当前活跃账号，撤下其活跃凭据与路由
   *   （归档与凭据保留），重新启用后可一键切回。
   */
  const doAccountToggle = async body => {
    const loginName = typeof body?.login === 'string' ? body.login.trim() : ''
    if (!loginName || /[\s/]/.test(loginName)) throw new HttpError(400, '账号参数无效')
    const current = await refreshRecord()
    const activeRefresh = isUsableOAuthGrant(current) ? current.payload.refresh : null
    const accounts = await vault.listAccounts(ctx, { activeRefresh })
    const target = accounts.find(a => a.login === loginName)
    if (!target) throw new HttpError(404, '账号库中没有该账号的存档')
    const enabled = body?.enabled !== false
    if (!enabled && target.active) await doLogout()
    const prefs = getPrefs()
    const next = new Set(prefs.disabledAccounts ?? [])
    if (enabled) next.delete(loginName)
    else next.add(loginName)
    setPrefs({ ...prefs, disabledAccounts: [...next] })
    return { login: loginName, enabled }
  }

  /**
   * 额度快照按 TTL 自动刷新：/status 轮询只重发缓存，若快照路径不主动刷新，
   * 额度会停在首次登录/手动刷新的值。带 epoch + refresh 去重与失败退避，
   * 避免并发轮询把 usage 端点打爆；刷新结果更新 cachedAccount 并落盘，
   * 下一次 10s 轮询即可联动到面板。
   */
  const refreshQuotaIfStale = () => {
    if (disposed || getPrefs().disabled === true) return
    const record = state.record
    if (!isUsableOAuthGrant(record)) return
    const refresh = record.payload.refresh
    const fetchedAt = cachedAccount?.fetchedAt
    if (Number.isFinite(fetchedAt) && Date.now() - fetchedAt < effectiveQuotaTtlMs) return
    if (Date.now() < quotaRetryAfter) return
    const myEpoch = switchEpoch
    const key = `${myEpoch}:${refresh}`
    if (quotaRefreshInFlight && quotaRefreshKey === key) return
    const stillActive = () => !disposed && switchEpoch === myEpoch && state.record?.payload?.refresh === refresh

    const run = (async () => {
      try {
        const quota = await adapter.fetchAccount(record.payload, undefined, reportUsageError)
        if (!stillActive()) return
        if (quota?.login) {
          cachedAccount = sanitizeAccount(quota)
          persistActiveView()
          await syncActiveArchive({ grant: record.payload, account: cachedAccount, catalogIds: cachedModels?.ids })
        }
      } catch (error) {
        quotaRetryAfter = Date.now() + QUOTA_RETRY_MS
        diagnostics.warn(providerId, '额度自动刷新失败', { reason: sanitizeMessage(error) })
        diagnostics.persist()
      } finally {
        if (quotaRefreshInFlight === run) {
          quotaRefreshInFlight = null
          quotaRefreshKey = null
        }
      }
    })()
    quotaRefreshInFlight = run
    quotaRefreshKey = key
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
      accounts = accounts.map(a => ({ ...a, disabled: isAccountDisabled(a.login) || undefined }))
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

    // 快照路径触发过期额度刷新（不阻塞本次返回，下一次轮询即联动）。
    refreshQuotaIfStale()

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
      enabled: getPrefs().disabled !== true,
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
      if (action === 'account-toggle') return doAccountToggle(body)
      if (action === 'account-remove') return doAccountRemove(body)
      if (action === 'activate-provider') return activateProvider()
      if (action === 'provider-toggle') return setProviderEnabled(body)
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
    if (getPrefs().disabled === true) return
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
    diagnosticsSnapshot: () => diagnostics.snapshot(),
  }
}
