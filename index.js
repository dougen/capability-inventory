import { TrustStore } from './src/trust.js'
import { ProjectMcpManager } from './src/project-manager.js'
import { SkillAccess } from './src/skill-settings.js'
import { GlobalMcpManager } from './src/global-mcp.js'
import { buildGlobalInventory, buildSessionInventory, readGlobalInjection, readSessionInjection } from './src/inventory.js'
import { agentCandidatePaths, globalAgentPaths, readAgentFile, saveAgentFile, setAgentEnabled } from './src/agents.js'
import { localizePayload, requestLocale } from './src/localize.js'
import { readSkillContent, SkillViewStore } from './src/skill-content.js'
import { ToolAccess } from './src/tool-access.js'
import { errorMessage, isSkillName, pluginConfigPath, projectRootFor } from './src/util.js'

export const name = 'capability-inventory'
export const inject = ['webServer']

const BASE = '/api/capability-inventory'

function sendJson(res, status, payload) {
  if (res.headersSent) return
  const localized = localizePayload(payload, res.capinvLocale)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  })
  res.end(JSON.stringify(localized))
}

function fail(res, status, code, message) {
  sendJson(res, status, { ok: false, error: { code, message } })
}

function sameOrigin(req) {
  const origin = req.headers.origin
  if (!origin) return true
  try {
    return new URL(origin).host === req.headers.host
  } catch {
    return false
  }
}

async function readBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 1024 * 1024) throw Object.assign(new Error('请求体过大'), { status: 413 })
    chunks.push(chunk)
  }
  if (!chunks.length) return {}
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw Object.assign(new Error('请求体不是有效的 JSON'), { status: 400 })
  }
}

async function sessionCwd(ctx, sessionId) {
  let cwd
  try {
    cwd = ctx.get('agents')?.get?.(sessionId)?.session?.header?.cwd
  } catch {}
  if (cwd) return cwd
  const log = await ctx.get('sessionQuery').readSession(sessionId)
  if (log?.session?.cwd) return log.session.cwd
  if (!log?.session) throw Object.assign(new Error('会话不存在'), { status: 404 })
  throw Object.assign(new Error('会话没有可用的工作目录'), { status: 409 })
}

/** Host half: inventories, MCP management for global and project scopes, and skill switches. */
export async function apply(ctx) {
  const trustStore = new TrustStore(pluginConfigPath(ctx))
  const manager = new ProjectMcpManager(ctx, { trustStore, notify: () => {} })
  const globalMcp = new GlobalMcpManager(ctx)
  const skillAccess = new SkillAccess(ctx, trustStore)
  skillAccess.install()
  ctx.effect(() => () => skillAccess.dispose(), 'capability-inventory.skills')
  const toolAccess = new ToolAccess(ctx, trustStore)
  toolAccess.attach()
  ctx.effect(() => () => toolAccess.dispose(), 'capability-inventory.tools')
  manager.attach()
  ctx.effect(() => () => manager.dispose(), 'capability-inventory.lifecycle')
  const skillViews = new SkillViewStore()

  for (const agent of manager.liveAgents()) {
    try { manager.ensureProjectForAgent(agent) } catch {}
  }
  void manager.syncAgents().catch(() => {})

  const handler = async (req, res) => {
    try {
      res.capinvLocale = requestLocale(req)
      if (!sameOrigin(req)) return fail(res, 403, 'FORBIDDEN', '仅允许同源请求。')
      const url = new URL(req.url, 'http://localhost')
      if (!url.pathname.startsWith(`${BASE}/`) && url.pathname !== BASE) {
        return fail(res, 404, 'NOT_FOUND', '接口不存在。')
      }
      const suffix = url.pathname.slice(BASE.length).replace(/^\/+/, '')
      const parts = suffix.split('/').filter(Boolean).map(part => decodeURIComponent(part))
      const method = req.method || 'GET'

      if (method === 'GET' && parts.length === 1 && parts[0] === 'global') {
        const data = await buildGlobalInventory(ctx, skillAccess, skillViews)
        data.globalMcp = await globalMcp.snapshot()
        return sendJson(res, 200, { ok: true, data })
      }
      if (method === 'GET' && parts.length === 2 && parts[0] === 'global' && parts[1] === 'injection') {
        const data = await readGlobalInjection(ctx, url.searchParams.get('sourceKind'), url.searchParams.get('name'))
        return sendJson(res, 200, { ok: true, data })
      }
      if (method === 'GET' && parts.length === 2 && parts[0] === 'skills' && parts[1] === 'content') {
        const id = url.searchParams.get('id')
        if (typeof id !== 'string' || !id || id.length > 128) {
          return fail(res, 400, 'INVALID_REQUEST', 'Skill 查看标识无效。')
        }
        const data = await readSkillContent(skillViews.get(id), {
          getSkill: (name, options) => skillAccess.rawGet(name, options),
        })
        return sendJson(res, 200, { ok: true, data })
      }
      if (method === 'POST' && parts.length === 2 && parts[0] === 'skills' && parts[1] === 'global') {
        const body = await readBody(req)
        if (!isSkillName(body.name)) return fail(res, 400, 'INVALID_SKILL_NAME', 'Skill 名称无效。')
        if (typeof body.enabled !== 'boolean') return fail(res, 400, 'INVALID_REQUEST', 'enabled 必须是布尔值。')
        await skillAccess.setGlobalSkillEnabled(body.name, body.enabled)
        return sendJson(res, 200, { ok: true, data: { name: body.name, enabled: body.enabled } })
      }
      if (method === 'POST' && parts.length === 2 && parts[0] === 'tools' && parts[1] === 'global') {
        const body = await readBody(req)
        if (typeof body.name !== 'string' || !body.name || body.name.length > 128 || body.name.startsWith('mcp__')) {
          return fail(res, 400, 'INVALID_TOOL_NAME', '工具名称无效。')
        }
        if (typeof body.enabled !== 'boolean') return fail(res, 400, 'INVALID_REQUEST', 'enabled 必须是布尔值。')
        const data = await toolAccess.setToolEnabled(body.name, body.enabled)
        return sendJson(res, 200, { ok: true, data })
      }
      if (method === 'GET' && parts.length === 2 && parts[0] === 'session') {
        const sessionId = parts[1]
        const data = await buildSessionInventory(ctx, manager, sessionId, skillAccess, skillViews)
        data.globalMcp = await globalMcp.snapshot()
        return sendJson(res, 200, { ok: true, data })
      }
      if (parts[0] === 'agents' && parts.length === 2) {
        const action = parts[1]
        if (method === 'GET' && action === 'file') {
          const data = await readAgentFile(url.searchParams.get('path'), globalAgentPaths())
          return sendJson(res, 200, { ok: true, data })
        }
        if (method === 'PUT' && action === 'file') {
          const body = await readBody(req)
          const data = await saveAgentFile(body.path, body.content, globalAgentPaths())
          return sendJson(res, 200, { ok: true, data })
        }
        if (method === 'POST' && action === 'toggle') {
          const body = await readBody(req)
          const data = await setAgentEnabled(body.path, body.enabled, globalAgentPaths())
          return sendJson(res, 200, { ok: true, data })
        }
      }
      if (parts[0] === 'global-mcp' && parts.length >= 2) {
        const action = parts[1]
        if (method === 'GET' && action === 'edit' && parts.length === 3) {
          const data = await globalMcp.rawEntryForEdit(parts[2])
          return sendJson(res, 200, { ok: true, data: { name: parts[2], ...data } })
        }
        if (method === 'PUT' && action === 'servers' && parts.length === 3) {
          const body = await readBody(req)
          const snapshot = await globalMcp.putServer(parts[2], body.entry, body.expectedRevision)
          return sendJson(res, 200, { ok: true, data: { snapshot } })
        }
        if (method === 'POST' && action === 'toggle' && parts.length === 3) {
          const body = await readBody(req)
          const snapshot = await globalMcp.toggleServer(parts[2], body?.enabled, body?.expectedRevision)
          return sendJson(res, 200, { ok: true, data: { snapshot } })
        }
        if (method === 'DELETE' && action === 'servers' && parts.length === 3) {
          const body = await readBody(req)
          const snapshot = await globalMcp.deleteServer(parts[2], body.expectedRevision ?? url.searchParams.get('revision') ?? undefined)
          return sendJson(res, 200, { ok: true, data: { snapshot } })
        }
      }
      if (method === 'GET' && parts.length === 3 && parts[0] === 'session' && parts[2] === 'injection') {
        const data = await readSessionInjection(ctx, parts[1], url.searchParams.get('sourceKind'), url.searchParams.get('name'))
        return sendJson(res, 200, { ok: true, data })
      }
      if (parts.length >= 3 && parts[0] === 'session') {
        const sessionId = parts[1]
        const cwd = await sessionCwd(ctx, sessionId)
        const root = projectRootFor(cwd)
        manager.ensureProject(root)
        await manager.refreshProject(root).catch(() => {})
        const rest = parts.slice(2)
        if (method === 'POST' && rest[0] === 'skills' && rest[1] === 'project' && rest.length === 2) {
          const body = await readBody(req)
          if (!isSkillName(body.name)) return fail(res, 400, 'INVALID_SKILL_NAME', 'Skill 名称无效。')
          if (typeof body.enabled !== 'boolean') return fail(res, 400, 'INVALID_REQUEST', 'enabled 必须是布尔值。')
          await skillAccess.setProjectSkillEnabled(root, body.name, body.enabled)
          return sendJson(res, 200, { ok: true, data: { name: body.name, enabled: body.enabled } })
        }
        if (rest[0] === 'agents' && rest.length === 2) {
          const allowed = agentCandidatePaths(root, cwd)
          const action = rest[1]
          if (method === 'GET' && action === 'file') {
            const data = await readAgentFile(url.searchParams.get('path'), allowed)
            return sendJson(res, 200, { ok: true, data })
          }
          if (method === 'PUT' && action === 'file') {
            const body = await readBody(req)
            const data = await saveAgentFile(body.path, body.content, allowed)
            return sendJson(res, 200, { ok: true, data })
          }
          if (method === 'POST' && action === 'toggle') {
            const body = await readBody(req)
            const data = await setAgentEnabled(body.path, body.enabled, allowed)
            return sendJson(res, 200, { ok: true, data })
          }
        }
        if (rest[0] === 'project-mcp' && rest.length >= 2) {
          const action = rest[1]
          if (method === 'GET' && action === 'copy-sources' && rest.length === 2) {
            const data = await manager.copySources(root)
            return sendJson(res, 200, { ok: true, data })
          }
          if (method === 'POST' && action === 'copy' && rest.length === 2) {
            const body = await readBody(req)
            const copied = await manager.copyServerFrom(root, body.sourceRoot, body.name)
            return sendJson(res, 200, { ok: true, data: copied })
          }
          if (method === 'GET' && action === 'summary' && rest.length === 3) {
            const data = await manager.approveSummary(root, rest[2])
            return sendJson(res, 200, { ok: true, data })
          }
          if (method === 'GET' && action === 'edit' && rest.length === 3) {
            const data = await manager.rawEntryForEdit(root, rest[2]).catch(error => {
              throw Object.assign(error, { status: error.status || 404 })
            })
            return sendJson(res, 200, { ok: true, data: { name: rest[2], ...data } })
          }
          if (method === 'PUT' && action === 'servers' && rest.length === 3) {
            const body = await readBody(req)
            const snapshot = await manager.putServer(root, rest[2], body.entry, body.expectedRevision)
            return sendJson(res, 200, { ok: true, data: snapshot })
          }
          if (method === 'POST' && action === 'toggle' && rest.length === 3) {
            const body = await readBody(req)
            const data = await manager.setServerEnabled(root, rest[2], body?.enabled, body?.expectedRevision)
            return sendJson(res, 200, { ok: true, data })
          }
          if (method === 'DELETE' && action === 'servers' && rest.length === 3) {
            const body = await readBody(req)
            const snapshot = await manager.deleteServer(root, rest[2], body.expectedRevision ?? url.searchParams.get('revision') ?? undefined)
            return sendJson(res, 200, { ok: true, data: snapshot })
          }
          if (method === 'POST' && action === 'authorize' && rest.length === 3) {
            const body = await readBody(req)
            const snapshot = await manager.approve(root, rest[2], body?.expectedRevision, body?.expectedFingerprint)
            return sendJson(res, 200, { ok: true, data: { snapshot } })
          }
          if (method === 'POST' && action === 'revoke' && rest.length === 3) {
            const snapshot = await manager.revoke(root, rest[2])
            return sendJson(res, 200, { ok: true, data: { snapshot } })
          }
        }
      }
      return fail(res, 404, 'NOT_FOUND', '接口不存在。')
    } catch (error) {
      const status = error?.status || (error?.code === 'REVISION_CONFLICT' ? 409 : error?.code === 'NOT_FOUND' ? 404 : error?.code === 'INVALID_CONFIG' ? 400 : 400)
      ctx.logger?.warn?.(`能力清单请求失败：${errorMessage(error)}`)
      return fail(res, status, error?.code || 'REQUEST_FAILED', errorMessage(error))
    }
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: BASE,
    handler,
    auth: 'required',
  }), 'capability-inventory.routes')
}
