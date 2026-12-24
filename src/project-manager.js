import { createHash } from 'node:crypto'
import { existsSync, watch as fsWatch } from 'node:fs'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import {
  ProjectMcpConnection,
} from './mcp-connection.js'
import {
  deleteProjectServer,
  projectMcpPath,
  publicConfigSummary,
  putProjectServer,
  readProjectFile,
  readRawEntryForEdit,
  setProjectServerEnabled,
  validateServerEntry,
} from './project-file.js'
import {
  SERVER_NAME_PATTERN,
  errorMessage,
  isInside,
  normalizeForCompare,
  projectRootFor,
} from './util.js'

export function publicToolName(serverName, rawName) {
  const joined = `mcp__${serverName}__${rawName}`
  const normalized = joined.replace(/[^A-Za-z0-9_-]/g, '_')
  if (normalized === joined && normalized.length <= 64) return normalized
  const hash = createHash('sha256').update(`${serverName}\0${rawName}`).digest('hex').slice(0, 12)
  return `${normalized.slice(0, 64 - 12 - 1)}_${hash}`
}

function statusError(status, code, message) {
  const error = new Error(message)
  error.status = status
  error.code = code
  return error
}

function copyFailure(message, status = 400, code = 'COPY_FAILED') {
  return statusError(status, code, message)
}

function approvalConflict(message = '项目 MCP 配置已变化，请重新查看并确认授权。') {
  return statusError(409, 'REVISION_CONFLICT', message)
}

function renderMcpResult(value) {
  const result = value && typeof value === 'object' ? value : {}
  const blocks = Array.isArray(result.content) ? result.content : []
  const lines = blocks.map(block => {
    if (block && block.type === 'text' && typeof block.text === 'string') return block.text
    return JSON.stringify(block)
  })
  if (!lines.length) lines.push(JSON.stringify(result))
  const text = lines.join('\n')
  return [{ type: 'text', text: result.isError ? `MCP error: ${text}` : text }]
}

function toolDefinitionFor(aliasName, tool, connection) {
  return {
    name: aliasName,
    description: typeof tool.description === 'string' ? tool.description : '',
    parameters: tool.inputSchema && typeof tool.inputSchema === 'object'
      ? tool.inputSchema
      : { type: 'object', properties: {} },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, value) => renderMcpResult(value),
    },
    async execute(args, exec) {
      const result = await connection.callTool(tool.name, args, exec?.signal)
      return JSON.parse(JSON.stringify(result ?? {}))
    },
  }
}

function loaderDefinitionFor(serverName, aliasName, connection, addLoaded) {
  return {
    name: aliasName,
    description: `Add tools from MCP server ${serverName} to this Agent's tool list. The system prompt lists the available tool names.`,
    parameters: {
      type: 'object',
      properties: {
        tools: {
          type: 'array',
          items: { type: 'string' },
          description: 'Tool names exactly as listed for this MCP server.',
        },
      },
      required: ['tools'],
      additionalProperties: false,
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: String(value) }],
    },
    async execute(args) {
      const requested = args && Array.isArray(args.tools) ? args.tools : []
      if (!requested.length) throw new Error(`${aliasName} requires at least one tool name`)
      const offered = new Set(connection.tools.map(tool => tool.name).filter(name => name !== 'load_tools'))
      const unknown = requested.filter(name => !offered.has(name))
      if (unknown.length) throw new Error(`MCP server ${serverName} does not offer ${unknown.map(name => `"${name}"`).join(', ')}`)
      await addLoaded(requested)
      return `Loaded: ${[...new Set(requested)].join(', ')}.`
    },
  }
}

export class ProjectMcpManager {
  constructor(ctx, { trustStore, notify }) {
    this.ctx = ctx
    this.trustStore = trustStore
    this.notify = notify
    this.projects = new Map()
    this.agents = new Map()
    this.disposed = false
    this.refreshTimer = undefined
    this.agentTimer = undefined
    this.watchers = []
    this.events = []
  }

  attach() {
    const onAgent = ({ agent }) => {
      if (this.disposed) return
      void this.syncAgents().catch(error => this.ctx.logger?.warn?.(`能力清单：同步会话失败：${errorMessage(error)}`))
      if (agent) this.ensureProjectForAgent(agent)
    }
    const offCreated = this.ctx.on('agent/created', onAgent)
    const offDisposed = this.ctx.on('agent/disposed', ({ agent }) => {
      void this.removeAgent(agent)
    })
    const offTools = this.ctx.on('tools/change', () => this.scheduleAgents())
    this.events.push(offCreated, offDisposed, offTools)
  }

  scheduleNotify() {
    clearTimeout(this.refreshTimer)
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = undefined
      try {
        this.notify?.()
      } catch {
        // UI refresh is best-effort; state changes are already live.
      }
    }, 20)
    this.refreshTimer.unref?.()
  }

  scheduleAgents() {
    clearTimeout(this.agentTimer)
    this.agentTimer = setTimeout(() => {
      this.agentTimer = undefined
      void this.syncAgents().catch(() => {})
    }, 20)
    this.agentTimer.unref?.()
  }

  liveAgents() {
    try {
      return this.ctx.get('agents')?.list?.() ?? []
    } catch {
      return []
    }
  }

  agentCwd(agent) {
    try {
      return this.ctx.get('workingDirectory')?.get(agent.session) ?? agent.session?.header?.cwd ?? process.cwd()
    } catch {
      return agent.session?.header?.cwd ?? process.cwd()
    }
  }

  projectForCwd(cwd) {
    return projectRootFor(cwd)
  }

  ensureProjectForAgent(agent) {
    const root = this.projectForCwd(this.agentCwd(agent))
    const project = this.ensureProject(root)
    const hasLiveState = [...this.agents.keys()].some(key =>
      normalizeForCompare(this.projectForCwd(this.agentCwd(key))) === normalizeForCompare(root))
    if (!hasLiveState && !project.refreshPromise) {
      void this.refreshProject(root, { arm: true }).catch(() => {})
    }
    return project
  }

  ensureProject(root) {
    const key = normalizeForCompare(root)
    let project = this.projects.get(key)
    if (project) return project
    project = {
      root,
      file: { filePath: projectMcpPath(root), exists: false, revision: '', entries: [], fileError: null },
      connections: new Map(),
      refreshPromise: undefined,
      refreshQueued: false,
      watchers: [],
    }
    this.projects.set(key, project)
    this.armWatchers(project)
    void this.refreshProject(root).catch(() => {})
    return project
  }

  armWatchers(project) {
    for (const watcher of project.watchers) {
      try { watcher.close() } catch {}
    }
    project.watchers = []
    if (this.disposed) return
    const targets = new Set([project.root])
    const dsh = path.join(project.root, '.dsh')
    if (existsSync(dsh)) targets.add(dsh)
    for (const dir of targets) {
      try {
        const watcher = fsWatch(dir, { persistent: false }, (_event, filename) => {
          const name = filename ? String(filename) : ''
          if (dir === project.root && name && name !== '.dsh') return
          if (dir === dsh && name && name !== 'mcp.json' && name !== 'mcp.json.tmp') return
          this.scheduleProjectRefresh(project.root)
        })
        watcher.on('error', () => {})
        watcher.unref?.()
        project.watchers.push(watcher)
        this.watchers.push(watcher)
      } catch {
        // Missing roots before first write are re-armed after a write or reload.
      }
    }
  }

  scheduleProjectRefresh(root) {
    const key = normalizeForCompare(root)
    const project = this.projects.get(key)
    if (!project) return
    clearTimeout(project.timer)
    project.timer = setTimeout(() => {
      project.timer = undefined
      void this.refreshProject(root, { arm: true }).catch(() => {})
    }, 100)
    project.timer.unref?.()
  }

  async refreshProject(root, { arm = false } = {}) {
    const key = normalizeForCompare(root)
    const project = this.projects.get(key) ?? this.ensureProject(root)
    if (project.refreshPromise) {
      project.refreshQueued = true
      return project.refreshPromise
    }
    const run = async () => {
      try {
        project.file = await readProjectFile(root, this.ctx)
        await this.reconcile(project)
      } finally {
        if (arm) this.armWatchers(project)
      }
    }
    project.refreshPromise = run().finally(async () => {
      project.refreshPromise = undefined
      if (project.refreshQueued) {
        project.refreshQueued = false
        await this.refreshProject(root, { arm: true }).catch(() => {})
      }
    })
    return project.refreshPromise
  }

  async reconcile(project) {
    if (this.disposed) return
    const wanted = new Map()
    const hasLiveAgent = this.liveAgents().some(agent =>
      normalizeForCompare(this.projectForCwd(this.agentCwd(agent))) === normalizeForCompare(project.root))
    if (!project.file.fileError && hasLiveAgent) {
      for (const entry of project.file.entries) {
        if (!entry.ok || !entry.enabled) continue
        const approved = await this.trustStore.isApproved(project.root, entry.name, entry.fingerprint)
        if (approved) wanted.set(entry.name, entry)
      }
    }
    for (const [name, record] of project.connections) {
      const entry = wanted.get(name)
      if (!entry || record.fingerprint !== entry.fingerprint) {
        project.connections.delete(name)
        await record.connection.dispose().catch(() => {})
      }
    }
    for (const [name, entry] of wanted) {
      if (project.connections.has(name)) continue
      const connection = new ProjectMcpConnection({
        // Project-relative commands and arguments resolve against the project, not the Host's cwd.
        config: entry.config.transport === 'stdio' && !entry.config.cwd
          ? { ...entry.config, cwd: project.root }
          : entry.config,
        onChange: () => {
          this.scheduleAgents()
          this.scheduleNotify()
        },
        resolveCredential: async ref => {
          try {
            return (await this.ctx.get('credentials')?.resolve?.(ref))?.value
          } catch {
            return undefined
          }
        },
      })
      project.connections.set(name, { fingerprint: entry.fingerprint, connection })
      void connection.start()
    }
    await this.syncAgents()
    this.scheduleNotify()
  }

  statusForEntry(project, entry) {
    if (project.file.fileError) return { code: 'file-error' }
    if (!entry.ok) return { code: 'invalid' }
    if (!entry.enabled) return { code: 'disabled' }
    if (!entry.authorized) return { code: 'pending-auth' }
    const record = project.connections.get(entry.name)
    if (!record || record.fingerprint !== entry.fingerprint) return { code: 'waiting-session' }
    const status = record.connection.status
    switch (status.state) {
      case 'connected':
      case 'connecting':
      case 'disconnected':
      case 'failed':
        return { code: status.state === 'disconnected' ? 'disconnected' : status.state }
      case 'waiting-credentials':
      case 'waiting-authorization':
        return { code: 'failed' }
      default:
        return { code: 'failed' }
    }
  }

  async snapshot(root) {
    const key = normalizeForCompare(root)
    await this.refreshProject(root)
    const project = this.projects.get(key)
    const servers = []
    for (const entry of project.file.entries) {
      const authorized = entry.ok ? await this.trustStore.isApproved(root, entry.name, entry.fingerprint) : false
      const withAuth = { ...entry, authorized }
      const status = this.statusForEntry(project, withAuth)
      const record = project.connections.get(entry.name)
      const tools = record?.connection.tools?.map(tool => ({
        name: tool.name,
        description: typeof tool.description === 'string' ? tool.description : '',
        // A discovered tool is exposed only while the project connection is connected.
        status: status.code === 'connected' ? 'visible' : 'unavailable',
      })) ?? []
      servers.push({
        name: entry.name,
        enabled: entry.enabled,
        valid: entry.ok === true,
        authorized,
        fingerprint: entry.fingerprint,
        status,
        error: entry.error,
        toolLoading: entry.config?.toolLoading === 'on-demand' ? 'on-demand' : 'eager',
        tools,
        source: '.dsh/mcp.json',
      })
    }
    return {
      projectRoot: root,
      filePath: project.file.filePath,
      revision: project.file.revision,
      fileError: project.file.fileError,
      servers,
    }
  }

  async approve(root, name, expectedRevision, expectedFingerprint) {
    if (typeof expectedRevision !== 'string' || !expectedRevision
      || typeof expectedFingerprint !== 'string' || !expectedFingerprint) {
      throw approvalConflict('授权前需要重新确认配置版本。')
    }
    await this.refreshProject(root)
    const project = this.projects.get(normalizeForCompare(root))
    if (project.file.fileError) throw approvalConflict('项目 MCP 配置已变化或无效，请重新查看后再确认授权。')
    if (project.file.revision !== expectedRevision) throw approvalConflict()
    const entry = project.file.entries.find(e => e.name === name)
    if (!entry) throw statusError(404, 'NOT_FOUND', '该 server 已不存在。')
    if (!entry.ok) throw statusError(400, 'INVALID_CONFIG', entry.error || '配置无效。')
    if (entry.fingerprint !== expectedFingerprint) throw approvalConflict()
    await this.trustStore.approve(root, name, entry.fingerprint)
    await this.refreshProject(root)
    return this.snapshot(root)
  }

  async revoke(root, name) {
    await this.trustStore.revoke(root, name)
    const project = this.projects.get(normalizeForCompare(root))
    if (project) {
      const record = project.connections.get(name)
      if (record) {
        project.connections.delete(name)
        await record.connection.dispose().catch(() => {})
      }
    }
    await this.refreshProject(root)
    await this.syncAgents()
    return this.snapshot(root)
  }

  async putServer(root, name, entry, expectedRevision) {
    const validation = validateServerEntry(this.ctx, name, entry)
    if (!validation.ok) throw new Error(validation.error)
    const result = await putProjectServer(root, this.ctx, name, entry, expectedRevision)
    // A UI write is an explicit approval of the exact configuration it saved.
    await this.trustStore.approve(root, name, result.fingerprint)
    await this.refreshProject(root, { arm: true })
    this.scheduleAgents()
    return { snapshot: await this.snapshot(root), fingerprint: result.fingerprint }
  }

  async setServerEnabled(root, name, enabled, expectedRevision) {
    const result = await setProjectServerEnabled(root, this.ctx, name, enabled, expectedRevision)
    await this.refreshProject(root, { arm: true })
    this.scheduleAgents()
    return { snapshot: await this.snapshot(root), revision: result.revision, enabled: result.enabled }
  }

  async deleteServer(root, name, expectedRevision) {
    const result = await deleteProjectServer(root, name, expectedRevision)
    const project = this.projects.get(normalizeForCompare(root))
    const record = project?.connections.get(name)
    if (record) {
      project.connections.delete(name)
      await record.connection.dispose().catch(() => {})
    }
    await this.trustStore.removeServer(root, name)
    await this.refreshProject(root, { arm: true })
    this.scheduleAgents()
    return { snapshot: await this.snapshot(root), revision: result.revision }
  }

  async rawEntryForEdit(root, name) {
    const { entry, revision } = await readRawEntryForEdit(root, name)
    const validation = validateServerEntry(this.ctx, name, entry)
    return { entry, revision, summary: publicConfigSummary(entry), error: validation.ok ? '' : validation.error }
  }

  otherProjects(root) {
    const currentKey = normalizeForCompare(root)
    const roots = new Map()
    const registry = (() => {
      try { return this.ctx.get('workspaceRegistry')?.list?.() ?? [] } catch { return [] }
    })()
    for (const workspace of registry) {
      if (typeof workspace?.path !== 'string' || !workspace.path || !existsSync(workspace.path)) continue
      let root
      try { root = projectRootFor(workspace.path) } catch { continue }
      const key = normalizeForCompare(root)
      if (key === currentKey || roots.has(key) || !existsSync(root)) continue
      roots.set(key, { root, title: String(workspace.title || path.basename(root)) })
    }
    for (const agent of this.liveAgents()) {
      const root = this.projectForCwd(this.agentCwd(agent))
      const key = normalizeForCompare(root)
      if (key === currentKey || roots.has(key) || !existsSync(root)) continue
      roots.set(key, { root, title: path.basename(root) })
    }
    for (const project of this.projects.values()) {
      const key = normalizeForCompare(project.root)
      if (key === currentKey || roots.has(key) || !existsSync(project.root)) continue
      roots.set(key, { root: project.root, title: path.basename(project.root) })
    }
    return roots
  }

  async copySources(root) {
    const targetFile = await readProjectFile(root, this.ctx)
    const targetNames = new Set(targetFile.entries.map(entry => entry.name))
    const sources = []
    for (const { root: sourceRoot, title } of this.otherProjects(root).values()) {
      const sourceFile = await readProjectFile(sourceRoot, this.ctx)
      if (sourceFile.fileError) continue
      for (const entry of sourceFile.entries) {
        const conflict = targetNames.has(entry.name)
        const invalid = !entry.ok
        sources.push({
          root: sourceRoot,
          title,
          path: sourceRoot,
          name: entry.name,
          canCopy: !conflict && !invalid,
          conflict,
          invalid,
        })
      }
    }
    return { projectRoot: root, sources }
  }

  async copyServerFrom(root, sourceRoot, name) {
    if (typeof sourceRoot !== 'string' || typeof name !== 'string' || !SERVER_NAME_PATTERN.test(name)) {
      throw copyFailure('来源参数无效。')
    }
    const available = await this.copySources(root)
    const info = available.sources.find(source =>
      normalizeForCompare(source.root) === normalizeForCompare(sourceRoot) && source.name === name)
    if (!info) throw copyFailure('来源项目不可用或与当前项目相同。')
    if (info.conflict) throw copyFailure(`当前项目已存在同名 server：${name}。`, 409, 'COPY_CONFLICT')
    if (info.invalid) throw copyFailure('来源 MCP 配置无效，无法复制。')
    const sourceFile = await readProjectFile(info.root, this.ctx)
    const sourceEntry = sourceFile.entries.find(entry => entry.name === name)
    if (!sourceEntry) throw copyFailure('源项目 MCP server 不存在。', 404, 'NOT_FOUND')
    if (!sourceEntry.ok) throw copyFailure('源项目中的 MCP 配置无效，无法复制。')
    const current = await readProjectFile(root, this.ctx)
    if (current.fileError) throw copyFailure(`当前项目配置无效：${current.fileError}`)
    if (current.entries.some(item => item.name === name)) {
      throw copyFailure(`当前项目已存在同名 server：${name}。`, 409, 'COPY_CONFLICT')
    }
    const entry = structuredClone(sourceEntry.raw)
    delete entry.name
    const result = await putProjectServer(root, this.ctx, name, entry, current.revision)
    await this.trustStore.approve(root, name, result.fingerprint)
    this.ensureProject(root)
    await this.refreshProject(root, { arm: true })
    this.scheduleAgents()
    return { name, source: { root: info.root, title: info.title }, fingerprint: result.fingerprint }
  }

  projectState(root) {
    const project = this.projects.get(normalizeForCompare(root))
    if (!project) return undefined
    return project
  }

  connectionFor(root, name) {
    return this.projectState(root)?.connections.get(name)?.connection
  }

  async approveSummary(root, name) {
    await this.refreshProject(root)
    const project = this.projects.get(normalizeForCompare(root))
    if (project.file.fileError) throw statusError(400, 'INVALID_CONFIG', project.file.fileError)
    const entry = project.file.entries.find(e => e.name === name)
    if (!entry) throw statusError(404, 'NOT_FOUND', '该 server 不存在。')
    if (!entry.ok) throw statusError(400, 'INVALID_CONFIG', entry.error || '配置无效。')
    const summary = publicConfigSummary(entry.raw)
    if (summary.transport === 'stdio' && !summary.cwd) summary.cwd = project.root
    return { name, summary, revision: project.file.revision, fingerprint: entry.fingerprint }
  }

  workspaceForAgent(agent) {
    const cwd = this.agentCwd(agent)
    return { cwd, root: this.projectForCwd(cwd) }
  }

  async syncAgents() {
    if (this.disposed) return
    const live = this.liveAgents()
    const liveSet = new Set(live)
    for (const agent of [...this.agents.keys()]) {
      if (!liveSet.has(agent)) await this.removeAgent(agent)
    }
    for (const agent of live) {
      const { root } = this.workspaceForAgent(agent)
      const project = this.projects.get(normalizeForCompare(root)) ?? this.ensureProject(root)
      await this.syncAgent(agent, project)
    }
  }

  async syncAgent(agent, project) {
    let state = this.agents.get(agent)
    if (!state) {
      state = {
        root: project.root,
        restriction: undefined, denyKey: '', tools: new Map(), instructions: undefined, loaded: new Map(),
      }
      this.agents.set(agent, state)
    }
    const hostTools = (() => {
      try { return this.ctx.get('tools')?.getAll?.() ?? [] } catch { return [] }
    })()
    const projectNames = new Set(project.file.entries.map(entry => entry.name))
    const deny = [...new Set(hostTools
      .map(tool => tool.name)
      .filter(name => project.file.fileError
        ? name.startsWith('mcp__')
        : [...projectNames].some(server => name.startsWith(`mcp__${server}__`))))].sort()
    const denyKey = JSON.stringify(deny)
    if (state.denyKey !== denyKey) {
      try { state.restriction?.() } catch {}
      state.restriction = undefined
      state.denyKey = denyKey
      if (deny.length) {
        try { state.restriction = agent.ctx.tools.restrict({ deny }) } catch {}
      }
    }
    const desired = new Map()
    if (!project.file.fileError) {
      for (const entry of project.file.entries) {
        if (!entry.ok || !entry.enabled) continue
        const record = project.connections.get(entry.name)
        if (!record || record.connection.status.state !== 'connected') continue
        const offered = record.connection.tools.filter(tool => tool.name !== 'load_tools')
        if (entry.config.toolLoading === 'on-demand') {
          let loads = state.loaded.get(entry.name)
          if (!loads || loads.connection !== record.connection) {
            loads = { connection: record.connection, names: new Set() }
            state.loaded.set(entry.name, loads)
          }
          const offeredNames = new Set(offered.map(tool => tool.name))
          for (const name of [...loads.names]) if (!offeredNames.has(name)) loads.names.delete(name)
          if (offered.length) {
            const loaderAlias = publicToolName(entry.name, 'load_tools')
            desired.set(`loader:${entry.name}`, {
              kind: 'loader', alias: loaderAlias, serverName: entry.name, connection: record.connection,
              tool: { name: 'load_tools' },
            })
          }
          for (const tool of offered) {
            if (!loads.names.has(tool.name)) continue
            const alias = publicToolName(entry.name, tool.name)
            desired.set(alias, { kind: 'tool', alias, serverName: entry.name, tool, connection: record.connection })
          }
          continue
        }
        for (const tool of offered) {
          const alias = publicToolName(entry.name, tool.name)
          desired.set(alias, { kind: 'tool', alias, serverName: entry.name, tool, connection: record.connection })
        }
      }
    }
    for (const [key, current] of state.tools) {
      const next = desired.get(key)
      if (next && next.connection === current.connection && next.tool.name === current.tool.name
        && next.kind === current.kind && next.alias === current.alias) continue
      try { current.dispose() } catch {}
      state.tools.delete(key)
    }
    for (const [key, item] of desired) {
      if (state.tools.has(key)) continue
      try {
        let definition
        if (item.kind === 'loader') {
          definition = loaderDefinitionFor(item.serverName, item.alias, item.connection, async rawNames => {
            let loads = state.loaded.get(item.serverName)
            if (!loads || loads.connection !== item.connection) {
              loads = { connection: item.connection, names: new Set() }
              state.loaded.set(item.serverName, loads)
            }
            for (const name of rawNames) loads.names.add(name)
            await this.syncAgent(agent, project)
          })
        } else {
          definition = toolDefinitionFor(item.alias, item.tool, item.connection)
        }
        const dispose = agent.ctx.tools.register(definition)
        state.tools.set(key, {
          dispose, connection: item.connection, tool: item.tool, kind: item.kind,
          alias: item.alias, serverName: item.serverName,
        })
      } catch (error) {
        this.ctx.logger?.warn?.(`能力清单：注册项目工具 ${item.alias} 失败：${errorMessage(error)}`)
      }
    }
    // Project instructions are installed only on matching agents' own prompt scope.
    let instructionText = ''
    for (const entry of project.file.entries) {
      if (!entry.ok || !entry.enabled) continue
      const record = project.connections.get(entry.name)
      if (!record || record.connection.status.state !== 'connected') continue
      if (record.connection.instructions) {
        instructionText += `### MCP server: ${entry.name}\n\n${record.connection.instructions}\n\n`
      }
      if (entry.config.toolLoading === 'on-demand') {
        const offered = record.connection.tools.filter(tool => tool.name !== 'load_tools')
        if (offered.length) {
          const loaderAlias = publicToolName(entry.name, 'load_tools')
          const catalog = [...offered].sort((a, b) => a.name.localeCompare(b.name)).map(tool => {
            const first = String(tool.description || '').trim().split('\n', 1)[0].replace(/\s+/g, ' ')
            return first ? `- ${tool.name}: ${first}` : `- ${tool.name}`
          }).join('\n')
          instructionText += `### On-demand tools from MCP server ${entry.name}\nThese tools are not in your tool list. Before calling one, load it with ${loaderAlias}.\n\n${catalog}\n\n`
        }
      }
    }
    instructionText = instructionText.trimEnd()
    try { state.instructions?.() } catch {}
    state.instructions = undefined
    if (instructionText) {
      try {
        const prompt = agent.ctx.systemPrompt
        state.instructions = prompt.section({
          name: 'mcp:project',
          order: prompt.getSectionOrder('MCP_SERVERS'),
          interpolate: false,
          text: () => instructionText,
        })
      } catch {}
    }
  }

  async removeAgent(agent) {
    const state = this.agents.get(agent)
    if (!state) return
    this.agents.delete(agent)
    for (const current of state.tools.values()) {
      try { current.dispose() } catch {}
    }
    try { state.restriction?.() } catch {}
    try { state.instructions?.() } catch {}
    const project = this.projectState(state.root)
    const stillLive = [...this.agents.values()].some(other =>
      normalizeForCompare(other.root) === normalizeForCompare(state.root))
    if (project && !stillLive) {
      for (const record of project.connections.values()) {
        await record.connection.dispose().catch(() => {})
      }
      project.connections.clear()
    }
  }

  agentsForProject(root) {
    const norm = normalizeForCompare(root)
    return this.liveAgents().filter(agent => normalizeForCompare(this.projectForCwd(this.agentCwd(agent))) === norm)
  }

  async dispose() {
    this.disposed = true
    clearTimeout(this.refreshTimer)
    clearTimeout(this.agentTimer)
    for (const off of this.events) {
      try { off?.() } catch {}
    }
    this.events = []
    for (const project of this.projects.values()) {
      clearTimeout(project.timer)
      for (const watcher of project.watchers) {
        try { watcher.close() } catch {}
      }
    }
    this.watchers = []
    for (const agent of [...this.agents.keys()]) await this.removeAgent(agent)
    for (const project of this.projects.values()) {
      for (const record of project.connections.values()) {
        await record.connection.dispose().catch(() => {})
      }
      project.connections.clear()
    }
  }
}
