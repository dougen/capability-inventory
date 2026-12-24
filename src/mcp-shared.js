export const MCP_PREFIX = 'mcp__'

export function managedServers(ctx) {
  try {
    const list = ctx.get('mcpManager')?.list?.()
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

export function hostTools(ctx) {
  try {
    return [...(ctx.get('tools')?.getAll?.() ?? [])]
  } catch {
    return []
  }
}

export function mapManagedStatus(status) {
  switch (status?.state) {
    case 'connected': return 'connected'
    case 'connecting':
    case 'reconnecting': return 'connecting'
    case 'disabled': return 'disabled'
    case 'waiting-authorization': return 'pending-auth'
    case 'disconnected':
    case 'closed': return 'disconnected'
    case 'failed':
    case 'waiting-credentials':
    default: return 'failed'
  }
}

export function mcpTools(tools, serverName) {
  const prefix = `${MCP_PREFIX}${serverName}__`
  return tools
    .filter(tool => typeof tool?.name === 'string' && tool.name.startsWith(prefix))
    .map(tool => ({
      name: tool.name,
      description: typeof tool.description === 'string' ? tool.description : '',
    }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
}

export function mcpToolNames(tools, serverName) {
  return mcpTools(tools, serverName).map(tool => tool.name)
}
