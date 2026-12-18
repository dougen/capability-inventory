import {
  SERVER_NAME_PATTERN,
  errorMessage,
  isRecord,
} from './util.js'

const SETTINGS_NAMESPACE = 'mcp-manager'
const MCP_PREFIX = 'mcp__'

function pluginError(message, status, code) {
  const error = new Error(message)
  error.status = status
  error.code = code
  return error
}

function invalidConfig(message) {
  return pluginError(message, 400, 'INVALID_CONFIG')
}

function conflictError() {
  return pluginError('全局 MCP 配置已被其他操作修改，请重新载入后再提交。', 409, 'REVISION_CONFLICT')
}

function notFoundError() {
  return pluginError('该全局 MCP server 不存在或不可编辑。', 404, 'NOT_FOUND')
}

function settingsService(ctx) {
  const settings = ctx.get?.('settings')
  if (!settings?.describe || !settings?.mutate) throw new Error('DSH settings 服务不可用。')
  return settings
}

function managedServers(ctx) {
  try {
    const list = ctx.get('mcpManager')?.list?.()
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

function hostTools(ctx) {
  try {
    return [...(ctx.get('tools')?.getAll?.() ?? [])]
  } catch {
    return []
  }
}

function mapManagedStatus(status) {
  switch (status?.state) {
    case 'connected': return 'connected'
    case 'connecting':
    case 'reconnecting': return 'connecting'
    case 'disabled': return 'disabled'
    case 'waiting-authorization': return 'pending-auth'
    case 'disconnected':
    case 'closed': return 'disconnected'
    case 'failed':
    case 'waiting-credentials':
    default: return 'failed'
  }
}

function statusForEntry(entry, view) {
  if (entry.enabled === false) return { code: 'disabled' }
  if (!view) return { code: 'connecting' }
  return { code: mapManagedStatus(view.status) }
}

function mcpToolNames(tools, serverName) {
  return tools
    .filter(tool => typeof tool.name === 'string' && tool.name.startsWith(`${MCP_PREFIX}${serverName}__`))
    .map(tool => tool.name)
    .sort()
}

function serverEntries(value) {
  return isRecord(value?.servers) ? value.servers : {}
}

export function validateGlobalServerEntry(ctx, name, entry) {
  if (!SERVER_NAME_PATTERN.test(name)) {
    return { ok: false, error: '名称只能包含字母、数字、下划线和连字符，长度 1–32。' }
  }
  if (!isRecord(entry)) return { ok: false, error: '配置必须是 JSON 对象。' }
  if (entry.enabled !== undefined && typeof entry.enabled !== 'boolean') {
    return { ok: false, error: 'enabled 必须是布尔值。' }
  }
  if (entry.transport !== 'stdio' && entry.transport !== 'streamable-http') {
    const actual = entry.transport === undefined ? '未设置' : JSON.stringify(entry.transport)
    return { ok: false, error: `transport 必须是 "stdio" 或 "streamable-http"（当前为 ${actual}）。` }
  }
  if (entry.transport === 'stdio') {
    if (typeof entry.command !== 'string' || !entry.command.trim()) {
      return { ok: false, error: 'stdio 配置需要非空的 command。' }
    }
    if (entry.args !== undefined && (!Array.isArray(entry.args) || entry.args.some(value => typeof value !== 'string'))) {
      return { ok: false, error: 'args 必须是字符串数组。' }
    }
    if (entry.env !== undefined && (!isRecord(entry.env) || Object.values(entry.env).some(value => typeof value !== 'string'))) {
      return { ok: false, error: 'env 必须是字符串映射。' }
    }
    if (entry.cwd !== undefined && typeof entry.cwd !== 'string') {
      return { ok: false, error: 'cwd 必须是字符串。' }
    }
  } else {
    if (typeof entry.url !== 'string' || !entry.url.trim()) {
      return { ok: false, error: 'streamable-http 配置需要非空的 url。' }
    }
    if (entry.headers !== undefined && (!isRecord(entry.headers) || Object.values(entry.headers).some(value => typeof value !== 'string'))) {
      return { ok: false, error: 'headers 必须是字符串映射。' }
    }
  }
  for (const key of ['startupTimeoutMs', 'toolCallTimeoutMs', 'closeTimeoutMs']) {
    if (entry[key] !== undefined && (!Number.isFinite(entry[key]) || entry[key] <= 0)) {
      return { ok: false, error: `${key} 必须是正数。` }
    }
  }
  if (entry.toolLoading !== undefined && entry.toolLoading !== 'eager' && entry.toolLoading !== 'on-demand') {
    return { ok: false, error: `toolLoading 必须是 "eager" 或 "on-demand"（当前为 ${JSON.stringify(entry.toolLoading)}）。` }
  }
  const host = ctx?.get?.('mcpClientHost')
  if (host?.validate) {
    const config = { ...entry }
    delete config.enabled
    try {
      host.validate({ ...config, serverName: name }, ['servers', name])
    } catch (error) {
      return { ok: false, error: errorMessage(error) }
    }
  }
  return { ok: true, config: entry, enabled: entry.enabled !== false }
}

/**
 * Native global MCP management: reads and edits the mcp-manager settings
 * document through DSH's Settings service. The manager itself owns connecting,
 * restarting and OAuth for these configured servers.
 */
export class GlobalMcpManager {
  constructor(ctx) {
    this.ctx = ctx
  }

  descriptor() {
    const settings = settingsService(this.ctx)
    const row = settings.describe().find(item => item.ns === SETTINGS_NAMESPACE)
    if (!row) throw new Error('找不到 DSH 全局 MCP 配置项 mcp-manager。')
    return row
  }

  async current() {
    const row = this.descriptor()
    const entries = isRecord(row.value?.servers) ? row.value.servers : {}
    return { row, entries }
  }

  async snapshot() {
    let row
    try {
      row = this.descriptor()
    } catch (error) {
      return { revision: 0, servers: [], error: errorMessage(error) }
    }
    const entries = isRecord(row.value?.servers) ? row.value.servers : {}
    const inheritedEntries = serverEntries(row.base)
    const views = new Map(managedServers(this.ctx).map(view => [view.name, view]))
    const tools = hostTools(this.ctx)
    const servers = Object.entries(entries).map(([name, raw]) => {
      const entry = isRecord(raw) ? raw : {}
      const enabled = entry.enabled !== false
      const view = views.get(name)
      const status = statusForEntry(entry, view)
      return {
        name,
        enabled,
        valid: true,
        authorized: true,
        fingerprint: '',
        status,
        error: view?.status?.lastError || '',
        toolLoading: entry.toolLoading === 'on-demand' ? 'on-demand' : 'eager',
        inherited: Object.hasOwn(inheritedEntries, name),
        tools: mcpToolNames(tools, name).map(toolName => ({
          name: toolName,
          status: status.code === 'connected' ? 'visible' : 'unavailable',
        })),
        source: 'global',
      }
    })
    return { revision: row.revision, servers, error: null }
  }

  async rawEntryForEdit(name) {
    const { row, entries } = await this.current()
    if (!Object.hasOwn(entries, name)) throw notFoundError()
    const entry = entries[name]
    if (!isRecord(entry)) throw notFoundError()
    return { entry: structuredClone(entry), revision: row.revision }
  }

  async putServer(name, entry, expectedRevision) {
    const validation = validateGlobalServerEntry(this.ctx, name, entry)
    if (!validation.ok) throw invalidConfig(validation.error)
    const settings = settingsService(this.ctx)
    const { row, entries } = await this.current()
    if (expectedRevision !== undefined && expectedRevision !== row.revision) throw conflictError()
    try {
      await settings.mutate(SETTINGS_NAMESPACE, [
        { op: 'set', path: ['servers', name], value: entry },
      ], row.revision)
    } catch (error) {
      if (error?.name === 'SettingsConflictError') throw conflictError()
      throw invalidConfig(errorMessage(error))
    }
    return this.snapshot()
  }

  async deleteServer(name, expectedRevision) {
    const settings = settingsService(this.ctx)
    const { row, entries } = await this.current()
    if (!Object.hasOwn(entries, name)) throw notFoundError()
    if (Object.hasOwn(serverEntries(row.base), name)) {
      throw pluginError('该全局 MCP server 来自继承配置，无法在此删除；可将其停用。', 409, 'INHERITED_SERVER')
    }
    if (expectedRevision !== undefined && expectedRevision !== row.revision) throw conflictError()
    try {
      await settings.mutate(SETTINGS_NAMESPACE, [
        { op: 'unset', path: ['servers', name] },
      ], row.revision)
    } catch (error) {
      if (error?.name === 'SettingsConflictError') throw conflictError()
      throw invalidConfig(errorMessage(error))
    }
    return this.snapshot()
  }
}
