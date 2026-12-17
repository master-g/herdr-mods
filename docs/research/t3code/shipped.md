# What T3 Code ships today (from its release notes)

Source: `raw/releases.json` (GitHub releases of pingdotgg/t3code, fetched with `fetch.sh`; latest stable **v0.1.13**, 2026-11-26). Every row cites a release tag and, where there is one, the PR number from the "What's Changed" list.

How tags are cited: each PR number was looked up in the "What's Changed" lists of the stable releases, and the row cites the first stable tag that lists it. If no stable body lists the PR, which happens when the body is truncated, the row cites the first stable release published after the earliest nightly that lists it. "nightly only" means the PR has only appeared in nightlies after v0.1.13.

Gaps in the evidence: the stable bodies of v0.1.1, v0.1.10 and v0.1.12 are cut off at GitHub's 125,000-character limit, and v0.1.0 says itself that it was trimmed to that limit. The nightly bodies are all shorter (the longest is 43,389 characters), so they are used to fill the gaps. A feature with no matching release line is marked "not found". It may still exist, because many older PR titles don't say what they add.

## A. Relevant to a desktop multi-agent terminal/sidebar layout

| Feature | Since | Evidence |
|---|---|---|
| Right side panel with tabs ("surfaces": files, diff, pull request, browser preview, …); tabs can be reordered, closed in bulk or maximized; a Thread details panel holds workspace, Git, scripts, PRs, automations and lineage | v0.0.28 – v0.1.5 | PR 3116 tab context menu (v0.0.28); PR 3161 (v0.0.29); PR 5091 maximize, PR 7318 surface dropdown (v0.0.34); PR 11111 compact surface menu (v0.0.42); PR 17730 drag reorder, PR 16694 details shortcut (v0.1.0); v0.1.0 notes "Thread details and the sidebar"; PR 26904 (v0.1.5); PR 43946 multi-select tabs (nightly only) |
| Sidebar thread status: working / waiting / limited / failed / awaiting input; status dots on collapsed projects | v0.0.10, v0.0.14, v0.1.0 | PR 701 "Awaiting Input" sidebar status (v0.0.10); PR 1097 status dots (v0.0.14); v0.1.0 notes "Sidebar status reflects what's actually running: working, waiting, limited, or failed"; PR 19617 waiting icon + timer (v0.1.0) |
| "Working section (beta)": busy threads tucked away until they need you | v0.1.0 | v0.1.0 highlights |
| Mark unread, pin/unpin, drag-ordered pinned threads, archive threads | alpha.3 – v0.0.33 | PR 104 mark unread (v0.0.0-alpha.3); PR 5312/5578/5581 pinning (v0.0.32/v0.0.33); PR 3155 archived threads (v0.0.28); PR 8440 pin from keyboard (v0.0.36) |
| Project grouping / project folders in the sidebar; drag-reorder projects | v0.0.10, v0.0.19, v0.1.4 | PR 185 drag reorder (v0.0.10); PR 2055 configurable project grouping (v0.0.19); PR 21039 "boring sidebar groups threads into project folders" (v0.1.4) |
| Keyboard shortcuts to jump to sidebar threads; configurable keybindings file | alpha.3, v0.0.15 | PR 52 `~/.t3/keybindings.json` (alpha.3); PR 1456 (v0.0.15) |
| Desktop/web notifications and sounds when threads finish, badge for background threads | v0.0.42 | PR 11481, 11570, 11569 (nightly v0.0.41 → v0.0.42); Android PR 10416 |
| Queue vs steer follow-ups, server-side queue that survives restarts, editable/reorderable | v0.0.42, v0.1.0 | PR 11673, 11964 (v0.0.42); v0.1.0 "A real server-side queue"; PR 24718 steer by default (v0.1.3); prompt stash Cmd+S PR 4453 (v0.0.29) |
| Integrated terminal: per-thread multiple terminals, activity icon in sidebar, toggle button, libghostty-vt renderer | alpha.3 – v0.0.32 | PR 14, 18, 21 (alpha.3); PR 633 (v0.0.14); PR 4860 libghostty-vt (v0.0.32); PR 17091 scrollback navigation (v0.1.0) |
| Configurable fonts and sizes (Settings → Appearance) | v0.0.32 | PR 5103 (no specific Nerd Font line found) |
| Themes: theme library, OKLCH palettes, custom colors / CSS / background images | v0.0.32 – v0.1.10 | PR 5226 (v0.0.32); PR 6036 (v0.0.34); v0.1.10 highlight "Theme customization" |
| Subagents as child threads with model/status/results (lineage view), count at a glance, stop from lineage | v0.0.32 – v0.1.0 | PR 5219 (v0.0.32); PR 5745 (v0.0.33); PR 11433 (v0.0.42); PR 15211 (v0.1.0); v0.1.0 "Subagents you can follow" |
| `delegate_task` / T3 Code MCP: agents start, message, wait on and read other threads on any provider | v0.1.0 | v0.1.0 highlights; child approvals answered from the parent (v0.1.7) |
| Side chats beside the main thread (`/side`) | v0.1.6 | PR 26901 (v0.1.6); PR 31709 (v0.1.8); PR 38323 (v0.1.11) |
| Fork any thread; merge fork context back | v0.1.0 | v0.1.0 highlights |
| Rewind conversation keeping files; "Edit from here" | v0.0.42, v0.1.11 | PR 11358 (v0.0.42); PR 38227, 38262 (v0.1.11) |
| Switch provider/model mid-thread; model-switch history | v0.1.0, v0.1.7 | v0.1.0 highlights; v0.1.7 highlight "Model switch history" |
| Usage page and subscription Limits tab (Codex, Claude, OpenCode Go, Cursor, Grok), `/usage-limits`, pooled across accounts | v0.0.33 – v0.0.43 | PR 5684 (v0.0.33); PR 9507, 9875 (v0.0.39); PR 10300 (v0.0.39); PR 12115 (v0.0.43); v0.1.7 "Usage filters" |
| Context-window meter (opt-in, then a live meter) | v0.0.39, v0.1.0 | PR 9190 "make context window indicator opt-in" (v0.0.39); v0.1.0 "A live context meter" |
| Auto-resume when usage limits reset; "Limited" status; continue interrupted threads after restart | v0.1.0 | v0.1.0 highlights |
| Keep the computer awake while agents work | v0.1.10 | PR 34128; v0.1.10 highlight |
| Worktrees: worktree mode picker, AI branch names, worktree indicator on sidebar rows, configurable worktree branch names per project | alpha.4 – v0.1.0 | PR 129 (alpha.4); PR 1001 (v0.0.11); PR 3057 (v0.0.28); v0.1.0 "Configurable worktree branch names, per project" |
| Multi-repository projects (one project/thread across several repos) | v0.1.12 | v0.1.12 highlight |
| Projectless threads | v0.0.45 | PR 13612 (v0.0.45); PR 17022 (v0.1.0) |
| Files panel / file browser + preview (HTML, PDF, office, mermaid), diff panel with file tree, collapsible diffs | v0.0.22 – v0.1.3 | PR 2502 (v0.0.22); PR 3087 (v0.0.28); PR 9143, 9330 (v0.0.39); PR 21362 (v0.1.3) |
| Tool calls shown above their result, open tool diffs in diff panel | v0.1.0, v0.1.4 | PR 15506 (v0.1.0); PR 26304 (v0.1.4) |
| In-app browser / preview panel, browser tunnels and port forwarding | by v0.0.29, v0.1.11 | PR 4044 "Allow preview panel to grow" (v0.0.29); browser cookie import PR 7255 (v0.0.39); v0.1.11 highlight "Browser tunnels and port forwarding" |
| Scheduled tasks, webhooks, one-time schedules; Workflows (beta) with approvals and concurrency pools | v0.1.0 – v0.1.13 | v0.1.0 "Scheduled tasks"; PR 15085 (v0.1.0); v0.1.7 "One-time schedules"; v0.1.12 "Workflows (beta)"; v0.1.13 "Workflow concurrency" |
| CLI opens projects in the running desktop app; positional cwd | v0.0.16, v0.0.39 | PR 1727 (v0.0.16); PR 8824 (v0.0.39) |
| Open-in editor picker (VS Code Insiders, VSCodium, Zed, Kiro, Antigravity) | alpha.3 – v0.0.19 | PR 2 (alpha.3); PR 1392 (v0.0.15); PR 1303 (v0.0.16) |
| Dictation (iPhone offline, Android, desktop opt-in, Apple Speech on macOS) | v0.0.37 – v0.1.12 | PR 8614 (v0.0.37); PR 26734 (v0.1.7); PR 30623 (v0.1.8); v0.1.12 "Apple Speech" |
| Native `/goal` for Codex and Claude, with goal status | v0.1.0 | PR 15592 |
| Slash commands and skills in the composer (`/` and `$` menus, skill chips, per-provider discovery) | v0.0.19 – v0.0.34 | PR 1905 (v0.0.19); PR 2572 (v0.0.23); PR 7737, 8009 (v0.0.34) |
| Remote environments: SSH launcher, headless `t3 connect`, Tailscale, open remote in local editor over SSH, linked threads | v0.0.22 – v0.1.12 | PR 2361 (v0.0.22); PR 3749 (v0.0.29); PR 6572 (v0.0.34); v0.1.12 "Linked threads (beta)" |
| WSL backend alongside Windows backend with mode picker | v0.0.28 | PR 2751 |

## B. Providers (for the provider-request clusters)

| Provider | Since | Evidence |
|---|---|---|
| OpenCode (1.x), OpenCode 2 | v0.0.21 / v0.1.0 | PR 1758 (nightly v0.0.21); v0.1.0 highlights |
| Cursor via ACP, later official SDK | v0.0.21 / v0.1.0 | PR 1355; v0.1.0 highlights |
| Grok via ACP | v0.0.26 | PR 2809 |
| Google Antigravity (Gemini) via official ACP agent | v0.0.39 | PR 9348 |
| Pi (incl. Pi 1.0), Muse Code | v0.1.0 | v0.1.0 highlights |
| ACP Registry (Devin, Cline, Kimi, Droid, …) | v0.1.0 | v0.1.0 highlights |
| Kiro (beta) | v0.1.7 | v0.1.7 highlight |
| GitHub Copilot | v0.1.0 (via ACP, inferred) | No "add Copilot" line was found. The v0.1.0 fix PR 17714 "route Copilot ACP subagent output" and the v0.1.5-nightly PR 26715 show Copilot running over ACP, most likely through the registry. |
| Forges: GitLab, Bitbucket, Azure DevOps, Forgejo/Gitea; issues page (Linear, GitHub, GitLab, ADO, Forgejo) | v0.0.22 – v0.1.11 | PR 2462, 2473 (v0.0.22); PR 11436 (v0.0.42); v0.1.11 "Issues page" |

## C. Requested clusters with no shipping evidence in release notes

These are "not found", not "absent": a telemetry on/off toggle in settings (only an environment/shell-profile opt-out is honoured, PR 16563 in v0.1.0, and onboarding now discloses anonymous usage data, PR 16562); split view of several chats / multiple desktop windows (only iPad/Android split view, PR 3514, and a single right side panel; #3596 and #2399 are closed as completed, but their timelines link no PR); Kanban board; cloud agent sessions; devcontainer agent sessions (the devcontainer PRs are for developing T3 Code itself); importing existing Claude Code/Codex sessions in general (only Pi import PR 27515 in v0.1.6, Codex scratch-chat import fix in v0.1.9, and nightly-only `t3_thread_import` PR 44773); Nerd Font default; diff-line comments to agent (file-preview comments PR 3115 exist).
