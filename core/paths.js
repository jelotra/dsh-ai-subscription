import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const PACKAGE_NAME = 'dsh-ai-subscription'
export const DATA_DIR_NAME = '.dsh-ai-subscription'
// 旧包名的数据目录：改名后仍能发现旧 profile/读到既有偏好与缓存。
const LEGACY_PACKAGE_NAMES = ['dsh-pi-ai-connector']
const LEGACY_DATA_DIR_NAMES = ['.dsh-pi-ai-connector']

export function resolveDshHome() {
  const override = process.env.DSH_HOME
  if (typeof override === 'string' && override.trim() !== '') return override.trim()
  return path.join(os.homedir(), '.dsh')
}

function profileDeclaresPlugin(profileDir) {
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(profileDir, 'package.json'), 'utf8'))
    const names = [PACKAGE_NAME, ...LEGACY_PACKAGE_NAMES]
    return ['dependencies', 'devDependencies', 'optionalDependencies'].some(section =>
      names.some(name => manifest?.[section] && typeof manifest[section][name] === 'string'))
  } catch {
    return false
  }
}

export function discoverProfileDir() {
  const envProfileDir = process.env.DSH_PROFILE_DIR
  if (typeof envProfileDir === 'string' && envProfileDir.trim() !== '' && profileDeclaresPlugin(envProfileDir.trim())) {
    return envProfileDir.trim()
  }
  const profilesRoot = path.join(resolveDshHome(), 'profiles')
  let entries
  try {
    entries = fs.readdirSync(profilesRoot, { withFileTypes: true })
  } catch {
    return undefined
  }
  const candidates = entries
    .filter(entry => entry.isDirectory() || entry.isSymbolicLink())
    .map(entry => path.join(profilesRoot, entry.name))
    .filter(profileDeclaresPlugin)
  if (candidates.length === 0) return undefined
  const preferred = process.env.DSH_PROFILE
  if (typeof preferred === 'string' && preferred !== '') {
    const hit = candidates.find(dir => path.basename(dir) === preferred)
    if (hit) return hit
  }
  if (candidates.length === 1) return candidates[0]
  return candidates.find(dir => path.basename(dir) === 'desktop') ?? candidates[0]
}

export function resolveDataDir() {
  const override = process.env.DSH_PI_AI_CONNECTOR_DATA_DIR
  if (typeof override === 'string' && override.trim() !== '') return override.trim()
  const profileDir = discoverProfileDir()
  const roots = [profileDir, resolveDshHome()].filter(Boolean)
  for (const root of roots) {
    const dataDir = path.join(root, DATA_DIR_NAME)
    if (fs.existsSync(dataDir)) return dataDir
    for (const legacy of LEGACY_DATA_DIR_NAMES) {
      const fallback = path.join(root, legacy)
      if (fs.existsSync(fallback)) return fallback
    }
  }
  // 尚无数据目录：用新名建立，后续读写会创建它。
  return path.join(roots[0], DATA_DIR_NAME)
}
