import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { loadAllPreferences, saveProviderPreferences, getProviderPreferences, selectEnabledModelIds } from '../core/prefs.js'
import { loadAllCache, persistAllCache, sanitizeAccountView } from '../core/cache.js'
import { archiveRecordKey, activeMirrorKey, piAiRecordKey } from '../core/vault.js'
import { baseUrlFromToken, normalizeDomain } from '../providers/github-copilot.js'
import { extractCodexIdentity } from '../providers/openai-codex.js'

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

console.log(`\nsmoke: ${passed} checks passed${process.exitCode ? ' (with failures)' : ''}`)
process.exit(process.exitCode ?? 0)
