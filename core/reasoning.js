/**
 * Reasoning-effort capability helpers.
 *
 * DSH's llm-pi-ai adapter validates every request's reasoning effort against
 * the exact model's declared capability and throws UNSUPPORTED_REASONING_EFFORT
 * when the requested level is not offered. A connector that hardcodes one
 * global effort (e.g. "medium") therefore breaks on any model that omits that
 * level — including models pi-ai has never heard of, which it materializes as
 * non-reasoning (`reasoning: false`, only `off` supported).
 *
 * These helpers let the connector:
 *   - declare per-model `reasoningEfforts` when registering a route, so a
 *     model absent from pi-ai's built-in catalog is still described honestly;
 *   - converge a user-preferred effort onto what a model actually supports,
 *     using DSH's authoritative `ctx.llm.resolveModelInfo()` where available.
 */

export const THINKING_LEVELS = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']
const THINKING_LEVEL_SET = new Set(THINKING_LEVELS)

/** Normalize an arbitrary value into the ordered list of valid thinking levels it names. */
export function normalizeEffortList(value) {
  if (!Array.isArray(value)) return []
  const seen = new Set()
  const out = []
  for (const entry of value) {
    if (typeof entry !== 'string') continue
    const level = entry.trim().toLowerCase()
    if (!THINKING_LEVEL_SET.has(level) || seen.has(level)) continue
    seen.add(level)
    out.push(level)
  }
  return out
}

/**
 * Converge `desired` onto a level in `supported`.
 *
 * Priority: the exact requested level, then the model's own default effort,
 * then the nearest supported level by escalation order (ties prefer the lower
 * effort). Returns undefined when nothing can be chosen, so callers can omit
 * the field entirely and let DSH use the provider's own default.
 */
export function pickSupportedEffort(desired, supported, defaultEffort) {
  const levels = normalizeEffortList(supported)
  if (levels.length === 0) return undefined
  const set = new Set(levels)
  if (typeof desired === 'string' && set.has(desired)) return desired
  if (typeof defaultEffort === 'string' && set.has(defaultEffort)) return defaultEffort
  if (typeof desired !== 'string' || !THINKING_LEVEL_SET.has(desired)) return undefined

  const target = THINKING_LEVELS.indexOf(desired)
  let best = null
  let bestDistance = Infinity
  for (const level of levels) {
    const index = THINKING_LEVELS.indexOf(level)
    const distance = Math.abs(index - target)
    if (distance < bestDistance || (distance === bestDistance && index < THINKING_LEVELS.indexOf(best))) {
      best = level
      bestDistance = distance
    }
  }
  return best ?? undefined
}

/**
 * Build the `reasoningEfforts` wire map for a model from connector catalog
 * facts. Returns undefined when the facts carry no usable levels, so the
 * profile leaves the field to pi-ai's installed catalog.
 *
 * `off` is declared as null: dsh-llm-pi-ai treats a null wire value for `off`
 * as "supported, dispatched the protocol's own way" and leaves it absent from
 * the materialized thinkingLevelMap.
 */
export function reasoningEffortsFromFact(fact) {
  const levels = normalizeEffortList(fact?.reasoningEfforts)
  if (levels.length === 0) return undefined
  const wire = {}
  for (const level of levels) wire[level] = level === 'off' ? null : level
  return wire
}
