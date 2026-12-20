import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piac-route-'))
process.env.DSH_PI_AI_CONNECTOR_DATA_DIR = tempDir
process.env.NO_PROXY = '*'

const { apply } = await import('../index.js')

const memoryStore = new Map()
const providerRows = new Map()
const savedSelections = []
const webRoutes = new Map()
const disposers = []
const fetchAccountCounts = new Map()

const fakeCredentials = {
  async readRecord(key) { return memoryStore.get(key) },
  async modifyRecord(key, mutate) {
    const next = await mutate(memoryStore.get(key))
    if (next === undefined) return memoryStore.get(key)
    memoryStore.set(key, next)
    return next
  },
  async deleteRecord(key) { memoryStore.delete(key) },
  async listRecords() {
    const VALID = /^[a-z][a-z0-9-]*\/[a-z][a-z0-9-]*$/
    return [...memoryStore.keys()].map(key => {
      if (!VALID.test(key)) throw new TypeError(`invalid key "${key}"`)
      return { key, kind: memoryStore.get(key)?.kind }
    })
  },
}

const fakePiAiProviders = {
  register(id, profile) {
    providerRows.set(id, profile)
    return () => { if (providerRows.get(id) === profile) providerRows.delete(id) }
  },
}

const fakeAdm = {
  currentSelection() { return savedSelections.at(-1) ?? null },
  async saveSelection(sel) { savedSelections.push(sel) },
}

const fakeLlm = {
  listConfigurableProviders: () => [
    { provider: 'openai-codex', settingsNs: 'llm-pi-ai' },
    { provider: 'codex-late', settingsNs: 'llm-pi-ai' },
    { provider: 'github-copilot', settingsNs: 'llm-pi-ai' },
  ],
  discoverModels: async () => [
    { id: 'discovered-model', name: 'Discovered Model', contextWindow: 111000, maxTokens: 22000, inputModalities: ['text'] },
  ],
  async resolveModelInfo(provider, model) {
    // codex-late supports "medium", so no reasoning reconciliation happens and
    // the only way a display name reaches the profile is a catalog-driven
    // re-registration.
    const efforts = provider === 'codex-late'
      ? ['low', 'medium', 'high']
      : (model === 'm-default' || model === 'discovered-model' ? ['low', 'high'] : ['low', 'medium', 'high'])
    return {
      provider,
      id: model,
      name: model,
      reasoning: {
        efforts: efforts.map(id => ({ id, name: id })),
        defaultEffort: 'low',
      },
    }
  },
}

const ctx = {
  piAiProviders: fakePiAiProviders,
  get(name) {
    if (name === 'credentials') return fakeCredentials
    if (name === 'agentDefaultModel') return fakeAdm
    if (name === 'llm') return fakeLlm
    return undefined
  },
  emit() {},
  logger: { info() {}, warn() {}, error() {} },
  effect(fn) { const d = fn(); if (typeof d === 'function') disposers.push(d) },
  inject(_deps, fn) {
    fn({
      effect(fn2) { const d = fn2(); if (typeof d === 'function') disposers.push(d) },
      webServer: { register: def => { webRoutes.set(def.path, def.handler); return () => webRoutes.delete(def.path) } },
    })
  },
}

const makeFakeAdapter = (id, displayName, modelsByRefresh, options = {}) => ({
  id,
  slug: id,
  displayName,
  shortName: displayName,
  authMethods: options.apiKey ? ['api-key'] : ['device-code'],
  ...(options.catalogSource ? { catalogSource: options.catalogSource } : {}),
  ...(options.apiKey ? {
    startApiKeyAuth({ key, label }) {
      return { type: 'api_key', key, loginHint: label || `${id}-key` }
    },
    ...(options.probe ? {
      probeAvailability: true,
      probeGoogleModels: async ids => {
        const availableIds = []
        const unavailable = new Map()
        const inconclusiveIds = []
        for (const id of ids) {
          if (options.probe.available.includes(id)) availableIds.push(id)
          else if (options.probe.eligibility.includes(id)) unavailable.set(id, '该模型不再对新账号开放')
          else inconclusiveIds.push(id)
        }
        return { availableIds, unavailable, inconclusiveIds }
      },
    } : {}),
  } : {}),
  async startAuth() {
    return { userCode: 'ABCD-1234', verificationUri: 'https://example.com/device', authData: {} }
  },
  async completeAuth() {
    return { type: 'oauth', refresh: `rft_${id}_1`, access: `acc_${id}_1`, expires: Date.now() + 3_600_000 }
  },
  async reexchangeGrant(grant) {
    return { ...grant, expires: Date.now() + 3_600_000 }
  },
  async fetchAccount(grant) {
    fetchAccountCounts.set(id, (fetchAccountCounts.get(id) ?? 0) + 1)
    const login = grant.refresh === 'rft_alice' ? 'alice' : (grant.refresh.includes('empty') ? 'free-user' : (grant.refresh === 'rft_codex_dev' ? 'dev' : `${id}-user`))
    return {
      login,
      plan: 'pro',
      planName: 'Pro',
      endpoint: `https://api.${id}.test`,
      meters: [{ id: 'primary', label: 'Primary', kind: 'percent', entitlement: 100, remaining: 90, percentRemaining: 90, hasQuota: true }],
      fetchedAt: Date.now(),
    }
  },
  async fetchCatalog(grant) {
    const ids = modelsByRefresh[grant.refresh] ?? ['m-default', 'm-alt']
    const facts = Object.fromEntries(ids.map((m, i) => [m, {
      name: `Display ${m.toUpperCase()}`,
      inputModalities: ['text', 'image'],
      isDefault: i === 0,
      // The default model deliberately omits "medium" to emulate a model that
      // cannot serve the connector's hardcoded global default.
      reasoningEfforts: m === 'm-default' ? ['low', 'high'] : ['low', 'medium', 'high'],
      contextWindow: 200000,
      maxOutputTokens: 64000,
    }]))
    return { ids, facts }
  },
  async verify(grant) {
    const catalog = await this.fetchCatalog(grant)
    return { endpoint: `https://api.${id}.test`, tokenExpiresInSec: 3600, catalog, catalogOk: true }
  },
})

const adapters = [
  makeFakeAdapter('github-copilot', 'GitHub Copilot', { rft_empty: [] }, { catalogSource: 'remote' }),
  makeFakeAdapter('openai-codex', 'OpenAI Codex', {}),
  makeFakeAdapter('codex-late', 'Codex Late', {}),
  // slug 互为前缀：acct-codex- 是 acct-codex-late- 的前缀，回归归档归属校验。
  makeFakeAdapter('codex', 'Codex', {}),
  makeFakeAdapter('pi-static', 'Pi Static', {}, { catalogSource: 'static' }),
  makeFakeAdapter('pi-runtime', 'Pi Runtime', {}, { catalogSource: 'runtime' }),
  makeFakeAdapter('key-provider', 'Key Provider', {}, { apiKey: true, catalogSource: 'runtime', probe: { available: ['discovered-model'], eligibility: [] } }),
  // 全部候选被探测剔除：路由只保留可用模型（fail-closed，撤路由）。
  makeFakeAdapter('key-probe-filter', 'Key Probe Filter', {}, { apiKey: true, catalogSource: 'runtime', probe: { available: [], eligibility: ['discovered-model'] } }),
]

// TTL 设短：让「快照路径触发额度刷新」在测试里可观测（生产由 apply 默认 2 分钟兜底）。
apply(ctx, { adapters, quotaTtlMs: 0 })

const server = http.createServer((req, res) => {
  const handler = webRoutes.get(req.url)
  if (!handler) { res.statusCode = 404; res.end(); return }
  handler(req, res)
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const baseUrl = `http://127.0.0.1:${server.address().port}`

const getStatus = async () => {
  const res = await fetch(`${baseUrl}/plugins/dsh-ai-subscription/status`)
  return { status: res.status, json: await res.json() }
}

let mutateKey = (await getStatus()).json.mutateKey
const postAction = async body => {
  const res = await fetch(`${baseUrl}/plugins/dsh-ai-subscription/action`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-dsh-ai-subscription-key': mutateKey },
    body: JSON.stringify(body),
  })
  const json = await res.json()
  if (json.snapshot?.mutateKey) mutateKey = json.snapshot.mutateKey
  return json
}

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

const s0 = await getStatus()
check('status returns both registered OAuth providers', () => {
  assert.equal(s0.status, 200)
  assert.deepEqual(s0.json.providerOrder, ['github-copilot', 'openai-codex', 'codex-late', 'codex', 'pi-static', 'pi-runtime', 'key-provider', 'key-probe-filter'])
})

check('status exposes the pi builtin provider registry with ready/WIP status', () => {
  assert.ok(Array.isArray(s0.json.piProviders))
  assert.ok(s0.json.piProviders.length >= 40)
  const ready = s0.json.piProviders.filter(p => p.support === 'ready').map(p => p.id)
  assert.deepEqual(ready, ['github-copilot', 'openai-codex', 'openai', 'google'])
  assert.ok(s0.json.piProviders.some(p => p.id === 'kimi-coding' && p.support === 'wip'))
})

// Seed two Copilot accounts (one normal, one 0-model) and one Codex account
memoryStore.set('dsh-pi-ai-connector/acct-github-copilot-alice', {
  kind: 'grant',
  payload: {
    grant: { type: 'oauth', refresh: 'rft_alice', access: 'acc_alice', expires: Date.now() + 3_600_000, availableModelIds: ['m-default', 'm-alt'] },
    meta: { providerId: 'github-copilot', login: 'alice', plan: 'Pro', catalogIds: ['m-default', 'm-alt'], lastUsedAt: 200 },
  },
})
memoryStore.set('dsh-pi-ai-connector/acct-github-copilot-free-user', {
  kind: 'grant',
  payload: {
    grant: { type: 'oauth', refresh: 'rft_empty', access: 'acc_empty', expires: Date.now() + 3_600_000 },
    meta: { providerId: 'github-copilot', login: 'free-user', plan: 'Free', catalogIds: [], lastUsedAt: 100 },
  },
})
memoryStore.set('dsh-pi-ai-connector/acct-openai-codex-dev', {
  kind: 'grant',
  payload: {
    grant: { type: 'oauth', refresh: 'rft_codex_dev', access: 'acc_codex_dev', expires: Date.now() + 3_600_000, accountId: 'acc_1', availableModelIds: ['m-default', 'm-alt'] },
    meta: { providerId: 'openai-codex', login: 'dev', plan: 'ChatGPT Pro', catalogIds: ['m-default', 'm-alt'], lastUsedAt: 300 },
  },
})
memoryStore.set('dsh-pi-ai-connector/acct-codex-late-late', {
  kind: 'grant',
  payload: {
    grant: { type: 'oauth', refresh: 'rft_codex_late', access: 'acc_codex_late', expires: Date.now() + 3_600_000, availableModelIds: ['m-default', 'm-alt'] },
    meta: { providerId: 'codex-late', login: 'late', plan: 'ChatGPT Pro', catalogIds: ['m-default', 'm-alt'], lastUsedAt: 400 },
  },
})
for (const [id, login, refresh] of [
  ['pi-static', 'pi-static-user', 'rft_pi_static_1'],
  ['pi-runtime', 'pi-runtime-user', 'rft_pi_runtime_1'],
]) {
  memoryStore.set(`dsh-pi-ai-connector/acct-${id}-${login}`, {
    kind: 'grant',
    payload: {
      grant: { type: 'oauth', refresh, access: `acc_${id}_1`, expires: Date.now() + 3_600_000, availableModelIds: ['m-default', 'm-alt'] },
      meta: { providerId: id, login, plan: 'Pro', catalogIds: ['m-default', 'm-alt'], lastUsedAt: 500 },
    },
  })
}

const sw1 = await postAction({ providerId: 'github-copilot', action: 'account-switch', login: 'alice', activateProvider: true })
check('switch copilot to alice registers route and activates provider', () => {
  assert.equal(sw1.status, 'ok')
  assert.equal(sw1.snapshot.providers['github-copilot'].activeLogin, 'alice')
  assert.equal(providerRows.has('github-copilot'), true)
  assert.equal(savedSelections.at(-1)?.provider, 'github-copilot')
})

const swCodex = await postAction({ providerId: 'openai-codex', action: 'account-switch', login: 'dev', activateProvider: true })
check('switch codex to dev isolates from copilot and registers openai-codex route', () => {
  assert.equal(swCodex.status, 'ok')
  assert.equal(swCodex.snapshot.providers['openai-codex'].activeLogin, 'dev')
  assert.equal(swCodex.snapshot.providers['github-copilot'].activeLogin, 'alice')
  assert.equal(providerRows.has('openai-codex'), true)
  assert.equal(providerRows.has('github-copilot'), true)
  assert.equal(savedSelections.at(-1)?.provider, 'openai-codex')
})

// Let the post-switch catalog refresh and the async reasoning reconciliation settle.
await new Promise(resolve => setTimeout(resolve, 50))
const statusAfterRefresh = await getStatus()

check('core merges installed catalog by default but skips remote-source providers', () => {
  const codexIds = statusAfterRefresh.json.providers['openai-codex']?.models?.ids ?? []
  const copilotIds = statusAfterRefresh.json.providers['github-copilot']?.models?.ids ?? []
  assert.ok(codexIds.includes('discovered-model'))
  assert.ok(!copilotIds.includes('discovered-model'))
})
check('status snapshot no longer carries diagnostics (moved to a dedicated route)', () => {
  assert.equal(statusAfterRefresh.json.providers['openai-codex']?.diagnostics, undefined)
})
const diagRes = await fetch(`${baseUrl}/plugins/dsh-ai-subscription/diagnostics/openai-codex`)
const diagJson = await diagRes.json()
check('dedicated diagnostics route serves the bounded event ring', () => {
  assert.equal(diagRes.status, 200)
  const events = diagJson.events
  assert.ok(Array.isArray(events))
  assert.ok(events.some(e => e.level === 'info' && e.message.includes('已同步 pi-ai 内置目录')))
})
check('new catalog models are enabled in the route even when the saved grant is older', () => {
  const profile = providerRows.get('openai-codex')
  const ids = (profile?.models ?? []).map(m => m.id)
  assert.ok(ids.includes('discovered-model'))
  assert.ok(ids.includes('m-default'))
})
check('new catalog models are written into the enabled model list', () => {
  const codexGrant = memoryStore.get('dsh-pi-ai-connector/acct-openai-codex-dev')?.payload?.grant
  assert.ok(codexGrant?.availableModelIds?.includes('discovered-model'))
  const copilotGrant = memoryStore.get('dsh-pi-ai-connector/acct-github-copilot-alice')?.payload?.grant
  assert.ok(copilotGrant?.availableModelIds)
  assert.ok(!copilotGrant.availableModelIds.includes('discovered-model'))
})

check('registered route declares per-model reasoning efforts from catalog facts', () => {
  const profile = providerRows.get('openai-codex')
  assert.ok(profile?.models?.length > 0)
  assert.deepEqual(profile.models[0].reasoningEfforts, { low: 'low', high: 'high' })
  assert.equal(profile.models[0].contextWindow, 200000)
})

check('registered route carries display name and input modalities from catalog facts', () => {
  const profile = providerRows.get('openai-codex')
  assert.equal(profile.models[0].name, 'Display M-DEFAULT')
  assert.deepEqual(profile.models[0].input, ['text', 'image'])
})

const swLate = await postAction({ providerId: 'codex-late', action: 'account-switch', login: 'late' })
await new Promise(resolve => setTimeout(resolve, 50))
check('late catalog refresh re-registers the profile with display names', () => {
  assert.equal(swLate.status, 'ok')
  const profile = providerRows.get('codex-late')
  assert.ok(profile)
  assert.equal(profile.reasoning, 'medium')
  assert.equal(profile.models[0].name, 'Display M-DEFAULT')
})

check('route reasoning converges to a level the model actually supports', () => {
  assert.equal(providerRows.get('openai-codex')?.reasoning, 'low')
})

const swStatic = await postAction({ providerId: 'pi-static', action: 'account-switch', login: 'pi-static-user' })
await new Promise(resolve => setTimeout(resolve, 30))
const swRuntime = await postAction({ providerId: 'pi-runtime', action: 'account-switch', login: 'pi-runtime-user' })
await new Promise(resolve => setTimeout(resolve, 30))
const afterStrategies = await getStatus()
check('static and runtime providers keep their own catalog strategy on the same installed catalog', () => {
  assert.equal(swStatic.status, 'ok')
  assert.equal(swRuntime.status, 'ok')
  const staticIds = afterStrategies.json.providers['pi-static']?.models?.ids ?? []
  const runtimeIds = afterStrategies.json.providers['pi-runtime']?.models?.ids ?? []
  const codexIds = afterStrategies.json.providers['openai-codex']?.models?.ids ?? []
  assert.ok(!staticIds.includes('discovered-model'), 'static catalog must not merge pi-ai discovery')
  assert.ok(runtimeIds.includes('discovered-model'), 'runtime catalog must merge pi-ai discovery')
  assert.ok(codexIds.includes('discovered-model'), 'default catalog must still merge pi-ai discovery')
})

check('agent selection never carries the unsupported global default', () => {
  const last = savedSelections.at(-1)
  assert.equal(last.provider, 'openai-codex')
  assert.equal(last.reasoningEffort, 'low')
})

const swEmpty = await postAction({ providerId: 'github-copilot', action: 'account-switch', login: 'free-user' })
check('switch copilot to 0-model account withdraws github-copilot route without affecting openai-codex', () => {
  assert.equal(swEmpty.status, 'ok')
  assert.equal(swEmpty.snapshot.providers['github-copilot'].activeLogin, 'free-user')
  assert.equal(providerRows.has('github-copilot'), false)
  assert.equal(providerRows.has('openai-codex'), true)
})

const actEmpty = await postAction({ providerId: 'github-copilot', action: 'activate-provider' })
check('activate-provider refuses on 0-model account', () => {
  assert.equal(actEmpty.status, 'error')
})

// Duplicate refresh rejection
memoryStore.set('dsh-pi-ai-connector/acct-github-copilot-dup', {
  kind: 'grant',
  payload: {
    grant: { type: 'oauth', refresh: 'rft_alice', access: 'acc_dup', expires: Date.now() + 3_600_000 },
    meta: { providerId: 'github-copilot', login: 'dup', plan: 'Pro', catalogIds: ['m-default'], lastUsedAt: 50 },
  },
})
const swDup = await postAction({ providerId: 'github-copilot', action: 'account-switch', login: 'dup' })
check('account-switch refuses duplicate refresh token with 409', () => {
  assert.equal(swDup.status, 'error')
  assert.match(swDup.error, /@dup.*@alice/)
})

// Provider-level disable / enable
const dis = await postAction({ providerId: 'openai-codex', action: 'provider-toggle', enabled: false })
check('provider-toggle disable withdraws route and reports disabled', () => {
  assert.equal(dis.status, 'ok')
  assert.equal(dis.snapshot.providers['openai-codex'].enabled, false)
  assert.equal(providerRows.has('openai-codex'), false)
  assert.equal(providerRows.has('github-copilot'), false)
})
check('provider disable persists to preferences.json', () => {
  const prefs = JSON.parse(fs.readFileSync(path.join(tempDir, 'preferences.json'), 'utf8'))
  assert.equal(prefs.providers['openai-codex'].disabled, true)
})
const en = await postAction({ providerId: 'openai-codex', action: 'provider-toggle', enabled: true })
await new Promise(resolve => setTimeout(resolve, 50))
check('provider-toggle enable re-registers route with grant kept', () => {
  assert.equal(en.status, 'ok')
  assert.equal(en.snapshot.providers['openai-codex'].enabled, true)
  assert.equal(en.snapshot.providers['openai-codex'].activeLogin, 'dev')
  assert.equal(providerRows.has('openai-codex'), true)
})
check('provider disable does not touch credentials or accounts', () => {
  assert.ok(memoryStore.get('dsh-pi-ai-connector/acct-openai-codex-dev'), 'codex account archive kept')
})

// Account-level disable / enable（语义分层于 provider-toggle：只关停单个账号）
const disDev = await postAction({ providerId: 'openai-codex', action: 'account-toggle', login: 'dev', enabled: false })
check('account-toggle disable deactivates only the account and keeps provider enabled', () => {
  assert.equal(disDev.status, 'ok')
  const codex = disDev.snapshot.providers['openai-codex']
  assert.equal(codex.enabled, true, 'provider stays enabled')
  assert.equal(codex.activeLogin, null, 'active credential withdrawn')
  assert.equal(codex.accounts.find(a => a.login === 'dev')?.disabled, true, 'account row carries the disabled flag')
  assert.equal(providerRows.has('openai-codex'), false, 'route withdrawn without an active account')
})
check('account disable persists to preferences.json', () => {
  const prefs = JSON.parse(fs.readFileSync(path.join(tempDir, 'preferences.json'), 'utf8'))
  assert.deepEqual(prefs.providers['openai-codex'].disabledAccounts, ['dev'])
})
const swDisabled = await postAction({ providerId: 'openai-codex', action: 'account-switch', login: 'dev' })
check('account-switch refuses a disabled account with 409', () => {
  assert.equal(swDisabled.status, 'error')
  assert.match(swDisabled.error, /已停用/)
})
const enDev = await postAction({ providerId: 'openai-codex', action: 'account-toggle', login: 'dev', enabled: true })
check('account-toggle enable clears the flag and keeps the archive', () => {
  assert.equal(enDev.status, 'ok')
  assert.equal(enDev.snapshot.providers['openai-codex'].accounts.find(a => a.login === 'dev')?.disabled, undefined)
  assert.ok(memoryStore.get('dsh-pi-ai-connector/acct-openai-codex-dev'), 'account archive kept')
})
const swBack = await postAction({ providerId: 'openai-codex', action: 'account-switch', login: 'dev' })
check('switching back to the re-enabled account re-registers the route', () => {
  assert.equal(swBack.status, 'ok')
  assert.equal(swBack.snapshot.providers['openai-codex'].activeLogin, 'dev')
  assert.equal(providerRows.has('openai-codex'), true)
})

// Fix 1 回归：/status 快照路径必须触发过期额度刷新，否则面板永远停在首次登录的值。
const codexFetchesBefore = fetchAccountCounts.get('openai-codex') ?? 0
await getStatus()
await new Promise(resolve => setTimeout(resolve, 20))
const codexFetchesAfter = fetchAccountCounts.get('openai-codex') ?? 0
check('status snapshot triggers stale quota refresh so the panel can update', () => {
  assert.ok(
    codexFetchesAfter > codexFetchesBefore,
    `expected fetchAccount to be called by /status (before=${codexFetchesBefore}, after=${codexFetchesAfter})`,
  )
})

// API Key 登录路径：login-api-key 落库为 DSH 原生 {kind:'api-key', key} 记录，
// 快照 usable、路由注册、重复 Key 拒绝。
const prefixStatus = await getStatus()
check('provider with prefix slug does not steal another provider archive', () => {
  const codexAccounts = prefixStatus.json.providers['codex'].accounts
  assert.equal(codexAccounts.some(a => a.login === 'dev'), false, 'acct-codex-late archive leaked into codex')
  assert.equal(codexAccounts.length, 0)
})

const addKey = await postAction({ providerId: 'key-provider', action: 'login-api-key', key: 'sk-test-abc-123', label: 'work' })
check('login-api-key stores a native api-key record and registers the route', () => {
  assert.equal(addKey.status, 'ok')
  assert.equal(addKey.snapshot.providers['key-provider'].record.usable, true)
  assert.equal(addKey.snapshot.providers['key-provider'].record.summary?.hasKey, true)
  assert.equal(providerRows.has('key-provider'), true)
})
const storedKeyRecord = memoryStore.get('llm-pi-ai/key-provider')
check('api-key credential is stored in the DSH native shape', () => {
  assert.equal(storedKeyRecord?.kind, 'api-key')
  assert.equal(storedKeyRecord?.key, 'sk-test-abc-123')
})
const addDupKey = await postAction({ providerId: 'key-provider', action: 'login-api-key', key: 'sk-test-abc-123', label: 'dup' })
check('duplicate api-key identity is rejected with 409', () => {
  assert.equal(addDupKey.status, 'error')
  assert.match(String(addDupKey.error), /409|已存在|重复/)
})
const keyStatus = await getStatus()
check('api-key account appears in the account list as active', () => {
  const accounts = keyStatus.json.providers['key-provider'].accounts
  assert.equal(accounts.some(a => a.login === 'work' && a.active), true)
})
const keyRefresh = await postAction({ providerId: 'key-provider', action: 'refresh' })
check('refresh on api-key provider does not throw', () => {
  assert.equal(keyRefresh.status, 'ok')
})

// 探测过滤：路由仅保留账号可用模型。key-provider 的探测放行 discovered-model；
// key-probe-filter 全部剔除（fail-closed，撤路由）。
const keyModels = await getStatus()
check('probe keeps account-available models on the route', () => {
  assert.deepEqual(keyModels.json.providers['key-provider'].models.ids, ['discovered-model'])
})
const addFilteredKey = await postAction({ providerId: 'key-probe-filter', action: 'login-api-key', key: 'sk-filter-1', label: 'probe' })
check('probe filters out all unavailable models and withdraws the route', () => {
  assert.equal(addFilteredKey.status, 'ok')
  assert.deepEqual(addFilteredKey.snapshot.providers['key-probe-filter'].models.ids, [])
  assert.equal(providerRows.has('key-probe-filter'), false)
})

for (const d of disposers) { try { d() } catch {} }
await new Promise(resolve => server.close(resolve))
fs.rmSync(tempDir, { recursive: true, force: true })
delete process.env.DSH_PI_AI_CONNECTOR_DATA_DIR

console.log(`\nroute-test: ${passed} checks passed${process.exitCode ? ' (with failures)' : ''}`)
process.exit(process.exitCode ?? 0)
