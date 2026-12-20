/**
 * dsh-ai-subscription — Unified OAuth subscription connector for DSH pi-ai.
 *
 * Manages multiple OAuth subscription providers (GitHub Copilot, OpenAI Codex, ...)
 * through a single Cordis plugin with per-provider multi-account vaults,
 * generation-locked state machines, and unified /status + /action HTTP routes.
 */

import fs from 'node:fs'
import path from 'node:path'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { resolveDataDir } from './core/paths.js'
import { loadAllPreferences } from './core/prefs.js'
import { loadAllCache } from './core/cache.js'
import { PI_BUILTIN_PROVIDERS } from './core/pi-providers.js'
import { createProviderRuntime, HttpError, sanitizeMessage } from './core/provider-runtime.js'
import { githubCopilotAdapter } from './providers/github-copilot.js'
import { openaiCodexAdapter } from './providers/openai-codex.js'
import { googleApiKeyAdapter, openaiApiKeyAdapter } from './providers/api-key.js'

export const name = 'dsh-ai-subscription'
export const inject = ['credentials', 'piAiProviders']

const ROUTE_BASE = '/plugins/dsh-ai-subscription'
const STATUS_PATH = `${ROUTE_BASE}/status`
const ACTION_PATH = `${ROUTE_BASE}/action`
const DIAGNOSTICS_BASE = `${ROUTE_BASE}/diagnostics`
const BODY_LIMIT = 16 * 1024

const PLUGIN_VERSION = (() => {
  try {
    return JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version ?? null
  } catch {
    return null
  }
})()

export const DEFAULT_ADAPTERS = [githubCopilotAdapter, openaiCodexAdapter, openaiApiKeyAdapter, googleApiKeyAdapter]

function isLoopback(req) {
  const host = req.headers.host
  if (typeof host !== 'string' || !/^(localhost|127(?:\.\d{1,3}){3}|\[::1\])(?::\d+)?$/i.test(host)) return false
  const origin = req.headers.origin
  if (origin !== undefined && !/^https?:\/\/(localhost|127(?:\.\d{1,3}){3}|\[::1\])(?::\d+)?$/i.test(String(origin))) return false
  return true
}

function readBody(req, limit = BODY_LIMIT) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let total = 0
    req.on('data', chunk => {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      total += buffer.length
      if (total > limit) {
        reject(new HttpError(413, '请求体过大'))
        try { req.destroy() } catch {}
        return
      }
      chunks.push(buffer)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function sendJson(res, status, payload) {
  if (res.headersSent) return
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(payload))
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a ?? ''))
  const right = Buffer.from(String(b ?? ''))
  if (left.length !== right.length) return false
  return timingSafeEqual(left, right)
}

export function apply(ctx, config = {}) {
  const mutateKey = randomBytes(24).toString('hex')
  const dataDir = (() => {
    try { return resolveDataDir() } catch { return undefined }
  })()
  const sharedState = {
    allPrefs: loadAllPreferences(dataDir),
    allCache: loadAllCache(dataDir),
  }

  const adapters = Array.isArray(config?.adapters) && config.adapters.length > 0 ? config.adapters : DEFAULT_ADAPTERS
  const runtimes = new Map()
  for (const adapter of adapters) {
    runtimes.set(adapter.id, createProviderRuntime({
      ctx, adapter, dataDir, sharedState,
      // 测试可用短 TTL 验证联动；生产默认 2 分钟。
      quotaTtlMs: config?.quotaTtlMs,
    }))
  }

  const buildFullSnapshot = async () => {
    const providers = {}
    const order = []
    for (const [id, runtime] of runtimes) {
      order.push(id)
      providers[id] = await runtime.buildSnapshot()
    }
    return {
      version: PLUGIN_VERSION,
      mutateKey,
      providerOrder: order,
      providers,
      piProviders: PI_BUILTIN_PROVIDERS,
    }
  }

  const statusHandler = (req, res) => {
    if (req.method !== 'GET') { res.statusCode = 405; res.end(); return }
    if (!isLoopback(req)) { res.statusCode = 403; res.end(); return }
    void buildFullSnapshot().then(
      snapshot => sendJson(res, 200, snapshot),
      error => {
        ctx.logger?.warn?.('dsh-ai-subscription: status route failed', sanitizeMessage(error))
        sendJson(res, 500, { error: '读取状态失败' })
      },
    )
  }

  const actionHandler = async (req, res) => {
    if (req.method !== 'POST') { res.statusCode = 405; res.end(); return }
    if (!isLoopback(req)) { res.statusCode = 403; res.end(); return }
    try {
      const raw = await readBody(req)
      let body
      try { body = JSON.parse(raw || '{}') } catch { throw new HttpError(400, '请求 JSON 无效') }
      if (!safeEqual(req.headers['x-dsh-ai-subscription-key'], mutateKey)) {
        res.statusCode = 403
        res.end()
        return
      }
      const providerId = typeof body?.providerId === 'string' && body.providerId.trim()
        ? body.providerId.trim()
        : adapters[0]?.id
      const runtime = runtimes.get(providerId)
      if (!runtime) throw new HttpError(404, `未知提供商: ${providerId}`)
      const result = await runtime.dispatchAction(body)
      const snapshot = await buildFullSnapshot()
      sendJson(res, 200, { status: 'ok', providerId, ...result, snapshot })
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500
      if (!(error instanceof HttpError)) {
        ctx.logger?.warn?.('dsh-ai-subscription: action failed', sanitizeMessage(error))
      }
      sendJson(res, status, { status: 'error', error: sanitizeMessage(error) })
    }
  }

  /** 诊断事件环单独成路由：不进 /status 快照，避免后台事件常态触发前端全页重渲染。 */
  const diagnosticsHandler = providerId => (req, res) => {
    if (req.method !== 'GET') { res.statusCode = 405; res.end(); return }
    if (!isLoopback(req)) { res.statusCode = 403; res.end(); return }
    const runtime = runtimes.get(providerId)
    sendJson(res, 200, {
      status: 'ok',
      version: PLUGIN_VERSION,
      providerId,
      events: runtime ? runtime.diagnosticsSnapshot() : [],
    })
  }

  for (const runtime of runtimes.values()) {
    void runtime.bootstrap().catch(error => {
      ctx.logger?.warn?.(`dsh-ai-subscription[${runtime.providerId}]: bootstrap failed`, sanitizeMessage(error))
    })
  }

  ctx.inject(['webServer'], webCtx => {
    if (!webCtx?.webServer || typeof webCtx.webServer.register !== 'function') return
    webCtx.effect(() => {
      const disposeStatus = webCtx.webServer.register({ kind: 'exact', path: STATUS_PATH, handler: statusHandler })
      const disposeAction = webCtx.webServer.register({ kind: 'exact', path: ACTION_PATH, handler: actionHandler })
      const disposeDiag = [...runtimes.keys()].map(id =>
        webCtx.webServer.register({ kind: 'exact', path: `${DIAGNOSTICS_BASE}/${id}`, handler: diagnosticsHandler(id) }))
      return () => {
        try { disposeStatus() } catch {}
        try { disposeAction() } catch {}
        for (const dispose of disposeDiag) { try { dispose() } catch {} }
      }
    }, 'dsh-ai-subscription: web routes')
  })

  ctx.effect(() => () => {
    for (const runtime of runtimes.values()) runtime.dispose()
  })
}

export default { name, inject, apply }
