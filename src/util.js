import { createHash } from 'node:crypto'
import { promises as fs, existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const PLUGIN_ID = 'capability-inventory'
export const CONFIG_FILE_NAME = 'MCP_SERVERS_FILE'
export const PROJECT_MCP_RELATIVE = path.join('.dsh', 'mcp.json')
export const SERVER_NAME_PATTERN = /^[A-Za-z0-9_-]{1,32}$/
export const SKILL_NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function isSkillName(name) {
  return typeof name === 'string' && SKILL_NAME_PATTERN.test(name)
}

export function profileDir(ctx) {
  return ctx?.get?.('profileContext')?.dir || process.env.DSH_PROFILE_DIR || path.join(os.homedir(), '.dsh')
}

export function pluginConfigPath(ctx) {
  return path.join(profileDir(ctx), 'data', PLUGIN_ID, 'config.json')
}

export function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  const keys = Object.keys(value).sort()
  return `{${keys.map(k => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`
}

export function sha256(value) {
  return createHash('sha256').update(value).digest('hex')
}

export function sha1(value) {
  return createHash('sha1').update(value).digest('hex')
}

export function fingerprintConfig(config) {
  const copy = { ...config }
  delete copy.enabled
  return sha256(stableStringify(copy))
}

export function normalizeForCompare(p) {
  const resolved = path.resolve(p)
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

export function isInside(parent, child) {
  const rel = path.relative(path.resolve(parent), path.resolve(child))
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

export function projectRootFor(cwd) {
  let dir = path.resolve(cwd)
  for (;;) {
    if (existsSync(path.join(dir, '.git'))) return dir
    const up = path.dirname(dir)
    if (up === dir) return path.resolve(cwd)
    dir = up
  }
}

export async function readJsonFile(file) {
  let text
  try {
    text = await fs.readFile(file, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return undefined
    throw error
  }
  return JSON.parse(text)
}

export async function atomicWriteJson(file, value, mode = 0o600) {
  await fs.mkdir(path.dirname(file), { recursive: true })
  const temp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`
  await fs.writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, { encoding: 'utf8', mode })
  await fs.rename(temp, file)
}

export function errorMessage(error) {
  return error instanceof Error ? error.message : String(error)
}

export function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function userHome() {
  return os.homedir()
}

function userDataRoot(envName, defaultDirectory) {
  const configured = process.env[envName]
  const value = configured !== undefined && configured.trim().length > 0
    ? configured
    : path.join(os.homedir(), defaultDirectory)
  if (value === '~') return os.homedir()
  if (value.startsWith('~/') || value.startsWith('~\\')) return path.resolve(path.join(os.homedir(), value.slice(2)))
  return path.resolve(value)
}

export function dshHomeRoot() {
  return userDataRoot('DSH_HOME', '.dsh')
}

export function agentsHomeRoot() {
  return userDataRoot('DSH_AGENTS_HOME', '.agents')
}

export function resolveDisplayedPath(displayPath, projectRoot, candidates = []) {
  if (!displayPath) return displayPath
  const relative = path.resolve(projectRoot, displayPath)
  if (candidates.some(candidate => normalizeForCompare(candidate) === normalizeForCompare(relative))) return relative
  const home = os.homedir()
  const globalDisplays = new Map([
    ['~/.dsh/AGENTS.md', path.join(home, '.dsh', 'AGENTS.md')],
    ['~/.agents/AGENTS.md', path.join(home, '.agents', 'AGENTS.md')],
    ['$DSH_HOME/AGENTS.md', path.join(dshHomeRoot(), 'AGENTS.md')],
    ['$DSH_AGENTS_HOME/AGENTS.md', path.join(agentsHomeRoot(), 'AGENTS.md')],
  ])
  if (process.platform === 'win32') {
    for (const [display, resolved] of [...globalDisplays]) globalDisplays.set(display.replaceAll('/', '\\'), resolved)
  }
  if (globalDisplays.has(displayPath)) return globalDisplays.get(displayPath)
  return path.isAbsolute(displayPath) ? displayPath : relative
}

export function sanitizeForLog(text) {
  return String(text).replace(/\$\{[^}]*\}/g, '${credential:***}')
}
