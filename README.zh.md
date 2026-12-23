<sub>[English](README.md) | 简体中文</sub>

<p align="center">
  <img src="icon.svg" width="72" alt="能力清单图标">
</p>

<h1 align="center">能力清单</h1>

能力清单是 DeepSeek Harness（DSH）的 Web 插件，用来查看 DSH 交给模型的内容：工具、Skill、MCP 服务、`AGENTS.md` 指令和系统提示。你可以看到哪些能力正在生效、来自哪里，也可以关闭不需要的工具或 Skill，并管理 MCP 服务。

## 安装

插件从 GitHub 安装。安装完成后，重载或重启 DSH，然后在左侧导航打开 **能力清单**。

### 通过 DSH Web 界面安装

1. 打开 **插件** 页面。
2. 点击 **添加插件**。
3. 输入 Git 地址 `https://github.com/dougen/capability-inventory`。
4. 点击 **安装**，完成后点击 **立即启用**。
5. 按界面提示重载或重启 DSH。

### 通过命令行安装

```powershell
dsh plugin --profile web add https://github.com/dougen/capability-inventory
```

如果使用其他 profile，请把 `web` 替换为实际的 profile 名称。安装完成后重启 DSH Web。

## 界面展示

**全局能力清单**：按分类查看 Skill、MCP、`AGENTS.md`、工具和其他注入，卡片上显示状态和开关。

<img src="docs/screenshots/inventory.png" width="720" alt="全局能力清单">

**其他注入**：以只读卡片展示系统提示段落和动态上下文，点击“查看”阅读内容。

<img src="docs/screenshots/injections.png" width="720" alt="其他注入">

**全局 MCP**：通过表单添加全局 MCP 服务，可设置传输方式、工具加载方式和超时。

<img src="docs/screenshots/mcp-server-dialog.png" width="420" alt="添加全局 MCP 服务">

## 运行要求

- **插件版本**：1.1.0。
- **DSH 版本**：0.3.0-rc.4。当前版本基于该版本开发和验证，更早版本不支持。
- **运行环境**：DSH 的 Web 界面。插件随 DSH 运行，不需要单独启动服务或数据库，使用 DSH 所需的 Node.js（0.3.0-rc.4 要求 Node.js 24.22.3 及以上的 24.x，或 26.13.1 及以上）。当前验证环境为 Windows + Node.js 26.14.0。
- **项目级 MCP**：使用本地命令时，本机要能运行对应程序；使用 HTTP 地址时，要能访问该地址。

## 功能

### 查看能力清单

左侧导航的“能力清单”打开全局清单，列出 DSH 内置工具、插件工具、全局 Skill、全局 MCP、用户级 `AGENTS.md` 和其他系统提示内容。每个会话的“能力清单”标签打开会话清单，跟随该会话的工作目录、项目根目录和当前 Agent，显示实际生效的工具、Skill、MCP、指令和运行时提醒。

卡片只显示名称、状态和来源。系统提示、动态上下文、运行时提醒、Skill 提示词等不会随列表加载，需要时点击“查看”即可在只读弹窗中阅读。

Skill 卡片也提供“查看”。本地文件型 Skill 以纯文本显示完整 `SKILL.md`，包括 frontmatter；运行时或动态生成的 Skill 显示提供者给出的内容，并标注为动态内容；位于其他执行主机的 Skill 标注为远端主机，只显示提供者解析后的正文。正文在弹窗打开时按需读取一次，查看不会编辑或启用该 Skill。

### 开关工具与 Skill

工具卡片提供全局开关。关闭后，工具会从后续模型请求中移除，调用也会被拒绝；卡片保留并显示“已停用”。

Skill 分为全局和项目两组，关闭只让 Skill 对模型不可见，不删除定义。全局开关对所有项目生效，项目开关只影响该项目的项目级 Skill。被关闭的 Skill 不会进入后续技能目录，不能用 `skill` 工具加载，也不能用 `/<名称>` 调用。同名 Skill 被全局关闭时，项目开关显示为锁定关闭。

### 管理全局 MCP

全局 MCP 对所有会话生效。可以添加、编辑、启用、停用和删除 MCP 服务，填写名称、本地命令或 HTTP 地址、参数、环境变量、请求头、超时和工具加载方式，也可以直接编辑 JSON。

全局卡片同时列出两类配置：通过表单添加或编辑的 server 保存在 DSH Settings 的 `mcp-manager` 配置中；profile 的 `cordis.patch.yml` 中已声明的 MCP 配置行（包括 `@deepseek-ai/dsh-mcp-manager/server` 行和 `@deepseek-ai/dsh-mcp-client` 行）也会出现在全局卡片中，并提供相同的启用、停用、编辑和删除操作。

连接、重连和账号授权由 DSH 负责。来自上层配置的继承条目可以编辑或停用，但不能在这里删除。

### 管理项目 MCP

在会话能力清单中管理当前项目的 MCP 服务，定义保存在项目根目录的 `.dsh/mcp.json`。项目根是离工作目录最近且包含 `.git` 的目录，找不到时使用工作目录。

- 支持本地命令（`stdio`）和 HTTP 地址（`streamable-http`）。环境变量、参数和请求头可以引用 DSH 中已保存的凭据。
- 每份配置都需要确认授权。在界面中保存会授权刚写入的配置；文件被外部修改后需要重新确认。
- 项目内与全局同名的 MCP 会覆盖全局项。停用、待授权或出错时不会自动改用全局项；删除项目项后恢复全局项。同一项目的会话共用一条已授权连接，工具和说明只提供给属于该项目的会话。
- “从已有 MCP 复制”可以复制其他项目已配置的项目 MCP。当前项目已有同名项或来源配置无效时不能复制；复制会写入当前项目并自动授权，不影响其他项目。
- 项目 MCP 暂不支持 OAuth 登录授权，请使用请求头或凭据引用。配置无效时，卡片显示“配置无效”，详细原因在编辑窗口中查看。

### 管理 AGENTS.md 与其他注入

`AGENTS.md` 卡片可以开启或关闭，也可以在弹窗中查看、编辑、撤销、保存或清空。关闭时文件改名为 `*.capinv-disabled`，开启时恢复原名，内容不会丢失；清空需要再次确认；保存会写入文件。已经进入会话历史的内容不会被改写，后续何时重新读取由 DSH 决定。

“其他注入”只读展示当前系统提示段落、动态上下文和运行时提醒。系统提示与动态上下文按当前生效内容读取；运行时提醒按来源类型展示会话中该类别的全部注入消息。

## 数据保存在哪里

- 当前 DSH 配置下的 `data/capability-inventory/config.json`：工具和 Skill 开关、项目 MCP 的授权记录。
- 项目根目录的 `.dsh/mcp.json`：项目 MCP 定义。
- 全局 MCP：通过表单新增或编辑的 Settings 条目写入当前配置的 `cordis.patch.yml`；直接在该文件中声明的 MCP 配置行就地编辑、启停或删除。连接由 DSH 统一管理。

卸载插件后不再过滤工具和 Skill，也会停止项目 MCP 连接；项目里的 `.dsh/mcp.json` 会保留。
