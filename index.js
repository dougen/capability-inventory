import { TrustStore } from './src/trust.js'
import { ProjectMcpManager } from './src/project-manager.js'
import { buildGlobalInventory, buildSessionInventory } from './src/inventory.js'
import { readRawEntryForEdit, publicConfigSummary } from './src/project-file.js'
import { errorMessage, pluginConfigPath, projectRootFor } from './src/util.js'

export const name = 'capability-inventory'
export const inject = ['webServer']

const BASE = '/api/capability-inventory'

function sendJson(res, status, payload) {
  if (res.headersSent) return
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  })
  res.end(JSON.stringify(payload))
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

async function resolveProject(ctx, sessionId) {
  return projectRootFor(await sessionCwd(ctx, sessionId))
}

/** Host half: read-only inventories plus the plugin-owned project MCP control plane. */
export async function apply(ctx) {
  const trustStore = new TrustStore(pluginConfigPath(ctx))
  const manager = new ProjectMcpManager(ctx, { trustStore, notify: () => {} })
  manager.attach()
  ctx.effect(() => () => manager.dispose(), 'capability-inventory.lifecycle')

  for (const agent of manager.liveAgents()) {
    try { manager.ensureProjectForAgent(agent) } catch {}
  }
  void manager.syncAgents().catch(() => {})

  const handler = async (req, res) => {
    try {
      if (!sameOrigin(req)) return fail(res, 403, 'FORBIDDEN', '仅允许同源请求。')
      const url = new URL(req.url, 'http://localhost')
      if (!url.pathname.startsWith(`${BASE}/`) && url.pathname !== BASE) {
        return fail(res, 404, 'NOT_FOUND', '接口不存在。')
      }
      const suffix = url.pathname.slice(BASE.length).replace(/^\/+/, '')
      const parts = suffix.split('/').filter(Boolean).map(part => decodeURIComponent(part))
      const method = req.method || 'GET'

      if (method === 'GET' && parts.length === 1 && parts[0] === 'global') {
        return sendJson(res, 200, { ok: true, data: await buildGlobalInventory(ctx) })
      }
      if (method === 'GET' && parts.length === 2 && parts[0] === 'session') {
        const sessionId = parts[1]
        const data = await buildSessionInventory(ctx, manager, sessionId)
        return sendJson(res, 200, { ok: true, data })
      }
      if (parts.length >= 3 && parts[0] === 'session') {
        const sessionId = parts[1]
        const root = await resolveProject(ctx, sessionId)
        manager.ensureProject(root)
        await manager.refreshProject(root).catch(() => {})
        const rest = parts.slice(2)
        if (rest[0] === 'project-mcp' && rest.length >= 2) {
          const action = rest[1]
          if (method === 'GET' && action === 'summary' && rest.length === 3) {
            const serverName = rest[2]
            const project = manager.projectState(root)
            const entry = project?.file.entries.find(e => e.name === serverName)
            if (!entry) return fail(res, 404, 'NOT_FOUND', '该 server 不存在。')
            const summary = publicConfigSummary(entry.raw)
            return sendJson(res, 200, { ok: true, data: { name: serverName, summary } })
          }
          if (method === 'GET' && action === 'edit' && rest.length === 3) {
            const data = await readRawEntryForEdit(root, rest[2]).catch(error => {
              throw Object.assign(error, { status: 404 })
            })
            return sendJson(res, 200, { ok: true, data: { name: rest[2], ...data } })
          }
          if (method === 'PUT' && action === 'servers' && rest.length === 3) {
            const body = await readBody(req)
            const snapshot = await manager.putServer(root, rest[2], body.entry, body.expectedRevision)
            return sendJson(res, 200, { ok: true, data: snapshot })
          }
          if (method === 'DELETE' && action === 'servers' && rest.length === 3) {
            const body = await readBody(req)
            const snapshot = await manager.deleteServer(root, rest[2], body.expectedRevision ?? url.searchParams.get('revision') ?? undefined)
            return sendJson(res, 200, { ok: true, data: snapshot })
          }
          if (method === 'POST' && action === 'authorize' && rest.length === 3) {
            const snapshot = await manager.approve(root, rest[2])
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
      const status = error?.status || (error?.code === 'REVISION_CONFLICT' ? 409 : error?.code === 'INVALID_CONFIG' ? 400 : 400)
      ctx.logger?.warn?.(`能力清单请求失败：${errorMessage(error)}`)
      return fail(res, status, error?.code || 'REQUEST_FAILED', errorMessage(error))
    }
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: BASE,
    handler,
  }), 'capability-inventory.routes')
}
