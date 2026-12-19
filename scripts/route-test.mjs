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

const ctx = {
  piAiProviders: fakePiAiProviders,
  get(name) {
    if (name === 'credentials') return fakeCredentials
    if (name === 'agentDefaultModel') return fakeAdm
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

const makeFakeAdapter = (id, displayName, modelsByRefresh) => ({
  id,
  slug: id,
  displayName,
  shortName: displayName,
  authMethods: ['device-code'],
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
    return { ids, facts: Object.fromEntries(ids.map((m, i) => [m, { name: m, isDefault: i === 0 }])) }
  },
  async verify(grant) {
    const catalog = await this.fetchCatalog(grant)
    return { endpoint: `https://api.${id}.test`, tokenExpiresInSec: 3600, catalog, catalogOk: true }
  },
})

const adapters = [
  makeFakeAdapter('github-copilot', 'GitHub Copilot', { rft_empty: [] }),
  makeFakeAdapter('openai-codex', 'OpenAI Codex', {}),
]

apply(ctx, { adapters })

const server = http.createServer((req, res) => {
  const handler = webRoutes.get(req.url)
  if (!handler) { res.statusCode = 404; res.end(); return }
  handler(req, res)
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const baseUrl = `http://127.0.0.1:${server.address().port}`

const getStatus = async () => {
  const res = await fetch(`${baseUrl}/plugins/dsh-pi-ai-connector/status`)
  return { status: res.status, json: await res.json() }
}

let mutateKey = (await getStatus()).json.mutateKey
const postAction = async body => {
  const res = await fetch(`${baseUrl}/plugins/dsh-pi-ai-connector/action`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-dsh-pi-ai-connector-key': mutateKey },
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
  assert.deepEqual(s0.json.providerOrder, ['github-copilot', 'openai-codex'])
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

for (const d of disposers) { try { d() } catch {} }
await new Promise(resolve => server.close(resolve))
fs.rmSync(tempDir, { recursive: true, force: true })
delete process.env.DSH_PI_AI_CONNECTOR_DATA_DIR

console.log(`\nroute-test: ${passed} checks passed${process.exitCode ? ' (with failures)' : ''}`)
process.exit(process.exitCode ?? 0)
