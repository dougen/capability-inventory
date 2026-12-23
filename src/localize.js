const CJK = /[\u4e00-\u9fff]/

const EXACT = new Map([
  ['请求体过大', 'Request body is too large.'],
  ['请求体不是有效的 JSON', 'Request body is not valid JSON.'],
  ['会话不存在', 'Session not found.'],
  ['会话没有可用的工作目录', 'The session has no available working directory.'],
  ['仅允许同源请求。', 'Only same-origin requests are allowed.'],
  ['接口不存在。', 'API endpoint not found.'],
  ['Skill 查看标识无效。', 'Invalid Skill view handle.'],
  ['Skill 名称无效。', 'Invalid Skill name.'],
  ['工具名称无效。', 'Invalid tool name.'],
  ['enabled 必须是布尔值。', '`enabled` must be a boolean.'],
  ['AGENTS.md 文件路径无效。', 'Invalid AGENTS.md file path.'],
  ['该路径不是可管理的 AGENTS.md 文件。', 'This path is not a manageable AGENTS.md file.'],
  ['同一路径同时存在启用和停用文件，无法判断当前状态。', 'Both enabled and disabled files exist at this path; the current state is ambiguous.'],
  ['AGENTS.md 文件不存在。', 'AGENTS.md file not found.'],
  ['文件内容必须是字符串。', 'File content must be a string.'],
  ['全局 MCP 配置已被其他操作修改，请重新载入后再提交。', 'Global MCP configuration was changed by another operation. Reload and submit again.'],
  ['该全局 MCP server 不存在或不可编辑。', 'This global MCP server does not exist or cannot be edited.'],
  ['DSH settings 服务不可用。', 'DSH settings service is unavailable.'],
  ['名称只能包含字母、数字、下划线和连字符，长度 1–32。', 'Names may contain only letters, digits, underscores, and hyphens, with a length of 1–32.'],
  ['配置必须是 JSON 对象。', 'Configuration must be a JSON object.'],
  ['stdio 配置需要非空的 command。', 'A stdio configuration requires a non-empty command.'],
  ['stdio 不支持 oauth。', 'stdio does not support oauth.'],
  ['args 必须是字符串数组。', '`args` must be an array of strings.'],
  ['env 必须是字符串映射。', '`env` must be a string map.'],
  ['cwd 必须是字符串。', '`cwd` must be a string.'],
  ['streamable-http 配置需要非空的 url。', 'A streamable-http configuration requires a non-empty url.'],
  ['headers 必须是字符串映射。', '`headers` must be a string map.'],
  ['项目级暂不支持 OAuth，请使用 headers 或凭据模板。', 'Project-level MCP servers do not support OAuth yet; use headers or credential templates.'],
  ['找不到 DSH 全局 MCP 配置项 mcp-manager。', 'DSH global MCP configuration entry "mcp-manager" was not found.'],
  ['该全局 MCP server 来自继承配置，无法在此删除；可将其停用。', 'This global MCP server comes from inherited configuration and cannot be deleted here; disable it instead.'],
  ['该全局 MCP server 来自组合配置，无法在此删除；可将其停用。', 'This global MCP server comes from the composition configuration and cannot be deleted here; disable it instead.'],
  ['DSH 配置编辑器不可用，无法修改 profile 中的 MCP 配置行。', 'The DSH configuration editor is unavailable; the MCP configuration row in the profile cannot be modified.'],
  ['DSH 配置编辑器不可用，无法删除 profile 中的 MCP 配置行。', 'The DSH configuration editor is unavailable; the MCP configuration row in the profile cannot be deleted.'],
  ['DSH 插件管理服务不可用，无法切换 profile 中的 MCP 配置行。', 'The DSH plugin manager service is unavailable; the MCP configuration row in the profile cannot be switched.'],
  ['开关已保存，将在 DSH 重启后生效。', 'The switch was saved and takes effect after DSH restarts.'],
  ['切换全局 MCP server 失败。', 'Failed to switch the global MCP server.'],
  ['项目 MCP 文件已被其他操作修改，请重新载入后再提交。', 'The project MCP file was changed by another operation. Reload and submit again.'],
  ['项目 MCP 文件版本无效，请重新载入后再提交。', 'The project MCP file revision is invalid. Reload and submit again.'],
  ['文件顶层必须是包含 mcpServers 对象的 JSON。', 'The file top level must be a JSON object containing an mcpServers object.'],
  ['项目 MCP 文件顶层必须包含 mcpServers 对象。', 'The project MCP file top level must contain an mcpServers object.'],
  ['该 server 已不存在。', 'This server no longer exists.'],
  ['该 server 配置无效，无法切换启停。', 'This server configuration is invalid and cannot be enabled or disabled.'],
  ['项目 MCP 配置已变化，请重新查看并确认授权。', 'Project MCP configuration has changed. Review it and confirm authorization again.'],
  ['授权前需要重新确认配置版本。', 'Confirm the configuration revision again before authorizing.'],
  ['项目 MCP 配置已变化或无效，请重新查看后再确认授权。', 'Project MCP configuration has changed or is invalid. Review it again before authorizing.'],
  ['配置无效。', 'Invalid configuration.'],
  ['来源参数无效。', 'Invalid source parameter.'],
  ['来源项目不可用或与当前项目相同。', 'The source project is unavailable or is the current project.'],
  ['来源 MCP 配置无效，无法复制。', 'The source MCP configuration is invalid and cannot be copied.'],
  ['源项目 MCP server 不存在。', 'The source project MCP server does not exist.'],
  ['源项目中的 MCP 配置无效，无法复制。', 'The MCP configuration in the source project is invalid and cannot be copied.'],
  ['该 server 不存在。', 'This server does not exist.'],
  ['注入项来源无效。', 'Invalid injection source kind.'],
  ['注入项名称无效。', 'Invalid injection name.'],
  ['该注入项不存在或已变化。', 'This injection item does not exist or has changed.'],
  ['提示词汇编服务不可用。', 'Prompt assembly service is unavailable.'],
  ['该 Skill 已变化，请关闭后重新打开。', 'This Skill has changed. Close the dialog and open it again.'],
  ['无法读取 Skill 内容：Skill 服务不可用。', 'Unable to read Skill content: the Skill service is unavailable.'],
  ['提供者没有返回这个 Skill（可能已被删除或失效）', 'the provider did not return this Skill (it may have been removed or is no longer available)'],
  ['重连次数已用尽', 'Reconnect attempts exhausted'],
  ['项目 MCP server 未连接', 'The project MCP server is not connected'],
  ['插件配置文件中的 disabledTools 格式无效。', 'Invalid disabledTools format in the plugin configuration file.'],
  ['插件配置文件中的 disabledSkills 格式无效。', 'Invalid disabledSkills format in the plugin configuration file.'],
  ['插件配置文件中的 projectDisabledSkills 格式无效。', 'Invalid projectDisabledSkills format in the plugin configuration file.'],
  ['插件配置文件中的项目路径无效。', 'Invalid project path in the plugin configuration file.'],
  ['插件配置文件中的项目停用 Skill 格式无效。', 'Invalid project-disabled Skill format in the plugin configuration file.'],
  ['项目路径无效。', 'Invalid project path.'],
])

const RULES = [
  [/^系统提示读取失败：([\s\S]*)$/, m => `Failed to read the system prompt: ${translateMessage(m[1], 'en')}`],
  [/^全局技能清单读取失败：([\s\S]*)$/, m => `Failed to read the global Skill inventory: ${translateMessage(m[1], 'en')}`],
  [/^会话技能清单读取失败：([\s\S]*)$/, m => `Failed to read the session Skill inventory: ${translateMessage(m[1], 'en')}`],
  [/^技能清单读取失败：([\s\S]*)$/, m => `Failed to read the Skill inventory: ${translateMessage(m[1], 'en')}`],
  [/^当前项目配置无效：([\s\S]*)$/, m => `The current project configuration is invalid: ${translateMessage(m[1], 'en')}`],
  [/^插件配置文件格式无效：([\s\S]*)$/, m => `Invalid plugin configuration file format: ${m[1]}`],
  [/^当前项目已存在同名 server：([\s\S]*)。$/, m => `The current project already has a server with this name: ${m[1]}.`],
  [/^transport 必须是 "stdio" 或 "streamable-http"（当前为 ([\s\S]*)）。$/, m => `transport must be "stdio" or "streamable-http" (currently ${m[1]}).`],
  [/^toolLoading 必须是 "eager" 或 "on-demand"（当前为 ([\s\S]*)）。$/, m => `toolLoading must be "eager" or "on-demand" (currently ${m[1]}).`],
  [/^([A-Za-z][A-Za-z0-9_]*) 必须是正数。$/, m => `${m[1]} must be a positive number.`],
  [/^JSON 解析失败：([\s\S]*)$/, m => `JSON parse failed: ${translateMessage(m[1], 'en')}`],
  [/^不支持的顶层字段：([\s\S]*)$/, m => `Unsupported top-level fields: ${m[1]}`],
  [/^项目 MCP 文件无法解析：([\s\S]*)$/, m => `Unable to parse the project MCP file: ${translateMessage(m[1], 'en')}`],
  [/^无法读取 Skill 文件（([\s\S]*)）：([\s\S]*)。$/, m => `Unable to read the Skill file (${m[1]}): ${translateFileReason(m[2])}.`],
  [/^无法读取 Skill 内容：([\s\S]*)。$/, m => `Unable to read Skill content: ${translateMessage(m[1], 'en')}.`],
  [/^凭据 "([\s\S]*)" 尚未配置$/, m => `Credential "${m[1]}" is not configured`],
  [/^配置已保存，但(启用|停用)失败：([\s\S]*)$/, m => `Configuration was saved, but ${m[1] === '启用' ? 'enabling' : 'disabling'} failed: ${translateMessage(m[2], 'en')}`],
  [/^MCP 连接关闭超时（([\s\S]*)ms）$/, m => `MCP connection close timed out (${m[1]}ms)`],
  [/^连接超时（([\s\S]*)ms）$/, m => `Connection timed out (${m[1]}ms)`],
  [/^工具调用超时（([\s\S]*)ms）$/, m => `Tool call timed out (${m[1]}ms)`],
  [/^工具 "([\s\S]*)" 已在能力清单中关闭。$/, m => `Tool "${m[1]}" is disabled in Capability inventory.`],
]

function translateFileReason(reason) {
  switch (reason) {
    case '文件不存在': return 'file not found'
    case '没有读取权限': return 'permission denied'
    case '路径不是文件': return 'path is not a file'
    default: return reason
  }
}

export function requestLocale(req) {
  const header = req?.headers?.['x-dsh-locale']
  const value = Array.isArray(header) ? header[0] : header
  const normalized = String(value || '').trim().toLowerCase()
  if (!normalized) return 'zh'
  return normalized.startsWith('zh') ? 'zh' : 'en'
}

export function translateMessage(message, lang = 'zh') {
  if (lang !== 'en' || typeof message !== 'string' || !CJK.test(message)) return message
  const exact = EXACT.get(message)
  if (exact !== undefined) return exact
  for (const [pattern, format] of RULES) {
    const match = pattern.exec(message)
    if (match) return format(match)
  }
  return message
}

const MESSAGE_FIELDS = new Set(['error', 'errors', 'fileError', 'skillSettingsError', 'reason', 'statusDetail', 'message', 'warning', 'warnings'])
const OPAQUE_FIELDS = new Set(['entry', 'content', 'text', 'args', 'env', 'headers', 'command', 'url', 'cwd', 'raw', 'config', 'settings', 'tools'])

function localizeValue(value, lang, field = '') {
  if (OPAQUE_FIELDS.has(field)) return value
  if (typeof value === 'string') return MESSAGE_FIELDS.has(field) ? translateMessage(value, lang) : value
  if (Array.isArray(value)) return value.map(item => localizeValue(item, lang, MESSAGE_FIELDS.has(field) ? field : ''))
  if (!value || typeof value !== 'object') return value
  let changed = false
  const output = {}
  for (const [key, child] of Object.entries(value)) {
    const next = localizeValue(child, lang, key)
    if (next !== child) changed = true
    output[key] = next
  }
  return changed ? output : value
}

export function localizePayload(payload, lang = 'zh') {
  if (lang !== 'en' || !payload || typeof payload !== 'object') return payload
  if (payload.ok === false) {
    if (typeof payload.error?.message !== 'string') return payload
    const message = translateMessage(payload.error.message, lang)
    return message === payload.error.message ? payload : { ...payload, error: { ...payload.error, message } }
  }
  if (payload.ok !== true) return payload
  const data = localizeValue(payload.data, lang, 'data')
  return data === payload.data ? payload : { ...payload, data }
}
