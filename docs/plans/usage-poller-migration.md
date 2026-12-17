# 自建 usage 轮询服务迁移计划

## 目标与变更范围

用一套自己掌控的 `usage-poller` 轮询工具替代 `moshi usage`，为本机所有配额消费方提供单一事实来源。迁移完成后，发生以下变化。

- Antigravity 配额只读单一权威源（`agy usage --json`），消除 Moshi 合并双 host 时按最大百分比覆盖新周期的问题。
- `herdr-mods` 的侧栏小组件与弹窗不再调用 `moshi usage`，也不再维护 `~/.local/state/herdr-usage/moshi.json`。
- `claude-hud` 与 `pi-usage-hud` 改为消费同一套本地快照，移除重复维护的 Zhipu、Kimi 与 Codex 采集代码。
- 后台由操作系统的定时器（macOS `launchd`、Arch Linux `systemd --user`）每 5 分钟执行一次单次同步，不引入常驻守护进程。

## 待操作者拍板的偏好项

以下两项无法通过代码实验决定，本计划按推荐项编写。你在开工前可任意覆盖。

1. **实现语言（推荐 TypeScript）**。见下文 TypeScript 与 Rust 对比。若改为 Rust，外部快照路径、JSON 结构、CLI 子命令和 PR-5/PR-6 均不变，仅 PR-1 至 PR-4 的实现语言变为 Rust。
2. **代码归属（推荐先落在 `herdr-mods` 的 `packages/usage-poller`）**。若希望独立建仓以便跨机安装，仅调整 PR-1 至 PR-4 的目录前缀与安装链接，其余步骤不变。

## 架构选型

### 系统形态对比

我们比较了两种形态。

- **形态 A（采纳），单次执行 CLI 加 OS 定时调度加每 Provider 独立快照文件**。每次运行 `usage-poller sync` 并行拉取各 provider，各自原子写入 `~/.local/state/usage-poller/providers/<provider>.json`。消费方直接读本地 JSON，延迟低于 10ms（推断，参照本机实测 `collect.mjs --limits` 为 80ms，含 Node 启动）。无常驻内存占用，进程崩溃后下一次定时运行自动收敛。
- **形态 B（放弃），常驻 HTTP 或 Unix Socket 守护进程**。需要管理进程保活、socket 清理、内存缓存一致性和客户端重连。配额数据 1 至 5 分钟才更新一次，常驻服务增加维护成本而没有带来对应收益。

### 语言选型对比（TypeScript 与 Rust）

本机已实测具备以下工具链（`which` 与版本命令实测）：`node v26.13.1`、`bun 1.4.4`、`cargo 1.100.1`。你的 `archdotfiles` 同时覆盖 macOS 与 Arch Linux。

| 维度 | TypeScript（推荐） | Rust（备选） |
|---|---|---|
| 复用现有代码 | 直接复用 `pi-usage-hud` 的 `zhipu.ts`、`kimi.ts`、`codex.ts` 解析逻辑与单测，以及 `claude-hud-quota-fetcher` 的格式映射 | 需全部重写 |
| 应对上游接口变动 | 配额接口多为内部或半公开端点，改完即跑单测生效，无需双端重编 | 每次结构调整需在 macOS 与 Arch Linux 分别 `cargo build --release` |
| 运行开销 | Bun 启动约 20 至 40ms，Node 约 50 至 80ms（推断），远小于单次采集的网络与 CLI 耗时（实测 `agy usage --json` 6.83s，n=1） | 启动约 5 至 10ms，内存约 5 至 10MB（推断） |
| 运行时依赖 | 依赖目标机已装 Node 22+ 或 Bun（Herdr、Claude HUD 与 Pi 已要求两者之一） | 单个原生二进制，无运行时依赖 |
| 系统集成 | macOS Keychain 需调用 `security` 子进程；Antigravity 走 `agy usage --json` 免碰 Keychain | `keyring` 与 `fs2` crate 原生接 Keychain、Secret Service 与 `flock` |

**选型结论**。默认选 **TypeScript（零第三方运行时依赖，纯 Node 22+ ESM，兼容 Bun）**。理由是性能瓶颈在外部 RPC 与 `agy` CLI（秒级），不在运行时启动（几十毫秒），而现有三个消费方全是 JS/TS，改造成本最低。如果你打算把它做成无 Node 依赖的独立开源 CLI，或者并入现有 Rust 进程（如 `esp32dash`），则选 Rust。

## 核心数据模型与边界

### 状态目录布局

每个 provider 独占一个数据文件和一个锁文件，避免并发写同一个 JSON。

```text
~/.local/state/usage-poller/
	providers/
		antigravity.json
		claude.json
		codex.json
		grok.json
		kimi.json
		zai.json
	locks/
		<provider>.lock
```

写入步骤固定为写入同目录 `<provider>.json.tmp.<pid>` 再 `rename` 到目标文件。进程异常退出留下的 `.tmp.*` 与持锁进程已死的锁文件，在下一次运行时自动清理。

### 权威类型定义（TypeScript）

所有外部输入（HTTP 响应、CLI stdout、本地 JSONL、环境变量）必须在边界解析函数内完成校验，内部纯函数直接信任类型。

```ts
export type EpochMs = number & { readonly __brand: "EpochMs" };
export type DurationMs = number & { readonly __brand: "DurationMs" };
export type UsedPercent = number & { readonly __brand: "UsedPercent" };

export type ProviderId =
	| "antigravity"
	| "claude"
	| "codex"
	| "grok"
	| "kimi"
	| "zai";

export interface QuotaWindow {
	readonly pool: string;
	readonly windowMs: DurationMs | null;
	readonly usedPct: UsedPercent;
	readonly resetsAt: EpochMs | null;
}

export type ProviderErrorReason =
	| "no_credentials"
	| "auth_expired"
	| "http_error"
	| "cli_error"
	| "parse_error"
	| "timeout"
	| "network";

export interface GoodReading {
	readonly source: string;
	readonly capturedAt: EpochMs;
	readonly windows: readonly [QuotaWindow, ...QuotaWindow[]];
}

export type ProviderSnapshot =
	| ({
			readonly schemaVersion: 1;
			readonly provider: ProviderId;
			readonly status: "ok";
	  } & GoodReading)
	| {
			readonly schemaVersion: 1;
			readonly provider: ProviderId;
			readonly status: "error";
			readonly attemptedAt: EpochMs;
			readonly reason: ProviderErrorReason;
			readonly message: string;
			readonly lastGood: GoodReading | null;
	  }
	| {
			readonly schemaVersion: 1;
			readonly provider: ProviderId;
			readonly status: "unconfigured";
			readonly checkedAt: EpochMs;
			readonly hint: string;
	  };
```

### 等价核心类型（Rust 备选对照）

若选用 Rust，使用 `serde`、`reqwest`（`rustls`）、`tokio`（`current_thread`）、`fs2` 与 `keyring`（按需）实现完全一致的磁盘 JSON 契约。

```rust
pub struct EpochMs(i64);
pub struct DurationMs(u64);
pub struct UsedPercent(f64); // TryFrom<f64> 校验 0.0..=100.0 且非 NaN

#[serde(tag = "status", rename_all = "snake_case")]
pub enum ProviderSnapshot {
	Ok {
		schema_version: u8,
		provider: ProviderId,
		source: String,
		captured_at: EpochMs,
		windows: Vec<QuotaWindow>, // 边界反序列化保证非空
	},
	Error {
		schema_version: u8,
		provider: ProviderId,
		attempted_at: EpochMs,
		reason: ProviderErrorReason,
		message: String,
		last_good: Option<GoodReading>,
	},
	Unconfigured {
		schema_version: u8,
		provider: ProviderId,
		checked_at: EpochMs,
		hint: String,
	},
}
```

### CLI 契约

- `usage-poller sync [--provider <id>...] [--force] [--state <dir>]`。按冷却时间并行拉取指定或全部 provider，单 provider 失败不影响其余 provider，全部完成或部分成功均返回 0，仅参数或状态目录不可写返回非 0。
- `usage-poller read [--format canonical|claude-hud] [--state <dir>]`。只读合并 `providers/*.json` 到 stdout，不触发任何网络或子进程请求。
- `usage-poller doctor [--state <dir>]`。逐项报告每个 provider 的凭据来源、最近快照年龄与最后错误。

## Provider 数据源清单

| Provider | 采集机制 | 凭据来源 | 已知状态 |
|---|---|---|---|
| `antigravity` | 执行 `agy usage --json`，解析 `command.data.groups[].buckets[]` | 由 `agy` 自行管理，轮询器不碰 OAuth 凭据 | 实测可用，单次 6.83s（n=1），只连 `daily-cloudcode-pa` |
| `zai` | `GET https://bigmodel.cn/api/monitor/usage/quota/limit`（`unit 3` 为 5h，`unit 6` 为 7d） | 裸 API Key（环境变量或配置文件） | 已在 `pi-usage-hud/zhipu.ts` 与 `claude-hud-quota-fetcher` 验证 |
| `kimi` | `GET https://api.kimi.com/coding/v1/usages`（Bearer） | `sk-kimi-...` API Key | 已在 `pi-usage-hud/kimi.ts` 与 `claude-hud-quota-fetcher` 验证 |
| `codex` | 优先读 `~/.codex/sessions` 最新 JSONL 的 `rate_limits`；超过 10 分钟无本地记录时补充 `GET https://chatgpt.com/backend-api/wham/usage` | 本地文件免凭据；HTTP 用 Codex/Pi OAuth JWT | 本地读取已在 `collect.mjs` 验证，HTTP 已在 `pi-usage-hud/codex.ts` 验证 |
| `claude` | `GET https://api.anthropic.com/api/oauth/usage`（含 `Fable` 等命名窗口） | macOS Keychain 或 `~/.claude/.credentials.json` | 端点与凭据路径待 PR-4 实测确认 |
| `grok` | `GET https://cli-chat-proxy.grok.com/v1/billing?format=credits`（`grok usage` 当前实测报错不支持独立运行） | `~/.grok` 或 Keychain OAuth token | 端点稳定性待 PR-4 实测确认，作为可选适配器默认静默降级 |

## PR 顺序与依赖图

按合入顺序共 6 个 PR。PR-2、PR-3 与 PR-4 互不依赖，可在 PR-1 合入后并行推进。

```text
PR-1 (poller-core-schema)
  ├── PR-2 (adapter-antigravity)          [独立，可并行]
  ├── PR-3 (adapters-api-key-and-codex)   [独立，可并行]
  └── PR-4 (adapters-claude-and-grok)     [独立，可并行，需评审]
        │
        ▼  (等待 PR-2、PR-3、PR-4 全部合入)
      PR-5 (os-scheduler-and-herdr-cutover) [需评审]
        │
        ▼
      PR-6 (hud-consumers-cutover)          [跨仓库，需评审]
```

**需人工评审门禁的 PR**：PR-4（读取本机 OAuth 凭据与 Keychain 边界）、PR-5（改动 Herdr 界面刷新交互与安装系统定时任务）、PR-6（跨仓库改动 `archdotfiles` 与 `pi-usage-hud` 并删除旧采集器）。

### 文件归属矩阵

| PR | 允许改动或新增的文件 |
|---|---|
| PR-1 | `packages/usage-poller/package.json`、`packages/usage-poller/tsconfig.json`、`packages/usage-poller/src/model.ts`、`packages/usage-poller/src/store.ts`、`packages/usage-poller/src/lock.ts`、`packages/usage-poller/src/registry.ts`、`packages/usage-poller/src/cli.ts`、`packages/usage-poller/test/core.test.ts` |
| PR-2 | `packages/usage-poller/src/providers/antigravity.ts`、`packages/usage-poller/test/antigravity.test.ts`、`packages/usage-poller/src/registry.ts`（仅注册一行） |
| PR-3 | `packages/usage-poller/src/providers/zai.ts`、`packages/usage-poller/src/providers/kimi.ts`、`packages/usage-poller/src/providers/codex.ts`、`packages/usage-poller/test/api-key-and-codex.test.ts`、`packages/usage-poller/src/registry.ts`（仅注册三行） |
| PR-4 | `packages/usage-poller/src/providers/claude.ts`、`packages/usage-poller/src/providers/grok.ts`、`packages/usage-poller/src/credentials.ts`、`packages/usage-poller/test/claude-and-grok.test.ts`、`packages/usage-poller/src/registry.ts`（仅注册两行） |
| PR-5 | `packages/usage-poller/deploy/macos/com.mg.usage-poller.plist`、`packages/usage-poller/deploy/linux/usage-poller.service`、`packages/usage-poller/deploy/linux/usage-poller.timer`、`packages/agent-usage/mods/agent-usage/collect.mjs`、`packages/agent-usage/mods/agent-usage/collect.test.mjs`、`packages/agent-usage/mods/agent-usage/glance.js`、`packages/agent-usage/mods/agent-usage/main.js`、`install.sh`、`README.md` |
| PR-6 | `~/archdotfiles/ai/claude-hud-quota-fetcher/`（切换为桥接或删除）、`~/archdotfiles/ai/.claude/plugins/claude-hud/config.json`、`~/github/pi-usage-hud/`（改读统一快照并移除旧适配器） |

---

## PR 详细清单

### PR-1：`poller-core-schema`

建立 `usage-poller` 核心契约、边界解析器、分文件原子存储、非阻塞锁与 CLI 框架。

- [ ] **依赖**：无（从 `main` 切出）。
- [ ] **改动文件**：仅限上表 PR-1 所列文件。
- [ ] **单一变更**：实现 `ProviderSnapshot` 判别联合与边界校验、`providers/<id>.json` 原子写入与错误时保留 `lastGood`、按 provider 隔离的 `locks/<id>.lock`（含死进程检测回收）、以及 `sync`、`read`、`doctor` 三个子命令。
- [ ] **可见结果**：在空适配器集或内置 mock 适配器下，连续运行两次 `usage-poller sync` 幂等收敛，第二次命中冷却跳过抓取；并发启动两个进程不会损坏 JSON 文件。
- [ ] **验证（Unit）**：运行 `node --test packages/usage-poller/test/core.test.ts` 全部通过，覆盖非法百分比拒绝、错误写入保留 `lastGood`、过期锁清理、并发原子替换与 `read --format canonical|claude-hud`。
- [ ] **验证（Live）**：在临时目录执行 `node packages/usage-poller/src/cli.ts sync --state /tmp/up-live && node packages/usage-poller/src/cli.ts read --state /tmp/up-live`；通过条件为退出码 0、stdout 为合法 JSON 且目录中无残留 `.tmp.*` 与未释放锁文件。
- [ ] **验证（Perf）**：指标为 `read --format canonical` 冷启动耗时；探针为针对 6 个预置 JSON 快照运行 5 次取中位数；基线对照本机 `collect.mjs --limits`（先重测 n=5 建立基线，此前 n=1 为 80ms）；失败阈值为中位数超过 120ms。

### PR-2：`adapter-antigravity`

接入 Antigravity 适配器，解决本次触发迁移的旧周期覆盖问题。

- [ ] **依赖**：PR-1 已合入。
- [ ] **改动文件**：仅限上表 PR-2 所列文件。
- [ ] **单一变更**：通过子进程执行 `agy usage --json`（超时 15s），在边界解析 `command.data.groups[].buckets[]`，将 `remaining_fraction` 换算为 `usedPct = (1 - remaining_fraction) * 100`，过滤 `reset_time === "1970-01-01T00:00:00Z"` 为 `resetsAt: null`，映射 `window: "weekly"` 为 7 天、`window: "5h"` 为 5 小时。
- [ ] **可见结果**：运行 `usage-poller sync --provider antigravity --force` 写出 `providers/antigravity.json`，其中的 `Gemini 7d` 百分比与重置时间与 `agy usage --json` 完全一致，不再出现旧周期 43.27%。
- [ ] **验证（Unit）**：运行 `node --test packages/usage-poller/test/antigravity.test.ts` 全部通过，覆盖真实 `agy usage --json` 样本解析、1970 哨兵时间归零、非零退出码、超时、以及 JSON 格式损坏时保留 `lastGood`。
- [ ] **验证（Live）**：在本机执行 `usage-poller sync --provider antigravity --force` 并同时执行 `agy usage --json`；通过条件为 `providers/antigravity.json` 中 `status === "ok"`，且 Gemini weekly 的 `resetsAt` 与 `agy usage --json` 精确相等、`usedPct` 差值小于 0.5 个百分点。
- [ ] **验证（Perf）**：指标为单次 `sync --provider antigravity --force` 总耗时扣除 `agy usage --json` 自身耗时后的额外开销；探针为连续 5 次配对采样取中位数；基线为 `agy usage --json` 自身耗时（此前 n=1 为 6.83s）；失败阈值为轮询器额外开销中位数超过 150ms。

### PR-3：`adapters-api-key-and-codex`

迁入 Z.ai、Kimi Code 与 Codex 三个已有成熟契约的适配器。

- [ ] **依赖**：PR-1 已合入（与 PR-2 并行）。
- [ ] **改动文件**：仅限上表 PR-3 所列文件。
- [ ] **单一变更**：将 `pi-usage-hud` 的 `zhipu.ts`、`kimi.ts` 解析逻辑按统一边界模型迁入；Codex 适配器先读 `~/.codex/sessions` 最新 JSONL 尾部的 `rate_limits`，仅当本地读数陈旧（超过 10 分钟）且存在可用 OAuth JWT 时再请求 `chatgpt.com/backend-api/wham/usage`。
- [ ] **可见结果**：`usage-poller sync --provider zai --provider kimi --provider codex --force` 并行写出三个独立 JSON 快照；缺少某个 API Key 时对应文件为 `status: "unconfigured"`，不阻塞其余两个。
- [ ] **验证（Unit）**：运行 `node --test packages/usage-poller/test/api-key-and-codex.test.ts` 全部通过，覆盖 Zhipu unit 3/6 映射、Kimi 字符串数值与 `duration=300` 匹配、Codex 本地 JSONL 优先与 HTTP 回退、以及 401/403 归类为 `auth_expired`。
- [ ] **验证（Live）**：在本机对已配置凭据的 provider 执行 `usage-poller sync --provider zai --provider kimi --provider codex --force`；通过条件为 Codex 与最近 session 读数一致，Z.ai/Kimi 返回 `status: "ok"` 且 5h/7d 数值与 `moshi usage` 偏差小于 1 个百分点。
- [ ] **验证（Perf）**：指标为三者并行 `sync` 的墙钟时间（wall time）与 Codex 命中本地 JSONL 时的耗时；探针为 5 次测量取中位数；基线为 `moshi usage`（先测 n=5，此前 n=1 为 5.74s）；失败阈值为 Codex 本地路径中位数超过 100ms，或三者并行总耗时超过 3s。

### PR-4：`adapters-claude-and-grok`（需人工评审）

接入 Claude OAuth（含 `Fable` 等命名窗口）与可选 Grok 适配器。

- [ ] **依赖**：PR-1 已合入（与 PR-2、PR-3 并行）。
- [ ] **改动文件**：仅限上表 PR-4 所列文件。
- [ ] **单一变更**：实现只读凭据解析器（优先读取约定的本地凭据文件，macOS 下经受控配置开关决定是否读取 Keychain），接入 Claude `https://api.anthropic.com/api/oauth/usage`（保留 5h、7d 与所有命名窗口如 `Fable`）与可选 Grok `https://cli-chat-proxy.grok.com/v1/billing?format=credits`。
- [ ] **可见结果**：`providers/claude.json` 输出与当前有效 Claude 订阅一致的周限额与命名窗口；Grok 无凭据或 token 过期时写入 `unconfigured` 或 `auth_expired`，不打印原始 token 到日志或快照文件。
- [ ] **验证（Unit）**：运行 `node --test packages/usage-poller/test/claude-and-grok.test.ts` 全部通过，覆盖 Claude 命名窗口解析、token 脱敏断言（快照与错误消息中绝不出现 bearer token 子串）、以及 Grok 401 降级。
- [ ] **验证（Live）**：在本机执行 `usage-poller sync --provider claude --provider grok --force` 并对照 `usage-poller doctor`；通过条件为 Claude 返回 `status: "ok"` 且与 `moshi usage` 的 Claude 7d 和 Fable 数值一致；检查生成的 JSON 文件中不含任何密钥字段。
- [ ] **验证（Perf）**：指标为全量 6 个 provider 并行 `usage-poller sync --force` 的墙钟时间；探针为 5 次测量取中位数；基线为 `moshi usage` 5 次中位数（此前 n=1 为 5.74s）；失败阈值为并发运行比最慢单个 provider（`agy usage --json`）额外多出超过 1s（证明未串行化阻塞）。
- [ ] **评审门禁**：操作者确认凭据读取路径与 Keychain 策略后再合入。

### PR-5：`os-scheduler-and-herdr-cutover`（需人工评审）

部署操作系统 5 分钟定时调度，并将 `herdr-mods` 一次性切换到 `usage-poller`，同时删除旧 `--moshi` 路径。

- [ ] **依赖**：PR-2、PR-3、PR-4 全部合入。
- [ ] **改动文件**：仅限上表 PR-5 所列文件。
- [ ] **单一变更**：新增 macOS `launchd` plist 与 Linux `systemd --user` unit/timer 模板并在 `install.sh` 中提供安装入口；改写 `collect.mjs` 直接读取 `~/.local/state/usage-poller/providers/*.json`，保留刷新按钮触发 `usage-poller sync --force`；**同波删除** `collect.mjs` 中的 `--moshi`、`refreshMoshi`、`readMoshi`、`moshiBin` 及 `~/.local/state/herdr-usage/moshi.json` 读写逻辑，同步更新 `collect.test.mjs` 与 `README.md`。
- [ ] **可见结果**：Herdr 侧栏小组件与弹窗正常展示 Claude（含 Fable）、Codex、Antigravity Gemini、Grok 等限额，`hidden.json` 隐藏配置行为不变；侧栏不再依赖 `moshi` 二进制；点击刷新按钮可在一次同步后更新界面。
- [ ] **验证（Unit）**：运行 `cd packages/agent-usage/mods/agent-usage && node --test *.test.mjs` 全部通过，且全仓 `rg "moshi" packages/agent-usage/` 仅剩历史说明或 `NOTICE`，无运行时调用。
- [ ] **验证（Live）**：执行 `herdr-app check ~/.config/herdr-app/mods/agent-usage`，重载 Herdr mod，并核对侧栏与弹窗截图；通过条件为 Antigravity Gemini 显示重置后的真实周百分比（与 `agy usage` 一致），其余已启用 agent 均有正常读数与重置倒计时，点击刷新按钮后文件 `capturedAt` 更新且界面无报错通知。
- [ ] **验证（Perf）**：指标为 `collect.mjs --limits` 耗时与侧栏 60 秒轮询的 CPU 占用；探针为运行 5 次 `collect.mjs --limits` 取中位数；基线为改造前 `collect.mjs --limits` 5 次中位数（此前 n=1 为 80ms）；失败阈值为中位数退化超过 20ms 或单次超过 120ms。
- [ ] **评审门禁**：操作者审核 Herdr 侧栏/弹窗实测截图以及 `launchd` 定时任务配置后再合入。

### PR-6：`hud-consumers-cutover`（跨仓库，需人工评审）

让 `claude-hud` 与 `pi-usage-hud` 改消费同一份本地快照，消除多处重复采集。

- [ ] **依赖**：PR-5 已合入并稳定运行至少 24 小时。
- [ ] **改动文件**：仅限上表 PR-6 所列文件（涉及 `~/archdotfiles` 与 `~/github/pi-usage-hud`）。
- [ ] **单一变更**：在 `usage-poller sync` 结束时按配置可选生成 `claude-hud` 所需的单文件投影（或由 `claude-hud` 钩子调用 `usage-poller read --format claude-hud` 写出 `~/.claude/quota-snapshot.json`），将 `pi-usage-hud` 改为直接读 `~/.local/state/usage-poller/providers/<provider>.json`（保留按需触发 `usage-poller sync --provider <id>` 的薄桥接），并删除 `claude-hud-quota-fetcher` 与 `pi-usage-hud` 中重复的直连 HTTP 采集代码。
- [ ] **可见结果**：Claude Code 状态栏、Pi 状态栏与 Herdr 侧栏对同一 provider 显示完全一致的百分比与重置时间；全机只剩一套配额采集代码。
- [ ] **验证（Unit）**：运行 `pi-usage-hud` 现有测试套件与 `archdotfiles` 的 `make test` 全部通过。
- [ ] **验证（Live）**：分别在 Claude Code 会话与 Pi 会话中观察状态栏输出；通过条件为两者显示的 Zhipu/Kimi/Codex 百分比和重置时间与 `usage-poller read --format canonical` 一致，且停掉旧 fetcher 后状态栏仍按 5 分钟周期刷新。
- [ ] **验证（Perf）**：指标为 `claude-hud` statusline 单次渲染耗时与 `pi-usage-hud` 读取快照耗时；探针为对 statusline 脚本和 `pi-usage-hud` 读取路径各测 5 次取中位数；基线为改造前 5 次中位数；失败阈值为渲染耗时增加超过 30ms。
- [ ] **评审门禁**：涉及两个外部仓库的结构删除，需操作者逐仓库确认后再提交与同步。

## 尚未证明的事项

以下四点未在本次调研中实测，执行对应 PR 前需先验证，不得假设成立。

1. **Claude OAuth 接口在本机的直接可访问性**。本机 `~/.claude/.credentials.json` 存在（文件时间 2026-08-25，推断可能已过期，最新 token 可能在 macOS Keychain），PR-4 需实测直连 `https://api.anthropic.com/api/oauth/usage` 的实际响应字段与刷新行为。
2. **Grok 内部账单接口的可用性**。`grok usage` 当前实测报错，`moshi.json` 里 Grok 的最后时间戳停在 3 天前，说明本机 Grok token 可能已过期或端点行为有变化，PR-4 需实测确认。
3. **本机所有基准延迟目前仅单次采样（n=1）**。`agy usage --json`（6.83s）、`moshi usage`（5.74s）与 `collect.mjs --limits`（0.08s）尚未做 5 次重复采样以测得波动区间，PR-1 与 PR-2 开工时需先记录 n=5 基线。
4. **Arch Linux 端凭据与 `agy` 环境差异**。本次仅在 macOS 采样，Arch Linux 上的凭据存储（Secret Service 或纯文件）及 `systemd --user` timer 行为需在 PR-4 与 PR-5 阶段于 Arch 机器补测。
