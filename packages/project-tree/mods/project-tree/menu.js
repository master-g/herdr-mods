import { resolveNewTabTarget } from "./model.js";

function isMachineReady(machine, liveMachines) {
  if (!machine || !liveMachines) return true;
  return liveMachines.some((m) => (m.name ?? null) === machine && m.layout === "ready");
}

function openHandoffPanelAction() {
  return {
    type: "run-many",
    commands: [
      { command: "layout.select", args: { stack: "panel-body", child: "handoff" } },
      { command: "layout.show", args: { id: "panel" } },
    ],
  };
}

function buildWorktreeMenuItems(wt, { activeSpaceId, liveSpaces, liveMachines }) {
  const items = [];
  const machineReady = isMachineReady(wt.machine ?? null, liveMachines);
  const isRemote = Boolean(wt.machine);

  const tabTarget = resolveNewTabTarget(wt, activeSpaceId, { liveSpaces, liveMachines });
  if (tabTarget.kind === "direct") {
    items.push({
      id: `new-tab:${tabTarget.spaceId}`,
      label: "New tab here",
      sublabel: tabTarget.spaceName ? `in ${tabTarget.spaceName}` : null,
      tooltip: null,
      icon: "plus",
      disabled: false,
      separated: false,
      action: {
        type: "run",
        command: "tab.new",
        args: { space: tabTarget.spaceId, folder: tabTarget.folder },
      },
    });
  } else if (tabTarget.kind === "pick") {
    for (const s of tabTarget.spaces) {
      items.push({
        id: `new-tab:${s.id}`,
        label: `New tab in ${s.name || s.id}`,
        sublabel: s.machine ?? null,
        tooltip: null,
        icon: "plus",
        disabled: false,
        separated: false,
        action: {
          type: "run",
          command: "tab.new",
          args: { space: s.id, folder: tabTarget.folder },
        },
      });
    }
  } else {
    items.push({
      id: "new-tab",
      label: "New tab here",
      sublabel: tabTarget.reason,
      tooltip: tabTarget.reason,
      icon: "plus",
      disabled: true,
      separated: false,
      action: null,
    });
  }

  const localSpaceId =
    !isRemote && tabTarget.kind === "direct"
      ? tabTarget.spaceId
      : !isRemote && tabTarget.kind === "pick"
        ? (tabTarget.spaces[0]?.id ?? null)
        : null;
  const candidateSpaces =
    !isRemote && tabTarget.kind === "direct"
      ? [{ id: tabTarget.spaceId, name: tabTarget.spaceName ?? "", machine: null }]
      : !isRemote && tabTarget.kind === "pick"
        ? tabTarget.spaces
        : [];
  const canLaunchLocal = !isRemote && Boolean(wt.toplevel) && Boolean(localSpaceId);
  const launchDisabledReason = isRemote
    ? `Remote (${wt.machine}) not supported`
    : !wt.toplevel
      ? "No local folder for this worktree"
      : tabTarget.kind === "disabled"
        ? tabTarget.reason
        : null;
  items.push({
    id: "launch-agent",
    label: "Launch agent…",
    sublabel: launchDisabledReason ?? "Claude, Codex, Agy or Shell",
    tooltip: isRemote
      ? `Quick launch only supports local folders (${wt.machine})`
      : launchDisabledReason ?? "Choose an agent preset and open beside or in a new tab",
    icon: "terminal",
    disabled: !canLaunchLocal,
    separated: false,
    action: canLaunchLocal
      ? {
          type: "overlay",
          spec: {
            mod: "agent-handoff",
            kind: "dialog",
            width: 580,
            height: 440,
            props: {
              role: "dialog",
              mode: "launch",
              target: {
                paneId: wt.localPaneId ?? null,
                cwd: wt.toplevel,
                branch: wt.branch ?? null,
                spaceId: localSpaceId,
                candidateSpaces,
                label: wt.wtName ?? wt.repoName ?? null,
                machine: null,
              },
            },
          },
        }
      : null,
  });

  items.push({
    id: "new-worktree",
    label: "New worktree…",
    sublabel: machineReady ? null : `Machine ${wt.machine} is unavailable`,
    tooltip: machineReady ? "Creates a new worktree in its own space" : `Machine ${wt.machine} is unavailable`,
    icon: "git-branch",
    disabled: !machineReady,
    separated: true,
    action: machineReady
      ? {
          type: "overlay",
          spec: {
            mod: "worktree",
            kind: "dialog",
            width: 440,
            height: 260,
            props: {
              action: "new",
              folder: wt.toplevel,
              machine: wt.machine ?? null,
            },
          },
        }
      : null,
  });

  items.push({
    id: "browse-worktrees",
    label: "Browse worktrees…",
    sublabel: machineReady ? "Opens in a space" : `Machine ${wt.machine} is unavailable`,
    tooltip: machineReady
      ? "Opens Herdr's native worktree picker (space-based)"
      : `Machine ${wt.machine} is unavailable`,
    icon: "folder",
    disabled: !machineReady,
    separated: false,
    action: machineReady
      ? {
          type: "overlay",
          spec: {
            mod: "worktree",
            kind: "dialog",
            width: 560,
            height: 480,
            props: {
              action: "open",
              folder: wt.toplevel,
              machine: wt.machine ?? null,
            },
          },
        }
      : null,
  });

  if (wt.linked && !wt.submodule) {
    items.push({
      id: "remove-worktree",
      label: "Remove worktree…",
      sublabel: "Close panes in this worktree first",
      tooltip: "Close panes in this worktree first",
      icon: "x",
      disabled: true,
      separated: true,
      action: null,
    });
  }

  return items;
}

export function buildMenuItems(
  target,
  { activeSpaceId = null, liveSpaces = null, liveMachines = null } = {}
) {
  if (!target) return [];

  if (target.kind === "project") {
    return [
      {
        id: "toggle-collapse",
        label: target.collapsed ? "Expand" : "Collapse",
        icon: target.collapsed ? "chevron-down" : "chevron-right",
        disabled: false,
        separated: false,
        sublabel: null,
        tooltip: null,
        action: { type: "toggle-collapse", key: target.key },
      },
    ];
  }

  if (target.kind === "pane" && target.pane) {
    const pane = target.pane;
    const isRemote = Boolean(pane.machine);
    const hasLocalCwd = !isRemote && Boolean(pane.cwd);
    const canHandoff = hasLocalCwd && Boolean(pane.terminal) && !pane.isModPane;
    const activeLocalSpaceId =
      activeSpaceId && (!liveSpaces || liveSpaces.some((s) => s.id === activeSpaceId && (s.machine ?? null) === null))
        ? activeSpaceId
        : null;
    const paneLocalSpaceId = !isRemote ? (pane.spaceId ?? activeLocalSpaceId ?? null) : null;
    const handoffReason = isRemote
      ? `Remote (${pane.machine}) handoff not supported`
      : !pane.cwd
        ? "No local folder for this pane"
        : !pane.terminal || pane.isModPane
          ? "Only terminal panes can be handed off"
          : null;

    const items = [
      {
        id: "handoff-pane",
        label: "Handoff to…",
        sublabel: handoffReason ?? "Read-only brief to another CLI",
        tooltip: handoffReason ?? "Extract read-only session context and launch another CLI",
        icon: "git-compare",
        disabled: !canHandoff,
        separated: false,
        action: canHandoff
          ? {
              type: "overlay",
              spec: {
                mod: "agent-handoff",
                kind: "dialog",
                width: 580,
                height: 640,
                props: {
                  role: "dialog",
                  mode: "handoff",
                  target: {
                    paneId: pane.paneId,
                    terminal: pane.terminal,
                    cwd: pane.cwd,
                    branch: pane.branch ?? null,
                    program: pane.program ?? null,
                    app: pane.app ?? null,
                    title: pane.title ?? null,
                    label: pane.label ?? null,
                    spaceId: paneLocalSpaceId,
                    machine: null,
                  },
                },
              },
            }
          : null,
      },
      {
        id: "launch-agent-here",
        label: "Launch agent here…",
        sublabel: isRemote ? `Remote (${pane.machine}) not supported` : "Split right or new tab",
        tooltip: isRemote
          ? `Quick launch only supports local folders (${pane.machine})`
          : "Launch Claude, Codex, Antigravity, or Shell in this folder",
        icon: "terminal",
        disabled: !hasLocalCwd,
        separated: false,
        action: hasLocalCwd
          ? {
              type: "overlay",
              spec: {
                mod: "agent-handoff",
                kind: "dialog",
                width: 580,
                height: 440,
                props: {
                  role: "dialog",
                  mode: "launch",
                  target: {
                    paneId: pane.paneId,
                    terminal: pane.terminal,
                    cwd: pane.cwd,
                    branch: pane.branch ?? null,
                    spaceId: paneLocalSpaceId,
                    label: pane.label ?? null,
                    machine: null,
                  },
                },
              },
            }
          : null,
      },
      {
        id: "open-handoff-panel",
        label: "Open Handoff panel",
        sublabel: null,
        tooltip: "Show the Agent Handoff panel on the right",
        icon: "panel-right",
        disabled: false,
        separated: false,
        action: openHandoffPanelAction(),
      },
    ];

    if (target.worktree) {
      const wtItems = buildWorktreeMenuItems(target.worktree, {
        activeSpaceId,
        liveSpaces,
        liveMachines,
      }).filter((it) => it.id !== "launch-agent");
      if (wtItems.length > 0) {
        wtItems[0] = { ...wtItems[0], separated: true };
        items.push(...wtItems);
      }
    }
    return items;
  }

  if (target.kind === "pick-space") {
    const liveSpaceMap = liveSpaces ? new Map(liveSpaces.map((s) => [s.id, s])) : null;
    const validSpaces = (target.spaces ?? []).filter((s) => {
      if (!s || typeof s.id !== "string" || !s.id) return false;
      if (liveSpaceMap) {
        const live = liveSpaceMap.get(s.id);
        if (!live) return false;
        if (!isMachineReady(live.machine ?? null, liveMachines)) return false;
      }
      return true;
    });

    if (validSpaces.length === 0) {
      return [
        {
          id: "new-tab-disabled",
          label: "New tab here",
          icon: "plus",
          disabled: true,
          separated: false,
          sublabel: "Target space is no longer available",
          tooltip: "Target space is no longer available",
          action: null,
        },
      ];
    }

    return validSpaces.map((s) => {
      const live = liveSpaceMap?.get(s.id);
      const name = live?.name ?? s.name ?? s.id;
      const machine = live?.machine ?? s.machine ?? null;
      return {
        id: `new-tab:${s.id}`,
        label: `New tab in ${name}`,
        icon: "plus",
        disabled: false,
        separated: false,
        sublabel: machine,
        tooltip: null,
        action: {
          type: "run",
          command: "tab.new",
          args: { space: s.id, folder: target.folder },
        },
      };
    });
  }

  if (target.kind !== "worktree" || !target.worktree) return [];

  return buildWorktreeMenuItems(target.worktree, {
    activeSpaceId,
    liveSpaces,
    liveMachines,
  });
}

export class ProjectMenu {
  constructor(options, cx, ui) {
    this.options = options ?? {};
    this.ui = ui;
    this.at = 0;
    this.focus = cx.focus_handle();
    this.focus.focus();
    this.scroll = ui.ScrollHandle ? ui.ScrollHandle.new() : null;
  }

  close() {
    this.focus?.release?.();
    this.focus = null;
    this.scroll?.release?.();
    this.scroll = null;
  }

  items() {
    const liveSpaces = this.ui.spaces();
    const liveMachines = this.ui.machines ? this.ui.machines() : null;
    const activeSpaceId = liveSpaces.find((s) => s.active)?.id ?? null;
    return buildMenuItems(this.options.target, { activeSpaceId, liveSpaces, liveMachines });
  }

  execute(item) {
    if (!item || item.disabled || !item.action) return;
    const liveItem = this.items().find((candidate) => candidate.id === item.id);
    if (!liveItem || liveItem.disabled || !liveItem.action) return;
    if (
      item.action.type === "run" &&
      item.action.command === "tab.new" &&
      (liveItem.action.type !== "run" ||
        liveItem.action.command !== "tab.new" ||
        liveItem.action.args?.space !== item.action.args?.space)
    ) {
      return;
    }

    const overlayId = this.ui.props()?.overlay;
    if (overlayId) this.ui.closeOverlay(overlayId);

    if (liveItem.action.type === "run") {
      this.ui.run(liveItem.action.command, liveItem.action.args);
    } else if (liveItem.action.type === "run-many") {
      for (const step of liveItem.action.commands ?? []) {
        this.ui.run(step.command, step.args);
      }
    } else if (liveItem.action.type === "overlay") {
      this.ui.openOverlay(liveItem.action.spec);
    } else if (liveItem.action.type === "toggle-collapse") {
      this.ui.toggleCollapse(liveItem.action.key);
    }
  }

  moveSelection(items, delta) {
    if (!items.length) return;
    for (let step = 1; step <= items.length; step++) {
      const next = (this.at + delta * step + items.length * step) % items.length;
      if (!items[next].disabled) {
        this.at = next;
        this.scroll?.scroll_to_item(this.at);
        return;
      }
    }
  }

  render(t) {
    const { div, h_flex, v_flex, svg } = this.ui;
    const menu = this.items();
    if (this.at >= menu.length || menu[this.at]?.disabled) {
      const firstEnabled = menu.findIndex((item) => !item.disabled);
      this.at = firstEnabled >= 0 ? firstEnabled : 0;
    }

    const headerTitle =
      this.options.target?.kind === "pane"
        ? this.options.target.pane?.label ?? "Pane"
        : this.options.target?.kind === "worktree"
          ? `${this.options.target.worktree.repoName} · ${this.options.target.worktree.wtName}`
          : this.options.target?.kind === "pick-space"
            ? `New tab in ${this.options.target.label ?? "worktree"}`
            : this.options.target?.repoName ?? null;

    const list = v_flex()
      .id("pt-menu-list")
      .flex_1()
      .min_h(0)
      .overflow_y_scrollbar()
      .mode("hover");

    if (this.scroll) list.track_scroll(this.scroll);

    list.children(
      menu.map((item, i) => {
        const row = v_flex()
          .id(`pt-menu-item-${i}`)
          .px(8)
          .py(item.sublabel ? 5 : 0)
          .min_h(30)
          .justify_center()
          .rounded(6)
          .flex_none()
          .when(Boolean(item.tooltip), (el) => el.tooltip(item.tooltip))
          .when(item.disabled, (el) => el.opacity(0.48))
          .when(!item.disabled && i === this.at, (el) => el.bg(t.selected))
          .when(!item.disabled, (el) =>
            el
              .cursor_pointer()
              .hover((s) => s.bg(t.hover))
              .on_click((_e, cx) => {
                this.at = i;
                this.execute(item);
                cx.notify();
              })
          )
          .child(
            h_flex()
              .gap(8)
              .items_center()
              .child(
                svg(`mods/workspace-chrome/${item.icon}.svg`)
                  .size(14)
                  .flex_none()
                  .text_color(item.disabled ? t.dim : t.muted)
              )
              .child(
                div()
                  .flex_1()
                  .min_w(0)
                  .truncate()
                  .text_color(item.disabled ? t.dim : t.foreground)
                  .child(item.label)
              )
          )
          .when(Boolean(item.sublabel), (el) =>
            el.child(
              div()
                .pl(22)
                .text_size(10.5)
                .text_color(t.dim)
                .truncate()
                .child(item.sublabel)
            )
          );

        if (item.separated && i > 0) {
          return v_flex()
            .flex_none()
            .child(div().mx(7).my(4).h(1).bg(t.border))
            .child(row);
        }
        return row;
      })
    );

    return v_flex()
      .id("pt-menu")
      .track_focus(this.focus)
      .size_full()
      .min_h(0)
      .p(5)
      .bg(t.popover)
      .text_size(12.5)
      .on_key_down((e, cx) => {
        if (e.key === "escape") {
          const overlayId = this.ui.props()?.overlay;
          if (overlayId) this.ui.closeOverlay(overlayId);
        } else if (e.key === "down") {
          this.moveSelection(menu, 1);
        } else if (e.key === "up") {
          this.moveSelection(menu, -1);
        } else if (e.key === "enter") {
          this.execute(menu[this.at]);
        } else {
          return;
        }
        cx.stop_propagation();
        cx.notify();
      })
      .when(Boolean(headerTitle), (el) =>
        el.child(
          div()
            .flex_none()
            .px(8)
            .py(4)
            .text_size(11)
            .font_medium()
            .text_color(t.dim)
            .truncate()
            .child(headerTitle)
        )
      )
      .child(list);
  }
}
