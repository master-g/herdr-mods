# Moshi 官方更新记录（已发布功能与日期）

日期 2026-12-03。Moshi 没有公开的 changelog 页面（`getmoshi.app/changelog`、`/releases`、`/blog` 都是 404，站点地图里也没有），
moshi-hook 的 GitHub tap 提交信息只有版本号。能用的一手来源有三个：

1. **App Store 版本历史**：`apps.apple.com/api/apps/v1/catalog/us/apps/6757859949?extend=versionHistory`，
   原文在 `raw/version-history-us.json`（由 `fetch-reviews.sh` 抓取）。**接口只返回最近 25 个版本**
   （3.15.5，2026-10-04 至 4.7.2，2026-12-02），更早的说明拿不到；Wayback Machine 当天无法访问，没能补全。
2. **App Store 描述与上架日期**（`raw/lookup-us.json`）：2026-01-21 上架，当前 4.7.2。
3. **开发者自己的站点和 tap 仓库**：`getmoshi.app/articles/agent-hooks-live-activities-usage`（2026-07-30）、
   `getmoshi.app/desktop`、`github.com/rjyo/homebrew-moshi` 的提交记录（`raw/homebrew-moshi-commits.txt`）和文档（`raw/hook-docs/`）。

## 早期里程碑（2026-10 之前，只有粗粒度日期）

| 日期 | 来源 | 内容 |
|---|---|---|
| 2026-01-21 | App Store 上架 | 面向 AI 编码 agent 的手机终端：Mosh 断线保活、本地 Whisper 语音输入、任务完成时 webhook 推送、Face ID 保护 SSH 密钥、终端专用键盘（Ctrl/Esc/Tab/方向键/tmux 快捷键）、会话恢复 |
| 2026-04-27 | homebrew-moshi 首次提交 | moshi-hook（主机守护进程 + CLI）以 Homebrew 发布，替代旧的 `rjyo/moshi-hooks`；截至 2026-12-02 已到 0.4.72，tap 共 253 次提交，11 月底几乎每天一版 |
| 2026-07-30 | 官方文章 | moshi-hook 给 Claude Code、Codex、OpenCode、Cursor、Kimi、Qwen 装 hook，上报批准请求、提问、回合结束、工具错误、会话状态、限额快照；手机端有收件箱（Inbox）、锁屏 Live Activities、限额圆环、Apple Watch 操作 |
| 不晚于 2026-12-01 | `getmoshi.app/desktop` | Moshi Desktop（macOS/Linux/Windows，免费）：在用户现有 tmux/Herdr 会话上加 Chat View、终端切换、多主机侧栏、⌘K 跳转、开发服务器预览、文件浏览、在 diff/文件/预览上批注；`moshi` 命令也可在浏览器打开同一 Web 界面 |

## 与桌面多 agent 界面相关的已发布功能（2026-10-04 至 2026-12-02）

按主题归类，括号里是版本和日期。

**多 agent 总览与收件箱**
- 收件箱可按 agent/主机/项目搜索筛选，按状态/主机/项目分组；在列表里直接 Allow/Deny 等待中的提示；iPad 上最大化成全屏看板（4.1.0，10-23）
- 以 agent 为中心的首页：收件箱和 Spaces 显示所有主机上的 agent；长按空间或 agent 可启动 agent、开标签、重命名、看 Git、关闭；打开一个 agent 会在所有设备上标记为已看（4.4.0，11-13）
- 在首页 agent 行上直接回复或回答提问（4.5.0，11-17）；在首页行上静音某个 agent 的通知（4.6.0，11-24）
- 收件箱详情里朗读 agent 最后一条回复、直接回复（4.7.0，11-28）；收件箱详情显示 tmux 窗口名（4.6.1）
- 用量和首页实时更新（4.2.0，10-27）

**Herdr / 多路复用器集成**
- 侧栏里从工作区菜单创建 herdr worktree、给 agent 重命名（3.15.5，10-04）
- 侧栏里拖动重排 herdr 工作区；工作区 Git 菜单里 pull/push/fetch；多窗格标签显示窗格数（4.0.0，10-09）
- herdr-core 支持，收件箱把 herdr-core agent 打开到它自己的终端（4.2.5，11-01）；会话选择器列出命名的 herdr-core 实例（4.3.0）
- 切换窗格时显示窗口缩略图（minimap），可点选窗格（4.3.0，11-04）；缩略图标出哪些窗格在跑 agent，展开时显示标题（4.3.1，11-06）
- herdr-core 子 agent 在侧栏缩进到父 agent 下面（4.3.2，11-09）
- 从首页的主机新建工作区，从空间新建 worktree（4.6.1，11-26）
- 实验性支持 Rex 多路复用器（4.2.0）

**Chat View（把 agent 终端渲染成聊天）**
- 显示子 agent 及其对话（4.0.1）；子 agent 显示模型、账户和运行时长（4.3.2）；活动面板列出子 agent 和后台 shell（4.7.2，12-02）
- 显示分支的 PR 和 CI 状态；Bash 命令改动的文件显示成 diff（4.0.0）
- 头部显示 agent 剩余上下文（4.5.0）
- 点审批栏看完整请求；显示 agent 画的图表；可在提问时停止 agent（4.1.2）
- 回退 Claude 到更早的 prompt（4.0.3）；提问选项预览（4.3.2）；提示词缩略导航（4.6.1）
- 官方原文 “Chat View sends, answers and approvals work while the connection is down”（4.5.0）

**用量 / 限额**
- 主屏和锁屏用量小组件；用量卡显示何时用完（4.0.0，10-09）
- Z.ai、MiniMax 编码套餐用量卡（4.0.1）
- 用量条用间隔标出当前消耗节奏（4.2.1）；隐藏 24 小时未更新的账户（4.3.0）
- 用量页新增 Servers 标签：moshi-hook 主机的实时 CPU、内存、网络（4.3.2）；每块磁盘的已用/剩余（4.5.1）

**代码面板 / 文件 / diff**
- Diff Viewer 改成原生代码面板，含 Files、Changes、History；任意文件夹可浏览、预览、上传、下载、重命名、删除（3.15.6，10-05）
- 分支标签页（4.0.0）；有未提交改动时代码面板默认打开 Changes（4.3.1）
- 在聊天、diff、网页预览上写一行批注发给 agent（4.0.0）

**通知 / 安全 / 其他入口**
- 收件箱、批准、通知、Live Activities、小组件、Watch 的端到端加密（4.1.0）
- Siri 免手操作：给 agent 发话、听最后回复或状态；Shortcuts/Spotlight 发给 agent；Apple Watch 口述 prompt（4.5.0）
- CarPlay 里的收件箱、朗读、批准（4.7.1，12-01）
- 连接到没装 moshi-hook 的主机时一键安装（4.6.0）

## 对我们的意义

最近两个月的发布重心在「跨主机的 agent 总览 + 就地处理」：收件箱分组和看板、首页 agent 行上直接回复/批准/静音、
herdr 工作区和 worktree 管理、子 agent 层级、剩余上下文、用量节奏标记。这些在手机上靠 moshi-hook 网关实现，
网关同样在本机 `127.0.0.1:24543` 提供（见 `cli.md`），所以桌面侧栏可以直接复用同一份数据。
