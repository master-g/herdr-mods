import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle, Textarea, TextareaState, TextView } from "gpui-base";
import { mkdir, writeFile } from "fs/promises";
import {
  appHome,
  checking,
  closeOverlay,
  exec,
  focused,
  home,
  machines,
  nextCommand,
  notify,
  openOverlay,
  panes,
  props,
  readTextFile,
  run,
  spaces,
  theme,
} from "herdr";
import {
  DEFAULT_CODEX_EFFORTS,
  DEFAULT_PRESETS,
  buildLaunchCommand,
  pickDefaultTargetPreset,
  resolveLiveLaunchPlan,
} from "./presets.js";
import {
  buildHandoffFilename,
  buildInitialPrompt,
  describeDroppedState,
  detectSourceTool,
  formatHandoffMarkdown,
} from "./extract.js";

const CLAUDE_MODEL_OPTIONS = [
  { id: null, label: "Default" },
  { id: "sonnet", label: "Sonnet" },
  { id: "opus", label: "Opus" },
  { id: "haiku", label: "Haiku" },
];

const AGY_EFFORT_OPTIONS = [null, "low", "medium", "high"];

function icon(name, size = 14) {
  return svg(`mods/workspace-chrome/${name}.svg`).size(size).flex_none();
}

function cliScriptPath() {
  return `${appHome()}/mods/agent-handoff/extract-cli.mjs`;
}

function handoffsDirPath() {
  return `${appHome()}/handoffs`;
}

function basenameOf(filePath) {
  if (typeof filePath !== "string" || !filePath) return "";
  const cleaned = filePath.replace(/\/+$/, "");
  const idx = cleaned.lastIndexOf("/");
  return idx >= 0 ? cleaned.slice(idx + 1) : cleaned;
}

function shortPath(cwd, userHome) {
  if (!cwd) return "";
  if (userHome) {
    const cleanHome = userHome.replace(/\/+$/, "");
    if (cwd === cleanHome) return "~";
    if (cwd.startsWith(`${cleanHome}/`)) return `~${cwd.slice(cleanHome.length)}`;
  }
  return cwd;
}

function toolDisplayName(tool) {
  if (tool === "claude") return "Claude Code";
  if (tool === "codex") return "Codex";
  if (tool === "agy") return "Antigravity";
  return "Terminal";
}

function formatRelativeTime(mtimeMs) {
  if (typeof mtimeMs !== "number" || !Number.isFinite(mtimeMs)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - mtimeMs) / 1000));
  if (diffSec < 60) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

function resolveActiveTarget() {
  const foc = focused();
  const paneList = panes();
  const spaceList = spaces();
  const machineList = machines();

  const pane =
    (foc?.pane ? paneList.find((p) => p.pane === foc.pane) : null) ??
    paneList.find((p) => p.focused) ??
    null;

  let space = null;
  let tab = null;
  if (pane) {
    for (const s of spaceList) {
      const hit = (s.tabs ?? []).find((tb) => tb.id === pane.tab);
      if (hit) {
        space = s;
        tab = hit;
        break;
      }
    }
  } else if (foc?.space) {
    space = spaceList.find((s) => s.id === foc.space) ?? null;
  }
  if (!space) {
    space = spaceList.find((s) => s.active) ?? null;
  }

  const machine = space?.machine ?? null;
  const machineReady = !machine || machineList.some((m) => m.name === machine && m.layout === "ready");
  const cwd = pane?.cwd ?? foc?.cwd ?? (space?.folder || null);
  const branch = pane?.branch ?? space?.branch ?? null;
  const terminal = pane?.terminal ?? foc?.terminal ?? null;
  const sourceTool = pane ? detectSourceTool(pane) : "terminal";
  const label = pane?.name ?? pane?.title ?? tab?.name ?? space?.name ?? "Active Pane";

  let handoffDisabledReason = null;
  if (!pane) {
    handoffDisabledReason = "Focus a terminal pane to hand off its session.";
  } else if (!pane.terminal) {
    handoffDisabledReason = "Focused pane is a mod pane, not a terminal.";
  } else if (machine) {
    handoffDisabledReason = `Remote machine (${machine}) handoff is not supported yet.`;
  } else if (!cwd) {
    handoffDisabledReason = "Focused terminal has no local working directory.";
  }

  let launchDisabledReason = null;
  if (machine) {
    launchDisabledReason = `Remote machine (${machine}) quick launch is not supported yet.`;
  } else if (!cwd) {
    launchDisabledReason = "No local folder found for the active pane or space.";
  } else if (!machineReady) {
    launchDisabledReason = "Machine layout is not ready.";
  }

  return {
    paneId: pane?.pane ?? null,
    terminal,
    cwd,
    branch,
    program: pane?.program ?? null,
    app: pane?.app ?? null,
    title: pane?.title ?? null,
    spaceId: space?.id ?? null,
    spaceName: space?.name ?? null,
    tabName: tab?.name ?? null,
    label,
    machine,
    sourceTool,
    handoffDisabledReason,
    launchDisabledReason,
  };
}

function parseJsonStdout(res, fallbackErr) {
  if (!res || res.code !== 0) {
    const msg = (res?.stderr ?? "").trim() || (res?.stdout ?? "").trim() || fallbackErr;
    throw new Error(msg);
  }
  const text = (res.stdout ?? "").trim();
  if (!text) throw new Error(fallbackErr);
  return JSON.parse(text);
}

export default class AgentHandoff extends View {
  init(_props, cx) {
    const p = props() ?? {};
    this.role = p.role === "dialog" ? "dialog" : "panel";
    this.disposed = false;
    this.presets = [...DEFAULT_PRESETS];
    this.codexModels = [];
    this.handoffs = [];

    if (this.role === "dialog") {
      this.mode = p.mode === "launch" ? "launch" : "handoff";
      this.target = p.target ?? {};
      this.reuseBriefPath = typeof p.reuseBriefPath === "string" && p.reuseBriefPath ? p.reuseBriefPath : null;
      this.sourceTool =
        typeof this.target.sourceTool === "string"
          ? this.target.sourceTool
          : detectSourceTool(this.target);

      const initialPreset =
        (p.initialPresetId ? this.presets.find((x) => x.id === p.initialPresetId) : null) ??
        pickDefaultTargetPreset(this.sourceTool, this.presets);

      this.selectedPresetId = initialPreset?.id ?? "codex";
      this.selectedModel = initialPreset?.model ?? null;
      this.selectedEffort = initialPreset?.effort ?? null;
      this.place = p.initialPlace === "tab" ? "tab" : "right";

      this.extractState = this.mode === "handoff" ? "loading" : "idle";
      this.extractError = null;
      this.extractResult = null;
      this.showPreview = false;
      this.noteText = "";
      this.submitting = false;
      this.submitError = null;

      this.focus = cx.focus_handle();
      this.focus.focus();
      this.scroll = ScrollHandle.new();
      this.previewScroll = ScrollHandle.new();
      this.noteState =
        this.mode === "handoff"
          ? TextareaState.new({
              placeholder: "Optional focus, constraints, or next step for the receiving agent…",
              rows: 3,
            })
          : null;
      if (this.noteState) {
        this.noteState.on("change", (_ev, notifyCx) => {
          if (this.disposed) return;
          this.noteText = this.noteState?.value() ?? "";
          notifyCx.notify();
        });
      }

      if (checking()) return;

      this.loadDialogData(cx);
      return;
    }

    // Panel role state
    this.panelPlace = "right";
    this.catalogLoading = false;
    this.catalogError = null;
    this.expandedPath = null;
    this.briefContents = new Map();
    this.briefLoading = new Set();
    this.scroll = ScrollHandle.new();

    if (checking()) return;

    this.loadCatalog(cx);
    this.listenCommands(cx);
  }

  close() {
    this.disposed = true;
    this.focus?.release?.();
    this.focus = null;
    this.scroll?.release?.();
    this.scroll = null;
    this.previewScroll?.release?.();
    this.previewScroll = null;
    this.noteState?.release?.();
    this.noteState = null;
  }

  listenCommands(cx) {
    cx.spawn(async (spawnCx) => {
      for (;;) {
        const cmd = await nextCommand();
        if (this.disposed) return;
        if (cmd === "refresh") {
          this.loadCatalog(spawnCx);
        } else if (cmd === "handoff") {
          const target = resolveActiveTarget();
          if (!target.handoffDisabledReason) {
            this.openDialog({ mode: "handoff", target });
          } else {
            notify({ title: "Cannot hand off", body: target.handoffDisabledReason, level: "warning" });
          }
        } else if (cmd === "launch") {
          const target = resolveActiveTarget();
          if (!target.launchDisabledReason) {
            this.openDialog({ mode: "launch", target, initialPlace: this.panelPlace });
          } else {
            notify({ title: "Cannot launch", body: target.launchDisabledReason, level: "warning" });
          }
        }
        spawnCx.notify();
      }
    });
  }

  loadCatalog(cx) {
    if (this.disposed || checking() || this.catalogLoading) return;
    this.catalogLoading = true;
    this.catalogError = null;
    cx.notify();

    cx.spawn(async (spawnCx) => {
      try {
        const res = await exec("node", [cliScriptPath(), "catalog"], { timeout: 10_000 });
        const data = parseJsonStdout(res, "Failed to read handoff catalog");
        if (this.disposed) return;
        if (Array.isArray(data.presets) && data.presets.length > 0) this.presets = data.presets;
        if (Array.isArray(data.codexModels)) this.codexModels = data.codexModels;
        if (Array.isArray(data.handoffs)) this.handoffs = data.handoffs;
      } catch (err) {
        if (this.disposed) return;
        this.catalogError = String(err?.message ?? err);
      } finally {
        if (!this.disposed) {
          this.catalogLoading = false;
          spawnCx.notify();
        }
      }
    });
  }

  loadDialogData(cx) {
    if (this.disposed || checking()) return;
    if (this.mode === "handoff") {
      this.extractState = "loading";
      this.extractError = null;
    }
    cx.notify();

    cx.spawn(async (spawnCx) => {
      const catalogPromise = exec("node", [cliScriptPath(), "catalog"], { timeout: 10_000 })
        .then((res) => parseJsonStdout(res, "Catalog read failed"))
        .catch(() => null);

      let extractPromise = Promise.resolve(null);
      if (this.mode === "handoff") {
        const args = [cliScriptPath(), "extract", "--tool", this.sourceTool];
        if (this.target.cwd) args.push("--cwd", this.target.cwd);
        if (this.target.terminal) args.push("--terminal", this.target.terminal);
        extractPromise = exec("node", args, { timeout: 15_000 })
          .then((res) => parseJsonStdout(res, "Session extraction failed"))
          .then((data) => ({ ok: true, data }))
          .catch((err) => ({ ok: false, error: String(err?.message ?? err) }));
      }

      const [catalogData, extractOutcome] = await Promise.all([catalogPromise, extractPromise]);
      if (this.disposed) return;

      if (catalogData) {
        if (Array.isArray(catalogData.presets) && catalogData.presets.length > 0) {
          this.presets = catalogData.presets;
          if (!this.presets.some((p) => p.id === this.selectedPresetId)) {
            const fallback = pickDefaultTargetPreset(this.sourceTool, this.presets);
            this.selectedPresetId = fallback?.id ?? this.presets[0].id;
          }
        }
        if (Array.isArray(catalogData.codexModels)) {
          this.codexModels = catalogData.codexModels;
        }
      }

      if (this.mode === "handoff" && extractOutcome) {
        if (extractOutcome.ok) {
          this.extractResult = extractOutcome.data;
          this.extractState = "ready";
        } else {
          this.extractError = extractOutcome.error;
          this.extractState = "error";
        }
      }

      spawnCx.notify();
    });
  }

  openDialog(dialogProps) {
    openOverlay({
      mod: "agent-handoff",
      kind: "dialog",
      width: 580,
      height: dialogProps.mode === "handoff" ? 640 : 440,
      props: {
        role: "dialog",
        ...dialogProps,
      },
    });
  }

  closeSelf() {
    const overlayId = props()?.overlay;
    if (overlayId) closeOverlay(overlayId);
  }

  selectedPreset() {
    return this.presets.find((p) => p.id === this.selectedPresetId) ?? this.presets[0] ?? DEFAULT_PRESETS[0];
  }

  selectPreset(preset) {
    if (!preset) return;
    this.selectedPresetId = preset.id;
    this.selectedModel = preset.model ?? null;
    this.selectedEffort = preset.effort ?? null;
    this.submitError = null;
  }

  effortsForCurrentCodexModel() {
    if (this.selectedModel) {
      const found = this.codexModels.find((m) => m.id === this.selectedModel);
      if (found && Array.isArray(found.efforts) && found.efforts.length > 0) {
        return found.efforts;
      }
    }
    return [...DEFAULT_CODEX_EFFORTS];
  }

  buildCurrentBriefMarkdown() {
    const preset = this.selectedPreset();
    const extracted = this.extractResult?.extracted ?? {
      tool: this.sourceTool,
      cwd: this.target.cwd ?? null,
      branch: this.target.branch ?? null,
      recentTurns: [],
      toolsUsed: [],
      dropped: {},
    };
    const git = this.extractResult?.git ?? {};
    return formatHandoffMarkdown(extracted, {
      targetLabel: preset.label,
      targetModel: this.selectedModel,
      targetEffort: this.selectedEffort,
      gitBranch: git.branch ?? this.target.branch ?? extracted.branch ?? null,
      gitStatusLines: git.statusLines ?? [],
      note: this.noteText,
      createdAt: new Date(),
    });
  }

  submitDialog(cx) {
    if (this.disposed || this.submitting) return;
    if (this.mode === "handoff" && this.extractState === "loading") return;

    const preset = this.selectedPreset();
    const folder = this.target.cwd ?? this.extractResult?.extracted?.cwd ?? null;
    if (!folder) {
      this.submitError = "No local folder available for launch.";
      cx.notify();
      return;
    }

    const prePlan = resolveLiveLaunchPlan({ ...this.target, cwd: folder }, this.place, {
      liveSpaces: spaces(),
      livePanes: panes(),
    });
    if (!prePlan.ok) {
      this.submitError = prePlan.error;
      cx.notify();
      return;
    }

    this.submitting = true;
    this.submitError = null;
    cx.notify();

    cx.spawn(async (spawnCx) => {
      try {
        let initialPrompt = null;
        let briefPath = null;

        if (this.mode === "handoff") {
          const createdAt = new Date();
          const repoName = basenameOf(folder) || "workspace";
          const filename = buildHandoffFilename({
            createdAt,
            repoName,
            fromTool: this.sourceTool,
            toId: preset.id,
          });
          const dir = handoffsDirPath();
          briefPath = `${dir}/${filename}`;
          const markdown = this.buildCurrentBriefMarkdown();
          await mkdir(dir, { recursive: true });
          await writeFile(briefPath, markdown);
          if (this.disposed) return;

          if (preset.kind !== "shell") {
            initialPrompt = buildInitialPrompt(briefPath, {
              fromTool: this.sourceTool,
              hasNote: Boolean(this.noteText.trim()),
            });
          }
        } else if (this.reuseBriefPath && preset.kind !== "shell") {
          briefPath = this.reuseBriefPath;
          initialPrompt = buildInitialPrompt(this.reuseBriefPath, {
            fromTool: this.sourceTool,
            hasNote: false,
          });
        }

        const plan = resolveLiveLaunchPlan({ ...this.target, cwd: folder }, this.place, {
          liveSpaces: spaces(),
          livePanes: panes(),
        });
        if (!plan.ok) {
          throw new Error(plan.error);
        }

        const launch = buildLaunchCommand(preset, {
          folder,
          place: plan.place,
          spaceId: plan.spaceId,
          model: this.selectedModel,
          effort: this.selectedEffort,
          initialPrompt,
        });

        if (plan.place === "right" && plan.focusPaneId) {
          run("pane.focus", { pane: plan.focusPaneId });
        }

        run(launch.command, launch.args);
        if (this.mode === "handoff") {
          run("agent-handoff.refresh");
        }
        this.closeSelf();

        notify({
          title: this.mode === "handoff" ? `Handed off to ${preset.label}` : `Launched ${preset.label}`,
          body: briefPath ? basenameOf(briefPath) : shortPath(folder, home()),
          level: "success",
        });
      } catch (err) {
        if (this.disposed) return;
        this.submitting = false;
        this.submitError = String(err?.message ?? err);
        spawnCx.notify();
      }
    });
  }

  toggleExpandBrief(item, cx) {
    if (this.expandedPath === item.path) {
      this.expandedPath = null;
      cx.notify();
      return;
    }
    this.expandedPath = item.path;
    if (this.briefContents.has(item.path) || this.briefLoading.has(item.path)) {
      cx.notify();
      return;
    }
    this.briefLoading.add(item.path);
    cx.notify();

    cx.spawn(async (spawnCx) => {
      try {
        const text = await readTextFile(item.path);
        if (this.disposed) return;
        this.briefContents.set(item.path, text ?? "_Empty brief file._");
      } catch (err) {
        if (this.disposed) return;
        this.briefContents.set(item.path, `_Failed to read brief: ${String(err?.message ?? err)}_`);
      } finally {
        if (!this.disposed) {
          this.briefLoading.delete(item.path);
          spawnCx.notify();
        }
      }
    });
  }

  renderPill(t, { id, label, active, disabled = false, onClick }) {
    return h_flex()
      .id(id)
      .h(24)
      .px(9)
      .items_center()
      .justify_center()
      .rounded(6)
      .border(1)
      .text_size(11.5)
      .when(active, (el) =>
        el
          .bg(t.selected)
          .border_color(t.accent ?? t.border)
          .text_color(t.foreground)
          .font_medium()
      )
      .when(!active, (el) =>
        el
          .bg(t.surface ?? t.chrome)
          .border_color(t.border)
          .text_color(t.muted)
          .when(!disabled, (d) => d.hover((s) => s.bg(t.hover).text_color(t.foreground)))
      )
      .when(disabled, (el) => el.opacity(0.45))
      .when(!disabled, (el) => el.cursor_pointer().on_click(onClick))
      .child(label);
  }

  renderPlaceToggle(t, idPrefix, value, onChange) {
    return h_flex()
      .p(2)
      .gap(2)
      .rounded(7)
      .bg(t.hover)
      .items_center()
      .child(
        h_flex()
          .id(`${idPrefix}-right`)
          .h(20)
          .px(8)
          .gap(4)
          .items_center()
          .rounded(5)
          .cursor_pointer()
          .text_size(11)
          .when(value === "right", (el) => el.bg(t.selected).text_color(t.foreground).font_medium())
          .when(value !== "right", (el) => el.text_color(t.dim).hover((s) => s.text_color(t.foreground)))
          .on_click((_e, cx) => {
            onChange("right");
            cx.notify();
          })
          .child(icon("panel-right", 11))
          .child("Split Right")
      )
      .child(
        h_flex()
          .id(`${idPrefix}-tab`)
          .h(20)
          .px(8)
          .gap(4)
          .items_center()
          .rounded(5)
          .cursor_pointer()
          .text_size(11)
          .when(value === "tab", (el) => el.bg(t.selected).text_color(t.foreground).font_medium())
          .when(value !== "tab", (el) => el.text_color(t.dim).hover((s) => s.text_color(t.foreground)))
          .on_click((_e, cx) => {
            onChange("tab");
            cx.notify();
          })
          .child(icon("layers", 11))
          .child("New Tab")
      );
  }

  renderPanel(t) {
    const p = props() ?? {};
    const back = p.back && p.back.stack && p.back.child ? p.back : null;
    const active = resolveActiveTarget();
    const userHome = home();

    return v_flex()
      .id("ah-panel-root")
      .size_full()
      .min_h(0)
      .bg(t.chrome ?? t.surface)
      .text_color(t.foreground)
      .text_size(12.5)
      // Header
      .child(
        h_flex()
          .h(36)
          .px(10)
          .gap(6)
          .flex_none()
          .items_center()
          .border_b(1)
          .border_color(t.border)
          .when(Boolean(back), (el) =>
            el.child(
              h_flex()
                .id("ah-back-btn")
                .h(22)
                .px(6)
                .gap(3)
                .items_center()
                .rounded(5)
                .cursor_pointer()
                .text_size(11)
                .text_color(t.muted)
                .hover((s) => s.bg(t.hover).text_color(t.foreground))
                .tooltip("Back to Files")
                .on_click(() => run("layout.select", { stack: back.stack, child: back.child }))
                .child(icon("chevron-left", 12))
                .child("Files")
            )
          )
          .child(icon("git-compare", 14).text_color(t.accent ?? t.foreground))
          .child(div().flex_1().min_w(0).truncate().font_semibold().text_size(12.5).child("Handoff"))
          .child(
            h_flex()
              .id("ah-refresh-btn")
              .h(22)
              .px(7)
              .gap(4)
              .items_center()
              .rounded(5)
              .cursor_pointer()
              .text_size(11)
              .text_color(t.muted)
              .hover((s) => s.bg(t.hover).text_color(t.foreground))
              .tooltip("Refresh handoff history & presets")
              .on_click((_e, cx) => this.loadCatalog(cx))
              .when(this.catalogLoading, (el) => el.child(icon("spinner", 11).spin(900)))
              .child("Refresh")
          )
      )
      // Scrollable body
      .child(
        v_flex()
          .id("ah-panel-scroll")
          .flex_1()
          .min_h(0)
          .p(10)
          .gap(12)
          .overflow_y_scrollbar()
          .mode("hover")
          .track_scroll(this.scroll)
          // Active Pane section
          .child(
            v_flex()
              .p(10)
              .gap(8)
              .rounded(8)
              .bg(t.surface ?? t.raised)
              .border(1)
              .border_color(t.border)
              .flex_none()
              .child(
                h_flex()
                  .gap(6)
                  .items_center()
                  .child(div().flex_1().text_size(11).font_semibold().text_color(t.dim).child("ACTIVE PANE"))
                  .child(
                    div()
                      .px(6)
                      .py(1)
                      .rounded(4)
                      .bg(t.hover)
                      .text_size(10.5)
                      .font_medium()
                      .text_color(t.foreground)
                      .child(toolDisplayName(active.sourceTool))
                  )
              )
              .child(
                v_flex()
                  .gap(3)
                  .child(
                    h_flex()
                      .gap(5)
                      .items_center()
                      .child(icon("folder", 12).text_color(t.dim))
                      .child(
                        div()
                          .flex_1()
                          .min_w(0)
                          .truncate()
                          .text_size(12)
                          .text_color(active.cwd ? t.foreground : t.dim)
                          .tooltip(active.cwd ?? "No active folder")
                          .child(active.cwd ? shortPath(active.cwd, userHome) : "No active folder")
                      )
                  )
                  .when(Boolean(active.branch || active.spaceName || active.tabName), (el) =>
                    el.child(
                      h_flex()
                        .gap(6)
                        .items_center()
                        .when(Boolean(active.branch), (b) =>
                          b.child(
                            h_flex()
                              .gap(3)
                              .px(5)
                              .py(1)
                              .rounded(4)
                              .bg(t.hover)
                              .items_center()
                              .child(icon("branch", 10).text_color(t.dim))
                              .child(div().text_size(10.5).text_color(t.muted).child(active.branch))
                          )
                        )
                        .when(Boolean(active.spaceName || active.tabName), (st) =>
                          st.child(
                            div()
                              .flex_1()
                              .min_w(0)
                              .truncate()
                              .text_size(10.5)
                              .text_color(t.dim)
                              .child([active.spaceName, active.tabName].filter(Boolean).join(" / "))
                          )
                        )
                    )
                  )
              )
              .child(
                h_flex()
                  .id("ah-handoff-btn")
                  .h(30)
                  .px(10)
                  .gap(6)
                  .items_center()
                  .justify_center()
                  .rounded(6)
                  .text_size(12)
                  .font_medium()
                  .when(!active.handoffDisabledReason, (el) =>
                    el
                      .bg(t.solid ?? t.accent)
                      .text_color(t.solid_foreground ?? t.accent_foreground)
                      .cursor_pointer()
                      .hover((s) => s.opacity(0.9))
                      .on_click(() => {
                        this.openDialog({
                          mode: "handoff",
                          target: active,
                          initialPlace: this.panelPlace,
                        });
                      })
                  )
                  .when(Boolean(active.handoffDisabledReason), (el) =>
                    el
                      .bg(t.hover)
                      .text_color(t.dim)
                      .opacity(0.65)
                      .tooltip(active.handoffDisabledReason)
                  )
                  .child(icon("git-compare", 13))
                  .child("Handoff active pane…")
              )
              .when(Boolean(active.handoffDisabledReason), (el) =>
                el.child(
                  div()
                    .text_size(11)
                    .text_color(t.dim)
                    .child(active.handoffDisabledReason)
                )
              )
          )
          // Quick Launch section
          .child(
            v_flex()
              .p(10)
              .gap(8)
              .rounded(8)
              .bg(t.surface ?? t.raised)
              .border(1)
              .border_color(t.border)
              .flex_none()
              .child(
                h_flex()
                  .gap(6)
                  .items_center()
                  .child(div().flex_1().text_size(11).font_semibold().text_color(t.dim).child("QUICK LAUNCH"))
                  .child(
                    this.renderPlaceToggle(t, "ah-panel-place", this.panelPlace, (next) => {
                      this.panelPlace = next;
                    })
                  )
              )
              .child(
                h_flex()
                  .flex_wrap()
                  .gap(6)
                  .children(
                    this.presets.map((preset) => {
                      const disabled = Boolean(active.launchDisabledReason);
                      return h_flex()
                        .id(`ah-ql-${preset.id}`)
                        .h(26)
                        .px(9)
                        .gap(5)
                        .items_center()
                        .rounded(6)
                        .border(1)
                        .border_color(t.border)
                        .bg(t.chrome ?? t.canvas)
                        .text_size(11.5)
                        .when(disabled, (el) => el.opacity(0.45).text_color(t.dim))
                        .when(!disabled, (el) =>
                          el
                            .cursor_pointer()
                            .text_color(t.foreground)
                            .hover((s) => s.bg(t.hover))
                            .on_click(() => {
                              if (preset.kind === "shell") {
                                const cmd = buildLaunchCommand(preset, {
                                  folder: active.cwd,
                                  place: this.panelPlace,
                                  spaceId: active.spaceId,
                                });
                                run(cmd.command, cmd.args);
                                notify({
                                  title: "Opened Shell",
                                  body: shortPath(active.cwd, userHome),
                                  level: "info",
                                });
                              } else {
                                this.openDialog({
                                  mode: "launch",
                                  target: active,
                                  initialPresetId: preset.id,
                                  initialPlace: this.panelPlace,
                                });
                              }
                            })
                        )
                        .child(icon(preset.kind === "shell" ? "terminal" : "plus", 11).text_color(t.dim))
                        .child(preset.label);
                    })
                  )
              )
              .when(Boolean(active.launchDisabledReason), (el) =>
                el.child(div().text_size(11).text_color(t.dim).child(active.launchDisabledReason))
              )
          )
          // Recent Handoffs section
          .child(
            v_flex()
              .gap(6)
              .flex_none()
              .child(
                h_flex()
                  .px(2)
                  .gap(6)
                  .items_center()
                  .child(icon("clock", 12).text_color(t.dim))
                  .child(
                    div()
                      .flex_1()
                      .text_size(11)
                      .font_semibold()
                      .text_color(t.dim)
                      .child(`RECENT HANDOFFS (${this.handoffs.length})`)
                  )
              )
              .when(Boolean(this.catalogError), (el) =>
                el.child(
                  div()
                    .p(8)
                    .rounded(6)
                    .bg(t.surface ?? t.raised)
                    .text_size(11.5)
                    .text_color(t.blocked ?? t.dim)
                    .child(`Failed to load history: ${this.catalogError}`)
                )
              )
              .when(!this.catalogError && this.handoffs.length === 0, (el) =>
                el.child(
                  div()
                    .p(10)
                    .rounded(8)
                    .border(1)
                    .border_color(t.border)
                    .text_size(11.5)
                    .text_color(t.dim)
                    .child("No handoff briefs yet. Click Handoff active pane… to create one.")
                )
              )
              .children(
                this.handoffs.map((item, idx) => {
                  const expanded = this.expandedPath === item.path;
                  const loadingContent = this.briefLoading.has(item.path);
                  const content = this.briefContents.get(item.path) ?? "";
                  const meta = item.meta ?? {};
                  return v_flex()
                    .id(`ah-hist-card-${idx}`)
                    .rounded(7)
                    .border(1)
                    .border_color(expanded ? (t.accent ?? t.border) : t.border)
                    .bg(t.surface ?? t.raised)
                    .flex_none()
                    .child(
                      h_flex()
                        .id(`ah-hist-row-${idx}`)
                        .px(8)
                        .py(6)
                        .gap(6)
                        .items_center()
                        .cursor_pointer()
                        .rounded(6)
                        .hover((s) => s.bg(t.hover))
                        .on_click((_e, cx) => this.toggleExpandBrief(item, cx))
                        .child(icon(expanded ? "chevron-down" : "chevron-right", 11).text_color(t.dim))
                        .child(icon("file-text", 12).text_color(t.dim))
                        .child(
                          v_flex()
                            .flex_1()
                            .min_w(0)
                            .gap(1)
                            .child(
                              div()
                                .truncate()
                                .text_size(12)
                                .font_medium()
                                .text_color(t.foreground)
                                .tooltip(item.filename)
                                .child(meta.title || item.filename)
                            )
                            .child(
                              div()
                                .truncate()
                                .text_size(10.5)
                                .text_color(t.dim)
                                .child(
                                  [
                                    meta.cwd ? shortPath(meta.cwd, userHome) : null,
                                    meta.branch || null,
                                    formatRelativeTime(item.mtimeMs),
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")
                                )
                            )
                        )
                    )
                    .when(expanded, (el) =>
                      el.child(
                        v_flex()
                          .px(8)
                          .pb(8)
                          .gap(6)
                          .border_t(1)
                          .border_color(t.border)
                          .pt(6)
                          .child(
                            h_flex()
                              .gap(6)
                              .items_center()
                              .child(
                                h_flex()
                                  .id(`ah-copy-${idx}`)
                                  .h(22)
                                  .px(7)
                                  .gap(4)
                                  .items_center()
                                  .rounded(5)
                                  .border(1)
                                  .border_color(t.border)
                                  .cursor_pointer()
                                  .text_size(11)
                                  .text_color(t.muted)
                                  .hover((s) => s.bg(t.hover).text_color(t.foreground))
                                  .on_click((_e, cx) => {
                                    cx.write_to_clipboard(item.path);
                                    notify({
                                      title: "Copied brief path",
                                      body: item.filename,
                                      level: "info",
                                    });
                                  })
                                  .child(icon("files", 11))
                                  .child("Copy Path")
                              )
                              .child(
                                h_flex()
                                  .id(`ah-relaunch-${idx}`)
                                  .h(22)
                                  .px(7)
                                  .gap(4)
                                  .items_center()
                                  .rounded(5)
                                  .border(1)
                                  .border_color(t.border)
                                  .cursor_pointer()
                                  .text_size(11)
                                  .text_color(t.foreground)
                                  .hover((s) => s.bg(t.hover))
                                  .on_click(() => {
                                    const reuseTarget = {
                                      ...active,
                                      cwd: meta.cwd ?? active.cwd,
                                      branch: meta.branch ?? active.branch,
                                      sourceTool: meta.fromTool ?? active.sourceTool,
                                    };
                                    this.openDialog({
                                      mode: "launch",
                                      target: reuseTarget,
                                      reuseBriefPath: item.path,
                                      initialPlace: this.panelPlace,
                                    });
                                  })
                                  .child(icon("plus", 11))
                                  .child("Launch Again…")
                              )
                          )
                          .when(loadingContent, (c) =>
                            c.child(
                              h_flex()
                                .gap(6)
                                .py(8)
                                .items_center()
                                .text_size(11.5)
                                .text_color(t.dim)
                                .child(icon("spinner", 12).spin(900))
                                .child("Loading brief…")
                            )
                          )
                          .when(!loadingContent, (c) =>
                            c.child(
                              v_flex()
                                .id(`ah-hist-preview-${idx}`)
                                .max_h(220)
                                .p(8)
                                .rounded(6)
                                .bg(t.background ?? t.canvas)
                                .border(1)
                                .border_color(t.border)
                                .overflow_y_scrollbar()
                                .mode("hover")
                                .child(
                                  TextView.markdown(`ah-hist-md-${idx}`, content)
                                    .selectable(true)
                                    .raw_html(false)
                                )
                            )
                          )
                      )
                    );
                })
              )
          )
      );
  }

  renderDialog(t) {
    const preset = this.selectedPreset();
    const userHome = home();
    const folder = this.target.cwd ?? this.extractResult?.extracted?.cwd ?? null;
    const extracted = this.extractResult?.extracted ?? null;
    const git = this.extractResult?.git ?? {};
    const droppedItems = extracted ? describeDroppedState(extracted.dropped) : [];
    const dirtyCount = Array.isArray(git.statusLines) ? git.statusLines.length : 0;
    const branch = git.branch ?? this.target.branch ?? extracted?.branch ?? null;

    const placeShort = this.place === "tab" ? "Tab" : "Right";
    const launchDisabled =
      this.submitting ||
      !folder ||
      (this.mode === "handoff" && this.extractState === "loading");

    const title =
      this.mode === "handoff"
        ? `Handoff from ${toolDisplayName(this.sourceTool)}`
        : this.reuseBriefPath
          ? "Launch with Existing Brief"
          : "Quick Launch Agent";

    return v_flex()
      .id("ah-dialog-root")
      .track_focus(this.focus)
      .size_full()
      .min_h(0)
      .bg(t.popover ?? t.surface)
      .text_color(t.foreground)
      .text_size(12.5)
      .on_key_down((e, cx) => {
        if (e.key === "escape") {
          this.closeSelf();
          cx.stop_propagation();
        }
      })
      // Dialog header
      .child(
        h_flex()
          .h(42)
          .px(14)
          .gap(8)
          .flex_none()
          .items_center()
          .border_b(1)
          .border_color(t.border)
          .child(icon(this.mode === "handoff" ? "git-compare" : "terminal", 15).text_color(t.accent ?? t.foreground))
          .child(div().flex_1().min_w(0).truncate().font_semibold().text_size(13.5).child(title))
          .child(
            h_flex()
              .id("ah-dialog-close")
              .size(24)
              .items_center()
              .justify_center()
              .rounded(5)
              .cursor_pointer()
              .text_color(t.dim)
              .hover((s) => s.bg(t.hover).text_color(t.foreground))
              .on_click(() => this.closeSelf())
              .child(icon("x", 13))
          )
      )
      // Scrollable content
      .child(
        v_flex()
          .id("ah-dialog-body")
          .flex_1()
          .min_h(0)
          .p(14)
          .gap(12)
          .overflow_y_scrollbar()
          .mode("hover")
          .track_scroll(this.scroll)
          // Workspace summary
          .child(
            h_flex()
              .px(10)
              .py(7)
              .gap(8)
              .rounded(7)
              .bg(t.surface ?? t.raised)
              .border(1)
              .border_color(t.border)
              .items_center()
              .flex_none()
              .child(icon("folder", 13).text_color(t.dim))
              .child(
                div()
                  .flex_1()
                  .min_w(0)
                  .truncate()
                  .text_size(12)
                  .tooltip(folder ?? "No folder")
                  .child(folder ? shortPath(folder, userHome) : "No local folder")
              )
              .when(Boolean(branch), (el) =>
                el.child(
                  h_flex()
                    .gap(4)
                    .px(6)
                    .py(1)
                    .rounded(4)
                    .bg(t.hover)
                    .items_center()
                    .flex_none()
                    .child(icon("branch", 11).text_color(t.dim))
                    .child(div().text_size(11).text_color(t.muted).child(branch))
                )
              )
          )
          // Reused brief banner (launch mode)
          .when(this.mode === "launch" && Boolean(this.reuseBriefPath), (el) =>
            el.child(
              h_flex()
                .px(10)
                .py(7)
                .gap(7)
                .rounded(7)
                .bg(t.surface ?? t.raised)
                .border(1)
                .border_color(t.border)
                .items_center()
                .flex_none()
                .child(icon("file-text", 13).text_color(t.accent ?? t.muted))
                .child(
                  div()
                    .flex_1()
                    .min_w(0)
                    .truncate()
                    .text_size(11.5)
                    .text_color(t.muted)
                    .tooltip(this.reuseBriefPath)
                    .child(`Brief: ${basenameOf(this.reuseBriefPath)}`)
                )
            )
          )
          // Extracted source summary card (handoff mode)
          .when(this.mode === "handoff", (el) =>
            el.child(
              v_flex()
                .p(10)
                .gap(6)
                .rounded(7)
                .bg(t.surface ?? t.raised)
                .border(1)
                .border_color(t.border)
                .flex_none()
                .child(
                  h_flex()
                    .gap(6)
                    .items_center()
                    .child(div().flex_1().text_size(11).font_semibold().text_color(t.dim).child("EXTRACTED CONTEXT (READ-ONLY)"))
                    .when(this.extractState === "ready", (r) =>
                      r.child(
                        h_flex()
                          .gap(3)
                          .items_center()
                          .text_size(11)
                          .text_color(t.done ?? t.muted)
                          .child(icon("check", 11))
                          .child("Ready")
                      )
                    )
                )
                .when(this.extractState === "loading", (s) =>
                  s.child(
                    h_flex()
                      .gap(8)
                      .py(6)
                      .items_center()
                      .text_size(12)
                      .text_color(t.muted)
                      .child(icon("spinner", 13).spin(900))
                      .child("Reading local session store and git status…")
                  )
                )
                .when(this.extractState === "error", (s) =>
                  s.child(
                    v_flex()
                      .gap(6)
                      .child(
                        div()
                          .text_size(11.5)
                          .text_color(t.blocked ?? t.foreground)
                          .child(`Extraction error: ${this.extractError ?? "unknown error"}`)
                      )
                      .child(
                        h_flex()
                          .id("ah-retry-extract")
                          .w(72)
                          .h(24)
                          .items_center()
                          .justify_center()
                          .rounded(5)
                          .border(1)
                          .border_color(t.border)
                          .cursor_pointer()
                          .text_size(11.5)
                          .hover((st) => st.bg(t.hover))
                          .on_click((_e, cx) => this.loadDialogData(cx))
                          .child("Retry")
                      )
                  )
                )
                .when(this.extractState === "ready" && Boolean(extracted), (s) =>
                  s.child(
                    v_flex()
                      .gap(4)
                      .child(
                        h_flex()
                          .flex_wrap()
                          .gap(8)
                          .text_size(11.5)
                          .text_color(t.foreground)
                          .child(
                            div().child(
                              typeof extracted.totalTurns === "number"
                                ? `${extracted.totalTurns} turns (${extracted.recentTurns.length} recent)`
                                : extracted.tool === "agy"
                                  ? "Summary DB row"
                                  : "Terminal scrollback"
                            )
                          )
                          .when(Boolean(extracted.sourcePath), (sp) =>
                            sp.child(
                              div()
                                .text_color(t.dim)
                                .tooltip(extracted.sourcePath)
                                .child(`· ${basenameOf(extracted.sourcePath)}`)
                            )
                          )
                          .child(
                            div()
                              .text_color(dirtyCount > 0 ? (t.working ?? t.muted) : t.dim)
                              .child(dirtyCount > 0 ? `· ${dirtyCount} dirty files` : "· clean git tree")
                          )
                      )
                      .when(Boolean(this.extractResult?.fallbackReason), (fb) =>
                        fb.child(
                          div()
                            .text_size(11)
                            .text_color(t.working ?? t.muted)
                            .child(`Fallback: ${this.extractResult.fallbackReason}`)
                        )
                      )
                      .when(droppedItems.length > 0, (dr) =>
                        dr.child(
                          div()
                            .text_size(11)
                            .text_color(t.dim)
                            .child(`Dropped: ${droppedItems.join(", ")}`)
                        )
                      )
                  )
                )
            )
          )
          // Target preset selector
          .child(
            v_flex()
              .gap(6)
              .flex_none()
              .child(div().text_size(11).font_semibold().text_color(t.dim).child("TARGET ENGINE"))
              .child(
                h_flex()
                  .flex_wrap()
                  .gap(6)
                  .children(
                    this.presets.map((pItem) =>
                      this.renderPill(t, {
                        id: `ah-preset-${pItem.id}`,
                        label: pItem.label,
                        active: pItem.id === this.selectedPresetId,
                        onClick: (_e, cx) => {
                          this.selectPreset(pItem);
                          cx.notify();
                        },
                      })
                    )
                  )
              )
          )
          // Model & Effort selectors (engine-specific)
          .when(preset.kind === "codex", (el) => {
            const efforts = this.effortsForCurrentCodexModel();
            return el.child(
              v_flex()
                .gap(8)
                .flex_none()
                .child(
                  v_flex()
                    .gap(5)
                    .child(div().text_size(11).font_semibold().text_color(t.dim).child("CODEX MODEL"))
                    .child(
                      h_flex()
                        .flex_wrap()
                        .gap(5)
                        .child(
                          this.renderPill(t, {
                            id: "ah-codex-model-default",
                            label: "Default",
                            active: this.selectedModel === null,
                            onClick: (_e, cx) => {
                              this.selectedModel = null;
                              cx.notify();
                            },
                          })
                        )
                        .children(
                          this.codexModels.slice(0, 8).map((m, idx) =>
                            this.renderPill(t, {
                              id: `ah-codex-model-${idx}`,
                              label: m.id,
                              active: this.selectedModel === m.id,
                              onClick: (_e, cx) => {
                                this.selectedModel = m.id;
                                if (m.efforts.length > 0 && this.selectedEffort && !m.efforts.includes(this.selectedEffort)) {
                                  this.selectedEffort = m.defaultEffort ?? m.efforts[0];
                                }
                                cx.notify();
                              },
                            })
                          )
                        )
                    )
                )
                .child(
                  v_flex()
                    .gap(5)
                    .child(div().text_size(11).font_semibold().text_color(t.dim).child("REASONING EFFORT"))
                    .child(
                      h_flex()
                        .flex_wrap()
                        .gap(5)
                        .children(
                          efforts.map((eff) =>
                            this.renderPill(t, {
                              id: `ah-codex-eff-${eff}`,
                              label: eff,
                              active: this.selectedEffort === eff,
                              onClick: (_e, cx) => {
                                this.selectedEffort = eff;
                                cx.notify();
                              },
                            })
                          )
                        )
                    )
                )
            );
          })
          .when(preset.kind === "claude", (el) =>
            el.child(
              v_flex()
                .gap(5)
                .flex_none()
                .child(div().text_size(11).font_semibold().text_color(t.dim).child("CLAUDE MODEL (OPTIONAL)"))
                .child(
                  h_flex()
                    .flex_wrap()
                    .gap(5)
                    .children(
                      CLAUDE_MODEL_OPTIONS.map((opt) =>
                        this.renderPill(t, {
                          id: `ah-claude-model-${opt.id ?? "default"}`,
                          label: opt.label,
                          active: this.selectedModel === opt.id,
                          onClick: (_e, cx) => {
                            this.selectedModel = opt.id;
                            cx.notify();
                          },
                        })
                      )
                    )
                )
            )
          )
          .when(preset.kind === "agy", (el) =>
            el.child(
              v_flex()
                .gap(5)
                .flex_none()
                .child(div().text_size(11).font_semibold().text_color(t.dim).child("ANTIGRAVITY EFFORT (OPTIONAL)"))
                .child(
                  h_flex()
                    .flex_wrap()
                    .gap(5)
                    .children(
                      AGY_EFFORT_OPTIONS.map((eff) =>
                        this.renderPill(t, {
                          id: `ah-agy-eff-${eff ?? "default"}`,
                          label: eff ?? "Default",
                          active: this.selectedEffort === eff,
                          onClick: (_e, cx) => {
                            this.selectedEffort = eff;
                            cx.notify();
                          },
                        })
                      )
                    )
                )
            )
          )
          // Placement toggle
          .child(
            h_flex()
              .gap(8)
              .items_center()
              .flex_none()
              .child(div().flex_1().text_size(11).font_semibold().text_color(t.dim).child("PLACEMENT"))
              .child(
                this.renderPlaceToggle(t, "ah-dialog-place", this.place, (next) => {
                  this.place = next;
                })
              )
          )
          // Focus / next step textarea (handoff mode)
          .when(this.mode === "handoff" && Boolean(this.noteState), (el) =>
            el.child(
              v_flex()
                .gap(5)
                .flex_none()
                .child(div().text_size(11).font_semibold().text_color(t.dim).child("FOCUS / NEXT STEP (OPTIONAL)"))
                .child(
                  Textarea.new(this.noteState)
                    .h(68)
                    .w_full()
                    .p(6)
                    .rounded(6)
                    .bg(t.input ?? t.background)
                    .border(1)
                    .border_color(t.border)
                    .text_size(12)
                )
            )
          )
          // Toggleable brief preview (handoff mode)
          .when(this.mode === "handoff" && this.extractState === "ready", (el) =>
            el.child(
              v_flex()
                .gap(6)
                .flex_none()
                .child(
                  h_flex()
                    .id("ah-toggle-preview")
                    .gap(5)
                    .items_center()
                    .cursor_pointer()
                    .text_size(11.5)
                    .text_color(t.muted)
                    .hover((s) => s.text_color(t.foreground))
                    .on_click((_e, cx) => {
                      this.showPreview = !this.showPreview;
                      cx.notify();
                    })
                    .child(icon(this.showPreview ? "chevron-down" : "chevron-right", 12))
                    .child(this.showPreview ? "Hide brief preview" : "Preview handoff brief")
                )
                .when(this.showPreview, (pv) =>
                  pv.child(
                    v_flex()
                      .id("ah-brief-preview-box")
                      .max_h(190)
                      .p(8)
                      .rounded(6)
                      .bg(t.background ?? t.canvas)
                      .border(1)
                      .border_color(t.border)
                      .overflow_y_scrollbar()
                      .mode("hover")
                      .track_scroll(this.previewScroll)
                      .child(
                        TextView.markdown("ah-dialog-brief-md", this.buildCurrentBriefMarkdown())
                          .selectable(true)
                          .raw_html(false)
                      )
                  )
                )
            )
          )
          .when(Boolean(this.submitError), (el) =>
            el.child(
              div()
                .p(8)
                .rounded(6)
                .bg(t.surface ?? t.raised)
                .text_size(11.5)
                .text_color(t.blocked ?? t.foreground)
                .child(this.submitError)
            )
          )
      )
      // Dialog footer
      .child(
        h_flex()
          .h(48)
          .px(14)
          .gap(8)
          .flex_none()
          .items_center()
          .justify_end()
          .border_t(1)
          .border_color(t.border)
          .child(
            h_flex()
              .id("ah-dialog-cancel")
              .h(28)
              .px(12)
              .items_center()
              .justify_center()
              .rounded(6)
              .border(1)
              .border_color(t.border)
              .cursor_pointer()
              .text_size(12)
              .text_color(t.muted)
              .hover((s) => s.bg(t.hover).text_color(t.foreground))
              .on_click(() => this.closeSelf())
              .child("Cancel")
          )
          .child(
            h_flex()
              .id("ah-dialog-launch")
              .h(28)
              .px(14)
              .gap(6)
              .items_center()
              .justify_center()
              .rounded(6)
              .text_size(12)
              .font_medium()
              .when(!launchDisabled, (el) =>
                el
                  .bg(t.solid ?? t.accent)
                  .text_color(t.solid_foreground ?? t.accent_foreground)
                  .cursor_pointer()
                  .hover((s) => s.opacity(0.9))
                  .on_click((_e, cx) => this.submitDialog(cx))
              )
              .when(launchDisabled, (el) =>
                el.bg(t.hover).text_color(t.dim).opacity(0.6)
              )
              .when(this.submitting, (el) => el.child(icon("spinner", 12).spin(900)))
              .child(`Launch ${preset.label} (${placeShort})`)
          )
      );
  }

  render() {
    const t = theme();
    if (this.role === "dialog") {
      return this.renderDialog(t);
    }
    return this.renderPanel(t);
  }
}
