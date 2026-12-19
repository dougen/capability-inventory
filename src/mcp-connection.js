import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { errorMessage, isRecord } from './util.js'

const TOKEN = /\$\{credential:([A-Za-z_][A-Za-z0-9_]*)\}/g

function ambientEnv() {
  const keep = ['PATH', 'Path', 'PATHEXT', 'SystemRoot', 'SYSTEMROOT', 'WINDIR', 'ComSpec', 'COMSPEC',
    'HOME', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'APPDATA', 'LOCALAPPDATA', 'TEMP', 'TMP']
  const out = {}
  for (const key of keep) {
    const value = process.env[key]
    if (typeof value === 'string') out[key] = value
  }
  return out
}

async function resolveString(value, resolveCredential) {
  if (typeof value !== 'string' || !value.includes('${credential:')) return value
  let out = ''
  let cursor = 0
  for (const match of value.matchAll(TOKEN)) {
    const name = match[1]
    const resolved = await resolveCredential(name)
    if (resolved === undefined) throw new Error(`凭据 "${name}" 尚未配置`)
    out += value.slice(cursor, match.index) + resolved
    cursor = match.index + match[0].length
  }
  return out + value.slice(cursor)
}

async function resolveConfig(config, resolveCredential) {
  const next = { ...config }
  if (next.transport === 'stdio') {
    next.command = await resolveString(next.command, resolveCredential)
    next.cwd = await resolveString(next.cwd, resolveCredential)
    next.args = await Promise.all((Array.isArray(next.args) ? next.args : []).map(v => resolveString(v, resolveCredential)))
    const env = {}
    for (const [key, value] of Object.entries(isRecord(next.env) ? next.env : {})) {
      env[key] = await resolveString(value, resolveCredential)
    }
    next.env = { ...ambientEnv(), ...env }
  } else {
    next.url = await resolveString(next.url, resolveCredential)
    const headers = {}
    for (const [key, value] of Object.entries(isRecord(next.headers) ? next.headers : {})) {
      headers[key] = await resolveString(value, resolveCredential)
    }
    next.headers = headers
  }
  return next
}

function timeoutAfter(ms, message) {
  return new Promise((_, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms)
    timer.unref?.()
  })
}

async function closeClient(client, timeoutMs) {
  let timer
  try {
    await Promise.race([
      client.close(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`MCP 连接关闭超时（${timeoutMs}ms）`)), timeoutMs)
        timer.unref?.()
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

/** One MCP connection shared by every session in one project. Tools/instructions are never registered globally here. */
export class ProjectMcpConnection {
  constructor({ config, onChange, resolveCredential }) {
    this.rawConfig = config
    this.onChange = onChange
    this.resolveCredential = resolveCredential
    this.client = undefined
    this.transport = undefined
    this.status = { state: 'connecting' }
    this.tools = []
    this.instructions = ''
    this.disposed = false
    this.attempt = 0
    this.connectedAt = 0
    this.retryTimer = undefined
    this.connectPromise = undefined
  }

  snapshot() {
    return { status: this.status, tools: this.tools, instructions: this.instructions }
  }

  setStatus(status) {
    this.status = status
    this.onChange?.()
  }

  async start() {
    if (this.disposed || this.status.state === 'connected' || this.connectPromise) return this.connectPromise
    this.connectPromise = this.connect().finally(() => { this.connectPromise = undefined })
    return this.connectPromise
  }

  async connect() {
    clearTimeout(this.retryTimer)
    this.retryTimer = undefined
    this.setStatus({ state: 'connecting', attempt: this.attempt })
    const timeoutMs = this.rawConfig.startupTimeoutMs ?? 30000
    try {
      const config = await resolveConfig(this.rawConfig, this.resolveCredential)
      let transport
      if (config.transport === 'stdio') {
        transport = new StdioClientTransport({
          command: config.command,
          args: config.args ?? [],
          env: config.env,
          cwd: config.cwd,
          stderr: 'pipe',
        })
        // Drain stderr so chatty servers never block on backpressure from an unread pipe.
        transport.stderr?.resume()
      } else {
        transport = new StreamableHTTPClientTransport(new URL(config.url), {
          requestInit: { headers: config.headers ?? {} },
        })
      }
      const client = new Client(
        { name: 'dsh-capability-inventory', version: '1.0.0' },
        { capabilities: {}, versionNegotiation: { mode: 'auto' } },
      )
      this.client = client
      this.transport = transport
      client.onclose = () => {
        if (this.disposed || this.client !== client) return
        this.client = undefined
        this.transport = undefined
        this.setStatus({ state: 'disconnected' })
        this.scheduleReconnect()
      }
      client.onerror = () => {}
      await Promise.race([
        client.connect(transport, { timeout: timeoutMs }),
        timeoutAfter(timeoutMs, `连接超时（${timeoutMs}ms）`),
      ])
      if (this.disposed || this.client !== client) {
        await closeClient(client, this.rawConfig.closeTimeoutMs ?? 5000).catch(() => {})
        return
      }
      const listed = await client.listTools(undefined, { timeout: timeoutMs })
      this.tools = Array.isArray(listed?.tools) ? listed.tools : []
      this.instructions = (client.getInstructions() ?? '').trimEnd()
      this.attempt = 0
      this.connectedAt = Date.now()
      this.setStatus({ state: 'connected', toolCount: this.tools.length })
    } catch (error) {
      await this.dropClient()
      if (this.disposed) return
      this.setStatus({ state: 'failed', reason: errorMessage(error) })
      this.scheduleReconnect()
    }
  }

  scheduleReconnect() {
    if (this.disposed || this.rawConfig.reconnect?.enabled === false) return
    const maxAttempts = this.rawConfig.reconnect?.maxAttempts ?? 10
    if (this.attempt >= maxAttempts) {
      this.setStatus({ state: 'failed', reason: '重连次数已用尽' })
      return
    }
    const initial = this.rawConfig.reconnect?.initialDelayMs ?? 500
    const max = this.rawConfig.reconnect?.maxDelayMs ?? 30000
    const delay = Math.min(max, initial * 2 ** this.attempt)
    this.attempt += 1
    this.retryTimer = setTimeout(() => {
      this.retryTimer = undefined
      if (!this.disposed) void this.reconnect()
    }, delay)
    this.retryTimer.unref?.()
  }

  async reconnect() {
    if (this.disposed) return
    await this.dropClient()
    // A successful connection for a while resets the outage budget.
    if (this.connectedAt && Date.now() - this.connectedAt > 30000) this.attempt = 0
    await this.start()
  }

  async dropClient() {
    const client = this.client
    this.client = undefined
    this.transport = undefined
    if (!client) return
    try {
      await closeClient(client, this.rawConfig.closeTimeoutMs ?? 5000)
    } catch {
      // A broken transport may reject close; disposal still forgets this generation.
    }
  }

  async callTool(name, args, signal) {
    if (this.disposed || this.status.state !== 'connected' || !this.client) {
      throw new Error('项目 MCP server 未连接')
    }
    const timeoutMs = this.rawConfig.toolCallTimeoutMs ?? 60000
    const controller = new AbortController()
    const abort = () => controller.abort(signal.reason)
    if (signal) {
      if (signal.aborted) controller.abort(signal.reason)
      else signal.addEventListener('abort', abort, { once: true })
    }
    const timer = setTimeout(() => controller.abort(new Error(`工具调用超时（${timeoutMs}ms）`)), timeoutMs)
    timer.unref?.()
    try {
      return await this.client.callTool({ name, arguments: isRecord(args) ? args : {} }, {
        signal: controller.signal,
        timeout: timeoutMs,
      })
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
    }
  }

  async dispose() {
    this.disposed = true
    clearTimeout(this.retryTimer)
    this.retryTimer = undefined
    await this.dropClient()
  }
}
