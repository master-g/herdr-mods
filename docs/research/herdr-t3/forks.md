# herdr-t3 的 fork 分析

数据：`raw/forks.json`（21 个 fork）和 `raw/forks/<owner>.json`，用 `gh api repos/JinJieBeWater/herdr-t3/compare/main...OWNER:<默认分支>` 取得，2026-12-03 拉取，上游 main 为 `f23efd3`。“改了什么、为什么”取自提交信息正文和改动文件列表，没有运行任何 fork 的代码。

采集限制：
- 只比较了每个 fork 的**默认分支**。Caph-dev、carstenlucke、aceHubert、caojianfa、rstacruz 都从其他分支给上游提过 PR（见 `raw/pulls.json`），这些分支上的改动不在下面的统计里。
- compare 接口最多返回 300 个文件、250 个提交。`risqiromadhoni` 碰到了 300 文件上限（`files_truncated: true`），文件列表不完整；它的提交信息足以说明在做什么。
- 21 个 fork 都是 0 星。

## 没有领先提交的 fork：11 个

aceHubert、alfredmouelle、b3v21、blankPen（`oh-my-herdr`）、caojianfa、Caph-dev、carstenlucke、colaman7014、McoreD、THEROCKSSS、zooeyn（`fat-pear`）。其中 b3v21、THEROCKSSS、zooeyn、colaman7014 与上游同步（落后 0–1 个提交），其余停在 11 月初到中旬的某个版本上（落后 16–444 个提交）。

## 有领先提交的 fork：10 个

按领先数排序。

### jizc/herdr-t3：领先 29，落后 0（12-01 到 12-02）

一天里把自己的定制移植到最新上游，方向是 **Windows 支持 + 个人工具**：
- **Windows**：Windows 风格的标题栏按钮、按键改成 Windows 绑定、Explorer 和 PATH 里的编辑器做 Open in、Files 在没有 `sh` 时用 git 列目录、`update.sh` 不依赖 rsync、PowerShell 只在一处调用（`shared/windows.js`）。
- **claude-usage mod**：在侧栏底部显示 Claude Code 套餐用量。读 `~/.claude/.credentials.json`（只读），每 3 分钟查一次用量接口，失败时退到 15 分钟；5 小时、每周、按模型的每周限额各一条进度条，70% 变琥珀色、90% 变红；带 T3 Code 式的“配速”刻度（超前、持平、落后）和悬停详情卡。布局里加了 188px 的 `claude-usage` 块，放在 `sidebar-footer` 之前。提交信息写明参考了 digitaltracer/herdr-plugins 的 cc-usage。**和我们的 `agent-usage` 是同一个想法。**
- 其他：space 自选图标和颜色（拖图片设置）、space 菜单里在 Explorer 或 GitHub 打开、New 底部加 Worktree 和 Review PR 按钮、标签栏加 pc-doctor 按钮和面板、品牌栏恢复 Inbox/Lists 切换按钮、Inbox 视图也有 New tab `+`。

### iurysza/herdr-inbox：领先 21，落后 2（11-23 到 12-02）

已改名为 “Herdr Inbox”，方向是 **多机器 + 和 Plannotator 集成**：
- 按机器筛选 Agents 列表和 Inbox（“This computer”或某台远程机器），`shared/machine.js`。
- 恢复品牌栏的 Show lists / Show inbox 按钮，理由是“改成只能用按键或进设置切换后不方便”；后来把 Inbox、Spaces、Agents 各自的筛选和排序合并进品牌栏的一个弹层（`cmd-k`）。
- 未置顶的卡片悬停显示 Pin 按钮；置顶项不受筛选影响、始终在最上。
- 右侧面板加可选页 Mentions、Chats（Plannotator 线程链接、Tailnet 路由），面板标签可键盘切换。
- 把分屏里的终端移到自己的标签；多 agent 共用标签时用真实会话标题区分。
- 性能：减少侧栏空闲定时器和子进程调用，窗口不可见时暂停 1 秒和 60 秒的定时器。

### rstacruz/herdr-t3：领先 16，落后 39（11-11 到 11-17）

- space 标签：存在 `~/.config/herdr-space-labels.json`，按标签筛选 Spaces 和 Inbox。
- Inbox 卡片的右键菜单，含 Mark unread（后以 PR #9 合入上游）和工作中也能 Settle。
- Snooze 加“今天下午 3 点”，需要你的卡片也能 Snooze。
- Working 收纳区改成 36px 细行（PR #11，上游没有合入）。
- `alt-pageup`/`alt-pagedown` 切 space；Inbox 顶部的筛选和 New 按钮悬停才显示；去掉侧栏旁的分隔线。
- 中途合并过一次上游（57 个提交）。

### risqiromadhoni/herdr-t3：领先 13，落后 0（11-29 到 11-30）

**整个代码库改成 TypeScript**：mod 源码放进 `src/`，用 Bun 打包；所有 mod 和 `shared/` 模块改写成 TS，一份 tsconfig；`sync.sh` 改为把上游提交移植进 `src/`。功能上只多了一项：Review 的 Automatic 范围把 stacked PR 和它要合入的分支比较。文件列表被截断。

### zereight/my-herdr-settings：领先 11，落后 124（11-09 到 11-10）

- **从 New 一步开 worktree**：`cmd-enter` 或行尾按钮为选中的 git space 新建 worktree，自动填分支名 `herdr-MMDD-xxxx`（新 mod `t3-worktree`）。
- Agents 行按 space 缩进，worktree 分组挂在其仓库下。
- 名字识别去掉 omp 的标记、支持韩文；双击 Agents 行重命名标签。

### andy-spike/herdr-t3：领先 9，落后 439（11-02）

上游发布第二天的早期分支，许多想法后来在上游以别的形式出现：
- Focus（现 Inbox）加 Snooze、自动 Settle（`autoSettleDays`）、Undo 和右键菜单。上游后来有了 Snooze、Undo、右键菜单，没有自动 Settle（RECIPE 写明 “Settle is always explicit”）。
- `t3-projects`：保存的项目和 Projects 页。上游在 ADR 0020 里做了 `t3.projects`。
- 两行的品牌栏（logo + 隐藏按钮；搜索、模式切换、筛选、新建）；New space 先选文件夹；关闭忙碌的 agent 前先确认；Linux 按键。

### benyinshisan/my-win-herdr-t3：领先 5，落后 1（11-27 到 11-28）

**Windows 本地和远程支持**：Open in 支持 Explorer、VS Code、Cursor 和 Remote-SSH（用 `hc machine ls` 找 SSH 目标）；Files、Actions（本地 `cmd.exe /d /c`、远程 `sh -c`）等适配 Windows 路径和 PowerShell；冲突的快捷键改成 Alt / Ctrl+Shift。另外把 Herdr 自带的 Changes 面板（Alt+G）接进 `panel-body`；新增 `t3-toast` mod，在 Windows 上发后台原生通知并闪任务栏；设置里加中文快捷键页。

### EayonWongJunyi/herdr-t3：领先 3，落后 422（11-03）

标签右键菜单（新 mod `t3-tab-menu`）、在 VS Code 打开（新 mod `open-vscode`，带一个 URI 测试）、新建 space 时指定机器的修复、Catppuccin Latte 和 Maple Light 主题。上游之后自己做了标签右键菜单和 Open in。

### boozedog/herdr-t3：领先 1，落后 66（11-15）

在右侧面板 Files 旁加 **Lazygit 页**（新 mod `t3-lazygit`）：面板里常驻一个 lazygit 终端，space 的当前目录变了就重启。同时让 Files 跟随 space 当前窗格的目录，而不是创建时记下的文件夹（上游后来也改了，见 issue #6）。

### polpo666/herdr-t3：领先 1，落后 2（11-25）

让 **Review 支持远程 space**：在 space 所在机器上跑 git 查询和 Review API，daemon 仍只监听本机回环地址，大响应走现有的 Herdr 连接（`scripts/remote-review.py`）。上游的已知限制里写着“远程 space 上 Review 是灰的”。

## 跨 fork 的共同主题

各 fork 的 reaction 全是 0，几个 fork 各自做了同一件事，是这里唯一像需求的信号。iurysza、benyinshisan、boozedog、polpo666、rstacruz、andy-spike 和 jizc 的用量、pc-doctor 提交读了正文；jizc 的品牌栏按钮、worktree 按钮，zereight 和 EayonWongJunyi 只读了提交标题。

| 主题 | 哪些 fork 做了 | 上游现状 |
| --- | --- | --- |
| Windows 支持 | jizc、benyinshisan | 有 `ctrl-alt-*` 备用按键，但 demo 只能在 macOS 跑，ADR 0021 写明 Windows、Linux 未验证 |
| 恢复品牌栏的 Inbox/Lists 切换按钮 | iurysza、jizc | 上游删掉了，只留 `cmd-shift-l` 和设置页 |
| 右侧面板加额外页面 | boozedog（Lazygit）、iurysza（Mentions、Chats）、jizc（pc-doctor）、benyinshisan（自带 Changes）；另有被拒的 PR #4（carstenlucke 想放回自带 Files/Changes） | 只有 Files 和可选 Review |
| 从 New 开 worktree | zereight、jizc | space 菜单里有 New/Open worktree |
| 筛选和分组 | iurysza（按机器）、rstacruz（按标签）、jizc（space 颜色） | 只有 Filter by space |
| 用量显示 | jizc（claude-usage，放在侧栏底部） | 没有；和我们的 `agent-usage` 同一个想法 |
| 早期提出、后来上游也做了 | andy-spike（Snooze、Undo、Projects）、EayonWongJunyi（标签菜单、在编辑器打开）、rstacruz（Mark unread，已合入） | 已有 |
