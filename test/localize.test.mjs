import test from 'node:test'
import assert from 'node:assert/strict'
import { localizePayload, requestLocale, translateMessage } from '../src/localize.js'

const CJK = /[\u4e00-\u9fff]/

test('requestLocale follows Chinese and other DSH locales', () => {
  assert.equal(requestLocale({ headers: {} }), 'zh')
  assert.equal(requestLocale({ headers: { 'x-dsh-locale': 'zh' } }), 'zh')
  assert.equal(requestLocale({ headers: { 'x-dsh-locale': 'zh-CN' } }), 'zh')
  assert.equal(requestLocale({ headers: { 'x-dsh-locale': 'en' } }), 'en')
  assert.equal(requestLocale({ headers: { 'x-dsh-locale': 'en-US' } }), 'en')
  assert.equal(requestLocale({ headers: { 'x-dsh-locale': 'ja' } }), 'en')
  assert.equal(requestLocale({ headers: { 'x-dsh-locale': ['zh', 'en'] } }), 'zh')
  assert.equal(requestLocale({ headers: { 'x-dsh-locale': '  ' } }), 'zh')
})

test('translateMessage covers backend validation, MCP, AGENTS.md, injection and Skill errors', () => {
  const fixed = [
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
    ['该全局 MCP server 来自组合配置，无法在此删除；可将其停用。', 'This global MCP server comes from the composition configuration and cannot be deleted here; disable it instead.'],
    ['DSH 配置编辑器不可用，无法修改 profile 中的 MCP 配置行。', 'The DSH configuration editor is unavailable; the MCP configuration row in the profile cannot be modified.'],
    ['DSH 插件管理服务不可用，无法切换 profile 中的 MCP 配置行。', 'The DSH plugin manager service is unavailable; the MCP configuration row in the profile cannot be switched.'],
    ['开关已保存，将在 DSH 重启后生效。', 'The switch was saved and takes effect after DSH restarts.'],
    ['名称只能包含字母、数字、下划线和连字符，长度 1–32。', 'Names may contain only letters, digits, underscores, and hyphens, with a length of 1–32.'],
    ['配置必须是 JSON 对象。', 'Configuration must be a JSON object.'],
    ['项目 MCP 配置已变化，请重新查看并确认授权。', 'Project MCP configuration has changed. Review it and confirm authorization again.'],
    ['该注入项不存在或已变化。', 'This injection item does not exist or has changed.'],
    ['无法读取 Skill 内容：Skill 服务不可用。', 'Unable to read Skill content: the Skill service is unavailable.'],
    ['插件配置文件中的 disabledSkills 格式无效。', 'Invalid disabledSkills format in the plugin configuration file.'],
  ]
  for (const [zh, en] of fixed) assert.equal(translateMessage(zh, 'en'), en)
  assert.equal(translateMessage('Skill 名称无效。', 'zh'), 'Skill 名称无效。')
  assert.equal(translateMessage('provider down', 'en'), 'provider down')
  assert.equal(translateMessage(undefined, 'en'), undefined)
})

test('translateMessage handles dynamic backend messages without leaving Chinese text', () => {
  const cases = [
    ['系统提示读取失败：prompt down', 'Failed to read the system prompt: prompt down'],
    ['全局技能清单读取失败：skills down', 'Failed to read the global Skill inventory: skills down'],
    ['会话技能清单读取失败：skills down', 'Failed to read the session Skill inventory: skills down'],
    ['技能清单读取失败：skills down', 'Failed to read the Skill inventory: skills down'],
    ['当前项目配置无效：JSON 解析失败：Unexpected end', 'The current project configuration is invalid: JSON parse failed: Unexpected end'],
    ['插件配置文件格式无效：C:\\profile\\config.json', 'Invalid plugin configuration file format: C:\\profile\\config.json'],
    ['当前项目已存在同名 server：demo。', 'The current project already has a server with this name: demo.'],
    ['transport 必须是 "stdio" 或 "streamable-http"（当前为 "sse"）。', 'transport must be "stdio" or "streamable-http" (currently "sse").'],
    ['toolLoading 必须是 "eager" 或 "on-demand"（当前为 "lazy"）。', 'toolLoading must be "eager" or "on-demand" (currently "lazy").'],
    ['startupTimeoutMs 必须是正数。', 'startupTimeoutMs must be a positive number.'],
    ['JSON 解析失败：Unexpected token', 'JSON parse failed: Unexpected token'],
    ['不支持的顶层字段：foo, bar', 'Unsupported top-level fields: foo, bar'],
    ['项目 MCP 文件无法解析：Unexpected end', 'Unable to parse the project MCP file: Unexpected end'],
    ['无法读取 Skill 文件（C:\\skills\\demo\\SKILL.md）：文件不存在。', 'Unable to read the Skill file (C:\\skills\\demo\\SKILL.md): file not found.'],
    ['无法读取 Skill 文件（/skills/demo/SKILL.md）：没有读取权限。', 'Unable to read the Skill file (/skills/demo/SKILL.md): permission denied.'],
    ['无法读取 Skill 文件（/skills/demo/SKILL.md）：路径不是文件。', 'Unable to read the Skill file (/skills/demo/SKILL.md): path is not a file.'],
    ['无法读取 Skill 内容：provider failed。', 'Unable to read Skill content: provider failed.'],
    ['无法读取 Skill 内容：提供者没有返回这个 Skill（可能已被删除或失效）。', 'Unable to read Skill content: the provider did not return this Skill (it may have been removed or is no longer available).'],
    ['凭据 "token" 尚未配置', 'Credential "token" is not configured'],
    ['配置已保存，但启用失败：startup failed', 'Configuration was saved, but enabling failed: startup failed'],
    ['配置已保存，但停用失败：DSH 插件管理服务不可用，无法切换 profile 中的 MCP 配置行。', 'Configuration was saved, but disabling failed: The DSH plugin manager service is unavailable; the MCP configuration row in the profile cannot be switched.'],
    ['MCP 连接关闭超时（250ms）', 'MCP connection close timed out (250ms)'],
    ['连接超时（5000ms）', 'Connection timed out (5000ms)'],
    ['工具调用超时（30000ms）', 'Tool call timed out (30000ms)'],
    ['工具 "apply_patch" 已在能力清单中关闭。', 'Tool "apply_patch" is disabled in Capability inventory.'],
  ]
  for (const [zh, en] of cases) {
    const translated = translateMessage(zh, 'en')
    assert.equal(translated, en)
    assert.doesNotMatch(translated, CJK)
  }
})

test('localizePayload translates message fields without touching prompt content or raw config', () => {
  const original = {
    ok: true,
    data: {
      errors: ['系统提示读取失败：prompt down'],
      skillSettingsError: '项目路径无效。',
      content: 'Skill 名称无效。',
      entry: { command: 'AGENTS.md 文件不存在。' },
      tools: [{ error: 'AGENTS.md 文件不存在。' }],
      projectMcp: {
        fileError: '不支持的顶层字段：foo',
        servers: [{ name: 'demo', error: '该 server 已不存在。', status: { code: 'invalid' } }],
      },
    },
  }
  const localized = localizePayload(original, 'en')
  assert.notEqual(localized, original)
  assert.deepEqual(localized.data.errors, ['Failed to read the system prompt: prompt down'])
  assert.equal(localized.data.skillSettingsError, 'Invalid project path.')
  assert.equal(localized.data.content, 'Skill 名称无效。')
  assert.equal(localized.data.entry.command, 'AGENTS.md 文件不存在。')
  assert.equal(localized.data.tools[0].error, 'AGENTS.md 文件不存在。')
  assert.equal(localized.data.projectMcp.fileError, 'Unsupported top-level fields: foo')
  assert.equal(localized.data.projectMcp.servers[0].error, 'This server no longer exists.')
  assert.equal(original.data.errors[0], '系统提示读取失败：prompt down')

  const failure = localizePayload({ ok: false, error: { code: 'NOT_FOUND', message: '该 server 不存在。' } }, 'en')
  assert.deepEqual(failure, { ok: false, error: { code: 'NOT_FOUND', message: 'This server does not exist.' } })
  assert.equal(localizePayload(original, 'zh'), original)
  assert.equal(localizePayload({ ok: true, data: { errors: [] } }, 'en').data.errors.length, 0)
})
