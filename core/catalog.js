/**
 * Read the model catalog that DSH's installed pi-ai actually ships.
 *
 * The connector used to carry a hand-maintained Codex model list, which went
 * stale as soon as pi-ai added or retired models. DSH already exposes the
 * installed catalog through its `llm` service: `discoverModels()` answers a
 * catalog provider directly from pi-ai's registry (no network call), and the
 * configurable-provider directory tells us which settings namespace owns that
 * discovery offer.
 *
 * Nothing here is cached: the adapter calls this on catalog refresh, so a DSH
 * upgrade that changes pi-ai is picked up on the next refresh/login.
 */

/**
 * Create an async `(providerId, signal) => { ids, facts } | null` fetcher.
 * Returns null whenever the capability is unavailable or the lookup fails, so
 * callers can fall back to their own hard-coded catalog.
 */
export function createInstalledCatalogFetcher(ctx, diagnostics) {
  return async (providerId, signal) => {
    let llm = null
    try { llm = typeof ctx?.get === 'function' ? ctx.get('llm') : null } catch {}
    if (!llm || typeof llm.discoverModels !== 'function' || typeof llm.listConfigurableProviders !== 'function') {
      diagnostics?.warn?.(providerId, 'llm 服务不可用，无法读取 pi-ai 内置目录', {
        hasLlm: Boolean(llm),
        hasDiscover: typeof llm?.discoverModels === 'function',
        hasDirectory: typeof llm?.listConfigurableProviders === 'function',
      })
      diagnostics?.persist?.()
      return null
    }

    const ownNs = (() => {
      try { return ctx?.fiber?.entry?.options?.id } catch { return undefined }
    })()
    // The discovery this connector needs is registered by llm-pi-ai. Try its
    // well-known namespaces first so unrelated providers' rows do not produce
    // spurious "no model discovery" warnings.
    const preferred = ['llm-pi-ai', '@deepseek-ai/dsh-llm-pi-ai']
    const candidates = [...preferred]
    try {
      const entries = await llm.listConfigurableProviders()
      // Our own plugin row (cordis.patch.yml) overrides the directory entry for
      // providers we register, so its settingsNs points at us, not at the
      // llm-pi-ai plugin that actually offers model discovery. Keep ours last.
      for (const entry of entries) {
        if (typeof entry?.settingsNs !== 'string' || entry.settingsNs.length === 0) continue
        if (entry.settingsNs === ownNs) continue
        if (!candidates.includes(entry.settingsNs)) candidates.push(entry.settingsNs)
      }
    } catch {
      diagnostics?.warn?.(providerId, '读取 configurable provider 目录失败')
      diagnostics?.persist?.()
      return null
    }
    for (const fallback of [ownNs]) {
      if (typeof fallback === 'string' && fallback.length > 0 && !candidates.includes(fallback)) candidates.push(fallback)
    }

    const failures = []
    for (const settingsNs of candidates) {
      try {
        const models = await llm.discoverModels(settingsNs, { provider: providerId }, signal)
        if (!Array.isArray(models) || models.length === 0) {
          failures.push({ settingsNs, reason: 'empty' })
          continue
        }
        const ids = []
        const facts = {}
        for (const model of models) {
          if (typeof model?.id !== 'string' || model.id.length === 0) continue
          if (typeof model.name !== 'string' || model.name.length === 0) continue
          ids.push(model.id)
          facts[model.id] = {
            name: model.name,
            contextWindow: Number.isInteger(model.contextWindow) && model.contextWindow > 0 ? model.contextWindow : null,
            maxOutputTokens: Number.isInteger(model.maxTokens) && model.maxTokens > 0 ? model.maxTokens : null,
            inputModalities: Array.isArray(model.inputModalities) ? [...model.inputModalities] : null,
            fromInstalledCatalog: true,
          }
        }
        if (ids.length === 0) {
          failures.push({ settingsNs, reason: 'no-valid-models' })
          continue
        }
        diagnostics?.info?.(providerId, `已同步 pi-ai 内置目录，${ids.length} 个模型`, { settingsNs, ids })
        diagnostics?.persist?.()
        return { ids, facts }
      } catch (error) {
        const reason = String(error?.message ?? error).slice(0, 160)
        failures.push({ settingsNs, reason })
        diagnostics?.warn?.(providerId, `discoverModels 失败 (ns=${settingsNs})`, { reason })
      }
    }
    if (failures.length > 0) {
      diagnostics?.warn?.(providerId, 'pi-ai 内置目录同步失败，已使用适配器目录', { candidates, failures })
      diagnostics?.persist?.()
    }
    return null
  }
}

/**
 * Merge an adapter's own catalog with DSH's installed pi-ai catalog.
 *
 * Installed models already exist in pi-ai's catalog, so their reasoning
 * capability is left undeclared here and resolved by pi-ai itself — declaring
 * it would override authoritative catalog metadata. Models only the adapter
 * knows keep their own facts (including reasoningEfforts) and stay usable.
 * The installed catalog wins on capacities and on the default model.
 */
export function mergeInstalledCatalog(base, installed) {
  const ids = [...new Set([...(Array.isArray(base?.ids) ? base.ids : []), ...(Array.isArray(installed?.ids) ? installed.ids : [])])]
  const facts = { ...(base?.facts ?? {}) }
  for (const id of Object.keys(facts)) facts[id] = { ...facts[id], isDefault: false }
  for (const id of installed?.ids ?? []) {
    const discovered = installed.facts?.[id] ?? {}
    const prior = facts[id] ?? {}
    facts[id] = {
      ...prior,
      ...discovered,
      name: discovered.name ?? prior.name ?? id,
      contextWindow: discovered.contextWindow ?? prior.contextWindow ?? null,
      maxOutputTokens: discovered.maxOutputTokens ?? prior.maxOutputTokens ?? null,
      reasoningEfforts: null,
      isDefault: id === installed.ids[0],
    }
  }
  return { ids, facts }
}

/**
 * Intersect an account-scoped catalog (the models the subscription actually
 * serves) with DSH's installed pi-ai catalog (the models pi-ai can materialize).
 *
 * A union would be wrong here: pi-ai's static catalog contains models that the
 * Codex ChatGPT backend rejects outright ("not supported when using Codex with
 * a ChatGPT account"), so exposing them guarantees a 400 on first request.
 * Account identity wins; pi-ai supplies the authoritative name/capacities.
 */
export function intersectCatalog(base, installed) {
  const installedFacts = installed?.facts ?? {}
  const ids = (Array.isArray(base?.ids) ? base.ids : []).filter(id =>
    typeof id === 'string' && id.length > 0 && Object.prototype.hasOwnProperty.call(installedFacts, id))
  const preferredDefault = ids[0] ?? (Array.isArray(installed?.ids) ? installed.ids[0] : null)
  const facts = {}
  for (const id of ids) {
    const fromAccount = base?.facts?.[id] ?? {}
    const discovered = installedFacts[id] ?? {}
    facts[id] = {
      ...discovered,
      ...fromAccount,
      name: fromAccount.name ?? discovered.name ?? id,
      contextWindow: fromAccount.contextWindow ?? discovered.contextWindow ?? null,
      maxOutputTokens: discovered.maxOutputTokens ?? fromAccount.maxOutputTokens ?? null,
      inputModalities: discovered.inputModalities ?? fromAccount.inputModalities ?? null,
      // pi-ai's own catalog owns reasoning metadata; declaring efforts here
      // would override the authoritative thinkingLevelMap.
      reasoningEfforts: null,
      fromInstalledCatalog: true,
      fromAccountCatalog: true,
      isDefault: id === preferredDefault,
    }
  }
  return { ids, facts }
}

/**
 * Per-provider catalog strategies. An adapter opts into exactly one through
 * `catalogSource`; nothing here is applied globally. Adding a provider never
 * changes how an existing provider resolves its catalog.
 *
 * - remote: the adapter's account endpoint is the whole catalog (Copilot).
 * - static: the adapter owns a fixed catalog, no pi-ai merge.
 * - runtime: union of adapter catalog and pi-ai's installed catalog (default).
 * - account: account-scoped list ∩ pi-ai installed catalog (Codex ChatGPT).
 */
export const CATALOG_STRATEGIES = Object.freeze({
  remote: {
    id: 'remote',
    resolve: base => ({ catalog: base }),
  },
  static: {
    id: 'static',
    resolve: base => ({ catalog: base }),
  },
  runtime: {
    id: 'runtime',
    resolve: (base, installed) => ({ catalog: mergeInstalledCatalog(base, installed) }),
  },
  account: {
    id: 'account',
    resolve: (base, installed) => {
      const accountIds = Array.isArray(base?.ids) ? base.ids : []
      if (accountIds.length > 0 && !base.error) {
        const shared = intersectCatalog(base, installed)
        if (shared.ids.length > 0) {
          const dropped = accountIds.filter(id => !shared.ids.includes(id))
          return {
            catalog: shared,
            outcome: dropped.length > 0
              ? { level: 'info', message: `账号目录与 pi-ai 目录取交集，隐藏 ${dropped.length} 个账号不支持的模型`, detail: { dropped } }
              : null,
          }
        }
        // Account is ahead of pi-ai's static catalog: trust the account.
        return {
          catalog: base,
          outcome: { level: 'warn', message: '账号模型目录与 pi-ai 目录无交集，直接使用账号目录', detail: { accountIds } },
        }
      }
      // Endpoint unavailable: the account catalog is the only authority for
      // what this subscription can serve. Unioning pi-ai's static catalog here
      // exposes models the ChatGPT backend rejects outright (400 on first use),
      // so fail closed with an empty catalog instead of pretending they exist.
      return {
        catalog: { ids: [], facts: {} },
        outcome: {
          level: 'warn',
          message: '账号模型目录不可用，未暴露任何模型',
          detail: { reason: base?.error ?? '账号目录为空' },
        },
      }
    },
  },
})

/**
 * Resolve one adapter's catalog with its own strategy. Unknown strategy names
 * fall back to `runtime` so a new provider cannot accidentally inherit the
 * Codex account intersection.
 */
export function resolveCatalogByStrategy(strategy, base, installed) {
  if (!base) return { catalog: base }
  if (!installed) return { catalog: base }
  const resolved = CATALOG_STRATEGIES[strategy] ?? CATALOG_STRATEGIES.runtime
  return resolved.resolve(base, installed)
}
