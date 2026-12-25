window.__ModuleLoader__.load({
  id: '@local/capability-inventory',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } = React

    const API = '/api/capability-inventory'
    const PLUGIN_ID = 'capability-inventory'
    const ENTRY_LABEL = { zh: '能力清单', en: 'Capability inventory' }
    let apiLocale = 'en'

    const STR = {
      zh: {
        categories: '能力分类', globalTitle: '全局能力清单', sessionTitle: '当前会话能力清单',
        loading: '正在读取…', refresh: '刷新',
        retry: '重试', error: '读取失败', empty: '暂无条目', toolsNote: '这里列出宿主注册的工具全集；实际可见性见当前会话的“能力清单”。',
        globalOtherNote: '只列能脱离会话确定的提示项；运行时上下文和提醒在会话页查看。',
        sessionOtherNote: '卡片只显示名称与来源；点击“查看”可只读查看注入内容。', noAgent: '当前会话没有活动的 Agent；工具、skills 和提示汇编暂不可用。',
        globalMcp: '全局 MCP', globalMcpSub: '由 DSH 原生 mcp-manager 管理，对所有会话生效。',
        globalMcpSource: 'DSH 全局配置', globalEditTitleNew: '添加全局 MCP server', globalEditTitle: '编辑全局 MCP server',
        globalDeleteConfirm: '删除后将移除这个全局 MCP server 并断开连接。是否继续？',
        inheritedServer: '继承配置',
        inheritedServerHint: '该 server 来自宿主继承配置，无法在此删除；可通过开关将其停用。',
        currentProject: '当前项目',
        projectMcp: '项目 MCP', projectMcpSub: '配置保存在项目根的 .dsh/mcp.json；仅当前会话所属项目可编辑。',
        addServer: '添加 server', edit: '编辑', delete: '删除', authorize: '待授权 · 查看并授权', authorizeShort: '授权',
        view: '查看', undo: '撤销', clear: '清空', agentsFileContent: 'AGENTS.md 内容', injectionContent: '注入内容', wrapLines: '自动换行',
        close: '关闭', invalidJson: 'JSON 格式无效',
        skillViewTitle: '查看 Skill', skillContentLabel: 'Skill 提示词内容', skillContentEmpty: '这个 Skill 没有可显示的正文内容。',
        skillViewUnavailable: '无法读取该 Skill 的内容，请刷新后重试。', skillDynamicBadge: '动态内容（由提供者返回）',
        skillRemoteBadge: '远端主机 Skill，仅显示提供者正文',
        toolViewTitle: '查看工具', toolBasicInfo: '基本信息', toolNameLabel: '名称', toolCategoryLabel: '类别',
        toolCategoryBuiltin: '系统内置', toolCategoryPlugin: '插件', toolSourceUnknown: '插件 · 具体来源未识别',
        toolDescriptionLabel: '工具说明', toolParamsLabel: '参数', toolParamsEmpty: '此工具无需参数', toolParamsUnavailable: '无法读取参数定义',
        toolRequired: '必填', toolOptional: '可选', toolNoParamDescription: '未提供参数说明',
        toolEnumLabel: '枚举', toolEnumSeparator: '、', toolConstLabel: '常量', toolDefaultLabel: '默认值',
        toolMinimumLabel: '最小值', toolMaximumLabel: '最大值', toolTypeUnknown: '未声明类型',
        toolObjectSummary: count => `object · 含 ${count} 个字段`,
        toolOneOfSummary: count => `oneOf · ${count} 个分支`,
        clearConfirmTitle: '确认清空 AGENTS.md', clearConfirm: '清空后保存将写入空文件。是否继续？', clearConfirmAction: '确认清空',
        enableAgent: '开启 AGENTS.md', disableAgent: '关闭 AGENTS.md',
        enableTool: '开启工具', disableTool: '关闭工具',
        copyFromExisting: '从已有 MCP 复制', copyLead: '选择其他项目中已配置的 MCP server，复制到当前项目并自动授权该配置。',
        copyConfirm: '复制到当前项目', copySourceList: '其他项目的 MCP', copyFromProject: '来自项目', copyNoSources: '其他项目还没有配置项目级 MCP。',
        copyConflict: '当前项目已存在同名 server', copyInvalid: '源项目配置无效',
        revoke: '撤销', enable: '启用', disable: '停用', cancel: '取消', save: '保存', back: '返回',
        enableSkill: '开启 Skill', disableSkill: '关闭 Skill', notInjectedSkill: '当前会话未注入，未启用', globallyDisabled: '全局已停用', actionFailed: '操作失败',
        skillSettingsError: 'Skill 配置读取失败',
        authTitle: '授权项目 MCP server', authBody: '授权后，这个配置会在当前项目内启动，并仅向属于该项目的会话提供工具。外部修改配置后需要重新授权。',
        authCommand: '启动命令', authArgs: '参数', authCwd: '工作目录', authUrl: '地址', authEnv: '环境变量键', authHeaders: '请求头键',
        authConfirm: '确认授权并启动', authRevokeConfirm: '撤销后立即断开连接，并从当前项目和所属会话移除它的工具。是否继续？',
        deleteConfirm: '删除后将从项目文件中移除这个 server 并撤销授权。是否继续？',
        editTitleNew: '添加项目 MCP server', editTitle: '编辑项目 MCP server', name: '名称', enabled: '启用',
        transport: '传输方式', command: '命令', args: '参数（每行一个）', cwd: '工作目录', url: '地址',
        env: '环境变量', headers: '请求头', addRow: '添加一项', key: '键', value: '值', removeRow: '移除',
        toolLoading: '工具加载', defaultValue: '默认', onDemand: '按需（on-demand）', eager: '立即（eager）',
        loadingOnDemand: '按需',
        startupTimeout: '启动超时（ms）', callTimeout: '调用超时（ms）', simpleTab: '表单', advancedTab: '高级',
        advancedNote: '高级 JSON 会显示该 server 的原始配置，包括字面量凭据；请勿在共享屏幕上编辑。',
        saveError: '保存失败', loadingConfig: '正在读取配置…', toolsGroup: '工具', basicGroup: '系统内置', pluginGroup: '插件',
        invalidValue: '无效值', emptyValue: '（空）',
        skillsGroup: 'Skills', mcpGroup: 'MCP', mcpGlobalSub: '全局', mcpProjectSub: '项目',
        agentsGroup: 'AGENTS.md', otherInjections: '其他注入', otherRuntimeGroup: '运行时提醒',
        toolList: '工具列表', noDescription: '未提供工具说明',
        searchPlaceholder: '按名称查找…', clearSearch: '清除查找', noMatches: '没有匹配的名称',
        toolsCount: '项', serverTools: '工具', noTools: '未发现工具',
        global: '全局', session: '会话', cwd: '工作目录', projectRoot: '项目根', sourceLabel: '来源',
        credentialHint: '支持 ${credential:REF} 模板；环境变量和请求头的字面量值默认遮盖。',
        contextPrompt: '系统提示与运行时上下文', statusLabel: '状态',
        srcBuiltin: '内置', srcMcpGlobal: '全局 MCP', srcMcpProject: '.dsh/mcp.json',
        srcSystemPrompt: '系统提示 section',
        srcRuntimeContext: '动态 context', srcRuntimeSource: '运行时来源',
        status: {
          registered: '已注册', active: '已生效', 'user-only': '仅用户可调用', 'not-injected': '当前会话未注入',
          connected: '已连接', connecting: '连接中', disconnected: '已断开', failed: '失败', disabled: '已停用',
          'pending-auth': '待授权', invalid: '配置无效', 'file-error': '文件错误', overridden: '被项目覆盖',
          unknown: '状态未知',
          'waiting-session': '等待会话启动',
          visible: '已可见', unavailable: '不可见', present: '文件存在', absent: '未找到', injected: '已注入',
          unloaded: '按需未加载',
          'changed-disk': '磁盘已变更，尚未重新注入', 'pending-disk': '磁盘新增，尚未注入',
          'removed-disk': '磁盘已删除，会话仍保留', effective: '已生效', 'global-available': '全局已注册',
          inferred: '已连接（推断）',
        },
        detailIncomplete: '发现不完整', detailInferred: '推断',
      },
      en: {
        categories: 'Capability categories', globalTitle: 'Global capability inventory',
        sessionTitle: 'Session capability inventory',
        loading: 'Loading…', refresh: 'Refresh',
        retry: 'Retry', error: 'Failed to load', empty: 'No items', toolsNote: 'All tools registered on the host; see this session’s Capability inventory for actual visibility.',
        globalOtherNote: 'Only prompt items determinable outside a session; runtime context and reminders are on the session page.',
        sessionOtherNote: 'Cards show names and sources only; use View to read injected content without editing it.', noAgent: 'This session has no live Agent; tools, skills and prompt assembly are unavailable.',
        globalMcp: 'Global MCP', globalMcpSub: 'Managed by DSH’s native mcp-manager and shared by all sessions.',
        globalMcpSource: 'DSH global config', globalEditTitleNew: 'Add global MCP server', globalEditTitle: 'Edit global MCP server',
        globalDeleteConfirm: 'Deleting removes this global MCP server and disconnects it. Continue?',
        inheritedServer: 'Inherited',
        inheritedServerHint: 'This server comes from inherited host configuration and cannot be deleted here; use the switch to disable it.',
        currentProject: 'Current project',
        projectMcp: 'Project MCP', projectMcpSub: 'Stored at the project root in .dsh/mcp.json; editable only for the current session’s project.',
        addServer: 'Add', edit: 'Edit', delete: 'Delete', authorize: 'Authorization required · Review and authorize', authorizeShort: 'Allow',
        view: 'View', undo: 'Undo', clear: 'Clear', agentsFileContent: 'AGENTS.md content', injectionContent: 'Injected content', wrapLines: 'Wrap lines',
        close: 'Close', invalidJson: 'Invalid JSON',
        skillViewTitle: 'View skill', skillContentLabel: 'Skill prompt content', skillContentEmpty: 'This skill has no body content to display.',
        skillViewUnavailable: 'Unable to read this skill’s content. Refresh and try again.', skillDynamicBadge: 'Dynamic content (provider-supplied)',
        skillRemoteBadge: 'Remote-host skill, provider body only',
        toolViewTitle: 'View tool', toolBasicInfo: 'Basic information', toolNameLabel: 'Name', toolCategoryLabel: 'Category',
        toolCategoryBuiltin: 'Built-in', toolCategoryPlugin: 'Plugin', toolSourceUnknown: 'Plugin · specific source not identified',
        toolDescriptionLabel: 'Description', toolParamsLabel: 'Parameters', toolParamsEmpty: 'No parameters required.', toolParamsUnavailable: 'Parameter definition unavailable.',
        toolRequired: 'Required', toolOptional: 'Optional', toolNoParamDescription: 'No parameter description provided.',
        toolEnumLabel: 'Enum', toolEnumSeparator: ', ', toolConstLabel: 'Const', toolDefaultLabel: 'Default',
        toolMinimumLabel: 'Minimum', toolMaximumLabel: 'Maximum', toolTypeUnknown: 'type not declared',
        toolObjectSummary: count => `object · ${count} ${count === 1 ? 'field' : 'fields'}`,
        toolOneOfSummary: count => `oneOf · ${count} ${count === 1 ? 'branch' : 'branches'}`,
        clearConfirmTitle: 'Confirm clearing AGENTS.md', clearConfirm: 'The empty file is written after you save. Continue clearing?', clearConfirmAction: 'Clear',
        enableAgent: 'Enable AGENTS.md', disableAgent: 'Disable AGENTS.md',
        enableTool: 'Enable tool', disableTool: 'Disable tool',
        copyFromExisting: 'Copy MCP', copyLead: 'Choose an MCP server configured in another project to copy into this project and authorize automatically.',
        copyConfirm: 'Copy to this project', copySourceList: 'MCP servers in other projects', copyFromProject: 'From project', copyNoSources: 'No other projects have project MCP servers configured.',
        copyConflict: 'This project already has a server with this name', copyInvalid: 'Invalid source project configuration',
        revoke: 'Undo', enable: 'Enable', disable: 'Disable', cancel: 'Cancel', save: 'Save', back: 'Back',
        enableSkill: 'Enable skill', disableSkill: 'Disable skill', notInjectedSkill: 'Not injected into this session; not enabled', globallyDisabled: 'Disabled globally', actionFailed: 'Action failed',
        skillSettingsError: 'Failed to read skill settings',
        authTitle: 'Authorize project MCP server', authBody: 'Once authorized, this configuration starts inside the current project and exposes tools only to sessions in that project. External config changes require authorization again.',
        authCommand: 'Command', authArgs: 'Arguments', authCwd: 'Working directory', authUrl: 'URL', authEnv: 'Environment keys', authHeaders: 'Header keys',
        authConfirm: 'Authorize and start', authRevokeConfirm: 'Revoking disconnects immediately and removes its tools from the project and its sessions. Continue?',
        deleteConfirm: 'Deleting removes this server from the project file and revokes its authorization. Continue?',
        editTitleNew: 'Add project MCP server', editTitle: 'Edit project MCP server', name: 'Name', enabled: 'Enabled',
        transport: 'Transport', command: 'Command', args: 'Arguments (one per line)', cwd: 'Working directory', url: 'URL',
        env: 'Environment', headers: 'Headers', addRow: 'Add row', key: 'Key', value: 'Value', removeRow: 'Remove',
        toolLoading: 'Tool loading', defaultValue: 'Default', onDemand: 'On demand', eager: 'Eager',
        loadingOnDemand: 'Lazy',
        startupTimeout: 'Startup timeout (ms)', callTimeout: 'Call timeout (ms)', simpleTab: 'Form', advancedTab: 'Advanced',
        advancedNote: 'Advanced JSON shows the server’s raw configuration, including literal credentials. Do not edit on a shared screen.',
        saveError: 'Save failed', loadingConfig: 'Loading configuration…', toolsGroup: 'Tools', basicGroup: 'Built-in',
        invalidValue: 'Invalid value', emptyValue: '(empty)',
        pluginGroup: 'Plugins', skillsGroup: 'Skills', mcpGroup: 'MCP',
        mcpGlobalSub: 'Global', mcpProjectSub: 'Project',
        agentsGroup: 'AGENTS.md', otherInjections: 'Other injections', otherRuntimeGroup: 'Runtime reminders',
        toolList: 'Tool list', noDescription: 'No description provided.',
        searchPlaceholder: 'Find by name…', clearSearch: 'Clear search', noMatches: 'No matching names',
        toolsCount: 'items', serverTools: 'Tools', noTools: 'No tools discovered',
        global: 'Global', session: 'Session', cwd: 'Working directory', projectRoot: 'Project root', sourceLabel: 'Source',
        credentialHint: 'Supports ${credential:REF}; literal environment and header values are masked by default.',
        contextPrompt: 'System prompt and runtime context', statusLabel: 'Status',
        srcBuiltin: 'Built-in', srcMcpGlobal: 'Global MCP',
        srcMcpProject: '.dsh/mcp.json',
        srcSystemPrompt: 'System prompt section', srcRuntimeContext: 'Dynamic context', srcRuntimeSource: 'Runtime source',
        status: {
          registered: 'Registered', active: 'Active', 'user-only': 'User-invocable only', 'not-injected': 'Not injected into this session',
          connected: 'Connected', connecting: 'Connecting', disconnected: 'Disconnected', failed: 'Failed', disabled: 'Disabled',
          'pending-auth': 'Authorization required', invalid: 'Invalid configuration', 'file-error': 'File error',
          unknown: 'Status unknown',
          overridden: 'Overridden by project', 'waiting-session': 'Waiting for session', visible: 'Visible', unavailable: 'Not visible', present: 'File exists',
          unloaded: 'Not loaded (on-demand)',
          absent: 'Not found', injected: 'Injected', 'changed-disk': 'Changed on disk, not re-injected',
          'pending-disk': 'New on disk, not yet injected', 'removed-disk': 'Removed from disk, still in session',
          effective: 'Active', 'global-available': 'Globally available', inferred: 'Connected (inferred)',
        },
        detailIncomplete: 'Discovery incomplete', detailInferred: 'inferred',
      },
    }

    function useLocale(ctx) {
      const snapshot = useSyncExternalStore(
        cb => ctx.locale.subscribe(cb),
        () => ctx.locale.getSnapshot(),
        () => ctx.locale.getSnapshot(),
      )
      const lang = String(snapshot?.active || 'en').toLowerCase().startsWith('zh') ? 'zh' : 'en'
      apiLocale = lang
      return lang
    }

    async function api(path, options = {}) {
      const res = await fetch(`${API}${path}`, {
        credentials: 'same-origin',
        cache: 'no-store',
        ...options,
        headers: {
          ...(options.body ? { 'content-type': 'application/json' } : {}),
          'x-dsh-locale': apiLocale,
          ...(options.headers || {}),
        },
        body: options.body && typeof options.body !== 'string' ? JSON.stringify(options.body) : options.body,
      })
      let payload
      try {
        payload = await res.json()
      } catch {
        throw new Error(`HTTP ${res.status}`)
      }
      if (!res.ok || !payload?.ok) {
        const error = new Error(payload?.error?.message || `HTTP ${res.status}`)
        error.status = res.status
        error.code = payload?.error?.code
        throw error
      }
      return payload.data
    }

    function useAliveRef() {
      const alive = useRef(true)
      useEffect(() => {
        alive.current = true
        return () => { alive.current = false }
      }, [])
      return alive
    }

    function useSnapshot(path, active = true) {
      const [data, setData] = useState(undefined)
      const [error, setError] = useState('')
      const [loading, setLoading] = useState(true)
      const requestSeq = useRef(0)
      const inFlight = useRef(false)
      const load = useCallback(async (quiet = false) => {
        const requestId = ++requestSeq.current
        if (!path) {
          inFlight.current = false
          setLoading(false)
          return
        }
        if (!quiet) setLoading(true)
        inFlight.current = true
        try {
          const next = await api(path)
          if (requestSeq.current !== requestId) return
          setData(next)
          setError('')
        } catch (err) {
          if (requestSeq.current === requestId) setError(err instanceof Error ? err.message : String(err))
        } finally {
          if (requestSeq.current === requestId) {
            inFlight.current = false
            setLoading(false)
          }
        }
      }, [path])
      useEffect(() => {
        void load()
        if (!active) return () => { inFlight.current = false; requestSeq.current += 1 }
        const refreshIfIdle = () => { if (!inFlight.current) void load(true) }
        const timer = setInterval(() => { if (document.visibilityState === 'visible') refreshIfIdle() }, 2500)
        const onFocus = refreshIfIdle
        const onVisibility = () => { if (document.visibilityState === 'visible') refreshIfIdle() }
        window.addEventListener('focus', onFocus)
        document.addEventListener('visibilitychange', onVisibility)
        return () => {
          inFlight.current = false
          requestSeq.current += 1
          clearInterval(timer)
          window.removeEventListener('focus', onFocus)
          document.removeEventListener('visibilitychange', onVisibility)
        }
      }, [load, active])
      return { data, error, loading, refresh: load, setData }
    }

    function toneFor(code) {
      if (['active', 'connected', 'visible', 'injected', 'effective', 'present', 'registered'].includes(code)) return 'ok'
      if (['failed', 'invalid', 'file-error'].includes(code)) return 'error'
      if (['user-only', 'not-injected', 'pending-auth', 'pending-disk', 'changed-disk', 'disabled', 'overridden', 'waiting-session', 'unavailable', 'unloaded', 'connecting', 'removed-disk', 'absent', 'disconnected'].includes(code)) return 'warn'
      return 'neutral'
    }

    function statusLabel(t, code) {
      return t.status[code] || code || '—'
    }

    function baseNameOf(filePath) {
      const clean = String(filePath || '').replace(/[\\/]+$/, '')
      const index = Math.max(clean.lastIndexOf('\\'), clean.lastIndexOf('/'))
      return index >= 0 ? clean.slice(index + 1) : clean
    }

    function sameProjectPath(projectPath, cwd) {
      if (!projectPath || !cwd) return false
      const normalize = value => {
        const normalized = String(value).replace(/\\/g, '/').replace(/\/+$/, '')
        return /^(?:[A-Za-z]:\/|\/\/)/.test(normalized) ? normalized.toLowerCase() : normalized
      }
      return normalize(projectPath) === normalize(cwd)
    }

    function isPlainRecord(value) {
      return value !== null && typeof value === 'object' && !Array.isArray(value)
    }

    function sourceLabel(t, item) {
      switch (item.sourceKind) {
        case 'builtin': return t.srcBuiltin
        case 'plugin': return item.source || ''
        case 'mcp-global': return t.srcMcpGlobal
        case 'mcp-project': return t.srcMcpProject
        case 'system-prompt': return t.srcSystemPrompt
        case 'runtime-context': return t.srcRuntimeContext
        case 'runtime-source': return item.source || t.srcRuntimeSource
        case 'skill-global':
        case 'skill-project': return item.source || ''
        case 'agents-global': return `${t.global} · ${item.source}`
        case 'agents-project': return `${t.projectRoot} · ${item.source}`
        default: return item.source || ''
      }
    }

    function detailLabel(t, detail) {
      if (!detail) return ''
      if (detail === 'inferred') return t.detailInferred
      if (detail === 'incomplete') return t.detailIncomplete
      return detail
    }

    function Badge({ code, t, detail }) {
      const text = statusLabel(t, code)
      return h('span', { className: `ci-badge ci-${toneFor(code)}`, title: detailLabel(t, detail) || undefined },
        h('span', { className: 'ci-dot', 'aria-hidden': true }), text)
    }

    function Switch({ checked, disabled, title, label, onClick }) {
      return h('button', {
        type: 'button',
        role: 'switch',
        className: `ci-switch${checked ? ' ci-switch-on' : ''}`,
        'aria-checked': checked === true,
        'aria-label': label ?? title,
        title,
        disabled: disabled === true,
        onClick,
      }, h('span', { className: 'ci-switch-thumb', 'aria-hidden': true }))
    }

    function ItemCard({ item, t, onToggleSkill, onToggleTool, onView }) {
      const [busy, setBusy] = useState(false)
      const source = sourceLabel(t, item)
      const isTool = item.toggleScope === 'tool'
      const toggleable = isTool
        ? Boolean(onToggleTool)
        : Boolean(onToggleSkill && item.toggleScope && String(item.sourceKind).startsWith('skill-'))
      const lockedByGlobal = !isTool && item.toggleScope === 'project' && item.globallyDisabled === true
      const sessionUnavailable = !isTool && toggleable
        && item.modelInvocable !== false && item.modelSurfaceAvailable === false
      const switchTitle = isTool
        ? (item.enabled ? t.disableTool : t.enableTool)
        : lockedByGlobal ? t.globallyDisabled : sessionUnavailable ? t.notInjectedSkill : (item.enabled ? t.disableSkill : t.enableSkill)
      async function toggle() {
        if (!toggleable || busy || lockedByGlobal || sessionUnavailable) return
        setBusy(true)
        try {
          if (isTool) await onToggleTool(item, !item.enabled)
          else await onToggleSkill(item, !item.enabled)
        } finally {
          setBusy(false)
        }
      }
      const sourceEl = h('span', { className: 'ci-item-source', title: source }, source)
      const badge = h(Badge, { code: item.status, t, detail: item.statusDetail })
      const viewEl = onView
        ? h('div', { className: 'ci-row-actions' },
          h('button', {
            type: 'button',
            className: 'ci-btn ci-btn-small',
            'aria-label': `${t.view}：${item.name}`,
            onClick: () => onView(item),
          }, t.view))
        : null
      const switchEl = toggleable
        ? h(Switch, {
          checked: sessionUnavailable ? false : item.enabled === true,
          disabled: busy || lockedByGlobal || sessionUnavailable,
          title: switchTitle,
          label: `${item.name}：${switchTitle}`,
          onClick: toggle,
        })
        : null
      return h('li', { className: `ci-item-card${onView ? ' ci-other-card' : ''}` },
        h('div', { className: 'ci-item-head' },
          h('span', { className: 'ci-item-title', title: item.name }, item.name),
          switchEl ? h('div', { className: 'ci-item-head-tools' }, badge, switchEl) : badge),
        viewEl,
        sourceEl,
      )
    }

    function ToolDisclosure({ tools, t, serverName }) {
      const [open, setOpen] = useState(false)
      const available = tools.length > 0
      return h('div', { className: 'ci-tool-disclosure' },
        h('button', {
          type: 'button',
          className: 'ci-btn ci-btn-small ci-tool-trigger',
          disabled: !available,
          title: available ? undefined : t.noTools,
          'aria-haspopup': 'dialog',
          'aria-label': `${serverName} · ${t.toolList} (${tools.length})`,
          onClick: () => { if (available) setOpen(true) },
        }, `${t.toolList} (${tools.length})`),
        open ? h(ToolListDialog, { serverName, tools, t, onClose: () => setOpen(false) }) : null)
    }

    function ToolListDialog({ serverName, tools, t, onClose }) {
      return h(Dialog, {
        title: `${serverName} · ${t.toolList} (${tools.length})`,
        className: 'ci-dialog-tools',
        onClose,
      },
      h('ul', { className: 'ci-tool-list', 'aria-label': `${t.serverTools} (${tools.length})` }, tools.map((tool, index) => {
        const description = typeof tool.description === 'string' ? tool.description.trim() : ''
        return h('li', { key: `${tool.name}-${index}`, className: 'ci-tool-row' },
          h('div', { className: 'ci-tool-name' }, tool.name),
          h('p', {
            className: `ci-tool-desc${description ? '' : ' ci-tool-desc-empty'}`,
            title: description || undefined,
          }, description || t.noDescription))
      })))
    }

    function McpCard({ item, t }) {
      const tools = Array.isArray(item.tools) ? item.tools : []
      const source = item.sourceKind === 'mcp-project' ? '' : sourceLabel(t, item)
      return h('li', { className: 'ci-item-card ci-mcp-card' },
        h('div', { className: 'ci-item-head' },
          h('span', { className: 'ci-item-title', title: item.name }, item.name),
          h(Badge, { code: item.status, t, detail: item.statusDetail })),
        source ? h('span', { className: 'ci-item-source', title: source }, source) : null,
        h(ToolDisclosure, { tools, t, serverName: item.name }))
    }

    function AgentsCard({ item, t, onToggle, onView }) {
      const [busy, setBusy] = useState(false)
      const editable = item.editable === true && Boolean(item.path)
      const source = sourceLabel(t, item)
      const switchTitle = item.enabled ? t.disableAgent : t.enableAgent
      async function toggle() {
        if (!editable || busy || !onToggle) return
        setBusy(true)
        try { await onToggle(item, !item.enabled) } finally { setBusy(false) }
      }
      return h('li', { className: 'ci-item-card ci-agents-card' },
        h('div', { className: 'ci-item-head' },
          h('span', { className: 'ci-item-title', title: item.name }, item.name),
          h('div', { className: 'ci-item-head-tools' },
            h(Badge, { code: item.status, t, detail: item.statusDetail }),
            editable && onToggle
              ? h(Switch, {
                checked: item.enabled === true,
                disabled: busy,
                title: switchTitle,
                label: `${item.name}：${switchTitle}`,
                onClick: toggle,
              })
              : null)),
        editable && onView
          ? h('div', { className: 'ci-row-actions' },
            h('button', { type: 'button', className: 'ci-btn ci-btn-small', onClick: () => onView(item) }, t.view))
          : null,
        h('span', { className: 'ci-item-source', title: source }, source))
    }

    function SearchBar({ value, onChange, t, result, total }) {
      const active = value.trim().length > 0
      return h('div', { className: 'ci-search', role: 'search' },
        h('span', { className: 'ci-search-icon', 'aria-hidden': true },
          h('svg', { width: 15, height: 15, viewBox: '0 0 24 24', fill: 'none' },
            h('circle', { cx: 10.5, cy: 10.5, r: 6.5, stroke: 'currentColor', 'stroke-width': 1.8 }),
            h('path', { d: 'M15.5 15.5L21 21', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round' }))),
        h('input', {
          type: 'search',
          className: 'ci-search-input',
          value,
          placeholder: t.searchPlaceholder,
          'aria-label': t.searchPlaceholder,
          autoComplete: 'off',
          spellCheck: false,
          onChange: event => onChange(event.target.value),
          onKeyDown: event => { if (event.key === 'Escape' && value) { event.preventDefault(); onChange('') } },
        }),
        active && typeof total === 'number' ? h('span', { className: 'ci-search-count', 'aria-live': 'polite' }, `${result}/${total}`) : null,
        value
          ? h('button', { type: 'button', className: 'ci-search-clear', 'aria-label': t.clearSearch, onClick: () => onChange('') }, '×')
          : null)
    }

    function cardsFor(items, kind, t, onToggleSkill, onToggleTool, onView) {
      if (!items.length) return h('p', { className: 'ci-empty' }, t.empty)
      return h('ul', { className: 'ci-card-grid' }, items.map((item, index) => kind === 'mcp'
        ? h(McpCard, { key: `${item.sourceKind}-${item.name}-${index}`, item, t })
        : h(ItemCard, {
          key: `${item.sourceKind}-${item.name}-${item.source}-${index}`,
          item,
          t,
          onToggleSkill,
          onToggleTool,
          onView: kind === 'other' || kind === 'skills' || kind === 'tools' ? onView : undefined,
        })))
    }

    function listKeyboard(event, index, count, selectId) {
      let next
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % count
      else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + count) % count
      else if (event.key === 'Home') next = 0
      else if (event.key === 'End') next = count - 1
      else return
      event.preventDefault()
      const buttons = [...event.currentTarget.parentElement.querySelectorAll('[role="tab"]')]
      const target = buttons[next]
      if (!target) return
      target.focus()
      const id = target.getAttribute('data-tab-id')
      if (id) selectId(id)
    }

    function GroupSwitch({ groups, t, scope, label, query = '', onToggleSkill, onToggleTool, onViewTool, onViewInjection, onViewSkill }) {
      const [active, setActive] = useState(null)
      const current = groups.find(group => group.id === active) || groups[0]
      if (!current) return null
      const multiple = groups.length > 1
      const panelId = `ci-subpanel-${scope}-${current.id}`
      const tabId = `ci-subtab-${scope}-${current.id}`
      const needle = query.trim().toLowerCase()
      const matches = name => String(name ?? '').toLowerCase().includes(needle)
      const visibleFor = group => {
        const all = group.items || []
        return needle ? all.filter(item => matches(item.name)) : all
      }
      const countFor = group => {
        if (group.custom) {
          if (!group.filterNames) return group.count ?? 0
          return needle ? group.filterNames.filter(matches).length : group.filterNames.length
        }
        return visibleFor(group).length
      }
      const visible = visibleFor(current)
      const hasSubHeader = multiple || Boolean(current.note)
      const onView = current.kind === 'skills' ? onViewSkill
        : current.kind === 'other' ? onViewInjection
          : current.kind === 'tools' ? onViewTool : undefined
      return h('div', { className: 'ci-subswitch' },
        hasSubHeader
          ? h('div', { className: 'ci-subtab-row' },
            multiple
              ? h('div', { className: 'ci-subtabs', role: 'tablist', 'aria-label': label || t.categories },
                groups.map((group, index) => h('button', {
                  key: group.id,
                  id: `ci-subtab-${scope}-${group.id}`,
                  type: 'button',
                  role: 'tab',
                  'data-tab-id': group.id,
                  'aria-selected': current.id === group.id,
                  'aria-controls': `ci-subpanel-${scope}-${group.id}`,
                  tabIndex: current.id === group.id ? 0 : -1,
                  className: `ci-subtab${current.id === group.id ? ' ci-subtab-active' : ''}`,
                  onClick: () => setActive(group.id),
                  onKeyDown: event => listKeyboard(event, index, groups.length, setActive),
                }, group.title, group.showCount === false ? null : h('span', { className: 'ci-subcount' }, String(countFor(group))))))
              : null,
            current.note ? h('p', { className: 'ci-note ci-subnote' }, current.note) : null)
          : null,
        h('div', {
          id: panelId,
          className: `ci-tab-panel${current.custom ? ' ci-custom-panel' : ''}`,
          role: 'tabpanel',
          'aria-labelledby': multiple ? tabId : undefined,
          'aria-label': multiple ? undefined : current.title,
        },
        current.custom
          ? current.render(query)
          : (visible.length ? cardsFor(visible, current.kind, t, onToggleSkill, onToggleTool, onView) : h('p', { className: 'ci-empty' }, needle ? t.noMatches : t.empty))))
    }

    function InventoryTabs({ snapshot, t, renderGlobalMcp, renderProject, onToggleSkill, onToggleTool, onRefresh, agentsBasePath }) {
      const byId = new Map((snapshot.groups || []).map(group => [group.id, group.items || []]))
      const items = id => byId.get(id) || []
      const [active, setActive] = useState(null)
      const [query, setQuery] = useState('')
      const [actionError, setActionError] = useState('')
      const [agentItem, setAgentItem] = useState(null)
      const [injectionItem, setInjectionItem] = useState(null)
      const [skillItem, setSkillItem] = useState(null)
      const [toolItem, setToolItem] = useState(null)
      const toolsNote = snapshot.kind === 'global' ? t.toolsNote : undefined
      const otherBasePath = snapshot.kind === 'global'
        ? '/global'
        : (snapshot.sessionId ? `/session/${encodeURIComponent(snapshot.sessionId)}` : '')
      const groups = []
      const builtin = items('tools-builtin')
      const plugin = items('tools-plugin')
      const selectedTool = toolItem
        ? [...builtin, ...plugin].find(item => item.name === toolItem.name && item.sourceKind === toolItem.sourceKind) || null
        : null
      useEffect(() => {
        if (toolItem && !selectedTool) setToolItem(null)
      }, [toolItem, selectedTool])
      if (byId.has('tools-builtin') || byId.has('tools-plugin')) {
        groups.push({
          id: 'tools', title: t.toolsGroup, count: builtin.length + plugin.length,
          content: () => h(GroupSwitch, {
            key: 'tools',
            scope: 'tools',
            label: t.toolsGroup,
            t,
            query,
            onToggleSkill: toggleSkill,
            onToggleTool: toggleTool,
            onViewTool: setToolItem,
            groups: [
              { id: 'builtin', title: t.basicGroup, count: builtin.length, note: toolsNote, items: builtin, kind: 'tools' },
              { id: 'plugin', title: t.pluginGroup, count: plugin.length, note: toolsNote, items: plugin, kind: 'tools' },
            ],
          }),
        })
      }
      if (byId.has('skills')) {
        const allSkills = items('skills')
        const globalSkills = allSkills.filter(item => item.sourceKind !== 'skill-project')
        const projectSkills = allSkills.filter(item => item.sourceKind === 'skill-project')
        const skillGroups = [{
          id: 'global', title: t.mcpGlobalSub, count: globalSkills.length, items: globalSkills, kind: 'skills',
        }]
        if (snapshot.kind === 'session') {
          skillGroups.push({
            id: 'project', title: t.mcpProjectSub, count: projectSkills.length, items: projectSkills, kind: 'skills',
          })
        }
        groups.push({
          id: 'skills', title: t.skillsGroup, count: allSkills.length,
          content: () => h(GroupSwitch, {
            key: 'skills', scope: 'skills', label: t.skillsGroup, t, query,
            onToggleSkill: toggleSkill, onViewSkill: setSkillItem, groups: skillGroups,
          }),
        })
      }
      if (byId.has('mcp')) {
        const allMcp = items('mcp')
        const globalMcp = allMcp.filter(item => item.sourceKind !== 'mcp-project')
        const projectMcpItems = allMcp.filter(item => item.sourceKind === 'mcp-project')
        const globalMcpNames = new Set(globalMcp.map(item => item.name))
        for (const server of Array.isArray(snapshot.globalMcp?.servers) ? snapshot.globalMcp.servers : []) {
          if (server?.name) globalMcpNames.add(server.name)
        }
        const projectMcpNames = new Set(projectMcpItems.map(item => item.name))
        for (const server of Array.isArray(snapshot.projectMcp?.servers) ? snapshot.projectMcp.servers : []) {
          if (server?.name) projectMcpNames.add(server.name)
        }
        const mcpGroups = [{
          id: 'global', title: t.mcpGlobalSub, count: globalMcpNames.size, custom: true,
          filterNames: [...globalMcpNames],
          render: query => {
            if (renderGlobalMcp) return renderGlobalMcp({ items: globalMcp, query })
            const needle = query.trim().toLowerCase()
            const visible = needle ? globalMcp.filter(item => item.name.toLowerCase().includes(needle)) : globalMcp
            return visible.length ? cardsFor(visible, 'mcp', t) : h('p', { className: 'ci-empty' }, needle ? t.noMatches : t.empty)
          },
        }]
        if (renderProject) {
          mcpGroups.push({
            id: 'project', title: t.mcpProjectSub, count: projectMcpNames.size, custom: true,
            filterNames: [...projectMcpNames],
            render: query => renderProject({ items: projectMcpItems, query, cwd: snapshot.cwd }),
          })
        }
        groups.push({
          id: 'mcp', title: t.mcpGroup,
          count: globalMcpNames.size + (renderProject ? projectMcpNames.size : 0),
          content: () => h(GroupSwitch, { key: 'mcp', scope: 'mcp', label: t.mcpGroup, t, query, onToggleSkill: toggleSkill, groups: mcpGroups }),
        })
      }
      if (byId.has('agents')) {
        const agents = items('agents')
        groups.push({
          id: 'agents', title: t.agentsGroup, count: agents.length,
          content: () => h(GroupSwitch, {
            key: 'agents',
            scope: 'files', t, query,
            groups: [{
              id: 'all', title: t.agentsGroup, showCount: false, custom: true,
              filterNames: agents.map(item => item.name),
              render: value => {
                const needle = value.trim().toLowerCase()
                const visible = needle ? agents.filter(item => item.name.toLowerCase().includes(needle)) : agents
                return h('div', { className: 'ci-tab-panel' },
                  visible.length
                    ? h('ul', { className: 'ci-card-grid' }, visible.map((item, index) => h(AgentsCard, {
                      key: `${item.sourceKind}-${item.name}-${item.source}-${index}`,
                      item, t, onToggle: toggleAgent, onView: setAgentItem,
                    })))
                    : h('p', { className: 'ci-empty' }, needle ? t.noMatches : t.empty))
              },
            }],
          }),
        })
      }
      if (byId.has('other-prompt') || byId.has('other-runtime')) {
        const prompt = items('other-prompt')
        const runtime = items('other-runtime')
        const otherGroups = []
        if (byId.has('other-prompt')) {
          otherGroups.push({
            id: 'prompt', title: t.contextPrompt, count: prompt.length, items: prompt, kind: 'other',
            note: snapshot.kind === 'global' ? t.globalOtherNote : t.sessionOtherNote,
          })
        }
        if (byId.has('other-runtime')) {
          otherGroups.push({
            id: 'runtime', title: t.otherRuntimeGroup, count: runtime.length, items: runtime, kind: 'other',
            note: t.sessionOtherNote,
          })
        }
        groups.push({
          id: 'other', title: t.otherInjections, count: prompt.length + runtime.length,
          content: () => h(GroupSwitch, {
            key: 'other',
            scope: 'other',
            label: t.otherInjections,
            t,
            query,
            onToggleSkill: toggleSkill,
            onViewInjection: viewInjection,
            groups: otherGroups,
          }),
        })
      }
      const tabOrder = ['skills', 'mcp', 'agents', 'tools', 'other']
      groups.sort((a, b) => tabOrder.indexOf(a.id) - tabOrder.indexOf(b.id))
      const current = groups.find(group => group.id === active) || groups[0]
      if (!current) return null
      const selectTab = id => { setActive(id); setQuery('') }
      async function toggleSkill(item, enabled) {
        if (!onToggleSkill) return
        setActionError('')
        try {
          await onToggleSkill(item, enabled)
          if (onRefresh) await onRefresh()
        } catch (error) {
          setActionError(error instanceof Error ? error.message : String(error))
        }
      }
      async function toggleAgent(item, enabled) {
        if (!agentsBasePath) return
        setActionError('')
        try {
          await api(`${agentsBasePath}/toggle`, { method: 'POST', body: { path: item.path, enabled } })
          if (onRefresh) await onRefresh()
        } catch (error) {
          setActionError(error instanceof Error ? error.message : String(error))
        }
      }
      async function toggleTool(item, enabled) {
        if (!onToggleTool) return
        setActionError('')
        try {
          await onToggleTool(item, enabled)
          if (onRefresh) await onRefresh()
        } catch (error) {
          setActionError(error instanceof Error ? error.message : String(error))
        }
      }
      function viewInjection(item) {
        if (!otherBasePath) return
        if (!['system-prompt', 'runtime-context', 'runtime-source'].includes(item.sourceKind)) return
        setInjectionItem({
          name: item.name,
          path: item.sourceKind === 'runtime-source'
            ? `${t.srcRuntimeSource} · ${item.name}`
            : (sourceLabel(t, item) || item.source || ''),
          readUrl: `${otherBasePath}/injection?sourceKind=${encodeURIComponent(item.sourceKind)}&name=${encodeURIComponent(item.name)}`,
        })
      }
      return h('div', { className: 'ci-inventory' },
        actionError ? h('p', { className: 'ci-error', role: 'alert' }, `${t.actionFailed}：${actionError}`) : null,
        h('div', { className: 'ci-kind-header' },
          h('div', { className: 'ci-kind-tabs', role: 'tablist', 'aria-label': t.categories },
            groups.map((group, index) => h('button', {
              key: group.id,
              id: `ci-kind-tab-${group.id}`,
              type: 'button',
              role: 'tab',
              'data-tab-id': group.id,
              'aria-selected': current.id === group.id,
              'aria-controls': `ci-kind-panel-${group.id}`,
              tabIndex: current.id === group.id ? 0 : -1,
              className: `ci-kind-tab${current.id === group.id ? ' ci-kind-tab-active' : ''}`,
              onClick: () => selectTab(group.id),
              onKeyDown: event => listKeyboard(event, index, groups.length, selectTab),
            }, h('span', null, group.title), h('span', { className: 'ci-kind-count' }, String(group.count))))),
          h(SearchBar, { value: query, onChange: setQuery, t })),
        h('div', {
          id: `ci-kind-panel-${current.id}`,
          className: 'ci-kind-panel',
          role: 'tabpanel',
          'aria-labelledby': `ci-kind-tab-${current.id}`,
        }, current.content()),
        agentItem && agentsBasePath
          ? h(AgentsDialog, { basePath: agentsBasePath, item: agentItem, t, onClose: () => setAgentItem(null), onDone: onRefresh })
          : null,
        injectionItem && otherBasePath
          ? h(AgentsDialog, {
            item: injectionItem,
            t,
            readOnly: true,
            readUrl: injectionItem.readUrl,
            onClose: () => setInjectionItem(null),
          })
          : null,
        skillItem
          ? h(SkillDialog, { item: skillItem, t, onClose: () => setSkillItem(null) })
          : null,
        selectedTool
          ? h(ToolDialog, { item: selectedTool, t, onClose: () => setToolItem(null) })
          : null)
    }

    function Dialog({ title, onClose, children, fixed = false, className = '', closeOnBackdrop = true }) {
      const ref = useRef(null)
      useEffect(() => {
        const el = ref.current
        if (el && !el.open) el.showModal()
        return () => { if (el?.open) el.close() }
      }, [])
      return h('dialog', {
        ref,
        className: `ci-dialog${fixed ? ' ci-dialog-fixed' : ''}${className ? ` ${className}` : ''}`,
        'aria-label': title,
        onCancel: event => { event.preventDefault(); onClose() },
        onClick: closeOnBackdrop ? event => { if (event.target === ref.current) onClose() } : undefined,
      },
      h('div', { className: 'ci-dialog-head' },
        h('h2', null, title),
        h('button', { type: 'button', className: 'ci-icon-btn', 'aria-label': STR[apiLocale].close, onClick: onClose }, '×')),
      h('div', { className: 'ci-dialog-body' }, children))
    }

    function AgentsDialog({ basePath, item, t, onClose, onDone, readOnly = false, readUrl }) {
      const [original, setOriginal] = useState(null)
      const [value, setValue] = useState('')
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(false)
      const [confirmingClear, setConfirmingClear] = useState(false)
      const [wrap, setWrap] = useState(true)
      const aliveRef = useAliveRef()
      const loadUrl = readOnly
        ? readUrl
        : (basePath && item?.path ? `${basePath}/file?path=${encodeURIComponent(item.path)}` : '')
      useEffect(() => {
        let alive = true
        setError('')
        if (!loadUrl) {
          setError(t.error)
          return undefined
        }
        api(loadUrl)
          .then(result => {
            if (!alive) return
            setOriginal(result.content ?? '')
            setValue(result.content ?? '')
          })
          .catch(err => { if (alive) setError(err.message) })
        return () => { alive = false }
      }, [loadUrl])
      const loading = original === null && !error
      const dirty = original !== null && value !== original
      async function save() {
        if (readOnly || !dirty || busy) return
        setBusy(true)
        setError('')
        try {
          const result = await api(`${basePath}/file`, {
            method: 'PUT',
            body: { path: item.path, content: value },
          })
          if (!aliveRef.current) return
          setOriginal(result.content ?? value)
          if (onDone) {
            await onDone()
            if (!aliveRef.current) return
          }
          onClose()
        } catch (err) {
          if (!aliveRef.current) return
          setError(err.message)
          setBusy(false)
        }
      }
      function undo() {
        if (busy || original === null) return
        setError('')
        setValue(original)
      }
      function clear() {
        if (readOnly || busy || original === null) return
        setConfirmingClear(true)
      }
      function clearConfirmed() {
        setConfirmingClear(false)
        setError('')
        setValue('')
      }
      return h(React.Fragment, null,
        h(Dialog, { title: item.name || 'AGENTS.md', onClose, fixed: true, className: 'ci-dialog-agents', closeOnBackdrop: false },
          h('div', { className: 'ci-agent-editor' },
            h('div', { className: 'ci-agent-meta' },
              h('p', { className: 'ci-agent-path', title: item.path || item.source || '' }, item.path || item.source || ''),
              h('label', { className: 'ci-agent-wrap-toggle' },
                h('input', {
                  type: 'checkbox',
                  checked: wrap,
                  onChange: event => setWrap(event.target.checked),
                }),
                h('span', null, t.wrapLines))),
            loading ? h('p', { className: 'ci-agent-loading' }, t.loading) : null,
            original !== null
              ? readOnly
                ? h('div', {
                  className: `ci-agent-content ci-agent-readonly${wrap ? ' ci-agent-wrap' : ''}`,
                  role: 'document',
                  'aria-label': t.injectionContent,
                  tabIndex: 0,
                }, value)
                : h('textarea', {
                  className: `ci-textarea ci-agent-content${wrap ? ' ci-agent-wrap' : ''}`,
                  'aria-label': t.agentsFileContent,
                  spellCheck: false,
                  wrap: wrap ? 'soft' : 'off',
                  value,
                  disabled: busy,
                  onChange: event => setValue(event.target.value),
                })
              : null,
            error ? h('p', { className: 'ci-error', role: 'alert' }, error) : null,
            readOnly
              ? null
              : h('div', { className: 'ci-agent-actions' },
                h('button', {
                  type: 'button',
                  className: 'ci-btn ci-btn-danger',
                  disabled: busy || original === null || value === '',
                  onClick: clear,
                }, t.clear),
                h('span', { className: 'ci-agent-actions-spacer' }),
                h('button', { type: 'button', className: 'ci-btn', disabled: busy || !dirty, onClick: undo }, t.undo),
                h('button', { type: 'button', className: 'ci-btn ci-btn-primary', disabled: busy || !dirty, onClick: save }, busy ? t.loading : t.save)))),
        confirmingClear && !readOnly
          ? h(Dialog, { title: t.clearConfirmTitle, onClose: () => setConfirmingClear(false) },
            h('p', { className: 'ci-dialog-lead' }, t.clearConfirm),
            h('div', { className: 'ci-dialog-actions' },
              h('button', { type: 'button', className: 'ci-btn', onClick: () => setConfirmingClear(false) }, t.cancel),
              h('button', { type: 'button', className: 'ci-btn ci-btn-danger', onClick: clearConfirmed }, t.clearConfirmAction)))
          : null)
    }

    function SkillDialog({ item, t, onClose }) {
      const [result, setResult] = useState(null)
      const [error, setError] = useState('')
      const [wrap, setWrap] = useState(true)
      const viewId = item?.viewId
      useEffect(() => {
        let alive = true
        setResult(null)
        setError('')
        if (!viewId) {
          setError(t.skillViewUnavailable)
          return undefined
        }
        api(`/skills/content?id=${encodeURIComponent(viewId)}`)
          .then(data => { if (alive) setResult(data) })
          .catch(err => { if (alive) setError(err instanceof Error ? err.message : String(err)) })
        return () => { alive = false }
      }, [viewId])
      const loading = result === null && !error
      const kind = result?.kind || item?.viewKind || 'dynamic'
      const providerBadge = kind === 'dynamic' ? t.skillDynamicBadge : kind === 'remote' ? t.skillRemoteBadge : ''
      const sourceText = result
        ? (kind === 'dynamic' ? (result.source || result.provider || '') : (result.path || result.source || ''))
        : (item?.source || '')
      const content = typeof result?.content === 'string' ? result.content : ''
      return h(Dialog, {
        title: `${t.skillViewTitle}：${item.name}`,
        onClose,
        fixed: true,
        className: 'ci-dialog-agents ci-dialog-skill',
        closeOnBackdrop: false,
      },
      h('div', { className: 'ci-agent-editor' },
        h('div', { className: 'ci-agent-meta' },
          h('div', { className: 'ci-skill-origin' },
            providerBadge
              ? h('span', { className: 'ci-badge ci-warn' },
                h('span', { className: 'ci-dot', 'aria-hidden': true }), providerBadge)
              : null,
            h('p', { className: 'ci-agent-path', title: sourceText }, sourceText)),
          h('label', { className: 'ci-agent-wrap-toggle' },
            h('input', {
              type: 'checkbox',
              checked: wrap,
              onChange: event => setWrap(event.target.checked),
            }),
            h('span', null, t.wrapLines))),
        loading ? h('p', { className: 'ci-agent-loading' }, t.loading) : null,
        result !== null && content === ''
          ? h('p', { className: 'ci-empty ci-skill-empty' }, t.skillContentEmpty)
          : null,
        result !== null && content !== ''
          ? h('div', {
            className: `ci-agent-content ci-agent-readonly${wrap ? ' ci-agent-wrap' : ''}`,
            role: 'document',
            'aria-label': t.skillContentLabel,
            tabIndex: 0,
          }, content)
          : null,
        error ? h('p', { className: 'ci-error', role: 'alert' }, error) : null))
    }

    function toolTypeSummary(schema, t, nested = false) {
      if (!isPlainRecord(schema)) return t.toolTypeUnknown
      const types = typeof schema.type === 'string'
        ? [schema.type]
        : Array.isArray(schema.type) ? schema.type.filter(type => typeof type === 'string' && type) : []
      const parts = types.map(type => {
        if (type === 'array' && isPlainRecord(schema.items)) {
          return `array<${toolTypeSummary(schema.items, t, true)}>`
        }
        if (type === 'object' && !nested && isPlainRecord(schema.properties)) {
          return t.toolObjectSummary(Object.keys(schema.properties).length)
        }
        return type
      })
      if (Array.isArray(schema.oneOf) && schema.oneOf.length > 0) parts.push(t.toolOneOfSummary(schema.oneOf.length))
      return parts.length ? parts.join(' · ') : t.toolTypeUnknown
    }

    function toolSchemaValue(value) {
      const serialized = JSON.stringify(value)
      return serialized === undefined ? String(value) : serialized
    }

    function toolParamConstraints(schema, t) {
      const rows = []
      if (Array.isArray(schema.enum) && schema.enum.length > 0) {
        rows.push([t.toolEnumLabel, schema.enum.map(toolSchemaValue).join(t.toolEnumSeparator)])
      }
      if (Object.hasOwn(schema, 'const') && schema.const !== undefined) {
        rows.push([t.toolConstLabel, toolSchemaValue(schema.const)])
      }
      if (Object.hasOwn(schema, 'default') && schema.default !== undefined) {
        rows.push([t.toolDefaultLabel, toolSchemaValue(schema.default)])
      }
      if (typeof schema.minimum === 'number' && Number.isFinite(schema.minimum)) {
        rows.push([t.toolMinimumLabel, toolSchemaValue(schema.minimum)])
      }
      if (typeof schema.maximum === 'number' && Number.isFinite(schema.maximum)) {
        rows.push([t.toolMaximumLabel, toolSchemaValue(schema.maximum)])
      }
      return rows
    }

    function ToolDialog({ item, t, onClose }) {
      const schema = isPlainRecord(item?.parameters) ? item.parameters : null
      const properties = schema && isPlainRecord(schema.properties) ? schema.properties : {}
      const entries = schema ? Object.entries(properties) : []
      const required = new Set(schema && Array.isArray(schema.required)
        ? schema.required.filter(name => typeof name === 'string')
        : [])
      const descriptionText = typeof item?.description === 'string' ? item.description.trim() : ''
      const builtin = item?.sourceKind === 'builtin'
      const category = builtin ? t.toolCategoryBuiltin : t.toolCategoryPlugin
      const source = builtin ? t.toolCategoryBuiltin : (String(item?.source || '').trim() || t.toolSourceUnknown)
      const metaRows = [
        [t.toolNameLabel, h('span', { className: 'ci-tool-code' }, item?.name || '')],
        [t.toolCategoryLabel, category],
        [t.sourceLabel, source],
        [t.statusLabel, h(Badge, { code: item?.status, t, detail: item?.statusDetail })],
      ]
      let parameterContent
      if (!schema) {
        parameterContent = h('p', { className: 'ci-tool-description ci-tool-detail-empty' }, t.toolParamsUnavailable)
      } else if (entries.length === 0) {
        parameterContent = h('p', { className: 'ci-tool-description ci-tool-detail-empty' }, t.toolParamsEmpty)
      } else {
        parameterContent = h('ul', { className: 'ci-tool-params', 'aria-label': t.toolParamsLabel },
          entries.map(([name, rawSchema]) => {
            const param = isPlainRecord(rawSchema) ? rawSchema : {}
            const paramDescription = typeof param.description === 'string' ? param.description.trim() : ''
            const constraints = toolParamConstraints(param, t)
            const isRequired = required.has(name)
            return h('li', { key: name, className: 'ci-tool-param' },
              h('div', { className: 'ci-tool-param-head' },
                h('code', { className: 'ci-tool-param-name' }, name),
                h('span', { className: 'ci-tool-param-type' }, toolTypeSummary(param, t)),
                h('span', {
                  className: `ci-tool-param-req ci-tool-param-${isRequired ? 'required' : 'optional'}`,
                }, isRequired ? t.toolRequired : t.toolOptional)),
              h('p', {
                className: `ci-tool-param-desc${paramDescription ? '' : ' ci-tool-detail-empty'}`,
              }, paramDescription || t.toolNoParamDescription),
              constraints.length > 0
                ? h('dl', { className: 'ci-tool-constraints' }, constraints.map(([label, value]) =>
                  h('div', { key: label, className: 'ci-tool-constraint' },
                    h('dt', null, label),
                    h('dd', null, h('code', { className: 'ci-tool-constraint-value' }, value)))))
                : null)
          }))
      }
      return h(Dialog, {
        title: `${t.toolViewTitle}：${item?.name || ''}`,
        onClose,
        className: 'ci-dialog-tool',
        closeOnBackdrop: false,
      },
      h('div', { className: 'ci-tool-detail' },
        h('section', { className: 'ci-tool-detail-section' },
          h('h3', null, t.toolBasicInfo),
          h('dl', { className: 'ci-tool-meta' }, metaRows.map(([label, value]) =>
            h('div', { key: label, className: 'ci-tool-meta-row' },
              h('dt', null, label),
              h('dd', null, value))))),
        h('section', { className: 'ci-tool-detail-section' },
          h('h3', null, t.toolDescriptionLabel),
          descriptionText
            ? h('p', { className: 'ci-tool-description' }, descriptionText)
            : h('p', { className: 'ci-tool-description ci-tool-detail-empty' }, t.noDescription)),
        h('section', { className: 'ci-tool-detail-section' },
          h('h3', null, t.toolParamsLabel),
          parameterContent)))
    }

    function AuthDialog({ sessionId, name, t, onClose, onDone }) {
      const [details, setDetails] = useState(null)
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(false)
      const aliveRef = useAliveRef()
      const summaryPath = `/session/${encodeURIComponent(sessionId)}/project-mcp/summary/${encodeURIComponent(name)}`
      const authorizePath = `/session/${encodeURIComponent(sessionId)}/project-mcp/authorize/${encodeURIComponent(name)}`
      useEffect(() => {
        let cancelled = false
        setDetails(null)
        setError('')
        api(summaryPath)
          .then(result => { if (!cancelled) setDetails(result) })
          .catch(err => { if (!cancelled) setError(err.message) })
        return () => { cancelled = true }
      }, [summaryPath])
      async function approve() {
        if (busy || !details?.revision || !details?.fingerprint) return
        setBusy(true); setError('')
        try {
          await api(authorizePath, {
            method: 'POST',
            body: { expectedRevision: details.revision, expectedFingerprint: details.fingerprint },
          })
          if (!aliveRef.current) return
          await onDone()
          if (!aliveRef.current) return
          onClose()
        } catch (err) {
          if (!aliveRef.current) return
          if (err?.status === 409) {
            try {
              const fresh = await api(summaryPath)
              if (!aliveRef.current) return
              setDetails(fresh)
              setError(err.message)
              setBusy(false)
              return
            } catch (refreshError) {
              if (!aliveRef.current) return
              setDetails(null)
              setError(refreshError.message)
              setBusy(false)
              return
            }
          }
          setError(err.message)
          setBusy(false)
        }
      }
      const summary = details?.summary
      const rows = summary ? (summary.transport === 'stdio'
        ? [[t.authCommand, summary.command], [t.authArgs, JSON.stringify(summary.args || [])], [t.authCwd, summary.cwd], [t.authEnv, (summary.envKeys || []).join(', ')]]
        : [[t.authUrl, summary.url], [t.authHeaders, (summary.headerKeys || []).join(', ')]]) : []
      return h(Dialog, { title: t.authTitle, onClose },
        h('p', { className: 'ci-dialog-lead' }, t.authBody),
        error ? h('p', { className: 'ci-error', role: 'alert' }, error) : null,
        !summary && !error ? h('p', { className: 'ci-muted' }, t.loadingConfig) : null,
        summary ? h('dl', { className: 'ci-summary' }, rows.map(([label, value]) =>
          h('div', { key: label, className: 'ci-summary-row' },
            h('dt', null, label), h('dd', null, value || '—')))) : null,
        h('div', { className: 'ci-dialog-actions' },
          h('button', { type: 'button', className: 'ci-btn', onClick: onClose }, t.cancel),
          h('button', { type: 'button', className: 'ci-btn ci-btn-primary', disabled: busy || !details?.revision || !details?.fingerprint, onClick: approve }, t.authConfirm)))
    }

    function KeyValueRows({ label, value, onChange, t }) {
      const [rows, setRows] = useState(() => Object.entries(value || {}))
      const emitted = useRef(null)
      useEffect(() => {
        if (emitted.current === value) return
        emitted.current = null
        setRows(Object.entries(value || {}))
      }, [value])
      const update = next => {
        setRows(next)
        const nextValue = Object.fromEntries(next.filter(([key]) => key.trim()))
        emitted.current = nextValue
        onChange(nextValue)
      }
      return h('div', { className: 'ci-field ci-field-full' },
        h('span', { className: 'ci-label' }, label),
        h('div', { className: 'ci-kv-list' }, rows.map(([key, val], index) =>
          h('div', { key: index, className: 'ci-kv-row' },
            h('input', { className: 'ci-input', 'aria-label': `${label} ${t.key} ${index + 1}`, placeholder: t.key, value: key,
              onChange: e => update(rows.map((pair, i) => i === index ? [e.target.value, pair[1]] : pair)) }),
            h('input', { className: 'ci-input', type: 'password', autoComplete: 'off', 'aria-label': `${label} ${t.value} ${index + 1}`, placeholder: t.value, value: val,
              onChange: e => update(rows.map((pair, i) => i === index ? [pair[0], e.target.value] : pair)) }),
            h('button', { type: 'button', className: 'ci-btn ci-btn-small', onClick: () => update(rows.filter((_, i) => i !== index)) }, t.removeRow)))),
        h('button', { type: 'button', className: 'ci-btn ci-btn-small', onClick: () => update([...rows, ['', '']]) }, t.addRow))
    }

    function ServerEditor({ scope = 'project', sessionId, projectRoot = '', initial, t, onClose, onDone }) {
      const isNew = Boolean(initial.isNew)
      const isGlobal = scope === 'global'
      const projectPath = isGlobal ? '' : String(projectRoot || '')
      const basePath = isGlobal ? '/global-mcp' : `/session/${encodeURIComponent(sessionId)}/project-mcp`
      const title = isGlobal
        ? (isNew ? t.globalEditTitleNew : t.globalEditTitle)
        : (isNew ? t.editTitleNew : t.editTitle)
      const defaultCwd = !isGlobal && projectPath ? projectPath : ''
      const withDefaultCwd = value => {
        if (!defaultCwd || !isPlainRecord(value) || value.transport !== 'stdio' || value.cwd) return value
        return { ...value, cwd: defaultCwd }
      }
      const rawInitial = initial.entry
      const initialIsRecord = isPlainRecord(rawInitial)
      const [name, setName] = useState(initial.name || '')
      const [entry, setEntry] = useState(() => initialIsRecord ? withDefaultCwd(rawInitial) : {})
      const [revision, setRevision] = useState(initial.revision)
      const [mode, setMode] = useState(initialIsRecord ? 'simple' : 'advanced')
      const [jsonText, setJsonText] = useState(() => JSON.stringify(withDefaultCwd(rawInitial), null, 2))
      const [error, setError] = useState(initial.error || '')
      const [busy, setBusy] = useState(false)
      const aliveRef = useAliveRef()
      const set = patch => setEntry(prev => ({ ...prev, ...patch }))
      const isStdio = entry.transport === 'stdio'
      const transportValid = entry.transport === 'stdio' || entry.transport === 'streamable-http'
      const toolLoadingValid = entry.toolLoading === undefined || entry.toolLoading === 'eager' || entry.toolLoading === 'on-demand'
      const invalidValueLabel = value => `${t.invalidValue}：${value === undefined || value === null || value === '' ? t.emptyValue : String(value)}`
      function setTransport(next) {
        setError('')
        setEntry(prev => {
          const copy = { ...prev, transport: next }
          if (next === 'stdio') {
            delete copy.url; delete copy.headers
            if (!copy.command) copy.command = ''
            if (!copy.args) copy.args = []
            if (!copy.env) copy.env = {}
            if (!copy.cwd && defaultCwd) copy.cwd = defaultCwd
          }
          else { delete copy.command; delete copy.args; delete copy.env; delete copy.cwd; if (!copy.url) copy.url = ''; if (!copy.headers) copy.headers = {} }
          return copy
        })
      }
      function switchMode(next) {
        if (next === mode) return
        if (next === 'advanced') {
          setJsonText(JSON.stringify(entry, null, 2))
          setMode('advanced')
        } else {
          try {
            const parsed = JSON.parse(jsonText)
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('invalid')
            setEntry(withDefaultCwd(parsed))
            setError('')
            setMode('simple')
          } catch {
            setError(t.invalidJson)
          }
        }
      }
      async function save(event) {
        event.preventDefault(); setError('')
        let outgoing
        if (mode === 'advanced') {
          try { outgoing = JSON.parse(jsonText) } catch { setError(t.invalidJson); return }
        } else {
          outgoing = { ...entry }
          for (const field of ['env', 'headers']) {
            if (isPlainRecord(outgoing[field])) {
              outgoing[field] = Object.fromEntries(Object.entries(outgoing[field]).filter(([key]) => key.trim()))
            }
          }
          if (Array.isArray(outgoing.args)) {
            const args = [...outgoing.args]
            while (args.length && args[args.length - 1] === '') args.pop()
            outgoing.args = args
          }
        }
        if (!isNew && isPlainRecord(outgoing)) delete outgoing.name
        if (!name.trim()) { setError(t.name); return }
        setBusy(true)
        try {
          await api(`${basePath}/servers/${encodeURIComponent(name.trim())}`, {
            method: 'PUT',
            body: { entry: outgoing, expectedRevision: revision },
          })
          if (!aliveRef.current) return
          await onDone()
          if (!aliveRef.current) return
          onClose()
        } catch (err) {
          if (!aliveRef.current) return
          setError(err.message)
          setBusy(false)
        }
      }
      const timeoutField = (key, label) => h('label', { className: 'ci-field' },
        h('span', { className: 'ci-label' }, label),
        h('input', { className: 'ci-input', type: 'number', min: 1, value: entry[key] ?? '',
          onChange: e => { const v = e.target.value; set({ [key]: v === '' ? undefined : Number(v) }) } }))
      return h(Dialog, { title, onClose, fixed: true },
        h('form', { className: 'ci-form', onSubmit: save },
          h('div', { className: 'ci-tabs', role: 'tablist' },
            h('button', { type: 'button', role: 'tab', 'aria-selected': mode === 'simple', className: `ci-tab${mode === 'simple' ? ' ci-tab-active' : ''}`, onClick: () => switchMode('simple') }, t.simpleTab),
            h('button', { type: 'button', role: 'tab', 'aria-selected': mode === 'advanced', className: `ci-tab${mode === 'advanced' ? ' ci-tab-active' : ''}`, onClick: () => switchMode('advanced') }, t.advancedTab)),
          error ? h('p', { className: 'ci-error', role: 'alert' }, error) : null,
          mode === 'advanced'
            ? h('div', { className: 'ci-field ci-field-full ci-json-field' },
              h('p', { className: 'ci-warning' }, t.advancedNote),
              h('textarea', { className: 'ci-textarea ci-json', 'aria-label': t.advancedTab, spellCheck: false, value: jsonText, onChange: e => setJsonText(e.target.value) }))
            : h('div', { className: 'ci-form-grid' },
              h('label', { className: 'ci-field' }, h('span', { className: 'ci-label' }, t.name),
                h('input', { className: 'ci-input', required: true, disabled: !isNew, value: name, onChange: e => setName(e.target.value), pattern: '[A-Za-z0-9_\\-]{1,32}' })),
              h('label', { className: 'ci-field ci-check' },
                h('input', { type: 'checkbox', checked: entry.enabled !== false, onChange: e => set({ enabled: e.target.checked }) }),
                h('span', null, t.enabled)),
              h('label', { className: 'ci-field' }, h('span', { className: 'ci-label' }, t.transport),
                h('select', {
                  className: `ci-input${transportValid ? '' : ' ci-input-invalid'}`,
                  value: transportValid ? entry.transport : '__invalid_transport__',
                  onChange: e => setTransport(e.target.value),
                },
                  transportValid ? null : h('option', { value: '__invalid_transport__', disabled: true }, invalidValueLabel(entry.transport)),
                  h('option', { value: 'stdio' }, 'stdio'), h('option', { value: 'streamable-http' }, 'streamable-http'))),
              h('label', { className: 'ci-field' }, h('span', { className: 'ci-label' }, t.toolLoading),
                h('select', {
                  className: `ci-input${toolLoadingValid ? '' : ' ci-input-invalid'}`,
                  value: toolLoadingValid ? (entry.toolLoading || '') : '__invalid_tool_loading__',
                  onChange: e => {
                  const value = e.target.value
                  setEntry(prev => { const copy = { ...prev }; if (value) copy.toolLoading = value; else delete copy.toolLoading; return copy })
                } },
                toolLoadingValid ? null : h('option', { value: '__invalid_tool_loading__', disabled: true }, invalidValueLabel(entry.toolLoading)),
                h('option', { value: '' }, t.defaultValue), h('option', { value: 'eager' }, t.eager), h('option', { value: 'on-demand' }, t.onDemand))),
              isStdio
                ? h(React.Fragment, null,
                  h('label', { className: 'ci-field ci-field-full' }, h('span', { className: 'ci-label' }, t.command),
                    h('input', { className: 'ci-input', required: true, value: entry.command ?? '', onChange: e => set({ command: e.target.value }) })),
                  h('label', { className: 'ci-field ci-field-full' }, h('span', { className: 'ci-label' }, t.args),
                    h('textarea', {
                      className: 'ci-textarea',
                      rows: 2,
                      'aria-invalid': entry.args !== undefined && !Array.isArray(entry.args),
                      value: Array.isArray(entry.args) ? entry.args.join('\n') : entry.args === undefined ? '' : typeof entry.args === 'string' ? entry.args : JSON.stringify(entry.args),
                      onChange: e => set({ args: e.target.value.split('\n') }),
                    })),
                  h('label', { className: 'ci-field ci-field-full' }, h('span', { className: 'ci-label' }, t.cwd),
                    h('input', { className: 'ci-input', value: entry.cwd ?? '', onChange: e => set({ cwd: e.target.value || undefined }) })),
                  h(KeyValueRows, { label: t.env, value: entry.env || {}, onChange: env => set({ env }), t }))
                : h(React.Fragment, null,
                  h('label', { className: 'ci-field ci-field-full' }, h('span', { className: 'ci-label' }, t.url),
                    h('input', { className: 'ci-input', required: true, type: 'url', value: entry.url ?? '', onChange: e => set({ url: e.target.value }) })),
                  h(KeyValueRows, { label: t.headers, value: entry.headers || {}, onChange: headers => set({ headers }), t })),
              h('p', { className: 'ci-hint ci-field-full' }, t.credentialHint),
              timeoutField('startupTimeoutMs', t.startupTimeout),
              timeoutField('toolCallTimeoutMs', t.callTimeout)),
          h('div', { className: 'ci-dialog-actions' },
            h('button', { type: 'button', className: 'ci-btn', onClick: onClose }, t.cancel),
            h('button', { type: 'submit', className: 'ci-btn ci-btn-primary', disabled: busy }, busy ? t.loading : t.save))))
    }

    function CopyDialog({ sessionId, t, onClose, onDone }) {
      const [sources, setSources] = useState(null)
      const [selectedKey, setSelectedKey] = useState('')
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(false)
      const aliveRef = useAliveRef()
      useEffect(() => {
        let alive = true
        setError('')
        api(`/session/${encodeURIComponent(sessionId)}/project-mcp/copy-sources`)
          .then(result => { if (alive) setSources(result.sources || []) })
          .catch(err => {
            if (alive) {
              setSources([])
              setError(err.message)
            }
          })
        return () => { alive = false }
      }, [sessionId])
      const keyOf = source => `${source.root}\0${source.name}`
      const copyable = (sources || []).filter(source => source.canCopy)
      const selected = copyable.find(source => keyOf(source) === selectedKey) || null
      async function copy() {
        if (!selected || busy) return
        setBusy(true)
        setError('')
        try {
          await api(`/session/${encodeURIComponent(sessionId)}/project-mcp/copy`, {
            method: 'POST',
            body: { sourceRoot: selected.root, name: selected.name },
          })
          if (!aliveRef.current) return
          await onDone()
          if (!aliveRef.current) return
          onClose()
        } catch (err) {
          if (!aliveRef.current) return
          setError(err.message)
          setBusy(false)
        }
      }
      return h(Dialog, { title: t.copyFromExisting, onClose },
        h('p', { className: 'ci-dialog-lead' }, t.copyLead),
        sources && sources.length > 0
          ? h(React.Fragment, null,
            h('div', { className: 'ci-copy-list-head' },
              h('span', { className: 'ci-label' }, `${t.copySourceList} (${sources.length})`)),
            h('div', { className: 'ci-copy-list', role: 'radiogroup', 'aria-label': t.copySourceList },
              sources.map(source => {
                const key = keyOf(source)
                return h('label', {
                  key,
                  className: `ci-copy-row${source.canCopy ? '' : ' ci-copy-row-disabled'}`,
                  title: `${source.root}\n${source.name}`,
                },
                h('input', {
                  type: 'radio',
                  name: 'ci-copy-source',
                  checked: selectedKey === key,
                  disabled: !source.canCopy || busy,
                  onChange: () => setSelectedKey(key),
                }),
                h('span', { className: 'ci-copy-main' },
                  h('span', { className: 'ci-copy-name' }, source.name),
                  h('span', { className: 'ci-copy-path' }, `${t.copyFromProject}：${source.title} · ${source.root}`)),
                !source.canCopy
                  ? h('span', { className: 'ci-copy-reason' }, source.conflict ? t.copyConflict : t.copyInvalid)
                  : null)
              })))
          : null,
        sources && sources.length === 0 && !error ? h('p', { className: 'ci-empty' }, t.copyNoSources) : null,
        !sources ? h('p', { className: 'ci-empty' }, t.loading) : null,
        error ? h('p', { className: 'ci-error', role: 'alert' }, error) : null,
        h('div', { className: 'ci-dialog-actions' },
          h('button', { type: 'button', className: 'ci-btn', disabled: busy, onClick: onClose }, t.cancel),
          h('button', { type: 'button', className: 'ci-btn ci-btn-primary', disabled: busy || !selected, onClick: copy }, busy ? t.loading : t.copyConfirm)))
    }

    function McpManagerCard({ scope = 'project', sessionId, cwd = '', data, t, refresh, inventory = [], query = '' }) {
      const [editor, setEditor] = useState(null)
      const [authName, setAuthName] = useState(null)
      const [copyOpen, setCopyOpen] = useState(false)
      const [error, setError] = useState('')
      const [pending, setPending] = useState(() => new Set())
      const pendingRef = useRef(new Set())
      const editSeq = useRef(0)
      const isGlobal = scope === 'global'
      const unavailable = isGlobal && Boolean(data?.error)
      const basePath = isGlobal ? '/global-mcp' : `/session/${encodeURIComponent(sessionId)}/project-mcp`
      const title = isGlobal ? t.globalMcp : t.projectMcp
      const subtitle = isGlobal ? t.globalMcpSub : t.projectMcpSub
      const sourceText = isGlobal ? t.globalMcpSource : ''
      const deleteQuestion = isGlobal ? t.globalDeleteConfirm : t.deleteConfirm
      const projectPath = isGlobal ? '' : String(data?.projectRoot || '')
      const projectName = projectPath ? baseNameOf(projectPath) : ''
      const showProjectPath = Boolean(projectPath) && !sameProjectPath(projectPath, cwd)
      const allServers = data?.servers || []
      const needle = query.trim().toLowerCase()
      const servers = needle ? allServers.filter(server => server.name.toLowerCase().includes(needle)) : allServers
      const configuredNames = new Set(allServers.map(server => server.name))
      const extraItems = inventory.filter(item => !configuredNames.has(item.name)
        && (!needle || item.name.toLowerCase().includes(needle)))
      const encoded = name => encodeURIComponent(name)
      function begin(key) {
        if (pendingRef.current.has(key)) return false
        pendingRef.current.add(key)
        setPending(new Set(pendingRef.current))
        return true
      }
      function end(key) {
        if (!pendingRef.current.delete(key)) return
        setPending(new Set(pendingRef.current))
      }
      async function edit(name) {
        const key = `edit:${name}`
        if (!begin(key)) return
        const token = ++editSeq.current
        setError('')
        try {
          const result = await api(`${basePath}/edit/${encoded(name)}`)
          if (editSeq.current !== token) return
          setEditor({ name, entry: result.entry, revision: result.revision, isNew: false, error: result.error || '' })
        } catch (err) {
          if (editSeq.current === token) setError(err.message)
        } finally { end(key) }
      }
      function add() {
        if (unavailable) return
        editSeq.current += 1
        setError('')
        setEditor({ name: '', isNew: true, revision: data?.revision ?? '', entry: { transport: 'stdio', command: '', args: [], env: {}, enabled: true, toolLoading: 'eager' } })
      }
      async function toggle(server) {
        const key = `toggle:${server.name}`
        if (!begin(key)) return
        setError('')
        try {
          const enabled = server.enabled === false
          await api(`${basePath}/toggle/${encoded(server.name)}`, {
            method: 'POST', body: { enabled, expectedRevision: server.revision ?? data?.revision ?? '' },
          })
          await refresh()
        } catch (err) { setError(err.message) } finally { end(key) }
      }
      async function remove(server) {
        if (!window.confirm(deleteQuestion)) return
        const name = server.name
        const key = `remove:${name}`
        if (!begin(key)) return
        setError('')
        try {
          await api(`${basePath}/servers/${encoded(name)}`, {
            method: 'DELETE', body: { expectedRevision: server.revision ?? data?.revision ?? '' },
          })
          await refresh()
        } catch (err) { setError(err.message) } finally { end(key) }
      }
      async function revoke(name) {
        if (!window.confirm(t.authRevokeConfirm)) return
        const key = `revoke:${name}`
        if (!begin(key)) return
        setError('')
        try {
          await api(`${basePath}/revoke/${encoded(name)}`, { method: 'POST' })
          await refresh()
        } catch (err) { setError(err.message) } finally { end(key) }
      }
      const done = async () => { await refresh() }
      const sectionId = `ci-${scope}-mcp`
      return h('section', { className: 'ci-card ci-project', 'aria-labelledby': sectionId },
        h('div', { className: 'ci-card-head' },
          h('div', { className: 'ci-card-head-main' },
            h('h2', { id: sectionId }, title),
            projectPath
              ? h('p', { className: 'ci-note ci-project-context', title: projectPath },
                `${t.currentProject}：`, h('strong', null, projectName), showProjectPath ? ` · ${projectPath}` : null)
              : null,
            h('p', { className: 'ci-note' }, subtitle)),
          h('div', { className: 'ci-card-head-actions' },
            h('button', { type: 'button', className: 'ci-btn ci-btn-primary', disabled: unavailable, onClick: add }, `＋ ${t.addServer}`),
            !isGlobal
              ? h('button', { type: 'button', className: 'ci-btn ci-btn-primary', onClick: () => setCopyOpen(true) },
                h('svg', {
                  className: 'ci-btn-icon', width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true,
                },
                h('rect', { x: 8, y: 8, width: 11, height: 11, rx: 2, stroke: 'currentColor', 'stroke-width': 1.8 }),
                h('path', {
                  d: 'M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2',
                  stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round',
                })),
                h('span', null, t.copyFromExisting))
              : null)),
        error ? h('p', { className: 'ci-error', role: 'alert' }, error) : null,
        data?.error ? h('p', { className: 'ci-error', role: 'alert' }, data.error) : null,
        data?.fileError ? h('p', { className: 'ci-error', role: 'alert' }, data.fileError) : null,
        servers.length === 0 && extraItems.length === 0
          ? (unavailable ? null : h('p', { className: 'ci-empty' }, allServers.length || inventory.length ? t.noMatches : t.empty))
          : h('ul', { className: 'ci-card-grid ci-project-grid' }, [
            ...servers.map(server => {
            const tools = inventory.find(item => item.name === server.name)?.tools || []
            const switchEl = server.valid
              ? h(Switch, {
                checked: server.enabled === true,
                disabled: pending.has(`toggle:${server.name}`),
                title: server.enabled ? t.disable : t.enable,
                label: `${server.name}：${server.enabled ? t.disable : t.enable}`,
                onClick: () => toggle(server),
              })
              : null
            return h('li', { key: server.name, className: 'ci-item-card ci-project-row' },
              h('div', { className: 'ci-item-head' },
                h('span', { className: 'ci-item-title', title: server.name }, server.name),
                h('div', { className: 'ci-item-head-tools' }, h(Badge, { code: server.status.code, t }), switchEl)),
              sourceText ? h('span', { className: 'ci-item-source' }, sourceText) : null,
              h('div', { className: 'ci-row-actions ci-row-actions-main' },
                h(ToolDisclosure, { tools, t, serverName: server.name }),
                !isGlobal && server.valid && !server.authorized
                  ? h('button', { type: 'button', className: 'ci-btn ci-btn-small', onClick: () => setAuthName(server.name) }, t.authorizeShort)
                  : null,
                h('button', { type: 'button', className: 'ci-btn ci-btn-small', disabled: pending.has(`edit:${server.name}`), onClick: () => edit(server.name) }, t.edit),
                !isGlobal && server.authorized
                  ? h('button', { type: 'button', className: 'ci-btn ci-btn-small', disabled: pending.has(`revoke:${server.name}`), onClick: () => revoke(server.name) }, t.revoke)
                  : null,
                h('button', {
                  type: 'button',
                  className: 'ci-btn ci-btn-small ci-btn-danger',
                  disabled: (isGlobal && server.inherited) || pending.has(`remove:${server.name}`),
                  title: isGlobal && server.inherited ? t.inheritedServerHint : undefined,
                  onClick: () => remove(server),
                }, t.delete),
                isGlobal && server.inherited
                  ? h('span', { className: 'ci-inherited-note', title: t.inheritedServerHint }, t.inheritedServer)
                  : null),
              server.toolLoading === 'on-demand'
                ? h('div', { className: 'ci-row-meta' },
                  h('span', { className: 'ci-demand-badge', title: t.onDemand }, t.loadingOnDemand))
                : null)
            }),
            ...extraItems.map(item => h(McpCard, { key: `inventory:${item.sourceKind}:${item.name}`, item, t })),
          ]),
        !data ? h('p', { className: 'ci-empty' }, t.loading) : null,
        editor ? h(ServerEditor, { key: `editor:${scope}:${editor.isNew ? 'new' : editor.name}`, scope, sessionId, projectRoot: projectPath, initial: editor, t, onClose: () => setEditor(null), onDone: done }) : null,
        !isGlobal && copyOpen ? h(CopyDialog, { key: `copy:${sessionId}`, sessionId, t, onClose: () => setCopyOpen(false), onDone: done }) : null,
        !isGlobal && authName ? h(AuthDialog, { key: `auth:${sessionId}:${authName}`, sessionId, name: authName, t, onClose: () => setAuthName(null), onDone: done }) : null)
    }

    const CSS = `
.ci-page{position:relative;z-index:1;box-sizing:border-box;height:100%;min-height:0;overflow:auto;scrollbar-gutter:stable;padding:24px 28px 48px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);font-family:system-ui,-apple-system,"Segoe UI",sans-serif;font-size:14px;line-height:1.5}
.ci-inner{max-width:1080px;margin:0 auto}
.ci-header{display:flex;gap:16px;align-items:flex-start;justify-content:space-between;margin-bottom:20px}
.ci-header h1{font-size:22px;line-height:1.25;margin:0 0 6px;font-weight:650}
.ci-toolbar{display:flex;gap:8px;flex-wrap:wrap;flex-shrink:0}
.ci-btn{font:inherit;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:6px 12px;cursor:pointer;white-space:nowrap}
.ci-btn:hover{border-color:var(--dsw-alias-border-l2)}.ci-btn:focus-visible,.ci-input:focus-visible,.ci-tab:focus-visible,.ci-icon-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.ci-btn:disabled{opacity:.55;cursor:not-allowed}
.ci-btn-primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base)}
.ci-btn-danger{color:var(--dsw-alias-state-error-primary)}
.ci-btn-small{padding:3px 9px;font-size:12px}
.ci-icon-btn{border:0;background:transparent;color:var(--dsw-alias-label-secondary);font-size:24px;line-height:1;cursor:pointer;padding:4px 8px;border-radius:6px}
.ci-card{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);border-radius:12px;padding:14px 16px}
.ci-card-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:6px}
.ci-card-head h2{font-size:15px;margin:0;font-weight:650}
.ci-card-head-main{min-width:0}
.ci-card-head-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex:none}
.ci-card-head-actions .ci-btn{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:6px;height:36px;padding:0 14px;font-size:13px;font-weight:500}
.ci-btn-icon{display:block;flex:none}
.ci-count{font-variant-numeric:tabular-nums;font-size:12px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2);border-radius:999px;padding:1px 8px;flex-shrink:0}
.ci-note{font-size:12px;color:var(--dsw-alias-label-secondary);margin:0 0 8px;max-width:90ch}
.ci-project-context{font-size:13px;line-height:1.45;color:var(--dsw-alias-label-primary);margin:4px 0 5px;max-width:none;overflow-wrap:anywhere}
.ci-inventory{min-width:0}
.ci-kind-panel{min-width:0}
.ci-kind-header{display:flex;align-items:flex-end;flex-wrap:wrap;gap:0 12px;min-width:0;border-bottom:1px solid var(--dsw-alias-border-l1);margin-bottom:10px}
.ci-kind-tabs{display:flex;flex-wrap:wrap;gap:0 2px;overflow:visible;margin-bottom:-1px}
.ci-kind-tab{display:inline-flex;align-items:center;gap:6px;font:inherit;font-size:13px;line-height:1.35;background:transparent;color:var(--dsw-alias-label-secondary);border:0;border-bottom:2px solid transparent;border-radius:7px 7px 0 0;padding:8px 10px;cursor:pointer;white-space:nowrap}
.ci-kind-tab:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1)}
.ci-kind-tab:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.ci-kind-tab-active{color:var(--dsw-alias-label-primary);border-bottom-color:var(--dsw-alias-brand-primary);font-weight:600}
.ci-kind-count{font-size:11px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2);border-radius:999px;padding:0 6px;line-height:18px;font-weight:400}
.ci-kind-tab-active .ci-kind-count{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
.ci-subtab-row{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:10px}
.ci-subtabs{display:inline-flex;flex-wrap:wrap;gap:2px;padding:2px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:9px}
.ci-subnote{margin:0 0 0 auto;text-align:right;max-width:72ch}
.ci-subtab{display:inline-flex;align-items:center;gap:5px;font:inherit;font-size:12px;line-height:1.3;border:0;border-radius:7px;padding:4px 9px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;white-space:nowrap}
.ci-subtab:hover{color:var(--dsw-alias-label-primary)}
.ci-subtab:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.ci-subtab-active{background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-weight:600;box-shadow:0 0 0 1px var(--dsw-alias-border-l1)}
.ci-subcount{font-size:11px;line-height:17px;padding:0 5px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-weight:400}
.ci-subtab-active .ci-subcount{color:var(--dsw-alias-label-primary)}
.ci-search{display:flex;align-items:center;gap:8px;min-width:0;margin-bottom:10px;padding:6px 10px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:10px}
.ci-search:focus-within{border-color:var(--dsw-alias-brand-primary)}
.ci-search-icon{display:inline-flex;color:var(--dsw-alias-label-secondary);flex-shrink:0}
.ci-search-input{flex:1;min-width:0;border:0;outline:0;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:1.4;padding:2px 0}
.ci-search-input::placeholder{color:var(--dsw-alias-label-secondary)}
.ci-search-input::-webkit-search-cancel-button{display:none}
.ci-search-count{font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;flex-shrink:0}
.ci-search-clear{border:0;background:transparent;color:var(--dsw-alias-label-secondary);font-size:18px;line-height:1;padding:0 3px;cursor:pointer;flex-shrink:0}
.ci-search-clear:hover{color:var(--dsw-alias-label-primary)}
.ci-search-clear:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px;border-radius:4px}
.ci-kind-header .ci-search{flex:0 1 250px;width:250px;min-width:160px;max-width:100%;margin:0 0 5px auto;padding:4px 8px}
.ci-tab-panel{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:12px 14px;min-width:0}
.ci-tab-panel.ci-custom-panel{background:transparent;border:0;padding:0}
.ci-card-grid{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px;align-items:start}
.ci-item-card{box-sizing:border-box;display:flex;flex-direction:column;gap:3px;min-width:0;height:96px;overflow:hidden;padding:6px 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-2)}
.ci-item-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;min-width:0}
.ci-item-title{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-clamp:2;overflow:hidden;font-size:13px;font-weight:600;line-height:1.3;min-height:calc(1.3em * 2);min-width:0;flex:1;overflow-wrap:anywhere;word-break:break-word}
.ci-item-source{display:block;font-size:11px;line-height:1.25;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;margin-top:auto}
.ci-demand-badge{flex:none;display:inline-flex;align-items:center;justify-content:center;height:20px;padding:0 8px;border-radius:999px;background:#6b7280;color:#fff;font-size:11px;line-height:1;white-space:nowrap}
.ci-item-head-tools{display:flex;align-items:center;gap:6px;flex:none}
.ci-switch{box-sizing:border-box;position:relative;flex:none;width:32px;height:18px;padding:0;border:.5px solid var(--dsw-alias-border-l3);border-radius:999px;background:var(--dsw-alias-bg-layer-1);cursor:pointer;transition:background .12s,border-color .12s}
.ci-switch:hover:not(:disabled){border-color:var(--dsw-alias-label-secondary)}
.ci-switch-thumb{position:absolute;top:2px;left:2px;width:12px;height:12px;border-radius:50%;background:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));transition:transform .12s,background .12s}
.ci-switch-on{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}
.ci-switch-on .ci-switch-thumb{transform:translateX(14px);background:var(--dsw-alias-label-primary-foreground,#fff)}
.ci-switch:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.ci-switch:disabled{opacity:.5;cursor:default}
.ci-item-card .ci-badge{font-size:11px;padding:1px 7px;flex-shrink:0}
.ci-tool-disclosure{display:inline-flex;min-width:0;max-width:100%}
.ci-tool-trigger{max-width:100%}
.ci-badge{display:inline-flex;align-items:center;gap:5px;font-size:12px;white-space:nowrap;padding:1px 8px;border-radius:999px;background:var(--dsw-alias-bg-layer-2)}
.ci-dot{width:6px;height:6px;border-radius:50%;background:currentColor;flex-shrink:0}
.ci-badge.ci-ok{color:var(--dsw-alias-state-success-primary)}.ci-badge.ci-warn{color:var(--dsw-alias-state-warn-primary)}.ci-badge.ci-error{color:var(--dsw-alias-state-error-primary)}.ci-badge.ci-neutral{color:var(--dsw-alias-state-idle-primary)}
.ci-empty,.ci-muted{color:var(--dsw-alias-label-secondary);font-size:13px;margin:6px 0 0}
.ci-error{color:var(--dsw-alias-state-error-primary);font-size:13px;margin:6px 0}
.ci-warning{color:var(--dsw-alias-state-warn-primary);font-size:12px;margin:0 0 6px}
.ci-details>summary{cursor:pointer;list-style:none}
.ci-details>summary::-webkit-details-marker{display:none}
.ci-details>summary .ci-item-head{padding-right:2px}
.ci-details>summary .ci-item-title:before{content:'▸';display:inline-block;margin-right:5px;color:var(--dsw-alias-label-secondary);transition:transform .12s ease}
.ci-details[open]>summary .ci-item-title:before{transform:rotate(90deg)}
.ci-project{margin-bottom:16px;padding:14px}
.ci-custom-panel{min-width:0}
.ci-project-grid{margin-top:10px;align-items:stretch}
.ci-project-grid .ci-item-card{height:auto;min-height:120px;padding:8px 10px}
.ci-project-row,.ci-agents-card{gap:6px}
.ci-project-row .ci-item-title,.ci-agents-card .ci-item-title{display:block;min-height:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ci-project-row .ci-item-source{margin-top:0}
.ci-row-actions{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-start;margin-top:0}
.ci-row-actions-main{align-items:center;width:100%}
.ci-row-meta{display:flex;align-items:center;justify-content:flex-end;min-height:20px;margin-top:auto}
.ci-inherited-note{font-size:11px;line-height:1.25;color:var(--dsw-alias-label-secondary);align-self:center;white-space:nowrap}
.ci-dialog{box-sizing:border-box;width:min(480px,calc(100vw - 32px));max-height:calc(100vh - 48px);margin:auto;padding:0;border:0;border-radius:var(--dsw-radius-panel,16px);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);box-shadow:var(--dsw-elevation-prominent,0 24px 70px rgba(0,0,0,.28));overflow:hidden}
.ci-dialog[open]{display:flex;flex-direction:column}
.ci-dialog-fixed{height:min(664px,calc(100vh - 48px))}
.ci-dialog-agents{width:min(640px,calc(100vw - 32px),calc((100vh - 48px) * 4 / 3));height:min(480px,calc((100vw - 32px) * .75),calc(100vh - 48px));max-height:none}
.ci-dialog-tools{width:min(620px,calc(100vw - 32px));max-height:calc(100vh - 48px);max-height:calc(100dvh - 48px)}
.ci-dialog-tool{width:min(620px,calc(100vw - 32px));max-height:calc(100vh - 48px);max-height:calc(100dvh - 48px)}
.ci-dialog::backdrop{background:var(--dsw-alias-bg-mask-1,rgba(0,0,0,.3));backdrop-filter:var(--dsw-mask-blur,blur(4px))}
.ci-dialog-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-shrink:0;padding:18px 20px 8px 24px}
.ci-dialog-head h2{font-size:16px;line-height:24px;margin:0;font-weight:500}
.ci-dialog-tools .ci-dialog-head h2{min-width:0;overflow-wrap:anywhere}
.ci-dialog-tool .ci-dialog-head h2{min-width:0;overflow-wrap:anywhere}
.ci-dialog-body{flex:1 1 auto;min-height:0;padding:4px 24px 20px;overflow-y:auto}
.ci-dialog-tools .ci-dialog-body{display:flex;flex-direction:column;overflow:hidden;padding:4px 16px 20px 24px}
.ci-dialog-tool .ci-dialog-body{overscroll-behavior:contain;scrollbar-gutter:stable}
.ci-dialog-fixed .ci-dialog-body{display:flex;flex-direction:column}
.ci-dialog-fixed .ci-form{display:flex;flex-direction:column;flex:1 0 auto;min-height:0}
.ci-dialog-fixed .ci-form>*{flex-shrink:0}
.ci-dialog-fixed .ci-form>.ci-json-field{flex:1 1 auto;min-height:0;display:flex;flex-direction:column}
.ci-dialog-fixed .ci-form>.ci-dialog-actions{margin-top:auto;padding-top:16px}
.ci-dialog-lead{font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary);margin:0 0 12px}
.ci-dialog-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:16px}
.ci-tool-list{flex:1 1 auto;min-height:0;list-style:none;margin:0;padding:0 8px 0 0;overflow-y:auto;overscroll-behavior:contain;scrollbar-gutter:stable}
.ci-tool-row{min-width:0;padding:12px 0;border-bottom:1px solid var(--dsw-alias-border-l1)}
.ci-tool-row:first-child{padding-top:8px}
.ci-tool-row:last-child{padding-bottom:0;border-bottom:0}
.ci-tool-name{font-size:13px;font-weight:600;line-height:1.45;white-space:normal;overflow-wrap:anywhere;word-break:break-word}
.ci-tool-desc{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-clamp:2;overflow:hidden;margin:4px 0 0;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word}
.ci-tool-desc-empty{opacity:.8}
.ci-tool-detail{display:flex;flex-direction:column;gap:18px;min-width:0}
.ci-tool-detail-section{min-width:0}
.ci-tool-detail-section h3{font-size:12px;line-height:18px;font-weight:600;color:var(--dsw-alias-label-secondary);margin:0 0 7px}
.ci-tool-meta{display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 14px;margin:0;font-size:13px;line-height:1.55}
.ci-tool-meta-row{display:contents}
.ci-tool-meta dt{color:var(--dsw-alias-label-secondary);white-space:nowrap}
.ci-tool-meta dd{margin:0;min-width:0;overflow-wrap:anywhere}
.ci-tool-code,.ci-tool-param-name,.ci-tool-param-type,.ci-tool-constraint-value{font-family:var(--dsw-font-mono,ui-monospace,SFMono-Regular,Consolas,monospace)}
.ci-tool-code{font-size:12px;line-height:inherit;overflow-wrap:anywhere;word-break:break-word}
.ci-tool-description{margin:0;font-size:13px;line-height:1.65;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;color:var(--dsw-alias-label-primary)}
.ci-tool-detail-empty{color:var(--dsw-alias-label-secondary)}
.ci-tool-params{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px}
.ci-tool-param{min-width:0;padding:9px 11px;border:.5px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}
.ci-tool-param-head{display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;min-width:0}
.ci-tool-param-name{font-size:12px;line-height:1.5;font-weight:600;overflow-wrap:anywhere;word-break:break-word}
.ci-tool-param-type{display:inline-flex;align-items:center;min-height:20px;box-sizing:border-box;padding:1px 7px;border:.5px solid var(--dsw-alias-border-l1);border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:11px;line-height:1.4;overflow-wrap:anywhere}
.ci-tool-param-req{flex:none;margin-left:auto;font-size:11px;line-height:1.4;white-space:nowrap}
.ci-tool-param-required{color:var(--dsw-alias-state-warn-primary);font-weight:600}
.ci-tool-param-optional{color:var(--dsw-alias-label-secondary)}
.ci-tool-param-desc{margin:5px 0 0;font-size:12px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word}
.ci-tool-constraints{display:flex;flex-wrap:wrap;align-items:baseline;gap:3px 14px;margin:6px 0 0;padding:0;font-size:11px;line-height:1.5}
.ci-tool-constraint{display:flex;align-items:baseline;gap:4px;min-width:0;max-width:100%}
.ci-tool-constraint dt{flex:none;color:var(--dsw-alias-label-secondary)}
.ci-tool-constraint dd{margin:0;min-width:0}
.ci-tool-constraint-value{font-size:11px;color:var(--dsw-alias-label-primary);white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word}
.ci-copy-list-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 6px}
.ci-copy-list{display:flex;flex-direction:column;gap:2px;max-height:264px;overflow-y:auto;padding:4px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);scrollbar-gutter:stable}
.ci-copy-row{display:flex;align-items:center;gap:8px;min-width:0;padding:7px 8px;border-radius:7px;cursor:pointer}
.ci-copy-row:hover{background:var(--dsw-alias-interactive-bg-hover)}
.ci-copy-row-disabled{cursor:default;opacity:.62}
.ci-copy-row-disabled:hover{background:transparent}
.ci-copy-row input{flex:none;margin:0;accent-color:var(--dsw-alias-brand-primary)}
.ci-copy-main{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1 1 auto}
.ci-copy-name{font-size:13px;line-height:18px;font-weight:500;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ci-copy-path{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ci-copy-reason{flex:none;max-width:46%;font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);text-align:right;overflow-wrap:anywhere}
.ci-dialog .ci-icon-btn{display:inline-flex;align-items:center;justify-content:center;flex:none;width:28px;height:28px;padding:0;border-radius:var(--dsw-radius-sm,6px);font-size:20px;line-height:1;color:var(--dsw-alias-label-secondary)}
.ci-dialog .ci-icon-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}
.ci-dialog .ci-btn{box-sizing:border-box;height:32px;padding:0 12px;border:0;border-radius:var(--dsw-radius-md,8px);background:transparent;box-shadow:inset 0 0 0 .5px var(--dsw-alias-border-l3);font-size:14px;line-height:22px;color:var(--dsw-alias-label-primary)}
.ci-dialog .ci-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}
.ci-dialog .ci-btn-primary{background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary));color:var(--dsw-alias-label-primary-foreground,var(--dsw-alias-bg-base));box-shadow:none}
.ci-dialog .ci-btn-primary:hover{background:var(--dsw-alias-button-primary-hover,var(--dsw-alias-brand-primary))}
.ci-dialog .ci-btn-small{height:28px;padding:0 10px;border-radius:var(--dsw-radius-sm,6px);font-size:12px}
.ci-dialog .ci-btn-danger{color:var(--dsw-alias-state-error-primary);box-shadow:inset 0 0 0 .5px var(--dsw-alias-state-error-primary)}
.ci-agent-editor{display:flex;flex-direction:column;flex:1 1 auto;min-height:0}
.ci-agent-meta{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin:0 0 8px}
.ci-agent-path{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);margin:0 0 8px;overflow-wrap:anywhere;word-break:break-word}
.ci-agent-meta .ci-agent-path{flex:1 1 auto;min-width:0;margin:0}
.ci-skill-origin{display:flex;align-items:center;flex-wrap:wrap;gap:6px;min-width:0;flex:1 1 auto}
.ci-skill-origin .ci-agent-path{flex:1 1 auto}
.ci-skill-origin .ci-badge{flex:none;background:var(--dsw-alias-bg-layer-1);border:.5px solid var(--dsw-alias-border-l2);font-size:11px;padding:1px 7px}
.ci-skill-empty{flex:1 1 auto;display:flex;align-items:center;justify-content:center;margin:0}
.ci-agent-wrap-toggle{display:inline-flex;align-items:center;gap:5px;flex:none;font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);cursor:pointer;user-select:none}
.ci-agent-wrap-toggle input{margin:0;accent-color:var(--dsw-alias-brand-primary)}
.ci-agent-loading{flex:1 1 auto;display:flex;align-items:center;justify-content:center;margin:0;font-size:13px;color:var(--dsw-alias-label-secondary)}
.ci-agent-content{flex:1 1 auto;width:100%;min-height:160px;box-sizing:border-box;resize:none;overflow:auto;white-space:pre;font-family:var(--dsw-font-mono,ui-monospace,SFMono-Regular,Consolas,monospace);font-size:12px;line-height:1.55}
.ci-agent-content.ci-agent-wrap{white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word}
.ci-agent-readonly{padding:5px 8px;margin:0;border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);overflow:auto}
.ci-agent-readonly:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.ci-agent-actions{display:flex;align-items:center;gap:8px;margin-top:12px;flex-shrink:0}
.ci-agent-actions-spacer{flex:1 1 auto}
.ci-summary{display:grid;grid-template-columns:auto 1fr;gap:8px 14px;margin:0;font-size:13px}
.ci-summary-row{display:contents}.ci-summary dt{color:var(--dsw-alias-label-secondary)}.ci-summary dd{margin:0;overflow-wrap:anywhere}
.ci-tabs{display:flex;gap:4px;min-width:0;border-bottom:.5px solid var(--dsw-alias-border-l2);margin-bottom:8px}
.ci-tab{font:inherit;background:transparent;color:var(--dsw-alias-label-secondary);border:0;border-bottom:2px solid transparent;padding:4px 10px;cursor:pointer;margin-bottom:-1px}
.ci-tab-active{color:var(--dsw-alias-label-primary);border-bottom-color:var(--dsw-alias-brand-primary)}
.ci-form-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px 12px}
.ci-field{display:flex;flex-direction:column;gap:3px;min-width:0}.ci-field-full{grid-column:1/-1}
.ci-label{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.ci-input{font:inherit;font-size:14px;line-height:22px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md,8px);padding:0 8px;width:100%;height:32px;box-sizing:border-box;min-width:0}
.ci-input:focus-visible{outline:none;border-color:var(--dsw-alias-state-business-primary,var(--dsw-alias-brand-primary))}
.ci-input-invalid{border-color:var(--dsw-alias-state-error-primary)}
.ci-input:disabled{opacity:.55}.ci-textarea{height:auto;min-height:56px;padding:5px 8px;line-height:1.45;resize:vertical}
.ci-json{font-family:var(--dsw-font-mono,ui-monospace,SFMono-Regular,Consolas,monospace);font-size:12px;line-height:1.5;min-height:200px;white-space:pre}
.ci-dialog-fixed .ci-json-field .ci-json{flex:1 1 auto;min-height:160px;height:auto}
.ci-check{flex-direction:row;align-items:center;gap:6px;align-self:end;min-height:32px}.ci-check input{accent-color:var(--dsw-alias-brand-primary)}
.ci-kv-list{display:flex;flex-direction:column;gap:4px}.ci-field>.ci-kv-list+.ci-btn-small{align-self:flex-start}.ci-kv-row{display:grid;grid-template-columns:1fr 1fr auto;gap:6px}
.ci-hint{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);margin:0}
@media (max-width:720px){.ci-page{padding:16px}.ci-card-grid{grid-template-columns:1fr}.ci-form-grid{grid-template-columns:1fr}.ci-kv-row{grid-template-columns:1fr}.ci-header{flex-direction:column}.ci-card-head{flex-direction:column}}
`

    function LoadingState({ t, error, onRetry, data }) {
      if (error && !data) return h('div', { className: 'ci-card' }, h('p', { className: 'ci-error', role: 'alert' }, `${t.error}：${error}`), h('button', { type: 'button', className: 'ci-btn', onClick: onRetry }, t.retry))
      if (!data) return h('p', { className: 'ci-empty', role: 'status' }, t.loading)
      return null
    }

    function PageHeader({ title, t, onRefresh }) {
      return h('header', { className: 'ci-header' },
        h('div', null, h('h1', null, title)),
        h('div', { className: 'ci-toolbar' }, h('button', { type: 'button', className: 'ci-btn', onClick: onRefresh }, t.refresh)))
    }

    function CollectionErrors({ errors }) {
      if (!Array.isArray(errors) || errors.length === 0) return null
      return h(React.Fragment, null, errors.map((message, index) =>
        h('p', { key: index, className: 'ci-warning', role: 'alert' }, String(message))))
    }

    function GlobalPage({ ctx }) {
      const lang = useLocale(ctx)
      const t = STR[lang]
      const { data, error, refresh } = useSnapshot('/global')
      const toggleSkill = (item, enabled) => api('/skills/global', {
        method: 'POST',
        body: { name: item.name, enabled },
      })
      const toggleTool = (item, enabled) => api('/tools/global', { method: 'POST', body: { name: item.name, enabled } })
      return h('div', { className: 'ci-page' },
        h('style', null, CSS),
        h('div', { className: 'ci-inner' },
          h(PageHeader, { title: t.globalTitle, t, onRefresh: () => refresh() }),
          error && data ? h('p', { className: 'ci-error', role: 'alert' }, `${t.error}：${error}`) : null,
          h(CollectionErrors, { errors: data?.errors }),
          h(LoadingState, { t, error, onRetry: () => refresh(), data }),
          data ? h(InventoryTabs, {
            snapshot: data,
            t,
            onToggleSkill: toggleSkill,
            onToggleTool: toggleTool,
            onRefresh: () => refresh(true),
            agentsBasePath: '/agents',
            renderGlobalMcp: ({ items, query }) => h(McpManagerCard, {
              scope: 'global', data: data.globalMcp, t, refresh, inventory: items, query,
            }),
          }) : null))
    }

    function SessionPage({ ctx, sessionId }) {
      const lang = useLocale(ctx)
      const t = STR[lang]
      const { data, error, refresh } = useSnapshot(`/session/${encodeURIComponent(sessionId)}`)
      const toggleSkill = (item, enabled) => item.toggleScope === 'project'
        ? api(`/session/${encodeURIComponent(sessionId)}/skills/project`, {
          method: 'POST',
          body: { name: item.name, enabled },
        })
        : api('/skills/global', { method: 'POST', body: { name: item.name, enabled } })
      const toggleTool = (item, enabled) => api('/tools/global', { method: 'POST', body: { name: item.name, enabled } })
      return h('div', { className: 'ci-page' },
        h('style', null, CSS),
        h('div', { className: 'ci-inner' },
        h(PageHeader, { title: t.sessionTitle, t, onRefresh: () => refresh() }),
          error && data ? h('p', { className: 'ci-error', role: 'alert' }, `${t.error}：${error}`) : null,
          h(LoadingState, { t, error, onRetry: () => refresh(), data }),
          data ? h(React.Fragment, null,
            h('p', { className: 'ci-note' }, `${t.cwd}：${data.cwd}`),
            data.agentLive === false ? h('p', { className: 'ci-warning' }, t.noAgent) : null,
            data.skillSettingsError ? h('p', { className: 'ci-warning', role: 'alert' }, `${t.skillSettingsError}：${data.skillSettingsError}`) : null,
            h(CollectionErrors, { errors: data.errors }),
            h(InventoryTabs, {
              snapshot: data,
              t,
              onToggleSkill: toggleSkill,
              onToggleTool: toggleTool,
              onRefresh: () => refresh(true),
              agentsBasePath: `/session/${encodeURIComponent(sessionId)}/agents`,
              renderGlobalMcp: ({ items, query }) => h(McpManagerCard, {
                scope: 'global', sessionId, data: data.globalMcp, t, refresh, inventory: items, query,
              }),
              renderProject: ({ items, query, cwd }) => h(McpManagerCard, {
                scope: 'project', sessionId, cwd, data: data.projectMcp, t, refresh, inventory: items, query,
              }),
            })) : null))
    }

    function SidebarIcon({ size = 20 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true, style: { display: 'block' },
      },
      h('path', { d: 'M3.8 6.5l1.7 1.7 3.2-3.5' }),
      h('path', { d: 'M11.5 6.5h8.7' }),
      h('path', { d: 'M3.8 12.5l1.7 1.7 3.2-3.5' }),
      h('path', { d: 'M11.5 12.5h8.7' }),
      h('path', { d: 'M3.8 18.5l1.7 1.7 3.2-3.5' }),
      h('path', { d: 'M11.5 18.5h8.7' }))
    }

    const plugin = {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const label = () => {
          let active = 'en'
          try { active = ctx.locale.getSnapshot()?.active } catch {}
          return String(active || '').toLowerCase().startsWith('zh') ? ENTRY_LABEL.zh : ENTRY_LABEL.en
        }
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: PLUGIN_ID, order: 5, label,
        }, SidebarIcon))
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main', key: PLUGIN_ID,
        }, props => h(GlobalPage, { ctx })))
        ctx.slots.inject('conversation.view', () => ctx.slots.register({
          name: 'conversation.view', id: PLUGIN_ID, order: 20, label,
          inject: sessionId => ({ sessionId }),
        }, props => h(SessionPage, { ctx, sessionId: props.sessionId })))
      },
    }
    return plugin
  },
})
