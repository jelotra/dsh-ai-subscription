/**
 * Structured, bounded diagnostics for the connector.
 *
 * Failures in this plugin happen inside DSH's host process, where the user has
 * no console. This module keeps a short in-memory ring of what happened, mirrors
 * it to the host logger, and persists it atomically to one bounded file so a
 * later restart can still explain an earlier failure.
 *
 * It is deliberately generic: any core path can record under its own scope.
 */

import path from 'node:path'
import { writeJsonAtomic } from './fsutil.js'

export const DIAGNOSTICS_FILE = 'diagnostics.json'
export const DIAGNOSTICS_VERSION = 1
const DEFAULT_LIMIT = 80

/**
 * 同一 dataDir 下的多个 provider runtime 必须共享一个诊断环：各实例独立 persist
 * 会用各自的 events 数组整体覆盖同一文件，把其它 provider 的事件冲掉（曾导致
 * 排查时诊断里只剩最后写入者的记录，无法取证）。
 */
const sharedByDataDir = new Map()

export function createDiagnostics({ dataDir, logger, file = DIAGNOSTICS_FILE, limit = DEFAULT_LIMIT } = {}) {
  const cacheKey = `${dataDir ?? ''}\u0000${file}`
  const cached = sharedByDataDir.get(cacheKey)
  if (cached) return cached
  const instance = createDiagnosticsInstance({ dataDir, logger, file, limit })
  sharedByDataDir.set(cacheKey, instance)
  return instance
}

function createDiagnosticsInstance({ dataDir, logger, file = DIAGNOSTICS_FILE, limit = DEFAULT_LIMIT } = {}) {
  const maxEvents = Number.isInteger(limit) && limit > 0 ? limit : DEFAULT_LIMIT
  let events = []

  const record = (scope, level, message, detail) => {
    const event = { at: Date.now(), scope: String(scope), level, message: String(message) }
    if (detail !== undefined && detail !== null) event.detail = detail
    events = [...events, event].slice(-maxEvents)
    // Keep `this` bound: Cordis logger methods are class methods, not free
    // functions. Calling the extracted function unbound throws in the host.
    try {
      if (logger && typeof logger[level] === 'function') logger[level](`dsh-ai-subscription[${event.scope}]: ${message}`)
    } catch {}
    return event
  }

  const info = (scope, message, detail) => record(scope, 'info', message, detail)
  const warn = (scope, message, detail) => record(scope, 'warn', message, detail)
  const error = (scope, message, detail) => record(scope, 'error', message, detail)

  const snapshot = () => events.map(event => ({ ...event }))

  const persist = () => {
    if (!dataDir) return false
    try {
      writeJsonAtomic(path.join(dataDir, file), {
        version: DIAGNOSTICS_VERSION,
        events,
      })
      return true
    } catch {
      return false
    }
  }

  return { record, info, warn, error, snapshot, persist }
}
