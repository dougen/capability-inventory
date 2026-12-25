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

**工具详情**：点击工具卡片上的“查看”，以只读弹窗查看基本信息、完整说明和顶层参数。

<img src="docs/screenshots/tool-detail.png" width="420" alt="工具详情">

**其他注入**：以只读卡片展示系统提示段落和动态上下文，点击“查看”阅读内容。

<img src="docs/screenshots/injections.png" width="720" alt="其他注入">

**全局 MCP**：通过表单添加全局 MCP 服务，可设置传输方式、工具加载方式和超时。

<img src="docs/screenshots/mcp-server-dialog.png" width="420" alt="添加全局 MCP 服务">

## 运行要求

- **插件版本**：1.5.0。
- **DSH 版本**：0.3.0-rc.4。当前版本基于该版本开发和验证，更早版本不支持。
- **运行环境**：DSH 的 Web 界面。插件随 DSH 运行，不需要单独启动服务或数据库，使用 DSH 所需的 Node.js（0.3.0-rc.4 要求 Node.js 24.22.3 及以上的 24.x，或 26.13.1 及以上）。当前验证环境为 Windows + Node.js 26.14.0。
- **项目级 MCP**：使用本地命令时，本机要能运行对应程序；使用 HTTP 地址时，要能访问该地址。

## 功能

### 能力清单

左侧导航的“能力清单”打开全局清单；每个会话的“能力清单”标签显示跟随当前工作目录、项目根和 Agent 的会话清单。

卡片展示名称、状态和来源。点击工具卡片上的“查看”，可只读查看完整名称、类别与来源、当前状态、工具说明以及顶层参数的类型、必填情况和已有约束；说明保留原始换行，参数不展开嵌套字段。提示词及注入内容点击“查看”后按需读取。会话清单保留全部已注册的 Skill：当前 Agent 没有 `skill` 工具时，模型可调用的 Skill 显示为只读关闭，已启用的标记为“当前会话未注入”。这只影响展示，不改变保存的设置。

### 开关与 MCP 管理

工具和 Skill 均可启停。工具关闭后不再提供给模型，卡片保留为“已停用”。Skill 关闭后定义不删除，但不会进入技能目录，也不能通过 `skill` 或 `/<名称>` 调用；全局开关对所有项目生效，项目开关只影响该项目的项目级 Skill，同名 Skill 被全局关闭时项目开关锁定关闭。

全局 MCP 可直接添加、编辑、启停或删除，连接与授权由 DSH 负责；profile 中继承的配置也可管理，但不能在此删除。

项目 MCP 在会话清单中管理，定义保存在项目根的 `.dsh/mcp.json`，支持本地命令和 HTTP 地址、凭据引用以及从其他项目复制。配置需确认授权；同名项目服务覆盖全局项，同一项目的会话共享连接。暂不支持 OAuth。

### AGENTS.md 与其他注入

`AGENTS.md` 可在弹窗中查看、编辑、撤销、保存或清空，也可通过开关启停。关闭时文件改名为 `*.capinv-disabled`，内容保留；已经进入会话历史的内容不会被改写。

“其他注入”只读展示当前系统提示、动态上下文和运行时提醒。

## 数据保存在哪里

- 当前 DSH 配置下的 `data/capability-inventory/config.json`：工具和 Skill 开关、项目 MCP 的授权记录。
- 项目根目录的 `.dsh/mcp.json`：项目 MCP 定义。
- 全局 MCP：通过表单新增或编辑的 Settings 条目写入当前配置的 `cordis.patch.yml`；直接在该文件中声明的 MCP 配置行就地编辑、启停或删除。连接由 DSH 统一管理。

卸载插件后不再过滤工具和 Skill，也会停止项目 MCP 连接；项目里的 `.dsh/mcp.json` 会保留。
