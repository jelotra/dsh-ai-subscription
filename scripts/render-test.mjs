// Render-test: run the client factory in a Node VM with a minimal React stub,
// assert the model-label seat wins by default without priority collisions and
// that foreign rows keep the host catalog badge.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const source = fs.readFileSync(path.join(root, 'client.js'), 'utf8')

function loadClient({ slotKind, entries = [], fetchImpl, stateful = false } = {}) {
  let captured = null
  const registrations = []
  const injections = []
  const stateSlots = []
  let stateIndex = 0
  const listeners = {}
  const React = {
    Fragment: Symbol('Fragment'),
    createElement(type, props, ...children) {
      const node = {
        type,
        props: props ?? {},
        children: children.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false),
      }
      node.contains = other => other === node || node.children.some(child => child?.contains?.(other))
      if (node.props?.ref && typeof node.props.ref === 'object') node.props.ref.current = node
      return node
    },
    useState(initial) {
      if (!stateful) {
        const value = typeof initial === 'function' ? initial() : initial
        return [value, () => {}]
      }
      const idx = stateIndex++
      if (!(idx in stateSlots)) stateSlots[idx] = typeof initial === 'function' ? initial() : initial
      return [stateSlots[idx], next => { stateSlots[idx] = typeof next === 'function' ? next(stateSlots[idx]) : next }]
    },
    useEffect(fn) { fn() },
    useRef(initial) { return { current: initial } },
  }
  const document = {
    head: { appendChild() {} },
    documentElement: { appendChild() {} },
    getElementById() { return null },
    createElement() { return { id: '', textContent: '' } },
    addEventListener(type, fn) { (listeners[type] ??= []).push(fn) },
    removeEventListener(type, fn) { listeners[type] = (listeners[type] ?? []).filter(item => item !== fn) },
  }
  const window = { __ModuleLoader__: { load(def) { captured = def } } }
  const sandbox = {
    window,
    document,
    navigator: { language: 'zh-CN' },
    location: { origin: 'http://127.0.0.1:1' },
    fetch: fetchImpl ?? (async () => { throw new Error('unexpected fetch') }),
    console: { log() {}, warn() {}, error() {} },
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    Date,
    Math,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Set,
    Map,
    Promise,
    Error,
  }
  vm.createContext(sandbox)
  vm.runInContext(source, sandbox, { filename: 'client.js' })
  assert.ok(captured, 'client module registered with the module loader')
  const api = captured.factory(name => {
    if (name === 'react') return React
    throw new Error(`unexpected require: ${name}`)
  })
  const ctx = {
    slots: {
      inject(name, fn) {
        injections.push(name)
        fn()
      },
      register(defn, component) {
        registrations.push({ defn, component })
        return () => {}
      },
      spec() { return { kind: slotKind } },
      entries() { return entries },
    },
  }
  api.apply(ctx)
  return {
    registrations,
    injections,
    listeners,
    resetState: () => { stateIndex = 0 },
    // 手动调用树内函数组件（stub 不自动展开）时，用一段独立槽位模拟该组件自己的 state。
    seekState: idx => { stateIndex = idx },
    stateSlots,
  }
}

function textOf(node) {
  if (node === null || node === undefined) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  return node.children.map(textOf).join('')
}

function classesOf(node, found = new Set()) {
  if (!node || typeof node !== 'object') return found
  const cls = node.props?.className
  if (typeof cls === 'string') for (const c of cls.split(/\s+/)) if (c) found.add(c)
  for (const child of node.children) classesOf(child, found)
  return found
}

function hasSvg(node, found = []) {
  if (!node || typeof node !== 'object') return found
  if (typeof node.type === 'function') return hasSvg(node.type(node.props ?? {}), found)
  if (node.type === 'svg') found.push(node)
  for (const child of node.children) hasSvg(child, found)
  return found
}

function labelRegistration(registrations, index = 0) {
  return registrations.filter(r => r.defn.name === 'conversation.input.model.label')[index]
}

// ---- seat planning -------------------------------------------------------
{
  const { registrations } = loadClient({
    slotKind: 'single',
    entries: [
      { options: { priority: -105 }, registrant: 'dsh-connect-workbuddy-client' },
      { options: { priority: -102 }, registrant: 'dsh-connect-trae-client' },
    ],
  })
  const reg = labelRegistration(registrations)
  assert.ok(reg, 'label seat registered on a single slot')
  assert.ok(reg.defn.priority < -105, 'takes the winning seat below WorkBuddy at -105')
  assert.ok(![-105, -102].includes(reg.defn.priority), 'must not collide with an existing priority')
  assert.equal(reg.defn.priority, -106, 'wins by default, independent of load order')
}
{
  const { registrations } = loadClient({ slotKind: 'single', entries: [] })
  assert.equal(labelRegistration(registrations).defn.priority, -106, 'wins the empty cell')
}
{
  const { registrations } = loadClient({
    slotKind: 'keyed',
    entries: [{ options: { key: 'github-copilot', priority: -105 }, registrant: 'dsh-copilot-connector' }],
  })
  const seats = registrations.filter(r => r.defn.name === 'conversation.input.model.label')
  assert.equal(seats.length, 2, 'one keyed seat per owned provider')
  assert.deepEqual(seats.map(s => s.defn.key).sort(), ['github-copilot', 'openai-codex'])
  const copilotSeat = seats.find(s => s.defn.key === 'github-copilot')
  const codexSeat = seats.find(s => s.defn.key === 'openai-codex')
  assert.equal(copilotSeat.defn.priority, -106, 'wins the github-copilot cell below the existing -105')
  assert.equal(codexSeat.defn.priority, -106, 'wins the empty codex cell')
}
{
  const { registrations } = loadClient({
    slotKind: 'keyed',
    entries: [{ options: { key: 'github-copilot', priority: -106 }, registrant: 'someone-else' }],
  })
  const copilotSeat = registrations.find(r => r.defn.name === 'conversation.input.model.label' && r.defn.key === 'github-copilot')
  assert.equal(copilotSeat.defn.priority, -107, 'steps below an occupied keyed-cell priority')
}
{
  const { registrations } = loadClient({ slotKind: 'list', entries: [] })
  assert.equal(registrations.filter(r => r.defn.name === 'conversation.input.model.label').length, 0, 'list/chain hosts get no label seat')
}

// ---- label rendering -----------------------------------------------------
{
  const { registrations } = loadClient({ slotKind: 'single', entries: [] })
  const Label = labelRegistration(registrations).component
  const foreign = Label({
    provider: { id: 'workbuddy', name: 'WorkBuddy' },
    model: { id: 'hy4', name: 'Hy4', badge: { text: { zh: '限时免费', en: 'Free' }, tone: 'success' } },
    placement: 'option',
    selected: false,
  })
  const foreignClasses = classesOf(foreign)
  assert.ok(foreignClasses.has('piac-mp-host-badge'), 'host catalog badge is re-drawn on foreign rows')
  assert.equal(textOf(foreign), 'Hy4限时免费', 'foreign row keeps its name and localized host badge')
  assert.ok(!foreignClasses.has('piac-mp-price') && !foreignClasses.has('piac-mp-default'), 'foreign rows are never decorated with pi-ai chips')

  const plain = Label({
    provider: { id: 'deepseek-official', name: 'DeepSeek' },
    model: { id: 'deepseek-chat', name: 'DeepSeek Chat' },
    placement: 'option',
    selected: false,
  })
  assert.equal(textOf(plain), 'DeepSeek Chat', 'foreign row without badge stays a plain name')
}

// Own-provider rows read the connector status endpoint.
const findButtonByText = (node, text) => {
  if (!node || typeof node !== 'object') return null
  if (typeof node.type === 'string' && node.type === 'button' && textOf(node).includes(text)) return node
  for (const child of node.children) {
    const hit = findButtonByText(child, text)
    if (hit) return hit
  }
  return null
}
const findComponent = (node, name) => {
  if (!node || typeof node !== 'object') return null
  if (typeof node.type === 'function' && node.type.name === name) return node
  for (const child of node.children) {
    const hit = findComponent(child, name)
    if (hit) return hit
  }
  return null
}
const statusPayload = {
  version: '0.0.1-rc.1',
  providerOrder: ['github-copilot', 'openai-codex', 'openai', 'google'],
  providers: {
    'github-copilot': {
      modelFacts: {
        'gpt-6-luna': {
          name: 'GPT-6 Luna',
          priceCategory: 'medium',
          priceCategorySource: 'official',
          isDefault: true,
          billing: { tiers: { default: { input: 2, output: 10 } } },
        },
        'gpt-6-sol': {
          name: 'GPT-6 Sol',
          priceCategory: 'low',
          isDefault: false,
          promo: { discountPercent: 30, endsAt: '2099-01-01T00:00:00Z', message: 'Enjoy 30% off.' },
        },
      },
      modelPreferences: {},
    },
    'openai-codex': { displayName: 'OpenAI Codex', authMethods: ['device-code'], accounts: [], enabled: true, record: { usable: false } },
    'openai': { displayName: 'OpenAI', authMethods: ['api-key'], accounts: [], enabled: true, record: { usable: false } },
    'google': { displayName: 'Google Gemini', authMethods: ['api-key'], accounts: [], enabled: true, record: { usable: false } },
  },
}
{
  const fetchImpl = async () => ({ ok: true, status: 200, text: async () => JSON.stringify(statusPayload) })
  const { registrations } = loadClient({ slotKind: 'single', entries: [], fetchImpl })
  const Label = labelRegistration(registrations).component
  // First render triggers the effect that hydrates the module status cache.
  Label({
    provider: { id: 'github-copilot', name: 'GitHub Copilot' },
    model: { id: 'gpt-6-luna', name: 'GPT-6 Luna' },
    placement: 'option',
    selected: true,
  })
  await new Promise(resolve => setTimeout(resolve, 10))
  const priced = Label({
    provider: { id: 'github-copilot', name: 'GitHub Copilot' },
    model: { id: 'gpt-6-luna', name: 'GPT-6 Luna' },
    placement: 'option',
    selected: true,
  })
  const pricedClasses = classesOf(priced)
  assert.equal(hasSvg(priced).length, 1, 'own option row carries the provider brand icon')
  assert.ok(pricedClasses.has('piac-mp-price-medium'), 'price category chip uses the medium palette')
  assert.ok(pricedClasses.has('piac-mp-default'), 'default model keeps its badge')
  assert.ok(textOf(priced).includes('标准'), 'price chip carries the localized category')
  assert.ok(textOf(priced).includes('$2'), 'price chip carries the compact input price')

  const promo = Label({
    provider: { id: 'github-copilot', name: 'GitHub Copilot' },
    model: { id: 'gpt-6-sol', name: 'GPT-6 Sol' },
    placement: 'option',
    selected: false,
  })
  assert.ok(classesOf(promo).has('piac-mp-promo'), 'running promotion renders the promo chip')
  assert.ok(textOf(promo).includes('30% off'), 'promo chip shows the discount')

  const trigger = Label({
    provider: { id: 'github-copilot', name: 'GitHub Copilot' },
    model: { id: 'gpt-6-luna', name: 'GPT-6 Luna' },
    placement: 'trigger',
    selected: true,
  })
  assert.equal(textOf(trigger), 'GPT-6 Luna', 'trigger stays minimal without a running promotion')
  assert.equal(hasSvg(trigger).length, 1, 'own trigger row carries the provider brand icon')

  const foreign = Label({
    provider: { id: 'workbuddy', name: 'WorkBuddy' },
    model: { id: 'hy4', name: 'Hy4' },
    placement: 'option',
    selected: false,
  })
  assert.equal(textOf(foreign), 'Hy4', 'foreign rows stay plain even when pi-ai status is hydrated')
  assert.equal(hasSvg(foreign).length, 0, 'foreign rows never get an invented provider icon')
}

// ---- built-in pi provider strip -------------------------------------------
{
  const payload = {
    version: '0.0.1-rc.1',
    providerOrder: ['github-copilot', 'openai-codex'],
    providers: {
      'github-copilot': { displayName: 'GitHub Copilot', accounts: [], enabled: true },
      'openai-codex': { displayName: 'OpenAI Codex', accounts: [], enabled: true },
    },
    piProviders: [
      { id: 'github-copilot', name: 'GitHub Copilot', support: 'ready', catalogSource: 'remote' },
      { id: 'openai-codex', name: 'OpenAI Codex', support: 'ready', catalogSource: 'account' },
      { id: 'kimi-coding', name: 'Kimi Coding', support: 'wip', catalogSource: 'account' },
    ],
  }
  const fetchImpl = async () => ({ ok: true, status: 200, text: async () => JSON.stringify(payload) })
  const { registrations, listeners, resetState } = loadClient({ slotKind: 'single', entries: [], fetchImpl, stateful: true })
  const Panel = registrations.find(r => r.defn.name === 'main').component
  resetState()
  Panel({})
  await new Promise(resolve => setTimeout(resolve, 10))
  resetState()
  const panel = Panel({})
  const classes = classesOf(panel)
  const text = textOf(panel)
  assert.ok(classes.has('piac-builtin'), 'panel renders the built-in provider dropdown')
  assert.ok(classes.has('piac-builtin-trigger'), 'dropdown trigger is rendered')
  const findByClass = (node, cls) => {
    if (!node || typeof node !== 'object') return null
    if (typeof node.props?.className === 'string' && node.props.className.split(/\s+/).includes(cls)) return node
    for (const child of node.children) {
      const hit = findByClass(child, cls)
      if (hit) return hit
    }
    return null
  }
  const subtreeHas = (node, cls) => Boolean(node && findByClass(node, cls))
  assert.ok(subtreeHas(findByClass(panel, 'piac-tabs'), 'piac-builtin-trigger'), 'provider dropdown sits on the provider/tab row')
  assert.ok(!subtreeHas(findByClass(panel, 'piac-dock'), 'piac-builtin-trigger'), 'provider dropdown is not mixed into the account dock')
  assert.ok(text.includes('订阅供应商'), 'trigger has a localized title')
  assert.ok(text.includes('2/3'), 'trigger shows ready/total count')
  assert.ok(!classes.has('piac-builtin-pop'), 'dropdown starts collapsed')
  const chips = []
  const collect = node => {
    if (!node || typeof node !== 'object') return
    if (typeof node.props?.className === 'string' && node.props.className.includes('piac-builtin-chip')) chips.push(node)
    for (const child of node.children) collect(child)
  }
  collect(panel)
  assert.equal(chips.length, 0, 'collapsed dropdown renders no chips')

  // Click the trigger, then re-render with the stateful stub.
  const trigger = (() => {
    let found = null
    const walk = node => {
      if (!node || typeof node !== 'object' || found) return
      if (typeof node.props?.className === 'string' && node.props.className.includes('piac-builtin-trigger')) found = node
      for (const child of node.children) walk(child)
    }
    walk(panel)
    return found
  })()
  assert.ok(trigger?.props?.onClick, 'trigger is clickable')
  trigger.props.onClick()
  resetState()
  const opened = Panel({})
  const openedClasses = classesOf(opened)
  const openedText = textOf(opened)
  assert.ok(openedClasses.has('piac-builtin-pop'), 'dropdown opens on trigger click')
  const outsideHandlers = listeners.pointerdown ?? []
  assert.ok(outsideHandlers.length > 0, 'opening registers an outside-click handler')
  assert.ok((listeners.keydown ?? []).length > 0, 'opening registers an Escape handler')
  for (const fn of outsideHandlers) fn({ target: findByClass(opened, 'piac-builtin-trigger') })
  resetState()
  assert.ok(classesOf(Panel({})).has('piac-builtin-pop'), 'clicking inside the dropdown keeps it open')
  for (const fn of [...outsideHandlers]) fn({ target: {} })
  resetState()
  assert.ok(!classesOf(Panel({})).has('piac-builtin-pop'), 'clicking outside closes the dropdown')
  assert.ok(openedText.includes('2 个已接入'), 'dropdown summarizes ready providers')
  assert.ok(openedText.includes('可直接登录') && openedText.includes('施工中'), 'ready and WIP badges are both shown')
  chips.length = 0
  collect(opened)
  assert.equal(chips.length, 3, 'one chip per built-in provider')
  assert.equal(chips.filter(chip => chip.props.className.includes('ready')).length, 2)
  assert.equal(chips.filter(chip => chip.props.className.includes('wip')).length, 1)
  assert.equal(chips.filter(chip => chip.props.disabled).length, 1, 'WIP chip is disabled')
}

// ---- add-account modal renders without crashing (brand group + single) ----
{
  const payload = {
    version: '0.0.1-rc.1',
    providerOrder: ['github-copilot', 'openai-codex', 'openai', 'google'],
    providers: {
      'github-copilot': { displayName: 'GitHub Copilot', authMethods: ['device-code'], accounts: [], enabled: true, record: { usable: true } },
      'openai-codex': { displayName: 'OpenAI Codex', authMethods: ['device-code'], accounts: [{ login: 'allureyc', active: true }], activeLogin: 'allureyc', enabled: true, record: { usable: true }, account: { login: 'allureyc', meters: [] } },
      'openai': { displayName: 'OpenAI', authMethods: ['api-key'], accounts: [], enabled: true, record: { usable: false } },
      'google': { displayName: 'Google Gemini', authMethods: ['api-key'], accounts: [], enabled: true, record: { usable: false } },
    },
    piProviders: [],
  }
  const fetchImpl = async () => ({ ok: true, status: 200, text: async () => JSON.stringify(payload) })
  const { registrations, resetState } = loadClient({ slotKind: 'single', entries: [], fetchImpl, stateful: true })
  const Panel = registrations.find(r => r.defn.name === 'main').component
  resetState()
  const base = Panel({})
  await new Promise(resolve => setTimeout(resolve, 10))
  // 状态异步到位后重渲染，dock 才显示「+ 添加账号」。
  resetState()
  const loaded = Panel({})

  const findButtonByText = (node, text) => {
    if (!node || typeof node !== 'object') return null
    if (typeof node.type === 'string' && node.type === 'button' && textOf(node).includes(text)) return node
    for (const child of node.children) {
      const hit = findButtonByText(child, text)
      if (hit) return hit
    }
    return null
  }
  const findComponent = (node, name) => {
    if (!node || typeof node !== 'object') return null
    if (typeof node.type === 'function' && node.type.name === name) return node
    for (const child of node.children) {
      const hit = findComponent(child, name)
      if (hit) return hit
    }
    return null
  }

  // 先切到 OpenAI 品牌组 chip，dock 才有聚合账号与「+ 添加账号」。
  const openaiChip = findButtonByText(loaded, 'OpenAI')
  assert.ok(openaiChip?.props?.onClick, 'OpenAI brand chip is clickable')
  openaiChip.props.onClick()
  resetState()
  const brandPanel = Panel({})
  const addBtn = findButtonByText(brandPanel, '添加账号')
  assert.ok(addBtn?.props?.onClick, 'add-account button is clickable')
  addBtn.props.onClick()
  resetState()
  const withModal = Panel({})
  const modalNode = findComponent(withModal, 'LoginModal')
  assert.ok(modalNode, 'add-account opens the LoginModal for the brand group')
  const rendered = modalNode.type(modalNode.props)
  assert.ok(classesOf(rendered).has('piac-modal'), 'brand modal renders its frame')
  assert.ok(textOf(rendered).includes('OAuth'), 'brand modal shows the OAuth mode tab')
  assert.ok(textOf(rendered).includes('API Key'), 'brand modal shows the API Key mode tab')

  // 单 provider（GitHub Copilot，仅 OAuth）的添加账号弹窗。
  const copilotTab = (() => {
    let found = null
    const walk = node => {
      if (!node || typeof node !== 'object' || found) return
      if (typeof node.type === 'string' && node.type === 'button' && textOf(node).includes('GitHub Copilot')) found = node
      for (const child of node.children) walk(child)
    }
    walk(withModal)
    return found
  })()
  copilotTab?.props?.onClick?.()
  resetState()
  const copilotPanel = Panel({})
  const copilotAdd = findButtonByText(copilotPanel, '添加账号') ?? findButtonByText(copilotPanel, '登录账号')
  assert.ok(copilotAdd?.props?.onClick, 'copilot add-account button is clickable')
  copilotAdd.props.onClick()
  resetState()
  const copilotModalNode = findComponent(Panel({}), 'LoginModal')
  assert.ok(copilotModalNode, 'single-provider add-account opens the modal')
  assert.doesNotThrow(() => copilotModalNode.type(copilotModalNode.props), 'single-provider modal renders')
}

// 单 provider（Google，仅 API Key）：填 Key 点添加，必须发出 login-api-key 请求。
{
  const findPasswordInput = node => {
    let found = null
    const walk = n => {
      if (!n || typeof n !== 'object' || found) return
      if (typeof n.type === 'string' && n.type === 'input' && n.props?.type === 'password') found = n
      for (const child of n.children) walk(child)
    }
    walk(node)
    return found
  }
  const posts = []
  const { registrations: regG, resetState: resetG, seekState } = loadClient({
    slotKind: 'single',
    entries: [],
    stateful: true,
    fetchImpl: async (url, init) => {
      if (String(url).includes('/action')) {
        posts.push({ url: String(url), body: init?.body })
        return { ok: true, status: 200, text: async () => JSON.stringify({ status: 'ok', login: 'work' }) }
      }
      return { ok: true, status: 200, text: async () => JSON.stringify(statusPayload) }
    },
  })
  const PanelG = regG.find(r => r.defn.name === 'main').component
  resetG()
  const baseG = PanelG({})
  await new Promise(resolve => setTimeout(resolve, 10))
  // 先切到 Google chip，dock 里才是 Google 的添加入口（无账号 → 文本「登录账号」）。
  resetG()
  const loadedG = PanelG({})
  const googleChip = findButtonByText(loadedG, 'Google Gemini')
  assert.ok(googleChip?.props?.onClick, 'google chip is clickable')
  googleChip.props.onClick()
  resetG()
  const googlePanel = PanelG({})
  const openBtnG = findButtonByText(googlePanel, '登录账号') ?? findButtonByText(googlePanel, '添加账号')
  assert.ok(openBtnG?.props?.onClick, 'google add-account entry is clickable')
  openBtnG.props.onClick()
  resetG()
  const mountG = PanelG({})
  const modalG = findComponent(mountG, 'LoginModal')
  assert.ok(modalG, 'google provider mounts a LoginModal')
  assert.equal(modalG.props.providerId, 'google', 'mounted modal belongs to the google provider')
  // 直接用 mount props 调用（stub 的 useState 槽位与 mount 渲染同序）。
  seekState(1000)
  const gModal = modalG.type(modalG.props)
  const keyInput = findPasswordInput(gModal)
  assert.ok(keyInput?.props?.onChange, 'API Key input is wired')
  keyInput.props.onChange({ target: { value: 'sk-gtest-123' } })
  seekState(1000)
  const filled = modalG.type(modalG.props)
  const addBtn = findButtonByText(filled, '添加 API Key')
  assert.ok(addBtn && !addBtn.props.disabled, 'add button enables after entering a key')
  await addBtn.props.onClick()
  const actionPost = posts.find(p => String(p.url).includes('/action'))
  assert.ok(actionPost, 'clicking add issues the action request')
  const sent = JSON.parse(actionPost.body ?? '{}')
  assert.equal(sent.action, 'login-api-key', 'action is login-api-key')
  assert.equal(sent.providerId, 'google', 'providerId routes to the google member')
  assert.equal(sent.key, 'sk-gtest-123', 'typed key is sent')
}

console.log('render-test: model label seat + label rendering + builtin provider dropdown OK')
// The React stub's useEffect has no cleanup, so status-polling intervals stay
// alive; exit explicitly after all assertions have run.
process.exit(process.exitCode ?? 0)
