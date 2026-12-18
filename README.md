# herdr-mods

Mods and a layout for [Herdr App](https://herdr.dev).

![The sidebar widget](docs/widget.png)

## What's here

**`agent-usage`**: a fork of [herdr-powertools](https://github.com/stefanoginella/herdr-powertools)' Agent Usage
(commit a611f0b), which shows only Claude's and Codex's limits. This one also shows every agent
[Moshi](https://getmoshi.app) reads: Grok, Antigravity (its Gemini and Claude+GPT pools), Kimi, Z.ai, and Claude's
named windows such as Fable.

- The sidebar widget has a row for each agent, for its most urgent window. The dialog has a ruler for each window, and
  a forecast for each week; its headline says the two most at risk.
- `collect.mjs --moshi` runs `moshi usage` at most once a minute and keeps each agent, when Moshi read it, and each
  window's percentage and reset in `~/.local/state/herdr-usage/moshi.json`. It never passes `--sync`. The widget asks
  every 5 minutes and on its refresh button.
- Without a Claude statusline file (`~/.claude/statusline/.usage-cache.json`), Claude's week comes from Moshi, with its
  chart and history.
- Right-click a widget row to hide that agent's limits, or a dialog ruler to hide its pool's (Antigravity's
  Claude+GPT) or its agent's. A row or ruler of a window shorter than a week (5 hours) hides that window alone. The
  dialog's Hidden line shows it again. The list is `hidden.json` in the mod's folder: `"kimi"` hides an agent,
  `"antigravity:Claude+GPT"` one of its pools, `"claude@5h"` or `"antigravity:Gemini@5h"` one window.
- Token history covers Claude, Codex and Antigravity (`agy`). `collect.mjs` reads agy's per-conversation SQLite files
  in `~/.gemini/antigravity-cli/conversations/` with `node:sqlite` (Node 22.13+; without it agy is left out), opening
  the files agy isn't writing as immutable so no `-wal`/`-shm` is left beside them. Their fields have no public
  schema and were read off agy 1.5.26, so a later agy can break them. Its cost is an estimate (≈) at its models'
  API prices (`AGY_PRICES`: Google's Gemini API and Anthropic's price pages, 2026-12-09).
- Antigravity's Gemini pool has a weekly chart and Burning now, weighed by its Gemini models' estimated cost. Moshi
  keeps only the latest reading, so the curve is the week's weight scaled to it, with no earlier weeks.
- The sidebar widget shows Antigravity under its own name and icon, whichever pool is the most urgent.
- Icons are Herdr's own. An agent without one (Z.ai) shows its initial.

**`close-guard`**: Cmd+W (`"cmd-w": "mod.open:close-guard"` in `keys.json`) closes the shown tab at once, unless it
has an agent (in any status: an idle one may still have work or background tasks), a terminal running something other
than the shell, or a shell with background jobs (its child processes). Then Herdr's confirm dialog lists what's running.
Only the key is guarded: the tab bar's ×, menus and the picker close without asking.

**`btop-popup`**: Cmd+Shift+H (`"cmd-shift-h": "mod.open:btop-popup"` in `keys.json`) or Command Palette (`System Vitals (btop)`)
toggles a centered `btop` dialog overlay. Pressing the hotkey again, pressing `q` or `Esc`, clicking outside, or clicking
`✕` closes the dialog and terminates the `btop` terminal cleanly.

**`project-tree`**: Adds a `Spaces` / `Projects` sidebar mode switcher (`layout.select` on the `sidebar-mode` stack) with a quick toggle button for the right `agent-handoff` panel, and an adaptive `Project -> Worktree -> Pane` tree grouped by live `PaneInfo.cwd` (single-main repos collapse to one header row; multi-worktree and linked-worktree repos expand the worktree level; bare shells stay under their worktree and non-git folders sit under `Other folders`). Clicking `+` opens a new tab in that worktree (`tab.new { space, folder }`); right-click on panes or worktrees opens actions including `Handoff to…`, `Launch agent…`, `New tab here`, `New worktree…`, and `Browse worktrees…` (space-based), with `Remove worktree…` disabled while panes are open in that worktree. Supports 76px/44px rail fold with a bottom `»` expand control. After `git pull` on an existing install, run `./install.sh` so `mods/project-tree` is linked before reloading `personal`.

**`agent-handoff`**: Standalone cross-engine read-only Handoff and Worktree Quick Launcher mod (`packages/agent-handoff/`), zero coupling to external dispatch skills. Extracts read-only session context from local Claude Code JSONL (`~/.claude/projects/`), Codex JSONL (`~/.codex/sessions/`), Antigravity summaries (`~/.gemini/antigravity-cli/conversation_summaries.db?immutable=1` + `conversations_fts`), or `hc read` scrollback plus git branch/status; saves read-only briefs under `~/.config/herdr-app/handoffs/` (never writing inside project repos) and reads optional user overrides from `~/.config/herdr-app/handoff-presets.json` and `~/.codex/models_cache.json`. Every external model CLI launch goes through an explicit confirm dialog (`Split Right` default via `terminal.open` after focusing target pane, or `New Tab` via `tab.new`) running unmodified official binaries (`claude`, `codex --no-daemon`, `agy -i`, or default shell).

**`layouts/personal.json`**: Herdr's `main` layout (0.1.21) with Agent Usage's widget at the top of the sidebar (plus `usage_widget` and `pane_veil` Look options), the `project-tree` `Spaces` / `Projects` sidebar switcher stack, `pane-menu` terminal right-click menu, `editor-links` link handler, Git Panel in Changes, Project Search, and Agent Handoff in the right panel stack.

## Install

```sh
git clone https://github.com/master-g/herdr-mods.git ~/github/herdr-mods
~/github/herdr-mods/install.sh
herdr-app do layout.switch '{"name":"personal"}'
```

`install.sh` links each mod folder into `~/.config/herdr-app/mods/` and each layout into `layouts/`. It also clones a pinned commit of `herdr-powertools` (`git-panel`, `git-diff`, `go-to`, `quick-actions`, `pane-menu`, `go-to-file`, `file-editor`, `editor-links`, `project-search`) into `~/.local/share/herdr-mods/` and links them. It replaces only links, never a real file or folder, and changes nothing if one is in the way. Run it again after a pull.

Needs Herdr App, git and Node 18+. Moshi's `moshi` CLI (moshi-hook) is optional: without it Agent Usage shows Claude
(from a statusline file) and Codex, as upstream does. `MOSHI_BIN` names a `moshi` outside `/opt/homebrew/bin`,
`/usr/local/bin` and `~/.local/bin`.

## Working on it

- Herdr doesn't notice edits made through a linked folder. To load them, move the link out of `mods/` for a few seconds
  and back: `mv ~/.config/herdr-app/mods/agent-usage /tmp/ && sleep 3 && mv /tmp/agent-usage ~/.config/herdr-app/mods/`.
- Tests: `cd packages/agent-usage/mods/agent-usage && node --test *.test.mjs`, `cd packages/close-guard/mods/close-guard && node --test *.test.mjs`, `cd packages/project-tree/mods/project-tree && node --test *.test.mjs`, `cd packages/agent-handoff/mods/agent-handoff && node --test *.test.mjs`. Check a mod with
  `herdr-app check ~/.config/herdr-app/mods/<name>`.
- Taking a newer upstream: diff upstream's `packages/agent-usage` from a611f0b to the new commit and carry it over. Our
  changes are the Moshi section of `collect.mjs`, `otherWindows` and `widgetRows` in `limits.js`, `askMoshi` and
  `hidden` in `glance.js`, `reading()` and `hiddenLine()` in `main.js`, and `others` in `reduce.js`'s `prepare`; for
  Antigravity, the Antigravity section and `spend` in `collect.mjs`, `CHARTS`, `limitOf` and the model `groups` in
  `reduce.js`, and `agentOf`, `weekly()`, `chartTitle()` and `models()` in `main.js`. Already taken from upstream after
  a611f0b: `c3cfeac`'s `await cx.sleep(0)` in `main.js`, `sh.js` (`c726e55` / `d744c8a`) for `glance.js` on Windows,
  plus `969f9c6`, `4177b04` (POSIX paths), `87847ea`, `9ad2e60`, `f486492`, `2ea33a1` and `7e81971` (`local-run.js` for WSL).

## License

Apache License 2.0. Agent Usage and the layout are derived from Apache-2.0 work; see [NOTICE](NOTICE).
