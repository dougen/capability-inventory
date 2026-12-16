// Minimal line-delimited MCP stdio server used only by the plugin verification.
import readline from 'node:readline'

const send = message => process.stdout.write(`${JSON.stringify(message)}\n`)
const reply = (id, result) => send({ jsonrpc: '2.0', id, result })
const fail = (id, message) => send({ jsonrpc: '2.0', id, error: { code: -32601, message } })

const tools = [
  {
    name: 'echo_tool',
    description: 'Echo text from the project fixture.',
    inputSchema: {
      type: 'object',
      properties: { text: { type: 'string' } },
      additionalProperties: false,
    },
  },
  {
    name: 'env_tool',
    description: 'Report the fixture environment marker.',
    inputSchema: { type: 'object', properties: {} },
  },
]

// Optional bulk mode for checking that large MCP tool lists stay bounded in the UI.
const extraCount = Math.max(0, Math.min(500, Number.parseInt(process.env.FIXTURE_TOOL_COUNT || '0', 10) || 0))
for (let index = 1; index <= extraCount; index += 1) {
  tools.push({
    name: `extra_tool_${String(index).padStart(3, '0')}`,
    description: `Fixture extra tool ${index}.`,
    inputSchema: { type: 'object', properties: { value: { type: 'string' } } },
  })
}

readline.createInterface({ input: process.stdin }).on('line', line => {
  if (!line.trim()) return
  let request
  try { request = JSON.parse(line) } catch { return }
  if (request.id === undefined) return
  const { id, method, params } = request
  try {
    if (method === 'initialize') {
      reply(id, {
        protocolVersion: params?.protocolVersion || '2025-06-18',
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'capability-inventory-fixture', version: '1.0.0' },
        instructions: 'Project fixture instructions: call echo_tool for project data.',
      })
    } else if (method === 'ping') {
      reply(id, {})
    } else if (method === 'tools/list') {
      reply(id, { tools })
    } else if (method === 'tools/call') {
      const name = params?.name
      const args = params?.arguments ?? {}
      if (name === 'echo_tool') {
        reply(id, { content: [{ type: 'text', text: `PROJECT_FIXTURE:${args.text ?? ''}` }], isError: false })
      } else if (name === 'env_tool') {
        reply(id, { content: [{ type: 'text', text: `ENV:${process.env.FIXTURE_MARKER || ''}` }], isError: false })
      } else {
        reply(id, { content: [{ type: 'text', text: `unknown tool: ${String(name)}` }], isError: true })
      }
    } else {
      fail(id, `method not found: ${method}`)
    }
  } catch (error) {
    send({ jsonrpc: '2.0', id, error: { code: -32603, message: String(error) } })
  }
})
