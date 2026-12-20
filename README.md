# AI订阅中心（AI Subscription Hub）

> DeepSeek Harness 的 pi-ai OAuth 订阅连接器。当前版本：`0.0.1-rc.1`（初始预览版 · 第一个候选发布）。

统一管理 GitHub Copilot、OpenAI Codex 等 OAuth 订阅账号与 OpenAI / Google Gemini API Key：多账号隔离归档、原生模型路由、额度监控与模型偏好配置。添加账号弹窗支持 OAuth / API Key 双模式切换。

> 同一品牌的订阅与 API Key 在底层是两个 provider（pi-ai 的凭据与模型路由分开），但 UI 上合并为一个品牌入口：tab 栏只显示一个「OpenAI」，账号列表聚合该品牌下全部账号（带 OAuth 订阅 / API Key 标记）。添加账号弹窗的认证模式（OAuth 登录 / API Key）由品牌聚合决定——品牌下任一成员支持该模式即显示对应 tab，请求自动路由到支持它的成员 provider。

## 发布状态

- 版本：`0.0.1-rc.1`，初始预览版，仅建议体验与反馈使用。
- 已接入（OAuth 订阅）：GitHub Copilot、OpenAI Codex（设备码登录）。
- 已接入（API Key）：OpenAI、Google Gemini（按量计费，凭据写入 DSH 凭据库 `llm-pi-ai/<provider>`）。
- 施工中：其余订阅制供应商，界面统一标记为「施工中」。
- 不在范围：Anthropic、DeepSeek、OpenRouter 等其余 API Key / 网关类供应商，由 pi-ai 原生支持，请在 DSH 设置中配置。
- 已知限制：预览版不承诺配置格式长期稳定；后续版本升级时保留凭据与账号归档，但模型偏好可能需要重新确认。

## 安装与首次使用

通过 DSH 插件管理器或插件市场安装 `dsh-ai-subscription`，无需额外配置。安装后侧栏出现「AI订阅中心」入口。

1. 打开侧栏「AI订阅中心」，在顶部 tab 选择供应商。
2. 点击「登录账号」：OAuth 订阅按提示在浏览器完成设备码授权；OpenAI / Google Gemini 可切到 API Key tab 粘贴 Key 添加。
3. 登录后可在账号区切换/停用/删除账号，在模型区调整开关、默认模型与推理档位。
4. 顶部「订阅供应商」下拉可查看 pi-ai 内置供应商清单及接入状态。

插件补丁注册 id 为 `ai-subscription`（包名为 `dsh-ai-subscription`，二者不同是正常的），浏览器端注入 `@deepseek-ai/dsh-client-ui-slots`。

## 能力

- **订阅直连**：设备码 OAuth 登录，凭据写入 DSH 凭据库，无需 API Key；API Key provider 直接落 DSH 原生 `{kind:'api-key', key}` 记录，llm-pi-ai 无缝读取。
- **多账号隔离**：每个 provider 独立归档，可一键切换、停用/启用、删除；活跃凭据与归档分开保存。
- **模型目录按 provider 分策**：每个适配器声明自己的 `catalogSource`，互不影响：
  - `remote`：账号接口即全量目录（GitHub Copilot）；
  - `account`：账号目录 ∩ pi-ai 内置目录（OpenAI Codex，避免展示账号不支持的模型导致 400）；
  - `runtime`：与 pi-ai 内置目录取并集（默认）；
  - `static`：适配器自有目录，不与 pi-ai 合并。
  未知策略一律回退 `runtime`，不会误继承其他 provider 的过滤逻辑。
- **额度与诊断**：订阅窗口/周限额展示，诊断事件环走独立路由，不污染状态快照。
- **模型偏好**：模型开关、DIY 默认模型、默认推理档位，按账号保存。
- **订阅供应商下拉**：面板顶部展示 pi-ai 内置供应商清单（44 个），已接入的 4 个可直接登录，其余标「施工中」。

## 内置供应商清单

| 状态 | 供应商 |
|---|---|
| 已接入 | GitHub Copilot、OpenAI Codex（OAuth 订阅）；OpenAI、Google Gemini（API Key） |
| 施工中 | Google AI Ultra、Kimi Coding、通义千问 Token Plan 系列、MiniMax 系列、Z.ai Coding、小米 Token Plan 系列、Ant Ling、OpenCode Go 等订阅制供应商 |
| 不在范围 | Anthropic、DeepSeek、OpenRouter 等其余 API Key / 网关类供应商（pi-ai 原生支持，请在 DSH 设置中配置） |

清单事实来源：pi-ai `packages/ai/src/providers/all.ts` 的 `builtinProviders()`，外加单独导出的 `google-ai-ultra`。

## 目录

```
index.js                 插件入口、HTTP 路由、状态快照
client.js                浏览器端面板与 model label 插槽
core/                    凭据库、偏好、缓存、诊断、目录策略、供应商清单
providers/               GitHub Copilot / OpenAI Codex 适配器
locale/                  插件管理器显示元数据（中英文）
scripts/                 smoke / route / render 三套回归测试
cordis.patch.yml         Cordis 插件注册
icon.svg                 插件图标
```

## 验证

```bash
npm test
```

依次运行 `smoke`（纯函数与策略）、`route-test`（HTTP 路由与多 provider 隔离）、`render-test`（client 渲染断言）。

## HTTP 路由

| 路径 | 说明 |
|---|---|
| `GET /plugins/dsh-ai-subscription/status` | 状态快照（含 `piProviders` 供应商清单） |
| `POST /plugins/dsh-ai-subscription/action` | 操作分发（登录、切换账号、模型开关、校验等） |
| `GET /plugins/dsh-ai-subscription/diagnostics/<providerId>` | 诊断事件环 |

所有路由仅允许本机回环访问，写操作需要状态快照下发的 `mutateKey`。
