# T3 Code、herdr-t3、Moshi 的热门功能，与能放进 personal layout 的部分

调研日期 2026-12-03。Herdr App 0.1.18。原始数据和脚本在本目录的 `t3code/`、`herdr-t3/`、`moshi/`，原型在 `prototypes/`。

## 推荐

T3 Code 票数最高的请求，大多数在 Herdr 里本来就不是问题。前 6 个功能簇里有 4 个是「支持某个 agent」：Pi、Copilot、ACP 和各种零散 agent、OpenCode，合计 621 👍。另外两个是 Windows 上的 WSL 后端（134 👍）和「斜杠命令和 skills 与 CLI 一致」（126 👍），第 7 名是「运行中追加消息」（101 👍）。除 WSL 外，这些需求是因为 T3 Code 把 agent 包在自己的 GUI 里才产生的。Herdr 直接在终端里跑 agent 自己的 CLI，所以这些天然满足。用量、完成通知、子 agent 树、置顶、按状态分组这几项，personal 也已经有了。真正还缺、能做、又有需求证据的，只剩下面几项：

1. **每个 agent 的剩余上下文（B 档，推荐做）。** T3 Code 有 65 👍（单个 issue 最高 35），v0.0.39 已发布；Moshi 4.5.0 也已发布。数据实测可用：moshi-hook 后台进程的本地接口 `GET 127.0.0.1:24543/v1/workspaces?mux=hc` 给出 `contextRemaining`，当前 9 个 Herdr agent 每个都有值，终端 id 和 Herdr 的一致。有两处可以和终端里显示的数值对照，都对得上。
2. **主题（A 档，取决于你的喜好）。** T3 Code 有 80 👍（单个最高 29）。只要放一个 `themes/*.json` 并在 layout 根节点设 `theme`，实测能用。Herdr 的主题选择器本来也能换。
3. **Dock 角标显示几个 agent 在等你（B 档，可选）。** T3 Code 已发布「后台线程角标」（v0.0.42）。Herdr 有 `setBadge`（`herdr.d.ts:328`），但没有任何已装 mod 调用它，写一个小 mod 就行。需求证据较间接：通知簇有 75 👍，但主要要的是系统通知，这个 Herdr 已经有了。
4. **veil 和通高右侧面板（A 档，偏好项）。** 两项都实测能用，但三个产品的需求数据里都找不到对应的请求。
5. **收起（Settle）和 Inbox（暂不推荐）。** 三个产品都有这个功能，但 T3 Code 里「置顶和归档」只有 13 👍，「按状态区分」只有 18 👍。personal 自带的 agents 列表已经按 Needs you / Done / Working / Idle 分组，也能置顶，缺的只有「收起」。作者单独发布的 t3-inbox 能和我们的侧栏共存（实测），但你今天刚卸载 herdr-t3（见 `~/.config/herdr-app/AGENTS.local.md`）。

## 决定（2026-12-03）

A 档那道题（veil、通高面板、主题、单 agent 视图）你没有选任何一项，所以都没加；剩余上下文指示和收起功能你选了先不做。personal.json 保持不变。以后要做上下文指示时，从实验 6 的数据源和疑点开始。

## 定义

**「受欢迎」**，每个产品用的信号不同，偏差也不同：

| 产品 | 信号 | 样本 | 偏差 |
|---|---|---|---|
| T3 Code | issue 的 👍 数。按同一需求合并成功能簇，同时给出簇内总数和单个 issue 最高值。是否已发布只看 release notes | 按 👍 倒序的前 1000 个 issue（仓库共 11,689 个，搜索 API 最多返回 1000 条）；👍≥3 的 660 个逐个分了类 | 投票者多是重度用户和开发者；老 issue 积票时间长；issue 关掉后很少再有人投；同一人可能在重复 issue 上投两次；「合并簇」会把不同的请求加在一起 |
| herdr-t3 | 星数、fork 改了什么、CHANGELOG、ADR | 198 星、21 个 fork（10 个有领先提交）、16 个 issue/PR，reaction 全是 0 | 样本太小。星数集中在发布后头几天，第三方 Trendshift 显示前 8 天占 74%。只能当设计参考，不能当需求证据 |
| Moshi | App Store 文字评论（人工归类成主题，分称赞和请求）、官方版本历史、本机 CLI 和接口 | 187 条文字评论（16 个地区，去重后）；版本历史只回溯到 2026-10-04 起的 25 个版本 | 只打分不写字的不在样本里；各主题只有个位数提及，只能看相对多少；评论 RSS 当天对美国和英国区返回 0 条，所以改用 App Store 网页接口，美国区 87 条，看起来是全量 |

**「能直接做」**：

- **已有**：personal 现在就有，不用改。
- **A**：只改 layout JSON，或组合已装的 mod 和数据文件（主题）。
- **B**：要写新 mod，或者装别人的 mod。
- **C**：要 Herdr 本体支持。

## 功能对照表

👍 那一列写「簇内总数 / 单个最高」。产品三列里写「未核实」的格子，是在 `herdr-t3/features.md` 和 `moshi/changelog.md` 里都没找到出处的。链接指向 `https://github.com/pingdotgg/t3code/issues/<号>`。完整计票见 `t3code/tally.md`，Moshi 的主题统计见 `moshi/mentions.md`。

| 功能 | 热度证据 | T3 Code | herdr-t3 | Moshi | 档位 | 依据 |
|---|---|---|---|---|---|---|
| 支持各种 agent（Pi、Copilot、OpenCode、Gemini、ACP） | 5 个簇合计 692 👍；#402 有 164 | 有（v0.0.21–v0.1.0） | 有（跑在 Herdr 里） | 有（接用户自己的终端会话，`moshi/changelog.md:17`） | 已有 | Herdr 在终端里跑任意 CLI；`knownAgents()`（`herdr.d.ts:38`） |
| 斜杠命令、skills、CLAUDE.md 与 CLI 一致 | 126 / 39，#2491 | 有 | 有（跑在 Herdr 里） | 未核实 | 已有 | agent 用的就是它自己的 CLI |
| 运行中追加消息排队或插话 | 101 / 76，#231 | 有（v0.0.42） | 有（跑在 Herdr 里） | 未核实 | 已有 | 同上，由 CLI 自己处理 |
| 子 agent 显示在父 agent 下 | 93 / 37，#538 | 有 | 有（`herdr-t3/features.md:35,48`） | 有（4.3.2，`moshi/changelog.md:38`） | 已有 | `~/.config/herdr-app/mods/agents/main.js:173`（子 agent 树） |
| 续接在 app 外开始的会话 | 81 / 25，#330 | 部分 | 有（跑在 Herdr 里） | 未核实 | 已有 | 在终端里跑 `claude --resume` 就行 |
| 主题 | 80 / 29，#418；Moshi 2 称赞 / 3 请求 | 有（v0.1.10） | 有，4 个主题 JSON（`herdr-t3/features.md:75`） | 未核实 | **A** | `AGENTS.md:341-356` 的 `theme` 和 `themes/<name>.json`；herdr-t3 的 `extras/themes/*.json`；实测见实验 5 |
| 用量和限额 | 76 / 37，#228；Moshi 1 / 2 | 有（v0.0.39） | 一个 fork 有（jizc 的 `claude-usage`） | 有（4.0.0） | 已有 | 我们的 `agent-usage` |
| 完成或需要审批时通知 | 75 / 64，#780；Moshi 3 / 2 | 有（v0.0.42） | 未核实（Herdr 自带） | 有（上架即有推送，`moshi/changelog.md:17`） | 已有 | `notify()`（`herdr.d.ts:452`）：Herdr 会自己发通知，基线截图里能看到「Claude Code finished」 |
| Dock 角标 | 和上一行同属通知簇 | 有（v0.0.42） | 未核实 | 未核实 | **B** | `setBadge()`（`herdr.d.ts:328`）；已装 mod 都没调用 |
| 剩余上下文 | 65 / 35，#9352；Moshi 1 / 2（和用量合并统计） | 有（v0.0.39） | `features.md` 未列出 | 有（4.5.0） | **B** | `exec()`（`herdr.d.ts:14`）读 moshi 接口，再用 `agents()`（`herdr.d.ts:203`）的 `address` 对应；实测见实验 6 |
| worktree | 56 / 20，#272 | 有 | 有（`herdr-t3/features.md:35`） | 有（3.15.5） | 已有 | 自带 `worktree` mod，`settings.json` 里的 `worktrees.directory` |
| 远程机器 | 53 / 32，#671 | 有 | 有，带断连警告（`herdr-t3/features.md:37`） | 有（主打功能） | 已有 | `hc machine`，侧栏底部有「Add machine」 |
| 终端字体 | 46 / 39，#370 | 有 | Herdr 自带设置 | 未核实 | 已有 | `AGENTS.md:364` 的 `font` / `font_size` |
| 看输出时不被拉回底部 | 34 / 26，#3925；Moshi 滚动 2 / 9 | 未找到发布记录 | 不涉及 | 未核实（评论里 2 称赞 / 9 抱怨） | C | 由终端和 TUI 自己决定；mod 改不了终端的绘制（`AGENTS.md:39-40`） |
| 分屏看多个会话 | 19 / 9，#3596 | 只有移动端 | Herdr 自带分屏 | 未核实 | 已有 | `pane.split`，或把多个 agent 放进同一个 tab |
| 按状态区分需要你 / 在忙 / 等审阅 | 18 / 8 | 有（「Working 区」beta，v0.1.0） | 有（Inbox，`herdr-t3/features.md:31`） | 有（收件箱 4.1.0） | 已有 | 自带 agents mod 的 Priority 视图分 Needs you / Done / Working / Idle（基线截图） |
| 置顶 | 13 / 6（与归档合并） | 有（v0.0.32） | 有（`herdr-t3/features.md:31,35`） | 未核实 | 已有 | `terminal.pin`；`agents/main.js:326-343` |
| 收起（归档）已完成的 agent | 同上 | 有 | 有（`mods/t3-inbox/`、`labels.js`） | 只找到静音通知（4.6.0），不是收起 | **B** | `tab.settle` 命令存在，但自带 mod 不读 `settled`（`AGENTS.md:130`：「The shipped layouts don't use it」）；或者装 t3-inbox，实测见实验 4 |
| 定时隐藏（Snooze） | T3 Code 没有对应的簇 | 未核实 | 有（`t3-inbox/snooze.js`） | 未核实 | B | t3-inbox 用终端标签 `snoozed=` 实现 |
| 每个 agent 一个全屏视图 | 没有直接证据；Moshi「一眼看到各 agent」2 / 2 | 不涉及 | `features.md` 未列出 | 有（Chat View） | **A** | layout 块 `{"agent":"focused"}`（`AGENTS.md:236-239`）；实测见实验 3 |
| 未选中的窗格变暗 | 没有需求证据 | 未核实 | `features.md` 未列出 | 不涉及 | **A** | 窗格的 `veil`（`AGENTS.md:403`）；实测见实验 1 |
| 通高的右侧面板 | 只有 herdr-t3 的设计（ADR 0011–0013） | 有（右侧面板） | 有（`shared/panel.js`，布局改动） | 不涉及 | **A** | 把 `panel` 挪到根行；tabs mod 按 id 找面板（`tabs/main.js:131-141`）；实测见实验 2 |
| 桌面上的待审批队列，能直接批准 | Moshi 1 / 2（两条评论抱怨坐在电脑前时审批仍只发到手机） | 有 | `features.md` 未列出 | 有（4.1.0） | B，但脆弱 | 只读接口拿不到全部待审批项，要用 `POST /v1/agents/inbox`；Herdr 的 blocked 状态已经能标出哪些 agent 在等你 |
| 语音输入 | Moshi 3 / 5 | 未核实 | `features.md` 未列出 | 有（上架描述） | 不适用 | 桌面上用 macOS 自带听写即可 |

## 实验结果

所有原型都由 `prototypes/build.mjs` 从 `layouts/personal.json` 生成，输出到 `prototypes/layouts/`，personal 改了以后重跑即可。原型故意不放在仓库根的 `layouts/` 下，因为 `install.sh` 会把那里的每个文件都链接进 Herdr。实验时我手动链接、`layout.switch` 切换、截图，然后切回 personal。截图在 `prototypes/shots/`，已加入 gitignore，因为图里有其他项目的终端内容。

1. **veil 0.4**：能用。我在临时 tab 里拆了三个窗格。同一条 fish 提示符，未选中窗格的平均灰度是 181，选中窗格是 209，暗了约 13%（ImageMagick 测量）。
2. **通高右侧面板**：能用。Files 面板变成窗口最右侧的一整列，tab 栏在它左边截止，agent-usage 侧栏不受影响，没有报错。Files/Changes 按钮仍然有效，这一条是读代码确认的（tabs mod 按 id 找 `panel` 和 `panel-body`），我没有实际去点按钮。
3. **一个 agent 的全屏视图**：能用，但有两个限制。第一，`AGENTS.md:242` 说 stack 的 header 可以写 `"tabs"`，0.1.18 实际报错 `expected struct Header`，所以原型里没有切换条，回到 tab 视图只能用 `layout.select`。第二，agent 块没有窗格头。
4. **t3-inbox 与我们的 mod 共存**：能共存。我先切到原型 layout，再把 mod 复制进去，以免 Herdr 第一次看到它时自动停靠进 personal。`herdr-app check` 通过，状态里没有报错，渲染出来 agent-usage 在上，Inbox 卡片在下，「Working 5」折叠在底部。check 有一条 WARN，原因是复制文件触发了热重载，有后台任务没收尾。没测：Settle、Snooze 和按键（没合并它的 `keys.json`）；t3-actions 只下载了，没有试。
   **副作用**：`shared.json` 里三个 herdr-t3 遗留键被改写（`t3-inbox.rows`、`t3.agentOrder` 从 `lists` 变成 `inbox`、`t3.spaceIcons`），今天卸载 herdr-t3 之后已经没有东西读它们。`data/t3-inbox/store.json` 在实验中被写过；我不确定它之前是否就存在，所以保留原样。终端标签、`keys.json`、personal.json 和它的点击状态都没变。
5. **主题**：能用。我把 herdr-t3 备份里的 `catppuccin-mocha.json` 放进 `themes/`，原型根节点设 `theme`，整个窗口换了配色，没有报错。实验后已删除这个主题文件。
6. **moshi 数据够不够做上下文指示**：够，但有前提。
   - 来源是 moshi-hook 后台进程的 HTTP 接口，带 `?mux=hc` 参数，不是 `moshi` CLI。不带这个参数，它读的是独立的 herdr 服务，不是 Herdr App。
   - 当前 9 个 agent（Claude、Codex、Antigravity）都有 `contextRemaining`，terminal id 和 `herdr-app ls` 一致。
   - 有两处可对照：`t4` 报 72，它的 Claude 状态栏显示已用 27%；`t1p` 报 74，Codex 自己显示「75% left」。
   - 有一个疑点：`t7` 在工作中报 100，我没法确认这是真实值还是「还没有数据」时的默认值。
   - moshi 报的 agent 状态有时和 Herdr 不一致（`t8` 在 Herdr 里是 working，在 moshi 里是 idle），所以只取上下文数值，状态以 Herdr 为准。
   - 后台进程不在时接口不可用，界面要退化成不显示。
7. **恢复验证**：personal.json 与实验前逐字节相同。`.state/personal.json` 在主题实验之前与备份逐字节相同；主题实验切回时它在 18:41 被 Herdr 改写，备份随后被清理，只能查内容：主题是默认的 paper/graphite，只有 `panel-body` 一个点击状态，没有原型、主题或 Inbox 的残留。状态里没有报错。实验 4 改写的三个 `t3.*` 共享键无法精确还原，只知道 `t3.agentOrder` 原来是 `lists`。agent-usage 测试 66 个通过、3 个跳过、0 个失败（`node --test`），`herdr-app check` 也通过。
8. **对你当前视图的影响**：实验期间我误调了一次 `agent.next`，把显示的 tab 切到了别的 agent，临时 tab 也已经关掉。实验本身就要切换 layout，所以这几分钟里窗口有几次跳动。

## 用量上传（2026-12-03 核实）

moshi-hook 后台进程的 `usage-collection` 在这台电脑上是开着的（`~/.config/moshi/config.toml` 第 3 行 `usage_collection = true`，也是默认值）。按官方文档 `moshi/raw/hook-docs/api.md:458-460`，它大约每分钟用已登录的凭据调用各 agent 的账户接口，并把用量快照上传到 Moshi 服务器。agent-usage 不加 `--sync`，只能保证它自己那次查询不上传，挡不住后台的上传。关掉后台采集的命令是 `moshi-hook set usage-collection off`，之后要重启后台进程。按 `moshi/raw/hook-docs/usage.md:279`，关掉后 `moshi usage` 仍会补齐 Codex、Kimi、Grok、Antigravity 的过期缓存，Claude 却只补缺失的账户。这台电脑没有 Claude 状态栏的用量文件，所以侧栏里 Claude 的周用量可能会停在旧值。这一点是从文档推断的，没有实测。你选择保持开启，并把采集间隔从默认的 1 分钟改成了 5 分钟（`moshi-hook set usage-collection 5m`，配置第 4 行 `usage_poll_interval = "5m"`）。

## 数据局限

- T3 Code 的票数只反映会去 GitHub 投票的用户。前 6 名几乎都是 3–4 月的 provider 请求，有先发优势。功能请求几乎全部已关闭，所以「已关闭」不能当「已发布」，是否发布只看 release notes。4 个正式版的 release notes 被 GitHub 截断，用 nightly 补齐。
- herdr-t3 只有 198 星，issue 和 PR 的 reaction 全是 0。fork 只比较了默认分支。GitHub 的星标时间接口在这台机器上返回 404，星数趋势用的是第三方 Trendshift。
- Moshi 的评论样本只有 187 条，主题是人工归类的，每个主题都是个位数。版本历史只回溯到 2026-10-04 起的 25 个版本，更早的靠上架描述、moshi-hook 的发布记录和一篇官方文章。评论 RSS 当天对多数地区返回 0 条，脚本里保留了 RSS 抓取，主数据来自 App Store 网页接口。
- 对照表里的「档位」是读 `herdr.d.ts`、`AGENTS.md` 和已装 mod 源码判断的。只有实验 1–6 涉及的项做过实测。

## 文件与重跑

- `t3code/`：`fetch.sh` 拉 issue 和 release；`clusters.json` 是人工整理的聚类；`node tally.mjs` 生成 `tally.md`；`shipped.md` 是已发布功能清单。
- `herdr-t3/`：`fetch.sh` 克隆仓库（`raw/repo/` 已 gitignore）并拉 fork 的 compare 结果；`features.md` 是功能清单；`node layout-diff.mjs` 生成 `layout-diff.md`；`forks.md` 是 fork 分析。
- `moshi/`：`fetch-reviews.sh` 抓评论；`feature-mentions.json` 是人工归类；`node tally.mjs` 生成 `mentions.md` 和 `reviews.csv`；`changelog.md` 是更新记录；`cli.md` 是 CLI 和本地接口说明。
- `prototypes/`：`node build.mjs` 生成原型 layout。
- 三个计票或对比脚本都已复跑，输出和第一次逐字相同。`raw/` 目录一共约 9.4 MB（herdr-t3 fork 3.9 MB、t3code 5.0 MB、moshi 0.5 MB），都还没提交。
