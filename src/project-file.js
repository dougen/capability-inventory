import { promises as fs } from 'node:fs'
import path from 'node:path'
import {
  PROJECT_MCP_RELATIVE,
  atomicWriteJson,
  errorMessage,
  isRecord,
  sha256,
} from './util.js'
import { validateMcpServerEntry } from './mcp-config.js'

export class ProjectMcpFileError extends Error {
  constructor(message, code = 'PROJECT_MCP_FILE') {
    super(message)
    this.code = code
  }
}

export function projectMcpPath(projectRoot) {
  return path.join(projectRoot, PROJECT_MCP_RELATIVE)
}

/** Validate one project server entry. `enabled` is owned by this plugin; all other fields use DSH's MCP schema. */
export function validateServerEntry(ctx, name, entry) {
  return validateMcpServerEntry(ctx, name, entry, { pathPrefix: ['mcpServers'], scope: 'project' })
}

export function publicConfigSummary(config) {
  const raw = isRecord(config) ? config : {}
  if (raw.transport === 'stdio') {
    return {
      transport: 'stdio',
      command: raw.command,
      args: Array.isArray(raw.args) ? [...raw.args] : [],
      cwd: raw.cwd || '',
      envKeys: isRecord(raw.env) ? Object.keys(raw.env) : [],
    }
  }
  return {
    transport: 'streamable-http',
    url: raw.url,
    headerKeys: isRecord(raw.headers) ? Object.keys(raw.headers) : [],
  }
}

/**
 * Read the project-owned file without changing it. Invalid JSON is a file-level
 * error; malformed individual servers remain visible so siblings still work.
 */
export async function readProjectFile(projectRoot, ctx) {
  const filePath = projectMcpPath(projectRoot)
  let rawText
  try {
    rawText = await fs.readFile(filePath, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return { filePath, exists: false, revision: '', entries: [], fileError: null }
    }
    return { filePath, exists: true, revision: '', entries: [], fileError: errorMessage(error) }
  }
  const revision = sha256(rawText)
  let parsed
  try {
    parsed = JSON.parse(rawText)
  } catch (error) {
    return { filePath, exists: true, revision, entries: [], fileError: `JSON 解析失败：${errorMessage(error)}` }
  }
  if (!isRecord(parsed) || !isRecord(parsed.mcpServers)) {
    return { filePath, exists: true, revision, entries: [], fileError: '文件顶层必须是包含 mcpServers 对象的 JSON。' }
  }
  const extra = Object.keys(parsed).filter(key => key !== 'mcpServers')
  const entries = []
  for (const [name, entry] of Object.entries(parsed.mcpServers)) {
    const result = validateServerEntry(ctx, name, entry)
    entries.push({
      name,
      raw: isRecord(entry) ? entry : {},
      enabled: isRecord(entry) ? entry.enabled !== false : true,
      revision,
      ...result,
    })
  }
  return {
    filePath,
    exists: true,
    revision,
    entries,
    fileError: extra.length ? `不支持的顶层字段：${extra.join(', ')}` : null,
  }
}

function parseWritable(rawText) {
  let parsed
  try {
    parsed = JSON.parse(rawText)
  } catch (error) {
    throw new ProjectMcpFileError(`项目 MCP 文件无法解析：${errorMessage(error)}`)
  }
  if (!isRecord(parsed) || !isRecord(parsed.mcpServers)) {
    throw new ProjectMcpFileError('项目 MCP 文件顶层必须包含 mcpServers 对象。')
  }
  const extra = Object.keys(parsed).filter(key => key !== 'mcpServers')
  if (extra.length) throw new ProjectMcpFileError(`不支持的顶层字段：${extra.join(', ')}`)
  return parsed
}

async function readRawForWrite(filePath, expectedRevision) {
  let text = ''
  let exists = false
  try {
    text = await fs.readFile(filePath, 'utf8')
    exists = true
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
  const revision = exists ? sha256(text) : ''
  if (expectedRevision !== undefined && expectedRevision !== revision) {
    throw new ProjectMcpFileError('项目 MCP 文件已被其他操作修改，请重新载入后再提交。', 'REVISION_CONFLICT')
  }
  const parsed = exists ? parseWritable(text) : { mcpServers: {} }
  return { parsed, exists }
}

export async function putProjectServer(projectRoot, ctx, name, entry, expectedRevision) {
  const validation = validateServerEntry(ctx, name, entry)
  if (!validation.ok) throw new ProjectMcpFileError(validation.error, 'INVALID_CONFIG')
  const filePath = projectMcpPath(projectRoot)
  const { parsed } = await readRawForWrite(filePath, expectedRevision)
  const stored = { ...entry }
  if (stored.enabled === undefined) stored.enabled = true
  Object.defineProperty(parsed.mcpServers, name, {
    value: stored,
    enumerable: true,
    configurable: true,
    writable: true,
  })
  await atomicWriteJson(filePath, parsed, 0o644)
  return {
    revision: sha256(await fs.readFile(filePath, 'utf8')),
    fingerprint: validation.fingerprint,
    enabled: validation.enabled,
  }
}

export async function setProjectServerEnabled(projectRoot, ctx, name, enabled, expectedRevision) {
  if (typeof enabled !== 'boolean') throw new ProjectMcpFileError('enabled 必须是布尔值。', 'INVALID_CONFIG')
  if (typeof expectedRevision !== 'string' || !expectedRevision) {
    throw new ProjectMcpFileError('项目 MCP 文件版本无效，请重新载入后再提交。', 'REVISION_CONFLICT')
  }
  const filePath = projectMcpPath(projectRoot)
  const { parsed } = await readRawForWrite(filePath, expectedRevision)
  if (!Object.hasOwn(parsed.mcpServers, name)) throw new ProjectMcpFileError('该 server 已不存在。', 'NOT_FOUND')
  const current = parsed.mcpServers[name]
  if (!isRecord(current)) throw new ProjectMcpFileError('该 server 配置无效，无法切换启停。', 'INVALID_CONFIG')
  const stored = { ...current, enabled }
  const validation = validateServerEntry(ctx, name, stored)
  if (!validation.ok) throw new ProjectMcpFileError(validation.error, 'INVALID_CONFIG')
  Object.defineProperty(parsed.mcpServers, name, {
    value: stored,
    enumerable: true,
    configurable: true,
    writable: true,
  })
  await atomicWriteJson(filePath, parsed, 0o644)
  return {
    revision: sha256(await fs.readFile(filePath, 'utf8')),
    fingerprint: validation.fingerprint,
    enabled,
  }
}

export async function deleteProjectServer(projectRoot, name, expectedRevision) {
  const filePath = projectMcpPath(projectRoot)
  const { parsed } = await readRawForWrite(filePath, expectedRevision)
  if (!Object.hasOwn(parsed.mcpServers, name)) throw new ProjectMcpFileError('该 server 已不存在。', 'NOT_FOUND')
  delete parsed.mcpServers[name]
  await atomicWriteJson(filePath, parsed, 0o644)
  return { revision: sha256(await fs.readFile(filePath, 'utf8')) }
}

export async function readRawEntryForEdit(projectRoot, name) {
  const filePath = projectMcpPath(projectRoot)
  const text = await fs.readFile(filePath, 'utf8')
  const parsed = parseWritable(text)
  if (!Object.hasOwn(parsed.mcpServers, name)) throw new ProjectMcpFileError('该 server 已不存在。', 'NOT_FOUND')
  const entry = parsed.mcpServers[name]
  return { entry, revision: sha256(text) }
}
