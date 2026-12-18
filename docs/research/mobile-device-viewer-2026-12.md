# Herdr App 模拟器与手机查看器可行性调研

调研日期为 2026-12-18。宿主基线为本机 `herdr-app 0.1.21`、`hc` 与 macOS 侧 `xcrun`（Xcode 27 / iOS 27.2）、`adb` 和 `scrcpy 5.0.1`。

## 结论与当前状态

当前暂不进入正式实现，仅保留本调研记录。原因是 Herdr App 0.1.21 的 GPUI mod 沙箱缺少原生视频帧或可变纹理渲染通道，无法以可接受的资源开销和交互手感复刻 `t3code` 与 `orca` 的内嵌模拟器体验。

具体阻塞点如下：

1. **GPUI `image(path)` 通道不可用于流式画面（实测淘汰）。** `image("data/...")` 按路径字符串缓存且忽略原地覆写；写入 `mods/` 目录虽可刷新画面，但每次覆写都会触发整套 mod 热重载。改为每帧唯一文件名后，60 秒 15 FPS 推流导致 Herdr RSS 暴涨 161.8 MB（约百帧后平台化于 293 MB，关闭浮窗后仍不释放），每次 `cx.notify()` 重绘整窗，且新文件异步解码期间出现黑闪。
2. **内嵌 Ghostty 终端的 Kitty Graphics 通道有内存优势，但输入与带宽存在宿主短板（实测部分可行）。** 直传模式 `a=T,f=100,t=d,i=1,p=1` 支持原地替换且 RSS 基本不涨，真实 390×848 iOS 设置页单帧写入中位耗时 1.02 至 1.21 ms。但文件直传 `t=f` 在 Herdr 内被禁用，`herdr-core` 的 `TIOCGWINSZ` 上报像素尺寸为 `xpx=0, ypx=0`，连续 15 FPS 满帧推送仍额外占用约 20% CPU，且 SGR-Pixels（`\x1b[?1016h`）像素级鼠标坐标上报尚未验证。
3. **外部原生窗口无法与 Herdr 窗格联动（文档证实）。** `herdr.window()` 只返回可见性与激活态布尔值，不暴露 OS 窗口屏幕坐标与尺寸，外部窗口无法贴边停靠或随分屏缩放。
4. **本地 iOS 真机在业界同类工具中也未落地（源码证实）。** `t3code` 本地仅支持 iOS 模拟器、Android 模拟器和 Android 真机（物理 iPhone 仅通过付费远端 Simlock 机房提供）；`orca` 本地完全不支持 iOS 真机。

---

## 竞品源码实现解剖

两家竞品都在 Electron 架构下运行，且桌面端采集与控制底层高度趋同。本节仅分析桌面端模拟器与真机查看器，排除两者的手机端 Companion App。

### 1. `pingdotgg/t3code`

源码核对基线为 commit `78c9a49a832c600c17101046b634f6cd2c867bf1`（2026-12-18）。Electron 主进程除了一条 macOS 触控板滚轮结束事件 IPC（`apps/desktop/src/preload.ts:149-153`）外，不包含设备采集或视频代码。核心逻辑分为四层，由 `DeviceService`（`apps/server/src/device/DeviceService.ts:331-2024`）统一调度。

- **外部工具链托管**：`t3code` 本身不编写抓屏与 HID 注入器，而是在运行时通过 `DeviceToolchain.ts` 安装固定版本的 `expo-device-hub@0.26.1`（内含 `serve-sim` 与 `serve-emu`）和 `agent-device@0.22.0`（`apps/server/src/device/deviceToolVersions.json:1-4`）。
- **设备发现与启停**：支持 `LocalDeviceHost`、`SshDeviceHost`、`EasDeviceHost`（Expo 云端）和 `SimlockDeviceHost`（Callstack 机房）。本地支持 iOS 模拟器（`xcrun simctl list devices --json`）、Android AVD（`adb` + `emulator` + `ffmpeg libx264`）与 Android USB 真机（仅需 `adb`，通过 `ro.kernel.qemu` 识别物理机并隐藏关机按钮，`DeviceHubOperations.ts:163-205`、`DevicePanel.tsx:117,419`）。本地不支持 iOS 真机。
- **采集、编码与传输**：服务端 `DeviceHubProxy.ts` 反向代理 `/api/device-hub/*` HTTP 与 WebSocket 并校验路径白名单。
  - iOS（`serve-sim`）主链路走 `GET /vendor/serve-sim/helper/<udid>/stream.avcc`，由 `AvccDemuxer`（`packages/client-runtime/src/device/stream.ts:266-314`）解析 `[4B len][1B tag][payload]` 喂给 WebCodecs `VideoDecoder`（`optimizeForLatency: true`，队列超 8 帧重连取 IDR）。备选链路为 WebRTC 和 `/stream.mjpeg`（代理层 `mjpegStillFrame.ts` 在静默 100 ms 后重发尾帧防止浏览器缓存静帧）。
  - Android（`serve-emu`，底层封装 `scrcpy-server` 与 `ffmpeg`）走 `WS /vendor/serve-emu/ws?device=<serial>&frame-meta=1`，以 16 字节 `SEMU` 头封装 Annex-B H.264 喂给 `VideoDecoder`，无 MJPEG 备选。
- **宿主渲染**：全部在 Chromium 渲染进程内完成。`deviceStreamSession.ts` 维护单个 2D `HTMLCanvasElement`；2D 平面视图（`DeviceStreamView.tsx`）直接挂载该 `<canvas>` 并用 CSS `transform: rotate()` 处理 iOS 竖屏帧旋转；3D 机身视图（`phoneViewer.ts`）用 Three.js `WebGLRenderer` 将 `<canvas>` 绑定为 `THREE.CanvasTexture`。
- **输入注入与 Agent 接口**：平面视图用 `setPointerCapture` 与 `getBoundingClientRect()` 将指针归一化到 `[0, 1]`；iOS 经 `rawPoint`（`stream.ts:1439-1453`）逆旋转后通过 WebSocket 发送二进制帧（`0x03` 触摸、`0x04` 物理键、`0x06` USB HID 按键、`0x07` 旋转，不支持 iOS 粘贴）；Android 发送 JSON `touch`、`key` 和分片 300 字节 `text`。2D 视图不处理滚轮。MCP 工具集（`apps/server/src/mcp/toolkits/device/`）暴露 `device_list`、`device_open`、`device_screenshot`、`device_close`，UI 操控则通过启动 `agent-device` 守护进程和会话绑定 shim 交由 CLI 执行。
- **生命周期与清理**：视图卸载调用 `client.stop()` 中止拉流、关闭解码器并释放 WebGL 上下文；关闭面板不关闭模拟器，点击 Power off 才停机。`LocalDeviceHost.ts` 在 `hub.json` 登记 `{ pid, port, entryPath }`，重启时通过 `ps` 比对命令行清理僵尸 hub，崩溃后按 1 秒至 30 秒指数退避拉起。

### 2. `stablyai/orca`

源码核对基线为 commit `295b5b8730a0a7f0c0db61822c2931dfeb018be4`（Electron 45.6.1）。桌面查看器集中在 `src/main/emulator/`、`src/renderer/src/components/emulator-pane/` 和 `src/cli/emulator/`。

- **设备发现与启停**：统一抽象为 `EmulatorBackend`（`src/main/emulator/backends/emulator-backend.ts:49-96`）。iOS 模拟器通过 `xcrun simctl list devices -j` 发现并无头启动，同时用 PATH shim 拦截 `open -gj -a Simulator` 并用 `osascript` 隐藏原生 `Simulator.app`。Android AVD 用 `emulator -avd <name> -no-window` 无头启动，Android 真机通过 `adb devices -l` 发现。本地不支持 iOS 真机（仅在 Xcode 27 模拟器粘贴时调用 `xcrun devicectl device pasteboard`）。
- **采集、编码与传输**：
  - iOS 内置打过补丁的 `serve-sim@0.1.50`（`config/patches/serve-sim@0.1.50.patch`），通过 `ELECTRON_RUN_AS_NODE=1` 启动。主链路拉取 `/stream.avcc` 经 IPC 推给渲染进程，失败时回退 `/stream.mjpeg?raw=1`（限 30 FPS，`mjpeg-frame-stream.ts:7-8`）。
  - Android 直接下载 `scrcpy-server-v2.4.jar` 推送到 `/data/local/tmp`，建立 `adb forward` 双本地 TCP 通道（视频 socket + 控制 socket，`max_size=1280`，无 MJPEG 备选）。主进程解析 12 字节帧头与 H.264 SPS 分辨率（`h264-sps-picture-size.ts`），并在 `ScrcpyVideoRegistry` 缓存最近 120 帧 GOP 供切回标签秒开。
- **宿主渲染**：纯 Chromium 2D `<canvas>` + WebCodecs `VideoDecoder`（iOS MJPEG 回退走 `<img>` + `URL.createObjectURL`），无 WebRTC、WebGL 或原生浮窗。后台标签和不可见窗口暂停渲染订阅但保持后端会话存活。
- **输入注入与 Xcode 27 适配**：
  - 点击和拖拽归一化到 `[0, 1]`（4 px 移动去重）。iOS 渲染进程直连本地 `serve-sim` WebSocket（主进程用 `session.webRequest.onBeforeSendHeaders` 剥离浏览器 `Origin` 头），发送二进制触摸和 USB HID 按键帧。Android 经 IPC 写入 32 字节大端 `INJECT_TOUCH_EVENT`，键盘优先使用 UHID 虚拟键盘或回退 `INJECT_TEXT` / `SET_CLIPBOARD`。
  - 滚轮通过 `use-emulator-wheel-gesture.ts` 转换为 `[0.12, 0.88]` 内的 16 ms 步进模拟拖拽与 6 帧减速尾迹。
  - **Xcode 27 HID 冲突保护**：`src/main/emulator/simulator-device-hub-input.ts` 检测 `xcrun simctl spawn <udid> notifyutil -g com.apple.coredevice.dtuhidd.active`。Xcode 27 Device Hub 将该值置 1 时，模拟器会丢弃 `serve-sim` 注入的触摸和键盘事件。
  - Agent 驱动通过 `orca emulator` CLI 与 `skills/orca-emulator*` 实现，辅助功能树来自 `serve-sim /ax` 与 Android `uiautomator`。
- **生命周期与清理**：面板卸载设 1500 ms 宽限期防拖拽误关；`SimulatorBootOwnership` 确保只关闭由 Orca 启动的模拟器；退出时还原 `AppleKeyboards`、执行 `serve-sim --kill` 与 `ps` 清理、销毁 scrcpy TCP 连接并执行 `adb forward --remove`。

### 3. 无法直接移植到 Herdr GPUI 的机制清单

| 竞品机制 | 依赖能力 | Herdr 0.1.21 现状 |
| --- | --- | --- |
| H.264 硬件解码（AVCC / Annex-B） | Chromium WebCodecs `VideoDecoder`、`VideoFrame` | mod 沙箱无视频解码器，需要宿主原生解码或外部转码 |
| 高频像素绘制与旋转 | DOM `<canvas>` 2D、`<img>` + `Blob` URL、CSS `rotate()` | 仅有 `image(path)`（路径缓存）和内嵌 Ghostty 终端 |
| WebRTC 云端与 3D 机身视图 | `RTCPeerConnection`、Three.js `WebGLRenderer` | 完全不可用 |
| 键盘组合、IME 与粘贴代理 | 隐藏 `<textarea>`、`KeyboardEvent.code`、原生键盘布局 addon | 仅 GPUI `on_key_down` 与文本输入框，无 IME 穿透到画面层的现成原语 |
| 窗口跟随与独立渲染进程 | Electron `BrowserWindow`、IPC `ArrayBuffer` 零拷贝传输 | `herdr.window()` 不暴露窗口坐标，mod 跑在主窗口 GPUI 线程 |

---

## Herdr 宿主契约核查与原型实测数据

以下数据均在本机实测取得，测试脚本与截屏保存在会话临时目录（未污染仓库正式包），所有临时 mod 与测试模拟器均已在测完后清理关闭。

### 1. 本机宿主与工具链盘点

- **Herdr API 边界**：来自 `~/.config/herdr-app/herdr.d.ts`、`gpui-kit.d.ts` 与 `AGENTS.md`。mod 具备非受限 `exec`、`hc`、`fetch`、`net`、`websocket` 和 `~/.config/herdr-app` 下文件读写权限；支持分屏、侧栏与 `openOverlay({ kind: "window" })` 浮窗；`AGENTS.md:1298` 明确说明每次 mod 重绘（`cx.notify()`）都会重绘整个 Herdr 窗口。
- **本机二进制**：已有 `herdr-app 0.1.21`、`xcrun`（iOS 27.2 模拟器）、`adb`（连有 Pixel 7 Pro 真机，调研期间未触碰）、`scrcpy 5.0.1`、`ffmpeg`、`swiftc`、`node`、`python3`。未安装 `serve-sim`、`idb`、`axe` 与 Android AVD。

### 2. 渲染通道原型对比

先分别对通道 A（GPUI `image(path)`）和通道 B（Ghostty 内嵌终端 + Kitty Graphics）做了 60 秒连续推流与功能探针测试，随后用同一批真实 390×848 iOS 模拟器截图（空白启动页 5.5 KB JPG / 12.1 KB PNG，完整设置页 33.5 KB JPG / 80.4 KB PNG）在 15 FPS 下执行交替对比测试。因交替闪烁影响前台观感，交替测试在第 3 轮结束后中止（共取得 3 轮完整有效数据，系统 10 核负载 `uptime` 16.82，Herdr 空闲基线 CPU 中位数 14.1%）。

| 指标 | 通道 A：GPUI `image(path)` | 通道 B：Ghostty + Kitty Graphics | 观测说明与瓶颈 |
| --- | --- | --- | --- |
| 同名文件原地覆写 | 失效（`red=236825 -> green=0`） | 生效（`t=d, i=1`：`red=257967 -> green=258012`） | GPUI 按路径字符串缓存位图 |
| 双缓冲轮换（`buf0`/`buf1`） | 失效（切回覆写后的 `buf0` 仍显示旧帧） | 不需要双缓冲，同一 `i=1` 原地替换 | GPUI 缓存不校验文件 mtime |
| 写入 `mods/<name>/` | 更新画面，但每次写入触发 mod 全量重载（`init_count: 1 -> 3`） | 不写 `mods/` 目录（`t=f` 文件传输模式在 Herdr 内被禁用） | Herdr 文件监听将 `mods/` 写入视为源码热更新 |
| 60 秒连续推流 RSS 增量 | **+161.8 MB**（155.5 -> 317.4 MB，关窗后仍占 293.2 MB） | **近零增长**（30s 至 60s 间 750 帧仅 173.2 -> 177.2 MB） | GPUI 图片缓存保留约百张解码位图且关窗不释放 |
| 3 轮交替 15 FPS CPU 中位数 | **33.4%**（区间 32.4% 至 36.1%，每轮 120 帧） | **34.2%**（区间 29.9% 至 34.8%，每轮 120 帧） | 相对空闲基线 14.1% 均增加约 20%；通道 B 瓶颈为满载 PNG 编解码与 base64 过 PTY |
| 单帧写入延迟（通道 B） | 未单独计时（受 33 ms 轮询与异步解码支配） | p50 **1.18 ms**（区间 1.02 至 1.21 ms），p95 **4.39 ms**（区间 3.93 至 4.59 ms） | 实测真实 12 至 80 KB PNG；首轮 642 KB 噪点图曾达 15.22 ms，已排除非真实样本干扰 |
| 终端像素维度上报 | GPUI `on_size_change` 与 `local_position` 给精确逻辑像素 | `TIOCGWINSZ` 返回 `rows=36, cols=41, xpx=0, ypx=0` | `herdr-core` PTY 未透传像素宽高 |
| 视觉与闪烁表现 | 切唯一路径时异步解码出现黑闪，且整窗重绘 | 画面清晰无残影；测试期间闪烁主要源于脚本 15 Hz 交替对比页与开关浮窗 | 实拍确认两通道均可按比例渲染清晰设置页 |

### 3. `simctl io screenshot` 采集微基准

在已无头启动的 iPhone 18 Pro（iOS 27.2，1206×2622）上各跑 7 次落盘抓帧（0 报错）：

| 格式 | 中位耗时 | 耗时区间 | 中位体积 | 理论上限 FPS |
| --- | --- | --- | --- | --- |
| `--type=png` | 524.8 ms | 460.3 至 657.7 ms | 326.5 KB | 1.9 FPS |
| `--type=bmp` | 555.5 ms | 424.8 至 617.7 ms | 12352.2 KB | 1.8 FPS |
| `--type=jpeg` | 651.9 ms | 518.2 至 1008.1 ms | 268.7 KB | 1.5 FPS |

注：`--type=<fmt> -` 输出到 stdout 全部失败。未压缩 BMP 耗时与 PNG 基本相同，说明瓶颈是每次调用 `xcrun simctl` 的进程创建与 CoreSimulator XPC 建连，而非图片编码。实时流采集必须使用常驻进程（如 `serve-sim` 或常驻 Swift CoreSimulator 捕获器，Android 侧使用常驻 `scrcpy-server`）。

### 4. 未验证项

- Herdr 内嵌 Ghostty 是否正确回传 SGR-Pixels（`\x1b[?1016h`）像素级鼠标事件，以及是否支持 CSI `14t`/`16t` 像素尺寸查询。
- 面板内点击到模拟器 UI 状态变化的端到端闭环（含面板缩放后坐标校验）。
- `serve-sim` 在本机 Xcode 27 / iOS 27.2 上的实际运行兼容性（未下载安装外部工具）。

---

## 候选方案评估

| 方案 | 可行性 | 优点 | 核心缺陷 | 结论 |
| --- | --- | --- | --- | --- |
| A. 纯 GPUI `image(path)` 流式渲染 | 低 | 布局完全原生，鼠标像素坐标精确 | 缓存不刷新、+138 至 162 MB RSS 驻留、全窗重绘、异步解码黑闪 | **淘汰**（仅可用于 1 FPS 静态截图预览） |
| B. Herdr 控制面 Mod + Ghostty Kitty Graphics 内嵌画面（脏帧节流） | 中 | 可嵌分屏/右侧栏/浮窗，零内存泄漏，静止时脏帧跳过可降到近 0% CPU | `t=f` 禁用、高动态动画吃单核约 20% CPU、`TIOCGWINSZ` 无像素尺寸、SGR 1016 鼠标精度待验证 | **当前唯一可内嵌的折中路线** |
| C. Herdr 控制面 Mod + 独立原生窗口（`scrcpy` / `Simulator.app` / Swift Metal） | 高 | 60 FPS 硬解、低 CPU、原生中文输入法与手势 | 独立 OS 窗口，无法内嵌分屏或跟随 Herdr 窗口位置 | **体验最稳，但不是内嵌查看器** |
| D. 等待 Herdr 宿主提供原生媒体/纹理原语 | 取决于上游 | 真正对标 `t3code`/`orca` 的内嵌 60 FPS 体验 | 目前 `herdr-app 0.1.21` 未提供相关 API | **长期最优，当前阻塞** |

---

## 何时重新评估并启动实现

满足以下任一条件时，可重新打开本需求进入正式开发：

1. **上游 Herdr 解除渲染限制**：Herdr 新增可变内存位图或 GPU 纹理视图（支持就地更新且不触发全窗重绘、不泄漏图片缓存），或内置视频/WebView 块，或允许 `herdr.window()` 暴露 OS 窗口几何坐标供子窗口精确贴合。
2. **接受折中形态（方案 B + C 双轨）**：接受“Herdr 内做设备控制面 + Ghostty Kitty Graphics 内嵌预览（配脏帧去重），需要 60 FPS 流畅交互或中文输入时一键弹原生窗口”，并且首批范围限定在 iOS 模拟器 + Android 模拟器/真机（不含本地 iOS 真机）。启动前只需先做一次零闪烁的静态 SGR 1016 点击探针确认内嵌点击精度。
