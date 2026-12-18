# Herdr App 0.1.21 对标 Orca 与 T3 Code 的能力边界与实证报告

调研日期 2026-12-18。本机版本为 `herdr-app 0.1.21`、`hc 0.1.23`、`gpui-shell 0.7.1`。

目标是基于本机最新 Herdr 宿主契约，对照 `stablyai/orca`（commit `35fdba5653ab`，最新 Release `v1.4.313`）与 `pingdotgg/t3code`（commit `a96a0ff4fcf5`，最新 Release `v0.1.16` 及 `v0.1.17-nightly.20261218.6399`）的最新源码，界定 Herdr 的 `layout` 与 `mod` 能借鉴两者的真实上限，并用隔离实机原型裁决模糊边界的工程路线。

底稿目录：

- 本机宿主盘点：[herdr-host-audit.md](herdr-host-audit.md)
- Orca 源码机制拆解：[orca-mechanisms.md](orca-mechanisms.md)
- T3 Code 源码与 12-03 后增量拆解：[t3code-mechanisms.md](t3code-mechanisms.md)
- 上次基线（2026-12-03，Herdr 0.1.18）：[../REPORT.md](../REPORT.md)

---

## 1. 核心结论

Herdr 的 `layout` 和 `mod` 能够覆盖 Orca 与 T3 Code 中大部分「控制面与工作区编排」能力，但无法也不应复刻两者的「结构化聊天 UI 与内嵌浏览器」能力。

1. **不应照搬的负债区。** T3 Code 单是 `ClaudeAdapter.ts`（18,043 行）与 `CodexAdapter.ts`（11,284 行）就维护了近 30,000 行协议转译代码，2026 年 12 月仍爆发高频权限失配与工具漂移（`#11458`、`#40127`、`#51189`、`#46244`、`#46743`）。Orca 近 3 个月 `label:bug` 标题数排名第 1 的同样是 Native Structured Chat UI（238 条）。Herdr 直接在终端内运行原生 CLI，天然避开了整层适配负债。
2. **相对 12-03 基线，Herdr 0.1.21 已补齐关键拼图。** 0.1.19 至 0.1.21 新增了 `terminalRows(terminal, from, count)`（无订阅读网格，实测 0 到 1ms）、`AgentInfo.since` 状态变更时间戳（实测 5/5 活跃 agent 均有值）、`layout` 根级 `options` 与 `sheet-*` 布局、`terminal.send_key` 与 `program_background`。本机 `gpui-kit.d.ts` 还内置了 `websocket.WebSocket.connect`（实测对 loopback 默认放行）、`DockArea`、`Input`/`Textarea` 的 `InlineToken` 芯片以及 `openOverlay({ kind: "window", layout })`。
3. **真正可借鉴且契合低侵入 `personal.json` 的高价值增量集中在四处。** 一是审阅与 CI 日志闭环直投目标 agent 终端（依赖 `hc send` 与 `terminalRows` 预检，非静默盲发）；二是多 worktree 端口扫描与进程树内存归因（纯 Mod `exec` 实测并行 ~55ms）；三是跨项目逻辑编组、注意力量化与 Dock 角标（基于 `hc label`、`AgentInfo.since` 与 `setBadge`）；四是轻量本地控制面桥接（`hc events` 加本地 WebSocket，实测端到端 13 到 21ms，或面向原生 CLI 的本地 MCP / CLI 工具链）。
4. **本体硬上限明确存在。** Herdr 无 WebView、无 HTML/CSS、无终端绘制拦截、无流式子进程 I/O、无 Unix Domain Socket、虚拟列表行内禁止事件处理器，且 `openOverlay({ kind: "window" })` 是主窗内浮窗，不能拖出到副屏，也不响应 `pane.focus { terminal }`。

---

## 2. 相对 2026-12-03 基线的双向增量

### 2.1 Herdr 0.1.18 到 0.1.21 的宿主变化

1. **新增可读原语。** `terminalRows`（`~/.config/herdr-app/herdr.d.ts:272-280`）、`AgentInfo.since`（`herdr.d.ts:191-194`）、`layoutOptions()` 与 layout `options.set`（`herdr.d.ts:310-318`、`AGENTS.md:378-460`）、`terminal.send_key`（`herdr.d.ts:80-83`）、`PaneInfo.program_background`（`herdr.d.ts:248-250`）。
2. **已有配置已升级。** `layouts/personal.json:3-6` 已基于 `main` 0.1.21，且搭配 `git-panel`（commit DAG、PR 与 Actions CI、失败 job 日志、按需 AI commit message）和 `git-diff`（并排 diff、hunk 级暂存、分支对比逐行审阅笔记与过期重定位）。上次调研提到的基础 diff 与 PR 列表缺口现已覆盖。
3. **未解的旧限制依然存在。** 仍无 WebView（`AGENTS.md:39`）、无流式 `exec`（`herdr.d.ts:4-17`）、无结构化 agent 协议事件（仅 OSC 7501 四态与 `labels`）、无多窗口独立空间模型（`AGENTS.md:100-108`）、`terminal_menu` 仅支持整替换不支持追加条目（`herdr.d.ts:306-308`）。

### 2.2 竞品最新演进中值得重新评估的增量

1. **T3 Code（v0.1.14 到 v0.1.17-nightly，15 天 211 条 feat PR）。** 新增 Thread Groups 跨项目编组（`orchestrationV2.ts:577`）、Thread Pop-out Windows 独立窗（`DesktopWindow.ts:438-475`）、Subagents Panel 与状态栏内联 Background Work（`BackgroundWorkDetails.tsx:178`）、宿主负载与 agent 内存归因（`HostResources.ts:42-556`）、蓝色 `Woke` 态与不打扰普通完成的无限期 Snooze（`threadSettled.ts:100-122`）、18 组 101 个内置控制面 MCP 工具（`apps/server/src/mcp/toolkits/`）、Files 多行划选引用发回 agent（`sourceSelection.ts:49`）以及 Scheduled Task 零 token shell 门禁（`ScheduledTaskService.ts:112`）。
2. **Orca（v1.4.300 到 v1.4.313）。** 源码证实其已将核心编排引擎去 Electron 化进 `orcad` 与 Rust `orca-terminal-host`。值得借鉴的是纯无头层能力，包括 C 语言 APFS CoW worktree 瞬时克隆与 6 规则安全清理（`native/worktree-cow-clone/main.c`、`workspace-cleanup-policy.ts:12-89`）、端口扫描与 `.orca.localhost` 反代（`localhost-worktree-label-proxy.ts:24`）、进程树内存归因（`src/main/memory/collector.ts:49`）、4 到 11 态注意力排序加 30 分钟 `unverifiable` 衰减（`agent-status-freshness.ts:4-78`）、`orca.yaml` 与竞品 setup 脚本自动导入（`setup-script-imports.ts:39-62`）、外部 MCP loopback 凭证中继与单进程复用（`bot-tool-relay.ts:36`、`shared-mcp-processes.ts:108`）、一键抓失败 CI 日志/未解决 PR 评论直投 agent（`pr-checks-fix-prompt.ts:4-100`、`pr-comments-resolution-prompt.ts:6-71`）。

---

## 3. 四层机制映射与四档可行性边界矩阵

档位定义：

- **0 档（已有或架构冗余）。** Herdr 原生 CLI 架构或现有 `personal.json` 与已装 mod 已覆盖。
- **1 档（Layout 级可做）。** 仅改 `layout.json`、主题或键位。
- **2 档（Mod 级可做）。** 分 **2A 纯 Mod**（零常驻外部进程，靠 `herdr` API 与 `exec`/`hc`）与 **2B Mod 加外部轻 CLI/Daemon 桥接**（靠本地进程提供流式事件、反代、凭证中继或 MCP 控制面）。
- **3 档（Herdr 本体硬限制）。** 受限于 `herdr.d.ts`、`gpui-kit.d.ts` 或沙箱禁令，无法在 mod 层达成等价体验。

| 能力域与竞品来源 | 四层机制拆解（数据源 / 状态模型 / 交互入口 / 渲染载体） | Herdr 档位 | Herdr 宿主依据与真实折损 |
|---|---|---|---|
| **多 CLI 接入、Slash 命令、Skills、运行中 Steer**（T3 10 驱动 / Orca 47 Agent） | 竞品用 SDK/App-Server/ACP 拦截协议并重建聊天框与权限卡片（T3 `ClaudeAdapter.ts` 18k 行；Orca `native-chat` 238 bug） | **0 档（架构冗余）** | Herdr 终端直跑原生 CLI，`knownAgents()`（`herdr.d.ts:38`）。无需任何适配胶水。 |
| **并排 Diff、Hunk 暂存、分支对比逐行审阅笔记**（Orca `DiffViewer` / T3 `AnnotatableCodeView`） | Git diff / 持久化行号笔记与过期重定位 / 面板与弹窗 / 竞品用 Monaco 或 Web DOM | **0 档（已有）** | `git-diff/main.js` 与 `git-diff/notes.js:14-141` 已实现，hunk 暂存甚至强于 Orca 的文件级暂存。 |
| **GitHub PR 列表、Actions CI 与失败 Job 日志**（Orca `github/` / T3 `source-control-github`） | `gh` CLI 与 REST / 内存缓存 / 右侧面板 / 列表与文本视图 | **0 档（已有）** | `git-panel/hub.js:1-100` 已具备。 |
| **多 Agent 用量限额与按项目归因**（Orca `RateLimitService` / T3 `UsageDrivers`） | 本机状态文件、SQLite 会话与 Moshi / 窗口预测 / 侧栏与仪表盘 / `PathBuilder` 图表 | **0 档（已有）** | `packages/agent-usage` 已覆盖 Claude、Codex、Antigravity 与 Moshi 全部 agent。 |
| **主题切换、未聚焦窗格淡化、通高右侧面板、`{ agent: "focused" }` 单体视图**（T3 / herdr-t3） | 静态声明 / layout 状态 / Settings Look 与 `layout.select` / GPUI 布局树 | **1 档（Layout）** | `AGENTS.md:265-268, 378-460, 532-605`。受限于 `options.set` 不可改结构或换 mod（`AGENTS.md:429-436`）。 |
| **审阅批注 / 失败 CI 日志 / 文件多行引用闭环直投目标 Agent**（Orca `fix-launch.ts:40`、`diff-comments-format.ts:8` / T3 `sourceSelection.ts:49`） | 已有 `git-diff` 笔记、`gh` 失败日志、`files` 选区 / 确定性纯文本模板 / 按钮或命令面板 / 确认弹窗加目标终端写入 | **2A 档（纯 Mod）** | **原型 1 实测**：`terminal.paste` 不接受参数，必须走 `hc send`（bracketed paste 安全，冷发 223ms）。折损是 `hc send` 无法识别终端里残留的旧草稿，需弹窗确认加 `terminalRows` 末行预检。 |
| **多 Worktree 端口发现与进程树 CPU/内存归因**（Orca `WorkspacePortScanner`、`memory/collector.ts:49` / T3 `HostResources.ts:42`） | `ps`、`lsof`、`hc ls --json` / 按 cwd 和进程树归属 space 与 agent / 面板或弹窗 / 列表与告警条 | **2A 档（纯 Mod）** | **原型 2 实测**：全机 1,093 进程加 43 监听端口，`ps` 54ms、`lsof` 41.5ms、`hc ls` 17ms，并行约 55ms。折损是只能低频轮询或按需刷新，无操作系统级内存压力回调。 |
| **Dock 角标与 30 分钟静默衰减 / 等待时长**（T3 `notificationBadge.ts:10` / Orca `agent-status-freshness.ts:4`） | `agents()` 的 `status` 与 `since` / 内存计算 / 自动同步 Dock 与侧栏 / `setBadge()` 与标签 | **2A 档（纯 Mod）** | **原型 2 实测**：`AgentInfo.since`（`herdr.d.ts:191-194`）5/5 有效，`setBadge()`（`herdr.d.ts:353-357`）0 报错。折损是仅 macOS 支持 Dock 角标。 |
| **跨项目逻辑编组（Thread Groups）、无限期 Snooze 与防打扰规则**（T3 `threadGroups.ts`、`threadSettled.ts:100`） | `hc label` 写入终端标签或 `hc doc.set` / 独立编组元数据 / 独立浮窗、命令面板或替换侧栏 / 折叠树 | **2A 档（纯 Mod）** | `hc label` 与 `terminals().labels` 原生支持。若不改 `personal.json` 内官方 `sheet-side`，只能做独立弹窗/面板；嵌入主侧栏需 fork `sheet-side`，会抬高上游升级成本。 |
| **Worktree 增强生命周期（`.worktreeinclude`、Setup/Settle 钩子、6 规则安全清理预览、PR 合并自动提示回收）**（Orca `worktree-include-file.ts`、`workspace-cleanup-policy.ts` / T3 `t3.json`、`ThreadSettlementService.ts`） | `git`、`gh`、仓库配置文件 / 清理规则判定与保护集 / 弹窗或命令面板 / 预览列表加确认 | **2A 档（纯 Mod）** | `exec()` 继承完整用户环境，官方 `worktree/main.js` 已有删除前停进程与脏检查，可增补独立清理预览与 setup 钩子 mod。若需 APFS CoW 克隆则需外挂 1.4k 行 C 辅助程序（归入 2B）。 |
| **实况终端加工具栏的临时对照浮窗**（Orca Floating Terminal / T3 Pop-out 弱化版） | `openOverlay({ kind: "window", layout })` / `key` 记位置 / 快捷键或命令 / 主窗内浮窗 | **2A 档（有明显折损）** | **原型 3 实测**：混排 `{ terminal }` 与 `{ mod: "git-panel" }` 0 报错且关窗不杀终端。折损是无法拖出主窗到副屏，`pane.focus { terminal }` 无法聚焦浮窗，且聚焦后隐式 `pane.*` 仍作用于底层主窗（`herdr.d.ts:295-297`）。 |
| **本地事件流驱动面板、`.orca.localhost` 端口反代、外部 MCP 凭证中继与单进程复用**（Orca `bot-tool-relay.ts`、`localhost-worktree-label-proxy.ts` / T3 `McpGateway.ts`） | 本地 Node 守护进程订阅 `hc events`、起 HTTP 反代与 MCP 代理 / 本地 SQLite 或内存态 / Mod 经 `websocket.WebSocket.connect` 消费 / GPUI 面板 | **2B 档（Mod + 本地 Daemon）** | **原型 2 实测**：`websocket.WebSocket.connect` 对 `127.0.0.1` 默认可用，`hc label` 到 Mod 收帧端到端 13 到 21ms（median 16ms）。折损是需运维一个常驻 launchd 伴随进程。 |
| **面向原生 CLI 的编排控制面（Sub-Worker DAG / 定时零 Token Gate / 跨 Agent 委派 MCP）**（T3 101 MCP 工具 / Orca `orca orchestration` 32 子命令） | `hc run/wait/send/events/doc` 加本地 SQLite DAG 引擎 / 独立 CLI 或本地 MCP Server / 各 CLI 直接调用 + Herdr Mod 只读观测 / 列表面板 | **2B 档（外部控制面 + 轻量观测 Mod）** | `hc 0.1.23` 原生提供 `templates`、`hc wait --children any|all`、CAS `doc.get/set` 与 `herdr.space/tab` 标签反向挂载，核心编排与 GUI 解耦。 |
| **内嵌浏览器、Design Mode（React Fiber 反射 + 截图涂鸦）、MCP Apps in Chat、视频帧标注、模拟器视频流**（Orca `<webview>` / `WebContentsView` / `orca-media://` / WebCodecs） | Electron Guest Preload、`capturePage()`、沙箱 iframe、Canvas | **3 档（本体硬限制）** | `AGENTS.md:39` 明文禁止 WebView/HTML/CSS；`gpui-kit.d.ts` 中 `WebView`、`Canvas` 均为 0。无法在 mod 内复刻，只能靠外部浏览器工具（如 `ego-browser` / `agent-browser`）加剪贴板或 CLI 桥接。 |
| **终端内嵌审批按钮 / 行内装饰 / 改写滚动锁底行为**（T3 / Orca Native Chat 卡片） | 拦截 PTY 渲染或结构化聊天消息流 | **3 档（本体硬限制）** | `AGENTS.md:39-40` 明确禁止 mod 修改终端绘制；Herdr 不解析 agent 内部 tool call 或审批 payload。 |
| **跨显示器独立多窗（含 Tab 拖出独立成窗与共享状态）**（T3 `DesktopWindow.ts` / Orca `WindowOwnershipSnapshot`） | 多 OS `BrowserWindow` + 统一窗口所有权路由 | **3 档（本体硬限制）** | `AGENTS.md:100-108` 规定单机仅一份共享 layout 文档，`openOverlay` 仅限主窗内部。 |
| **Diff 虚拟列表行内展开可交互输入框（无弹窗内联评论）与 LSP 代码导航**（Orca Monaco `ViewZone` + Tree-sitter WASM） | Monaco `changeViewZones` / 独立 Web Worker 解析器 | **3 档（受限替代）** | `gpui-kit.d.ts:880-916, 21324-21328` 禁止在 `v_virtual_list`/`list`/`uniform_list` 行渲染内注册子 `on_click` 或子控件，大 diff 只能点击行弹 overlay 写批注（如 `git-diff/notes.js`）；`EditorState` 无 LSP 诊断与 gutter 装饰（`gpui-kit.d.ts:21573-21630`）。 |
| **Turn 级无感 Git Checkpoint 与对话双向回滚、跨 Provider 中途热切换**（T3 `CheckpointStore`、`ProviderSwitchService` / Orca `buildProviderSwitchHandoff`） | 拦截每轮 turn 边界、私有 SDK `forkSession` / transcript 改写与临时 Git index 快照 | **3 档（半受限）** | 纯文件 Git 快照可经 hook 在 2B 档实现，但大仓存在 30s 超时与 `tmp_objdir` 残留风险（T3 `#26227`、`#58944`）；对话上下文无感截断与后台 `forkSession` 预压缩强依赖接入各家私有 SDK，违背原生 CLI 路线。 |

---

## 4. 边界能力隔离原型实证

所有原型均为一次性实验代码（throwaway），存放于会话 scratch 目录 `/Users/mg/.gemini/antigravity-cli/brain/6633c4d8-a157-4e1b-8786-6e77bf08173a/scratch/prototypes/`，原始观测 JSON 见同目录 `results.json` 与 `results-exp23.json`。测试 mod 声明 `"place": "none"`，不切换 layout，不写入 `layouts/personal.json`、`keys.json` 或 `shared.json`。所有测试操作仅指向脚本临时创建的隔离 `hc` 终端，未触碰本机现有 agent 会话。

### 4.1 实验 1：审阅批注与失败 CI 日志的安全投递路径

- **待裁决问题。** 把 `git-diff` 审阅笔记或 `git-panel` 失败 CI 日志送回目标 agent 终端时，该用 `run("terminal.paste")` 还是 `hc send`？`hc send` 的多行安全性与草稿避让是否可靠？
- **预先设定的判定标准。** 若 `terminal.paste` 能无副作用定址发送且不污染剪贴板则选它；否则测 `hc send` 的原始字节流、延迟与草稿避让是否允许静默直发。
- **实机观测（均基于真实 `hc` 终端与字节流抓包）。**
  1. `herdr.run("terminal.paste", { terminal, text })` 5/5 次报错：`unknown argument(s): terminal, text; valid arguments: none`。它只能从系统剪贴板向当前聚焦终端粘贴，无法指定终端且会覆盖用户剪贴板。
  2. `hc send` 5 次投递 3 行 Markdown 批注至开启 `?2004h` 的隔离 PTY，抓包证实 5/5 次均以 `\x1b[200~...\x1b[201~` bracketed paste 包裹（多行不误触发早回车），并在 201 到 204ms 后单独发送 `\r`（`0x0d`）提交。耗时：第 1 次 **223ms**，第 2 到 5 次 **946 到 952ms**（median 946ms，n=5）。限制因素：第 1 次由 `hc send` 内置的 ~200ms 粘贴后回车等待加 ~20ms IPC 决定；连续发时隔 80ms 触发 `hc` 内部静默退避增加 ~720ms。
  3. 草稿避让边界实测：向交互式 `sh -i` 通过 `hc keys` 输入未回车草稿 `echo draft`，等待 200ms 后调 `hc send` 发送 `INJECTED_MSG`。`hc send` 未等待 60s，而在 **775ms** 后直接拼接提交，屏幕执行了 `sh-3.2$ echo draftINJECTED_MSG`。这证明 `hc send` 无法检测终端命令行中已停留的旧草稿，且同样无法识别 Orca 源码记录的静默审批黑洞（`hook-silent-approval-agents.ts:4-9`）。
  4. `terminalRows(term, 0, 30)` 实测：终端未附着任何可见视图时返回 `null`；附着视图后 10 次连续读取耗时 **0 到 1ms**（median 0ms，n=10），可用于低成本预检末尾屏幕行。
- **技术推荐（实验裁决）。** 放弃 `terminal.paste` 路线，也禁止静默自动调用 `hc send`。采用 **「`hc send --if idle` 加发送前预览确认弹窗 加 可见时用 `terminalRows` 展示目标终端末行上下文」**。单次交互延迟 ~223ms 可接受，既保留多行 bracketed paste 安全，又防止破坏人工旧草稿或误确认审批菜单。

### 4.2 实验 2：高频数据平面（纯 Mod `exec` 轮询 vs 本地 `hc events` + WebSocket 推流）

- **待裁决问题。** 借鉴 Orca 端口/内存监控与 T3 宿主负载/Thread Groups/Dock 角标时，纯 Mod 定时 `exec` 够不够用？`gpui-kit.d.ts:22337` 标为 capability-gated 的 `websocket.WebSocket.connect` 在 Herdr 0.1.21 中能否真正连通？
- **预先设定的判定标准。** 若 `WebSocket.connect` 被沙箱拦截则排除推流方案；若连通，则比较纯 `exec` 采集延迟与 WS 端到端推送延迟，按刷新频次分流架构。
- **实机观测（本机实测负荷：1,093 OS 进程、43 个 TCP 监听端口、5 个活跃 agent）。**
  1. `websocket.WebSocket.connect("ws://127.0.0.1:<port>/ws")` **实测默认放行无拦截**（`wsConnected: true`, `wsError: null`）。
  2. 端到端事件推流延迟（发起 `hc label` → 本地 Node 进程消费 `hc events --json` → 经 RFC 6455 WS 推到 Herdr Mod `sock.read()`，n=5）：**min 13ms / median 16ms / max 21ms**（`[15, 21, 19, 13, 16]`）。拆分显示 `hc events` 到 Node 桥占 10 到 19ms，Node 经 WS 到 Herdr Mod 仅占 1 到 8ms。
  3. 纯 Mod `exec` 轮询基准（n=8，无缓存）：
     - `hc ls --json`：**16 到 19ms**（median 17ms）
     - `ps -axo pid=,ppid=,rss=,%cpu=,comm=`（1,093 进程）：**39 到 67ms**（median 54ms）
     - `lsof -nP -iTCP -sTCP:LISTEN -F pcn`（43 端口）：**39 到 53ms**（median 41.5ms）
     - 三者串行合计：**98 到 138ms**（median 111ms）；并行 `Promise.all` 时瓶颈由 `ps` 决定（~54ms）。限制因素是 OS 进程与内核套接字表扫描，非 Herdr `exec` IPC 开销。
  4. `AgentInfo.since` 与 `setBadge`：当前 5 个活跃 agent（含 `claude-code`、`antigravity`）5/5 携带有效 `since` 毫秒时间戳；`setBadge("2")` 后清零 `setBadge("")` 全程 0 报错。
- **技术推荐（实验裁决）。** 采用双轨分层，不为简单轮询过度建设后台服务：
  - **端口扫描、进程树内存归因、Dock 角标、PR/清理检查（5 到 15 秒或按需刷新）**：走 **2A 纯 Mod `exec`**（并行 ~55ms，零常驻进程，单目录软链即装即用）。
  - **毫秒级事件流面板、外部 Webhook/Hook 接收、跨 Agent DAG 状态同步**：走 **2B 本地 Node 伴随进程 + `websocket.WebSocket.connect`**（实测 16ms 端到端，直接绕开 mod 无流式 `exec` 和无 Unix socket 的硬限制）。

### 4.3 实验 3：独立工作浮窗上限（`openOverlay({ kind: "window", layout })`）

- **待裁决问题。** `openOverlay({ kind: "window", layout: row([terminal, git-panel]) })` 能否作为 T3 Pop-out Windows 与 Orca 独立工作窗的等价方案？
- **实机观测。**
  1. 弹出 `920×480` 左右混排临时 `{ terminal }` 与 `{ mod: "git-panel" }` 的 `window` 浮窗，期间 `herdr-app status` 报告 `errors: []`、`overlays: ["_proto-lab", "layout", "toast"]`，`terminalRows(term)` 返回 22 行确认终端已真实附着，关闭浮窗后底层 `hc` 终端仍存活（`hcSurvivedAfterOverlayClose: true`）。
  2. **三项硬缺口实证。** ① 浮窗被困在 Herdr 主窗内，不能拖到副屏，切换 layout 即关闭（`herdr.d.ts:458`）；② 调用 `run("pane.focus", { terminal: term })` 无法将焦点切入浮窗终端（`duringFocus` 仍停留在底层主窗 `t8b`），必须鼠标手动点入；③ 文档明示点入浮窗终端后 `focused().pane` 为 `null`，且隐式 `pane.*` 快捷键仍作用于浮窗底下的主窗 pane（`herdr.d.ts:295-297`）。
- **技术推荐（实验裁决）。** 不把 `openOverlay({ kind: "window" })` 当作 T3/Orca 的“独立多窗口”来设计，仅将其定位为 **临时辅助浮窗**（例如子 Agent 观察窗或浮动终端，配合 `key` 记忆位置）。

### 4.4 现场复原与既有回归验证

实验结束后已实测核验以下状态：

- `herdr-app status` 返回 `layout: "personal"`、`overlays: []`、`errors: []`；
- `~/.config/herdr-app/mods/_proto-lab` 已移除，所有临时 `hc` 测试终端已清除；
- `git diff --stat` 对已有仓库文件为 0 改动；
- `packages/agent-usage/mods/agent-usage` 执行 `node --test *.test.mjs`：**78 通过、0 失败、3 跳过**；
- `herdr-app check` 对 `agent-usage` 与 `close-guard` 均返回 `check passed`。

---

## 5. 留给你拍板的产品与工作流决策

以上技术选型已由源码与实机实验收敛，以下五项属于工作流偏好与产品边界，实验无法替你裁决：

1. **是否打通「审阅批注 / 失败 CI 日志 → 目标 Agent 终端」闭环。** 可以在现有 `git-diff` / `git-panel` 旁加一个零侵入辅助命令/弹窗 mod（不改 upstream 代码），或直接 fork `git-diff`/`git-panel` 加按钮；前者升级零冲突，后者入口更顺手。
2. **是否需要「Worktree 端口与 Agent 内存归因」面板。** 纯 Mod `exec` 已证实开销约 55ms，但需你决定把它做成按快捷键呼出的弹窗（类似 `agent-usage` 的 `Cmd+Shift+U`，不占侧栏），还是常驻在侧栏/右侧面板（会改动 `personal.json`）。
3. **是否启用「macOS Dock 角标（Needs You 计数）与 30 分钟静默衰减」。** 实现极轻（2A 纯 Mod），但需确认你是否希望 Dock 出现红点数字以及是否愿意改侧栏列表，还是只做无界面角标 mod（注意 Herdr 无常驻隐藏 mod，需要挂在某个可见 layout 块或复用到 `agent-usage` 侧栏里）。
4. **是否引入本地常驻伴随进程（2B 架构）来换取 Orca/T3 的高级控制面能力。** 包括：多 Agent 共用的外部 MCP 凭证中继与单进程复用、`.orca.localhost` 端口命名反代、基于 `hc events` 的跨项目 Thread Groups / 自动化零 Token Gate，以及面向原生 CLI 的编排控制面 MCP。收益是跨 CLI 统一编排，代价是在本机增加一个 launchd 守护进程需要维护。
5. **Worktree 清理与 Setup 钩子（`.worktreeinclude` / PR 合并后提示回收）的优先级。** 官方 `worktree` mod 已具备基础创建与安全删除，是否值得为自动复制忽略文件（如 `.env.local`）和 PR 合并后的批量回收预览单写一个 2A mod。
