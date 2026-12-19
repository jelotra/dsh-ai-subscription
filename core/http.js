/**
 * Proxy-aware HTTP for the login flow.
 *
 * Node's global fetch ignores Windows system proxy settings, and the DSH host
 * process runs without proxy environment variables. On networks where
 * github.com is only reachable through a local proxy (clash etc.), the device
 * flow would poll forever. This module detects a proxy from the environment
 * first, then the Windows registry, and routes HTTPS requests through a
 * CONNECT tunnel built on node:net/node:tls — zero extra dependencies.
 */

import net from 'node:net'
import tls from 'node:tls'
import https from 'node:https'
import { spawnSync } from 'node:child_process'

let cache = { at: 0, value: null }

/** Standard NO_PROXY escape hatch: `*`, or comma-separated host suffixes. */
function noProxyCovers(targetHost) {
  for (const key of ['NO_PROXY', 'no_proxy']) {
    const raw = process.env[key]
    if (!raw || !raw.trim()) continue
    for (const entry of raw.split(',')) {
      const item = entry.trim().toLowerCase()
      if (!item) continue
      if (item === '*' || item === '.') return true
      const host = String(targetHost).toLowerCase()
      if (host === item || host.endsWith(item.startsWith('.') ? item : `.${item}`)) return true
    }
  }
  return false
}

/** Normalize `host:port`, `http://host:port`, or per-protocol lists to one URL. */
export function normalizeProxyInput(raw) {
  const text = String(raw ?? '').trim()
  if (!text) return null
  let value = text
  // Per-protocol form: "http=127.0.0.1:8080;https=127.0.0.1:8443;<local>"
  if (value.includes(';') || value.includes('=')) {
    const preferred = /(?:^|;)\s*https\s*=\s*([^;]+)/i.exec(value)?.[1]
      ?? /(?:^|;)\s*http\s*=\s*([^;]+)/i.exec(value)?.[1]
    if (!preferred) return null
    value = preferred.trim()
    if (!value || value.startsWith('<')) return null
  }
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = `http://${value}`
  try {
    const url = new URL(value)
    if (!url.hostname) return null
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return `${url.protocol}//${url.host}`
  } catch {
    return null
  }
}

/** `reg query` output → proxy URL, or null. Exported for tests. */
export function parseRegistryOutput(stdout) {
  const match = /ProxyServer\s+REG_SZ\s+(\S+)/.exec(String(stdout ?? ''))
  return match ? normalizeProxyInput(match[1]) : null
}

function fromEnv() {
  for (const key of ['HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy', 'ALL_PROXY', 'all_proxy']) {
    const value = process.env[key]
    if (value && value.trim()) {
      const normalized = normalizeProxyInput(value)
      if (normalized) return { url: normalized, source: `env ${key}` }
    }
  }
  return null
}

function fromWindowsRegistry() {
  if (process.platform !== 'win32') return null
  try {
    const result = spawnSync(
      'reg',
      ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings', '/v', 'ProxyServer'],
      { encoding: 'utf8', timeout: 3000, windowsHide: true },
    )
    if (result.status !== 0) return null
    const enabled = spawnSync(
      'reg',
      ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings', '/v', 'ProxyEnable'],
      { encoding: 'utf8', timeout: 3000, windowsHide: true },
    )
    if (enabled.status === 0 && !/\b0x1\b/.test(String(enabled.stdout ?? ''))) return null
    const url = parseRegistryOutput(result.stdout)
    return url ? { url, source: 'windows system proxy' } : null
  } catch {
    return null
  }
}

/**
 * Detect once and cache briefly; `force` re-resolves immediately. Exported
 * target host lets NO_PROXY tests (and callers) resolve per destination.
 */
export function detectProxy({ force = false, maxAgeMs = 60_000, targetHost } = {}) {
  const key = String(targetHost ?? '')
  if (!force && Date.now() - cache.at < maxAgeMs && cache.key === key) return cache.value
  let value
  if (key && noProxyCovers(key)) {
    value = null
  } else {
    value = fromEnv() ?? fromWindowsRegistry()
  }
  cache = { at: Date.now(), value, key }
  return value
}

export function clearProxyCache() {
  cache = { at: 0, value: null, key: '' }
}

/** CONNECT tunnel to `targetHost:targetPort` through the HTTP proxy. */
function connectTunnel(proxyUrl, targetHost, targetPort, signal, timeoutMs) {
  return new Promise((resolve, reject) => {
    const proxy = new URL(proxyUrl)
    const socket = net.connect({ host: proxy.hostname, port: Number(proxy.port || (proxy.protocol === 'https:' ? 443 : 80)) })
    let settled = false
    const finish = (error, value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      if (error) {
        socket.destroy()
        reject(error)
      } else {
        resolve(value)
      }
    }
    const onAbort = () => finish(new Error('cancelled'))
    signal?.addEventListener('abort', onAbort, { once: true })
    const timer = setTimeout(() => finish(new Error(`proxy CONNECT timeout (${proxy.host})`)), timeoutMs)
    socket.once('error', error => finish(error))
    socket.on('connect', () => {
      socket.write(`CONNECT ${targetHost}:${targetPort} HTTP/1.1\r\nHost: ${targetHost}:${targetPort}\r\n\r\n`)
    })
    let head = Buffer.alloc(0)
    socket.on('data', chunk => {
      head = Buffer.concat([head, chunk])
      const split = head.indexOf('\r\n\r\n')
      if (split === -1) return
      socket.pause()
      const statusLine = head.slice(0, split).toString('latin1').split('\r\n')[0]
      const code = Number(/ (\d{3}) /.exec(statusLine)?.[1] ?? 0)
      if (code !== 200) {
        finish(new Error(`proxy CONNECT refused: ${statusLine}`))
        return
      }
      const leftover = head.slice(split + 4)
      if (leftover.length > 0) socket.unshift(leftover)
      finish(null, socket)
    })
  })
}

/**
 * One HTTPS request. `signal` may combine the caller's signal with a timeout.
 * Returns `{ status, text }`; network failures reject with the transport error.
 */
export async function requestText(url, { method = 'GET', headers = {}, body, signal, timeoutMs = 15_000 } = {}) {
  const target = new URL(url)
  const proxy = detectProxy({ targetHost: target.hostname })
  if (!proxy) {
    // Direct fetch path (no proxy anywhere).
    const response = await fetch(url, { method, headers, body: body !== undefined ? String(body) : undefined, signal })
    return { status: response.status, text: await response.text() }
  }
  const port = Number(target.port || 443)
  const socket = await connectTunnel(proxy.url, target.hostname, port, signal, Math.min(timeoutMs, 10_000))
  try {
    const tlsSocket = tls.connect({ socket, servername: target.hostname })
    return await new Promise((resolve, reject) => {
      const req = https.request({
        host: target.hostname,
        port,
        path: `${target.pathname}${target.search}`,
        method,
        headers: { ...headers, host: target.host },
        // createConnection is only honored when `agent` is NOT passed:
        // `agent: false` would instantiate a fresh default Agent and fall
        // back to a direct net.connect, which defeats the tunnel.
        createConnection: () => tlsSocket,
        signal,
        timeout: timeoutMs,
      }, res => {
        const chunks = []
        res.on('data', chunk => chunks.push(chunk))
        res.on('end', () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString('utf8') }))
        res.on('error', reject)
      })
      req.on('timeout', () => req.destroy(new Error(`request timeout through ${proxy.url}`)))
      req.on('error', reject)
      if (body !== undefined && body !== null) req.write(String(body))
      req.end()
    })
  } catch (error) {
    try { socket.destroy() } catch {}
    throw error
  }
}
