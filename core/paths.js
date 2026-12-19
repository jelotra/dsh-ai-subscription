import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const PACKAGE_NAME = 'dsh-pi-ai-connector'
export const DATA_DIR_NAME = '.dsh-pi-ai-connector'

export function resolveDshHome() {
  const override = process.env.DSH_HOME
  if (typeof override === 'string' && override.trim() !== '') return override.trim()
  return path.join(os.homedir(), '.dsh')
}

function profileDeclaresPlugin(profileDir) {
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(profileDir, 'package.json'), 'utf8'))
    return ['dependencies', 'devDependencies', 'optionalDependencies'].some(section =>
      manifest?.[section] && typeof manifest[section][PACKAGE_NAME] === 'string')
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
  if (profileDir) return path.join(profileDir, DATA_DIR_NAME)
  return path.join(resolveDshHome(), DATA_DIR_NAME)
}
