<sub>English | [简体中文](README.zh.md)</sub>

<p align="center">
  <img src="icon.svg" width="72" alt="Capability inventory icon">
</p>

<h1 align="center">Capability Inventory</h1>

Capability Inventory is a web plugin for DeepSeek Harness (DSH). It shows what DSH gives the model—tools, skills, MCP servers, `AGENTS.md` instructions, and system prompts—so you can see what is active and where it comes from. You can also turn tools and skills off and manage MCP servers.

## Installation

The plugin is installed from GitHub. After installing it, reload or restart DSH and open **Capability inventory** in the sidebar.

### From the DSH Web interface

1. Open the **Plugins** page.
2. Click **Add plugin**.
3. Enter the Git address `https://github.com/dougen/capability-inventory`.
4. Click **Install**, then **Enable now**.
5. Reload or restart DSH if prompted.

### From the command line

```powershell
dsh plugin --profile web add https://github.com/dougen/capability-inventory
```

Replace `web` with your target profile name if it differs. Restart DSH Web after installation.

## Interface preview

**Global capability inventory**: browse skills, MCP servers, `AGENTS.md` files, tools, and other injections by category. Each card shows its status and switch.

<img src="docs/screenshots/inventory.png" width="720" alt="Global capability inventory">

**Tool details**: click **View** on a tool card to open read-only details with basic information, the full description, and top-level parameters.

<img src="docs/screenshots/tool-detail.png" width="420" alt="Tool details">

**Other injections**: read-only cards for system prompt sections and dynamic contexts, each with a **View** button.

<img src="docs/screenshots/injections.png" width="720" alt="Other injections">

**Global MCP**: add a global MCP server through the form, including transport, tool loading mode, and timeouts.

<img src="docs/screenshots/mcp-server-dialog.png" width="420" alt="Add a global MCP server">

## Requirements

- **Plugin version**: 1.4.0.
- **DSH version**: 0.3.0-rc.4. This release is built and verified against that version; earlier versions are not supported.
- **Runtime**: the DSH Web interface. The plugin runs inside DSH and needs no separate service or database. It uses the Node.js runtime required by DSH (0.3.0-rc.4 requires Node.js 24.22.3 or later in the 24.x line, or 26.13.1 and later). Verified on Windows with Node.js 26.14.0.
- **Project MCP**: local commands must be runnable on this machine, and HTTP addresses must be reachable from it.

## Features

### Capability inventories

Open **Capability inventory** in the left sidebar for the global inventory; the **Capability inventory** tab in a session shows the session inventory scoped to its working directory, project root, and agent.

Cards show the name, status, and source. Click **View** on a tool card to read its full name, category and source, current status, description, and top-level parameters with their type, required state, and declared constraints; descriptions keep their original line breaks, and only top-level parameters are shown. Prompts and injected content load on demand when you click **View**. The session inventory keeps every registered skill: when the current agent has no `skill` tool, model-invocable skills appear with a read-only off switch, and enabled ones are marked **Not injected into this session**. This only affects display and leaves saved settings unchanged.

### Switches and MCP management

Tools and skills can be turned on or off. A disabled tool is no longer offered to the model and remains visible as **Disabled**. A disabled skill keeps its definition but is excluded from skill catalogs and cannot be called through `skill` or `/<name>`. Global switches apply to all projects, while project switches affect only project-level skills in that project; a project switch is locked off when a skill with the same name is disabled globally.

Global MCP servers can be added, edited, enabled, disabled, or deleted; DSH handles connections and authorization. Inherited entries from the profile can also be managed, but not deleted here.

Project MCP servers are managed in the session inventory and stored in `.dsh/mcp.json` at the project root. They support local commands and HTTP addresses, credential references, and copying from another project. Configurations require approval; a project server with the same name overrides the global one, and sessions in the same project share a connection. OAuth is not supported yet.

### AGENTS.md and other injections

`AGENTS.md` can be viewed, edited, undone, saved, or cleared in a dialog, or enabled and disabled with its switch. Turning it off renames the file to `*.capinv-disabled` and keeps its content; instructions already in session history are not rewritten.

**Other injections** is read-only and shows the current system prompt, dynamic contexts, and runtime reminders.

## Where data is stored

- `data/capability-inventory/config.json` under the current DSH configuration: tool and skill switches, and project MCP approvals.
- `.dsh/mcp.json` at the project root: project MCP definitions.
- Global MCP: Settings entries added or edited through the plugin are written to `cordis.patch.yml` in the current configuration; MCP server rows declared directly in that file are edited, switched, or removed in place. DSH manages their connections.

After the plugin is removed, tool and skill filtering stops and project MCP connections close; the project's `.dsh/mcp.json` is kept.
