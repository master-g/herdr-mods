# `stablyai/orca` 最新源码机制深度拆解

- **分析仓库**：`https://github.com/stablyai/orca`
- **核验 Commit**：`35fdba5653ab151a0d92a1c14a99875d0c2a1658`（`2026-12-17 23:48:15 -0800`，`fix(qoder): honor QODER_CONFIG_DIR and QODERCN_CONFIG_DIR in workspace pre-trust (#72622)`；`package.json` 版本号字段 `1.4.214`，GitHub Release 最新标签 `v1.4.313`）
- **调研方式**：本地浅克隆源码直读（`src/main`、`src/preload`、`src/renderer`、`src/shared`、`src/cli`、`src/packages`、`native/`、`mobile/`、`cloud/`）+ `gh api` 拉取最近 15 个 Releases 与近 3 个月（`2026-09-18` 至 `2026-12-18`）高频 Issue。
- **核心结论先行**：
  1. **Orca 已演化为「无头守护运行时 (`orcad` + Rust PTY Host) + Electron 多窗壳 + 云中继/移动端/IM 机器人平台」**，并非简单 Electron 终端套壳。其核心编排引擎（Worktree 生命周期、Rust PTY 宿主、Headless VT Daemon、4 引擎结构化会话、23+ 受管 Agent Hooks + OSC 7501 状态机、SQLite DAG 多 Worker 编排、多账号限额自动 Failover、端口反代、外部 MCP 中继、`orca` CLI）**已通过静态门禁（`check:runtime-electron-ratchet`）刻意与 Electron UI 解耦**，可原生运行在 headless `orca serve` / SSH / WSL 宿主。
  2. **几个极易被营销印象误导的源码真相**：
     - **Orca 不向 Agent 暴露控制自身的 MCP Server**——Agent 操纵 Orca（浏览器、Worktree、终端、模拟器、Computer Use、多 Worker 编排）全部走 **`orca` CLI（~90 组、300+ 子命令）+ 随包内置 Skills**；Orca 的 `mcp-servers/` 是替用户统一托管外部 MCP、经 `127.0.0.1` loopback 中继隐藏明文凭据并跨 10 个 Agent 复用单进程的「外部 MCP 中心」。
     - **Diff 无 Hunk 级操作**：`git-cat-file-batch` 读左右整文件 Blob 交给 Monaco `DiffEditor` 渲染，最小暂存/丢弃粒度为文件/目录/批量，不存在 `git apply --cached` 的 hunk 级操作。
     - **编辑器无内置 LSP**：Go-to-Definition、Hover、References 与 JSX 联动标签由渲染进程 Web Worker + `@vscode/tree-sitter-wasm` + ripgrep 实现。
     - **Design Mode / Element Grab 不走 CDP DOM Inspector**：靠 Electron Guest Preload 在 main world 反射 **React Fiber `_debugSource` (`file:line:col`)**、在 isolated world 画防篡改覆盖层，再经 `guest.capturePage()` 截元素图。
     - **内嵌浏览器是三形态混合架构**：桌面页用 `<webview>`，停靠式 DevTools 因 Electron 43 限制改用 `WebContentsView`，无头/远端用离屏 `BrowserWindow` + CDP Screencast。
     - **`src/main/provider-relay/` 不是云端远程中继**，而是本地把 Claude/Codex/ACP 子进程托管进独立 Daemon 以保证重启桌面不中断会话的本地保活层；真正的跨网远控由 `orcad` + `cloud/apps/relay` / Cloudflare Durable Objects `apps/relay-edge` + E2EE v2（`HKDF-SHA256` + `XSalsa20-Poly1305` / `AES-256-GCM`）承担。

---

## 0. 版本演化节奏与近 3 个月真实高频痛点/回归画像

### 0.1 最近 15 个 Releases（`2026-12-09` – `2026-12-17`）

Orca 在 9 天内发布了 13 个桌面版与 2 个 Android 版（日均 ~1.5 个版本），迭代重心清晰指向 **多窗口、跨终端/聊天自动账号切换、会话中途换 Agent、Bots/IM 文件收发、MCP Apps in Chat、App Rail & Activity Center、远程预测回显与性能优化**：

| Release | 日期 | 核心新增能力与修补重心 |
|---|---|---|
| `v1.4.313` | 2026-12-17 | Bots 向 Telegram/Feishu/Lark/iMessage 直发工作区文件；单终端级 Usage Limit 独立切号；空闲内存与启动优化；从 Orca 内更新任意 Agent CLI；Telegram topics / 飞书群组 |
| `v1.4.312` | 2026-12-16 | App Rail 与 Activity Center（默认开启的体验态）；聊天内 `/usage` 查配额；Plugin Marketplace 视图；跨机器 Folder Workspaces；Linear due dates |
| `v1.4.311` | 2026-12-15 | 拖拽任意 Tab / Workspace 独立成窗；Codex 聊天自动切号；切换 Bot Agent 保留 Home Chat；终端低 CPU 优化 |
| `v1.4.310` | 2026-12-14 | 多窗口正式上线（Multi-window）；Telegram 连接器 GA；Antigravity 新登录流；AI Provider 账号统一视图；手机视频即时预览 |
| `v1.4.309` | 2026-12-13 | 手机聊天排版重构（17pt）；编辑器无配置 Go-to-Definition/Find References/Hover + Vim 模式；Discord 连接器开启 Beta 测试招募 |
| `android-v0.0.78` | 2026-12-13 | Android 端聊天 17pt 统一排版、Bot Needs You 独立卡片、Android 终端输入顺序与点击稳定性修复、10 语言本地化 |
| `v1.4.308` / `v1.4.307` | 2026-12-12 | **MCP Apps in Chat**（Claude/Codex 工具内嵌交互式应用）；Linux 系统托盘/Dock 未读角标/Wayland 剪贴板；浏览器单站登录导入横幅与 `orca cookie` CLI；`/plan` 带 prompt；API-key 今日花费统计 |
| `v1.4.306` | 2026-12-11 | Codex 与 OpenCode 模型目录刷新周期从 6h 缩短至 15min 按需刷新 |
| `v1.4.305` | 2026-12-11 | **远端终端预测本地回显（Predictive Local Echo）**；**视频帧图钉/画框标注（Notes on video frames）**；C 盘项目直接跑 WSL Agent；手机端支持 GitLab MR |
| `android-v0.0.77` | 2026-12-11 | 从桌面/浏览器一键配对远程服务器；手机端支持 GitLab MR；Relay 下并行探测 LAN/Tailscale 自动升速 |
| `v1.4.304` | 2026-12-10 | 自动切号扩展至 Codex/Antigravity 终端与 Worker；每 Bot 独立 model & effort；新建 Worktree 默认执行宿主；浏览器 Fit-to-pane 缩放 |
| `v1.4.302` | 2026-12-09 | **会话中途切换 Agent（Mid-chat harness switch）**；Claude 终端自动切号；7 天静默 Bot Side Chat 自动关闭；远程主机 MCP OAuth 浏览器回流；聊天历史磁盘占用提醒（>5GB） |
| `v1.4.301` | 2026-12-09 | 切换 Bot 时恢复上次停留的 Side Chat/Thread 与输入框焦点 |
| `v1.4.300` | 2026-12-09 | 一步式浏览器数据导入（历史/Cookie/扩展/密码）；Workspace Cleanup 预览与 "Pin and keep" 确认；Homebrew/包管理器原地更新自动重启；手机切后台免重连 |

### 0.2 近 3 个月高频痛点与反复回归的复杂模块（`2026-09-18` – `2026-12-18`）

通过 `gh api search/issues` 按 `repo:stablyai/orca is:issue label:bug created:>=2026-09-18 <keyword> in:title` 统计（注：仅统计带 `bug` 标签且标题命中的 issue，排除正文模板中的 `github.com`/`terminal` 等干扰词；部分未打 `bug` 标签的 `[Bug]` 标题 issue 未计入该计数），揭示出真正反复出 Bug 的高复杂度模块：

| 痛点模块（按标题 Bug 数降序） | 近 3 个月 `label:bug` 标题数 | 典型高频痛点 / 回归代表 Issue | 根因复杂度画像 |
|---|---:|---|---|
| **Native Structured Chat UI** | **238** | `#23851`(8评, 消息乱序), `#25559`(13赞, auto 模式缺失), `#31153`(拒收消息), `#37707`(TUI→Chat 失败), `#40770`(5赞, token 暴涨), `#61230`(9评, Codex 重启失败), `#72729`(effort 不同步) | 同时适配 4 类传输协议（Claude SDK / Codex App-Server / 22 ACP / Pi JSONL-RPC）+ SQLite 账本 + TUI 覆盖层 + 跨代理切换，协议漂移与状态竞争极密集 |
| **Terminal / PTY / Daemon** | **166** (+`pty` 13, `daemon` 14) | `#22458`(17评, 多 OpenCode TUI 变慢), `#35841`(Windows Codex `agent_readiness` 超时), `#21852`(远端终端断开), `#72691`(Win ConPTY 失败), `#26739`(9评, Cmd+V 贴图失效) | 跨 OS PTY（macOS/Linux/Win ConPTY）+ Rust 宿主热切换 + xterm WebGL/冷停放 + Shell 就绪注入 + IME/剪贴板粘贴 |
| **Mobile & Cloud Relay** | **105** (+`relay` 27) | `#69283`(14评, Android 无法开浏览器), `#29697`(12评, Tailscale 下载失败), `#28626`/`#29179`(9/7评, 卡在 Opening workspace), `#21520`(7评, Relay 连不上) | 三链路切换（LAN/Tailscale/Relay）+ E2EE v2 握手 + 移动后台挂起恢复 + 跨机目录转发 |
| **SSH & WSL 远端执行域** | **76** (`ssh`) + **45** (`wsl`) | `#53572`(10评, WSL auth drain 超时 & `git.exec` 堆积卡死 UI), `#44255`(7评, Move to WSL 误报无法暂停终端), `#32918`(7评, 多 SSH 导入同仓库冲突), `#29563`(8评, SSH 迁移阻塞) | Windows/WSL 9P 路径转换与慢 I/O、多机执行宿主目录合并、`orcad` 生命周期与升级对齐 |
| **Bots & IM Connectors** | **77** | `#46710`(10评, Slack 无法连接), `#47215`(8评, Bot 从注册表消失但文件仍在), `#67511`(8评, Bot Group 默认不显示任务), `#72832`(切回 Bot Group 焦点重置), `#72924`(飞书合并转发变占位符) | Bot 注册表与文件夹双状态、多 IM 协议碎片化、云端连接器与本地连接器双轨并存 |
| **Worktree 生命周期** | **64** (`worktree` 53 + `worktrees` 11) | `#56504`(9评, 更新清空 worktree), `#25703`(Fork PR 改写用户 remote fetch refspec), `#40100`(侧栏 worktree 列表高频闪烁) | Git 外部 worktree 发现、CoW 模板与预热池竞态、清理误删安全边界、跨宿主机 catalog 同步 |
| **Embedded Browser** | **61** | `#68629`(3赞5评, Copy Tab ID 被移出), `#25894`(Basic Auth 无法输入), `#38117`(Windows 无 host context 暴露浏览器工具) | Electron `<webview>` / `WebContentsView` 版本怪癖、多 Profile 分区与 Cookie 解密 |
| **多账号与配额/用量** | **50** (`account`) + **46** (`usage`) | `#23227`(62赞, 最高呼声 Feature: 按项目绑 Claude 账号), `#47020`(41赞), `#48321`(10赞10评, 多账号并行互相挤掉), `#29870`(6赞7评, 切号回归), `#51106`(10评, Antigravity 用量消失), `#72756`(自动切号后 Bot 卡在限额) | 外部 CLI 凭据格式频繁变动（`agy 1.5/1.6`、Keychain/OAuth token 变更）、运行中进程环境变量/指针文件并发冲突 |
| **GitHub / PR / Diff / Hooks / MCP** | `github` 30 / `pr` 25 / `diff` 27 / `hook` 25 / `mcp` 19 / `linear` 16 | `#22371`(16评, 误把 OpenCode2 子代理菜单判为 question), `#22234`/`#22440`(OpenCode V2 hook 不兼容), `#25746`(后台 PR 轮询刷爆 GitHub API), `#52200`(`worker_done` 报 `worker_identity_changed`) | 第三方 Agent CLI 升级破坏 Hook 协议、PR 轮询速率预算与去重、跨宿主权限围栏 |

**跨模块元痛点**：`#43246 Performance 100x'd`（46 赞）与 `#21988`（14 评，macOS 27 更新后 Local Network 权限重置）反映出 Electron 多工作区 + 多 Agent 高频状态推送极易引发 React 重渲染风暴，因此 Orca 在 `package.json` 中内置了 **20+ 条静态分析棘轮门禁（Ratchets）** 专门锁死渲染端 Store 订阅粒度（`check:whole-hot-map-selector-ratchet`、`check:whole-workspace-map-walk-ratchet`、`check:terminal-parking-ownership-ratchet` 等）。

---

## 1. 架构底座（Electron / Backend Utility Process / `orcad` / SQLite / Chunked Store / 多执行域）

### 四层拆解

- **数据源**：
  - 进程间控制面：Electron Main（`src/main/index.ts:1-160`）与独立后端子进程/Utility Process（`src/main/backend/backend-entry.ts:42-70`）通过 `MessagePort`（`process.parentPort ?? createBackendChildIpcParent()`）运行 `BackendPortRpc`；每个 Renderer 窗口直连后端的 `BackendDocumentPeers`（`backend-entry.ts:52-70`）以降低主进程中转开销。
  - 无头服务面：`orcad`（`src/main/orcad/main.ts:72-140`）复用同一核心引擎 `startBackendCore`（`src/main/backend/core-runtime.ts:43-78`）与 `activateBackendRuntime`（`src/main/backend/backend-runtime-host.ts:117-130`），在桌面端由 Electron 托管，在远端 SSH/WSL/Headless 服务器上以纯 Node 或 **Bun AOT 单文件二进制**（`BunAotRuntimeManager`, `src/main/runtime/bun-aot-runtime-manager.ts:71-120`）独立运行。
  - 本地持久化数据源：基于 Node 原生 `node:sqlite` / Bun SQLite 封装的 `SyncDatabase`（`src/main/sqlite/sync-database.ts:40-115`，内置 256 条 prepared statement LRU 缓存、WAL `-shm` 补建与 `foreignReadOnly` 防御模式），以及按需独立隔离的 13 路外部 SQLite 子进程读取器（`ForeignSqliteReaderClient`）。
  - 跨平台进程执行原语：workspace 包 `@orca/process-host`（`src/packages/process-host/src/spawn-process.ts:10`，受 `check:process-host-imports` 强制统一，封装 Windows `.cmd` 转义与进程树强杀）+ 24 个原生辅助模块（`native/`，含 Rust `orca-terminal-host`、C `worktree-cow-clone`、Swift macOS 菜单栏/通知/Computer Use、Windows N-API 通知/安全/电源、Linux D-Bus/Wayland/AT-SPI 等）。

- **状态模型**：
  - **后端域分片持久化（Profile State SQLite v3）**：`src/main/persistence/profile-state/database/profile-state-database-schema.ts:8-73`（`PROFILE_STATE_DATABASE_SCHEMA_VERSION = 3`），包含 `profile_state_meta`、`profile_state_documents`、分片表 `profile_state_document_parts`（大域按行增量写入，如会话、worktree 元数据与谱系，见 `PATCHED_SAVE_DOMAINS` in `src/main/persistence/profile-save-domains.ts:20-38`）及 `profile_state_automation_runs`。通过 `acquireOrcadInstanceLock`（`backend-entry.ts:99-124`）保证单数据根排他所有权，支持崩溃后恢复向导。
  - **多执行宿主抽象（ExecutionHost）**：每个 `Repo` / `Worktree` / `FolderWorkspace` 显式携带 `executionHostId: 'local' | 'ssh:<id>' | 'runtime:<id>'`（`src/shared/repository/repo-types.ts:67`），支持 Local、SSH（`src/main/ssh/`）、WSL（`src/main/wsl/`，甚至允许 Windows `C:\` 目录原地保留而将 Agent/Terminal/Hooks 路由进 WSL 发行版）与配对远端 `orcad` 服务器，统一通过 `RpcDispatcher`（`src/main/runtime/rpc/dispatcher.ts`）路由。
  - **渲染端高性能分块 Store**：`createChunkedStore`（`src/renderer/src/store/create-chunked-store.ts:13-120`）在 Zustand 上实现 `ChunkedSnapshotTable` 与顶层 key 级精确订阅 `subscribeKeys` + `useAppStoreKey` / `useAppStoreEntry` / `useAppStoreFields`（`src/renderer/src/store/AGENTS.md:5-26`），配合 `replaceRecordEntries` 仅通知变更 ID 的行组件。
  - **多窗口注册与信任分级**：`src/main/window/app-window-registry.ts:4-58` 区分 5 种 `full` 窗口（`main | project | bot | workspace | tab`）与 2 种最小权限 `companion` 窗口（`dashboard | space`），单例窗口按键稳态复用，多窗由 `WindowOwnershipSnapshot` 协调所有权。

- **交互入口**：
  - Preload 通过 `contextBridge` 暴露约 90 个分域 Bridge API（`src/preload/index.ts:7-120`，涵盖 `worktreesApi`、`ptyApi`、`nativeChatApi`、`runtimeApi`、`browserApi`、`gitApi`、`mobileApi` 等）；
  - 同一套业务能力同时经 WebSocket RPC 暴露给 Web Client（`src/renderer/web-index.html`）、Mobile App（`mobile/`）与 `orca` CLI（`src/cli/`）。

- **渲染载体与强依赖**：
  - **纯 Node/Bun 无头可独立运行部分**：`core-runtime`、`orcad`、SQLite `profile-state`、`RpcDispatcher`、`@orca/process-host`、Rust `orca-terminal-host`、SSH/WSL 路由。
  - **Electron / OS 原生强依赖**：多 `BrowserWindow` 与托盘/Dock/系统菜单、`safeStorage`/OS Keychain、`<webview>`/`WebContentsView`、24 个 `native/` 平台二进制。

- **运行状态**：全量 **GA 默认运行**；其中 Bun AOT 运行时由 `experimentalBunAotRuntime` 门控并可回退 Node（`bun-aot-runtime-manager.ts:71-92`）。

---

## 2. Git Worktree 与 Workspace 生命周期管理

### 四层拆解

- **数据源**：
  - **Git CLI + 原生 CoW C 工具 + 文件系统监听**：
    - 标准 Worktree 操作由 `addWorktree` / `performAddWorktree`（`src/main/git/worktrees/creation/worktree-add.ts:39-140`）驱动 `git worktree add`（显式 `--no-track -b <branch>` + `^{commit}` 防 tag 劫持 + 并发 `checkout.workers` + `stderr` 进度流解析），并通过 `withRepoRefMaintenancePaused` 避开后台 GC/维护锁冲突。
    - **APFS / FICLONE Copy-on-Write 瞬时克隆引擎**：独立 C 程序 `native/worktree-cow-clone/main.c:1-130`（1,454 行）支持 macOS APFS `clonefile()` 与 Linux Btrfs/XFS/bcachefs `FICLONE` ioctl。子命令 `clone-worktree` 校验无初始化 submodule 后，对锁定的干净模板工作树做原子 CoW 克隆，写入 `.git` 文件，**8 线程并行 stat 校验并原地修补 Git index stat 字段 + 重算 SHA-1/SHA-256 校验和 + 原子替换 index**，免去超大仓全量 `git checkout`。由 `addWorktreeWithCowTemplate`（`src/main/git/worktrees/creation/worktree-cow-add.ts:25`）与 `ensureCowTemplateForRepo`（`worktree-cow-template.ts:95`）驱动。
    - **预热池（Warm Preparation Pool）**：`src/main/workspaces/creation/preparation/worktree-create-preparation-pool.ts:55-140`（`WORKTREE_CREATE_PREPARATION_LIMIT = 3`）在后台提前检出并刷新基准分支的备用工作树，新建时通过 `takePreparation` 同步抢占认领，并在仓库移除或过期时自动驱逐清理。
    - **Sparse Checkout 稀疏检出**：`addSparseWorktree`（`src/main/git/worktrees/creation/worktree-sparse-add.ts:16-99`）使用 `--no-checkout` → `git sparse-checkout init --cone` → `sparse-checkout set` → `checkout`，失败时自动回滚分支与目录并清除 `branch.<name>.base`；支持保存和复用 `sparsePresetsByRepo`。
    - **跨工作树文件复制与共享目录**：
      - `.worktreeinclude`（`src/main/git/worktrees/content-paths/worktree-include-file.ts:8-120`，上限 1,000 条字面路径，仅复制已存在且被 `.gitignore` 忽略的文件如 `.env.local`，避免污染 diff）；
      - `worktree.sharedDirectories`（`orca.yaml` 配置或 `Repo.symlinkPaths`，`worktree-shared-directories.ts:39-140`）：仅允许共享已存在的 gitignored 目录（如 `node_modules`），macOS 优先 APFS 克隆、其余软链。
    - **磁盘空间分析**：独立 Worker `src/main/workspaces/space-analysis/workspace-space-scan-worker-entry.ts` 扫描各工作树及对话历史可回收字节数。

- **状态模型**：
  - **四类一级实体统一共存**（见 `AGENTS.md` First Class Citizen #4「Don't assume every workspace is a git worktree」）：
    1. **`Repo`**（`src/shared/repository/repo-types.ts:44-120`）：区分 `kind: 'git' | 'folder'`，持有多宿主绑定（`executionHostId`）、`worktreeBaseRef`/`worktreeBasePath`、`hookSettings`、`ghAccount`、`forkSyncMode`、`agentWorkspaceTrust`、外部 worktree 可见性策略（默认隐藏非 Orca 创建及 `claude`/`gsd` 临时 worktree，支持按源配置与收件箱导入）、`projectGroupId` 与 `workspaceCleanupPolicy` 覆盖。
    2. **`Worktree`**（`src/shared/worktree/types.ts:95-160`）：ID 为 `${repoId}::${path}` + 不可变 `WorktreeIdentity`，关联 7 类外部工单/PR 槽位（`linkedPR`、`linkedLinearIssue`、`linkedGitLabMR`、`linkedBitbucketPR`、`linkedAzureDevOpsPR`、`linkedGiteaPR`、`linkedItems[]`）、`smartTier`（智能排序层级）、`pendingFirstAgentMessageRename`（首条消息自动重命名分支/标题）、`createdWithAgent`、`sparsePresetId`、`diffComments`、`removalRecorded`（持久化待删表防崩溃残留）。
    3. **`FolderWorkspace`**（`src/shared/folder-workspaces/folder-workspace-types.ts:18-64`）：非 Git 目录工作区，亦可升级为跨多仓库的 **Multi-Repo `TaskFolder`**（`taskFolderMembers` + `taskFolderExtraRoots`，`src/main/project-groups/nested-multi-repo-project-import.ts`），并支持跨机器关联同一目录项目（`linkedFolderProjectId`）。
    4. **`ProjectGroup`**：纯侧边栏多仓库组织容器（支持扫描嵌套多仓自动导入）。
  - **Setup / Archive Hooks 与环境变量契约**：`src/main/workspace-hooks/hooks.ts:63-140` + `setup-hook-env-vars.ts:15-59`，注入 `ORCA_ROOT_PATH`、`ORCA_WORKTREE_PATH`、`ORCA_WORKSPACE_NAME`、`ORCA_WORKSPACE_ID`（同时兼容 Conductor 的 `CONDUCTOR_*` 与 `GHOSTX_ROOT_PATH`），并强制设置 `TERMINAL_GIT_CREDENTIAL_GUARD_POLICY_ENV = 'guard'` 防止无人值守脚本卡在凭证提示。
  - **安全清理与自动回收策略（Workspace Cleanup）**：
    - 6 条可独立开关规则（`WorkspaceCleanupRules`, `src/shared/workspace-cleanup/workspace-cleanup-policy.ts:12-89`）：`botWorkspaces`（默认开）、`merged`、`unchanged`（默认 1 天）、`inactive`（默认 30 天）、`automationRuns`、`orchestrationWorkers`，配两级保护 `keepWhen: 'uncommitted' | 'any-local-files'`（保护未提交/未推送改动或 `.env` 等本地文件）；
    - 注意源码明示 `WORKSPACE_ARCHIVE_SUPPORTED = false`（L77），`inactive.action === 'archive'` 目前被 Runner 跳过，仅删除实际可用；
    - `WorkspaceCleanupRunner`（`src/main/workspaces/cleanup/workspace-cleanup-runner.ts:64`）综合检测活跃终端、未保存编辑器、Bot/Review Hold、聊天历史回收；删除阶段通过 `worktree-removal-table.ts:131-185` 先写持久化删除记录、排空 watcher、先原子重命名进 Trash 目录再异步删树（`sweepStaleWorktreeTrash`, `worktree-trash.ts:61`），避免重名新建竞态。

- **交互入口**：
  - 新建工作区弹窗（支持选 Base Branch、执行宿主 Local/SSH/Paired Server/WSL、Sparse 预设、绑定 Issue/PR、选初始 Agent）、侧边栏右键菜单、Review Workspaces 清理弹窗（支持未启用规则的只读预览与 "Pin and keep"）、Settings → Workspaces；
  - CLI：`orca worktree {create,set,ps,rm,activate}`、`orca workspace cleanup {preview,run,report}`、`orca project`、`orca repo`。

- **渲染载体与强依赖**：
  - **100% 纯 Node + Git CLI + 可选原生 C CoW helper**（无 Electron/DOM 强依赖，全链路可运行在 `orcad` 无头服务）；UI 仅负责弹窗表单、清理预览与侧栏树渲染。

- **运行状态**：Worktree 创建/CoW/预热池/Sparse/Folder Workspace/TaskFolder/Cleanup 全部 **GA 默认运行**；仅「Workspace Archiving 动作」在代码中显式关闭（`WORKSPACE_ARCHIVE_SUPPORTED = false`）。

---

## 3. 终端、双层分屏/多窗布局与 Agent 编排

### 3.1 终端与 PTY 执行底座

- **数据源**：
  - **原生 Rust PTY 宿主（`native/orca-terminal-host/`）**：极薄 OS PTY / Win32 ConPTY + Job Object 守护进程（`src/main.rs:63`、`src/pty_session.rs:46,113`），严禁含 VT 仿真逻辑；走 `pty-bridge-v1` 二进制帧协议（16 MiB 上限，`0x01 CMD_JSON` / `0x02 CMD_WRITE` / `0x03 CMD_FENCED_WRITE` / `0x81 EVT_JSON` / `0x82 EVT_DATA`），默认 **Detached Server** 模式（Unix `0o600` socket `pty-host-v2.sock` + `SO_PEERCRED`/`getpeereid` + bearer token；Win SID-DACL Named Pipe），支持协议 v69+ **无损热切换接管**（`prepareHandover` / `hello { claimController, startBuffered }` / `resumeStream`，每 PTY 4 MiB 缓冲）。`ORCA_USE_RUST_PTY_HOST=0` 或启动失败（10s ping 超时防 Gatekeeper/Defender 冷扫描）时回退 `node-pty`（`src/main/pty/rust-pty-host/pty-backend.ts:28`、`node-pty-fallback.ts`）；Bun AOT `orcad` 强依赖 Rust host。
  - **独立 Terminal Daemon + Headless VT（`src/main/daemon/`）**：`DaemonServer`（`daemon-entry.ts:58`）使用原子 socket 接管协议（`bind .p<hex>` → `link` → 验死 → `rename`），内置 `HeadlessEmulator`（`src/main/daemon/emulation/headless-emulator.ts:64`）懒加载 `@xterm/headless` + `addon-serialize` + `Unicode11Addon`（支持 Kitty keyboard、OSC 7/标题扫描、ConPTY DA1 应答），空闲会话经 `idle-emulator-suspend-pacer.ts:52`（25ms 分片让步）序列化并 LZ4 压缩落盘。
  - **远端预测本地回显**：`PredictiveEchoEngine`（`src/shared/terminal/predictive-echo/engine.ts:49`，类 Mosh 的 RTT 门控 + epoch + 排除 `vim`/`less`/`ssh` + 与权威 xterm grid 对账）。

- **状态模型**：
  - 三层解耦：`orca-terminal-host`（OS PTY FD）→ `DaemonServer`（Session/scrollback/headless VT）→ Renderer Store（`TerminalTab` / `TerminalLayoutSnapshot`）。
  - **冷停放（Terminal Cold Parking）**：`terminal-hidden-view-parking.ts:12-18` 在切换离开 30s 后卸载不可见 xterm/WebGL 实例（热保留 5 分钟内最多 4 个 worktree / 6 个 tab），仅保留后台轻量 watcher，切回时从 daemon 快照无损恢复；反向索引由单一所有权模块 `acceptTerminalParkingInputs`（`src/renderer/src/store/terminals/parking/terminal-parking-input-owner.ts:108`）管理。
  - **Floating Terminal**：挂载于合成 ID `FLOATING_TERMINAL_WORKTREE_ID`（`FloatingTerminalPanel.tsx:9`），在多窗中作为临时 `WindowClaim`，共享全套多 tab/浏览器能力。

- **交互入口**：浮动终端默认 `Mod+Alt+A` / 最大化 `Mod+Alt+Shift+A`（`definitions-core-1.ts:280-309`）；终端搜索、内联图、OSC 链接、Quick Commands、设置页 GPU/连字/预测回显配置；CLI `orca terminal`（11 个子命令）与 `orca terminal-daemon {status,restart}`。

- **渲染载体与强依赖**：
  - **强依赖 Electron/Chromium**：`@xterm/xterm` `6.1.0-beta.340` + 8 addons（WebGL 带上下文恢复与隐藏释放 VRAM、Fit、Serialize、Unicode11、Search、WebLinks、Image、Ligatures）；OS PTY 需 Rust `orca-terminal-host` 或 `node-pty`。
  - **纯 CLI/复用器可复用**：`orca-terminal-host` + `DaemonServer` + Headless VT 热切换完全无 Electron 依赖。

- **运行状态**：Rust PTY Host、Daemon 热切换、WebGL、本地/SSH 冷停放、浮动终端均 **GA 默认启用**；远端预测本地回显默认关闭（`DEFAULT_PREDICTIVE_ECHO_MODE = 'off'`，需手动开启）。

### 3.2 双层分屏树、多窗口所有权与拖出弹窗

- **数据源**：宿主权威 `WorkspaceLayoutModel`（`src/shared/workspace-layout/workspace-layout-model.ts:130-136`，禁止渲染端旁路写盘，受 `check:layout-writer-ratchets` 约束）+ 主进程全局唯一 `WindowOwnershipSnapshot`（`src/shared/window-ownership/window-claim-types.ts:95-103`）。
- **状态模型**：
  - **双层二叉树**：外层 `TabGroupLayoutNode`（混合承载 `terminal`、`editor`、`diff`、`conflict-review`、`check-details`、`git-graph`、`pull-request`、`agent-session`、`browser`、`simulator`、`room` 等 11 类 Tab，`tab-types.ts:7-30`）；内层 `LayoutTerminalTab.panes.root: TerminalPaneLayoutNode`（每叶稳定 UUID `leafId`，复合键 `paneKey = "${terminalTabId}:${leafId}"`，记录 `ptyId`/`ptyGeneration`/`chatLeafId`，`terminal-tab-types.ts:90-102`）。
  - **4 类多窗声明**：`project | workspace | group | bot`（`window-claim-types.ts:12-55`）；Tab 拖出新窗生成 `GroupWindowClaim` 并记录 `returnTo: { groupId, beforeTabId }` 以便合回；主进程 `resolveRevealTargetWindow`（`workspace-window-owner.ts:59-68`）按 O1 所有权将通知/打开事件精准路由至目标 `BrowserWindow`。
- **交互入口**：`Mod+D` / `Mod+Shift+D` 终端分屏、`@dnd-kit` Tab 拖拽分屏与拖出窗口（`dropTabOutsideWindow` in `tab-window-drop.ts:7-29`）、右键菜单将 Project/Workspace 独立开窗。
- **渲染载体与强依赖**：
  - **保活覆盖层 + Chromium CSS Anchor Positioning**（`RetainedPaneHost.tsx:7-20,38-68`）：终端与聊天组件挂载在顶层稳定容器，用原生 `position-anchor` / `anchor()` 贴合槽位，跨分屏拖拽零卸载、零闪烁（Web 端降级为几何测量）。多窗协调与 CSS 锚定强依赖 Electron/Chromium；双层树模型与宿主命令模式可纯逻辑复用。
- **运行状态**：全量 **GA 默认运行**。

### 3.3 Agent 启动、识别与状态机（47 Agent / 三层融合 / 4→11 态）

- **数据源（按优先级降序的三层融合 + Structured 直推）**：
  1. **受管 Hook HTTP Server（最高优先级）**：支持 **47 个可启动 `TuiAgent`**（`src/shared/agent-launch/catalog/tui-agent.ts:1-48`），其中 **23 个接入受管 Hook 安装器**（`MANAGED_AGENT_HOOK_INSTALLERS`, `managed-agent-hook-registry.ts:57-81`），另 `opencode`/`opencode2` 与 `pi`/`omp` 走受管插件/扩展文件。各 CLI 向本机 loopback HTTP server POST JSON（含 state、prompt、toolName、toolInput、interactivePrompt、lastAssistantMessage、providerSessionId、model、subagents）；SSH/WSL 经 relay 转发。**唯一同步阻断决策 Hook**：仅 POSIX Claude Code `PreToolUse`（`X-Orca-Hook-Decision: claude-pre-tool-use-v1`，8s 超时，可执行插件 `agent.tool.before` 返回 `deny`/`updatedInput`，`src/main/agent-hooks/README.md:93-113`），其余均异步只读观察。
  2. **OSC 7501 Program Status Protocol（次优先级 + 只读伴生 Facet）**：`src/shared/program-status/` 解析并应答 `OSC 7501 ; ?`（实测覆盖 `claude`/`grok`/`pi`/`omp`/`codex`/`kimi`/`kiro`/`qoder` 8 个 Agent）。按 `hook-precedence.ts:8,94-150` 规则，Hook 永远优先，仅当 Hook 缺失/关闭或静默分歧超 **2 分钟**（`HOOK_SILENCE_BEFORE_PROGRAM_STATUS_FALLBACK_MS`）时回退 OSC 7501，同时始终保留其进度条/单行消息作为只读 facet。
  3. **PTY 窗口标题启发式 & 键盘中断推断（兜底）**：`createAgentStatusTracker`（`agent-title-status.ts:58`）识别旋转字符与关键词；`AgentHookServerStatusInference`（`server-status-inference.ts:38-150`）结合单/双 Esc 按键与标题变化补发漏掉的 `interrupted` 或已答状态。
  4. **Structured Session 直推**：SDK/ACP/JSON-RPC 会话发布 `structuredHostOwned: true`，无视 hook 超时。

- **状态模型**：
  - 传输 4 态：`working | blocked | waiting | done`（`agent-status-types.ts:32`）+ `monitoring` / `interrupted` / `subagents`；
  - UI 11 态严格排序（`AGENT_LIST_STATUS_RANK`, `agent-list-status.ts:2-36`）：`waiting(0) > blocked(1) > permission(2) > failed(3) > unconfirmed(4) > working(5) > monitoring(6) > interrupted(7) > unverifiable(8) > done(9) > idle(10)`，前 3 态聚合为 **`Needs You`**；
  - 新鲜度衰减（`agent-status-freshness.ts:4-78`）：静默超 **30 分钟** 衰减为 `unverifiable`（绝不伪装为 `done`/`idle`）；重启恢复行标记 `restoredUnconfirmed`（保留 7 天）；远端镜像用本地收包时间消除时钟漂移。

- **源码显式暴露的真实脆弱边界**：
  1. **Hook 静默审批黑洞**：`amp`/`command-code`/`cursor`/`kiro` 弹审批菜单时 Hook 仍报 `working`（`hook-silent-approval-agents.ts:4-9`），自动回车可能误批准危险操作；
  2. **OSC 7501 缺失关键元数据**：不含 prompt/reply/model/`providerSessionId`，且 OpenCode 的 OSC 7501 覆盖同目录多会话（`hook-precedence.ts:57-62`）；
  3. **PTY vs HTTP 竞态**：如 Antigravity 父代理 `done` 早于子代理 HTTP `Stop` ~100ms，需设 2s 宽限（`ANTIGRAVITY_PARENT_WAKE_GRACE_MS = 2000`）；
  4. **PTY Prompt 注入不可证伪**：`agent-launch-prompt-delivery.ts:87` 明注 `"PTY writes prove handoff, not consumption"`，且各 TUI 的 Esc 语义冲突（OpenCode 双 Esc 中断 vs Claude/Codex 空闲双 Esc 触发 rewind）。

- **交互入口 / 渲染载体**：`AgentLaunchPicker`、侧栏 Agents 11 态分组列表、窗口标题/Dock 徽章、`orca agent {list,show,read,send,wait,launch,installed,models,hooks}`。核心状态机与 Hook/OSC 引擎 **100% 纯 Node/TS，无 Electron 依赖**。
- **运行状态**：全量 **GA 默认运行**（用户可在设置关闭 hooks）。

### 3.4 Native Structured Chat UI、4 类传输引擎与中途换 Agent

- **数据源（4 类原生结构化后端，`structured-agent-runtime-metadata.ts:43-45`）**：
  1. **Claude Agent SDK**（`@anthropic-ai/claude-agent-sdk` `0.3.346`，`claude-agent-sdk-loader.ts:5`，支持长连接保活与 `CanUseTool`/`OnElicitation`/`McpServerStatus`）；
  2. **Codex App-Server 自研 JSON-RPC**（`src/main/codex/app-server/`，共享服务器复用 + rollout JSONL 历史导入）；
  3. **ACP（Agent Client Protocol，覆盖 22 个 Agent）**（`ACP_LAUNCH_SPECS`, `src/main/acp/launch/acp-launch-registry.ts:202-225`，每个 Agent 配独立方言适配器 `acp-dialects/`，支持从官方 CDN `registry.json` 自动拉取二进制）；
  4. **Pi JSONL-RPC**（`JsonlRpcPeer`, `src/main/jsonl-rpc/peer.ts:43`，承载 `pi`）。

- **状态模型**：
  - SQLite 持久化账本 `SqlAgentSessionJournal`（`journal-store.ts:1`），记录 `providerHandleChain`、account home、items 与幂等 `submissions`；
  - `structuredAgentSessionSendTurn`（`src/shared/structured-agent-session-send-turn.ts:35-95`）精确区分 `unsent | edited | pending | turn | shared | refused | none`，防并发回复错配；
  - `findConflictingStructuredAdoption`（`structured-agent-session-history-adoption.ts:76`）阻止双会话同时写同一 `providerSessionId`。
  - **4 种明确区分的切换机制**：
    1. **同 Tab TUI ↔ Chat 覆盖层**（`Tab.viewMode: 'terminal' | 'chat'`）：底层 PTY 不销毁，读本地 transcript + 向 PTY 注入按键（支持 8 个代理，`native-chat-agent-support.ts:6-15`）；
    2. **Structured Chat ↔ CLI Terminal 互转**：`runNativeChatCliFork`（Chat→CLI）与 `runCliChatResume`（CLI→Chat 对话认领）；
    3. **会话中途原位换 Agent（In-Chat Harness Switch）**：`useNativeChatHarnessSwitch`（`use-native-chat-harness-switch.ts:69`）+ 宿主 `buildProviderSwitchHandoff`（`structured-agent-session-provider-handoff.ts:55-181`），提取 ≤128 KiB / ≤256 行上下文防注入交接给新 Agent，**沿 `['ask', 'accept-edits', 'auto', 'full-access', 'own']` 阶梯只严不宽收紧权限**，并写入可视化分割线；
    4. **跨会话续接对话框**：`buildAgentSessionContinuationPrompt` 提取 `focused` 或 `full` 上下文在新 Tab 启动其他 Agent。

- **交互入口 / 渲染载体**：`Mod+Shift+J` 切 Chat 覆盖层、Composer 内 Harness Switcher 胶囊、`/` 命令与 `@` 补全、权限模式选择器。后端 4 协议与 SQLite 账本 **纯 Node/Bun 无 Electron 依赖**（Web/Mobile 复用）；前端 Tiptap + Markdown/KaTeX/Shiki/`@pierre/diffs` + 沙箱 Visuals + MCP Apps iframe 依赖 Chromium/React。
- **运行状态**：Mid-chat harness switching 已全量上线（`PROVIDER_SWITCH_RELEASED = true`）；部分子项为可选配置（`nativeChatBackgroundCompaction: false`、`nativeChatClaudeArtifactTool: false`）。

### 3.5 Sub-Worker 多智能体 DAG 编排

- **数据源**：本地 SQLite 编排库 `OrchestrationDb`（`src/main/runtime/orchestration/db/orchestration-db.ts`），持久化 Runs / Tasks (DAG 依赖边) / Dispatches / Mailbox / Decision Gates / Worker Approvals；Agent 通过内置 `orchestration` Skill 调用 **`orca orchestration *` CLI（32 个子命令）** 触发 27+ 变更 RPC（`orchestration-rpc-contract.ts:21-48`）。
- **状态模型**：
  - **启动与深度围栏**：`worker-start-method.ts:65-120` 校验作用域与提示词预算；默认最大嵌套深度 `NESTED_WORKER_MAX_DEPTH_DEFAULT = 4`（`nested-worker-depth.ts:9-56`，仅桌面端可调防失控 worker 自提上限）；本地支持 Chat/Terminal 双形态，跨机联邦 worker（`--on <server>`）当前强制 terminal-only。
  - **权限继承（只严不宽）**：`workerChatPermissionMode`（`worker-chat-permission.ts:26-87`）在 preflight 前快照协调者权限（待生效模式保守落回 `ask`），跨 Agent 时取协调者与子 Agent 默认设置中较严者，确保子 worker 永不越权；工具审批经 `orchestration.approvalAnswer` 冒泡至协调者 Chat UI 甚至手机端。
  - **`worker_done` 原子结算与防伪造**：`message-send-handler.ts:48-174` 强制非空 `--body`、显式 `--outcome succeeded|failed`、禁止群发 `@group`，以 `paneKey` / assignee handle 防身份伪造（`dispatch-mailbox-fence.ts:6`），支持 `--retry-request` 幂等重放，驱动 `evaluateDagConvergence`（`coordinator-dag-convergence.ts:6-28`）推进下游任务与死锁检测。
- **交互入口 / 渲染载体**：Agent 侧 `orca orchestration` CLI；人类侧 Native Chat 底部 **Worker Dock**（11 态 + 跨聊天计数）、内联审批卡片 `NativeChatWorkerApprovals.tsx`、Settings → Orchestration。**整套 DAG/Mailbox/权限/联邦引擎 100% 纯 Node/SQLite/CLI，零 Electron 依赖**。
- **运行状态**：全量 **GA 默认运行**（旧版 `orchestration.run` / `runStop` 已显式退役）。

---

## 4. Diff / Code Review 与内置代码编辑器

### 四层拆解

- **数据源**：
  - **Git 状态与整文件 Blob Diff（无 unified patch，无 hunk 操作）**：
    - `getStatus`（`src/main/git/source-control/status/status-read.ts:45-261`）流式读 `git status --porcelain` + 行数统计 + 冲突检测 + 锁等待与租约合并；
    - `getDiff` / `getBranchDiff` / `getCommitDiff`（`file-diff.ts:43-175`、`branch-diff.ts:12-57`、`commit-diff.ts:13-60`）通过 **`git-cat-file-batch` 进程池**并发读取左右两端完整 Blob，配合 `settledDiffCache` 缓存与超大文件降级元数据，支持 LFS 图片、PDF 与二进制对比；
    - 变更写入 `staging.ts:28-198`（`stageFile`/`unstageFile`/`bulkStageFiles`/`stageWorktreeChanges`/`resolveConflict`）与 `discard-changes.ts:26-192`（`git restore --worktree` / `git clean -ffdx`）。**源码核验无任何 hunk 级 stage/unstage/revert**。
  - **行内 Diff 批注**：持久化在 `WorktreeMeta.diffComments` / `folderWorkspaces[].diffComments`（`src/shared/file-review/diff-comment-types.ts:2-44`）。
  - **内置编辑器代码导航（无 LSP）**：渲染进程 **Web Worker + `@vscode/tree-sitter-wasm`**（`tree-sitter-runtime.ts`、`navigation.worker.ts`，单文件解析上限 512 KiB）+ **ripgrep 跨文件检索**（`symbol-definition-resolver.ts`）+ 多语言 import 解析器（TSConfig/Python/Rust/PHP/Java/barrel）；外部格式化器由主进程 `formatEditorText`（`src/main/editor/format-editor-text.ts:97-165`）调用项目 CLI。

- **状态模型**：
  - `buildSourceControlTree`（`source-control-tree.ts:109-160`）构建 `unstaged`/`staged`/`untracked` 冲突优先树；Zustand 持有 `gitStatusByWorktree` / `gitBranchChangesByWorktree`。
  - `DiffComment` 仅支持 `side: 'modified'`（`lineNumber === 0` 为文件级批注），草稿跨刷新通过首尾公共前后缀单段映射 `remapDiffCommentDraft`（`diff-comment-draft-remap.ts:4-57`）自动平移行号，Markdown 批注额外锚定 `selectedText`；持久化按 worktree 串行队列 + 乐观回滚基线 + 发送中防重锁（`diff-comment-persistence.ts:55-160`）。
  - 批注投递格式化器 `formatDiffComments`（`src/shared/file-review/diff-comments-format.ts:8-40`）生成确定性纯文本（`File:` / `Line:` / `User comment:`），经统一派发器 `sendMessageToAgent`（`agent-message-send.ts:11-83`）路由：TUI 走 `terminal.send`（带审批防误触守卫 + bracketed paste 清理 + 延迟回车），Native Chat 走 `sendStructuredAgentSessionMessage` 或写入输入框引用草稿。

- **交互入口**：
  - 右侧栏 `SourceControl`（`unstaged`/`staged`/`branch` 切换、Base Ref 选择器、文件树/列表切换、文件/目录级 Stage/Unstage/Discard、多仓 `TaskFolderUnifiedSourceControl`）；
  - 编辑器区单文件 `DiffViewer`（Monaco `DiffEditor`）与虚拟滚动多文件 `CombinedDiffViewer`（自带左侧文件树）；
  - Monaco 行号槽悬浮 `+` 按钮（支持拖拽多行选区）与快捷键、右侧栏 `notes-shelf` 汇总抽屉、`NotesSendMenu` 批量发送菜单；
  - 内置编辑器支持代码/富文本 Markdown/PDF/CSV/Notebook/图表/媒体预览，及可选 **Vim 模式**（`monaco-vim` + `VimStatusBar`，`:w` 接保存，Diff 与编辑器均可用）。

- **渲染载体与强依赖**：
  - **纯 Node/CLI 可复用**：Git 状态/Blob 读取/分支对比/文件级暂存丢弃、`DiffComment` 模型与 `formatDiffComments`、TUI/Chat 投递 RPC、ripgrep 与外部 CLI 格式化器。
  - **强 GUI 依赖**：Monaco `DiffEditor` + `changeViewZones` 挂 React 19 Root 批注卡片、`monaco-vim`、Web Worker `@vscode/tree-sitter-wasm`、图片/PDF 预览。

- **运行状态**：全量 **GA 默认运行**（Vim 为设置项开关；插件隔离自定义编辑器 frame 受 `experimentalPluginIsolatedFrames` 门控）。

---

## 5. 内嵌浏览器、Design Mode、凭据导入、模拟器、Computer Use 与视频帧标注

### 5.1 内嵌浏览器引擎（三形态混合架构）

- **数据源**：网页/本地 HTML 预览 + `BrowserSessionRegistry`（`browser-session-registry.ts:61-150`，多 Profile StoragePartition 延迟初始化与 `will-attach-webview` 白名单）。
- **状态模型**：主进程 `BrowserManager`（`browser-manager.ts:12-77`，管 `webContentsIdByTabId`、证书/弹窗/下载/Agent 锁）+ 渲染端 `webviewRegistry` 保留池防 React 卸载销毁；支持 Fit-to-pane、设备视口预设（`Mobile S/M/L`/`Tablet`/`Laptop`）与 Agent 临时视口覆盖（`Emulation.setDeviceMetricsOverride`）。
- **交互入口**：桌面浏览器工具栏/右键检查/停靠式 DevTools；**Agent 控制走 `orca` CLI + RPC → `AgentBrowserBridge`（非 MCP）**（`agent-browser-bridge.ts:38-160`，结合 `agent-browser` helper 与 `webContents.debugger` CDP 命令，暴露 `snapshot --interactive --delta`、`click`/`fill`/`eval`/`screenshot --annotate`/`console`/`network`/`intercept`/`tab annotations`，每次动作自动回报 URL/弹窗/控制台错误/DOM 增量等 `result.effects`）。
- **渲染载体与强依赖（强绑 Electron/Chromium）**：
  1. 桌面页：**Electron `<webview>`**（`browser-page-webview.ts:15-83`）；
  2. 停靠 DevTools：**Electron `WebContentsView`**（`browser-guest-devtools-dock.ts:21-23` 明注 Electron 43 `<webview>` 无法连接 DevTools 前端）；
  3. 无头 `orca serve` / 远端流式浏览：离屏 **`BrowserWindow`**（Linux 无头需 Xvfb，`offscreen-browser-backend.ts:34-160`）+ **CDP Screencast** 拉流转发键鼠。
- **运行状态**：全量 **GA 默认运行**。

### 5.2 Design Mode / Element Grab / 页面批注 / Draw 涂鸦与 Copy Tab ID

- **数据源与抓取机制**：**不走 CDP DOM Inspector**。主进程 `BrowserGrabSessionController`（`browser-grab-session-controller.ts:53-160`）经私有 IPC 驱动 Guest Preload（`src/preload/browser/element-grab/browser-guest-execution.ts:26-120`）：
  - `webFrame.executeJavaScript`（main world）：反射 `el.__reactFiber$` / `__reactInternalInstance$`（最多 35 层、6 组件）提取 `reactComponents` 与 `_debugSource`（`file:line:col`，自动剥离 webpack/turbopack 前缀，`grab-guest-react-script.ts:4-140`）；
  - `webFrame.executeJavaScriptInIsolatedWorld`（isolated world）：防篡改命中覆盖层 + 提取 selector、跨 Shadow DOM/iframe 路径、脱敏 CSS classes、16 项 `computedStyles`、a11y 与邻近元素；
  - 截图走 Electron **`guest.capturePage()`**（主进程全局互斥 `readbackThroughCaptureLane` 先隐高亮层再按缩放裁剪元素 PNG，`grab-clean-page-capture.ts:38-100`、`browser-grab-screenshot.ts:53-148`）。
- **状态模型**：`BrowserGrabPayload` / `BrowserPageAnnotation` 存于 Zustand `browserAnnotationsByPageId`（持久化丢弃瞬时截图，支持多选元素与图片附件路径）。
- **交互入口**：可拖拽浮动工具盘 `BrowserAnnotateToolPalette`（`BrowserAnnotateToolPalette.tsx:52-90`）：**Annotate (`A`)** 元素留批注、**Grab (`G`)** 拾取元素（`C` 复制 / `S` 截图）、**Draw (`D`)** 全页截图叠加 HTML5 Canvas 涂鸦（`MarkupOverlay.tsx`）；标签菜单 **Copy Tab ID**（`CopyTabIdMenuItem.tsx:31`，复制 `orcaTabId: <uuid>`，被 `orca` CLI 自动规范化为 `--page`/`--tab`）；经 `formatBrowserAnnotationsAsMarkdown`（`browser-annotation-output.ts:159-305`）复用 `sendMessageToAgent` 投递给 TUI/Chat，或由 Agent 执行 `orca tab annotations --page <id> --json` 主动拉取。
- **渲染载体与强依赖**：抓取与涂鸦强依赖 Electron Guest Preload + `capturePage()` + Canvas；Markdown/纯文本载荷格式化与 `orca tab annotations` 可纯文本复用。
- **运行状态**：全量 **GA 默认运行**。

### 5.3 浏览器 Profile / Cookie / 密码 / 扩展导入

- **数据源**：支持 8 个 Chromium 浏览器（Chrome/Edge/Arc/Brave/Chromium/Comet/Helium/Vivaldi，`browser-cookie-source-profiles.ts:53-135`）+ Firefox + Safari；通过 WAL-safe SQLite 快照 + 跨平台密钥解密（macOS `security` Keychain + PBKDF2；Linux `v10`/`v11` libsecret/`v12` XDG Portal HKDF；Windows DPAPI，显式跳过 Chrome `v20` app-bound 加密值，`browser-cookie-key.ts:35-120`、`browser-password-chromium-import.ts:130-147`）。
- **状态模型 / 交互入口 / 强依赖**：`importBrowserDataFromBrowser`（`import-browser-data.ts:34-120`）分四类隔离执行；桌面导入向导 + 登录页单站导入横幅 + CLI `orca cookie {sources,import,refresh,get,set,delete}`（Agent 发起导入需用户审批且上限 10 站，受团队策略门控）。SQLite 读取与解密为纯 Node，写入目标强依赖 Electron `session.fromPartition` 与扩展加载器。
- **运行状态**：全量 **GA 默认运行**。

### 5.4 移动模拟器（Emulator Pane）、Computer Use 与视频帧标注

| 能力 | 数据源 | 状态模型 | 交互入口 | 渲染载体与强依赖 | 运行状态 |
|---|---|---|---|---|---|
| **Emulator Pane** | `EmulatorBridge`（`emulator-bridge.ts:27-150`）：iOS `xcrun simctl` + `serve-sim`（H.264 AVCC / MJPEG + a11y 树）；Android `adb` + `scrcpy-server.jar`（H.264 Annex-B + UHID + UIAutomator + Logcat） | `EmulatorSessionRegistry` 绑定 worktree 与设备（Android 切换保活）；主进程 IPC 视频流转发 | `EmulatorPane.tsx` 设备帧/触控/旋转 + CLI **`orca emulator`**（16 子命令） | UI 画面强依赖 **WebCodecs/Canvas** + Electron IPC；`EmulatorBridge` 与 `orca emulator` CLI 可无头独立运行 | **GA 默认可用**（独立于已废弃的 `experimentalMobile`） |
| **Computer Use** | 独立 Node Sidecar（`computer-sidecar.ts:1-150`）路由至三端原生运行时：macOS Swift `native/computer-use-macos`（AXUIElement + Unix Socket）、Linux Python AT-SPI、Windows PowerShell UIA | `ComputerTreeBaselines` 每次交互输出无障碍树增量 diff；强制拦截高危快捷键（`computer-blocked-key-combos.ts`） | CLI **`orca computer`**（16 子命令：`snapshot`/`click`/`type-text`/`hotkey` 等） | **零 Electron/浏览器渲染依赖**；强依赖宿主 OS 无障碍与键鼠注入权限 | **GA 已接线**（仅受云端团队策略 `computerUse` 门控） |
| **视频帧标注** | 主进程注册 Electron Range 流协议 **`orca-media://`**（`media-preview-protocol.ts:51-100`）喂给 Native Chat 媒体查看器 `<video>`（注意普通编辑器 `MediaViewer.tsx` 无标注能力） | `NativeChatMediaNote`（`native-chat-media-notes.ts:7-30`）：归一化 `0..1` 坐标的 `pin`/`box` + 毫秒 `time`（`1/30s` 吸附）；单条消息上限 8 帧；仅驻留内存，关闭时烧录成 PNG（严格 CRC 校验）+ 编号文本进草稿 | Native Chat 回复中点击本地视频链接打开 `NativeChatMediaViewer` → 暂停插钉/画框 → 关闭自动附带 `demo-0_01.2s-notes.png` 与 `At 0:01.2 ...` 编号正文 | **强依赖 Electron `orca-media://` + `<video>` + `<canvas>` + Native Chat 草稿附件**（Web/SSH 显式降级为普通查看） | **GA 默认启用**（仅桌面本地工作区） |

---

## 6. 外部工单与 PR / CI 集成（GitHub / GitLab / Bitbucket / AzDO / Gitea / Linear / Jira / Google / Composio）

### 6.1 托管代码审查与 CI（5 大 Git 托管平台）

- **数据源**：
  - **GitHub（`src/main/github/`）**：以 **`gh` CLI** 为执行通道，侧栏 15ms 窗口合并最多 3 个 PR 成单次 GraphQL 查询（`pull-request-sidebar-batch.ts:15-98`）；Checks 三级回退（GraphQL 含 legacy statuses/suite approval → REST → `gh pr checks --json`，`get-pr-checks.ts:36-234`），**禁用 `gh` 磁盘缓存**，改用自研 head-SHA 缓存 + 请求合并 + `graphql`/`core` 双速率预算；Job 日志调 `gh api .../jobs/{id}/logs`（64 MiB 缓冲）；Fork PR 自动识别 `head.repo != origin` 并构造 `pr-<owner>-<repo>` 推送目标（`pull-request-push-target.ts:51-167`）；Stack PR 支持 direct merge / merge queue（`merge-pr.ts:21-100`）；统一轮询节拍（选中 60s / 未选中 120s / 无 PR 15m / merged 终态停轮询，`review-refresh-policy.ts:9-149`）；`PRWatchService`（`pr-watch-service.ts:34-200`）监控聊天气泡中关联的 PR（14 天窗口），CI 终态自动回写单行事件进聊天。
  - **GitLab（`src/main/gitlab/`）**：以 **`glab` CLI** 为通道（最大并发 4，`glab-request-admission.ts:4-63`），自动展开最多 20 个下游子 Pipeline/Bridge 图（`pipeline-job-graph.ts:16-120`），带主机负缓存指数退避防密钥链弹窗风暴。
  - **Bitbucket / Azure DevOps / Gitea（纯 HTTP REST，无外部 CLI）**：直连各自 REST API（`bitbucket/client.ts`、`azure-devops/client.ts` 识别 `x-ms-continuationtoken` 防误报绿、`gitea/client.ts` 过滤陌生人 Fork PR）。
- **状态模型**：统一 `HostedReviewInfo`（`hosted-review-contracts.ts:12-60`）挂接至 Worktree 7 槽位与 `pushTarget`。
- **交互入口**：PR 详情页（Conversation/Checks/Combined Diff/Merge 栏）、右侧栏 Checks/Comments 面板；**一键喂给 Agent**：`fixBrokenPullRequestChecks`（`pull-request-page/checks/fix-launch.ts:40-130`）抓取前 5 个失败 Job 最后 150 行日志构造修复提示词（`pr-checks-fix-prompt.ts:4-100`）直投 Agent，`buildPRCommentsResolutionPrompt`（`pr-comments-resolution-prompt.ts:6-71`）序列化未解决 Review 线程（含路径/行号/outdated/threadId）投递 Agent。
- **渲染载体与强依赖**：拉取、缓存、`PRWatchService` 与提示词构造全为 **纯 Node/TS**（GitHub/GitLab 依赖宿主已认证 `gh`/`glab` CLI）；仅 PR 详情页与移动端面板依赖 React/RN UI。
- **运行状态**：5 平台全量 **GA 默认运行**。

### 6.2 Linear / Jira / Google / Composio

- **数据源与认证**：
  - **Linear（`src/main/linear/`）**：支持静态 API Key 或 PKCE OAuth（24h token 提前 60m 自动刷新+轮换），自研 `LinearGraphQLClient` 支持多 Workspace 扇出查询（`linear-token-store.ts:57-85`、`linear-graphql-client.ts:16-98`）。
  - **Jira（`src/main/jira/`）**：支持多站点、Cloud（v3 + scoped token）与 Server/DC（v2 Basic/Bearer），覆写 `User-Agent: Orca` 避开 Atlassian XSRF 拒绝，支持 Markdown↔ADF 互转与鉴权附件图片协议。
  - **Google（`src/main/google/`，面向 Bots）**：主机本地 OAuth 2.0（零 Orca Cloud 依赖），支持 Gmail/Calendar/Drive/Docs/Sheets/Contacts 与 60s tick 自动化触发器（`google-trigger-runtime.ts:10-100`）。
  - **Composio（`src/main/composio/`，面向 Bots）**：用宿主 owner project key 调 `api/v3.1`，为每 Bot 分配独立 Composio user 与受控本地代理 MCP 会话，显式禁掉 `manage_connections`/`workbench` 防泄露连接链接。
- **状态模型 / 交互入口 / 强依赖**：统一 `TaskProvider`（`github|gitlab|linear|jira`）与 `WorkspaceLinkedItem` 挂接至 Worktree；桌面 `TaskPage` / 移动端可点击任意 Issue 一键 `launchWorkItemDirect` 建 Worktree 并启动 Agent；CLI 暴露 `orca linear`(32)、`orca jira`(20)、`orca google`/`gmail`/`calendar`/`drive`/`docs`/`sheets`/`contacts` 与 `orca bot-composio`。全为纯 Node HTTP 实现（无头模式下加密凭证回退 plaintext 并显式标注）。
- **运行状态**：全量 **GA 默认运行**。

---

## 7. 通知、Activity Center 审批队列、Orca Bots 与远程控制

### 7.1 通知、Activity Center 与 Needs You 审批队列

- **数据源**：`createNotificationDeliveryService`（`notification-delivery-service.ts:67-160`）汇聚 Agent 终态/提问/权限等待、终端响铃与 Bot 通知，先亮托盘注意图标 → 广播手机推送 → 受静音/聚焦/冷却门控发桌面横幅；三端原生辅助：`native/notification-status-macos/main.swift`（`UNUserNotificationCenter` 真实授权检查）+ `MacMenuBarTray`、`native/linux-launcher-badge/launcher-badge.py`（D-Bus Unity LauncherEntry 角标）、`native/windows-notifications/src/addon.cc`（N-API 调 `NtQueryWnfStateData` 读 Windows 专注助手勿扰状态）；多窗 Dock 计数由 `UnreadDockBadgeCoordinator`（`unread-dock-badge-coordinator.ts:20-76`）协调；手机离线系统通知走独立 Cloud Run 服务 `cloud/apps/push`（X25519 挑战换 24h 会话发 APNs/FCM）。
- **状态模型**：
  - `resolveAgentAttention`（`agent-attention-policy.ts:65-119`）过滤静音、`coordinatorOnlyNews` 与 `botSpawnedNews`；
  - **Activity Inbox**（`activity-inbox.ts:28-111`）仅收拢 **需要人工动作的 ask（`waiting|blocked|permission`）** 与 **终态 outcome（`done|failed|unconfirmed`）**，永不混入 `working` 噪音；待办 ask 即使点 "Mark all read" 仍保红点直到回答；横向聚合 Bot `Needs You` 与实时访问审批；
  - **Needs You vs Up Next**：`needsYouFold`（`needs-you-fold.ts:4-41`）保证 **审批类行（`approval: true`）永置顶且绝不折叠**，其余最多展示 5 条；`Up Next`（Bot 巡检建议）绝不计入红点。
- **交互入口 / 强依赖**：左侧 App Rail Activity Inbox、Bot Activity Panel、托盘/Dock/手机推送。注意力状态机纯 TS；系统通知/角标/勿扰检测强依赖 Electron + 3 端原生辅助；手机推送强依赖 Orca Cloud `apps/push`。
- **运行状态**：`experimentalAppRail: true`、`experimentalActivityCenter: true`（`default-experimental-settings.ts:14-15`）已默认开启（保留实验开关可退回）；旧版 `experimentalActivity: false` 已默认关闭。

### 7.2 Orca Bots、Bot Groups 与 IM 连接器

- **数据源（云端网关 vs 本地直连双轨）**：
  - **云端连接器（需登录 Orca Cloud）**：`ConnectorCloud`（`connector-cloud.ts:28-140`）覆盖 **Slack、Linear、GitHub、Discord、Webhooks**，采用「轻量 WebSocket 唤醒帧（无载荷防泄密）→ 触发立即 HTTP Poll」模型，通过 `hello` 动态协商特性（`files.direct`、`slack.mirror`、`reply.card`、`bots.shares`）。
  - **本地直连 IM 连接器（无需 Orca Cloud，纯主机运行）**：
    - **Telegram**（`telegram-poller.ts:12-100`）：按 bot token 长轮询 `getUpdates`（30s），本地持久化 offset；
    - **Feishu / Lark（飞书）**（`lark-ws-client.ts:1-100`）：自研轻量 `ws` 客户端 + 手写 `pbbp2` Protobuf 帧编解码与分片重组，支持飞书进度卡片实时 patch；
    - **iMessage**（`src/main/imessage/`）：macOS 专属，独立 worker 读 `~/Library/Messages/chat.db` 快照 + `osascript` 驱动 `Messages.app` 发送文本/文件。
  - **统一出站文件发送**：`local-connectors/outbound-files.ts:51-90` 魔数嗅探 + 排队在文本后发（Lark 30MB/图 10MB、Telegram 50MB/图 10MB、iMessage 50MB）。
- **状态模型**：每个 Bot 寄居在隐藏 Bots 项目组下的专属目录（`bot-controller.ts:17,79-118`），持有 `bot.json`、**`SOUL.md`**（人格与禁令，`bot-soul.ts:1-32`）、**`MEMORY.md`**（带锚点防漂移与后台整理）及独立工具/MCP 隔离；区分持久 **Home Chat** 与 **Side Chats**（来自 IM/自动化/巡检/任务拆分，7 天静默自动关闭但保留历史）；**Bot Groups**（`BotGroupRuntime`, `bot-group-runtime.ts:60-120`）用 SQLite + 结构化邮箱 + `@mention` 交接实现多 Bot 群聊室。
- **交互入口 / 强依赖**：桌面 Bots 导航/面板、移动端 Bots、42 个 `orca bot *` CLI 子命令、外部 IM 通道。Bots 引擎与 Telegram/Lark 连接器 **纯 Node 可无头运行**；Slack/Discord/Webhooks 强依赖 Orca Cloud；iMessage 强依赖 macOS FDA + Automation 权限。
- **运行状态**：
  - **GA 默认开启**：Bots 总开关（`botsEnabled !== false`）、Slack/Linear/GitHub/Google/Webhooks、Telegram & Feishu/Lark（支持云端 kill-switch）；
  - **云端门控 Beta**：**Discord**（需云端返回 `discord.allowed`，否则 `discord_off`，`connector-bot-discord-contract.ts:18`）；
  - **实验默认关闭**：`experimentalSlackQuestionCards: false`；
  - **仅未打包开发版（Dev-only）**：**iMessage**（`imessage-switch.ts:6-17` 要求 `darwin` + `ORCA_IMESSAGE_CONNECTOR=1` + **`!isPackaged()`**，正式打包版硬关闭）。

### 7.3 远程控制：`orca serve`、Relay、E2EE v2、Web Client 与 Mobile App

> 注：`src/main/provider-relay/` 是**本地持久化 Agent 进程中继**（把 Claude/Codex/ACP 子进程托管进独立 Daemon 使重启桌面不丢会话），不是远程云中继。

- **数据源与传输/加密**：
  - **Headless Server（`orca serve` / `orcad`）**：默认端口 `6768`，默认仅允许 localhost/LAN/Tailscale（`100.64/10`、`fd7a:115c:a1e0::/48`），支持 `--supervise` 熔断守护与 `orca serve service install`（LaunchAgent / systemd user unit，`src/cli/specs/serve.ts:4-120`）。单端口同时托管 WebSocket RPC（上限 128 连接）与静态 Web Client（`/web-index.html`）。
  - **三路径自适应切换**：LAN 直连 ↔ Tailscale 直连（无云依赖、自动探速切换，`host-direct-endpoint-refresh.ts:20-53`）↔ **Orca Cloud Relay**（`DesktopRelayService`, `desktop-relay-service.ts:44-130` 按需建立出站 WS 至 Cloud Run `apps/relay` 或 Cloudflare Workers Durable Objects `apps/relay-edge`，云端仅做密文帧拼接）。
  - **端到端加密（E2EE v2 为主力）**：`mobile-e2ee-v2-contract.ts:1-120` + `paired-e2ee-v2-key-schedule.ts:1-45`（`@noble/hashes` 纯 JS 实现，兼容无 `crypto.subtle` 的局域网 HTTP 浏览器与 Hermes）对 X25519 共享密钥做 `HKDF-SHA256` 派生双向独立密钥，封装 `XSalsa20-Poly1305` / `AES-256-GCM`（42 字节 AAD + 64 位单调计数器防重放，绑定 `transport` 与 `relayHostId` 防跨通道重放）；设备身份用 Ed25519（`nacl.sign`），配对码为 10 分钟一次性票据（`pairing-ticket-exchange.ts:13-60`）。
- **状态模型**：`DeviceRegistry` 区分 `scope: 'mobile' | 'runtime'`、`local-only | relay` 与 `grant-desktop-control`；移动桥接单帧上限 640 KiB / 分块 RPC 8 MiB；支持一台桌面把配对的远端服务器/WSL 转发给同一手机（`MobileDesktopRelay`）。
- **交互入口**：CLI `orca serve`（打印终端 ASCII 二维码）、`orca pair {mobile,devices,revoke}`、桌面 Settings → Mobile / Remote Orca Servers、Web Client、Expo/React Native Mobile App（`mobile/`）。
- **渲染载体与强依赖**：`orcad` / WS RPC / E2EE v2 / LAN & Tailscale 直连 **零 Electron 依赖、零云依赖**；跨外网穿透与手机离线推送强依赖 Orca Cloud（`apps/relay` + `apps/push`）；Mobile App 为独立 iOS/Android Expo 原生包。
- **运行状态**：全量 **GA 默认运行**（`experimentalMobile` 设置键已无业务门控引用；`apps/relay-edge` Edge-native director 为按配置暗上线）。

---

## 8. MCP Hub、Hooks / Automations、Skills / Plugins / CLI 与快捷键 / `Cmd+J`

### 8.1 外部 MCP 管理中心 + Loopback 凭证中继 + MCP Apps in Chat

- **数据源**：
  - 统一主机列表 `<userData>/mcp-servers/.orca/bot-tools.json`（`mcp-host-list.ts:91-100`）；支持从各 Agent 已有 JSON/TOML 配置发现/导入及接收插件声明的 MCP Server；
  - 凭证保存在主机安全存储，由 `BotToolRelay`（`src/main/bots/tool-relay/bot-tool-relay.ts:36`）在 `127.0.0.1` 注入 Header/Bearer Token，**Agent 进程永不接触明文凭据**；
  - **MCP Apps in Chat（SEP-1865，协议 `2026-01-26`）**：读取 MCP Tool `_meta.ui.resourceUri`（`ui://` HTML，MIME `text/html;profile=mcp-app`），主进程捕获 ≤3 MiB 快照与严格 CSP（禁 loopback/`frameDomains`，`native-chat-mcp-app.ts:3-87`、`mcp-app-snapshot.ts`），Claude 走 `ClaudeMcpAppCapture`（需 CLI 能力 `mcp_tool_ui_meta_v1` + `mcp_read_resource_v1`），Codex 走 app-server `mcpServerStatus/list`；
  - **MCP Skills（协议 `2026-07-28`）**：`mcp-skills-client.ts:15` 探测 `server/discover`、`skills/get`（旧服务器缓存 `none`）。
- **状态模型**：
  - `McpServer`（`src/shared/mcp-servers/mcp-servers.ts:109-133`）覆盖 **10 个 Agent**（`claude`/`codex`/`opencode`/`copilot`/`pi`/`amp`/`grok`/`cursor`/`droid`/`antigravity`），作用域精确到 Repo 或 Folder（禁 Worktree 粒度）；
  - **双分发模式**：① 按会话启动注入（`session-mcp-launch.ts:83` + `ORCA_MCP_TOKEN`，带 `epoch`/`digests` 漂移检测）；② 静态文件托管（`grok`/`cursor`/`droid`/`antigravity` 授权后写入 `orca mcp connect --id <id> --agent <agent>`，运行时经 `HttpBridge` 将 stdio 桥接回 loopback relay 并支持 Orca 重启自动握手重放与 Antigravity schema 规范化）；
  - **单进程共享池**：`SharedMcpProcesses`（`shared-mcp-processes.ts:108`）对勾选 `sharedProcess` 的 command MCP 按指纹只起 1 个子进程以 Streamable HTTP 复用给所有会话（10s 失败冷却）；
  - **MCP App 宿主状态机**：`createMcpAppHost`（`mcp-app-host.ts:74`）提供 JSON-RPC 2.0 双向通信（单消息 256 KiB / 文件下载 36 MiB、并发上限 16、工具回调用需 `confirmTool` 确认）。
- **交互入口 / 强依赖**：Settings → MCP Servers（支持粘贴命令/JSON 自动解析）、CLI `orca mcp {connect,exec,list,stdio-bridge}`、`mcpServers.*` RPC。Loopback 中继、单进程池、`orca mcp connect` 与 MCP Skills 全为 **纯 Node.js（支持无头/远程）**；MCP Apps in Chat 强依赖 Chromium 沙箱 `<iframe srcDoc>` + Popover API + Electron 导航守卫（`host-frame-navigation-guard.ts:14`）。
- **运行状态**：外部 MCP 中心 **GA 默认运行**；MCP Apps in Chat **已接线（按 Claude/Codex CLI 上报能力自动门控）**。

### 8.2 Workspace Hooks (`orca.yaml`) 与 Scheduled / Event Automations

- **数据源**：
  - `orca.yaml`（`parseOrcaYaml`, `orca-yaml.ts:190`）支持 `scripts.{setup,initialize,refresh,archive}`、`setupAgentStartupPolicy`、`issueCommand`、`defaultTabs`、`commands`、`secrets`、`environmentRecipes`、`worktree.{sharedDirectories,include}`；且内置**竞品配置自动导入器**（`setup-script-imports.ts:39-62`，按优先级识别 `.superset/config.json`、Conductor、Codex Environment、`.cmux/cmux.json`、Cursor Environment、Capy、lockfile、Copilot setup、Devcontainer）；
  - Automations 支持 **Cron 与 RFC 5545 RRULE** + **事件触发器**（`AUTOMATION_EVENT_KINDS`, `automation-event-triggers.ts:18-49`：Slack 3 种、**GitHub 21 种**、Linear 4 种、Webhook、主机本地轮询的 Gmail/Calendar 2 种）+ 自动发现并纳管外部 **OpenClaw** 定时任务（`~/.openclaw/cron/jobs.json`, `external-manager-discovery.ts:32`）。
- **状态模型**：
  - Hook 采用**内容哈希信任模型**（`PersistedTrustedOrcaHooks` 记 `previousContentHashes[]`，切分支不反复弹窗），执行器 120s 超时 / 10 MiB 截断，原生支持 Bash / Windows `cmd.exe` / WSL；
  - `Automation`（`automation-definition.ts:45-105`）支持 `workspaceMode: 'existing' | 'new_per_run'`、`reuseSession`（终端模式按 `reuse|busy|unreported|none` 安全复用）、`AutomationBotTarget`（新建或延续 Bot Chat + 多通道结果路由）、`once` 一次性等待（如 `watch-pr`）与 `precheck` shell 门禁；`AutomationService`（`automation-service.ts:50`）60s tick + 暗唤醒门禁 + 重启补跑 + 自动归因 token 用量。
- **交互入口 / 强依赖**：CLI `orca automations`（10 子命令）、UI Automations 页面。Hooks 与 Chat/Bot 自动化全为 **纯 Node 无头可运行**；`terminal` 模式依赖 Electron 窗口图，Slack/GitHub/Linear/Webhook 依赖 Orca Cloud。
- **运行状态**：全量 **GA 默认运行**。

### 8.3 Skills、四级权限 Plugins Marketplace v2 与 `orca` CLI

- **Skills（`src/main/skills/`）**：多源发现（各 Agent 全局目录、项目、WSL、SSH、插件、MCP Skills）+ **11 个随包内置 Skills**（`orca-cli`、`orca-computer-use`、`orca-emulator`、`orchestration` 等，事务化原子替换 + SHA-256 防覆盖本地修改）+ `SkillCloudService` 签名直传云分享；CLI `orca skills`（6 子命令）。
- **Plugins Marketplace v2（`src/main/plugins/`）**：`orca-plugin.v2.schema.json` 支持官方/社区/Git/本地目录、保留前缀防冒充、远程 kill-list 与团队策略；**4 级最小权限执行档位**：`data`（主题/语法/字体/语言包）→ `declarative`（命令/快捷键/VM 配方/MCP/Skills）→ `sandboxed-ui`（自定义面板/编辑器/侧栏卡片，强依赖 Electron 自定义协议与沙箱 iframe）→ `trusted-worker`（隔离 Node Worker 进程支持 `.ts` 热转译、事件/钩子/Agent Harnesses/Task Sources），覆盖 **22 类 `contributes`**；CLI `orca plugin` 含 **30 个子命令**（含 `dev watch/reload/emit`）。
- **`orca` CLI（`src/cli/`）**：懒加载入口（`cli-main.ts:51`），连接本地/远端 `orcad`，支持 `--json`，单 URL 参数自动转 `open-url` 充当系统 `BROWSER`；共 **~90 组、300+ 子命令**，完整覆盖服务配对、账号、Worktree/终端/窗口/端口、Agent/32 个 Orchestration 命令、42 个 Bot 命令、Slack/Linear/Jira/Google、30+ 浏览器自动化与 Cookie 命令、16 个 Computer Use 与 16 个 Emulator 命令、MCP/Plugin/Skills/Artifacts/VM。
- **运行状态**：全量 **GA 默认运行**。

### 8.4 Shortcuts / Keybindings 与 Command Palette（`Cmd+J` / Quick Open）

- **数据源**：用户键位 JSON + 4 组内置默认定义（`definitions-core-{1..4}.ts`）+ macOS 系统热键冲突检测；`Cmd+J` 聚合 6+ 候选源（Worktrees、项目/新建行、打开 Tabs、Quick Actions + 插件动作、双语/同义词设置索引、任务/PR 搜索）；Quick Open 走 ripgrep。
- **状态模型**：`KeybindingService`（`keybinding-service.ts:50-185`）带单调 `generation` 热重载、键盘布局感知、双击修饰键检测与输入框拦截策略；`Cmd+J` 排序引擎（`palette-results.ts:54-59`、`palette-ranking.ts:28-109`）按 **语义质量分级**（`exact-intent | visible-prefix | partial-evidence`）置顶分类，融合编辑距离容错与时间衰减活跃度；Quick Open 用 `WeakMap` 实现输入追加时的**增量窄化检索** + Top 50 定长堆（`quick-open-path-search.ts:63-111`）。
- **交互入口 / 强依赖**：`Cmd+J` / Quick Open / Settings → Shortcuts；匹配算法纯 TS，弹窗与按键捕获依赖 Electron/DOM。
- **运行状态**：全量 **GA 默认运行**。

---

## 9. 源码中实际运行的特有编排机制

| 特有机制 | 数据源 | 状态模型 | 交互入口 | 渲染载体与强依赖 | 运行状态 |
|---|---|---|---|---|---|
| **多账号管理、配额探测与自动 Failover** | 独立 `CLAUDE_CONFIG_DIR` + **指针文件**（`ClaudeProfileRouter`, `claude-profile-router.ts:66`）让运行中终端感知切号；独立 `CODEX_HOME`；Antigravity Vault；`RateLimitService`（`rate-limit-service.ts:41`）覆盖 **12+ Provider**；独立 Worker 增量扫描 JSONL 用量（带字节偏移检查点） | 限额触发（Chat `HostUsageLimitCut` / 终端 Hook `terminal-usage-limit-detect.ts:56`）→ 写入 `accountCooldowns` / `accountFallbackCooldowns` → `resolveNextHostAccountLogged` 跳过暂停/冷却/非订阅号 → 终端经 `partitionSafeSwitchSessions`（`account-switch-smart-sessions.ts:71`）区分 **safe（idle 无草稿无远程查看，自动重启恢复）vs held（忙碌，挂起弹 Toast）** | Settings → Accounts（排序/暂停/开关）、状态栏配额浮层、聊天 `/usage`、CLI `orca account` | 探测、冷却、指针路由与 Native Chat 切换为 **纯 Node（支持 Headless）**；终端空闲判定联动 Renderer；凭据读取依赖 OS Keychain/DPAPI | **已出实验区，默认关闭（Opt-in）**（`automaticAccountSwitching`，`terminal-settings-migrations.ts:119`） |
| **端口发现、`.orca.localhost` 命名反代与转发** | 独立子进程扫描 macOS `netstat` / Linux `/proc/net/tcp`（防阻塞主线程，带超时退避）+ 终端输出 URL 嗅探（`advertised-url-watcher.ts`） | 进程 CWD 精准归属 Worktree；`LocalhostWorktreeLabelProxy`（`localhost-worktree-label-proxy.ts:24`）本地起 HTTP/WS 反代映射 `http://<label>.orca.localhost:<port>`；`SshPortForwardManager` 持久化 SSH/配对隧道并自动避冲突 | `WorkspacePortScanner.tsx`（一键打开/转发/Kill）、CLI `orca ports` | **100% 纯 Node.js**（`node:http`/`node:net`/OS 命令），零 Electron 依赖 | **GA 默认运行** |
| **AI Vault 跨 Agent 全文检索 & 13 路外部 SQLite 隔离读** | 独立子进程扫描全部 Agent 本地/WSL/远端历史 + SQLite 解析缓存；`ForeignSqliteReaderClient`（`foreign-sqlite-reader-client.ts:57-69`）将读 Cursor/OpenCode/Codex/Browser 的只读 SQLite 拆成 **13 条独立 Lane 子进程**（连 Codex Host 与 WSL 拆开防 9P 卡死） | `SessionSearchEngine`（`session-search-engine.ts:74`）WAL SQLite 快照 + 倒排 postings + 查询操作符 + 600 候选上限 + 游标分页 | 全局会话检索面板、CLI `orca search` | **纯 Node + 原生 SQLite 子进程**，零 Electron 依赖 | **GA 默认运行** |
| **进程/Worktree 内存遥测**（`src/main/memory`） | OS 进程表（macOS footprint / Win CIM / `ps`）+ `Electron.app.getAppMetrics()` + 主进程堆分配采样器与尖峰捕获 | `collectMemorySnapshot`（`collector.ts:49`）按 PTY / Agent / Teammate 进程树与 Worktree 归属 CPU 与 Private Memory | Diagnostics / Memory 视图 | OS 命令纯 Node；Electron 桶依赖 Electron | **GA 默认运行** |
| **Artifacts 分享 & Notebook Python 内核** | Artifacts 写 `create-intent` 崩溃幂等发布至 Orca Cloud（`artifact-publisher.ts:77`）；Notebook 拉起 `kernel-bridge.py` 经无限行长 NDJSON 流驱动 `ipykernel`（`notebook-kernel.ts:65`） | Artifacts 按 `profile+org+sourceKey` 串行队列维护 `slug`/`editToken`；Notebook 管多内核执行/中断生命周期 | CLI `orca artifacts`（5 子命令）、编辑器分享按钮、Notebook 编辑器 | Artifacts 纯 Node + Orca Cloud；Notebook 纯 Node + Python `ipykernel` | **GA 默认运行** |
| **本地语音听写 & AI 润色**（`src/main/speech`） | 原生 C++ **`transcribe-cpp` + GGUF 模型**（Parakeet TDT v3 / SenseVoice / Whisper / Nemotron）+ Silero VAD GGUF 在隔离进程跑 + 可选 OpenAI 云端转写与 LLM 润色 | 按用户设置懒加载 `SttService`（`speech-runtime-service.ts:89`），带 GPU 失败自动回退标记与按仓库自定义词典（`Repo.dictationTerms`） | 听写快捷键/麦克风按钮、CLI `orca speech openai-key` | **强依赖 Renderer WebAudio 麦克风采集 + 原生 `transcribe-cpp` addon** | **GA（按设置懒加载）** |
| **Ephemeral VM / Profiles / Doctor / Managed CLI / 无头文本生成** | `orca.yaml` `environmentRecipes`（`ShellRecipeDriver`, `runtime-service.ts:96`）；`orca-profile-index.json` 多档案隔离；`runEnvironmentDoctor` 仓库依赖体检；`managed-agent-cli-registry.ts` 托管 9 个 CLI 副本；`text-generation` 调只读 Agent CLI 生成 Commit/PR/分支/标题 | VM 走 write-ahead 持久化防云机泄露；Profile 支持崩溃安全跨档迁移与企业托管策略；Managed CLI 永远让位给用户本机安装；文本生成带并发车道与模型降级重试 | 新建工作区环境选择器、Profile 切换器、CLI `orca vm`/`orca profile state`、Commit/PR 生成按钮 | 全部核心逻辑为 **纯 Node + Shell/SSH/Agent CLI**（仅 Profile 浏览器分区联动 Electron） | **GA 默认运行** |

---

## 10. 全局能力盘点、运行状态与移植依赖分层总表（面向 Herdr 借鉴前置切分）

下表将 Orca 全部源码核验能力按 **「Electron / Chromium / Cloud 强依赖剥离度」** 分成三档，供后续与 Herdr App 0.1.21 的 Layout / Mod 边界做精准对齐：

| 移植可行性分层 | 能力模块 | Orca 运行状态 | 核心实现与强依赖说明 |
|---|---|---|---|
| **Tier A：纯 CLI / 协议 / 状态机（零 Electron 强依赖，最易被终端/Mod 体系借鉴）** | 1. Agent 识别与 4→11 态状态机（23+ 受管 Hook + OSC 7501 + 30min `unverifiable` 衰减 + 静默审批黑洞清单） | GA | 纯 Node/TS + loopback HTTP + OSC 解析；无需改造渲染引擎即可驱动侧栏/状态条/通知 |
| | 2. Worktree 生命周期（CoW C 克隆器、预热池、Sparse 预设、`.worktreeinclude`、`sharedDirectories`、`orca.yaml` + 竞品导入、6 规则安全清理与 Trash 延迟删） | GA（Archive 动作关闭） | 纯 Git CLI + Node + 可选 1.4k 行零依赖 C helper |
| | 3. Sub-Worker SQLite DAG 编排（`orca orchestration` CLI、深度限制、权限只严不宽继承、`worker_done` 防伪造幂等结算、审批冒泡） | GA | 本身即 CLI-first + SQLite，完全脱离 GUI 运行 |
| | 4. 外部 MCP 管理中心（Loopback 凭据中继 `BotToolRelay`、`SharedMcpProcesses` 单进程复用、`orca mcp connect` stdio↔HTTP 桥接） | GA | 纯 Node HTTP + 子进程；解决多 Agent 凭据暴露与进程爆炸痛点 |
| | 5. 多账号路由、12+ Provider 配额探测与自动 Failover（指针文件 + 冷却表 + `safe vs held` 会话迁移判定） | Opt-in GA | 纯 Node + 文件系统；终端侧只需一个空闲/草稿查询钩子即可安全自动切号 |
| | 6. 端口扫描 + `.orca.localhost` 命名反代 + SSH 隧道管理 | GA | 纯 Node `http`/`net` + OS 端口探测，解决多 worktree 端口冲突 |
| | 7. Git 状态/Blob Diff 读取 + `DiffComment` 文本契约 + PR/CI/Linear/Jira 拉取与一键修复 CI/Review 提示词 | GA | 纯 `git`/`gh`/`glab`/HTTP + 确定性文本模板投递 |
| | 8. 调度/事件 Automations、Skills 事务安装、Environment Doctor、无头 Agent 文本生成、本地直连 Telegram/飞书 Bot、Computer Use Sidecar、AI Vault / Foreign SQLite 隔离读 | GA | 全部纯 Node/OS 原生工具，零浏览器渲染依赖 |
| **Tier B：需宿主协议或前端组件配合（部分依赖图形壳/终端层）** | 9. Rust `orca-terminal-host` + `DaemonServer` Headless VT 热切换 + 远端预测回显 | GA（预测回显 Opt-in） | 后端无 Electron 依赖，但需与宿主终端渲染层对接二进制流/快照/预测覆盖层 |
| | 10. 4 类结构化 Chat 引擎（Claude SDK / Codex App-Server / 22 ACP / Pi JSONL-RPC）+ 中途换 Agent（128 KiB 交接 + 权限收紧） | GA | 协议与 SQLite 账本无 GUI 依赖，但体验强依赖富文本/折叠工具卡片/审批表单载体 |
| | 11. 双层分屏树模型 + 宿主权威 Layout 命令 + Activity Inbox / Needs You 审批队列 + `Cmd+J` 质量分级排序 | GA（App Rail 保留实验开关） | 模型与算法纯 TS，但交互形态绑定宿主 Layout 与模态面板 API |
| | 12. 4 级权限 Plugins v2（`data`/`declarative`/`trusted-worker`） | GA | 前三者纯 Node/声明式，仅 `sandboxed-ui` 依赖沙箱 Web 面板 |
| | 13. `orca serve` + LAN/Tailscale E2EE v2 远控 | GA | 零云/零 Electron 依赖，但移动端体验需配套 Web/Mobile Client |
| **Tier C：强绑 Electron / Chromium / 原生富 GUI / 商业云服务（不可靠纯文本/简单 Mod 复刻）** | 14. 内嵌浏览器（`<webview>` + `WebContentsView` DevTools + CDP Screencast）与 Design Mode（Guest Preload React Fiber 反射 + `capturePage()` + Canvas Draw）+ Cookie 导入 | GA | 深度绑定 Electron 多进程 WebContents/Session/Preload 机制 |
| | 15. Monaco `DiffEditor` + `ViewZone` 行内批注卡片 + Tree-sitter WASM 编辑器导航 + `RetainedPaneHost` CSS Anchor 多窗拖出 | GA | 强依赖 Chromium DOM、Monaco 实例与多 `BrowserWindow` 坐标路由 |
| | 16. MCP Apps in Chat (SEP-1865)、视频帧标注（`orca-media://` + `<video>` + `<canvas>`）、Emulator Pane（WebCodecs H.264 Canvas）、本地语音听写（WebAudio + `transcribe-cpp`） | GA | 强依赖沙箱 iframe/Popover、媒体编解码 Canvas 与音频原生插件 |
| | 17. Orca Cloud Relay（Cloud Run / CF Durable Objects）、APNs/FCM Push、Slack/Discord(Beta)/Webhooks 云连接器、iMessage(Dev-only) | GA / Beta / Dev-only | 强依赖托管云基础设施或未打包 macOS 私有库权限 |
