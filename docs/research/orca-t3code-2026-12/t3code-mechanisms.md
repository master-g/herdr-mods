# T3 Code (`pingdotgg/t3code`) 最新源码机制拆解与 2026-12-03 后增量分析

> **调研基准**
> - **源码快照**：`pingdotgg/t3code` `main` @ `a96a0ff4fcf5a390ac42b1c554ac706b67ac432b`（2026-12-17 23:52:59 -0800 / 2026-12-18T07:52:59Z）
> - **对比基线**：仓库既有调研 [REPORT.md](../REPORT.md) 与 [t3code/shipped.md](../t3code/shipped.md)（2026-12-03 采集，覆盖至稳定版 **v0.1.13** `2026-11-26` 及 12-03 前少量 nightly）
> - **Release 覆盖**：2026-12-03 以来全部 67 个 releases（稳定版 **v0.1.14 / v0.1.15 / v0.1.16** + 截至 `v0.1.17-nightly.20261218.6399` 的 211 条去重 `feat` PR），以及最近 15 个稳定版（`v0.1.2` – `v0.1.16`）
> - **拆解范式**：每项编排能力均按**四层拆解**（数据源 / 状态模型 / 交互入口 / 渲染载体与强依赖）并标注性质归属：
>   - **[CLI 脱离补课]**：因为把 agent 从原生终端 TUI 抽离进自建 GUI 而被迫重造的机制（在原生终端里跑 CLI 本就具备或由 CLI 自己处理）。
>   - **[原生 CLI 仍稀缺]**：即便直接在终端里跑原生 CLI，单终端/多标签也依然缺失的跨线程、跨仓库、跨机器或持久化编排能力。

---

## 0. 基线对照、Release 演进与近期高频痛点

### 0.1 2026-12-03 基线与 15 天内新 Release 总览

2026-12-03 既有调研（[REPORT.md](../REPORT.md)、[shipped.md](../t3code/shipped.md)）记录了 T3 Code 至 **v0.1.13**（2026-11-26）的概况，当时明确列出若干「未发布或缺失」项（如无桌面多窗口、无 Diff 行级评论直发、无统一 MCP Gateway 等）。此后仅 15 天（2026-12-03 至 2026-12-18），T3 Code 迭代了 3 个正式版与高频 6 小时 nightly（共 67 个 release、211 条去重 `feat` PR）：

| 稳定版 Tag | 发布时间 (UTC) | 规模 / 里程碑编排变化（摘要） |
|---|---|---|
| **v0.1.16** | `2026-12-12T12:02:00Z` | 1,360 changes / 143 contributors；**Thread groups (beta)**、**Thread windows 独立弹出窗口 (beta)**、**Subagents panel**、终端 `Cmd+F` 搜索、文件多行划选引用、2 GiB 大附件、Linked Environments 出 Labs、Claude fork 后台压缩、子线程唤醒调用者、Scheduled task 零 token gate 脚本与 cache-warm compact |
| **v0.1.15** | `2026-12-08T03:12:50Z` | `Cmd+Enter` 发送并跳下一线程、`Ctrl+Enter` 立即发送、T3 Connect 默认连账户下所有机器与无头主机审批、环境置顶与全端同步重命名、移动端批量 settle/snooze、`mobile-nitro` React Nitro 客户端试水、可选朗读回放 |
| **v0.1.14** | `2026-12-05T20:33:28Z` | **Labs MCP Gateway**、按 thread/project 覆盖 MCP 与 skills、**宿主机资源/负载告警并告知 agent**、可自定义侧栏行字段、无限期 Snooze、Workflows 统一单工作区决策视图、Jira Cloud 独立 tracker、多选右侧面板 Tab、iOS 切换至 `libghostty-vt` |
| **v0.1.17-nightly.*** | `2026-12-12` – `2026-12-18` | 截至 `.6399` 共 74 条 `feat` PR：**重负载 thread 跨机迁移提议**（#46872）、**蓝色 `Woke` 状态**（#55647）、**agent 自主排列侧栏 thread 行**（#45791）、PR Stacks 一键合并（#57042）、状态栏下内联展开 Background work（#57935）、终端 `BROWSER` 打开页面回流至线程浏览器（#44437）、粘贴 API Key 内联审查加密（#57906）、手机主屏交互式 Agent Widgets（#56206/#56238） |

> 附：最近 15 个稳定版时间线：`v0.1.2` (10-22) → `v0.1.3` (10-27) → `v0.1.4` (10-29) → `v0.1.5` (10-29) → `v0.1.6` (10-31) → `v0.1.7` (11-04) → `v0.1.8` (11-09) → `v0.1.9` (11-11) → `v0.1.10` (11-17) → `v0.1.11` (11-20) → `v0.1.12` (11-25) → `v0.1.13` (11-26，基线) → `v0.1.14` (12-05) → `v0.1.15` (12-08) → `v0.1.16` (12-12)。

### 0.2 近期高频痛点与回归 Issues（2026-12-01 – 2026-12-18 + 存量高票 Open Issues）

通过 `gh api` 抓取 2,055 条 open issues 及 12 月以来 835 条新增 open issues，可以清晰看到 T3 Code 架构的**主要脆弱面集中在哪里**：

1. **脱离原生 CLI 后的协议翻译与权限/工具漂移（最高频痛点）**
   - 权限模式失配：`#11458` (+30, OpenCode Auto 忽略用户权限规则反复弹窗)、`#40127` (+12, Antigravity Auto 拦截只读操作)、`#51189` (+10, Antigravity Auto 对用户 MCP 每次调用都弹窗)、`#13987` (+10, Codex turn 重置沙箱网络访问)、`#47765` (Antigravity Auto 要求审批内置 `t3_mcp_*` 工具)。
   - 工具/Skill/状态与原生 CLI 不一致：`#46244` (+8, Antigravity ACP 静默丢弃大型 MCP 工具)、`#46743` (+6, Antigravity 不读 `~/.agents/skills`)、`#28116` (+9, 不暴露已装插件)、`#58907` (外部 OpenCode 续跑后 T3 thread 不同步)、`#47153` (Claude 上下文仪表显示 1M 而非 400k autoCompact 窗口)、`#24114` (+12, OAuth token 登录的 Claude 账户不进 Limits 页)。
   - Steer/队列/回滚的适配层裂缝：`#50908` (+7, Copilot 跟进消息仍排队而非 steer)、`#49784` (+4 / 10 评论, Antigravity swarm-mode steer 顺序错位)、`#51017` (重启续跑后排队消息滞留)、`#47589` (+3, ACP 回滚需 2s+ 同步重拉进程鉴权)。
2. **多 Agent / 跨机委派与状态机结算边界**
   - 跨项目/跨机委派：`#30329` (+24, `delegate_task` 无法在另一本地项目启动子线程)、`#27004` (+23, 远端委派线程从侧栏和 Lineage 面板消失)、`#47536` (+4, Auto 线程委派跳过 worktree setup 脚本)、`#54042` (+4, Codex 父线程拒绝继续委派的 reviewer)、`#54236` (+3, `t3_worktree_handoff` 在 ACP 上误把当前 turn 当后台工作)。
   - Working / Settle 状态机泄漏：`#37275` (+13, 关闭 Working 区后 Active 列表排序错乱)、`#28659` (+10, side chat 仍在跑但父线程离开 Working)、`#58952` (子任务都结束后仍卡在 Working 不结算)、`#58794` (等待额度恢复的委派线程每 tick 重复触发 auto-settle 警告)、`#58810` (线程 settle 后关联 PR 停止更新，已合并仍显示 open)。
3. **重度 Git Checkpoint / 状态同步的性能与资源副作用**
   - `#26227` (+11 / 38 评论)：大仓库 Checkpoint 捕获撞上 30s git 超时永不收敛，并残留 `tmp_objdir-bulk-fsync-*`；`#58944` (Dropbox 目录下轮询残留 `tmp_objdir-t3code-*`)、`#59150` (项目根在 `~` 时阻断所有隔离 worktree 文件恢复)。
   - `#51069` (多实例共享单 GitHub Token 几分钟耗光每小时 API 配额)、`#58792` (`t3 thread list` 随子 agent 数线性退化全表重扫)、`#59090` (macOS 唤醒后主窗卡死而 iPhone 端可用)。

---

## 1. 架构底座（Server 控制面 / Effect-TS / Event Sourcing / 多客户端与多机同步）

T3 Code 已演进为一个完整的 **Local-First 分布式 Agent 控制面**：以 `apps/server` 为权威单写者（Effect-TS 全栈），用 SQLite WAL 做 Event Sourcing + CQRS 物化投影，经单一 WebSocket RPC 协议同步至 `apps/web`、Electron `apps/desktop`、React Native `apps/mobile` 和新一代 `apps/mobile-nitro`，并支持多台宿主机之间的 Peer-to-Peer 链接与 T3 Connect 中继。

### 1.1 Event Sourcing + CQRS Projection + Effect Outbox 底座

**归属标注**：**[原生 CLI 仍稀缺]**（提供跨会话崩溃恢复、时间轴审计、离线多端同步与副作用幂等投递，单终端 PTY 无法提供）。

- **数据源**：
  - `node:sqlite` 持久化数据库，初始化配置见 `apps/server/src/persistence/Sqlite.ts:24-113`（`WAL_SIZE_LIMIT_BYTES = 128 MiB`、`PRAGMA journal_mode = WAL`、`synchronous = NORMAL`、`checkpoint_fullfsync = ON`、`auto_vacuum = INCREMENTAL`、`busy_timeout = 5000`、`ServerOwnership.holdServerOwnershipLock` 防止 CLI 与运行中 server 并发迁移 schema）。
  - 事件存储接口 `EventStoreV2`（`apps/server/src/orchestration-v2/EventStore.ts:50-80`）封装底层 `OrchestrationEventStore`，同时维护 `CommandReceiptStore.ts` 做命令幂等回执。
- **状态模型**：
  - 领域模型定义在 `packages/contracts/src/orchestrationV2.ts`：包含 `OrchestrationV2AppThread`（L596）、`OrchestrationV2RunStatus` 10 态机（`preparing | queued | starting | running | waiting | completed | interrupted | failed | cancelled | rolled_back`，L829-841）、`OrchestrationV2ThreadShell`（L2714-2811，侧栏与列表渲染的轻量投影快照）以及 57 个 `OrchestrationV2Command`（L3535-4107）和 `OrchestrationV2DomainEvent`（L2492-2649）。
  - 中枢编排引擎 `apps/server/src/orchestration-v2/Orchestrator.ts`（20,438 行）将命令校验后原子追加事件，并同步更新 `ProjectionStoreV2`（`apps/server/src/orchestration-v2/ProjectionStore.ts:753-1241`，schema v2）以及写入 `EffectOutboxV2`（`apps/server/src/orchestration-v2/EffectOutbox.ts:405`）。
  - 外部副作用（启动 provider turn、抓 checkpoint、跑回滚、发送通知等）由异步 `OrchestrationEffectWorkerV2` / `runDaemonWithOptions`（`apps/server/src/orchestration-v2/EffectWorker.ts:833-1284`）分 lane 消费 outbox 执行，确保进程崩溃后可恢复续跑。
- **交互入口**：
  - 单一类型安全的 `WsRpcGroup`（`packages/contracts/src/rpc.ts:2770`），通过 `effect/rpc` 暴露 **281 个 `Rpc.make(...)` 端点**（`WS_METHODS`，`rpc.ts:541`），后端在 `apps/server/src/ws.ts`（5,261 行）挂载鉴权 scope（`AuthOrchestrationOperateScope`、`AuthTerminalOperateScope`、`AuthProvidersManageScope`、`AuthSettingsWriteScope`，`ws.ts:50-54`）。
  - 同步的客户端运行时 `packages/client-runtime` 被 Web / Desktop / Mobile / Mobile-Nitro 四个端复用。
- **渲染载体与强依赖**：
  - 实时增量同步通过 `ShellStream.ts` 的 `planShellResume`（`apps/server/src/orchestration-v2/ShellStream.ts:63-106`）实现三段式游标追赶：`gap === 0` 或 `<= 1000` 且载荷 `<= 8 MiB` 时直接回放事件流；`<= 512` 或超字节预算时走 `ShellChangeLog` 按变更行差量下发；否则回退至 HTTP 全量快照，并利用 `projectIdentitiesDigest`（`ShellStream.ts:137`）SHA-256 校验跳过冗余重载。
  - **强依赖**：要求所有客户端与 agent 交互都经过 T3 Server 这一中心控制面，无法像纯终端复用器那样无侵入地旁听外部裸终端。

### 1.2 多端连接、Peer-to-Peer 机器互联与 Electron 独立窗口

**归属标注**：**[原生 CLI 仍稀缺]**（多机统一目录、NAT 穿透/Tailscale 直连回退、单线程独立桌面窗口）。

- **数据源**：
  - 客户端连接路由目录与健康探测：`packages/client-runtime/src/connection/routes.ts:27-451`（区分直连 LAN / Tailscale / SSH tunnel / T3 Connect Relay 路由并支持 `mergeLearnedRoutes`），由 `EnvironmentSupervisor`（`packages/client-runtime/src/connection/supervisor.ts:341-359`）统一监督多台环境连接。
  - 服务端机器间直连：`apps/server/src/peer/PeerLinks.ts`、`PeerForwarding.ts`、`PeerThreadRelay.ts`、`PeerClientPairing.ts`（v0.1.16 PR #52140 正式出 Labs 常驻开启；PR #51174 支持通过 T3 Connect 直接配对使直连路由在 relay 故障时存活）。
- **状态模型**：
  - 每个线程在客户端都带 `ScopedThreadRef`（`environmentId + threadId`），允许侧栏、Thread Groups、搜索、Workflows 跨多台机器混合编排。
  - 远端只读/受限链接带围栏标记 `linkOriginIsFenced`（见 `apps/server/src/peer/handoff/ThreadHandoff.ts:5`）。
- **交互入口**：
  - `t3 connect` 无头主机配对、Settings → Environments（支持固定常用环境 PR #49354、全端同步改名 PR #49799）、`t3_environment_links` / `t3_environment_link` / `t3_environment_unlink` MCP 工具（`apps/server/src/mcp/toolkits/orchestrator/tools.ts:357-385`）。
  - **Thread Windows 独立窗口（v0.1.16 PR #49694, #51939）**：通过 `window.open("about:blank", name)` 配合 Electron 主进程 `DesktopWindow.ts:161-164, 438-475, 906-951` 将任意 thread 弹出为带 Files / Diffs / Terminal 的独立桌面窗口。
- **渲染载体与强依赖**：
  - 关键实现巧思：Pop-out 窗口并非新起一套 Electron renderer + WebSocket 连接，而是主窗口 renderer 直接向空 `about:blank` 窗口绘制（React Portal 共享同一份 `client-runtime` 内存态与 WS 连接），因此主进程必须显式调用 `holdBackgroundThrottlingOff(window.webContents, "thread-popouts", true)`（`DesktopWindow.ts:910`）防止主窗最小化后把所有 pop-out 窗口冻死。
  - **强依赖**：Electron `BrowserWindow` + `webContents.on("did-create-window")`；脱离桌面壳则退化为浏览器弹窗。

---

## 2. Provider / Agent 驱动层（多引擎统一抽象与「脱离 TUI 的代价」）

T3 Code 的核心赌注是「接管所有 coding agent 的协议层，把它们统一映射为结构化消息/工具卡片/审批流」。源码规模直接揭示了这一路线的工程密度。

### 2.1 十内置驱动与统一 Adapter 契约

**归属标注**：**[CLI 脱离补课]**（主体 80% 工程量是在重造原生 CLI 已有的 TUI 交互）；其中**跨 Provider 中途切换（`provider.switch`）与统一模型/上下文预算契约**属于 **[原生 CLI 仍稀缺]**。

- **数据源**：
  - 内置驱动注册表 `BUILT_IN_DRIVERS`（`apps/server/src/provider/builtInDrivers.ts:31-42`）共 10 个驱动，横跨 4 种底层通信范式：
    1. **官方 SDK 进程直连**：`ClaudeDriver` → `ClaudeAdapter.ts`（**18,043 行**），基于 `@anthropic-ai/claude-agent-sdk` 的 `query()` / `forkSession()` / `canUseTool` / `HookCallback` / `ElicitationRequest`（`apps/server/src/orchestration-v2/Adapters/ClaudeAdapter.ts:61-90`）；`CursorDriver`（`@t3tools/provider-cursor`）。
    2. **官方 App-Server JSON-RPC**：`CodexDriver` → `CodexAdapter.ts`（**11,284 行**），基于自研 `packages/effect-codex-app-server` 驱动 `codex app-server`，外加 `CodexManagedHome.ts` / `CodexManagedTokenBroker.ts` 管理多账号沙箱 HOME。
    3. **ACP 协议族（Agent Client Protocol v1, schema-v1.35.0, PR #46397）**：`packages/effect-acp` + `packages/provider-acp` 统一驱动 `AntigravityDriver`（`AntigravityAdapter.ts:1-538` + `apps/server/src/provider/acp/*`）和 `AcpRegistryDriver`（`packages/provider-acp-registry`，动态接入 Copilot / Devin / Cline / Kimi / Droid 等注册表 agent）。
    4. **专属适配包**：`OpenCodeDriver`（1.x & 2.x，`packages/provider-opencode`）、`PiDriver`（`packages/provider-pi`）、`MuseDriver`（`packages/provider-muse`）、`KiroDriver`（`packages/provider-kiro`）、`FxDriver`（`packages/provider-fx`）。
  - 驱动由 `ProviderAdapterRegistryV2`（`apps/server/src/orchestration-v2/ProviderAdapterRegistry.ts:63-155`）按 `ProviderInstanceId`（支持同一种 provider 配多个实例/账号）封装，并在 `openSession` 时做版本兼容性校验（`ModelManifest.providerCompatibility`，L91-95）和凭证切换互斥锁（`withAccess`，L135-138）。
- **状态模型**：
  - 将各家迥异的流式输出归一化为 `OrchestrationV2ProviderSession`、`OrchestrationV2ProviderThread`、`OrchestrationV2ProviderTurn`、`OrchestrationV2TurnItem`、`OrchestrationV2RuntimeRequest`、`OrchestrationV2Subagent`（`packages/contracts/src/orchestrationV2.ts`）。
  - 支持多实例历史 `providerInstanceHistory` 与运行中途切换模型/引擎（`ProviderSwitchService.ts` + `ContextHandoffService.ts` + `packages/provider-core/server/handoffBudget`，按预算裁剪历史对话再移交给新引擎）。
- **交互入口**：
  - Composer 内模型/推理强度选择器（`Ctrl+Shift+,/.` 调推理强度 PR #55478）、`t3 thread configure` CLI（PR #53148）、`t3_thread_configure` MCP 工具、Model picker 内直接新增 Provider（PR #51065）、Settings → Providers 内一键安装/登录/自动更新 CLI（PR #44023, #49783, #55152）。
- **渲染载体与强依赖（重点辨析：哪些是脱离原生终端 TUI 才被迫自建的）**：
  - 光是 `ClaudeAdapter.ts`（18k 行）+ `CodexAdapter.ts`（11k 行）就接近 **30,000 行胶水代码**，其大量模块属于典型的 **[CLI 脱离补课]**：
    - **权限与审批重造**：必须自己挂 `canUseTool` / `antigravityPermissionDisposition` / `CodexMcpElicitation` 把 CLI 内部的确认弹窗拦截成 `RuntimeRequest`，稍有偏差就会爆发 `#11458`、`#40127`、`#51189` 等大量权限失配 bug。
    - **Steer 回执与插话模拟**：为对齐原生 CLI 运行中打字插话，被迫专门写 `CodexSteerReceipts.ts`、`createAntigravityPromptSteerBoundary`（`AntigravityProtocol.ts`），仍存在 `#50908` / `#49784` 漂移。
    - **Slash 命令与 Skills 重造**：被迫为每家单独写文件系统扫描器（`ClaudeSkills.ts:910` `discoverClaudeSkills`、`AntigravitySkills.ts:289` `discoverAntigravitySkills`），还要手动解析 CLI `--append-system-prompt` / 插件目录，一旦上游改路径立刻不一致（如 `#46743`）。
    - **内部日志逆向补盲**：ACP 协议未暴露子任务和底层异常时，`AntigravityAdapter.ts:34-48, 119` 不得不直接去读 `GEMINI_HOME` 下的会话文件/日志（`AntigravityChildWork.ts`、`AntigravityTurnOutcome.ts`），Claude 则需 `ClaudeTaskOutputTail.ts` 去 tail 后台任务输出文件、`claudeAutoMemoryRollback.ts` 在回滚时顺便还原 Claude 的 auto-memory。
  - **真正属于 [原生 CLI 仍稀缺] 的驱动层亮点**：
    - **跨 Provider 上下文接力（`provider.switch` / `ContextHandoffService.ts`）**：在同一个 thread 中途从 Claude 切到 Codex/Antigravity，服务端自动按目标窗口预算打包历史与未提交状态交接。
    - **后台无感预压缩（`BackgroundCompaction.ts:48-202` + `claudePreparedCompaction.ts` + PR #53029/#52992/#53064）**：在 Claude 上利用 `forkSession` 提前在后台分支上跑完 compaction，等当前 turn 间隙无感切过去，省去前台等待压缩的卡顿；并在空闲/定时任务场景下做 `IdleCompaction.ts:32`（`beforeCacheExpires`，趁 prompt cache 还没过期前提前 compact，PR #51064）。

---

## 3. Thread / Project / Worktree 编排与 Checkpointing

这一板块是 T3 Code 相比纯终端复用器最具结构性优势的领域之一——它把「会话、Git 分支、隔离 Worktree、Turn 级文件快照与跨机迁移」绑定成了事务性实体。

### 3.1 Multi-Repo Project、Worktree 生命周期与 `t3.json` 钩子脚本

**归属标注**：**[原生 CLI 仍稀缺]**（多仓库统一隔离 worktree + setup/settle 脚本自动流转 + 共享 checkout 防误伤）。

- **数据源**：
  - 项目配置合同 `T3ProjectFile`（`packages/contracts/src/t3ProjectFile.ts:8-156`，仓库根 `t3.json`，定义 `scripts` 包含 setup/run/settle 等动作及项目级设置覆盖）。
  - VCS 抽象层 `apps/server/src/vcs/VcsDriverRegistry.ts`、`GitVcsDriver.ts`、`CheckoutCloner.ts`、`worktreeCheckoutCache.ts`、`worktreeRemoval.ts`；多仓库支持见 `apps/server/src/workspace/TaskFolders.ts`（同一项目/线程可跨多个 tracked repos 同步建隔离 worktree）。
  - 脚本执行器 `ProjectSetupScriptRunner`（`apps/server/src/project/ProjectSetupScriptRunner.ts:133-737`）与 `WorktreeSetupTracker.ts`。
- **状态模型**：
  - `OrchestrationV2ThreadShell` 绑定 `projectId`、`branch`、`worktreePath`（`orchestrationV2.ts:2717-2724`），并由 `workspaceLease.ts` 维护工作区租约（防止并发回滚/checkout 踩踏）。
  - `sharedCheckoutGuard.ts`（`apps/server/src/git/sharedCheckoutGuard.ts`）与 `CheckpointRestoreSafety.ts`（`isCheckpointRestoreIsolated`）保护共享同一 checkout 的主线程与 side chat，避免取消 setup 或回滚时误删另一线程的改动（也引入了 `#59150` 所示的边界判定问题）。
- **交互入口**：
  - 新建 thread 时选择 Worktree 模式（支持按项目自定义分支命名模板、AI 自动生成 feature branch 名 `resolveAutoFeatureBranchName` `GitManager.ts:59`）、Sidebar 工作区/分支指示、Thread details 面板（v0.1.17 PR #55767 将 machine 与 worktree 拆成独立行）、MCP 工具 `t3_worktree_handoff` / `t3_worktree_status` / `t3_worktree_list`（`apps/server/src/mcp/toolkits/worktree/tools.ts:28-63`）。
  - Git 复合动作 `GitRunStackedActionInput`（`GitManager.ts:32-34, 115-121`）：支持带流式进度的 `commit / push / create PR` 复合流，且 v0.1.17 PR #57973 支持中途停止正在进行的 push。
- **渲染载体与强依赖**：
  - 前端 `packages/client-runtime/src/state/vcs.ts`、`vcsStatuses.ts`、`vcsCommandScheduler.ts` 调度本地与远端 Git 状态轮询（本地与远端状态拆分 `includeBranchChanges` 降低开销，`GitManager.ts:123-129`）。
  - **强依赖**：仅依赖本地 `git` CLI 与文件系统工作区，**与 agent 是否跑在 GUI 中无关**——非常容易迁移到终端编排器。

### 3.2 Turn-level Checkpoint 捕获、回滚与 Thread Fork / Merge-Back

**归属标注**：**文件系统 Turn-level Checkpoint 捕获与回滚属于 [原生 CLI 仍稀缺]**（Claude/Codex 原生 CLI 的 rewind 能力碎片化且不支持跨多仓库与按 turn 任意 diff）；**对话状态同步回滚属于 [CLI 脱离补课]**（被迫调用各家私有的 `revertCodexThread` / Claude transcript 截断 / ACP 进程重启，引发 `#47589`）。

- **数据源**：
  - `CheckpointStore`（`apps/server/src/checkpointing/CheckpointStore.ts:72-122`）利用独立的 Git refs（隐藏 ref，不污染用户 branch/stash）与临时 index（`checkpointCaptureIndex.ts`）在每个 turn 前后拍摄工作区完整快照；若工作区干净则走零文件读取快速路径 `resolveCleanHead` + `captureHeadCheckpoint`（`CheckpointStore.ts:90-95`）。
  - `CheckpointDiffQuery.ts` 基于两个 `CheckpointRef` 直接生成单 turn 或全 thread 的 patch / numstat diff，并支持 `listAuthoredPaths`（`CheckpointStore.ts:114-116`）区分本 turn 改动与外部提交。
- **状态模型**：
  - 回滚服务 `CheckpointRollbackServiceV2`（`apps/server/src/orchestration-v2/CheckpointRollbackService.ts:99-114`）支持 `restoreFiles?: boolean`——即「仅回滚对话保留文件」或「对话 + 文件双回滚」，通过 `withCheckpointRestoreReservation` + `withWorkspaceLease` 串行化，并对共享工作区拒绝破坏性恢复（`reason: "shared-workspace"`，L57）。
  - Thread Fork / Side Chat / Merge Back：`ThreadForkServiceV2`（`apps/server/src/orchestration-v2/ThreadForkService.ts:52-130`）从任意稳定 run 的 `canonicalSourcePoint` 分叉出新 thread（`thread.fork`）或同 checkout 只读/并行探索的 `/side` side chat（禁止嵌套 side chat，L85-97），并通过 `thread.merge_back` 把分叉结论合回父线程。
- **交互入口**：
  - 聊天时间轴任意消息上的「Rewind / Edit from here」、「Fork from here」、输入 `/side` 开侧边讨论、Diff 面板按 turn 切换范围。
- **渲染载体与强依赖**：
  - 强依赖：大仓库下全工作区临时 index 捕获存在明显性能瓶颈（30s 超时与 `tmp_objdir` 残留，见高票 issue `#26227` 和 `#58944`）。

### 3.3 跨机器 Thread 迁移（`ThreadHandoff`，v0.1.17 重点增量）

**归属标注**：**[原生 CLI 仍稀缺]**（原生终端无法把正在进行的会话历史 + 未提交 git 改动 + 500 个子 agent 报告一键迁到另一台空闲机器）。

- **数据源**：`apps/server/src/peer/handoff/ThreadHandoff.ts:67-130` + `HandoffGit.ts` + `HandoffImport.ts`；结合 `HostResources.ts` 压力检测（PR #46872）。
- **状态模型**：单副本存活状态机（`moving` 时源端拒绝新 turn，迁移完成后变只读；失败自动释放回原端；在 turn 运行中同意迁移则等当前 turn 结束自动触发 `settle` 迁移；低权限 peer link 迁入的线程默认加围栏 `STILL_FENCED` 需本地用户 `adopt` 解封）。
- **交互入口**：Agent 通过 `t3_thread_handoff` MCP 工具（`orchestrator/tools.ts:343`）在对话里发迁移提案卡片，或宿主机过载警告自动提议（PR #46872），由用户点击接受并选择目标机器（RPC：`threadHandoffOptions / Start / Cancel / Adopt`，`rpc.ts:1075-1114`）。
- **渲染载体与强依赖**：强依赖两台机器均运行 T3 Server 并建立 Peer Link，且目标机器存在同一 `repositoryIdentity` 的项目。

---

## 4. 审批流 / Inbox / 通知 / 角标 / Working & Woke & Snooze / 排队与插话 / Thread Groups

这是 T3 Code **多 Agent 并发注意力管理**最成熟的板块，也是与 Herdr 侧边栏/状态管理最直接可对标的区域。

### 4.1 13 态注意力优先级模型、`Woke` 状态与 Working 区（Inbox 分流）

**归属标注**：**[原生 CLI 仍稀缺]**（把几十个并发 agent 压缩成「此刻谁需要我」的确定性注意力漏斗，并在视觉上让忙线程退隐、等审批线程置顶）。

- **数据源**：
  - 服务端物化的 `OrchestrationV2ThreadShell`（`orchestrationV2.ts:2714-2811`），包含 `pendingRuntimeRequest`、`pendingBackgroundTasks`、`pendingGuestMessageCount`、`blockedOnThreadWait`、`runningSubagentCount`、`latestRunQuiet`、`latestRunBackgroundWake`、`lastVisitedAt`、`settledOverride`、`snoozedUntil`、`group` 等全部信号。
  - 客户端统一投影层 `packages/client-runtime/src/state/threadStatus.ts`、`threadInbox.ts`、`threadSettled.ts`、`threadGroups.ts`——v0.1.14 PR #48707 实现了 **Web 与 Mobile 100% 共享同一套侧栏模型、shelves 和行细节逻辑**。
- **状态模型**：
  - **严格优先级解析（`resolveThreadListStatus`, `threadStatus.ts:85-110`）**：
    1. 需要人工动作最高优：`approval`（含子 agent 审批冒泡 `pendingSubagentRequest === "approval"`） > `input`（问答） / `action`（`waitsOnlyOnUserAction`, L58-69：v0.1.16 PR #51045 新增，后台等待卡在只能由用户完成的操作如登录/人工步骤） > `request`（Guest 分享访客待审批消息）。
    2. 连接异常：`connecting` / `reconnecting` / `offline`。
    3. 活跃运行：`waiting`（`blockedOnThreadWait` 等其他线程或 `idle`） > `preparing` > `working`（含 `remoteWorking`）。
    4. 终态异常：`limited`（命中额度上限，可配自动续跑） / `failed`（打开看过即消退为 `ready`，`resolveThreadListRowStatus` L113-118）。
    5. 常规态：`ready`（配合 `hasUnseenCompletion` L41-55 标记未读 Done；静默定时任务 `latestRunQuiet === true` 不标未读）。
  - **视觉退让规则（`shouldRecedeThreadListRow`, `threadStatus.ts:121-144`）**：正在干活的（`preparing/working/waiting`）以及已读且无新唤醒的 `ready` 行视觉降权变淡；唯独等输入、未读完成或 **蓝色 `Woke` 状态（v0.1.17 PR #55647）** 保持高亮。
  - **Working 区（Inbox 分流，`isThreadWorking`, `threadInbox.ts:23-38`）**：把所有正在后台忙且无需审批/回答/确认 Plan 的线程收进 Working 折叠区；一旦完成或举手需要你，立刻按 `returnedAt` 弹回 Active 顶部（`sortInboxThreadsByReturn`, L133-139）；同时支持人工或 **Agent 自主重排侧栏行**（`activeOrderKey` / `activeOrderAt`，PR #45791，`t3_thread_organize` MCP 工具，跨机带 60s `ORDER_CLOCK_SKEW_MS` 防跳动）。
- **交互入口**：
  - 可自定义侧栏行展示字段（v0.1.14 PR #42576、`sidebarRowLayout.ts`）；`Cmd+Enter` 发送并立刻跳转下一待处理线程（v0.1.15 PR #49032）；`Ctrl+Tab` 按 MRU 切换最近线程（v0.1.17 PR #36480）；快捷键切换已读/未读（PR #56430）；命令面板一键切换「Boring sidebar」（传统按项目文件夹分组视图，PR #55314）。
- **渲染载体与强依赖**：
  - Web 端 `apps/web/src/components/sidebar/SidebarThreadRow.tsx`、`SidebarChrome.tsx`、`SidebarListMarkers.tsx`。
  - **强依赖分析**：`Working / Needs you / Done / Unread / Woke / Active 弹回排序` 仅依赖「活跃状态 + 待审批/等待输入信号 + 完成时间戳 + 访问时间戳」，**完全不依赖重写 CLI 聊天框**，极适合 Herdr 侧边栏 mod 借鉴。

### 4.2 Settle（自动结算）、Snooze（定时/无限期打盹）与 Thread Groups（跨项目跨机编组）

**归属标注**：**[原生 CLI 仍稀缺]**。

- **数据源**：
  - 服务端 `ThreadSettlementService.ts`（1,145 行）监控关联 PR 状态变化（`PullRequestSyncReactor.ts`）与后台任务终结。
  - 客户端 `threadSettled.ts:76-160` + `threadGroups.ts` + `SidebarThreadGroup.tsx:127-243`。
- **状态模型**：
  - **Auto-Settle**：当线程名下创建的/手动关联的 PR 全部合并或关闭后（排除合并后才补链的历史引用，`settlementPullRequestLinks`, `ThreadSettlementService.ts:128-136`），自动派发 `thread.auto-settle` 并按需触发项目 `settleProjectScript`（如自动清 worktree / 停 dev server，槽位超时 5 分钟，L61）。用户可单线程关闭自动结算（`thread.auto-settle.set`）。
  - **Snooze 与防打扰早醒规则（`threadRaisedHandWhileSnoozed`, `threadSettled.ts:100-122`）**：支持预设时长与 **无限期 Snooze**（`INDEFINITE_SNOOZE_UNTIL`，v0.1.14 PR #39122）。精妙之处在于：**后台普通 turn 结束绝不会提前唤醒 snoozed 线程**，只有新审批、新提问（晚于 `snoozedAt`）、子 agent 请求、访客消息或新失败才会破除 snooze。有待审批或刚入队消息的线程禁止 snooze（`canSnooze`, L136-160）。
  - **Thread Groups（v0.1.16 PR #51000, #51169, #51377, #51385, #55201）**：`ThreadGroup`（`orchestrationV2.ts:577-582`）用全局唯一 `id` 跨项目、跨机器把一组关联线程（如主线 + 多个跨 repo/跨机委派子任务）聚合在一起；支持置顶整个 group、设图标/颜色/背景淡色、折叠时抬头显示**组内最紧急的线程状态**（PR #55201）以及组内关联 PR 总数（PR #51377）。Agent 也可通过 `t3_thread_group` MCP 工具自建编组（`thread/tools.ts:83`）。
- **交互入口**：侧栏右键菜单、快捷键、移动端批量选中多条线程一键 settle / snooze（v0.1.15 PR #49756）、拖拽线程到项目文件夹迁移归属（PR #53170）。
- **渲染载体与强依赖**：完全基于元数据和 PR/运行事件，无 GUI 聊天渲染强耦合。

### 4.3 审批卡片、子线程审批冒泡、Dock 角标与服务端持久化队列/插话

**归属标注**：
- **单线程权限审批卡片 & 运行中 Steer**：**[CLI 脱离补课]**（原生 CLI 在终端内直接处理确认与排队插话）。
- **子线程审批冒泡至父线程 + 服务端跨重启持久队列 + 可视化编辑/重排队列 + Dock 角标/精准推送过滤**：**[原生 CLI 仍稀缺]**。

- **数据源**：
  - 审批：`RuntimeRequestServiceV2`（`apps/server/src/orchestration-v2/RuntimeRequestService.ts:51-67`）+ `DelegatedTaskQuestionReactor.ts`。
  - 队列与插话：`CommandPolicy.ts:28-32`、`QueuedRunOrder.ts:21-30`、`Orchestrator.ts` 中 `message.dispatch` 五种投递策略（`defer_start | steer_active | restart_active | queue_after_active | start_immediately`，`orchestrationV2.ts:3904-3910`）。
  - 角标与通知：`apps/desktop/src/ipc/methods/notificationBadge.ts:10-44`（调用 `Electron.app.setBadgeCount(count)`）与 `apps/desktop/src/preload.ts:132-134`。
- **状态模型**：
  - **父子审批联动**：子线程或委派线程卡在审批/提问时，状态直接冒泡到父线程 shell（`pendingSubagentRequest`），父线程顶部渲染 `ChildThreadApprovals.tsx:97`，用户无需切进子线程就能就地批准。
  - **审批卡片体验优化**：v0.1.16 PR #53224 把待审批收敛为单一卡片（`ComposerPendingApprovalActions.tsx:48`）；v0.1.17 PR #53321/#53322 问答选项改为带数字键快捷键的行，并标注提问主题与来源 provider。
  - **服务端队列**：重启后不丢失，支持拖拽重排（`queued-run.reorder`，PR #50351）、原地编辑（`queued-run.edit`）、一键提升为立即插话（`queued-message.promote-to-steer`）或取消（`queued-run.cancel`），且 `QueuedRunOrder.ts` 区分自动完成唤醒与人工消息优先级。
  - **通知与角标**：桌面端 Dock 角标计数需要人工处理的后台线程；移动端新增「跳过普通完成通知，仅在线程需要你时推送」开关（v0.1.17 PR #53147）。
- **交互入口**：Composer 上方审批/问答条、`Ctrl+Enter` 立即发送（PR #49707）、`Esc` 停止当前 turn（PR #50351）、`t3_queue` / `t3_pending_request` MCP 工具。
- **渲染载体与强依赖**：审批与队列编辑强依赖 T3 自建的 Composer + Provider Adapter 拦截；Dock 角标和通知策略则极轻量，Herdr 原生 `setBadge()` + `notify()` 即可复刻。

---

## 5. Diff / Review / 内联评论与引用 / 文件查看 / 终端抽屉 / 右侧 Surfaces

T3 Code 的右侧面板采用多 Tab **Surfaces** 架构（`apps/web/src/components/chat/ChatRightPanel.tsx:32-81` + `apps/web/src/components/RightPanelTabs.tsx:136-421`），支持在宽屏并排显示或窄屏退化为抽屉 Sheet，支持多选批量管理 Tab（PR #43946）、快捷键 `Mod+Alt+E` 直接最大化（PR #33801），并承载了 Files、Diff、Pull Request、Browser Preview、Device Simulator、Thread Details 和新增的 **Subagents Panel** 7 类表面。

### 5.1 Diff Review、行级内联评论与文件多行划选引用

**归属标注**：**[原生 CLI 仍稀缺]**（把代码阅读、行级审阅批注和精准行号引用直接闭环回 agent 提示词，是纯终端最难优雅完成的交互）。

- **数据源**：
  - 服务端 `ReviewService`（`apps/server/src/review/ReviewService.ts:31-120`）提供 `getBranchCommits`、`getDiffPreview`、`getDiffFileContents`，通过 `assertWorkspaceBoundCwd`（L74-94）把路径锁死在已知工作区根内。
  - 按 turn 差异同时接入 `CheckpointDiffQuery.ts`；文件树与只读/预览内容走 `WorkspaceEntries.ts` / `WorkspaceFileSystem.ts`。
- **状态模型**：
  - Diff 面板支持按范围切换（Working tree / Branch / 单 Commit / 单 Turn checkpoint）并记住上次选择的范围（v0.1.16 PR #53158），支持隐藏测试文件（`useHideTestFiles.ts`）和标记文件已读（PR #44663）。
  - **行级评论与多行划选引用**：
    - Diff 与代码视图使用 `AnnotatableCodeView`（`apps/web/src/components/diffs/AnnotatableCodeView.tsx:45, 198`）+ `DiffCommentAnnotation`（`DiffCommentAnnotation.tsx:51-120`），支持在任意行区间挂载草稿评论（支持语音听写、PR `@` 补全与直接发给 agent 或 PR）。
    - **Files Viewer 多行划选引用（v0.1.16 PR #52099）**：`SourceSelection`（`apps/web/src/components/files/sourceSelection.ts:49`）捕获行区间选择，一键把代码片段与精确文件路径/行号引用注入 Composer；配合 `AssistantCitationCommentEditor`（`apps/web/src/components/chat/AssistantCitationCommentEditor.tsx:46`，PR #51933/#52017）支持可配置快捷键引用文本并就地 Save 或 Send。
- **交互入口**：Diff 文件树点击、聊天气泡里的文件链接右键「Open in diff」（PR #53194）或 Files 树「Open in new tab」（PR #57771）、划选代码行悬浮「Quote / Comment」按钮、Markdown/Office/PDF/DMG/EPUB 多格式文件预览。
- **渲染载体与强依赖**：
  - 强依赖富文本/代码高亮 DOM 渲染器与双向回填 Composer（如果迁移到 Herdr，可通过「独立 Diff/Files 面板 + 写入目标终端 PTY 输入或剪贴板引用块」实现 80% 体验）。

### 5.2 集成终端抽屉（`libghostty-vt`）、终端搜索与 `BROWSER` 反向接管

**归属标注**：集成终端本体在 T3 Code 里属于 **[CLI 脱离补课]**（因为主界面是 WebView 聊天框，不得不额外嵌终端）；但**终端内打开的 URL 自动回流到线程内嵌浏览器**与**后台命令输出复用面板**属于 **[原生 CLI 仍稀缺]** 的工作流联动。

- **数据源**：
  - 服务端 `TerminalManager`（`apps/server/src/terminal/Manager.ts:200-5039`）封装 `NodePtyAdapter.ts`，自带 `BoundedTerminalHistory`（L1208）和 `TerminalCwdRecovery`（L196），按线程管理多个 PTY 实例。
  - `writeTerminalBrowserCommand`（`apps/server/src/terminal/browserCommand.ts:17-44`，v0.1.17 PR #44437）：在 Linux 下自动生成 `~/.t3/.../bin/t3-browser` 包装脚本注入为终端的 `BROWSER` 环境变量，使终端里 CLI 触发的网页打开动作（如 OAuth 登录或 dev server）直接呈现在该线程的内置浏览器中。
- **状态模型**：`packages/client-runtime/src/state/terminal.ts` / `terminalOutput.ts` / `terminalSession.ts`；支持活动状态指示灯反馈到侧栏。
- **交互入口**：线程底部抽屉 `ChatTerminalDrawers.tsx`（v0.1.17 PR #57530 优化显隐）、`Cmd+F` / `Ctrl+Shift+F` 终端内文本搜索（v0.1.16 PR #53160）。
- **渲染载体与强依赖**：Web / iOS / Android 现已统一使用 **`libghostty-vt`**（`apps/web/src/terminal/ghostty/`，iOS 于 v0.1.14 PR #47914 切入）。

### 5.3 Subagents Panel 与状态栏内联 Background Work（v0.1.16 – v0.1.17 重点增量）

**归属标注**：**[原生 CLI 仍稀缺]**（原生多终端缺少统一的父子谱系图 + 跨源后台任务面板）。

- **数据源**：`OrchestrationV2Subagent`（`orchestrationV2.ts:1168`）、`NativeChildWorkQuery.ts`（汇聚各家原生 subagent + 跨线程 `delegate_task`）、`pendingBackgroundTasks`（含后台命令、watched PR、等待中的子线程）。
- **状态模型**：`packages/client-runtime/src/state/threadSubagents.ts`、`subagentRuntime.ts`、`apps/web/src/components/chat/threadSubagentsPanel.logic.ts`；父子关系、模型、状态、输出摘要实时聚合。
- **交互入口**：
  - 右侧面板独立 `Subagents` Tab（`ThreadSubagentsPanel.tsx`，v0.1.16 PR #49751，移动端对应连接树视图 PR #53355）：实时观察子 agent 关系树、一键打开子对话、直接发送 `subagent.stop`。
  - 线程状态行下内联展开 `BackgroundWorkDetails`（`apps/web/src/components/chat/BackgroundWorkDetails.tsx:178, 381`，v0.1.17 PR #57935/#58313）：同屏列出正在运行的 subagents、后台命令和 watched PRs。
- **渲染载体与强依赖**：父子关系若基于显式编排（如 Herdr 的子 agent 树 + terminal labels），完全可以在侧栏或右侧面板复用。

---

## 6. 外部集成与高级自动化编排

T3 Code 在 2026 年 11–12 月已从「多 Agent 聊天客户端」膨胀为「**带 Durable Workflow 引擎与 101 个内置控制面工具的 Agent OS**」。

### 6.1 101 个内置控制面 MCP 工具与 Labs MCP Gateway

**归属标注**：
- **内置控制面 MCP Server（把线程管理、委派、PR/CI、Worktree、Schedule、Theme、Widgets 全部暴露给任意 agent 调用）**：**[原生 CLI 仍稀缺]**（这是最具通用价值的架构思想：哪怕 agent 跑在原生 CLI 终端里，只要挂上本地控制面 MCP 就能获得全套编排能力！v0.1.17 PR #55348 甚至专门加了 CLI 命令打印当前 server 的 MCP URL）。
- **Labs MCP Gateway（集中 OAuth 托管 + 代理转发）**：**[两者兼有]**——在多 agent 混用场景下，避免 Claude / Codex / Antigravity / Pi 各登一次 OAuth 且避免把 client secret 写进各家配置文件，属于 **[原生 CLI 仍稀缺]**；但因各家 ACP/CLI 协议差异导致的工具裁剪与授权弹窗问题（`#50586`, `#51189`）则带有 **[CLI 脱离补课]** 的脆弱性。

- **数据源与工具全景**：
  - `apps/server/src/mcp/toolkits/` 下共 18 个工具包、**101 个 `Tool.make(...)` 工具**：
    - `orchestrator`（20 个）：`delegate_task`、`t3_thread_list/read/update/send/wait/interrupt/force_stop/handoff`、`t3_background_wait`、`schedule_task`、`request_secret`、`t3_environment_links/link/unlink` 等（`orchestrator/tools.ts:80-385`）。
    - `pullRequests`（18 个）：`link/unlink/watch/unwatch_pull_request`、`pull_request_read/list/create/update/respond/review/merge`（支持 PR Stacks 一键合并 PR #57042）、`ci_logs`、`ci_rerun`、`write/read_pull_request_guide`（`pullRequests/tools.ts:398-993`）。
    - `thread`（9 个）：`t3_thread_organize`（让 agent 自己 pin/snooze/重排侧栏行）、`t3_thread_group`、`t3_queue`、`t3_pending_request`、`t3_thread_configure`、`t3_thread_transfer`、`t3_thread_search`、`t3_submit_output`（`thread/tools.ts:37-268`）。
    - `preview`（12 个）：内置浏览器导航/快照/操作/录屏自动化（`preview/tools.ts:60-227`）。
    - `issues`（8 个）：Linear / Jira Cloud / GitHub / GitLab / ADO / Forgejo 统一读写与线程绑定（`issues/tools.ts:244-378`）。
    - `project`（8 个）：`t3_project_list/read/create/update/delete/clone`、`t3_thread_launch`、`t3_thread_import`（`project/tools.ts:61-234`）。
    - 其余：`device`（4 个，iOS/Android 模拟器与 Simlock 池）、`environment`（4 个，含按项目动态增改 MCP `t3_mcp_server_update` PR #45362）、`attachment`（3 个）、`worktree`（3 个）、`homeWidgets`（3 个，PR #56206）、`theme`（2 个）、`workflow`（1 个）、`html`（1 个）、`feedback`（1 个）等。
  - **Labs MCP Gateway**（`apps/server/src/mcp/McpGateway.ts:22-118`，v0.1.14 PR #47943）：T3 在本地 `/mcp/up/<name>` 暴露代理端点，向 agent 下发的配置只含本地网关 URL 和该 session 的临时 bearer，真实上游 OAuth token 由 `McpClientOAuth.ts` 持有并在后台提前刷新（v0.1.17 PR #54955），配置里的 `clientSecret` 在下发给 provider 前会被 `withoutConfiguredSecret`（L112-118）剥离。
  - **按 Thread / Project 覆盖工具**（v0.1.14 PR #45175, #45306）：`OrchestrationV2ThreadShell.toolOverrides` + `resolveAgentTools.ts:27-74`，支持为单线程开关特定 MCP 和 skill，并通过环境变量名引用秘钥而不落盘明文到 `settings.json`。
- **交互入口**：Settings → Tools 紧凑 MCP 管理表与从外部 agent 一键导入（PR #47948, #49729）；线程内 MCP 登录警告条直接点登录或一键停用（PR #52997）。

### 6.2 Durable Workflows、Scheduled Tasks（零 Token Gate）与多 Forge / Issue 集成

**归属标注**：**[原生 CLI 仍稀缺]**。

- **数据源与引擎**：
  - **Durable Workflows**：基于 `effect/workflow` + `effect/cluster`（`SingleRunner` + `DurableDeferred`），见 `apps/server/src/workflows/WorkflowEngine.ts:1-120`；支持定时触发、Webhook（带 `x-github-delivery` / `linear-delivery` 等幂等去重头 L113-120）、named concurrency pools（并发池排队）、人工审批节点（`WorkflowInbox.tsx`）以及与 Issue/PR 主题绑定。v0.1.14 PR #48616 将 Workflows 整合为「单工作区就地决策」界面（`WorkflowsPage.tsx` + `WorkflowThreadPane.tsx`）。
  - **Scheduled Tasks**：`apps/server/src/scheduledTasks/ScheduledTaskService.ts:1-120`（3,286 行），支持 cron/一次性计划 + `/api/hooks` webhook 触发（含签名验证、模板渲染、过滤与去重）。两大高价值编排优化：
    1. **零 Token Gate 脚本（v0.1.16 PR #50365，`GATE_TIMEOUT = "60 seconds"`，L112）**：先跑轻量 shell/script 门禁，无变化直接跳过，零 LLM token 消耗；
    2. **Cache-Warm 自动压缩（v0.1.16 PR #51064）**：长周期复用同一 thread 的定时任务若判断下次运行将错过 prompt cache，提前趁热完成 compact。
  - **7 大 Source Control Forge + 独立 Issue Trackers**：`packages/source-control-*`（GitHub / GitLab / Bitbucket / Azure DevOps / Forgejo / GitCafe / TanStack Source / Cursor Origin）与 `packages/issue-tracker-jira` / `linear`，支持 PR 列表与 Diff、两键批准 PR（PR #53235）、查看 GitHub CI Artifacts（PR #56933）、PR Stacks 一键合并（PR #57042）、GitLab 重试 CI（PR #45027）、`watch_pull_request` 后台盯盘并在 CI 失败/有评审意见时自动唤醒 agent。

### 6.3 宿主机资源遥测、Secrets 安全交付、用量/上下文仪表与手机 Widgets

**归属标注**：
- **宿主机资源/压力告警 + 告知 Agent + 重负载迁机（PR #44713, #44714, #55323, #46872）**：**[原生 CLI 仍稀缺]**。
  - 数据源：`apps/server/src/resourceTelemetry/HostResources.ts:42-556` + `ResourceTelemetry.ts:52-481` + `ProcessGroupMetrics.ts` + 原生监控二进制 `ResourceMonitorBinary.ts`，按 `memory / cpu / io / disk` 四维采样并归因到各 agent 进程组，macOS 低内存警告时直接展示各 agent 内存占用（PR #55323），并在 UI（`SidebarHostPressureWarning.tsx:52`）及 agent 上下文中注入压力提示，提供一键触发 `ThreadHandoff` 迁往空闲机器。
- **Secrets 内联审查与安全请求（`SecretRequests.ts:74-461` + `request_secret` + PR #57906）**：**[原生 CLI 仍稀缺]**（agent 需要秘钥时发起结构化 `request_secret` 卡片，支持 1Password 等 `packages/secret-provider-*` 注入；用户在输入框粘贴 API key 时前端内联拦截审查并一起加密托管；但也存在跨平台文件落盘权限泄露隐患，见 `#59080`）。
- **上下文窗口仪表与多账号用量池（`packages/client-runtime/src/state/contextWindow.ts:26-316` + `BUILT_IN_USAGE_DRIVERS` `builtInDrivers.ts:54-64` + PR #54605）**：**[两者兼有]**——各 CLI 自身大多已显示单会话剩余上下文，但**跨 7 家 provider 多账号聚合剩余额度、重置倒计时与触发限额后自动等待恢复续跑（`limitRecovery`）**属于 **[原生 CLI 仍稀缺]**。
- **Agent 生成交互式手机主屏 Widgets（v0.1.17 PR #56206, #56237, #56238, #56597）**：**[原生 CLI 仍稀缺]**——通过 `t3_widget_set/list/delete` MCP 工具 + `apps/server/src/homeWidgets.ts` + `mobile-nitro` iOS App Intents，让 agent 直接向用户手机主屏推送带按钮、清单、计数器的交互卡片。

---

## 7. 2026-12-03 之后的新增与重构编排能力增量清单

以下按编排价值排序，集中汇总基线（`2026-12-03` / `v0.1.13`）之后新增或实质重构的能力，便于对照 Herdr 0.1.21 评估可借鉴度：

| 序号 | 新增/重构能力 | 版本 & PR 证据 | 核心源码锚点 | 性质分类 |
|---|---|---|---|---|
| 1 | **Thread Groups (beta)**：跨项目/跨机器线程编组、置顶、图标颜色、折叠显示最紧急状态与 PR 数 | v0.1.16 (#51000, #51169, #51377, #51385, #55201, #54214) | `packages/contracts/src/orchestrationV2.ts:577`; `apps/web/src/components/sidebar/SidebarThreadGroup.tsx:243`; `apps/server/src/mcp/toolkits/thread/tools.ts:83` | **[原生 CLI 仍稀缺]** |
| 2 | **Thread Pop-out Windows (beta)**：把单个线程弹出为带 Files/Diffs/Terminal 的独立桌面窗口（共享主窗 renderer 与状态） | v0.1.16 (#49694, #51939) | `apps/desktop/src/window/DesktopWindow.ts:161, 438-475, 906-951` | **[原生 CLI 仍稀缺]** |
| 3 | **Subagents Panel & 内联 Background Work 详情**：右侧独立子 Agent 面板 + 状态栏下展开子代理/后台命令/watched PR | v0.1.16–17n (#49751, #53355, #57935, #58313) | `apps/web/src/components/chat/ThreadSubagentsPanel.tsx`; `apps/web/src/components/chat/BackgroundWorkDetails.tsx:178, 381`; `RightPanelTabs.tsx:197-198` | **[原生 CLI 仍稀缺]** |
| 4 | **宿主负载感知、Agent 内存归因与重负载跨机迁移 (`ThreadHandoff`)**：监测 CPU/Mem/Disk/macOS 低内存警告，提议迁离过载机器 | v0.1.14–17n (#44713, #44714, #55323, #46872) | `apps/server/src/resourceTelemetry/HostResources.ts:42, 278`; `apps/server/src/peer/handoff/ThreadHandoff.ts:67-130`; `SidebarHostPressureWarning.tsx:52` | **[原生 CLI 仍稀缺]** |
| 5 | **注意力状态机精细化**：新增 `action`（后台等待人工操作）、蓝色 `Woke` 状态、Launched thread 完成后唤醒调用者、无限期 Snooze、Agent 自主排侧栏 | v0.1.14–17n (#39122, #42576, #45791, #51045, #53290, #55647) | `packages/client-runtime/src/state/threadStatus.ts:58-144`; `threadSettled.ts:100-160`; `threadInbox.ts:95-103` | **[原生 CLI 仍稀缺]** |
| 6 | **Labs MCP Gateway + 按线程/项目覆盖 MCP & Skills + OAuth 后台续期** | v0.1.14–17n (#45175, #45306, #45362, #47943, #47948, #54955) | `apps/server/src/mcp/McpGateway.ts:22-118`; `apps/server/src/mcp/resolveAgentTools.ts:27-74` | **[两者兼有]** |
| 7 | **后台无感预压缩 (Background Compaction) & Scheduled Task 零 Token Gate + Cache-Warm Compact** | v0.1.16 (#50365, #51064, #52992, #53029, #53064) | `apps/server/src/orchestration-v2/BackgroundCompaction.ts:48-202`; `IdleCompaction.ts:32`; `ScheduledTaskService.ts:112` | **[原生 CLI 仍稀缺]** |
| 8 | **文件多行划选引用进 Prompt + Citation 评论 Save/Send + Diff 范围记忆 + 终端 `Cmd+F` + `BROWSER` 回流** | v0.1.16–17n (#52099, #51933, #52017, #53158, #53160, #44437) | `apps/web/src/components/files/sourceSelection.ts:49`; `DiffCommentAnnotation.tsx:51`; `apps/server/src/terminal/browserCommand.ts:17` | **[原生 CLI 仍稀缺]** |
| 9 | **Workflows 统一就地决策工作台 + 队列重排 / `Cmd+Enter` 发送并跳下一线程 / 移动端批量 Triage** | v0.1.14–16 (#48616, #49032, #49756, #50351) | `apps/web/src/components/workflows/WorkflowsPage.tsx`; `apps/server/src/orchestration-v2/QueuedRunOrder.ts:30` | **[原生 CLI 仍稀缺]** |
| 10 | **Linked Environments 出 Labs + T3 Connect 直连配对防 Relay 断网 + 跨机 Worktree 委派加固** | v0.1.15–17n (#49797, #51174, #52140, #53649) | `apps/server/src/peer/PeerLinks.ts`; `packages/client-runtime/src/connection/routes.ts:303` | **[原生 CLI 仍稀缺]** |
| 11 | **PR Stacks 一键合并 + GitHub Artifacts 侧栏查看 + 两键 PR 审批** | v0.1.16–17n (#53235, #56933, #57042) | `apps/server/src/mcp/toolkits/pullRequests/tools.ts:916`; `apps/server/src/git/GitManager.ts` | **[原生 CLI 仍稀缺]** |
| 12 | **粘贴 API Key 内联审查加密 + 交互式手机主屏 Agent Widgets** | v0.1.17n (#56206, #56238, #57906) | `apps/server/src/secrets/SecretRequests.ts:74`; `apps/server/src/homeWidgets.ts`; `mcp/toolkits/homeWidgets/tools.ts:23` | **[原生 CLI 仍稀缺]** |

---

## 8. 给 Herdr 0.1.21 对照评估的架构提炼（取舍边界）

从 T3 Code 的最新源码和 835 条 12 月新 issue 可以得出一条非常清晰的工程分界线：

1. **绝不应模仿的部分（高维护成本的 CLI-wrapper 泥潭）**：T3 Code 为脱离原生终端 TUI，单是 Claude + Codex 两个 adapter 就堆积了近 30,000 行协议转译代码，依然持续爆发权限模式漂移（`#11458`, `#40127`, `#51189`）、MCP 工具丢失（`#46244`）、Skill 路径失配（`#46743`）、Steer/回滚卡顿（`#49784`, `#47589`）。Herdr 直接在终端内运行原生 CLI，天然免疫了这一整层负债。
2. **真正值得 Herdr layout / mod 借鉴的「控制面编排红利」**：
   - **注意力漏斗与状态细化**：`Working` 折叠退让、`action / input / approval` 区分、`Woke` 唤醒态、不打扰普通完成的 `Snooze` 早醒规则、`Cmd+Enter` 处理完立刻切下一个待处理 agent、Dock 角标精准计数。
   - **跨项目/跨机器的逻辑编组（Thread Groups）与自动结算（PR Merged → Auto-Settle + Settle Script）**：把零散终端 tab 按任务目标编组，并在 PR 合并后自动提示/执行清理 worktree。
   - **工作区与代码审阅闭环**：`t3.json` setup/settle 钩子、右侧 Diff/Files 面板的**多行划选引用**直接送入当前聚焦 agent、Subagents & 后台工作统一面板。
   - **面向原生 CLI 也能工作的控制面 MCP 思路**：T3 Code 把线程管理、Worktree、PR 盯盘、宿主机负载、定时任务全暴露为本地 MCP（`t3 mcp` URL），这意味着即便保留原生 CLI 终端，一个轻量本地控制面服务也能让不同 CLI agent 互相委派、汇报状态与操作工作区。
