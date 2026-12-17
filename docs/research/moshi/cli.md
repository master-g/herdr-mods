# Moshi 本地 CLI（moshi-hook）调研

日期 2026-12-03。对象 `/opt/homebrew/bin/moshi` → `moshi-hook` 0.4.72（Homebrew tap `rjyo/moshi`）。
官方文档原文已存到 `raw/hook-docs/`（来自 <https://github.com/rjyo/homebrew-moshi/tree/HEAD/docs>：`api.md`、`hooks.md`、`usage.md`）。

## 结论

给桌面侧栏用的数据，最好的来源不是 CLI 本身，而是 `moshi-hook serve` 常驻进程开的本地网关
`http://127.0.0.1:24543`（只接受本机同一用户的连接，不要 token）。它已经能读 Herdr App
（`kind: "hc"`，即 herdr-core），对每个 agent 窗格给出 `agentStatus`（working/blocked/done/idle/unknown）、
`model`、`contextRemaining`（上下文剩余百分比）、`statusChangedAt`、`turnEndedAt`、`title`（会话标题）；
`/events` WebSocket 还能推送 `usage`（各 agent 限额窗口）、`agentStatus.pendingApproval`（某一个会话的待批准工具调用；全部 agent 的队列在 `POST /v1/agents/inbox`）、
`metrics`（CPU/内存/网络/磁盘）。CLI 里能直接用的只读命令是 `usage`、`context`、`cwd-list --json`、
`status --json`、`probe --json`。我们仓库的 Agent Usage 小组件已在用 `moshi usage`，所以新增价值在
agent 状态树、待批准队列和收件箱（inbox）。

## 运行规则

只运行了只读命令；`moshi`（无参数会启动本地 Web 客户端）、`doctor`（可能修复配置）、`notify`、`ask`、`job`、
`pair`/`unpair`、`install`/`uninstall`、`set <key> <value>`、`usage --sync`、`update`、`service install/restart`、
`servers kill`、`e2ee enable/disable/rotate`、`host setup/revoke/enable-ssh`、`osewa enroll`、`serve` 都只读了帮助。
另外对网关发了五次 GET（`/v1/version`、`/v1/muxes`，以及 `/v1/workspaces` 三次：不带参数、`mux=herdr:drafts`（422）、`mux=hc`），文档写明这些是只读查询；没有发任何 POST。
下文输出里的邮箱、主机 id、账户 id、会话 id、路径已脱敏或截断。

## 子命令一览

| 子命令 | 作用 | 是否运行 | 输出要点 |
|---|---|---|---|
| `usage` | 读各 agent 本地凭据/缓存和只读额度接口，打印限额 JSON；`--sync` 才上传 | 运行（不带 `--sync`） | 见下 |
| `context` | 当前终端上下文（tmux/herdr/herdr-core/zellij/shell），含 agent 状态和斜杠命令表 | 运行 | 见下 |
| `cwd-list [--json] [--limit n]` | 从 Claude/Codex/Cursor 本地记录里取最近工作目录 | 运行 | `[{cwd, sources[], lastUsed}]` |
| `status [--json]` | 配对状态、各 agent hook 安装状态 | 运行 | `paired, hostId, displayName, baseUrl, secretStore, socketPath, logPath, e2ee.policy, hooks[{target,status: current/stale/not_found, path, missing[]}]` |
| `probe [--json]` | 探测本地守护进程 | 运行 | `{installed, running, gateway, version, hostId, e2ee}` |
| `e2ee status [--json]` | 端到端加密状态 | 运行 | `{"policy":"off"}` |
| `osewa status` | osewa（Moshi 自带的终端服务）状态 | 运行 | `{installed, path, build, running, port, platform}` |
| `service status` | launchd 服务状态 | 运行 | launchctl print 原文（running、pid） |
| `set`（无参数） | 列出全部设置 | 运行 | 每行 `名称 值 说明` |
| `version` | 版本 | 运行 | `moshi-hook 0.4.72` |
| `logs [-n N] [-f]` | 守护进程日志 | 未运行（可能含个人信息，非必要） | — |
| `servers` | 探测本机 HTTP 开发服务器（给 SSH 预检用） | 未运行 | 文档 api.md §5 |
| `doctor [--json] [-y]` | 按功能检查本机是否可用，并能修复 | 未运行（会修复） | — |
| `ask` | 在手机上问是/否或多选题，阻塞到回答；退出码 0/1/3/4 | 未运行（会推送） | — |
| `notify` | 往 Moshi 收件箱发通知 + 推送 | 未运行 | — |
| `job start/update/end` | 长任务作为收件箱里的实时进度行 | 未运行 | — |
| `install`/`uninstall [--target …] [--local]` | 写/删 20 种 agent 的 hook 配置 | 未运行 | 支持 claude, codex, opencode, gemini, antigravity, cursor, kimi, qwen, qoder, droid, copilot, amp, devin, grok, omp, pi, omo, jcode, goose, hermes |
| `pair`/`unpair`/`host setup|list|revoke|enable-ssh` | 配对与 SSH 访问 | 未运行 | — |
| `serve` | 守护进程：Unix socket + 到 Moshi 的 WebSocket + 本地网关 | 已由 launchd 运行 | — |
| `update`、`service install/restart/uninstall` | 自更新、服务管理 | 未运行 | — |
| 无参数 `moshi` / `moshi .` | 在 `127.0.0.1:24544` 起本地 Web 客户端 / 为当前目录开 tmux 会话 | 未运行 | — |

## 输出样例（已脱敏、截断）

`moshi usage`（6 个账户，每项结构相同）：

```json
[
  {
    "accountId": "codex:<redacted>",
    "accountLabel": "<plan> (<redacted>)",
    "agent": "codex",
    "hostName": "<host>",
    "capturedAt": "2026-12-03T18:15:10+08:00",
    "windows": [{ "label": "7d", "usedPercentage": <n>, "resetsAt": "<ISO time>" }],
    "cost": { "currency": "USD", "windows": [
      { "label": "today", "startsAt": "…", "endsAt": "…",
        "tokens": { "input": <n>, "cacheRead": <n>, "cacheCreation": <n>, "output": <n> },
        "totalTokens": <n>, "pricingComplete": false,
        "models": [{ "model": "…", "tokens": { … }, "totalTokens": <n> }] },
      { "label": "7d", … } ] }
  },
  { "agent": "claude-code", "windows": [{ "label": "7d", "usedPercentage": <n>, "resetsAt": "…" },
                                        { "label": "Fable", "usedPercentage": <n>, "resetsAt": "…" }], "cost": { … } },
  { "agent": "grok",        "windows": [{ "label": "7d", "usedPercentage": <n>, "resetsAt": "…" }] },
  { "agent": "antigravity", "windows": [{ "label": "Claude+GPT 5h", "usedPercentage": <n> },
                                        { "label": "Gemini 5h", "usedPercentage": <n>, "resetsAt": "…" }, … ] },
  { "agent": "zai",         "windows": [{ "label": "5h" }, { "label": "7d" }, { "label": "MCP" }] },
  { "agent": "kimi",        "windows": [{ "label": "5h" }, { "label": "7d", "usedPercentage": <n> }] }
]
```

`cost`（按天/7 天的 token 用量和分模型明细）只在 codex 和 claude-code 上出现。窗口 `label` 不统一
（`5h`、`7d`、`Fable`、`Gemini 5h`、`MCP`），`resetsAt` 可缺省。

`moshi context`（在 Herdr App 窗格内运行；`commands` 有 24 项，此处截断）：

```json
{
  "kind": "hc",
  "mux": { "pane": "t10", "title": "<pane title>", "sessionLabel": "drafts" },
  "agent": {
    "name": "claude", "status": "working", "source": "claude", "modelName": "opus-5-5",
    "session": "<session id>", "sessionKind": "id", "pane": "t10",
    "commands": [
      { "name": "clear", "description": "Clear conversation history", "openTerminalOnRun": false },
      { "name": "compact", "description": "Summarize and compact the conversation", "inputHint": "[instructions]", "openTerminalOnRun": true }
    ]
  },
  "cwd": "<cwd>"
}
```

`moshi cwd-list --json --limit 5`：`[{"cwd":"<path>","sources":["claude","codex"],"lastUsed":1796292912}, …]`（`lastUsed` 是 Unix 秒）。

`moshi set`（节选）：`host-metrics on`、`mute-push off`、`suppress-push-without-mux on`、`suppress-push-while-unlocked off`、
`suppress-nested-agent-push off`、`usage-collection on`（默认约每分钟采集并上传，见 api.md）、`inline-visuals on`、`mata on`。

## 本地网关（moshi-hook serve，127.0.0.1:24543）

`GET /v1/version` 实测：

```json
{"version":"0.4.72","protocolVersion":1,"hostname":"<host>","capabilities":["events.watch.workspaces","events.watch.agent-status","events.watch.usage","events.watch.metrics","approvals.answer","approvals.choice","agents.mute","workspaces.layout","workspaces.cycle","transcripts.v2","terminal.prompt","terminal.keys","files.v1", "…"]}
```

`GET /v1/muxes` 实测：`{"muxes":[{"id":"herdr:default","kind":"herdr","session":"default","running":true,"active":true},{"id":"tmux","kind":"tmux","running":false},{"id":"hc","kind":"hc","running":true}]}`。
`hc` 就是 Herdr App 的 herdr-core 服务。

`GET /v1/workspaces?mux=hc` 实测：4 个工作区，字段如下（与 api.md 文档一致）：

- 顶层：`kind`、`capabilities{paneList, paneFocus:"exact", mutations:[create,close,rename,move,launch,worktree], seen}`、`groups[]`
- group（工作区）：`id, label, focused, agentStatus, statusChangedAt, statusChangedAtApprox, git, worktree, children[]`
- child（标签页）与 pane（窗格）：`id, label, focused, cwd, command, agent, agentStatus, sessionId, title, model, contextRemaining, statusChangedAt, statusChangedAtApprox, turnEndedAt, paneCount, agentPaneCount, panes[]`；herdr-core 的子 agent 窗格另有 `depth`

窗格实测片段：`{"agent":"antigravity","agentStatus":"working","model":"<model>","contextRemaining":<1..100>,"statusChangedAt":<Unix 秒>}`。

文档里还有 `seenAt`（任一 Moshi 客户端最后打开该会话的时间）和 `depth`（herdr-core 子 agent 的缩进层级），本次实测返回里没有出现，只算文档字段。

文档还给出这些只需读的接口（未调用，均出自 `raw/hook-docs/api.md`）：

- `GET /events`（WebSocket）：发 `{"watch":{"workspaces":true,"agent":{source,session},"usage":true,"metrics":true}}` 后，
  服务端在内容变化时推送 `workspaces`（静止 5 s 一次，hook 事件后 1 s）、`agentStatus`（250 ms：`status, modelName, statusChangedAt, title, contextRemaining, commands, ephemeral.lines`（正在做什么的最后一行屏幕文字）, `planMenu`, `pendingPrompt`, `pendingApproval{actionId,title,message,toolName,openedAt}`, `promptSuggestion`）、
  `usage`（同 `moshi usage`，只读本地，不经 Moshi 服务器，未配对也能用）、`metrics`（每 2 s：cpu.percent/cores、memory、load、network、top3 程序、disks）。
- `POST /v1/agents/inbox`：按「blocked → done 未看 → working → 其他」排好的 agent 列表，每项 `placeKey, mux, source, sessionId, tabId, paneId, title, project, status, statusChangedAt, turnEndedAt, seenAt, unseen, pending, approval{actionId,title,message,toolName,openedAt,expiresAt,options}, muted, model, contextRemaining, branch`。文档说不读 transcript，但它是 POST 且会被转发，本次没调用。
- 写操作（侧栏若要交互才用）：`POST /v1/approvals/answer`（批准/拒绝）、`/v1/questions/answer`、`/v1/plans/answer`、`/v1/agents/mute`、`/v1/agents/seen`、`/v1/prompt`、`/v1/workspaces/focus`。

## 能喂给桌面侧栏的数据

| 侧栏需求 | 来源 | 字段 |
|---|---|---|
| 各 agent 限额窗口 | `moshi usage` 或 `/events` 的 `usage` | `agent, accountLabel, windows[{label, usedPercentage, resetsAt}], capturedAt`；codex/claude 另有 `cost.windows[{label, totalTokens, models[]}]` |
| agent 会话状态列表 | `GET /v1/workspaces?mux=hc` 或 `/events` 的 `workspaces` | `agentStatus, agent, model, contextRemaining, title, statusChangedAt(+Approx), turnEndedAt, cwd, command, git/worktree` |
| 「完成未看」标记 | 同上 + `seenAt`（文档字段，未实测到） | `turnEndedAt > seenAt` 视为 Done 未读（文档规定的判法）；`seenAt` 只在某个客户端 POST `/v1/agents/seen` 后才有，侧栏要自己记已读或也调这个接口 |
| 待批准/待回答队列 | 全部 agent 的队列：`POST /v1/agents/inbox`（`pending: approval/question/plan`，前 16 项带 `approval{actionId,title,message,toolName,openedAt,expiresAt,options}`）。单个会话：`/events` 的 `agent` watch 一次只盯一个 `{source, session}`，给 `pendingApproval` / `pendingPrompt` / `planMenu` | 文档说 inbox 的 `approval`「与树行相同」，但 `/v1/workspaces` 的文档和实测（当时无待批准项）都没出现该字段，所以没有确认过的只读 GET 能拿到全量队列 |
| agent 在做什么 | `agentStatus.ephemeral.lines` | 最后一行状态文字，250 ms 刷新 |
| 本机负载 | `/events` 的 `metrics` | `cpu.percent, memory.used/total, network.rx/txBytesPerSec, disks[]` |
| 最近项目 | `moshi cwd-list --json` | `cwd, sources, lastUsed` |
| hook 健康 | `moshi status --json` | `hooks[{target, status, missing}]` |

## 限制

- 网关字段来自 0.4.72 实测和同版本文档；文档自己说按 `capabilities` 选接口，不要按版本号判断。
- `GET /v1/workspaces` 不带 `mux` 时解析到 `herdr:default`（独立 herdr 服务），要看 Herdr App 必须带 `mux=hc`。
- 网关只在 `moshi-hook serve` 运行时可用；Herdr App 用户不一定装了 moshi-hook，侧栏需要在缺失时退化。
- `usage-collection on` 时守护进程约每分钟调用各 agent 的账户接口并上传快照；手动 `moshi usage` 不上传。
- `agentStatus`、`pendingApproval` 依赖各 agent 装了 moshi 的 hook（`status --json` 里 `current` 的才完整）。
