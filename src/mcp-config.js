import {
  SERVER_NAME_PATTERN,
  errorMessage,
  fingerprintConfig,
  isRecord,
} from './util.js'

/**
 * Validate one MCP server entry. `enabled` is owned by this plugin; all other
 * fields use DSH's MCP schema. Project entries disallow OAuth; global entries
 * allow it on streamable-http servers.
 */
export function validateMcpServerEntry(ctx, name, entry, { pathPrefix, scope }) {
  if (!SERVER_NAME_PATTERN.test(name)) {
    return { ok: false, error: '名称只能包含字母、数字、下划线和连字符，长度 1–32。' }
  }
  if (!isRecord(entry)) return { ok: false, error: '配置必须是 JSON 对象。' }
  if (entry.enabled !== undefined && typeof entry.enabled !== 'boolean') {
    return { ok: false, error: 'enabled 必须是布尔值。' }
  }
  const config = { ...entry }
  delete config.enabled
  if (config.transport !== 'stdio' && config.transport !== 'streamable-http') {
    const actual = config.transport === undefined ? '未设置' : JSON.stringify(config.transport)
    return { ok: false, error: `transport 必须是 "stdio" 或 "streamable-http"（当前为 ${actual}）。` }
  }
  if (config.transport === 'stdio') {
    if (typeof config.command !== 'string' || !config.command.trim()) {
      return { ok: false, error: 'stdio 配置需要非空的 command。' }
    }
    if (config.args !== undefined && (!Array.isArray(config.args) || config.args.some(value => typeof value !== 'string'))) {
      return { ok: false, error: 'args 必须是字符串数组。' }
    }
    if (config.env !== undefined && (!isRecord(config.env) || Object.values(config.env).some(value => typeof value !== 'string'))) {
      return { ok: false, error: 'env 必须是字符串映射。' }
    }
    if (config.cwd !== undefined && typeof config.cwd !== 'string') {
      return { ok: false, error: 'cwd 必须是字符串。' }
    }
    if (config.oauth !== undefined) return { ok: false, error: 'stdio 不支持 oauth。' }
  } else {
    if (typeof config.url !== 'string' || !config.url.trim()) {
      return { ok: false, error: 'streamable-http 配置需要非空的 url。' }
    }
    if (config.headers !== undefined && (!isRecord(config.headers) || Object.values(config.headers).some(value => typeof value !== 'string'))) {
      return { ok: false, error: 'headers 必须是字符串映射。' }
    }
    if (scope === 'project' && config.oauth !== undefined) {
      return { ok: false, error: '项目级暂不支持 OAuth，请使用 headers 或凭据模板。' }
    }
  }
  for (const key of ['startupTimeoutMs', 'toolCallTimeoutMs', 'closeTimeoutMs']) {
    if (config[key] !== undefined && (!Number.isFinite(config[key]) || config[key] <= 0)) {
      return { ok: false, error: `${key} 必须是正数。` }
    }
  }
  if (config.toolLoading !== undefined && config.toolLoading !== 'eager' && config.toolLoading !== 'on-demand') {
    return { ok: false, error: `toolLoading 必须是 "eager" 或 "on-demand"（当前为 ${JSON.stringify(config.toolLoading)}）。` }
  }
  const host = ctx?.get?.('mcpClientHost')
  if (typeof host?.validate === 'function') {
    try {
      host.validate({ ...config, serverName: name }, [...pathPrefix, name])
    } catch (error) {
      return { ok: false, error: errorMessage(error) }
    }
  }
  return {
    ok: true,
    config,
    enabled: entry.enabled !== false,
    fingerprint: fingerprintConfig(entry),
  }
}
