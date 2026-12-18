# 能力清单

能力清单是一个 Web 插件，用来查看 DSH 自动注入模型上下文的内容，并可在全局和项目两个维度开关 Skill、管理 MCP。项目级 MCP 由插件负责定义、授权、连接和按项目隔离。

## 入口

- 左侧导航的 **能力清单**，位于 **插件** 下方、**自动化任务** 上方，打开 **全局能力清单**。这里列出宿主注册的全部工具（分为 DSH 内置与插件工具）、全局 skills、全局 MCP、用户级 `AGENTS.md` 来源，以及不依赖会话即可确定的系统提示贡献。
- 每个会话的视图标签在 **轨迹** 后新增 **能力清单**，打开 **当前会话能力清单**。它跟随该会话的工作目录、项目根与 Agent 实例，并从会话日志重建实际注入的指令和运行时提醒。

清单的每一项只显示名称、生效状态和来源类别/路径，不返回描述、工具 schema、skill 正文、指令正文或提示文本。

## Skill 开关

Skills 分组分为全局和项目两个子 Tab，每张 Skill 卡片右上角都有开关。关闭只让该 Skill 对模型不可见，不删除定义，卡片仍在清单中并显示为“已停用”。

- 所有插件配置都保存在当前 profile 的 `data/capability-inventory/config.json` 中。
- 全局开关保存在该文件的 `disabledSkills` 中，对该 profile 的所有项目生效。
- 项目开关保存在该文件的 `projectDisabledSkills` 中，以项目根路径为键，只影响该项目中的项目级 Skill。
- 被关闭的 Skill 不会进入模型技能目录，不能被 `skill` 工具加载，也不能通过 `/<name>` 用户调用；改动在后续模型步骤生效。
- 全局关闭某个名称会在所有项目中生效；项目级 Skill 因此停用时，其项目开关显示为锁定关闭。

## 全局 MCP

MCP 的全局子 Tab 支持添加、编辑、启停和删除全局 MCP server，表单、弹窗和卡片继续使用与项目级相同的组件。

- **添加 server**：填写名称、传输方式（`stdio` / `streamable-http`）、命令或 URL、参数、环境变量、请求头、超时与工具加载方式；也可以通过“高级”直接编辑原始 JSON。
- **启用 / 停用**：切换原生条目的 `enabled`，由 DSH 的 mcp-manager 负责连接、断开和重连。
- **编辑 / 删除**：修改原生配置或移除本 profile 中定义的条目，并按 Settings revision 检查并发冲突。
- 继承自宿主组合层的条目可以编辑或停用；由于 Settings 的 profile 覆盖层无法移除下层条目，这类条目显示为“继承配置，不可删除”。
- 全局定义通过 DSH 原生 `mcp-manager` 的 Settings 写入 profile 的 `cordis.patch.yml`，连接、重连和 OAuth 流程由 DSH 负责；本插件不另外保存一份全局配置。

## 项目 MCP

在会话能力清单中添加项目 MCP server。定义保存在项目根的 `.dsh/mcp.json`：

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

项目根是最近包含 `.git` 的祖先目录，找不到时使用会话工作目录。支持 `stdio`、`streamable-http` 及传输字符串中的 `${credential:REF}` 模板。每个 server 的精确配置指纹必须获得授权；通过界面保存视为当场授权该次写入的配置，通过外部方式修改后需要重新授权。授权只保存在当前 profile 的 `data/capability-inventory/config.json`。

项目内同名条目覆盖全局 MCP。停用、待授权或失败时都不会悄悄回退到全局，删除项目条目后恢复全局。同一项目的所有会话共享一条已授权连接；工具和 instructions 只发布给工作目录属于该项目的 Agent。

项目 MCP 标题栏的“从已有 MCP 复制”会列出其他项目已配置的项目级 MCP，可选择一个复制到当前项目；配置写入当前项目的 `.dsh/mcp.json` 并自动授权。当前项目已有同名 server 或来源配置无效时该项不可选，不会覆盖已有配置；其他项目保持不变。

配置无效的项目 server 在卡片上只显示“配置无效”状态，详细校验错误显示在编辑弹窗内。

## 范围与限制

- Skills 以注册表最终生效的候选为准；被遮蔽或被上游校验丢弃的 skill 不会出现。会话页反映当前面向模型的调用策略。
- Skill 开关过滤后续的技能目录、加载和用户调用；已进入会话历史的目录或已加载正文不会被改写。
- 工具的内置/插件归属按名称判断，因为注册表不提供所属插件包名；MCP 工具归在对应 server 下。
- 工具卡片带全局开关；关闭后从后续模型请求的工具声明中移除并拒绝调用，卡片保留“已停用”状态。保留名 `run_code` 无法通过限制隐藏，通过执行守卫阻止调用。
- 按需加载的 MCP 工具只在已知时列出，插件不会为了补全名称主动启动临时探测进程。
- `AGENTS.md` 的会话页依据持久注入记录并标出磁盘差异，何时刷新仍由 DSH 原生插件决定；已经进入历史的指令不会被改写。`AGENTS.md` 卡片可开启/关闭，并在弹窗中查看、编辑、撤销、保存或清空；关闭时文件改名为 `*.capinv-disabled`，开启时恢复原名，清空前要求确认，保存后写入空文件。
- 项目 MCP 暂不支持 OAuth，请使用 headers 或凭据模板。项目工具集修改只影响后续模型请求，不会撤回旧工具结果。
- 全局 MCP 由 DSH 原生 mcp-manager 管理；其 OAuth 状态只读展示，清单不展示任何正文。

## 配置

当前 profile 的 `data/capability-inventory/config.json` 保存项目 MCP 授权、全局停用 Skill、项目停用 Skill 和全局停用工具；项目根的 `.dsh/mcp.json` 保存项目 MCP 定义。全局 MCP 定义由本插件通过 DSH 的 Settings API 写入 profile 的 `cordis.patch.yml` 中 `mcp-manager.servers`。卸载插件会停止项目连接和开关过滤，并保留项目文件。
