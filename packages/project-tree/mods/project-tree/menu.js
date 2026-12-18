import { resolveNewTabTarget } from "./model.js";

export function buildMenuItems(target, { activeSpaceId = null } = {}) {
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

  if (target.kind === "pick-space") {
    return (target.spaces ?? []).map((s) => ({
      id: `new-tab-${s.id}`,
      label: `New tab in ${s.name || s.id}`,
      icon: "plus",
      disabled: false,
      separated: false,
      sublabel: s.machine ?? null,
      tooltip: null,
      action: {
        type: "run",
        command: "tab.new",
        args: { space: s.id, folder: target.folder },
      },
    }));
  }

  if (target.kind !== "worktree" || !target.worktree) return [];

  const wt = target.worktree;
  const items = [];

  const tabTarget = resolveNewTabTarget(wt, activeSpaceId);
  if (tabTarget.kind === "direct") {
    items.push({
      id: "new-tab",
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
        id: `new-tab-${s.id}`,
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

  items.push({
    id: "new-worktree",
    label: "New worktree…",
    sublabel: null,
    tooltip: null,
    icon: "git-branch",
    disabled: false,
    separated: true,
    action: {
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
    },
  });

  items.push({
    id: "open-worktree",
    label: "Open worktree…",
    sublabel: null,
    tooltip: null,
    icon: "folder",
    disabled: false,
    separated: false,
    action: {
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
    },
  });

  if (wt.linked && !wt.submodule) {
    const paneCount = wt.paneCount ?? wt.panes?.length ?? 0;
    if (paneCount > 0) {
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
    } else {
      items.push({
        id: "remove-worktree",
        label: "Remove worktree…",
        sublabel: null,
        tooltip: null,
        icon: "x",
        disabled: false,
        separated: true,
        action: {
          type: "overlay",
          spec: {
            mod: "worktree",
            kind: "dialog",
            width: 440,
            height: 260,
            props: {
              action: "remove",
              folder: wt.toplevel,
              machine: wt.machine ?? null,
            },
          },
        },
      });
    }
  }

  return items;
}

export class ProjectMenu {
  constructor(options, cx, ui) {
    this.options = options ?? {};
    this.ui = ui;
    this.at = 0;
    this.focus = cx.focus_handle();
    this.focus.focus();
  }

  items() {
    const activeSpaceId = this.ui.spaces().find((s) => s.active)?.id ?? null;
    return buildMenuItems(this.options.target, { activeSpaceId });
  }

  execute(item) {
    if (!item || item.disabled || !item.action) return;
    const overlayId = this.ui.props()?.overlay;
    if (overlayId) this.ui.closeOverlay(overlayId);

    if (item.action.type === "run") {
      this.ui.run(item.action.command, item.action.args);
    } else if (item.action.type === "overlay") {
      this.ui.openOverlay(item.action.spec);
    } else if (item.action.type === "toggle-collapse") {
      this.ui.toggleCollapse(item.action.key);
    }
  }

  moveSelection(items, delta) {
    if (!items.length) return;
    for (let step = 1; step <= items.length; step++) {
      const next = (this.at + delta * step + items.length * step) % items.length;
      if (!items[next].disabled) {
        this.at = next;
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
      this.options.target?.kind === "worktree"
        ? `${this.options.target.worktree.repoName} · ${this.options.target.worktree.wtName}`
        : this.options.target?.kind === "pick-space"
          ? `New tab in ${this.options.target.label ?? "worktree"}`
          : this.options.target?.repoName ?? null;

    return v_flex()
      .id("pt-menu")
      .track_focus(this.focus)
      .w_full()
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
            .px(8)
            .py(4)
            .text_size(11)
            .font_medium()
            .text_color(t.dim)
            .truncate()
            .child(headerTitle)
        )
      )
      .children(
        menu.flatMap((item, i) => {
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
            return [
              v_flex()
                .flex_none()
                .child(div().mx(7).my(4).h(1).bg(t.border))
                .child(row),
            ];
          }
          return [row];
        })
      );
  }
}
