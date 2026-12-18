# Herdr App 0.1.21 宿主契约盘点与基线差异

> 盘点日期：2026-12-18｜本机版本：`herdr-app 0.1.21`、`hc 0.1.23`、`gpui-shell 0.7.1`
> 数据来源：全部来自本机 `~/.config/herdr-app/` 只读文件、已装官方与第三方 mod 源码、`herdr-app` / `hc` CLI 输出及本仓库文件。

---

## 1. 0.1.18 → 0.1.21 能力增量清单

本仓库 [REPORT.md](file:///Users/mg/github/herdr-mods/docs/research/REPORT.md#L3) 的上次基线为 **Herdr App 0.1.18**（2026-11-24）。0.1.18 当版本已包含 `veil`、`font_weight_bold`、`agent.select`、`AGENTS.local.md`、`mod.json:palette`、`pickFiles`、`TextView` 选区/高亮、`window().visible`、`ScrollPosition`、`on_window_mouse_move/up`、鼠标侧键、`EditorState` 软折行/tab/Markdown 高亮与 `blur()`、`LinkClick.line/column`、divider hover 色等（[update-notes-cache.md](file:///Users/mg/.config/herdr-app/update-notes-cache.md#L44-L59)）。

以下为 **0.1.19 → 0.1.21** 相对 0.1.18 的明确增量：

| 版本 | 能力增量 | 具体文件 / 符号 / 行号 |
|---|---|---|
| **0.1.19** | **新默认布局 `main`（Sheet 体系）**：以 `sheet-side`、`sheet-tabs`、`sheet-pane` 替代旧默认组合，取消底部状态栏，将 agent 数量并入 Agents 标题，pane header 显示目录与 git 分支；旧 `spaces`/`agents`/`tabs`/`pane`/`workspace-chrome`/`workspace-status` 保留供个人布局使用 | [update-notes-cache.md](file:///Users/mg/.config/herdr-app/update-notes-cache.md#L20-L25)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L186-L220)、[main.json](file:///Users/mg/.config/herdr-app/layouts/main.json#L236-L364) |
| **0.1.19** | **Layout Options 声明与 `set` 节点补丁**：layout 根节点可声明 `options`（`switch` / `choice`），在 Settings › Look 按文件顺序呈现；支持 `set` 按节点 id 覆写外观/尺寸/可见性；mod 通过 `layoutOptions()` 实时响应式读取 | [update-notes-cache.md](file:///Users/mg/.config/herdr-app/update-notes-cache.md#L32-L33)、[herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L310-L318)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L378-L460)、[main.json](file:///Users/mg/.config/herdr-app/layouts/main.json#L4-L205) |
| **0.1.19** | **容器与窗格圆角裁切 `corners` + `focus_lone`**：`row`/`column`/`stack` 与 `content.pane` 支持 `corners: { radii: [tl,tr,br,bl], outside }`（上限 13px）；`pane.focus_lone: false` 允许单窗格或缩放时保持普通边框 | [update-notes-cache.md](file:///Users/mg/.config/herdr-app/update-notes-cache.md#L33)、[herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L311-L312)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L281-L300)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L546-L566)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L600-L603)、[main.json](file:///Users/mg/.config/herdr-app/layouts/main.json#L331-L358) |
| **0.1.19** | **全屏程序背景透传 `program_background`**：pane header 声明 `"program_background": true` 后，alternate-screen 全屏程序主色可延展至 header 与 active tab；mod 读 `PaneInfo.program_background`（`#rrggbb \| null`，含 veil）自适应文字对比度 | [herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L248-L250)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L583-L594)、[sheet-pane/main.js](file:///Users/mg/.config/herdr-app/mods/sheet-pane/main.js#L16-L34)、[sheet-tabs/main.js](file:///Users/mg/.config/herdr-app/mods/sheet-tabs/main.js#L267-L271) |
| **0.1.19** | **无框内嵌 `files` / `changes`（`props: { bare: true }`）**：去掉边框/圆角/背景并采用 32px 无底线顶栏，直接融入 `sheet` 表面 | [update-notes-cache.md](file:///Users/mg/.config/herdr-app/update-notes-cache.md#L33)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L213-L217)、[files/main.js](file:///Users/mg/.config/herdr-app/mods/files/main.js#L274-L282)、[changes/main.js](file:///Users/mg/.config/herdr-app/mods/changes/main.js#L301-L311) |
| **0.1.19** | **终端网格读行、精确选区与模式感知发键**：<br>① `terminalRows(terminal, from, count)` 读取最多 128 行（单元格文本、宽字符、wrap 标记，不订阅输出）；<br>② `terminal.select` 增加 `to?: {row, col}` 精确终点并跟随视图；<br>③ `terminal.send_key { keys, terminal? }` 按终端当前键盘模式发送按键 | [update-notes-cache.md](file:///Users/mg/.config/herdr-app/update-notes-cache.md#L33)、[herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L80-L83)、[herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L272-L280)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L846-L860)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L1426-L1428) |
| **0.1.19** | **Agent 状态变化时间戳 `AgentInfo.since`**：上报状态最后变化的 epoch ms（查看 `done` 转 `idle` 不修改此时间戳） | [update-notes-cache.md](file:///Users/mg/.config/herdr-app/update-notes-cache.md#L33)、[herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L191-L194)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L1407-L1409) |
| **0.1.19** | **WSL 集成（Windows）与 `terminal_rtl`**：Windows 可在 Settings › Machines 选 WSL 发行版运行终端/agent/文件（`settings().wsl`）；新增 `terminal_rtl` 设置支持希伯来语/阿拉伯语 | [update-notes-cache.md](file:///Users/mg/.config/herdr-app/update-notes-cache.md#L28-L31)、[herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L438-L439)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L957-L960)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L979-L982) |
| **0.1.19** | **未命名 Agent 标签跟随程序并在退出后复原 shell 名** + **多窗口同机一致排布** + **helpers 默认折叠选项** | [update-notes-cache.md](file:///Users/mg/.config/herdr-app/update-notes-cache.md#L36-L37)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L129-L130)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L200-L202)、[sheet-side/agents.js](file:///Users/mg/.config/herdr-app/mods/sheet-side/agents.js#L332) |
| **0.1.20** | **全屏程序边缘条带背景判定收紧**（80%/70% 覆盖或全宽条带才延伸至 padding，防止 Vim/OpenCode/htop 状态条被拉高）与 Windows WSL worktree 修复 | [update-notes-cache.md](file:///Users/mg/.config/herdr-app/update-notes-cache.md#L14-L18)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L497-L504) |
| **0.1.21** | **溢出标签计数弹窗替代滚动条**：`sheet-tabs` 用 `ScrollHandle` + `on_size_change` 测量隐藏标签，左右显示 `‹ N` / `N ›` 胶囊，点击弹出可键盘选择的 `sheet-tabs` popup | [update-notes-cache.md](file:///Users/mg/.config/herdr-app/update-notes-cache.md#L6)、[sheet-tabs/main.js](file:///Users/mg/.config/herdr-app/mods/sheet-tabs/main.js#L55-L93)、[sheet-tabs/main.js](file:///Users/mg/.config/herdr-app/mods/sheet-tabs/main.js#L188-L217)、[sheet-tabs/main.js](file:///Users/mg/.config/herdr-app/mods/sheet-tabs/main.js#L322-L333) |
| **0.1.21** | **更新模式控制与按需检查**：`settings.json` 新增 `updates: "auto" \| "notify" \| "off"` 与 `HERDR_APP_NO_UPDATE=1`；`updates()` 暴露 `mode`/`off_because`/`checked`/`check_failed`/`checks`/`checking`；新增 `app.check_updates`、`app.download_update` | [update-notes-cache.md](file:///Users/mg/.config/herdr-app/update-notes-cache.md#L7)、[herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L384-L400)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L892)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L989-L1006) |
| **0.1.21** | **macOS 高频重绘卡顿修复（#1755）与高负载全屏滚动平滑化** | [update-notes-cache.md](file:///Users/mg/.config/herdr-app/update-notes-cache.md#L9-L12) |

> **基线同步注意**：本仓库 [layouts/personal.json](file:///Users/mg/github/herdr-mods/layouts/personal.json#L3-L6) 实际上已升级至 `"cloned_from": { "name": "main", "version": "0.1.21" }`（与 [main.json](file:///Users/mg/.config/herdr-app/layouts/main.json) 结构一致，仅在侧栏加了 `agent-usage` 并把 `changes` 替换为 `git-panel`），但 [AGENTS.local.md](file:///Users/mg/.config/herdr-app/AGENTS.local.md#L8) 第 8 行的说明文字仍写着 `main (0.1.18)`。

---

## 2. Herdr `layout` 完整原语与限制

### 2.1 节点树与内容原语

| 类别 | 原语 / 字段 | 说明 | 参考行号 |
|---|---|---|---|
| **4 种节点类型** | `block` / `row` / `column` / `stack` | 叶子内容块、水平容器、垂直容器、单活子项堆叠容器（`active: "<child id>"`，可选 `header`） | [AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L261-L271) |
| **`block.content` 4 种内容** | `{ mod, props? }` | 嵌入一个 mod 视图实例 | [AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L263) |
| | `{ terminal: "<addr>" }` | 嵌入指定地址的实况终端（独立于 tab 窗格） | [AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L264)、[herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L291-L295) |
| | `{ tab: "active", pane?: {...} }` | 渲染当前选中 tab 的全部终端/mod 窗格与拆分树 | [AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L264-L265)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L532-L605) |
| | `{ agent: "focused" }` | 全尺寸展示当前聚焦/选中的单个 agent（由 `agent.focus/select/next/prev` 驱动） | [AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L265-L268) |
| **通用节点属性** | `id`, `size: { px \| weight }`, `min`, `max`, `hidden`, `padding` | 尺寸与显隐；`id` 供 `layout.toggle/show/hide/resize/select` 及 `options.set` 寻址 | [AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L274-L275)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L301) |
| **绘制属性** | `background`（颜色 / `{ gradient, angle }` / `{ image, fit }`）, `border`, `radius`, `shadow` (`sm\|md\|lg`), `focus`, `corners` | 颜色接受主题色名或 `#rrggbb[aa]` | [AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L276-L300)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L350) |
| **容器属性** | `gap`, `divider`（含 `hover`/`active`）, `resizable`（默认 true，不继承） | 仅作用于该 `row`/`column` | [AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L302-L306) |
| **交互/拖拽属性** | `movable`（默认 true，向子树继承）, `window_drag: true`, `floating: [...]` | 顶边抓手拖拽重组窗格；拖动移动窗口；边缘可拖拽吸附浮层块（侧边支持 `peek` 抽屉） | [AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L307-L318)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L607-L631) |
| **窗格帧 `content.pane`** | `gap`, `radius`, `corners`, `background`, `border`, `focus`, `focus_lone`, `veil` (`0..1`), `lone`, `header` (`content`, `height`, `position: top\|bottom`, `reveal: always\|hover`, `program_background`) | 决定 tab 内每个窗格的边框、非激活淡化遮罩、独立 header mod 与全屏背景同步 | [AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L532-L605) |
| **根节点专有属性** | `titlebar: "none"`, `traffic_lights: [x,y]`, `window_blur: true`, `title`, `preview`, `terminal_menu`, `link_handlers`, `toast`, `options`, `cloned_from` | 自定义无系统标题栏、毛玻璃、替换终端右键菜单/链接处理器/通知 mod、声明 Look 选项 | [AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L319-L350)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L378-L460) |
| **外观字段** | `theme`（名或 `{light, dark}`）, `colors`, `font`, `font_size`, `font_weight`, `font_weight_bold`, `ui_font`, `terminal_padding`, `terminal_opacity`, `terminal_line_height`, `terminal_cell_width`, `terminal_scroll_speed` | Layout 自带外观优先于 `settings.json`，但主题选择器覆盖二者 | [AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L462-L530) |

### 2.2 `layout` 硬限制（对标编排/多视图工作台时必须注意）

1. **外观级联尚未对子节点生效**：当前仅根节点的外观字段生效（[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L530)：`Today only the root's look applies; a block's own look is coming.`）。
2. **`options.set` 不能改结构或换 mod**：补丁只允许改可见性、尺寸限制、间距、边框、阴影、圆角、`corners`、字体与终端度量，拒绝修改 `theme`、节点结构或 `block.content`；且被当前选中 option 控制的字段会锁定，拒绝 `layout.show/hide/toggle/resize` 和分割线拖动（[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L429-L441)）。
3. **动态增删节点只能整树替换且仅限个人 layout**：没有 `layout.add_node`/`remove_node` 原语；运行时改树结构需把整个 JSON 交给 `layout.set`，且会把点击状态写回文件（[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L447-L449)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L886-L887)）。
4. **`{ terminal }` 与 `{ agent }` 块的交互局限**：聚焦布局内 `{ terminal }` 块时 `focused().pane` 为 `null`，所有隐式 `pane.split`/`close`/`zoom`/`go`/`swap` 与 `terminal.show`、`terminal.open/keep (right/down)` 都会失败（[herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L291-L295)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L822-L825)）；`{ agent: "focused" }` 块没有 pane header，且 `stack.header: "tabs"` 字符串在 0.1.18 实测报错 `expected struct Header`（[REPORT.md](file:///Users/mg/github/herdr-mods/docs/research/REPORT.md#L73)）。
5. **`corners` 裁切约束严苛**：最大半径 13px；与 `window_blur`、半透明窗口、嵌套 `corners`/圆角/阴影/边框冲突时静默失效；overlay 中无效；且命中测试保持矩形（[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L287-L300)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L559-L566)）。
6. **无多窗口独立空间世界模型**：每台机器在 core 中只保存一份 `herdr-app` layout 文档（多端共享 space/tab/split 结构，冲突时最后写入胜出、无合并）；仅 focus、zoom、settled、seen 属于本屏幕（[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L100-L108)）。
7. **终端右键菜单全量替换而非合并**：根字段 `terminal_menu` 会整体替换默认右键菜单，不支持插件向默认菜单追加条目（[herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L306-L308)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L352-L355)）。

---

## 3. Herdr `mod` 运行时 API 完整能力表

### 3.1 已有能力（`herdr` 模块 + `gpui-shell` 宿主）

| 能力域 | 符号 / API | 能力与契约要点 | 行号 |
|---|---|---|---|
| **实时状态查询**（变更自动触发 `render`） | `spaces()`, `machines()`, `agents()`, `panes()`, `terminals()`, `focused()`, `layout()`, `layoutOptions()`, `layouts()`, `theme()`, `themes()`, `settings()`, `keys()`, `commands()`, `fonts()`, `window()`, `placement()`, `updates()`, `telemetry()`, `props()` | 同步只读快照。`agents()` 含 `status`（`working\|blocked\|done\|idle`）、`since`、`app`、`program`、`title`、`pane_name`、`seq`、`pinned`、`focused`；`terminals()` 含 `parent`、`labels`、`state`、`report`、`selection`；`panes()` 含 `cwd`、`branch`、`scroll`（仅在 end/history/alt-screen 切换时刷新）、`program_background`、`movable`；`tabs` 含 `settled`/`settled_at`/`changed_at`/`working_since` | [herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L104-L443)、[herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L521-L527)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L1269-L1272) |
| **终端网格按需读行**（不订阅） | `terminalRows(terminal, from, count)` | 从已附着终端视图读取最多 128 行（cell `text`/`wide` + `wrapped` + `total`），无视图返回 `null`；**不订阅输出更新** | [herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L272-L280) |
| **命令执行** | `run(name, args?)` | 驱动全部 62 个内置命令（见下节汇总）及 `<mod>.<command>`；大多在调用后立即生效，`terminal.keep/park` 异步应用 | [herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L55-L102)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L765-L918) |
| **导航与系统集成** | `setAgentOrder(addresses)`, `setWindowTitle(title)`, `setBadge(text)`, `playSound(sound)` | 自定义 `agent.next/prev/select` 顺序；设置 OS 窗口标题；macOS Dock 红点角标（其他平台忽略）；播放 `done`/`blocked`/MP3 | [herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L51-L53)、[herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L257-L261)、[herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L348-L357) |
| **浮层 / 弹窗 / 悬浮窗** | `openOverlay(spec)`, `closeOverlay(id)` | `kind: "dialog" \| "popup" \| "window"`；支持 `mod` 或任意 `layout`（可内嵌 `{ terminal: "t7" }`）；`window` 可拖拽、按 `key` 记忆位置、`keep: true` 重启恢复、`frame: "none"` 去边框、`at: "pointer" \| {x,y}`、`modal` | [herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L445-L482)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L1433-L1448) |
| **通知** | `notify({ title, body?, level?, timeout?, icon?, action? })` | 由布局指定的 `toast` mod 展示；点击时可执行任意 app 命令 `action`；可自定义 `toast` mod 转发到系统通知 | [herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L484-L493)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L343-L349) |
| **子进程与 `hc` 桥接** | `exec(cmd, args?, { cwd?, on?, timeout? })`, `hc(args)`, `knownAgents({ on? })` | 继承用户真实环境（HOME/PATH/auth）；输出上限 **8 MiB**；超时默认 30s 上限 **600s**；`on` 可透明在远端机器执行；**一次性缓冲返回，无流式 stdout** | [herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L4-L17)、[herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L34-L38) |
| **文件读写、监听与选择器** | `readTextFile(path, { on? })`, `writeTextFile(path, text, expected)`, `watchFolder(path)` + `.cancel()`, `pickFolder()`, `pickFiles()`, `home()`, `appHome()`, `checking()`, `import * as fs from "fs/promises"` | `readTextFile` 上限 **1 MiB**（支持远端 `on`）；`writeTextFile` 仅本机、CAS 原子替换；`watchFolder` 仅本机、全局上限 **64 目录**（Linux 跳 `.git`/ignore 且上限 4096 目录；macOS/Windows 递归含 ignore）；`fs/promises` 可读 home、仅可写 `~/.config/herdr-app` | [herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L19-L49)、[herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L544-L564)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L1464-L1481)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L1495)、[gpui-kit.d.ts](file:///Users/mg/.config/herdr-app/gpui-kit.d.ts#L22297-L22309) |
| **网络与 Socket** | `fetch(url, opts?)`, `net.connect(host, port)`, `websocket.WebSocket.connect(url, opts?)` | 无沙箱域名限制（trusted code）；支持 HTTP、原始 TCP、WebSocket 客户端（`websocket` 为模块导出 `WebSocket.connect`，非浏览器全局构造） | [AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L1493-L1494)、[gpui-kit.d.ts](file:///Users/mg/.config/herdr-app/gpui-kit.d.ts#L22310-L22358) |
| **持久化与跨 mod 状态** | `shared(key)` / `setShared(key, value)`, `localStorage` (+ `flush()`), `sessionStorage`, `globalThis[Symbol.for(...)]` | `shared` 落盘 `shared.json` 且写入时**重绘所有 mod**；`localStorage` 按 `(mod, props)` 共享；同一 JS VM 内可用 `globalThis[Symbol.for(...)]` 跨 mod 共享内存缓存（见 `files`/`changes` 共享 `herdr.repoStatus.v2`） | [herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L529-L533)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L93-L96)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L1273-L1276)、[files/main.js](file:///Users/mg/.config/herdr-app/mods/files/main.js#L6-L7)、[gpui-kit.d.ts](file:///Users/mg/.config/herdr-app/gpui-kit.d.ts#L20635-L20658) |
| **剪贴板与外部链接** | `cx.read_from_clipboard()`, `cx.write_to_clipboard(text)`, `cx.open_url(url)` | 纯文本剪贴板读写；`open_url` 仅允许 `http`/`https`（拒绝自定义 scheme） | [gpui-kit.d.ts](file:///Users/mg/.config/herdr-app/gpui-kit.d.ts#L346-L351) |
| **命令接收、焦点与链接拦截** | `nextCommand()`, `mod.json:focusable`, `mod.json:palette`, `mod.json:link_handlers` + `link.js:handleLink(click)` | 接收 `keys.json`、命令面板、`pane.go` 聚焦（收到 `"focus"`）；向 `app.palette` 注册条目；拦截终端 Cmd/Ctrl-click URL 与 `file:line:col`（30s 超时） | [herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L495-L519)、[herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L535-L542)、[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L1128-L1213) |
| **异步调度与生命周期** | `cx.spawn`, `cx.sleep`, `cx.timer.after/every`, `View.init / update / render / async close(cx)` | 无 `setTimeout`/`setInterval`；`close(cx)` 限时 **250ms**（退出时仅保证 `exec`、`terminal.kill`、`cx.sleep` 完成）；热重载自动终止旧版 task/timer；支持 `buffer`/`path`/`url`/`crypto`/`zlib`/`os` 精简模块 | [AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L1277-L1311)、[gpui-kit.d.ts](file:///Users/mg/.config/herdr-app/gpui-kit.d.ts#L387-L394)、[gpui-kit.d.ts](file:///Users/mg/.config/herdr-app/gpui-kit.d.ts#L557-L576)、[gpui-kit.d.ts](file:///Users/mg/.config/herdr-app/gpui-kit.d.ts#L22228-L22296) |
| **App 命令全集（`herdr-app commands`）** | **Spaces(7)** `new/close/rename/move/select/next/prev`；**Tabs(9)** `new(支持 mod)/close/rename/move/select/settle/unsettle/next/prev`；**Panes(7)** `split(支持 mod)/close/zoom/rename/focus/go/resize/swap`；**Terminals(15)** `open/keep/park/right_click/pin/kill/peek/show/select_all/select/adjust_selection/clear_selection/copy/scroll/send_key/paste/paste_image/search`；**Agents(4)** `focus/next/prev/select`；**Layout(9)** `switch/clone/set/toggle/show/hide/resize/select/reset`；**App/Window(19)** `mod.clone/open`, `overlay.close`, `app.help/welcome/whats_new/feedback/palette/settings/check_updates/download_update/update_core/reset/theme/zoom_*/update/restart/quit/hide*`, `window.close/minimize/maximize` | 与 `keys.json` 及 `herdr-app do` 共用同一命令表 | `herdr-app commands` 实测（[herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L55-L102)） |

### 3.2 关键缺失与运行时陷阱（实证）

1. **无流式子进程 I/O**：`exec()` 与 `process.run()` 均等进程退出后一次性返回缓冲字符串（≤8 MiB），没有流式 stdout/stderr/stdin（[herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L4-L14)、[gpui-kit.d.ts](file:///Users/mg/.config/herdr-app/gpui-kit.d.ts#L22281-L22282)）。因此 mod **不能直接长跑 `hc events` 实时流式消费**，只能定时轮询或通过外部长驻进程暴露 HTTP/WebSocket/TCP 桥接。
2. **无 Unix Domain Socket 客户端**：`net.connect(host, port)` 仅支持 TCP（[gpui-kit.d.ts](file:///Users/mg/.config/herdr-app/gpui-kit.d.ts#L22317)），无法直接连 `herdr-app.sock` 或 `hc` socket。
3. **无结构化 Agent 协议事件**：Herdr 仅感知 OSC 7501 状态（4 态）、终端标题、cwd、branch、parent 关系与自由 `labels`（[herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L180-L207)、[herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L263-L270)）。没有结构化消息历史、tool call 列表、权限审批 payload、token/上下文用量事件或 checkpoint 树——要获取这些必须读各 agent 自身磁盘日志/CLI/外部 hook（如 Moshi/Claude statusline/Codex sessions）或解析 `hc read` 文本。
4. **无终端绘制拦截与内嵌交互**：mod 不能修改终端文字绘制、不能在终端内叠画审批按钮或行内 diff（[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L39-L41)）。
5. **无独立后台常驻插件进程**：mod 绑定于其 layout 块或 pane 的生命周期；切换 layout 会重建所有 layout mod（pane mod 跟随 tab 保留），且 `<mod>.<command>` 只送达当前**可见**副本（[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L1151-L1156)）。
6. **无原生系统通知 / 剪贴板图片 API**：`notify()` 仅绘制应用内 toast；剪贴板只暴露文本（`feedbackPasteImage` 等限于 app-owned feedback frame，[herdr.d.ts](file:///Users/mg/.config/herdr-app/herdr.d.ts#L421-L431)）。
7. **跨 mod 异步上下文陷阱**：在 `git-diff`（[git-diff/main.js](file:///Users/mg/.config/herdr-app/mods/git-diff/main.js#L25-L29)）和 `agent-usage`（[agent-usage/main.js](file:///Users/mg/github/herdr-mods/packages/agent-usage/mods/agent-usage/main.js#L31-L35)）中均有明确实证：在 `render()` 启动任务必须 `await cx.sleep(0)` 而不能 `await null`，且 `await` 之后 `props()` 与 `localStorage` 可能指向其他副本，必须在 `init()` 中缓存 `props()` 并在绘制期刷写 `localStorage`。

---

## 4. `gpui-kit.d.ts`（`gpui-shell 0.7.1`）渲染能力上限与硬限制

### 4.1 控件与底层图形全景

- **`gpui-kit`**：`div()`、`svg(path)`、`image(path)`、`list(...)`（不等高懒列表）、`uniform_list(...)`（等高懒列表）、`PathBuilder` + `Background` + `window.paint_path(...)`、`FocusHandle`、`Window`（`open_dialog`/`open_sheet`/`open_sheet_at`/`push_toast`/`dispatch_action` 等）、`Entity`（`cx.new(Class, props)` 保留子视图）、3146 个无参样式方法 + ~60 个带参样式方法、原生动画（`transition`/`spring`/`frames`/`loop`/`spin`）（[gpui-kit.d.ts](file:///Users/mg/.config/herdr-app/gpui-kit.d.ts#L1247-L1488)、[gpui-kit.d.ts](file:///Users/mg/.config/herdr-app/gpui-kit.d.ts#L20319-L20613)）。
- **`gpui-base`**（全部无默认样式，需自行加样式）：`h_flex`/`v_flex`、`Button`、`Link`、`Checkbox`、`Switch`、`Radio`/`RadioGroup`、`Toggle`/`ToggleGroup`、`Tabs`/`Tab`、`Progress`/`ProgressTrack`/`ProgressIndicator`、`Avatar`/`AvatarImage`/`AvatarFallback`、`Pagination`/`pagination_items`、`Accordion*`、`Collapsible`、`CalendarState`、`Table`/`TableHeader`/`TableBody`/`TableRow`/`TableHead`/`TableCell`/`TableCaption`、`h_resizable`/`v_resizable`/`resizable_panel`、`Popover`、`HoverCard`、`Popup`、`Select`、`Combobox`、`DatePicker`、`Scrollbar`、`v_virtual_list`/`h_virtual_list`、`ScrollHandle`/`VirtualListScrollHandle`、`InputState`/`Input`、`NumberInput`、`TextareaState`/`Textarea`、`EditorState`/`Editor`、`SliderState`/`Slider*`、`OtpState`/`OtpInput`、`DockArea`/`dock_area`/`dock_content`、`TextView`（[gpui-kit.d.ts](file:///Users/mg/.config/herdr-app/gpui-kit.d.ts#L20745-L22021)）。

### 4.2 关键能力上限与硬限制对照

| 能力维度 | 可行性 | 精确符号与行号 | 硬限制 / 实测边界 |
|---|---|---|---|
| **富文本 / Markdown** | **中等（只读 Markdown 强）** | `TextView.markdown/html`（`20795-20798`）、`on_selection_change`（`20779`）、`highlight_range`（`20785`）、`raw_html`（`20793`）；`Input`/`Textarea` 的 `InlineToken` + `.token()`/`.on_token_click()`/`.on_token_hover()`（`1359-1361`, `20729-20743`, `21458-21461`） | **HTML 不支持 CSS**（`20770`）；无 WYSIWYG 富文本编辑；但 `Input`/`Textarea` 支持行内芯片 Token，可用于 `@file`/`@agent` 编排输入框 |
| **语法高亮 / 代码编辑** | **有基础编辑器** | `EditorState` + `Editor`（`21573-21630`）：`language`、`readonly`、`line_numbers`、`folding`、`soft_wrap`、`tab_size`、`hard_tabs`、`syntax` 语义色表（含 Markdown） | 无 LSP 补全/诊断波浪线/gutter 自定义图标/内联装饰或 diff 高亮；仅暴露纯文本读写与选区范围；`files/main.js:58` 还需把 `ts/tsx/jsx` 映射到 `js` |
| **并排 Diff** | **无原生组件，可自绘** | `gpui-kit.d.ts` 中 `Diff` 为 **0**；已由 [git-diff/main.js](file:///Users/mg/.config/herdr-app/mods/git-diff/main.js#L12-L13) 用 `v_virtual_list` + `syntax.js` + `wrap.js` 实现 split/unified diff | **硬限制**：`v_virtual_list`/`list`/`uniform_list` 的行渲染回调运行在 GPUI layout 阶段，**严禁注册 `on_click` 等子事件处理器或新建状态**（`880-895`, `21324-21328`），全表只能用一个 `on_item_click(key)` 和 `on_item_secondary_click(key, event)` |
| **内联代码评论** | **受限可做（弹窗或非虚拟列表）** | `TextareaState`/`Textarea`（`21534-21570`）、`openOverlay`、`TextView.on_selection_change` 返回 `position` 锚定 popup（`20768`）；实证见 [git-diff/notes.js](file:///Users/mg/.config/herdr-app/mods/git-diff/notes.js#L14-L141) | 若 diff 用虚拟列表，因行内不能放可交互输入框/多按钮，只能点击行后**弹 overlay 写评论**（如 `git-diff/notes.js`）或对小 diff 改用普通 `v_flex` 渲染内联评论区 |
| **表单与复合控件** | **完整但裸壳且键盘有缺口** | `Input`、`Textarea`、`NumberInput`、`Checkbox`、`Switch`、`Radio`、`Toggle`、`Slider`、`OtpInput`、`Select`、`Combobox`、`DatePicker`（`20750-21797`） | ① 全部无样式；② `Select`/`Combobox` **不自带上下箭头移动高亮**，必须手写 `on_key_down`（`21212-21219`）；③ `DatePicker` 因缺少 `key_context`，**Enter/Esc 根本无法触发**（`21257-21263`）；④ `Tab` 仅支持指针点击（`733-734`）；⑤ `tooltip` 只接受纯字符串不能放元素（`971-989`） |
| **树 / 表格** | **无原生 Tree；Table 仅语义壳** | `Tree` 为 **0**（仅有 role `"tree"`/`"tree_item"`，`87, 206`）；`Table*`（`21058-21084`）无数据源/排序/虚拟化 | 树结构必须像 [files/main.js](file:///Users/mg/.config/herdr-app/mods/files/main.js#L253-L267) 和 [sheet-side/agents.js](file:///Users/mg/.config/herdr-app/mods/sheet-side/agents.js#L235-L275) 那样手写扁平列表 + 缩进/连线 |
| **多面板拆分 / 停靠（mod 内）** | **强（被低估）** | `h_resizable`/`v_resizable`/`resizable_panel`（`21086-21130`）、`DockArea`/`dock_area`/`dock_content` + 12 个 dock 命令（`1322-1358`, `21799-22020`） | 可在**单个 mod 面板内部**构建可拖拽停靠、多标签组、可序列化恢复的 IDE 式子工作台（如编排看板 + 日志 + 审阅组合）；但只能承载该 mod 自己的 JS `View` 实体，**不能直接内嵌 Herdr 终端**（终端只能由 Herdr layout/overlay 承载） |
| **Drag & Drop** | **4 种局部机制，无通用 DnD** | ① `.on_drop` 外部文件（`820`）；② `.drag_paths` 拖路径进终端（`818`）；③ `on_mouse_down` + `on_window_mouse_move` + `on_window_mouse_up` 手写（`745, 800`）；④ `DockArea` 面板拖拽（`1346-1351`） | 无通用元素间 DnD 载荷协议与自动拖影；看板卡片跨列拖拽需自行用全局窗口鼠标事件 + 坐标命中手写 |
| **滚动控制** | **受限（无任意像素跳转）** | `ScrollHandle`（`21402-21413`）、`VirtualListScrollHandle`（`21423-21440`）、`Scrollbar`（`21298-21305`） | 可读 `offset()`/`content_size()`/`viewport_size()`，可按索引 `scroll_to_item` 或 `scroll_to_bottom`，但**没有 `scroll_to_offset(x, y)`**；`list`/`uniform_list` 不接受 handle（`1078-1081`）；事件坐标与 handle 坐标换算需除以 `settings().zoom`（`21385-21386`） |
| **自定义绘制与图表** | **矢量 Path 可用，无 Chart/Canvas** | `PathBuilder`（`move_to`/`line_to`/`curve_to`/`cubic_bezier_to`/`arc_to`/`add_polygon`/`dash_array`，`20425-20439`）+ `Background`（`solid`/`linear_gradient`/`pattern_slash`/`checkerboard`，`20445-20451`）+ `window.paint_path`（`20530`） | **无 Chart 组件、无 Canvas 2D/WebGL、无文字宽度测量 API**、无 line-join/line-cap 控制（见 [agent-usage/main.js](file:///Users/mg/github/herdr-mods/packages/agent-usage/mods/agent-usage/main.js#L182-L184) 手绘圆点补折线拐角，以及用 `s.length * size * 0.56` 估算字宽） |
| **WebView / HTML / CSS** | **完全不支持** | `gpui-kit.d.ts` 中 `WebView`/`webview` 为 **0**；[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L39) 明文禁止 | 无法复用任何 React/Electron/浏览器 UI 或现成 Web 图表/Diff 库 |

---

## 5. `hc`（herdr-core 0.1.23）外部桥接能力

`hc` 既是 CLI，也是完整 OpenRPC 1.3.2 服务（`hc schema` 共暴露 **35 个 RPC 方法**、`hc connect` 可通过 stdin/stdout 走 framed JSON-RPC）。对标 Orca / t3code 的多 agent 编排时，`hc` 提供了 Herdr App 自身所没有的底层编排原语：

| 类别 | CLI / OpenRPC 能力 | 编排价值与关键参数 |
|---|---|---|
| **启动、模板与拓扑** | `hc run` / `terminal.run`、`hc templates` / `templates.list` | 支持 `~/.config/herdr-core/templates` 角色模板 + 首条 task 自动投递（等待 agent 就绪再发送）；`--bg` 异步启动；`--parent` / `--no-parent` 构筑父子 agent 树；`--outlive-parent` 控制生命周期；`--keep` 在断联/崩溃后优先用 **OSC 7577 resume 命令**原地恢复；`--label herdr.space=<id> --label herdr.tab=<id>` 可把外部启动的终端直接注册进 Herdr App 对应空间与标签（[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L146-L157)） |
| **读屏、发字与按键** | `hc read [--lines N]`、`hc send [--if idle\|working] [--force] [--wait] [--timeout]`、`hc keys`、`hc interrupt`、`hc put` | `send` 内置**人工草稿避让**（默认 `draft_wait=60s` + 3s 静默，防打断用户正在输入的内容），支持条件投递（仅 idle 时发）、同步等本轮完成；`interrupt` 自动识别 agent（发 `esc`）或普通程序（发 `ctrl+c`）；`put` 支持向远端终端旁传附件（图片等） |
| **多 Agent 汇聚等待** | `hc wait [t] [--children any\|all] [--output X] [--timeout N]` | 原生支持编排器的 **fan-out / fan-in**：`--children all` 等全部子 agent 完成；`--children any` 返回下一个状态变化的子 agent 或用户插话（`reason: "message"`）；启动带 task 的子 agent 在首个 turn 推进前不会被误判为 idle；`--output` 支持等待非 agent 程序输出关键字 |
| **自由标签与共享 JSON 文档** | `hc label <t> k=v...`、OpenRPC `doc.get(name, on)` / `doc.set(name, on, value, version)` | `label` 可挂载任意编排元数据（如任务 ID、队列状态、snooze 时间、分组）；`doc.get/set` 提供 **≤1 MiB 乐观锁 CAS 持久化 JSON 文档**（支持跨机器，变更实时广播 `doc` 事件）——这是 Herdr 自身存 space/tab 树的底层原语，也可供外部编排器存跨端共享状态 |
| **实时事件流** | `hc events [--terminal] [--children-of] [--label] [--doc]` / `events.subscribe` | 先发快照，再按序推 NDJSON 事件：`created`、`lost`、`restarted`、`keep`、`finished`、`removed`、`status`、`turn`、`title`、`labels`、`size`、`doc`（15s 心跳、掉队自动发 `missed` + 新快照） |
| **无终端命令与文件操作** | `hc exec [--on m] [--cwd] [--env] [--timeout] [-i]`、`hc file read\|write\|edit [--on m]` | 不起 PTY 即可在本地或远端机器执行命令、分页读文件（≤8 MB）、原子写文件、精确多段替换（all-or-nothing） |
| **跨机器与临时沙箱** | `hc machine add\|ls\|login\|update\|rename\|rm` | 支持 SSH 或 `--via` 任意传输命令（Docker/Fly/WSL 等）；`--temporary` 标记短命沙箱，Herdr App 自动将其排除出日常 spaces 列表（[AGENTS.md](file:///Users/mg/.config/herdr-app/AGENTS.md#L112-L114)） |

**桥接限制**：因为 mod 内 `hc()`/`exec()` 没有流式 stdout，mod 无法直接挂 `hc events` 监听；若需要基于事件流的实时编排（而非轮询），需由轻量本地伴随进程订阅 `hc events` 并通过本地 HTTP/WebSocket 或写入 `shared.json`/文件喂给 mod。

---

## 6. 当前 `personal.json` + 已装 mod 覆盖盘点与用户约束

### 6.1 当前布局与已装 mod 已覆盖的能力

1. **`layouts/personal.json`**（[personal.json](file:///Users/mg/github/herdr-mods/layouts/personal.json#L1-L455)，基于 `main` 0.1.21）：
   - 保留 `main` 全部 4 项 `options`（`pane_gaps`、`sidebar_button`、`space_marks`、`helpers`）、`sheet-side`（顶栏/空间树含 worktree 嵌套与跨机器分组/Agent 优先级或按空间分组列表 + 置顶 + 子 agent 折叠树/底栏）、`sheet-tabs`（溢出计数弹窗、单次滚轮切 tab、per-space 记忆右侧面板）、`sheet-pane`（显示分支、状态、程序背景同步、hover 拆屏/缩放/关闭）、`veil: 0.15`。
   - 仅两处定制：侧栏插入 140px **`agent-usage`**（`role: "side"`）；右侧 `panel-body` 的 `changes` 槽位替换为 **`git-panel`**（`files` 保持官方 bare 模式）。
2. **`git-panel`**（[git-panel/main.js](file:///Users/mg/.config/herdr-app/mods/git-panel/main.js#L1-L250)、[hub.js](file:///Users/mg/.config/herdr-app/mods/git-panel/hub.js#L1-L100)、[write.js](file:///Users/mg/.config/herdr-app/mods/git-panel/write.js#L1-L100)、[mod.json](file:///Users/mg/.config/herdr-app/mods/git-panel/mod.json#L1-L42)）：
   - 已覆盖：commit DAG 曲线图（`PathBuilder`）、多仓库自动发现与状态条、Branches/Stashes/Remotes/Tags 视图与搜索、暂存/提交/拉推/丢弃二次确认、**GitHub 开放 PR + Actions CI 状态 + 失败 job 日志查看（经 `gh` CLI）**、**按需触发本地 `claude`/`codex`/`copilot` CLI 生成 Conventional Commit 消息**、6 个 Command Palette 入口、支持远端机器。
3. **`git-diff`**（[git-diff/main.js](file:///Users/mg/.config/herdr-app/mods/git-diff/main.js#L1-L250)、[notes.js](file:///Users/mg/.config/herdr-app/mods/git-diff/notes.js#L1-L142)、[mod.json](file:///Users/mg/.config/herdr-app/mods/git-diff/mod.json#L1-L9)）：
   - 已覆盖：在 tab 内以 mod pane 打开，支持 **side-by-side / unified / auto diff**、自研语法高亮与词级高亮、软折行、文件历史时间线、图片对比滑块、hunk 级暂存/反暂存、**分支对比逐行审阅笔记 + 随后续提交自动重定位/过期标红 + 一键复制结构化审阅反馈**、`focusable: true` 完整键盘流（`J/K/V/S/W/O/H/B` + 鼠标侧键）。
4. **`agent-usage`**（[packages/agent-usage](file:///Users/mg/github/herdr-mods/packages/agent-usage/mods/agent-usage/main.js#L1-L250)、[glance.js](file:///Users/mg/github/herdr-mods/packages/agent-usage/mods/agent-usage/glance.js#L1-L100)、[mod.json](file:///Users/mg/github/herdr-mods/packages/agent-usage/mods/agent-usage/mod.json#L1-L20)）：
   - 已覆盖：侧栏 140px 实时限额速览（Claude/Codex/Moshi 多 agent）+ `Cmd+Shift+U` 全屏用量仪表盘（周预算尺、矢量趋势图、按项目/模型/机器归因、年度热力图、右键隐藏写 `hidden.json`）。
5. **`close-guard`**（[packages/close-guard](file:///Users/mg/github/herdr-mods/packages/close-guard/mods/close-guard/main.js#L1-L46)、[busy.js](file:///Users/mg/github/herdr-mods/packages/close-guard/mods/close-guard/busy.js#L1-L40)）：
   - 已覆盖：`Cmd+W` 触发 1×1 无框 popup，检查 tab 内任意状态 agent、非 shell 前台程序与 shell 后台子进程（`hc get` + `pgrep -lP`），有任务运行则弹官方 `confirm` 对话框；`Cmd+Alt+W` 保留无校验直关（[keys.json](file:///Users/mg/.config/herdr-app/keys.json#L8-L9)）。
6. **官方自带但未在 `personal.json` 启用的内置能力**：
   - `worktree` mod（[worktree/main.js](file:///Users/mg/.config/herdr-app/mods/worktree/main.js#L1-L411)）：已在右键菜单 / `+` 菜单直接可用（新建/打开/安全删除 worktree，含脏工作区与未推送 submodule 警告、删除前自动停止空间内进程、支持远端机器和 `settings.json:worktrees.directory`）。
   - `peek` mod（[peek/main.js](file:///Users/mg/.config/herdr-app/mods/peek/main.js#L1-L102)）：子 agent 或终端地址 Cmd-click 预览浮层 + 一键 `keep` 转正式 tab。
   - `tab.settle` / `tab.unsettle`：底层命令与 `TabInfo.settled` 存在，但官方 `sheet-tabs`/`sheet-side` 均未消费。
   - `setBadge`：API 存在，目前没有任何已装 mod 调用。
   - `auto-title`（[AGENTS.local.md](file:///Users/mg/.config/herdr-app/AGENTS.local.md#L27-L32)）：已装 `Cmd+Alt+T` 弹窗 mod，但底层 launchd 服务尚未安装。

### 6.2 `AGENTS.local.md` 与历史决策中的用户偏好和硬约束

1. **部署与热重载规则**（[AGENTS.local.md](file:///Users/mg/.config/herdr-app/AGENTS.local.md#L16-L18)）：每个 mod 必须以**单目录符号链接**方式接入 `~/.config/herdr-app/mods/<name>`（不能用 Stow 逐文件链接，Herdr 会拒绝解析到 app 目录外的模块）；通过目录符号链接修改源码后 Herdr 不会自动热重载，需要移出 `mods/` 约 3 秒再移回。
2. **配置文件所有权**（[AGENTS.local.md](file:///Users/mg/.config/herdr-app/AGENTS.local.md#L25-L39)）：`AGENTS.local.md` 与 `keys.json` 均由 `archdotfiles` 通过 Stow 链接管理，修改必须落在 `archdotfiles`；且因为 `keys.json` 是用户自维护文件，Herdr 升级后的新默认快捷键需手工合入。
3. **`personal.json` 升级成本意识**（[AGENTS.local.md](file:///Users/mg/.config/herdr-app/AGENTS.local.md#L8-L9)）：`personal.json` 是 `main` 的克隆，不自动跟随上游更新，因此对 layout 的结构性侵入越少、越模块化（优先独立 mod / overlay / 可插拔槽位），后续升级 `main` 时的 diff 成本越低。
4. **明确不走“套壳重写整套 UI”路线**（[AGENTS.local.md](file:///Users/mg/.config/herdr-app/AGENTS.local.md#L20-L23)、[REPORT.md](file:///Users/mg/github/herdr-mods/docs/research/REPORT.md#L15-L17)）：用户已于 2026-12-03 主动卸载全套 `herdr-t3` 与 `git-review`，并在上次调研中否决了自定义主题、通高右侧面板、单 agent 全屏视图、settle/inbox 与上下文剩余指示（保留未来扩展入口）。
5. **隐私与本地执行原则**（[AGENTS.local.md](file:///Users/mg/.config/herdr-app/AGENTS.local.md#L13-L14)、[settings.json](file:///Users/mg/.config/herdr-app/settings.json#L12)）：关闭遥测（`telemetry: false`）；调用外部/本地 AI CLI 必须由用户显式触发，不静默后台消耗额度。
