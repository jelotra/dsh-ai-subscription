/**
 * Catalog of providers that pi-ai ships out of the box.
 *
 * Source of truth: `earendil-works/pi` → `packages/ai/src/providers/all.ts`
 * (`builtinProviders()`), plus `google-ai-ultra` which is exported separately
 * because it needs the host app's own Google client.
 *
 * This list is descriptive only. It powers the "订阅供应商" dropdown at the
 * top of the connector panel: entries with `support: 'ready'` have a real
 * adapter in this plugin and can be logged in directly; everything else is
 * shown as 施工中. `catalogSource` is the per-provider catalog strategy the
 * adapter declares (or the one a future adapter is expected to use) — the
 * runtime never applies a single strategy to all providers.
 */

export const PI_SUPPORT = Object.freeze({ READY: 'ready', WIP: 'wip' })
export const PI_KIND = Object.freeze({ SUBSCRIPTION: 'subscription', API_KEY: 'api-key', GATEWAY: 'gateway' })

const provider = (id, name, kind, catalogSource, support = PI_SUPPORT.WIP) => ({
  id,
  name,
  kind,
  support,
  catalogSource,
})

export const PI_BUILTIN_PROVIDERS = Object.freeze([
  // ---- Already wired into this connector (OAuth subscription direct login) ----
  provider('github-copilot', 'GitHub Copilot', PI_KIND.SUBSCRIPTION, 'remote', PI_SUPPORT.READY),
  provider('openai-codex', 'OpenAI Codex', PI_KIND.SUBSCRIPTION, 'account', PI_SUPPORT.READY),

  // ---- Subscription / token-plan providers: future direct-login candidates ----
  provider('google-ai-ultra', 'Google AI Ultra', PI_KIND.SUBSCRIPTION, 'account'),
  provider('kimi-coding', 'Kimi Coding', PI_KIND.SUBSCRIPTION, 'account'),
  provider('qwen-token-plan', '通义千问 Token Plan', PI_KIND.SUBSCRIPTION, 'account'),
  provider('qwen-token-plan-cn', '通义千问 Token Plan（中国）', PI_KIND.SUBSCRIPTION, 'account'),
  provider('qwen-token-plan-individual', '通义千问个人版', PI_KIND.SUBSCRIPTION, 'account'),
  provider('qwen-token-plan-individual-cn', '通义千问个人版（中国）', PI_KIND.SUBSCRIPTION, 'account'),
  provider('minimax', 'MiniMax', PI_KIND.SUBSCRIPTION, 'account'),
  provider('minimax-cn', 'MiniMax（中国）', PI_KIND.SUBSCRIPTION, 'account'),
  provider('zai-coding-cn', 'Z.ai Coding（中国）', PI_KIND.SUBSCRIPTION, 'account'),
  provider('xiaomi-token-plan-ams', '小米 Token Plan（海外）', PI_KIND.SUBSCRIPTION, 'account'),
  provider('xiaomi-token-plan-cn', '小米 Token Plan（中国）', PI_KIND.SUBSCRIPTION, 'account'),
  provider('xiaomi-token-plan-sgp', '小米 Token Plan（新加坡）', PI_KIND.SUBSCRIPTION, 'account'),
  provider('ant-ling', 'Ant Ling', PI_KIND.SUBSCRIPTION, 'runtime'),
  provider('opencode-go', 'OpenCode Go', PI_KIND.SUBSCRIPTION, 'runtime'),

  // ---- API-key / gateway providers: usable in pi-ai, out of scope for this OAuth connector ----
  provider('openai', 'OpenAI', PI_KIND.API_KEY, 'runtime', PI_SUPPORT.READY),
  provider('anthropic', 'Anthropic', PI_KIND.API_KEY, 'runtime'),
  provider('azure', 'Azure OpenAI', PI_KIND.API_KEY, 'remote'),
  provider('google', 'Google Gemini', PI_KIND.API_KEY, 'runtime', PI_SUPPORT.READY),
  provider('google-vertex', 'Google Vertex AI', PI_KIND.API_KEY, 'remote'),
  provider('amazon-bedrock', 'Amazon Bedrock', PI_KIND.API_KEY, 'remote'),
  provider('deepseek', 'DeepSeek', PI_KIND.API_KEY, 'runtime'),
  provider('xai', 'xAI', PI_KIND.API_KEY, 'runtime'),
  provider('mistral', 'Mistral AI', PI_KIND.API_KEY, 'runtime'),
  provider('groq', 'Groq', PI_KIND.API_KEY, 'runtime'),
  provider('cerebras', 'Cerebras', PI_KIND.API_KEY, 'runtime'),
  provider('together', 'Together AI', PI_KIND.API_KEY, 'runtime'),
  provider('fireworks', 'Fireworks AI', PI_KIND.API_KEY, 'runtime'),
  provider('nvidia', 'NVIDIA NIM', PI_KIND.API_KEY, 'runtime'),
  provider('huggingface', 'Hugging Face', PI_KIND.API_KEY, 'runtime'),
  provider('baseten', 'Baseten', PI_KIND.API_KEY, 'runtime'),
  provider('meta', 'Meta', PI_KIND.API_KEY, 'runtime'),
  provider('moonshotai', 'Moonshot AI', PI_KIND.API_KEY, 'runtime'),
  provider('moonshotai-cn', 'Moonshot AI（中国）', PI_KIND.API_KEY, 'runtime'),
  provider('xiaomi', '小米 MiLM', PI_KIND.API_KEY, 'runtime'),
  provider('zai', 'Z.ai（智谱）', PI_KIND.API_KEY, 'runtime'),
  provider('radius', 'Radius', PI_KIND.API_KEY, 'runtime'),
  provider('typesafe', 'Typesafe', PI_KIND.API_KEY, 'runtime'),
  provider('opencode', 'OpenCode', PI_KIND.API_KEY, 'runtime'),

  // ---- Gateways / aggregators ----
  provider('openrouter', 'OpenRouter', PI_KIND.GATEWAY, 'runtime'),
  provider('vercel-ai-gateway', 'Vercel AI Gateway', PI_KIND.GATEWAY, 'remote'),
  provider('cloudflare-ai-gateway', 'Cloudflare AI Gateway', PI_KIND.GATEWAY, 'remote'),
  provider('cloudflare-workers-ai', 'Cloudflare Workers AI', PI_KIND.GATEWAY, 'remote'),
])

export function getPiProvider(id) {
  return PI_BUILTIN_PROVIDERS.find(entry => entry.id === id) ?? null
}

export function readyPiProviders() {
  return PI_BUILTIN_PROVIDERS.filter(entry => entry.support === PI_SUPPORT.READY)
}
