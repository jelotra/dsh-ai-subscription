/**
 * Per-key model availability probe for the Google Gemini API.
 *
 * Google exposes no quota/eligibility endpoint for API keys (verified against
 * the official docs and community reports), so the only reliable way to know
 * whether a key can actually serve a model is to call it. `countTokens` is
 * free, generates nothing, and answers availability for text models; models
 * that don't support countTokens (image/TTS/embedding) fall back to a minimal
 * `generateContent` probe with maxOutputTokens=1.
 *
 * Verdicts:
 *   - 2xx                          -> available
 *   - 404 + "no longer available"  -> unavailable (account eligibility)
 *   - 404/403 ambiguous            -> generateContent probe decides
 *   - network errors / 5xx / 429   -> inconclusive (model is KEPT — a network
 *     blip must not silently delete models from the route)
 *
 * Transport: the host's Node fetch ignores the Windows system proxy, so direct
 * requests to generativelanguage.googleapis.com hang and every verdict becomes
 * inconclusive. The default transport therefore routes through the system
 * proxy (read from the registry) with a plain CONNECT tunnel, built on node
 * built-ins only — no undici dependency is available inside the plugin.
 */

import net from 'node:net'
import tls from 'node:tls'
import { execFileSync } from 'node:child_process'

const PROBE_TTL_MS = 5 * 60_000
// 不确定（网络类）结果的缓存很短：网络恢复后下一轮目录刷新立即重探，
// 而 available/unavailable 的判定缓存保持 5 分钟。
const INCONCLUSIVE_TTL_MS = 60_000
const PROBE_CACHE_LIMIT = 512
const PROBE_INTERVAL_MS = 50
const PROBE_TIMEOUT_MS = 12_000
const CONNECTIVITY_TIMEOUT_MS = 6_000

// module-level cache: "<apiKeyHash>\u0000<modelId>" -> { at, verdict, reason }
const verdictCache = new Map()

function cacheKeyOf(apiKey, modelId) {
  let hash = 0
  const source = String(apiKey ?? '')
  for (let i = 0; i < source.length; i++) hash = (hash * 31 + source.charCodeAt(i)) >>> 0
  return `${hash}\u0000${modelId}`
}

function cachedVerdict(apiKey, modelId) {
  const hit = verdictCache.get(cacheKeyOf(apiKey, modelId))
  if (!hit) return null
  const ttl = hit.verdict === 'inconclusive' ? INCONCLUSIVE_TTL_MS : PROBE_TTL_MS
  if (Date.now() - hit.at < ttl) return hit
  verdictCache.delete(cacheKeyOf(apiKey, modelId))
  return null
}

function storeVerdict(apiKey, modelId, verdict, reason = null) {
  const ttl = verdict === 'inconclusive' ? INCONCLUSIVE_TTL_MS : PROBE_TTL_MS
  verdictCache.set(cacheKeyOf(apiKey, modelId), { at: Date.now(), verdict, reason, ttl })
  while (verdictCache.size > PROBE_CACHE_LIMIT) {
    verdictCache.delete(verdictCache.keys().next().value)
  }
}

export function resetProbeCacheForTests() {
  verdictCache.clear()
}

function defaultFetch(url, init) {
  // Node 22+ has global fetch; keep the indirection so tests can inject.
  return fetch(url, init)
}

// ---- Windows system proxy transport ---------------------------------------

let systemProxyCache
function readWindowsSystemProxy() {
  if (systemProxyCache !== undefined) return systemProxyCache
  try {
    const base = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'
    const enableOut = execFileSync('reg', ['query', base, '/v', 'ProxyEnable'], { timeout: 3000 }).toString()
    if (!/0x1\b/.test(enableOut)) {
      systemProxyCache = null
      return systemProxyCache
    }
    const serverOut = execFileSync('reg', ['query', base, '/v', 'ProxyServer'], { timeout: 3000 }).toString()
    const match = /ProxyServer\s+REG_SZ\s+(\S+)/.exec(serverOut)
    let server = match?.[1] ?? null
    // Per-scheme form "http=...;https=...;socks=..." — prefer the https entry.
    if (server && server.includes('=')) {
      const entries = Object.fromEntries(server.split(';').map(part => part.split('=').map(s => s.trim())).filter(p => p.length === 2))
      server = entries.https ?? entries.http ?? null
    }
    systemProxyCache = server
  } catch {
    systemProxyCache = null
  }
  return systemProxyCache
}

const PROXY_REQUEST_TIMEOUT_MS = PROBE_TIMEOUT_MS
const TARGET_HOST = 'generativelanguage.googleapis.com'

/** Issue one HTTPS request through the system proxy (CONNECT tunnel) or direct. */
function proxyHttpRequest(path, body, apiKey, proxyServer) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.destroy()
      reject(new Error(`probe timeout after ${PROXY_REQUEST_TIMEOUT_MS}ms`))
    }, PROXY_REQUEST_TIMEOUT_MS)
    const finish = result => {
      clearTimeout(timeout)
      resolve(result)
    }
    const [proxyHost, proxyPort] = proxyServer.includes(':') ? proxyServer.split(':') : [proxyServer, '80']
    const socket = net.connect({ host: proxyHost, port: Number(proxyPort) }, () => {
      socket.write(`CONNECT ${TARGET_HOST}:443 HTTP/1.1\r\nHost: ${TARGET_HOST}:443\r\n\r\n`)
    })
    let buffer = ''
    let tunnelReady = false
    let tlsSocket = null
    let responseText = ''
    const fail = error => {
      clearTimeout(timeout)
      socket.destroy()
      tlsSocket?.destroy()
      reject(error instanceof Error ? error : new Error(String(error)))
    }
    socket.on('error', fail)
    let settled = false
    const tryFinish = () => {
      if (settled) return
      const headerEnd = responseText.indexOf('\r\n\r\n')
      if (headerEnd < 0) return
      const headers = responseText.slice(0, headerEnd)
      const bodyText = responseText.slice(headerEnd + 4)
      const contentLength = /content-length:\s*(\d+)/i.exec(headers)?.[1]
      const done = contentLength
        ? Buffer.byteLength(bodyText) >= Number(contentLength)
        : /(?:^|\r\n)0\r\n\r\n$/.test(responseText)
      if (!done) return
      settled = true
      const statusMatch = /^HTTP\/1\.[01] (\d{3})/.exec(headers)
      finish({ status: Number(statusMatch?.[1] ?? 0), text: bodyText.slice(0, Number(contentLength ?? bodyText.length)) })
    }
    socket.on('data', chunk => {
      if (!tunnelReady) {
        buffer += chunk.toString('latin1')
        if (!/\r\n\r\n/.test(buffer)) return
        if (!/HTTP\/1\.[01] 200/.test(buffer.split('\r\n')[0])) return fail(new Error(`proxy CONNECT failed: ${buffer.split('\r\n')[0]}`))
        tunnelReady = true
        const leftover = buffer.split('\r\n\r\n').slice(1).join('\r\n\r\n')
        tlsSocket = tls.connect({ socket, servername: TARGET_HOST }, () => {
          tlsSocket.write(`POST ${path} HTTP/1.1\r\nHost: ${TARGET_HOST}\r\nx-goog-api-key: ${apiKey}\r\nContent-Type: application/json\r\nContent-Length: ${Buffer.byteLength(body)}\r\nConnection: close\r\n\r\n${body}`)
        })
        tlsSocket.on('error', fail)
        // tls.connect({socket}) 接管了 socket 的 data 流：TLS 层响应必须在这里累积。
        tlsSocket.on('data', chunk => {
          responseText += chunk.toString('utf8')
          tryFinish()
        })
        // Connection: close responses end at socket close — finish there so a
        // close-delimited body never waits for the probe timeout.
        const closeFinish = () => tryFinish()
        tlsSocket.on('end', closeFinish)
        tlsSocket.on('close', closeFinish)
        if (leftover) tlsSocket.emit('data', Buffer.from(leftover, 'latin1'))
        return
      }
      // Tunnel already established: any further raw socket data belongs to TLS.
      if (tlsSocket) tlsSocket.emit('data', chunk)
    })
  })
}

// Exported for tests: route one request through the system-proxy tunnel (or
// direct fetch when no Windows proxy is configured).
export async function systemProxyFetch(url, init) {
  const parsed = new URL(String(url))
  const proxyServer = readWindowsSystemProxy()
  if (!proxyServer || parsed.hostname !== TARGET_HOST) return defaultFetch(url, init)
  const path = `${parsed.pathname}${parsed.search}`
  const result = await proxyHttpRequest(path, String(init?.body ?? ''), init?.headers?.['x-goog-api-key'] ?? '', proxyServer)
  // Shape-compatible with the fetch Response surface probeOnce uses.
  return { ok: result.status >= 200 && result.status < 300, status: result.status, text: async () => result.text }
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

/** Parse the JSON error body of a failed response; tolerate HTML/empty bodies. */
async function errorReasonOf(response) {
  try {
    const text = await response.text()
    const parsed = JSON.parse(text)
    return typeof parsed?.error?.message === 'string' ? parsed.error.message : ''
  } catch {
    return ''
  }
}

async function probeOnce(url, apiKey, body, fetchImpl) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS)
  const debug = process.env.DSH_PROBE_DEBUG
  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
    if (debug) console.error(`[probe] ${url.split('/models/')[1]} -> HTTP ${response.status}`)
    if (response.ok) return { verdict: 'available', reason: null }
    const status = response.status
    if (status === 404 || status === 403) {
      const message = await errorReasonOf(response)
      if (debug) console.error(`[probe] 404/403 body: ${message.slice(0, 300) || '<empty or non-JSON>'}`)
      // 空/非 JSON body 来自代理或中间层（Clash 节点拒绝等），不是 Google 的
      // 资格答复——按网络类不确定处理，避免环境问题误删模型。
      if (!message) return { verdict: 'inconclusive', reason: `HTTP ${status} (non-JSON body)` }
      if (status === 404 && /no longer available/i.test(message)) {
        return { verdict: 'unavailable', reason: '该模型不再对新账号开放' }
      }
      return { verdict: 'ambiguous', reason: message.slice(0, 200) }
    }
    // 429 / 5xx / others: rate limits and server trouble say nothing about the key.
    return { verdict: 'inconclusive', reason: `HTTP ${status}` }
  } catch (error) {
    return { verdict: 'inconclusive', reason: String(error?.message ?? error).slice(0, 200) }
  } finally {
    clearTimeout(timer)
  }
}

const COUNT_TOKENS_BODY = { contents: [{ parts: [{ text: 'hi' }] }] }
const GENERATE_BODY = {
  contents: [{ parts: [{ text: 'hi' }] }],
  generationConfig: { maxOutputTokens: 1 },
}

export function createGoogleModelProbe({ endpoint = 'https://generativelanguage.googleapis.com/v1beta', fetchImpl = systemProxyFetch, intervalMs = PROBE_INTERVAL_MS } = {}) {
  /**
   * 联通预检：一次轻量请求先确认网络可达，网络不通就不逐模型等超时
   * （24 个模型 × 12s 的超时风暴）。任何 HTTP 状态码都算「到达」——
   * 403/404 是服务端答复而非网络问题；只有传输层失败才算不可达。
   */
  const checkConnectivity = async () => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), CONNECTIVITY_TIMEOUT_MS)
    try {
      const response = await fetchImpl(`${endpoint}/models?pageSize=1`, { signal: controller.signal })
      return { reachable: true, status: response.status }
    } catch (error) {
      return { reachable: false, reason: String(error?.message ?? error).slice(0, 200) }
    } finally {
      clearTimeout(timer)
    }
  }

  return async function probeGoogleModels(ids, apiKey) {
    // 先联通检测：网络不可达时整轮短路（6s 内返回），全部保留并标记 unreachable，
    // 由 runtime 写明确诊断；网络恢复后由短 TTL 的 inconclusive 缓存自动重探。
    const connectivity = await checkConnectivity()
    if (!connectivity.reachable) {
      return { availableIds: [], unavailable: new Map(), inconclusiveIds: [...ids], unreachable: true, unreachableReason: connectivity.reason }
    }
    const availableIds = []
    const unavailable = new Map()
    const inconclusiveIds = []
    for (const id of ids) {
      const cached = cachedVerdict(apiKey, id)
      if (cached) {
        if (cached.verdict === 'available') availableIds.push(id)
        else if (cached.verdict === 'unavailable') unavailable.set(id, cached.reason)
        else inconclusiveIds.push(id)
        continue
      }
      const base = `${endpoint}/models/${encodeURIComponent(id)}`
      let outcome = await probeOnce(`${base}:countTokens`, apiKey, COUNT_TOKENS_BODY, fetchImpl)
      if (outcome.verdict === 'ambiguous') {
        // countTokens is unsupported for image/TTS/embedding models; a minimal
        // generation call is the real availability verdict — its 404/403 with a
        // proper Google error body is decisive, while empty/non-JSON bodies
        // (proxy interference) stay inconclusive.
        const gen = await probeOnce(`${base}:generateContent`, apiKey, GENERATE_BODY, fetchImpl)
        if (gen.verdict === 'available') outcome = gen
        else if (gen.verdict === 'inconclusive' || !gen.reason) outcome = { verdict: 'inconclusive', reason: gen.reason || `HTTP ${gen.status ?? ''}` }
        else outcome = { verdict: 'unavailable', reason: gen.reason }
      }
      if (outcome.verdict === 'available') {
        storeVerdict(apiKey, id, 'available')
        availableIds.push(id)
      } else if (outcome.verdict === 'unavailable') {
        storeVerdict(apiKey, id, 'unavailable', outcome.reason)
        unavailable.set(id, outcome.reason)
      } else {
        // Inconclusive probes keep the model listed (see module header).
        storeVerdict(apiKey, id, 'inconclusive', outcome.reason)
        inconclusiveIds.push(id)
      }
      await sleep(intervalMs)
    }
    return { availableIds, unavailable, inconclusiveIds }
  }
}
