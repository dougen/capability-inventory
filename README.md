# Capability inventory

Capability inventory is a Web plugin that shows what DSH automatically injects into model context. It is a read-only inventory, except for project-level MCP servers, which the plugin owns and manages.

## Where to find it

- **Capability inventory** in the left navigation, below **Plugins** and above **Automated tasks**, opens the **Global capability inventory**. It shows tools registered on the host (split into DSH built-in tools and plugin tools), global skills, global MCP servers, user-global `AGENTS.md` sources, and other system-prompt contributions that can be determined without a session.
- **Capability inventory** in a session’s View tabs, after **Trajectory**, opens the **Session capability inventory**. It follows that session’s working directory, project root and Agent instance, and reflects the session log for injected instructions and runtime reminders.

Every inventory row has only a name, an effective status and a source category/path. Descriptions, tool schemas, skill bodies, instruction text and prompt sections are never included in inventory responses.

## Project MCP

Add project MCP servers from the session inventory. Definitions live in the current project root at `.dsh/mcp.json`:

```json
{
  "mcpServers": {
    "local-tools": {
      "transport": "stdio",
      "command": "node",
      "args": ["tools/server.mjs"],
      "enabled": true
    }
  }
}
```

The project root is the nearest ancestor containing `.git`, or the working directory when none exists. `stdio` and `streamable-http` are supported, including `${credential:REF}` templates in transport strings. A server must be authorized for its exact configuration fingerprint. Saving from the plugin UI authorizes the configuration it wrote; changes made outside the UI require authorization again. Authorizations are stored only in the active profile’s `data/capability-inventory/config.json`.

Project entries override a global MCP server with the same name for sessions inside that project. Disabling, leaving unauthorized or failing never falls back to the global server silently. Removing the project entry restores the global server. One trusted configuration is shared by all sessions in that project, and its tools and instructions are published only to Agents whose working directory belongs to the project.

## Scope and limits

- Skills: the registry exposes winning candidates. Shadowed or invalid skills dropped by a provider are not listed. The session page reflects the current model-facing skill policy.
- Tools: built-in versus plugin attribution is name-based; the registry does not expose the owning plugin package. MCP tools are listed under their MCP server.
- On-demand MCP tools are listed when known; the plugin does not start temporary probes just to enumerate names.
- `AGENTS.md`: the session page uses durable injection records and marks disk changes, but DSH remains responsible for when it refreshes instructions. Already-injected history is never rewritten.
- Project MCP does not support OAuth yet; use headers or credential templates. Changing a project MCP tool set affects later model requests, not old tool results.
- Runtime OAuth for global MCP is shown as a status. The inventory never displays content.

## Configuration

The plugin has no user options in DSH composition files. Its only own file is the profile-scoped authorization store. Removing the plugin stops project connections and leaves project files untouched.
