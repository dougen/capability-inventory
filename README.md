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

**Other injections**: read-only cards for system prompt sections and dynamic contexts, each with a **View** button.

<img src="docs/screenshots/injections.png" width="720" alt="Other injections">

**Global MCP**: add a global MCP server through the form, including transport, tool loading mode, and timeouts.

<img src="docs/screenshots/mcp-server-dialog.png" width="420" alt="Add a global MCP server">

## Requirements

- **Plugin version**: 1.2.0.
- **DSH version**: 0.3.0-rc.4. This release is built and verified against that version; earlier versions are not supported.
- **Runtime**: the DSH Web interface. The plugin runs inside DSH and needs no separate service or database. It uses the Node.js runtime required by DSH (0.3.0-rc.4 requires Node.js 24.22.3 or later in the 24.x line, or 26.13.1 and later). Verified on Windows with Node.js 26.14.0.
- **Project MCP**: local commands must be runnable on this machine, and HTTP addresses must be reachable from it.

## Features

### View capability inventories

Open **Capability inventory** in the left sidebar for the global inventory. It lists DSH built-in tools, plugin tools, global skills, global MCP servers, user-level `AGENTS.md` files, and other system prompt content. Open the **Capability inventory** tab in a session for the session inventory. It follows that session's working directory, project root, and agent, and shows the tools, skills, MCP servers, instructions, and runtime reminders in effect.

The session inventory keeps every registered skill on the list. When the current agent does not expose the `skill` tool, an enabled model-invocable skill is shown with a read-only off switch and **Not injected into this session**. This is a display state: the saved skill setting is unchanged, and a mode with the `skill` tool shows it as active again.

Cards show only the name, status, and source. System prompt sections, dynamic contexts, runtime reminders, Skill prompts, and similar content are not loaded with the list. Click **View** to read them in a read-only dialog when needed.

Skill cards also have **View**. A local file-backed Skill shows its complete `SKILL.md` as plain text, including frontmatter. A runtime or dynamically composed Skill shows the content supplied by its provider and is marked as dynamic. A Skill stored on another execution host is marked as remote and shows the provider's parsed body. Content is read once when the dialog opens; viewing never edits or enables the Skill.

### Turn tools and skills on or off

Each tool card has a global switch. When off, the tool is removed from later model requests and calls to it are rejected. The card stays visible as Disabled.

Skills have Global and Project sections. Turning a skill off hides it from the model without deleting its definition. Global switches apply to every project; project switches affect only project-level skills in that project. A disabled skill is left out of later skill catalogs, cannot be loaded with the `skill` tool, and cannot be called with `/<name>`. If a skill with the same name is disabled globally, its project switch appears locked off.

### Manage global MCP

Global MCP servers apply to every session. You can add, edit, enable, disable, and delete servers. Enter a name, a local command or HTTP address, arguments, environment variables, headers, timeouts, and a tool loading mode, or edit the JSON directly.

Global cards cover both sources: servers added or edited through the form are stored in DSH Settings (`mcp-manager`); MCP server rows already declared in the profile's `cordis.patch.yml` (both `@deepseek-ai/dsh-mcp-manager/server` rows and `@deepseek-ai/dsh-mcp-client` rows) also appear as global cards with the same enable, disable, edit, and delete actions.

DSH handles connecting, reconnecting, and account authorization. Inherited entries from a higher configuration layer can be edited or disabled here, but not deleted.

### Manage project MCP

Use the session capability inventory to manage MCP servers that belong to the current project. Definitions are stored in `.dsh/mcp.json` at the project root—the nearest parent of the working directory that contains `.git`, or the working directory itself if there is none.

- Local commands (`stdio`) and HTTP addresses (`streamable-http`) are supported. Environment variables, arguments, and headers can reference credentials already saved in DSH.
- Every configuration must be approved. Saving in the plugin authorizes the configuration just written. If the file is changed outside the plugin, approve it again.
- A project server with the same name as a global server overrides the global one. Disabled, unapproved, or failing servers never fall back to the global server automatically. Deleting the project server restores the global one. Sessions in the same project share one approved connection, and its tools and instructions are exposed only to sessions that belong to that project.
- **Copy from existing MCP** copies a project-level server configured in another project. It is unavailable if the current project already has that name or the source is invalid. Copying writes and approves the server in the current project and leaves other projects unchanged.
- Project MCP does not support OAuth sign-in yet; use headers or credential references. An invalid server shows **Invalid configuration** on its card; open **Edit** for details.

### Manage AGENTS.md and other injections

`AGENTS.md` cards can be turned on or off and opened in a dialog to view, edit, undo, save, or clear the file. Turning a file off renames it to `*.capinv-disabled`; turning it on restores the original name. The content is kept. Clearing asks for confirmation, and saving writes the file. Instructions already recorded in a session are not rewritten; DSH decides when to reload the file for later use.

**Other injections** is read-only. It shows current system prompt sections, dynamic contexts, and runtime reminders. System prompt sections and dynamic contexts are read from what is currently in effect. Runtime reminders show every injected message of each source type in the session log.

## Where data is stored

- `data/capability-inventory/config.json` under the current DSH configuration: tool and skill switches, and project MCP approvals.
- `.dsh/mcp.json` at the project root: project MCP definitions.
- Global MCP: Settings entries added or edited through the plugin are written to `cordis.patch.yml` in the current configuration; MCP server rows declared directly in that file are edited, switched, or removed in place. DSH manages their connections.

After the plugin is removed, tool and skill filtering stops and project MCP connections close; the project's `.dsh/mcp.json` is kept.
