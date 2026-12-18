# Capability inventory

Capability inventory is a Web plugin that shows what DSH automatically injects into model context, with skill switches at global and project scope and MCP management for both scopes. Project-level MCP servers are defined, authorized, connected and isolated per project by the plugin.

## Where to find it

- **Capability inventory** in the left navigation, below **Plugins** and above **Automated tasks**, opens the **Global capability inventory**. It shows tools registered on the host (split into DSH built-in tools and plugin tools), global skills, global MCP servers, user-global `AGENTS.md` sources, and other system-prompt contributions that can be determined without a session.
- **Capability inventory** in a session’s View tabs, after **Trajectory**, opens the **Session capability inventory**. It follows that session’s working directory, project root and Agent instance, and reflects the session log for injected instructions and runtime reminders.

Every inventory row has only a name, an effective status and a source category/path; list responses never include descriptions, tool schemas, skill bodies, instruction text or prompt text. Cards under **Other injections** offer a **View** button that loads the item’s current injected text on demand into a read-only dialog, with no edit, undo, save or clear actions.

## Skill switches

The Skills tab is split into Global and Project sub-tabs, and every skill card has a switch in its top-right corner. Turning a skill off hides it from the model without deleting its definition; the card stays in the inventory with the Disabled status.

- All plugin settings live in the active profile's `data/capability-inventory/config.json`.
- Global switches live in its `disabledSkills` array and apply to every project in that profile.
- Project switches live in its `projectDisabledSkills` map, keyed by project root, and affect only project-sourced skills inside that project.
- A disabled skill is omitted from the model-facing catalog, cannot be loaded through the `skill` tool, and cannot be invoked by `/<name>`. Changes take effect on subsequent model steps.
- Disabling a name globally applies in every project; a project-sourced skill disabled that way shows its project switch locked off.

## Global MCP

The Global sub-tab under MCP supports adding, editing, enabling, disabling and deleting global MCP servers, using the same form, dialog and card components as project MCP.

- **Add server**: enter a name, transport (`stdio` or `streamable-http`), command or URL, arguments, environment, headers, timeouts and tool loading; the Advanced tab edits the raw JSON directly.
- **Enable / disable**: toggles the native entry’s `enabled` flag; DSH’s mcp-manager handles connecting, disconnecting and reconnecting.
- **Edit / delete**: updates native entries or removes entries defined in this profile, checking concurrent changes through the Settings revision.
- Entries inherited from a host composition layer can be edited or disabled. Settings overrides cannot remove lower-layer entries, so their cards are marked inherited and cannot be deleted here.
- Global definitions are written through DSH’s native `mcp-manager` Settings into the profile’s `cordis.patch.yml`; DSH owns connection, reconnection and OAuth. The plugin keeps no separate copy of global configuration.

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

The project MCP header’s **Copy from existing MCP** action lists the project-level MCP servers configured in other projects and copies the chosen one into the current project. The configuration is written to the current project’s `.dsh/mcp.json` and authorized automatically. A source is unavailable when the current project already has a server with the same name or when the source configuration is invalid; existing configurations are never overwritten, and other projects stay unchanged.

An invalid project server shows only the “Invalid configuration” status on its card; the detailed validation error appears inside its edit dialog.

## Scope and limits

- Skills: the registry exposes winning candidates. Shadowed or invalid skills dropped by a provider are not listed. The session page reflects the current model-facing skill policy.
- Skill switches filter later catalogs, loads and direct invocations; catalogs already in session history and bodies already loaded are not rewritten.
- Tools: built-in versus plugin attribution is name-based; the registry does not expose the owning plugin package. MCP tools are listed under their MCP server.
- Tool cards have a global switch. Turning a tool off removes it from later model requests’ tool declarations and denies calls, while the card stays listed as Disabled. The reserved `run_code` entry cannot be hidden by a restriction and is blocked by an execution guard instead.
- On-demand MCP tools are listed when known; the plugin does not start temporary probes just to enumerate names.
- `AGENTS.md`: the session page uses durable injection records and marks disk changes, but DSH remains responsible for when it refreshes instructions. Already-injected history is never rewritten. AGENTS.md cards can be switched on/off and opened in a dialog to view, edit, undo, save or clear; switching off renames the file to `*.capinv-disabled`, switching on restores the original name, clearing asks for confirmation, and saving writes the empty file.
- Other injections: system prompt sections and runtime contexts are read from the current prompt assembly; runtime reminders show every injected message of that source kind from the session log in a read-only view.
- Project MCP does not support OAuth yet; use headers or credential templates. Changing a project MCP tool set affects later model requests, not old tool results.
- Global MCP is owned by DSH’s native mcp-manager; its OAuth status is display-only here, and the inventory never displays content.

## Configuration

The active profile's `data/capability-inventory/config.json` stores project MCP approvals, globally disabled skills, project-disabled skills, and globally disabled tools; the project root's `.dsh/mcp.json` stores project MCP definitions. Global MCP definitions are written by the plugin through DSH’s Settings API into `mcp-manager.servers` in the profile’s `cordis.patch.yml`. Removing the plugin stops project connections and switch filtering while leaving project files untouched.
