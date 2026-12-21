import { existsSync, promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { agentCandidatePaths, disabledAgentPath, globalAgentsRoots } from './agents.js'
import { BUILTIN_TOOLS } from './builtin-tools.js'
import { publicToolName } from './project-manager.js'
import { skillViewKind } from './skill-content.js'
import {
  errorMessage,
  isInside,
  isRecord,
  normalizeForCompare,
  projectRootFor,
  resolveDisplayedPath,
  sha1,
} from './util.js'

const MCP_PREFIX = 'mcp__'
// Runtime skills registered without a provider only expose the shared "runtime"
// label. Keep a small owner map for skills whose plugin is otherwise unknowable
// through the public registry API.
const RUNTIME_SKILL_OWNERS = {
  'browser-cdp': '@dougen/dsh-cdp',
}
const TOOL_PLUGIN_SOURCES = [
  ['anysearch_', '@anysearch/anysearch-dsh'],
  ['timeline_', '@deepseek-ai/dsh-timeline'],
]

function toolSource(name) {
  if (BUILTIN_TOOLS.has(name)) return 'DSH'
  return TOOL_PLUGIN_SOURCES.find(([prefix]) => name.startsWith(prefix))?.[1] ?? ''
}

function skillDirectorySource(filePath) {
  const raw = String(filePath ?? '')
  const normalized = raw.replace(/\\/g, '/').toLowerCase()
  const index = normalized.lastIndexOf('/skills/')
  if (index !== -1) return raw.slice(0, index + 7)
  return raw.replace(/[\\/][^\\/]+$/, '')
}
function baseName(p) {
  return String(p || '').replace(/\\/g, '/').split('/').filter(Boolean).pop() || String(p || '')
}

function mcpServerFromTool(name) {
  if (!name.startsWith(MCP_PREFIX)) return undefined
  const rest = name.slice(MCP_PREFIX.length)
  const at = rest.indexOf('__')
  return at > 0 ? rest.slice(0, at) : undefined
}

function mcpToolNames(tools, server) {
  return tools.filter(tool => tool.name.startsWith(`${MCP_PREFIX}${server}__`)).map(tool => tool.name).sort()
}

function mapManagedStatus(status) {
  switch (status?.state) {
    case 'connected': return 'connected'
    case 'connecting': return 'connecting'
    case 'disabled': return 'disabled'
    case 'waiting-authorization': return 'pending-auth'
    case 'disconnected': return 'disconnected'
    case 'closed': return 'disconnected'
    case 'failed':
    case 'waiting-credentials':
    default: return 'failed'
  }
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

async function registeredTools(ctx) {
  const service = (() => {
    try { return ctx.get('tools') } catch { return undefined }
  })()
  const found = new Map()
  const add = (list, include = () => true) => {
    for (const tool of list ?? []) {
      if (tool && typeof tool.name === 'string' && include(tool) && !found.has(tool.name)) found.set(tool.name, tool)
    }
  }
  try { add(service?.getAll?.()) } catch {}
  const liveAgents = (() => {
    try { return ctx.get('agents')?.list?.() ?? [] } catch { return [] }
  })()
  for (const agent of liveAgents) {
    // Project MCP tools are registered on the Agent context; they are not host-global tools.
    try { add(service?.getAll?.(agent), tool => !tool.name.startsWith(MCP_PREFIX)) } catch {}
  }
  const presets = (() => {
    try { return ctx.get('agentPresets') } catch { return undefined }
  })()
  if (presets?.list && presets?.acquireScope) {
    let declared = []
    try { declared = await presets.list() } catch {}
    for (const preset of Array.isArray(declared) ? declared : []) {
      if (!preset || typeof preset.id !== 'string') continue
      let lease
      try {
        lease = await presets.acquireScope(preset.id)
        add(service?.getAll?.(lease?.key))
      } catch {
        // A preset without a usable tool root contributes no tools.
      } finally {
        try { await lease?.[Symbol.asyncDispose]?.() } catch {}
      }
    }
  }
  return [...found.values()]
}

function agentTools(ctx, agent) {
  if (!agent) return []
  try {
    return [...(ctx.get('tools')?.getAll?.(agent) ?? [])]
  } catch {
    return []
  }
}

function classifyTools(tools, status = 'registered') {
  const builtin = []
  const plugin = []
  for (const tool of tools) {
    if (tool.name.startsWith(MCP_PREFIX)) continue
    const item = {
      name: tool.name,
      status,
      statusDetail: '',
      sourceKind: BUILTIN_TOOLS.has(tool.name) ? 'builtin' : 'plugin',
      source: toolSource(tool.name),
    }
    if (BUILTIN_TOOLS.has(tool.name)) builtin.push(item)
    else plugin.push(item)
  }
  builtin.sort((a, b) => a.name.localeCompare(b.name))
  plugin.sort((a, b) => a.name.localeCompare(b.name))
  return { builtin, plugin }
}

async function disabledToolNames(skillAccess) {
  try {
    return new Set(await skillAccess?.trustStore?.disabledTools?.() ?? [])
  } catch {
    return new Set()
  }
}

function applyToolSettings(groups, disabled) {
  for (const items of [groups.builtin, groups.plugin]) {
    for (const item of items) {
      item.enabled = !disabled.has(item.name)
      item.toggleScope = 'tool'
      if (!item.enabled) item.status = 'disabled'
    }
    items.sort((a, b) => a.name.localeCompare(b.name))
  }
  return groups
}

function skillsFromSnapshot(snapshot, {
  modelSurfaceAvailable = true,
  globalDisabled = new Set(),
  projectDisabled = new Set(),
  viewStore,
  viewFor,
} = {}) {
  return [...(snapshot?.skills ?? [])].map(skill => {
    const modelInvocable = skill.invocation?.modelInvocable !== false
    const project = String(skill.source ?? '').startsWith('project')
    const provider = String(skill.provider ?? '')
    const globallyDisabled = globalDisabled.has(skill.name)
    const disabled = globallyDisabled || (project && projectDisabled.has(skill.name))
    let source = skill.path ? skillDirectorySource(skill.path) : ''
    if (!source) {
      source = provider && provider !== 'runtime'
        ? provider
        : RUNTIME_SKILL_OWNERS[skill.name] || (provider === 'runtime' ? 'DSH' : String(skill.source ?? ''))
    }
    let status = 'active'
    if (disabled) status = 'disabled'
    else if (!modelInvocable) status = 'user-only'
    else if (!modelSurfaceAvailable) status = 'not-injected'
    const item = {
      name: skill.name,
      status,
      statusDetail: disabled ? '' : (snapshot?.complete === false ? 'incomplete' : ''),
      sourceKind: project ? 'skill-project' : 'skill-global',
      source,
      enabled: !disabled,
      globallyDisabled,
      toggleScope: project ? 'project' : 'global',
    }
    const origin = viewFor?.(skill)
    if (!viewStore || !origin) return item
    const kind = skillViewKind(skill)
    const viewId = viewStore.register(origin.key, skill.name, {
      name: skill.name,
      kind,
      path: kind === 'file' || kind === 'remote' ? skill.path : '',
      provider,
      source,
      lookup: origin.lookup,
    })
    return { ...item, viewId, viewKind: kind }
  }).sort((a, b) => a.name.localeCompare(b.name))
}

async function promptItems(ctx, context, errors) {
  try {
    const assembly = await ctx.get('systemPrompt').assemble(context)
    const items = []
    for (const section of assembly?.sections ?? []) {
      if (typeof section.text !== 'string' || !section.text.trim()) continue
      items.push({
        name: section.name,
        status: 'active',
        statusDetail: '',
        sourceKind: 'system-prompt',
        source: 'system prompt',
      })
    }
    for (const dynamic of assembly?.contexts ?? []) {
      if (typeof dynamic.text !== 'string' || !dynamic.text.trim()) continue
      items.push({
        name: dynamic.name,
        status: 'active',
        statusDetail: '',
        sourceKind: 'runtime-context',
        source: 'system prompt',
      })
    }
    return items.sort((a, b) => `${a.sourceKind}:${a.name}`.localeCompare(`${b.sourceKind}:${b.name}`))
  } catch (error) {
    errors?.push(`系统提示读取失败：${errorMessage(error)}`)
    return []
  }
}

async function globalAgentFiles() {
  const items = []
  for (const filePath of globalAgentsRoots()) {
    const enabled = existsSync(filePath)
    const disabled = !enabled && existsSync(disabledAgentPath(filePath))
    if (!enabled && !disabled) continue
    items.push({
      name: baseName(filePath),
      status: enabled ? 'present' : 'disabled',
      statusDetail: '',
      sourceKind: 'agents-global',
      source: filePath,
      path: filePath,
      enabled,
      editable: true,
    })
  }
  return items
}

function globalMcpItems(ctx, allTools) {
  const items = []
  const seen = new Set()
  for (const server of managedServers(ctx)) {
    seen.add(server.name)
    items.push({
      name: server.name,
      status: mapManagedStatus(server.status),
      statusDetail: '',
      sourceKind: 'mcp-global',
      source: 'global MCP',
      tools: mcpToolNames(allTools, server.name).map(name => ({ name, status: 'visible' })),
    })
  }
  for (const name of new Set(allTools.map(tool => mcpServerFromTool(tool.name)).filter(Boolean))) {
    if (seen.has(name)) continue
    items.push({
      name,
      status: 'connected',
      statusDetail: 'inferred',
      sourceKind: 'mcp-global',
      source: 'global MCP',
      tools: mcpToolNames(allTools, name).map(n => ({ name: n, status: 'visible' })),
    })
  }
  return items.sort((a, b) => a.name.localeCompare(b.name))
}

export async function buildGlobalInventory(ctx, skillAccess, viewStore) {
  const tools = await registeredTools(ctx)
  const disabledTools = await disabledToolNames(skillAccess)
  const listedTools = [...tools]
  const listedNames = new Set(tools.map(tool => tool.name))
  for (const name of disabledTools) {
    if (!name.startsWith(MCP_PREFIX) && !listedNames.has(name)) listedTools.push({ name })
  }
  const grouped = applyToolSettings(classifyTools(listedTools), disabledTools)
  const globalDisabled = new Set(skillAccess ? await skillAccess.globalDisabled() : [])
  const takeSkillSnapshot = options => skillAccess ? skillAccess.rawSnapshot(options) : ctx.get('skills').snapshot(options)
  // Use a neutral, non-project cwd. Live Agent scopes are included because some
  // shipped presets mount the filesystem provider in the agent layer; its user
  // roots are still global. Never include project-sourced skills in this view.
  const skillCwd = path.join(os.tmpdir(), 'dsh-capability-inventory-no-project')
  const snapshots = []
  const errors = []
  let complete = true
  const baseOrigin = { key: 'global', lookup: { cwd: skillCwd } }
  try {
    snapshots.push({
      snapshot: await takeSkillSnapshot({ ...baseOrigin.lookup, signal: AbortSignal.timeout(5000) }),
      origin: baseOrigin,
    })
  } catch (error) {
    complete = false
    errors.push(`全局技能清单读取失败：${errorMessage(error)}`)
  }
  for (const agent of (() => {
    try { return ctx.get('agents')?.list?.() ?? [] } catch { return [] }
  })()) {
    const origin = { key: agent, lookup: { cwd: skillCwd, scope: agent } }
    try {
      const snapshot = await takeSkillSnapshot({ ...origin.lookup, signal: AbortSignal.timeout(5000) })
      snapshots.push({ snapshot, origin })
      if (snapshot?.complete === false) complete = false
    } catch (error) {
      complete = false
      errors.push(`会话技能清单读取失败：${errorMessage(error)}`)
    }
  }
  const winners = new Map()
  for (const { snapshot, origin } of snapshots) {
    if (snapshot?.complete === false) complete = false
    for (const skill of snapshot?.skills ?? []) {
      if (String(skill.source ?? '').startsWith('project')) continue
      if (!winners.has(skill.name)) winners.set(skill.name, { skill, origin })
    }
  }
  const globalSkills = skillsFromSnapshot({ skills: [...winners.values()].map(winner => winner.skill), complete }, {
    globalDisabled,
    viewStore,
    viewFor: skill => winners.get(skill.name)?.origin,
  })
  const groups = [
    { id: 'tools-builtin', items: grouped.builtin },
    { id: 'tools-plugin', items: grouped.plugin },
    { id: 'skills', items: globalSkills },
    { id: 'mcp', items: globalMcpItems(ctx, tools) },
    { id: 'agents', items: await globalAgentFiles() },
    { id: 'other-prompt', items: await promptItems(ctx, {}, errors) },
  ]
  return {
    kind: 'global',
    generatedAt: new Date().toISOString(),
    errors,
    groups,
  }
}

async function resolveSessionLog(ctx, sessionId) {
  const live = (() => {
    try { return ctx.get('sessions')?.get?.(sessionId) } catch { return undefined }
  })()
  if (live) {
    return {
      session: live.header,
      events: await live.readEvents(),
    }
  }
  return ctx.get('sessionQuery').readSession(sessionId)
}

function agentInstructionState(events) {
  const injected = new Map()
  const runtimeKinds = new Set()
  for (const event of events ?? []) {
    if (event?.type !== 'user/message') continue
    const source = event.data?.source
    if (!source || typeof source !== 'object') continue
    if (source.kind === 'agent-instructions' && Array.isArray(source.changes)) {
      for (const change of source.changes) {
        if (!change || typeof change.path !== 'string') continue
        const key = `${change.scope ?? ''}\0${change.path}`
        if (change.action === 'remove') injected.delete(key)
        else if (change.action === 'set' || change.action === 'replace') {
          injected.set(key, { path: change.path, scope: change.scope ?? '', digest: change.digest })
        }
      }
      continue
    }
    if (typeof source.kind === 'string' && source.kind !== 'user' && source.kind !== 'skill-invocation') {
      runtimeKinds.add(source.kind)
    }
  }
  return { injected, runtimeKinds }
}

async function fileMatchesDigest(filePath, digest) {
  if (!digest) return true
  try {
    const content = await fs.readFile(filePath, 'utf8')
    return sha1(content) === digest || sha1(content.trim()) === digest
  } catch {
    return false
  }
}

async function agentsItems(events, cwd, root) {
  const { injected } = agentInstructionState(events)
  const items = []
  const seen = new Set()
  const candidates = agentCandidatePaths(root, cwd)
  for (const record of injected.values()) {
    const resolved = resolveDisplayedPath(record.path, root, candidates)
    seen.add(normalizeForCompare(resolved))
    const enabled = existsSync(resolved)
    const disabled = !enabled && existsSync(disabledAgentPath(resolved))
    const matches = enabled ? await fileMatchesDigest(resolved, record.digest) : false
    items.push({
      name: baseName(record.path),
      status: enabled ? (matches ? 'injected' : 'changed-disk') : disabled ? 'disabled' : 'removed-disk',
      statusDetail: '',
      sourceKind: isInside(root, resolved) ? 'agents-project' : 'agents-global',
      source: record.path,
      path: resolved,
      enabled,
      editable: enabled || disabled,
    })
  }
  // Candidate files that exist now but are absent from the durable injection record.
  for (const filePath of candidates) {
    if (seen.has(normalizeForCompare(filePath))) continue
    const enabled = existsSync(filePath)
    const disabled = !enabled && existsSync(disabledAgentPath(filePath))
    if (!enabled && !disabled) continue
    const display = isInside(root, filePath) ? path.relative(root, filePath).replace(/\\/g, '/') : filePath
    items.push({
      name: baseName(filePath),
      status: enabled ? 'pending-disk' : 'disabled',
      statusDetail: '',
      sourceKind: isInside(root, filePath) ? 'agents-project' : 'agents-global',
      source: display,
      path: filePath,
      enabled,
      editable: true,
    })
  }
  const order = { injected: 0, 'changed-disk': 1, 'pending-disk': 2, disabled: 3, 'removed-disk': 4 }
  return items.sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || a.source.localeCompare(b.source))
}

function runtimeItems(events) {
  const { runtimeKinds } = agentInstructionState(events)
  return [...runtimeKinds].sort().map(kind => ({
    name: kind,
    status: 'injected',
    statusDetail: '',
    sourceKind: 'runtime-source',
    source: kind,
  }))
}

const INJECTION_SOURCE_KINDS = new Set(['system-prompt', 'runtime-context', 'runtime-source'])

function assertInjectionLookup(sourceKind, name) {
  if (!INJECTION_SOURCE_KINDS.has(sourceKind)) {
    throw Object.assign(new Error('注入项来源无效。'), { status: 400 })
  }
  if (typeof name !== 'string' || !name.trim() || name.length > 256) {
    throw Object.assign(new Error('注入项名称无效。'), { status: 400 })
  }
}

function missingInjection() {
  return Object.assign(new Error('该注入项不存在或已变化。'), { status: 404 })
}

async function promptInjectionText(ctx, context, sourceKind, name) {
  const service = (() => {
    try { return ctx.get('systemPrompt') } catch { return undefined }
  })()
  if (!service?.assemble) throw Object.assign(new Error('提示词汇编服务不可用。'), { status: 503 })
  const assembly = await service.assemble(context)
  const entries = sourceKind === 'system-prompt' ? assembly?.sections : assembly?.contexts
  const texts = []
  for (const entry of entries ?? []) {
    if (entry && entry.name === name && typeof entry.text === 'string' && entry.text.trim()) {
      texts.push(entry.text)
    }
  }
  if (!texts.length) throw missingInjection()
  return texts.join('\n\n')
}

function messageText(event) {
  const message = event?.data?.message ?? event?.data
  const content = message?.content
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .filter(block => block && block.type === 'text' && typeof block.text === 'string')
    .map(block => block.text)
    .join('\n')
}

export async function readGlobalInjection(ctx, sourceKind, name) {
  assertInjectionLookup(sourceKind, name)
  if (sourceKind === 'runtime-source') throw missingInjection()
  const content = await promptInjectionText(ctx, {}, sourceKind, name)
  return { name, sourceKind, content }
}

export async function readSessionInjection(ctx, sessionId, sourceKind, name) {
  assertInjectionLookup(sourceKind, name)
  if (sourceKind === 'runtime-source') {
    let log
    try {
      log = await resolveSessionLog(ctx, sessionId)
    } catch {
      throw missingInjection()
    }
    const { runtimeKinds } = agentInstructionState(log?.events)
    if (!runtimeKinds.has(name)) throw missingInjection()
    const texts = []
    for (const event of log?.events ?? []) {
      if (event?.type !== 'user/message') continue
      const source = event.data?.source
      if (!source || typeof source !== 'object' || source.kind !== name) continue
      const text = messageText(event)
      if (text.trim()) texts.push(text)
    }
    if (!texts.length) throw missingInjection()
    return { name, sourceKind, content: texts.join('\n\n---\n\n') }
  }
  const agent = (() => {
    try { return ctx.get('agents')?.get?.(sessionId) } catch { return undefined }
  })()
  if (!agent) throw missingInjection()
  const content = await promptInjectionText(ctx, { agent, session: agent.session, scope: agent }, sourceKind, name)
  return { name, sourceKind, content }
}

export async function buildSessionInventory(ctx, manager, sessionId, skillAccess, viewStore) {
  let log
  try {
    log = await resolveSessionLog(ctx, sessionId)
  } catch {
    log = { session: {}, events: [] }
  }
  const agent = (() => {
    try { return ctx.get('agents')?.get?.(sessionId) } catch { return undefined }
  })()
  let cwd = agent?.session?.header?.cwd ?? log?.session?.cwd ?? process.cwd()
  if (agent) {
    try { cwd = ctx.get('workingDirectory')?.get?.(agent.session) ?? cwd } catch {}
  }
  const root = projectRootFor(cwd)
  // Ensure the project runtime exists and has refreshed from disk before snapshotting.
  const projectState = manager.ensureProject(root)
  if (!projectState.file.filePath) await manager.refreshProject(root)
  const projectMcp = await manager.snapshot(root)
  const projectNames = new Set(projectMcp.servers.map(server => server.name))
  const actualTools = agentTools(ctx, agent)
  const actualNames = new Set(actualTools.map(tool => tool.name))
  const host = hostTools(ctx)
  const disabledTools = await disabledToolNames(skillAccess)
  const toolsForGroups = [...actualTools]
  const listedNames = new Set(toolsForGroups.map(tool => tool.name))
  for (const tool of host) {
    if (!listedNames.has(tool.name) && disabledTools.has(tool.name)) {
      toolsForGroups.push(tool)
      listedNames.add(tool.name)
    }
  }
  for (const name of disabledTools) {
    if (!name.startsWith(MCP_PREFIX) && !listedNames.has(name)) {
      toolsForGroups.push({ name })
      listedNames.add(name)
    }
  }
  const toolGroups = applyToolSettings(classifyTools(toolsForGroups, 'active'), disabledTools)

  const errors = []
  let skillSnapshot = { skills: [], complete: true }
  let skillOrigin = null
  if (agent) {
    try {
      const lookup = { cwd, scope: agent }
      const hostRef = ctx.get('workingDirectory')?.host?.(agent.session)
      if (hostRef?.cwd) lookup.host = hostRef.id
      skillOrigin = {
        key: `session\0${sessionId}\0${cwd}\0${lookup.host ?? ''}`,
        lookup,
      }
      const workspace = { ...lookup, signal: AbortSignal.timeout(5000) }
      skillSnapshot = skillAccess ? await skillAccess.rawSnapshot(workspace) : await ctx.get('skills').snapshot(workspace)
    } catch (error) {
      skillSnapshot = { skills: [], complete: false }
      errors.push(`技能清单读取失败：${errorMessage(error)}`)
    }
  }
  const globalDisabled = new Set(skillAccess ? await skillAccess.globalDisabled() : [])
  const projectSettings = skillAccess ? await skillAccess.projectSettings(root) : { disabled: [], error: '' }
  const skills = skillsFromSnapshot(skillSnapshot, {
    modelSurfaceAvailable: actualNames.has('skill'),
    globalDisabled,
    projectDisabled: new Set(projectSettings.disabled),
    viewStore,
    viewFor: () => skillOrigin,
  })

  const mcp = []
  for (const server of managedServers(ctx)) {
    if (projectNames.has(server.name)) {
      mcp.push({
        name: server.name,
        status: 'overridden',
        statusDetail: '',
        sourceKind: 'mcp-global',
        source: 'global MCP',
        tools: mcpToolNames(host, server.name).map(name => ({ name, status: 'overridden' })),
      })
      continue
    }
    const globalToolNames = mcpToolNames(host, server.name)
    mcp.push({
      name: server.name,
      status: mapManagedStatus(server.status),
      statusDetail: '',
      sourceKind: 'mcp-global',
      source: 'global MCP',
      tools: globalToolNames.map(name => ({ name, status: actualNames.has(name) ? 'visible' : 'unavailable' })),
    })
  }
  const globalSeen = new Set(mcp.map(item => item.name))
  for (const name of new Set(host.map(tool => mcpServerFromTool(tool.name)).filter(Boolean))) {
    if (globalSeen.has(name) || projectNames.has(name)) continue
    globalSeen.add(name)
    const names = mcpToolNames(host, name)
    mcp.push({
      name,
      status: 'connected',
      statusDetail: 'inferred',
      sourceKind: 'mcp-global',
      source: 'global MCP',
      tools: names.map(toolName => ({ name: toolName, status: actualNames.has(toolName) ? 'visible' : 'unavailable' })),
    })
  }
  for (const server of projectMcp.servers) {
    const toolNames = server.tools.map(tool => tool.name)
    mcp.push({
      name: server.name,
      status: server.status.code,
      statusDetail: server.error || '',
      sourceKind: 'mcp-project',
      source: '.dsh/mcp.json',
      tools: toolNames.map(rawName => {
        // Project servers publish tools only to matching agents under the canonical public name.
        const publicName = publicToolName(server.name, rawName)
        let status = 'unavailable'
        if (server.status.code === 'connected') {
          if (actualNames.has(publicName)) status = 'visible'
          else if (server.toolLoading === 'on-demand') status = 'unloaded'
        }
        return { name: rawName, status }
      }),
    })
  }
  mcp.sort((a, b) => a.name.localeCompare(b.name))

  const groups = [
    { id: 'tools-builtin', items: toolGroups.builtin },
    { id: 'tools-plugin', items: toolGroups.plugin },
    { id: 'skills', items: skills },
    { id: 'mcp', items: mcp },
    { id: 'agents', items: await agentsItems(log?.events, cwd, root) },
    {
      id: 'other-prompt',
      items: agent ? await promptItems(ctx, { agent, session: agent.session, scope: agent }, errors) : [],
    },
    { id: 'other-runtime', items: runtimeItems(log?.events) },
  ]
  return {
    kind: 'session',
    generatedAt: new Date().toISOString(),
    sessionId,
    cwd,
    projectRoot: root,
    agentLive: Boolean(agent),
    skillSettingsError: projectSettings.error || '',
    errors,
    groups,
    projectMcp,
  }
}
