import { existsSync } from 'node:fs'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { normalizeForCompare } from './util.js'

export const AGENT_FILE_NAMES = ['AGENTS.md', 'CLAUDE.md', 'AGENTS.local.md', 'CLAUDE.local.md']
export const DISABLED_SUFFIX = '.capinv-disabled'

export function globalAgentsRoots() {
  const dshHome = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
  const agentsHome = process.env.DSH_AGENTS_HOME || path.join(os.homedir(), '.agents')
  return [path.join(dshHome, 'AGENTS.md'), path.join(agentsHome, 'AGENTS.md')]
}

export function disabledAgentPath(filePath) {
  return `${filePath}${DISABLED_SUFFIX}`
}

export function globalAgentPaths() {
  return globalAgentsRoots()
}

export function agentCandidatePaths(root, cwd) {
  const paths = [...globalAgentsRoots()]
  let directory = path.resolve(root)
  const stop = path.resolve(cwd || root)
  for (;;) {
    for (const name of AGENT_FILE_NAMES) paths.push(path.join(directory, name))
    if (normalizeForCompare(directory) === normalizeForCompare(stop)) break
    const relative = path.relative(directory, stop)
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) break
    directory = path.join(directory, relative.split(path.sep)[0])
  }
  return paths
}

function agentsError(status, code, message) {
  const error = new Error(message)
  error.status = status
  error.code = code
  return error
}

function resolveAllowedAgentPath(requested, allowed) {
  if (typeof requested !== 'string' || !requested.trim()) {
    throw agentsError(400, 'INVALID_AGENT_PATH', 'AGENTS.md 文件路径无效。')
  }
  let logical = path.resolve(requested)
  if (logical.endsWith(DISABLED_SUFFIX)) logical = logical.slice(0, -DISABLED_SUFFIX.length)
  const allowedKeys = new Set((allowed || []).map(normalizeForCompare))
  if (!allowedKeys.has(normalizeForCompare(logical))) {
    throw agentsError(400, 'INVALID_AGENT_PATH', '该路径不是可管理的 AGENTS.md 文件。')
  }
  return logical
}

function agentFileState(logical) {
  const enabled = existsSync(logical)
  const disabled = existsSync(disabledAgentPath(logical))
  if (enabled && disabled) {
    throw agentsError(409, 'AGENT_STATE_CONFLICT', '同一路径同时存在启用和停用文件，无法判断当前状态。')
  }
  return { enabled, disabled, actual: enabled ? logical : disabled ? disabledAgentPath(logical) : '' }
}

export async function readAgentFile(requested, allowed) {
  const logical = resolveAllowedAgentPath(requested, allowed)
  const state = agentFileState(logical)
  if (!state.actual) throw agentsError(404, 'AGENT_NOT_FOUND', 'AGENTS.md 文件不存在。')
  const content = await fs.readFile(state.actual, 'utf8')
  return { path: logical, enabled: state.enabled, content }
}

export async function saveAgentFile(requested, content, allowed) {
  if (typeof content !== 'string') {
    throw agentsError(400, 'INVALID_AGENT_CONTENT', '文件内容必须是字符串。')
  }
  const logical = resolveAllowedAgentPath(requested, allowed)
  const state = agentFileState(logical)
  if (!state.actual) throw agentsError(404, 'AGENT_NOT_FOUND', 'AGENTS.md 文件不存在。')
  await fs.writeFile(state.actual, content, 'utf8')
  return { path: logical, enabled: state.enabled, content }
}

export async function setAgentEnabled(requested, enabled, allowed) {
  if (typeof enabled !== 'boolean') {
    throw agentsError(400, 'INVALID_REQUEST', 'enabled 必须是布尔值。')
  }
  const logical = resolveAllowedAgentPath(requested, allowed)
  const state = agentFileState(logical)
  if (!state.actual) throw agentsError(404, 'AGENT_NOT_FOUND', 'AGENTS.md 文件不存在。')
  if (state.enabled && !enabled) {
    await fs.rename(logical, disabledAgentPath(logical))
  } else if (!state.enabled && enabled) {
    await fs.rename(disabledAgentPath(logical), logical)
  }
  return { path: logical, enabled }
}
