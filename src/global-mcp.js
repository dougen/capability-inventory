import { createHash } from 'node:crypto'
import {
  SERVER_NAME_PATTERN,
  errorMessage,
  isRecord,
  stableStringify,
} from './util.js'

const SETTINGS_NAMESPACE = 'mcp-manager'
const MCP_PREFIX = 'mcp__'
const MANAGER_ROW_PLUGIN = '@deepseek-ai/dsh-mcp-manager/server'
const CLIENT_ROW_PLUGIN = '@deepseek-ai/dsh-mcp-client'
const ROW_PLUGINS = new Set([MANAGER_ROW_PLUGIN, CLIENT_ROW_PLUGIN])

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

function unavailableError(message, code) {
  return pluginError(message, 400, code)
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

function configEditor(ctx) {
  const editor = ctx.get?.('configEditor')
  return editor?.configuration ? editor : undefined
}

function pluginManager(ctx) {
  const manager = ctx.get?.('pluginManager')
  return manager?.setPluginEnabled ? manager : undefined
}

function rowConfig(row) {
  return isRecord(row?.entry?.options?.config) ? row.entry.options.config : {}
}

function rowServerName(row) {
  const config = rowConfig(row)
  if (typeof config.serverName === 'string' && config.serverName) return config.serverName
  return String(row?.entry?.options?.id || '')
}

function rowDisabled(row) {
  try {
    return Boolean(row.entry.disabled)
  } catch {
    return row.entry.options.disabled === true
  }
}

function rowRevision(row) {
  const id = row.entry.options.id
  return createHash('sha256').update(stableStringify({
    id,
    name: row.entry.options.name,
    config: row.entry.options.config ?? {},
    disabled: rowDisabled(row),
  })).digest('hex').slice(0, 32)
}

function configuredRows(ctx) {
  const editor = configEditor(ctx)
  if (!editor) return []
  const rows = editor.configuration()
  if (!Array.isArray(rows)) return []
  return rows.filter(row => ROW_PLUGINS.has(row?.entry?.options?.name)
    && typeof row.entry.options.id === 'string')
}

function findRow(ctx, name) {
  return configuredRows(ctx).find(row => rowServerName(row) === name)
}

function rowTools(tools, serverName, connected) {
  return mcpToolNames(tools, serverName).map(toolName => ({
    name: toolName,
    status: connected ? 'visible' : 'unavailable',
  }))
}

function rowStatus(row, name, view, tools) {
  if (rowDisabled(row)) return { code: 'disabled' }
  if (row.entry.options.name === MANAGER_ROW_PLUGIN) {
    return { code: view ? mapManagedStatus(view.status) : 'failed' }
  }
  if (mcpToolNames(tools, name).length > 0) return { code: 'connected' }
  return { code: row.entry.fiber ? 'connecting' : 'failed' }
}

function rowToggleError(result) {
  const application = result?.application
  if (!application || application === 'applied') return undefined
  if (application === 'restart-required') {
    return pluginError('开关已保存，将在 DSH 重启后生效。', 409, 'RESTART_REQUIRED')
  }
  const diagnostic = result?.error?.diagnostic || result?.error?.message || result?.error?.code
  return pluginError(diagnostic || '切换全局 MCP server 失败。', 400, 'ROW_TOGGLE_FAILED')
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
 * Global MCP management: reads and edits the mcp-manager settings document and
 * the MCP server rows declared in the profile composition. The DSH manager owns
 * connecting, restarting and OAuth for these servers; settings entries are
 * written through Settings and standalone rows through the ConfigEditor and
 * PluginManager.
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
    const servers = []
    const seen = new Set()
    for (const [name, raw] of Object.entries(entries)) {
      const entry = isRecord(raw) ? raw : {}
      const enabled = entry.enabled !== false
      const view = views.get(name)
      const status = statusForEntry(entry, view)
      servers.push({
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
        rowBased: false,
        revision: row.revision,
      })
      seen.add(name)
    }
    let rows = []
    try {
      rows = configuredRows(this.ctx)
    } catch {
      rows = []
    }
    for (const item of rows) {
      const name = rowServerName(item)
      if (!name || seen.has(name)) continue
      seen.add(name)
      const config = rowConfig(item)
      const enabled = !rowDisabled(item)
      const view = views.get(name)
      const status = rowStatus(item, name, view, tools)
      const connected = status.code === 'connected'
      servers.push({
        name,
        enabled,
        valid: true,
        authorized: true,
        fingerprint: '',
        status,
        error: view?.status?.lastError || '',
        toolLoading: config.toolLoading === 'on-demand' ? 'on-demand' : 'eager',
        inherited: item.inserted !== true,
        tools: rowTools(tools, name, connected),
        source: 'global',
        rowBased: true,
        rowId: item.entry.options.id,
        revision: rowRevision(item),
      })
    }
    return { revision: row.revision, servers, error: null }
  }

  async rawEntryForEdit(name) {
    const { row, entries } = await this.current()
    if (Object.hasOwn(entries, name)) {
      const entry = entries[name]
      if (!isRecord(entry)) throw notFoundError()
      return { entry: structuredClone(entry), revision: row.revision, rowBased: false }
    }
    const item = findRow(this.ctx, name)
    if (!item) throw notFoundError()
    const entry = structuredClone(rowConfig(item))
    delete entry.serverName
    entry.enabled = !rowDisabled(item)
    const validation = validateGlobalServerEntry(this.ctx, name, entry)
    return {
      entry,
      revision: rowRevision(item),
      rowBased: true,
      error: validation.ok ? '' : validation.error,
    }
  }

  async putServer(name, entry, expectedRevision) {
    const validation = validateGlobalServerEntry(this.ctx, name, entry)
    if (!validation.ok) throw invalidConfig(validation.error)
    const { row, entries } = await this.current()
    if (Object.hasOwn(entries, name) || !findRow(this.ctx, name)) {
      const settings = settingsService(this.ctx)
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
    return this.putRow(name, entry, expectedRevision)
  }

  async putRow(name, entry, expectedRevision) {
    const item = findRow(this.ctx, name)
    if (!item) throw notFoundError()
    const editor = configEditor(this.ctx)
    if (!editor?.editRow) {
      throw unavailableError('DSH 配置编辑器不可用，无法修改 profile 中的 MCP 配置行。', 'ROW_EDITOR_UNAVAILABLE')
    }
    const expected = rowRevision(item)
    if (expectedRevision !== undefined && expectedRevision !== expected) throw conflictError()
    const nextConfig = { ...structuredClone(entry), serverName: name }
    delete nextConfig.enabled
    delete nextConfig.name
    const desiredEnabled = entry.enabled !== false
    let stale = false
    try {
      await editor.editRow(item.entry, (current) => {
        const currentRow = {
          ...item,
          entry: { ...item.entry, options: { ...item.entry.options, config: current } },
        }
        if (rowRevision(currentRow) !== expected) {
          stale = true
          throw conflictError()
        }
        return nextConfig
      })
    } catch (error) {
      if (stale || error?.code === 'REVISION_CONFLICT') throw conflictError()
      throw invalidConfig(errorMessage(error))
    }
    if (desiredEnabled !== !rowDisabled(item)) {
      try {
        await this.setRowEnabled(item.entry.id, desiredEnabled)
      } catch (error) {
        throw pluginError(`配置已保存，但${desiredEnabled ? '启用' : '停用'}失败：${errorMessage(error)}`,
          error?.status || 400, error?.code || 'ROW_TOGGLE_FAILED')
      }
    }
    return this.snapshot()
  }

  async setRowEnabled(entryId, enabled) {
    const manager = pluginManager(this.ctx)
    if (!manager) {
      throw unavailableError('DSH 插件管理服务不可用，无法切换 profile 中的 MCP 配置行。', 'ROW_MANAGER_UNAVAILABLE')
    }
    let result
    try {
      result = await manager.setPluginEnabled(entryId, enabled)
    } catch (error) {
      throw pluginError(errorMessage(error), error?.status || 400, error?.code || 'ROW_TOGGLE_FAILED')
    }
    const refusal = rowToggleError(result)
    if (refusal) throw refusal
  }

  async toggleServer(name, enabled, expectedRevision) {
    if (typeof enabled !== 'boolean') throw invalidConfig('enabled 必须是布尔值。')
    const { row, entries } = await this.current()
    if (Object.hasOwn(entries, name)) {
      const entry = entries[name]
      if (!isRecord(entry)) throw notFoundError()
      if (expectedRevision !== undefined && expectedRevision !== row.revision) throw conflictError()
      const settings = settingsService(this.ctx)
      try {
        await settings.mutate(SETTINGS_NAMESPACE, [
          { op: 'set', path: ['servers', name], value: { ...entry, enabled } },
        ], row.revision)
      } catch (error) {
        if (error?.name === 'SettingsConflictError') throw conflictError()
        throw invalidConfig(errorMessage(error))
      }
      return this.snapshot()
    }
    const item = findRow(this.ctx, name)
    if (!item) throw notFoundError()
    if (expectedRevision !== undefined && expectedRevision !== rowRevision(item)) throw conflictError()
    if (rowDisabled(item) === !enabled) return this.snapshot()
    await this.setRowEnabled(item.entry.id, enabled)
    return this.snapshot()
  }

  async deleteServer(name, expectedRevision) {
    const settings = settingsService(this.ctx)
    const { row, entries } = await this.current()
    if (Object.hasOwn(entries, name)) {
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
    const item = findRow(this.ctx, name)
    if (!item) throw notFoundError()
    if (item.inserted !== true) {
      throw pluginError('该全局 MCP server 来自组合配置，无法在此删除；可将其停用。', 409, 'INHERITED_SERVER')
    }
    if (expectedRevision !== undefined && expectedRevision !== rowRevision(item)) throw conflictError()
    const editor = configEditor(this.ctx)
    if (!editor?.remove) {
      throw unavailableError('DSH 配置编辑器不可用，无法删除 profile 中的 MCP 配置行。', 'ROW_EDITOR_UNAVAILABLE')
    }
    try {
      await editor.remove(item.entry)
    } catch (error) {
      throw invalidConfig(errorMessage(error))
    }
    return this.snapshot()
  }
}
