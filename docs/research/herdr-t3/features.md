# herdr-t3 功能清单

来源：`JinJieBeWater/herdr-t3` main 分支 `f23efd3`（2026-11-27），快照见 `raw/HEAD.txt`，由 `fetch.sh` 拉取。本文只做静态阅读（README、RECIPE、GLOSSARY、AGENTS.md、CHANGELOG、全部 21 篇 ADR、`docs/user/`、`docs/internals/storage.md`，以及 mod 清单和代码检索），没有在 Herdr 里装过、跑过任何一个 mod。

## 结论先行

herdr-t3 几乎没有“只改布局 JSON 就能得到”的功能。它的布局 JSON 只是骨架：12 个 `t3-*` mod 里有 7 个是从 Herdr 自带 mod 克隆后重写的（`workspace-chrome`、`spaces`、`agents`、`tabs`、`pane`、`new-menu`、`picker`），另有 `menu` 的克隆和 3 个新 mod（`t3-inbox`、`t3-home`、`t3-files`），外加 `t3-actions`。这些 mod 按固定节点 id 互相查找（见“依赖”一节），`keys.json` 的作用域是 `layout:herdr-t3`，`t3-chrome` 还会直接改写 `layouts/herdr-t3.json`。所以要么整套搬，要么只拿单独发布的那几个 mod。

作者把三块单独发布成能放进 Herdr 自带 main 布局的 mod（下表只取了仓库元数据和主仓库文档里的说法，没读这三个仓库自己的 README），这是对 `personal.json` 最有用的事实：

| 独立仓库 | 内容 | 用在 main 布局的说明 |
| --- | --- | --- |
| [herdr-t3-inbox](https://github.com/JinJieBeWater/herdr-t3-inbox)（11 星，原名 herdr-t3-focus） | Inbox 侧栏 + Settle/Snooze | 不传 `home` prop，Settle 后跳到下一张卡片而不是回 Home（ADR 0004） |
| [herdr-t3-actions](https://github.com/JinJieBeWater/herdr-t3-actions)（1 星） | 顶栏的 Actions 一键命令 | — |
| [herdr-pulls-review](https://github.com/JinJieBeWater/herdr-pulls-review)（0 星） | Review 栏 + Review 页 | 在 main 布局里把 `review` 块加进 `panel-body`（ADR 0011、0012），需要 `jin.review` CLI |

`scripts/sync.sh` 会把 `shared/` 的改动同步写进这三个仓库的工作树（AGENTS.md），所以它们和主仓库保持同一份代码。

## 名称对照

任务描述里的旧名对应现在的名字：**Focus 侧栏 = 现在的 Inbox**（GLOSSARY 把 Focus 列为旧名）；**Spaces/Agents 侧栏 = 现在的 Lists**。仓库简介和 herdr.dev 画廊页还在用旧说法，画廊页还提到 2026-11-04 已删掉的 “agent view”（CHANGELOG 第 612 行：`cmd-shift-a` / `t3-tabs.view` 已移除）。

## 功能表

“类型”一列：**布局** = 改 layout JSON 就够；**布局+mod** = 需要布局节点，也需要它自己的 mod 代码；**mod** = 纯 mod 代码（布局里只占一个块或根本不占）。路径以 `mods/<mod>/` 下的主要文件和 `shared/` 里的唯一源为准；`shared/*.js` 由 `scripts/sync.sh` 复制进各 mod，不逐份列出。

### 侧栏

| 功能 | 给用户的作用 | 实现 | ADR | 类型 |
| --- | --- | --- | --- | --- |
| **Inbox 侧栏**（旧名 Focus） | 需要你的 agent 是顶部卡片（Pinned、Active，blocked 排最前），忙的收进底部可折叠的 Working / Snoozed / Settled 收纳区；行内搜索；Filter by space 只列有条目的 space；悬停卡片弹详情卡 | `mods/t3-inbox/`（`main.js`、`row-model.js`、`row-view.js`、`filter.js`、`drag.js`、`list-view.js`）；`shared/tree.js`（`settled`/`snoozed` 标签的含义）、`shared/pins.js` | 0002、0003、0010 | 布局+mod（`sidebar-lists` 改成 stack，加 `inbox` 块） |
| **Settle / Un-settle / Undo** | 悬停已完成卡片点 `✓ Settle` 或按 `cmd-shift-s` 收起；有新工作自动回来；5 秒 Undo（`cmd-shift-z`）；拖动、划选批量操作 | `mods/t3-inbox/`；按键由一直显示的 `mods/t3-tabs/` 处理；`hc label <agent> settled=<ms>:<turn>`；`shared/notice.js`（Undo 队列）、`shared/labels.js` | 0002、0003、0004、0008 | mod |
| **Snooze / Woke** | 给不需要你的卡片定时隐藏（1 小时、3 小时、今晚、明天、下周、自定义）；到点回原位并标 `Woke`；失败或当面开始新一轮时提前结束 | `mods/t3-inbox/snooze.js`、`shared/snooze-presets.js`；结束 Snooze 由 `t3-tabs` 做；`hc label <agent> snoozed=<ms>` | 0002、0003 | mod |
| **Mark unread** | 右键把已看过的 idle agent 退回 Done（外部 PR #9 合入） | `mods/t3-menu/main.js`、`mods/t3-tabs/`；写 `herdr.seen` 标签 | — | mod |
| **Lists 侧栏**（Spaces + Agents） | Spaces：只在异常时显示 repo · 分支 ↑↓，worktree 挂在仓库下，多机器时按机器分组；Agents：按 space 或优先级排序、置顶、子 agent 折叠 | `mods/t3-spaces/`（`repos.js` 跑只读 `git status`、`watchFolder`、`ordering.js`）、`mods/t3-agents/` | 0002 | 布局+mod（克隆自自带 `spaces`、`agents`） |
| **Inbox ↔ Lists 切换** | `cmd-shift-l` 或布局设置切换两种侧栏；侧栏隐藏时当前模式的规则照样生效 | 布局：`sidebar-lists` stack 的 `active`；命令 `t3-tabs.sidebar` | 0002、0003、0009 | 布局+mod |
| **其他机器 / 断连警告** | 远程 space 按机器分组，卡片带远程标记；机器标题旁警告“断开后 agent 会停”，点开看 Herdr 的修复说明，不自动执行特权命令 | `mods/t3-spaces/main.js`（`hc machine ls --json`，Connect 时 `hc machine rm/add`）、`mods/t3-inbox/row-model.js`；需远程 herdr-core ≥ 0.1.21 | — | mod |
| **品牌栏与底栏** | 左上 Herdr 图标 + 名字作 Home 按钮，侧栏开关；底栏：Herdr Settings、布局设置、Clean up 垃圾桶、Undo、更新提示；按缩放改写红绿灯位置和侧栏最小宽度 | `mods/t3-chrome/`（`brand.js`、`main.js` 的 `alignLayout`）、`shared/titlebar.js`；会写已安装的 `layouts/herdr-t3.json` | 0009（不用 `layout.set` 的原因） | 布局+mod（克隆自 `workspace-chrome`） |

### 工作区

| 功能 | 给用户的作用 | 实现 | ADR | 类型 |
| --- | --- | --- | --- | --- |
| **统一命名和状态标记** | 卡片、列表、标签、窗格头用同一套名字（Pi 的 `pi.session` > 命名标签 > 有意义的终端标题 > 程序名）和同一套标记（虚线圈 working、`!` blocked、圆点 done），父级汇总子 agent 状态 | `shared/name.js`、`shared/status-mark.js`、`shared/agent-step.js`；所有 t3 mod 共用 | 0002 | mod |
| **细标签栏** | 24px 标签、悬停 × 盖住图标、中键关闭、拥挤时收缩再横滚；Herdr 原生 zoom 的标签显示成虚线分段 | `mods/t3-tabs/`（`main.js`、`navigation.js`）、`shared/tab.js`、`shared/scroll-strip.js` | 0010 | 布局+mod（`tabs-row` 拆成 5 块） |
| **Inbox 下的标签栏面包屑** | 显示 Inbox 时左边是“space / 父 agent / 当前 agent”面包屑，右边只放这个 agent 家族的其他标签和工具标签；点 space 名弹出菜单列 New tab 和该 space 全部 agent、程序 | `mods/t3-tabs/navigation.js`（`lastIn` 只存内存） | 0010 | mod |
| **带框窗格和窗格头** | 圆角 8、2px 边框（默认与背景同色，看不出来）、28px 窗格头（程序图标、名字、文件夹，悬停出现 split/zoom/close） | 布局：`main.content.pane`；窗格头 `mods/t3-pane/`（克隆自 `pane`） | — | **框的外观是纯布局**；窗格头内容是 mod |
| **子 agent 菜单** | 窗格头的 `3 ⌄` 列出后代 agent，按树序，带状态标记；点一行 peek，右键同侧栏菜单（含 Send back、Copy address） | `mods/t3-pane/main.js`、`shared/tree.js` | — | mod |
| **右键菜单** | 对 agent、space、repo、机器、标签、窗格的右键菜单在哪里点都一样；含 worktree 新建/打开/删除 | `mods/t3-menu/`、`shared/menu.js`、`shared/menus.js`；布局根节点 `terminal_menu: "t3-menu"` | — | 布局+mod |
| **关闭前确认** | 有程序在跑时，×、中键、`cmd-w` 等都先问；空 shell 直接关 | `mods/t3-tabs/`（`hc get` 探测） | — | mod |
| **space 标记和程序图标** | space 显示其仓库的 favicon（在所在机器上找），找不到用 T3 配色的首字母；agent 和程序用 Herdr 官方图标 | `shared/project.js`、`shared/program.js`，图标缓存到 `cache/t3-icons/` | — | mod |
| **键盘焦点模式** | 每个控件都是 Tab 停靠点，2px `accent` 焦点环；`pane.go` 进入侧栏的键盘模式，离开 500ms 内结束；终端保留 Tab 键 | `shared/focus.js`；各 mod 的 `focusable: true` | — | mod |
| **Go to**（`cmd-p`） | 每个窗格一行，按名字跳到任何 agent 或程序（如输入 `lazygit`），最近用的在前，`cmd-p` Enter 来回切 | `mods/t3-picker/`（overlay popup，克隆自 `picker`）；`keys.json` | — | mod（布局里不占块） |
| **New + Projects** | New 先列在开的 space，再列关掉的 Project，选中在原机器、原文件夹重开；`×` / `ctrl-d` 删记录 | `mods/t3-new-menu/`（克隆自 `new-menu`）、`mods/t3-tabs/projects.js` 记录 `t3.projects`（最多 50 条）、`shared/projects.js` | 0020 | mod |
| **Clean up** | 一个对话框回收：Settled 的 agent、停在提示符的空 shell 两组可分组或逐行关；没人用的残留程序各一张卡片可跳过去或 Stop；关掉不能恢复 | 命令 `t3-tabs.cleanup`（`mods/t3-tabs/navigation.js`）；对话框 `mods/t3-actions/clean-up.js`、`dialog.js`；入口 `mods/t3-chrome/` 底栏 | 0020 | mod |
| **Home** | 收起正在看的 agent 后落在一个安静的隐形 space（默认三个按钮：Next agent、Go to、New tab），不自动跳到下一张；可设成终端或任意声明 `"home": true` 的 mod；在 Home 起 agent 时这个 space 原地变成普通 space | `mods/t3-home/`；跳转和身份识别在 `mods/t3-tabs/`（`shared("t3-tabs.home")`，名字 `Home​`）；布局 `work-view` stack 的 `work-away`/`work-home` 两个分支、`home-main` | 0004、0005、0006、0021 | 布局+mod |
| **布局设置**（`cmd-shift-,`） | 两个真偏好：收起后回 Home 还是下一张卡片；Home 放什么。另有 Sidebar shows（Inbox/Lists） | `mods/t3-chrome/settings.js`、`shared/layout-settings.js`，存 `shared("t3.settings")` | 0008、0009 | mod |
| **Details 弹窗**（`cmd-shift-b`） | 主工作区按钮下的原生 popup：锁定的电脑/目录、Open in（Finder 或已装编辑器：Cursor、Zed、VS Code、JetBrains 等）、全局 Actions、Review 行（选范围）；可键盘操作，可右键选显示哪几行 | `mods/t3-actions/`（`details-popup.js`、`workspace-details.js`、`review-details.js`、`open-in.js`）、`shared/open-in.js` | 0019 | 布局+mod（`actions` 块带 `details:true`） |
| **Actions** | 全局一键命令：`▶` 重跑上一次，菜单选其他，齿轮编辑；在新标签、右侧或下方分屏运行 `sh -c` | `mods/t3-actions/actions.js`（`terminal.open`） | 0019 | 布局+mod；有独立版 herdr-t3-actions |

### 右侧 space 面板

| 功能 | 给用户的作用 | 实现 | ADR | 类型 |
| --- | --- | --- | --- | --- |
| **space 面板** | 窗口最右侧一整列，跨终端标签固定、内容跟随 space；每个 space 记自己的标签列表、开关和放大状态，宽度全窗口一份；`cmd-alt-b` 开关 | 布局：`panel` 从 `work-body` 移到根行，加 `panel-head`（`t3-chrome` part `panel`）和 `panel-empty`；`shared/panel.js`、`shared/surfaces.js`（标签增删的纯函数）；状态 `t3.panels` 由浮动的 `tabs-keys` 同步 | 0011、0012、0013、0017 | 布局+mod |
| **Files** | 只读文件树 + 预览（Markdown、只读 Editor、图片），每个文件一个标签；搜索过滤同一棵树；目录面包屑；拖文件进终端插入路径；支持远程 space；`cmd-shift-e` | `mods/t3-files/`（`model.js`、`file-tree.js`、`file-listing.js`）、`shared/file-tree.js`；只读 git（`--no-optional-locks`） | 0015、0017、0018 | 布局+mod（替换自带 `files`） |
| **Review**（extra，可选） | 每个 space 一个可关闭的 Review 标签，选范围（Changes、Uncommitted、Outgoing、Incoming、Commits）读 diff，按 AI 分组页签、已看勾选、Analyze；只支持本机仓库；`cmd-shift-g` | `extras/mods/review/`（5,028 行）、`extras/mods/pulls-review/`；依赖作者 fork 的 pulls.review（CLI `jin.review`）和它配置的分析服务 | 0007、0011、0013、0014、0015、0017 | mod（安装时把 `review` 块加进 `panel-body`）；有独立版 herdr-pulls-review |

### 其他 extras

| 功能 | 作用 | 实现 | 类型 |
| --- | --- | --- | --- |
| **asciicn 壁纸** | Home 变成按主题着色的 ASCII 画，四张内置，可导入图片并取景 | `extras/mods/asciicn-wallpaper/`（`"home": true`）；外部程序 `osascript`/`zenity`、`sips`/ImageMagick；ADR 0021 | mod |
| **Pi 主题导出** | 把 Herdr 当前配色写到 `~/.cache/herdr-app-theme.json` 给 Pi 用 | `extras/mods/t3-theme-export/`（37 行，零高块） | mod |
| **主题** | Catppuccin Latte/Mocha、T3 Code Light/Dark | `extras/themes/*.json` | 纯数据，复制即可 |

## 布局本身改了什么

详见 `layout-diff.md`（`node layout-diff.mjs` 生成）。和 Herdr 自带 main（本机 0.1.18 版）相比，**只改 JSON 的部分**如下。注意这些都没有和自带 mod 一起试过：根节点 `terminal_padding [14,12] → [8,0]`、`terminal_opacity 0`、`traffic_lights [16,12]`；侧栏 268→256px、最小 44→208；窗格框圆角 10→8、边框 1px `border` → 2px `background`、焦点框 1px `accent` → 2px `background`（即默认看不到焦点框）、窗格头 30→28；`work` 底色 `chrome`、`work-body` 只留左右 8px 内边距；`panel` 从 `work-body` 里移到根行成为全高一列（540px、最小 360、无最大值）；`status` 隐藏。其中两项不能直接照抄：一是把 `panel` 移到根行，PR #4 说自带的 `files`/`changes` 会自己画卡片外框，ADR 0011 说自带 `tabs` 按 space 记面板状态，搬位置后的效果没验证过；二是 `traffic_lights` 和侧栏 `min` 是按 `t3-chrome` 40px 品牌栏调的，还会被它在运行时改写。其余结构变化（`sidebar-lists` 改 stack、`work-view` 两分支、5 块的 `tabs-row`、浮动 `tabs-keys`、`panel-head`/`panel-empty`）都要配合 t3 mod 才有意义。

## 依赖

**Herdr 版本**：README 要求 Herdr ≥ 0.1.16；布局 `cloned_from` main 0.1.10，各 mod 克隆自自带 mod 0.1.10–0.1.14。我们的 `personal.json` 克隆自 main 0.1.18。issue #16（仍开着）报告 Herdr 0.1.18 上 Lists 频繁出现 “This view could not be re-rendered … interrupted”，作者在 2026-11-26/27 的 CHANGELOG 里写了缓解办法（每台机器一条命令查图标、不再反复问非 git 文件夹）。断连警告需要远程 herdr-core ≥ 0.1.21。

**Herdr mod API**（RECIPE “Herdr functions and programs”）：`spaces/panes/agents/terminals/focused/layout/settings/window/keys`、`run`、`openOverlay/closeOverlay`、`nextCommand`、`shared/setShared`、`exec`、`readTextFile/writeTextFile`、kit 视图、`Editor`、定时器、远程用 `on`；命令 `agent.focus`、`pane.focus`、`terminal.peek/paste/open/park`、`space.new/move`、`layout.select/show/hide/resize`、`app.update`；Files 拖拽用宿主的 `drag_paths`。

**外部程序**：`hc`（`label`、`get`、`machine ls/rm/add`）、只读 `git`、`sh`、`find`、`awk`、`base64`、`open`/`xdg-open`/`explorer`；更新脚本要 `jq`、`rsync`；Review 要 `jin.review`。

**mod 之间的耦合**（决定能不能拆开用）：
- 浮动块 `tabs-keys`（`t3-tabs` part `keys`）独占所有按键命令、Home 跳转和每个 space 的面板状态同步；其他 `t3-tabs` 副本（`tabs`、`tabs-end`、`window-end`、`bar-measure`、`home-row`）共享导航。
- 写死的节点 id：`sidebar-lists` 被 8 个 mod 引用；`panel-body`、`panel-empty` 被 `t3-actions`、`t3-chrome`、`t3-files`、`t3-tabs` 引用；`work-view`、`work-main`、`home-main`、`work-home` 被 `t3-tabs` 引用。
- 写死的布局名：只有 `mods/t3-chrome/main.js` 的 `alignLayout` 在代码里用到 `"herdr-t3"`：当前布局是 herdr-t3 时，它按缩放改写已安装的 `layouts/herdr-t3.json` 的 `traffic_lights` 和侧栏 `min`。其他 mod 里出现的这个名字只在注释中。
- 共享状态：`t3.pins`、`t3.settings`、`t3.projects`、`t3.panels`、`t3.notice`、`t3-tabs.home`；终端标签 `settled`、`snoozed`、`herdr.seen`（单一出处 `shared/store.js` 的 `KEY` 和 `docs/internals/storage.md`）。
- props 接线：`spaces` 传 `{newMenu:"t3-new-menu"}`，`inbox` 传 `{newMenu, home:"t3-tabs.home", menu:"t3-menu"}`。
- `shared/` 有 48 个模块，靠 `scripts/sync.sh` 复制进每个 mod（mod 不能 import 自己文件夹以外的代码）。

**规模**：12 个必装 mod 约 2.47 万行 JS，最大的是 `t3-inbox` 3,595、`t3-tabs` 3,480、`t3-files` 3,232、`t3-actions` 3,082 行；extras 另有约 9,200 行。这些数字含从 `shared/` 同步进来的副本，有重复计数。

## 安装方式

- 让 Herdr agent 添加 `herdr.dev/layouts/JinJieBeWater/herdr-t3`（herdr.dev 画廊收录）；或手动把 `layouts/herdr-t3.json`、`layouts/herdr-t3.svg` 和全部 `mods/t3-*` 复制进 `~/.config/herdr-app/`，再把 `keys.json` 合并进自己的。
- 更新：`git clone --depth 1 … && herdr-t3/scripts/update.sh`。脚本校验已装的布局和按键，用 `rsync --delete` 替换自己的 mod，保留主题、焦点设置、stack 选择、extra 块和置顶、Settle 等数据，按“仓库优先”合并按键。
- extras 不随安装复制，要手动加。

## 许可

Apache-2.0（`LICENSE`），和 Herdr App、我们的仓库相同。仓库根没有 NOTICE 文件，但 `mods/t3-chrome/NOTICE`、`mods/t3-files/NOTICE`、`extras/mods/review/NOTICE`、`extras/mods/pulls-review/NOTICE` 各有一份，另有第三方许可：Pierre 图标（Apache-2.0）、T3 Code 图标和配色（MIT）、Lucide 图标（ISC）、Catppuccin 配色（MIT）、get-east-asian-width 宽度表（MIT）、asciicn 内置画（MIT，`LICENSE-asciicn`）。借用任何文件时，要在我们的 `NOTICE` 里注明出处，并保留对应的 `NOTICE` / `LICENSE-*` 文件。

## 热度信号

样本很小：198 星、21 个 fork、2 个 watcher；issue 和 PR 一共 16 个（6 个 issue、10 个 PR），只有 #16 还开着，**全部 0 个 reaction**。所以下面的数字更适合当设计参考，不能当作需求证据。

- **星数随时间**：GitHub 的 stargazers 接口在这台机器的 token 下返回 404（试了本仓库和 `cli/cli` 两个），GraphQL 返回 0，所以没拿到带时间戳的星。改用第三方 Trendshift 的每日统计（`raw/trendshift.json`）：2026-10-31 到 12-03 共 +195 星，其中前 4 天（到 11-03）占 117 颗（60%），前 8 天 145 颗（74%），最近 14 天只有 25 颗（约每天 1.8 颗）。典型的发布当天冲高、随后长尾。搜索结果里 herdr.dev 画廊页的摘要显示 152 星，是较旧的缓存。
- **PR**：10 个里合入 5 个（#1、#2、#9、#13 来自外部，#15 是作者自己的）。#14 是外部贡献者抱怨 PR 没被理会、issue 修了也不回复，说明外部贡献的接收并不顺畅。
- **更新节奏**：CHANGELOG 从 11-04 到 11-27 有 21 个日期段、376 条；11-04 到 11-15 最密（单日最多 53 条），11-21 之后每天 0–6 条，在放缓。按 fork 的 behind_by 推算，main 在 11-01 到 11-27 之间约有 445 个提交。
- **fork 收敛**：同一想法被多个 fork 各自实现，是这里能找到的唯一需求信号，见 `forks.md` 末尾的汇总表。
