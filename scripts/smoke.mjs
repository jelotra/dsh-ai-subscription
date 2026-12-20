import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { loadAllPreferences, saveProviderPreferences, getProviderPreferences, selectEnabledModelIds } from '../core/prefs.js'
import { loadAllCache, persistAllCache, sanitizeAccountView } from '../core/cache.js'
import { archiveRecordKey, activeMirrorKey, piAiRecordKey } from '../core/vault.js'
import { baseUrlFromToken, normalizeDomain, toMeter } from '../providers/github-copilot.js'
import { buildCodexModelsUrl, CODEX_CLIENT_VERSION, extractCodexIdentity, formatCodexModelName, openaiCodexAdapter, parseCodexModelsResponse, parseCodexUsage } from '../providers/openai-codex.js'
import { normalizeEffortList, pickSupportedEffort, reasoningEffortsFromFact } from '../core/reasoning.js'
import { CATALOG_STRATEGIES, createInstalledCatalogFetcher, intersectCatalog, mergeInstalledCatalog, resolveCatalogByStrategy } from '../core/catalog.js'
import { getPiProvider, PI_BUILTIN_PROVIDERS, readyPiProviders } from '../core/pi-providers.js'
import { createDiagnostics, DIAGNOSTICS_FILE } from '../core/diagnostics.js'

let passed = 0
function check(name, fn) {
  try {
    fn()
    console.log(`ok  - ${name}`)
    passed++
  } catch (error) {
    console.error(`FAIL - ${name}`)
    console.error(error)
    process.exitCode = 1
  }
}

check('vault keys strictly follow two-segment <scope>/<id> grammar', () => {
  const valid = /^[a-z][a-z0-9-]*\/[a-z][a-z0-9-]*$/
  assert.ok(valid.test(piAiRecordKey('github-copilot')))
  assert.ok(valid.test(piAiRecordKey('openai-codex')))
  assert.ok(valid.test(activeMirrorKey('github-copilot')))
  assert.ok(valid.test(archiveRecordKey('github-copilot', 'Allureyc')))
  assert.ok(valid.test(archiveRecordKey('openai-codex', 'user.name+1')))
})

check('preferences partition cleanly per providerId', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'piac-prefs-'))
  try {
    let all = loadAllPreferences(dir)
    all = saveProviderPreferences(dir, all, 'github-copilot', { disabledModels: ['m2'], defaultModelId: 'm1', defaultReasoningEffort: 'high' })
    all = saveProviderPreferences(dir, all, 'openai-codex', { disabledModels: ['c2'], defaultReasoningEffort: 'xhigh' })
    const reloaded = loadAllPreferences(dir)
    assert.deepEqual(getProviderPreferences(reloaded, 'github-copilot').disabledModels, ['m2'])
    assert.equal(getProviderPreferences(reloaded, 'openai-codex').defaultReasoningEffort, 'xhigh')
    assert.deepEqual(selectEnabledModelIds(['m1', 'm2'], ['m1', 'm2']), ['m1', 'm2'])
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

check('account cache sanitizes meters and partitions by providerId + login', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'piac-cache-'))
  try {
    const view = sanitizeAccountView({
      account: {
        login: 'alice',
        planName: 'Copilot Enterprise',
        meters: [{ id: 'premium', label: 'Premium', kind: 'credits', entitlement: 100, remaining: 80, percentRemaining: 80 }],
      },
      models: { ids: ['gpt-6-luna'], fetchedAt: 1, error: null },
    })
    assert.ok(view)
    const cache = { version: 1, providers: { 'github-copilot': { alice: view } } }
    assert.equal(persistAllCache(dir, cache), true)
    const loaded = loadAllCache(dir)
    assert.equal(loaded.providers['github-copilot'].alice.account.meters[0].remaining, 80)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

check('copilot domain & proxy-ep helpers', () => {
  assert.equal(normalizeDomain('https://company.ghe.com/path'), 'company.ghe.com')
  assert.equal(baseUrlFromToken('tid=1;proxy-ep=proxy.enterprise.githubcopilot.com'), 'https://api.enterprise.githubcopilot.com')
})

check('copilot toMeter treats -1/-1 as unlimited and negative remaining as overage', () => {
  const unlimited = toMeter('chat', 'Chat', { entitlement: -1, remaining: -1, unlimited: false, has_quota: true }, null)
  assert.equal(unlimited.unlimited, true)
  assert.equal(unlimited.kind, 'unlimited')
  assert.equal(unlimited.percentRemaining, null)

  const overage = toMeter('premium', 'Premium', {
    entitlement: 1500, remaining: -3821, overage_permitted: true, has_quota: true, token_based_billing: false,
  }, null)
  assert.equal(overage.overage, true)
  assert.equal(overage.overagePermitted, true)
  assert.equal(overage.percentRemaining, 0)
  assert.equal(overage.kind, 'requests')
})

check('codex parseCodexUsage derives window labels, reset fields, additional limits and credits', () => {
  const now = Date.UTC(2026, 11, 20, 10, 0, 0)
  const usage = parseCodexUsage({
    plan_type: 'pro',
    rate_limit: {
      primary_window: { used_percent: 9, limit_window_seconds: 18000, reset_after_seconds: 7252 },
      secondary_window: { used_percent: 3, limit_window_seconds: 604800, reset_at: Math.floor(now / 1000) + 100 },
    },
    additional_rate_limits: [
      { limit_name: 'GPT-5.3-Codex-Spark', metered_feature: 'codex_bengalfox', rate_limit: { primary_window: { used_percent: 16, limit_window_seconds: 18000 } } },
    ],
    credits: { balance: '0', unlimited: false },
  }, now)
  assert.equal(usage.planType, 'pro')
  // 2 主窗口 + 1 附加主窗口（附加无 secondary）+ 1 credits = 4
  assert.equal(usage.meters.length, 4)
  assert.equal(usage.meters[0].label, '5 小时滚动额度')
  assert.equal(usage.meters[0].remaining, 91)
  assert.equal(usage.meters[0].resetAt, new Date(now + 7252 * 1000).toISOString())
  assert.equal(usage.meters[1].label, '7 天周限额')
  assert.equal(usage.meters[1].resetAt, new Date(now + 100 * 1000).toISOString())
  assert.equal(usage.meters[0].id, 'window_5h')
  assert.ok(usage.meters.find(m => m.id === 'additional_0_p' && m.label.includes('GPT-5.3-Codex-Spark')))
  assert.ok(usage.meters.find(m => m.id === 'credits' && m.kind === 'credits' && m.remaining === 0))
})

check('codex JWT identity extraction parses accountId, login, and plan', () => {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256' })).toString('base64url')
  const payload = Buffer.from(JSON.stringify({
    'https://api.openai.com/auth': { chatgpt_account_id: 'acc_12345', chatgpt_plan_type: 'pro' },
    'https://api.openai.com/profile': { email: 'dev@example.com' },
  })).toString('base64url')
  const token = `${header}.${payload}.sig`
  const id = extractCodexIdentity(token)
  assert.equal(id.accountId, 'acc_12345')
  assert.equal(id.login, 'dev')
  assert.equal(id.plan, 'pro')
})

check('reasoning effort list normalizes and deduplicates valid levels', () => {
  assert.deepEqual(normalizeEffortList([' LOW ', 'medium', 'bogus', 'low', 42]), ['low', 'medium'])
  assert.deepEqual(normalizeEffortList(null), [])
})

check('pickSupportedEffort converges to supported levels instead of forcing an unsupported one', () => {
  assert.equal(pickSupportedEffort('medium', ['low', 'medium', 'high'], 'high'), 'medium')
  assert.equal(pickSupportedEffort('medium', ['low', 'high'], 'low'), 'low')
  assert.equal(pickSupportedEffort('medium', ['high', 'xhigh'], 'xhigh'), 'xhigh')
  assert.equal(pickSupportedEffort('off', ['low', 'medium'], null), 'low')
  assert.equal(pickSupportedEffort('medium', [], null), undefined)
})

check('reasoningEffortsFromFact declares catalog efforts as a wire map', () => {
  assert.deepEqual(reasoningEffortsFromFact({ reasoningEfforts: ['low', 'medium', 'high', 'xhigh'] }), {
    low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh',
  })
  assert.equal(reasoningEffortsFromFact({ reasoningEfforts: [] }), undefined)
  assert.equal(reasoningEffortsFromFact(null), undefined)
})

check('diagnostics ring buffer is bounded, mirrored to logger, and persists atomically', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'piac-diag-'))
  try {
    const mirrored = []
    const d = createDiagnostics({
      dataDir: dir,
      limit: 3,
      logger: { info: m => mirrored.push(m), warn: m => mirrored.push(m), error: m => mirrored.push(m) },
    })
    d.info('openai-codex', 'first')
    d.warn('openai-codex', 'second', { reason: 'x' })
    d.error('openai-codex', 'third')
    d.info('openai-codex', 'fourth')
    const events = d.snapshot()
    assert.equal(events.length, 3)
    assert.equal(events[0].message, 'second')
    assert.deepEqual(events[0].detail, { reason: 'x' })
    assert.equal(mirrored.length, 4)
    assert.equal(d.persist(), true)
    const stored = JSON.parse(fs.readFileSync(path.join(dir, DIAGNOSTICS_FILE), 'utf8'))
    assert.equal(stored.events.length, 3)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

let asyncPassed = 0
async function checkAsync(name, fn) {
  try {
    await fn()
    console.log(`ok  - ${name}`)
    asyncPassed++
  } catch (error) {
    console.error(`FAIL - ${name}`)
    console.error(error)
    process.exitCode = 1
  }
}

await checkAsync('catalog fetcher records diagnostics when the llm service is unavailable', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'piac-diag-fetch-'))
  try {
    const d = createDiagnostics({ dataDir: dir })
    const result = await createInstalledCatalogFetcher({ get: () => undefined }, d)('openai-codex')
    assert.equal(result, null)
    const events = d.snapshot()
    assert.ok(events.some(e => e.level === 'warn' && e.message.includes('llm 服务不可用')))
    assert.equal(fs.existsSync(path.join(dir, DIAGNOSTICS_FILE)), true)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

await checkAsync('installed catalog fetcher reads DSH llm discovery and degrades gracefully', async () => {
  const calls = []
  const ctx = {
    get(name) {
      if (name !== 'llm') return undefined
      return {
        listConfigurableProviders: () => [
          { provider: 'openai-codex', settingsNs: 'llm-pi-ai' },
          { provider: 'github-copilot', settingsNs: 'llm-pi-ai' },
        ],
        discoverModels: async (ns, request, signal) => {
          calls.push({ ns, request, signal })
          return [
            { id: 'gpt-6.2-sol', name: 'GPT-6.2 Sol', contextWindow: 272000, maxTokens: 128000, inputModalities: ['text', 'image'] },
            { id: 'gpt-bad', name: '' },
          ]
        },
      }
    },
  }
  const fetcher = createInstalledCatalogFetcher(ctx)
  const result = await fetcher('openai-codex', 'SIGNAL')
  assert.deepEqual(result.ids, ['gpt-6.2-sol'])
  assert.equal(result.facts['gpt-6.2-sol'].name, 'GPT-6.2 Sol')
  assert.equal(result.facts['gpt-6.2-sol'].contextWindow, 272000)
  assert.equal(result.facts['gpt-6.2-sol'].fromInstalledCatalog, true)
  assert.equal(calls[0].ns, 'llm-pi-ai')
  assert.equal(calls[0].request.provider, 'openai-codex')
  assert.equal(calls[0].signal, 'SIGNAL')
  assert.equal(await createInstalledCatalogFetcher({ get: () => undefined })('openai-codex'), null)
})

await checkAsync('fetcher skips the connector own row namespace and finds llm-pi-ai discovery', async () => {
  const tried = []
  const ctx = {
    fiber: { entry: { options: { id: 'pi-ai-connector' } } },
    get(name) {
      if (name !== 'llm') return undefined
      return {
        listConfigurableProviders: () => [
          { provider: 'openai-codex', settingsNs: 'pi-ai-connector' },
          { provider: 'openai', settingsNs: 'llm-pi-ai' },
        ],
        discoverModels: async (ns, request) => {
          tried.push(ns)
          if (ns === 'pi-ai-connector') throw new Error('no model discovery is registered for "pi-ai-connector"')
          return [{ id: 'gpt-6.3-astra', name: 'GPT-6.3 Astra', contextWindow: 272000, maxTokens: 128000 }]
        },
      }
    },
  }
  const result = await createInstalledCatalogFetcher(ctx)('openai-codex')
  assert.deepEqual(result.ids, ['gpt-6.3-astra'])
  assert.ok(tried.includes('llm-pi-ai'))
  assert.ok(!tried.includes('pi-ai-connector'))
})

await checkAsync('mergeInstalledCatalog unions ids and leaves installed reasoning to pi-ai', async () => {
  const base = {
    ids: ['legacy-model'],
    facts: { 'legacy-model': { name: 'Legacy', reasoningEfforts: ['low', 'high'], isDefault: true } },
  }
  const installed = {
    ids: ['gpt-6.2-sol'],
    facts: { 'gpt-6.2-sol': { name: 'GPT-6.2 Sol', contextWindow: 272000, maxOutputTokens: 128000, fromInstalledCatalog: true } },
  }
  const merged = mergeInstalledCatalog(base, installed)
  assert.deepEqual(merged.ids, ['legacy-model', 'gpt-6.2-sol'])
  assert.deepEqual(merged.facts['legacy-model'].reasoningEfforts, ['low', 'high'])
  assert.equal(merged.facts['legacy-model'].isDefault, false)
  assert.equal(merged.facts['gpt-6.2-sol'].isDefault, true)
  assert.equal(merged.facts['gpt-6.2-sol'].contextWindow, 272000)
  // Installed models exist in pi-ai's catalog, so declaring efforts here would
  // override authoritative thinkingLevelMap.
  assert.equal(merged.facts['gpt-6.2-sol'].reasoningEfforts, null)
  assert.equal(reasoningEffortsFromFact(merged.facts['gpt-6.2-sol']), undefined)
})

await checkAsync('codex adapter has no hardcoded model catalog', async () => {
  const catalog = await openaiCodexAdapter.fetchCatalog()
  assert.deepEqual(catalog.ids, [])
  assert.deepEqual(catalog.facts, {})
})

check('codex adapter declares account-scoped catalog source', () => {
  assert.equal(openaiCodexAdapter.catalogSource, 'account')
})

check('codex models URL carries a built-in client_version, no local dependency', () => {
  const url = buildCodexModelsUrl()
  assert.equal(url, `https://chatgpt.com/backend-api/codex/models?client_version=${encodeURIComponent(CODEX_CLIENT_VERSION)}`)
  assert.ok(url.includes('client_version='))
  assert.equal(buildCodexModelsUrl('9.9.9').includes('client_version=9.9.9'), true)
})

check('codex model name fallback formats slugs readably', () => {
  assert.equal(formatCodexModelName('gpt-6.1-terra'), 'GPT-6.1 Terra')
  assert.equal(formatCodexModelName('gpt-5.6-sol'), 'GPT-5.6 Sol')
})

await checkAsync('codex account catalog keeps list-visible models and their context windows', async () => {
  const response = JSON.stringify({
    models: [
      { slug: 'gpt-6-luna', display_name: 'GPT-6 Luna', visibility: 'list', context_window: 272000, input_modalities: ['text', 'image'] },
      { slug: 'gpt-6.1-sol', display_name: 'GPT-6.1 Sol', visibility: 'list', context_window: 500000, input_modalities: ['text'] },
      { slug: 'gpt-5.5', display_name: 'GPT-5.5', visibility: 'hide', context_window: 272000 },
      { slug: 'gpt-5.6-terra', display_name: 'GPT-5.6 Terra', visibility: 'none', context_window: 272000 },
    ],
  })
  const catalog = parseCodexModelsResponse(response)
  assert.deepEqual(catalog.ids, ['gpt-6-luna', 'gpt-6.1-sol'])
  assert.equal(catalog.facts['gpt-6-luna'].name, 'GPT-6 Luna')
  assert.equal(catalog.facts['gpt-6-luna'].contextWindow, 272000)
  assert.deepEqual(catalog.facts['gpt-6-luna'].inputModalities, ['text', 'image'])
  assert.equal(catalog.facts['gpt-6.1-sol'].contextWindow, 500000)
  assert.equal(catalog.facts['gpt-6-luna'].isDefault, true)
  assert.equal(catalog.facts['gpt-6.1-sol'].isDefault, false)
})

await checkAsync('codex account catalog rejects malformed responses', async () => {
  assert.ok(parseCodexModelsResponse('not json').error)
  assert.deepEqual(parseCodexModelsResponse('{"models":[]}').ids, [])
})

await checkAsync('intersectCatalog drops models the account cannot serve and keeps pi-ai capacities', async () => {
  const account = {
    ids: ['gpt-6-luna', 'gpt-6.1-terra'],
    facts: {
      'gpt-6-luna': { name: 'GPT-6 Luna', contextWindow: 272000, fromAccountCatalog: true, isDefault: true },
      'gpt-6.1-terra': { name: 'GPT-6.1 Terra', contextWindow: 500000, fromAccountCatalog: true },
    },
  }
  const installed = {
    ids: ['gpt-6-luna', 'gpt-5.6-sol'],
    facts: {
      'gpt-6-luna': { name: 'GPT-6 Luna (pi)', contextWindow: 272000, maxOutputTokens: 128000, reasoningEfforts: ['low'], fromInstalledCatalog: true },
      'gpt-5.6-sol': { name: 'GPT-5.6 Sol', contextWindow: 272000, fromInstalledCatalog: true },
    },
  }
  const shared = intersectCatalog(account, installed)
  assert.deepEqual(shared.ids, ['gpt-6-luna'])
  assert.equal(shared.facts['gpt-6-luna'].name, 'GPT-6 Luna')
  assert.equal(shared.facts['gpt-6-luna'].contextWindow, 272000)
  assert.equal(shared.facts['gpt-6-luna'].maxOutputTokens, 128000)
  assert.equal(shared.facts['gpt-6-luna'].reasoningEfforts, null)
  assert.equal(shared.facts['gpt-6-luna'].fromAccountCatalog, true)
  assert.equal(shared.facts['gpt-6-luna'].fromInstalledCatalog, true)
})

await checkAsync('each provider catalog strategy resolves independently', async () => {
  const base = {
    ids: ['account-only', 'shared-model'],
    facts: {
      'account-only': { name: 'Account Only', contextWindow: 100000 },
      'shared-model': { name: 'Shared (account)', contextWindow: 100000 },
    },
  }
  const installed = {
    ids: ['shared-model', 'pi-only'],
    facts: {
      'shared-model': { name: 'Shared (pi)', contextWindow: 200000, maxOutputTokens: 32000 },
      'pi-only': { name: 'Pi Only', contextWindow: 200000 },
    },
  }
  const remote = resolveCatalogByStrategy('remote', base, installed).catalog
  const staticCatalog = resolveCatalogByStrategy('static', base, installed).catalog
  const runtime = resolveCatalogByStrategy('runtime', base, installed).catalog
  const account = resolveCatalogByStrategy('account', base, installed).catalog
  assert.deepEqual(remote.ids, ['account-only', 'shared-model'])
  assert.deepEqual(staticCatalog.ids, ['account-only', 'shared-model'])
  assert.deepEqual(runtime.ids, ['account-only', 'shared-model', 'pi-only'])
  assert.deepEqual(account.ids, ['shared-model'])
  assert.equal(account.facts['shared-model'].name, 'Shared (account)')
  assert.equal(account.facts['shared-model'].contextWindow, 100000)
  assert.equal(account.facts['shared-model'].maxOutputTokens, 32000)
  assert.equal(Object.keys(CATALOG_STRATEGIES).length, 4)
})

await checkAsync('unknown catalog strategy falls back to runtime, never to account intersection', async () => {
  const base = { ids: ['a'], facts: { a: { name: 'A' } } }
  const installed = { ids: ['b'], facts: { b: { name: 'B' } } }
  const catalog = resolveCatalogByStrategy('brand-new-provider', base, installed).catalog
  assert.deepEqual(catalog.ids, ['a', 'b'])
})

await checkAsync('account strategy reports dropped models and fails closed on endpoint failure', async () => {
  const base = { ids: ['a', 'b'], facts: { a: {}, b: {} } }
  const installed = { ids: ['a'], facts: { a: {} } }
  const shared = resolveCatalogByStrategy('account', base, installed)
  assert.deepEqual(shared.catalog.ids, ['a'])
  assert.equal(shared.outcome.level, 'info')
  assert.deepEqual(shared.outcome.detail.dropped, ['b'])

  const failed = resolveCatalogByStrategy('account', { ids: [], facts: {}, error: 'HTTP 401' }, installed)
  // Must NOT union pi-ai built-in models — that is what exposed terra etc.
  assert.deepEqual(failed.catalog.ids, [])
  assert.deepEqual(failed.catalog.facts, {})
  assert.equal(failed.outcome.level, 'warn')
  assert.match(failed.outcome.message, /未暴露任何模型/)
})

check('pi builtin provider registry is complete and every entry declares a valid strategy', () => {
  const ids = PI_BUILTIN_PROVIDERS.map(entry => entry.id)
  assert.equal(ids.length, new Set(ids).size)
  assert.equal(ids.length, 44, 'matches pi builtinProviders() plus google-ai-ultra')
  const strategies = new Set(Object.keys(CATALOG_STRATEGIES))
  for (const entry of PI_BUILTIN_PROVIDERS) {
    assert.ok(strategies.has(entry.catalogSource), `${entry.id} has unknown catalogSource`)
  }
  assert.deepEqual(readyPiProviders().map(entry => entry.id), ['github-copilot', 'openai-codex'])
  assert.equal(getPiProvider('github-copilot').catalogSource, 'remote')
  assert.equal(getPiProvider('openai-codex').catalogSource, 'account')
  assert.equal(getPiProvider('not-a-provider'), null)
})

passed += asyncPassed
console.log(`\nsmoke: ${passed} checks passed${process.exitCode ? ' (with failures)' : ''}`)
process.exit(process.exitCode ?? 0)
