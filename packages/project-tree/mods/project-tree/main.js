import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import {
  agents,
  checking,
  closeOverlay,
  exec,
  focused,
  home,
  layout,
  layoutOptions,
  machines,
  openOverlay,
  panes,
  props,
  run,
  setShared,
  shared,
  spaces,
  terminals,
  theme,
  window,
} from "herdr";
import { ProbeManager } from "./probe.js";
import {
  buildProjectModel,
  buildRailItems,
  flattenTreeRows,
  formatDuration,
  resolveNewTabTarget,
} from "./model.js";
import { ProjectMenu, buildMenuItems } from "./menu.js";

const STACK_ID = "sidebar-mode";
const NATIVE_CHILD = "sidebar-lists";
const PROJECT_CHILD = "project-tree";

const SIDEBAR = { id: "sidebar" };
const MARGIN = { id: "sheet-left-margin" };
const DEFAULT_SIDEBAR_WIDTH = 268;
const COLLAPSED_KEY = "projectTree.collapsed";
const HELPER_FOLDS_KEY = "projectTree.helperFolds";
const COUNT_KEY = "projectTree.count";
const RAIL_CELL = 36;

const expanded = (width) => typeof width === "number" && width >= 160;
const railWidth = () => (window()?.platform === "macos" ? 76 : 44);
const sidebarMode = () => (layoutOptions().sidebar_button === "hide" ? "hide" : "rail");
const sidebarWidthKey = (name = shared("layout")) => JSON.stringify(["sidebar.width", name]);
const resizeSidebar = (px) => run("layout.resize", { ...SIDEBAR, px });
const hideSidebar = () => {
  run("layout.hide", SIDEBAR);
  run("layout.show", MARGIN);
};
const showSidebar = () => {
  run("layout.show", SIDEBAR);
  run("layout.hide", MARGIN);
};

function findNode(node, id) {
  if (!node) return null;
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const hit = findNode(child, id);
    if (hit) return hit;
  }
  return null;
}

function rememberWidth(root, sidebar) {
  if (!sidebar || (!sidebar.hidden && expanded(sidebar.size?.px))) return;
  const key = sidebarWidthKey();
  if (expanded(shared(key))) return;
  const source = root?.cloned_from?.name;
  const inherited = [
    sidebar.size?.px,
    source ? shared(sidebarWidthKey(source)) : null,
    shared("sidebar.width"),
  ].find(expanded);
  if (inherited !== undefined) setShared(key, inherited);
}

function toggleSidebar() {
  const root = layout();
  const sidebar = findNode(root, SIDEBAR.id);
  if (!sidebar) return;
  const width = sidebar.size?.px ?? DEFAULT_SIDEBAR_WIDTH;
  if (sidebar.hidden || !expanded(width)) {
    rememberWidth(root, sidebar);
    const remembered = shared(sidebarWidthKey());
    resizeSidebar(expanded(width) ? width : expanded(remembered) ? remembered : DEFAULT_SIDEBAR_WIDTH);
    if (sidebar.hidden) showSidebar();
    return;
  }
  setShared(sidebarWidthKey(), width);
  if (sidebarMode() === "hide") hideSidebar();
  else resizeSidebar(railWidth());
}

function activeStackChild() {
  const stack = findNode(layout(), STACK_ID);
  return stack?.active ?? NATIVE_CHILD;
}

function isProjectsActive() {
  return activeStackChild() === PROJECT_CHILD;
}

function projectsVisible() {
  const root = layout();
  const sidebar = findNode(root, SIDEBAR.id);
  const stack = findNode(root, STACK_ID);
  return Boolean(
    sidebar &&
      !sidebar.hidden &&
      stack &&
      !stack.hidden &&
      stack.active === PROJECT_CHILD &&
      window()?.visible !== false
  );
}

function readCollapsedSet(fallback) {
  const raw = shared(COLLAPSED_KEY);
  if (Array.isArray(raw)) return new Set(raw.filter((x) => typeof x === "string"));
  return fallback;
}

function readHelperFolds(fallback) {
  const raw = shared(HELPER_FOLDS_KEY);
  if (raw && typeof raw === "object" && !Array.isArray(raw)) return raw;
  return fallback;
}

function toggleCollapsedKey(key, localFallback) {
  const next = new Set(readCollapsedSet(localFallback));
  if (next.has(key)) next.delete(key);
  else next.add(key);
  if (checking()) {
    localFallback.clear();
    for (const k of next) localFallback.add(k);
  } else {
    setShared(COLLAPSED_KEY, [...next]);
  }
}

function toggleHelperFoldKey(address, currentFolded, localFallback) {
  const next = { ...readHelperFolds(localFallback), [address]: !currentFolded };
  if (checking()) {
    Object.assign(localFallback, next);
  } else {
    setShared(HELPER_FOLDS_KEY, next);
  }
}

function icon(name, size) {
  return svg(`mods/workspace-chrome/${name}.svg`).size(size).flex_none();
}

function appIcon(program, size, t, isModPane = false) {
  if (program?.icon) {
    return program.tint
      ? svg(program.icon).size(size).flex_none().text_color(t.foreground)
      : image(program.icon).size(size).flex_none();
  }
  return icon(isModPane ? "files" : "terminal", size).text_color(t.dim);
}

function statusMark(t, status, { compactBlocked = false } = {}) {
  if (!status) return null;
  if (status === "blocked") {
    if (compactBlocked) {
      return h_flex()
        .h(16)
        .px(5)
        .flex_none()
        .items_center()
        .justify_center()
        .rounded(4)
        .bg(`${t.blocked}26`)
        .text_color(t.blocked)
        .text_size(10)
        .font_semibold()
        .child("!");
    }
    return h_flex()
      .h(18)
      .px(6)
      .flex_none()
      .items_center()
      .justify_center()
      .rounded(5)
      .bg(`${t.blocked}26`)
      .text_color(t.blocked)
      .text_size(10.5)
      .font_semibold()
      .whitespace_nowrap()
      .child("Needs you");
  }
  const slot = h_flex().w(14).flex_none().items_center().justify_center();
  if (status === "working") {
    return slot.child(icon("spinner", 12).text_color(t.working).spin(900));
  }
  const dot = div().size(7).rounded_full();
  if (status === "done") return slot.child(dot.bg(t.done));
  if (status === "idle") return slot.child(dot.border(1.5).border_color(t.idle ?? t.dim));
  return null;
}

function formatAheadBehind(ahead, behind) {
  const parts = [];
  if (ahead > 0) parts.push(`↑${ahead}`);
  if (behind > 0) parts.push(`↓${behind}`);
  return parts.join(" ");
}

function renderTreeRail(treeGuides, isLast, t) {
  const lineColor = t.input ?? t.border ?? t.hover;
  const cols = [];
  for (const hasContinuation of treeGuides ?? []) {
    const col = div().w(11).h_full().relative().flex_none().mr(5);
    if (hasContinuation) {
      col.child(div().absolute().top(0).bottom(0).left(0).w(1.5).bg(lineColor));
    }
    cols.push(col);
  }
  const elbowCol = div().w(11).h_full().relative().flex_none().mr(5);
  if (!isLast) {
    elbowCol.child(div().absolute().top(7).bottom(0).left(0).w(1.5).bg(lineColor));
  }
  elbowCol.child(
    div()
      .absolute()
      .top(0)
      .left(0)
      .w(11)
      .h(13)
      .border_l(1.5)
      .border_b(1.5)
      .border_color(lineColor)
      .rounded_bl(6)
  );
  cols.push(elbowCol);
  return h_flex().h_full().flex_none().items_center().children(cols);
}

function railDotColor(t, status) {
  if (status === "blocked") return t.blocked;
  if (status === "working") return t.working;
  if (status === "done") return t.done;
  return t.dim;
}

function shortPath(cwd, machine, userHome) {
  if (!cwd) return "";
  if (!machine && userHome) {
    const cleanHome = userHome.replace(/\/+$/, "");
    if (cwd === cleanHome) return "~";
    if (cwd.startsWith(`${cleanHome}/`)) return `~${cwd.slice(cleanHome.length)}`;
  }
  return cwd;
}

function collectProbeTargets(spaceList, paneList) {
  const machineByTab = new Map();
  for (const s of spaceList) {
    const machine = s.machine ?? null;
    for (const tab of s.tabs ?? []) {
      machineByTab.set(tab.id, machine);
    }
  }
  const targets = [];
  for (const p of paneList) {
    if (!p.terminal || !p.cwd) continue;
    if (!machineByTab.has(p.tab)) continue;
    targets.push({ machine: machineByTab.get(p.tab), cwd: p.cwd });
  }
  return targets;
}

function countKnownProjects(targets, entries) {
  const keys = new Set();
  for (const t of targets) {
    const entry = entries.get(JSON.stringify([t.machine ?? null, t.cwd]));
    if (entry?.kind === "git") {
      keys.add(JSON.stringify([t.machine ?? null, entry.commonDir]));
    }
  }
  return keys.size;
}

export default class ProjectTree extends View {
  init(_props, cx) {
    this.role = props()?.role ?? "tree";
    this.disposed = false;
    this.localCollapsed = new Set();
    this.localHelperFolds = {};

    if (this.role === "menu") {
      this.menu = new ProjectMenu(props(), cx, {
        div,
        h_flex,
        v_flex,
        svg,
        ScrollHandle,
        run,
        openOverlay,
        closeOverlay,
        props,
        spaces,
        machines,
        toggleCollapse: (key) => toggleCollapsedKey(key, this.localCollapsed),
      });
      return;
    }

    if (this.role !== "tree") return;

    this.scroll = ScrollHandle.new();
    this.hoveredRow = null;
    this.lastDurBucket = Math.floor(Date.now() / 30000);
    this.revealedId = null;
    this.revealedIdx = -1;
    this.lastNarrow = null;
    this.wasVisible = false;
    this.lastTargetSig = "";
    this.needsNotify = false;
    this.probeManager = new ProbeManager({
      execFn: exec,
      nowFn: () => Date.now(),
      canProbeFn: () => !this.disposed && projectsVisible(),
      onUpdate: () => this.onProbeUpdate(),
    });

    if (checking()) return;

    this.tick(cx);
    this.timer = cx.timer.every(250, (tickCx) => this.tick(tickCx));
  }

  close() {
    this.disposed = true;
    this.timer?.cancel();
    this.timer = null;
    this.probeManager?.dispose();
    this.menu?.close?.();
    this.menu = null;
    this.scroll?.release();
    this.scroll = null;
  }

  publishProjectCount(targets) {
    if (checking() || this.disposed || !this.probeManager) return;
    for (const state of this.probeManager.machines.values()) {
      if (state.inFlight) return;
    }
    const count = countKnownProjects(targets, this.probeManager.entries);
    if (shared(COUNT_KEY) !== count) {
      setShared(COUNT_KEY, count);
    }
  }

  onProbeUpdate() {
    if (this.disposed) return;
    this.needsNotify = true;
    if (projectsVisible()) {
      const targets = collectProbeTargets(spaces(), panes());
      this.publishProjectCount(targets);
    }
  }

  makeTickExec(tickCx) {
    return (cmd, args, opts) =>
      new Promise((resolve, reject) => {
        if (this.disposed) {
          reject(new Error("disposed"));
          return;
        }
        tickCx.spawn(async (spawnCx) => {
          try {
            const res = await exec(cmd, args, opts);
            resolve(res);
          } catch (err) {
            reject(err);
          }
          await Promise.resolve();
          if (!this.disposed && this.needsNotify) {
            this.needsNotify = false;
            spawnCx.notify();
          }
        });
      });
  }

  tick(cx) {
    if (this.disposed || checking() || !this.probeManager) return;
    const visible = projectsVisible();

    if (!visible) {
      if (this.wasVisible) {
        this.wasVisible = false;
        this.lastTargetSig = "";
        this.probeManager.pause();
      }
      return;
    }

    const justActivated = !this.wasVisible;
    this.wasVisible = true;
    if (justActivated) this.probeManager.resume();

    const targets = collectProbeTargets(spaces(), panes());
    const sig = targets.map((t) => `${t.machine ?? ""}\0${t.cwd}`).join("\n");

    this.probeManager.sync(targets, {
      force: justActivated,
      execOverride: this.makeTickExec(cx),
    });

    if (justActivated || sig !== this.lastTargetSig) {
      this.lastTargetSig = sig;
      this.publishProjectCount(targets);
    }
    const durBucket = Math.floor(Date.now() / 30000);
    if (durBucket !== this.lastDurBucket) {
      this.lastDurBucket = durBucket;
      if (agents().some((a) => a.since != null)) {
        this.needsNotify = true;
      }
    }
    if (this.needsNotify) {
      this.needsNotify = false;
      cx.notify();
    }
  }

  openMenu(target) {
    const liveSpaces = spaces();
    const liveMachines = machines();
    const activeSpaceId = liveSpaces.find((s) => s.active)?.id ?? null;
    const items = buildMenuItems(target, { activeSpaceId, liveSpaces, liveMachines });
    if (!items.length) return;
    const extraHeight = items.reduce(
      (acc, item) => acc + (item.sublabel ? 44 : 32) + (item.separated ? 9 : 0),
      38
    );
    openOverlay({
      mod: "project-tree",
      kind: "popup",
      width: 244,
      height: Math.min(340, Math.max(88, extraHeight)),
      props: { role: "menu", target },
    });
  }

  handleAddTab(worktree) {
    const liveSpaces = spaces();
    const liveMachines = machines();
    const activeSpaceId = liveSpaces.find((s) => s.active)?.id ?? null;
    const target = resolveNewTabTarget(worktree, activeSpaceId, { liveSpaces, liveMachines });
    if (target.kind === "direct") {
      run("tab.new", { space: target.spaceId, folder: target.folder });
    } else if (target.kind === "pick") {
      this.openMenu({
        kind: "pick-space",
        label: worktree.wtName,
        folder: target.folder,
        spaces: target.spaces,
      });
    }
  }

  renderSwitcher(t, narrow) {
    const active = isProjectsActive();
    const select = (child) => () => run("layout.select", { stack: STACK_ID, child });

    if (narrow) {
      const next = active ? NATIVE_CHILD : PROJECT_CHILD;
      return h_flex()
        .id("pt-switcher-rail")
        .size_full()
        .items_center()
        .justify_center()
        .child(
          h_flex()
            .id("pt-switch-btn")
            .w(RAIL_CELL)
            .h(22)
            .items_center()
            .justify_center()
            .rounded(6)
            .bg(t.hover)
            .hover((s) => s.bg(t.selected).text_color(t.foreground))
            .text_size(11)
            .font_semibold()
            .text_color(t.foreground)
            .cursor_pointer()
            .tooltip(active ? "Projects view (click for Spaces)" : "Spaces view (click for Projects)")
            .on_click(select(next))
            .child(active ? "P" : "S")
        );
    }

    const spaceCount = spaces().length;
    const rawProjectCount = shared(COUNT_KEY);
    const projectCount = active && typeof rawProjectCount === "number" ? rawProjectCount : null;

    const pill = (id, label, count, child, on) =>
      h_flex()
        .id(id)
        .flex_1()
        .h(20)
        .gap(5)
        .items_center()
        .justify_center()
        .rounded(5)
        .cursor_pointer()
        .text_size(11.5)
        .when(on, (el) => el.bg(t.selected).text_color(t.foreground).font_medium())
        .when(!on, (el) => el.text_color(t.dim).hover((s) => s.text_color(t.foreground)))
        .on_click(select(child))
        .child(label)
        .when(count !== null, (el) =>
          el.child(div().text_size(10.5).text_color(on ? t.muted : t.dim).child(String(count)))
        );

    const root = layout();
    const panelNode = findNode(root, "panel");
    const panelBody = findNode(root, "panel-body");
    const handoffOpen = Boolean(panelNode && !panelNode.hidden && panelBody?.active === "handoff");
    const toggleHandoffPanel = () => {
      if (handoffOpen) {
        run("layout.hide", { id: "panel" });
      } else {
        run("layout.select", { stack: "panel-body", child: "handoff" });
        run("layout.show", { id: "panel" });
      }
    };

    return h_flex()
      .id("pt-switcher")
      .size_full()
      .px(8)
      .gap(6)
      .items_center()
      .child(
        h_flex()
          .flex_1()
          .min_w(0)
          .h(24)
          .p(2)
          .gap(2)
          .rounded(7)
          .bg(t.hover)
          .items_center()
          .child(pill("pt-mode-spaces", "Spaces", spaceCount, NATIVE_CHILD, !active))
          .child(pill("pt-mode-projects", "Projects", projectCount, PROJECT_CHILD, active))
      )
      .child(
        h_flex()
          .id("pt-open-handoff")
          .size(24)
          .flex_none()
          .items_center()
          .justify_center()
          .rounded(6)
          .cursor_pointer()
          .when(handoffOpen, (el) => el.bg(t.selected).text_color(t.foreground))
          .when(!handoffOpen, (el) =>
            el.bg(t.hover).text_color(t.dim).hover((s) => s.bg(t.selected).text_color(t.foreground))
          )
          .tooltip(handoffOpen ? "Hide Agent Handoff panel" : "Open Agent Handoff panel")
          .on_click(toggleHandoffPanel)
          .child(svg("mods/workspace-chrome/git-compare.svg").size(13))
      );
  }

  renderRail(t, model, focusedPaneId) {
    const items = buildRailItems(model, focusedPaneId);
    return v_flex()
      .id("pt-rail")
      .size_full()
      .min_h(0)
      .child(
        v_flex()
          .id("pt-rail-list")
          .flex_1()
          .min_h(0)
          .pt(6)
          .gap(4)
          .overflow_y_scrollbar()
          .mode("hover")
          .children(
            items.map((item) =>
              h_flex()
                .flex_none()
                .justify_center()
                .child(
                  h_flex()
                    .id(item.id)
                    .relative()
                    .w(RAIL_CELL)
                    .h(28)
                    .rounded(6)
                    .items_center()
                    .justify_center()
                    .cursor_pointer()
                    .tooltip(item.tooltip)
                    .when(item.active, (el) => el.bg(t.selected).text_color(t.foreground))
                    .when(!item.active, (el) =>
                      el.text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
                    )
                    .on_click(() => {
                      if (item.jumpPaneId) run("pane.focus", { pane: item.jumpPaneId });
                    })
                    .child(div().text_size(11).font_semibold().child(item.abbr))
                    .child(
                      div()
                        .absolute()
                        .right(3)
                        .top(3)
                        .size(5)
                        .rounded_full()
                        .bg(railDotColor(t, item.status))
                    )
                    .when(item.paneCount > 1, (el) =>
                      el.child(
                        div()
                          .absolute()
                          .right(2)
                          .bottom(1)
                          .text_size(8.5)
                          .text_color(t.dim)
                          .child(String(item.paneCount))
                      )
                    )
                )
            )
          )
      )
      .child(
        h_flex()
          .h(28)
          .flex_none()
          .items_center()
          .justify_center()
          .child(
            div()
              .id("pt-rail-expand")
              .px(8)
              .py(2)
              .rounded(6)
              .cursor_pointer()
              .text_color(t.dim)
              .hover((s) => s.bg(t.hover).text_color(t.foreground))
              .tooltip("Expand sidebar")
              .on_click(toggleSidebar)
              .child("»")
          )
      );
  }

  renderAddButton(t, id, worktree) {
    return h_flex()
      .id(`pt-add-${id}`)
      .size(18)
      .flex_none()
      .items_center()
      .justify_center()
      .rounded(4)
      .cursor_pointer()
      .text_color(t.dim)
      .hover((s) => s.bg(t.selected).text_color(t.foreground))
      .tooltip(`New tab in ${worktree.wtName}`)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_mouse_up("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => {
        cx.stop_propagation();
        this.handleAddTab(worktree);
      })
      .child(icon("plus", 12));
  }

  renderMenuButton(t, id, menuTarget) {
    return h_flex()
      .id(`pt-menu-${id}`)
      .size(18)
      .flex_none()
      .items_center()
      .justify_center()
      .rounded(4)
      .cursor_pointer()
      .text_color(t.dim)
      .hover((s) => s.bg(t.selected).text_color(t.foreground))
      .tooltip("More actions")
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_mouse_up("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => {
        cx.stop_propagation();
        this.openMenu(menuTarget);
      })
      .child(svg("mods/project-tree/icons/ellipsis.svg").size(12).flex_none());
  }

  renderRow(t, row, userHome, nowMs) {
    const hovered = this.hoveredRow === row.id;
    const onMouseMove = (_e, cx) => {
      if (this.hoveredRow !== row.id) {
        this.hoveredRow = row.id;
        cx.notify();
      }
    };
    const onHover = (over, cx) => {
      if (!over && this.hoveredRow === row.id) {
        this.hoveredRow = null;
        cx.notify();
      }
    };

    if (row.kind === "project") {
      const p = row.project;
      const avatar = row.avatar ?? { letter: "?", color: "ansi4" };
      const avatarColor = t[avatar.color] ?? t.ansi4 ?? t.foreground;
      const statusEl = row.collapsed ? statusMark(t, p.status) : null;
      const abText =
        row.collapsedWorktree && row.active && ((row.ahead ?? 0) > 0 || (row.behind ?? 0) > 0)
          ? formatAheadBehind(row.ahead ?? 0, row.behind ?? 0)
          : "";
      return h_flex()
        .id(row.id)
        .h(28)
        .mt(4)
        .px(8)
        .gap(7)
        .flex_none()
        .items_center()
        .rounded(7)
        .cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_mouse_move(onMouseMove)
        .on_hover(onHover)
        .on_click((_e, cx) => {
          toggleCollapsedKey(row.collapseKey, this.localCollapsed);
          cx.notify();
        })
        .on_mouse_down("right", (_e, cx) => {
          cx.stop_propagation();
          this.openMenu(row.menuTarget);
        })
        .child(
          h_flex()
            .size(18)
            .flex_none()
            .items_center()
            .justify_center()
            .rounded(5)
            .bg(`${avatarColor}28`)
            .text_color(avatarColor)
            .text_size(10.5)
            .font_semibold()
            .child(avatar.letter)
        )
        .child(
          div()
            .flex_1()
            .min_w(0)
            .truncate()
            .text_size(12.5)
            .font_medium()
            .text_color(t.foreground)
            .tooltip(p.repoRoot)
            .child(p.repoName)
        )
        .when(Boolean(p.machine), (el) => el.child(icon("server", 11).text_color(t.dim)))
        .when(Boolean(abText), (el) =>
          el.child(
            div()
              .flex_none()
              .text_size(10.5)
              .text_color(t.dim)
              .whitespace_nowrap()
              .child(abText)
          )
        )
        .when(row.collapsedWorktree && Boolean(row.branch) && !hovered, (el) =>
          el.child(
            div()
              .max_w(72)
              .flex_none()
              .px(5)
              .py(1)
              .rounded(4)
              .bg(t.hover)
              .truncate()
              .text_size(10.5)
              .text_color(t.dim)
              .tooltip(row.branch)
              .child(row.branch)
          )
        )
        .when(!row.collapsedWorktree && row.worktreeCount > 1, (el) =>
          el.child(
            div()
              .flex_none()
              .text_size(10.5)
              .text_color(t.dim)
              .whitespace_nowrap()
              .child(`${row.worktreeCount} wt`)
          )
        )
        .when(row.collapsed, (el) => el.child(icon("chevron-right", 11).text_color(t.dim)))
        .when(Boolean(statusEl), (el) => el.child(statusEl))
        .when(hovered && Boolean(row.menuTarget), (el) => el.child(this.renderMenuButton(t, row.id, row.menuTarget)))
        .when(hovered && row.canAddTab, (el) => el.child(this.renderAddButton(t, row.id, row.addWorktree)));
    }

    if (row.kind === "worktree") {
      const wt = row.worktree;
      const wtLabel = wt.linked ? wt.wtName : wt.branch ?? wt.wtName;
      const wtDetail = wt.linked && wt.branch && wt.branch !== wt.wtName ? wt.branch : null;
      const statusEl = row.collapsed ? statusMark(t, wt.status) : null;
      const abText =
        row.active && ((row.ahead ?? 0) > 0 || (row.behind ?? 0) > 0)
          ? formatAheadBehind(row.ahead ?? 0, row.behind ?? 0)
          : "";
      return h_flex()
        .id(row.id)
        .h(26)
        .pl(22)
        .pr(8)
        .gap(5)
        .flex_none()
        .items_center()
        .rounded(6)
        .cursor_pointer()
        .when(row.active, (el) => el.bg(t.raised ?? t.hover))
        .when(!row.active, (el) => el.hover((s) => s.bg(t.hover)))
        .on_mouse_move(onMouseMove)
        .on_hover(onHover)
        .on_click((_e, cx) => {
          toggleCollapsedKey(row.collapseKey, this.localCollapsed);
          cx.notify();
        })
        .on_mouse_down("right", (_e, cx) => {
          cx.stop_propagation();
          this.openMenu(row.menuTarget);
        })
        .child(icon(wt.linked ? "branch" : "folder", 12).text_color(row.active ? t.foreground : t.dim))
        .child(
          div()
            .flex_1()
            .min_w(0)
            .truncate()
            .text_size(12)
            .text_color(row.active ? t.foreground : t.muted)
            .tooltip(wt.branch ? `${wt.toplevel} (${wt.branch})` : wt.toplevel)
            .child(wtLabel)
        )
        .when(Boolean(abText), (el) =>
          el.child(
            div()
              .flex_none()
              .text_size(10.5)
              .text_color(t.dim)
              .whitespace_nowrap()
              .child(abText)
          )
        )
        .when(Boolean(wtDetail) && !hovered, (el) =>
          el.child(
            div()
              .max_w(72)
              .flex_none()
              .truncate()
              .text_size(10.5)
              .text_color(t.dim)
              .tooltip(wtDetail)
              .child(wtDetail)
          )
        )
        .when(row.collapsed, (el) => el.child(icon("chevron-right", 11).text_color(t.dim)))
        .when(Boolean(statusEl), (el) => el.child(statusEl))
        .when(hovered && Boolean(row.menuTarget), (el) => el.child(this.renderMenuButton(t, row.id, row.menuTarget)))
        .when(hovered && row.canAddTab, (el) => el.child(this.renderAddButton(t, row.id, row.addWorktree)));
    }

    if (row.kind === "section") {
      const statusEl = row.collapsed ? statusMark(t, row.status) : null;
      return h_flex()
        .id(row.id)
        .h(26)
        .mt(6)
        .px(8)
        .gap(6)
        .flex_none()
        .items_center()
        .rounded(6)
        .cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => {
          toggleCollapsedKey(row.collapseKey, this.localCollapsed);
          cx.notify();
        })
        .child(icon(row.collapsed ? "chevron-right" : "chevron-down", 11).text_color(t.dim))
        .child(div().text_size(11).font_medium().text_color(t.dim).child(row.label))
        .child(div().flex_1().text_size(10.5).text_color(t.dim).child(String(row.count)))
        .when(Boolean(statusEl), (el) => el.child(statusEl));
    }

    if (row.kind === "helper") {
      const h = row.helper;
      const pl = (row.indent === 2 ? 34 : 26) + 6;
      const statusEl = statusMark(t, h.status);
      const dur = h.status && h.since != null ? formatDuration(h.since, nowMs) : "";
      return h_flex()
        .id(row.id)
        .h(24)
        .pl(pl)
        .pr(8)
        .flex_none()
        .items_center()
        .rounded(6)
        .cursor_pointer()
        .when(row.focused, (el) => el.bg(t.selected))
        .when(!row.focused, (el) => el.hover((s) => s.bg(t.hover)))
        .tooltip(h.label)
        .on_click(() => run("terminal.peek", { terminal: h.address }))
        .child(renderTreeRail(row.treeGuides, row.isLast, t))
        .child(appIcon(h.program, 13, t, false))
        .child(div().w(6).flex_none())
        .child(
          div()
            .flex_1()
            .min_w(0)
            .truncate()
            .text_size(12)
            .text_color(row.focused ? t.foreground : t.muted)
            .child(h.label)
        )
        .when(Boolean(dur), (el) =>
          el.child(
            div()
              .ml(6)
              .flex_none()
              .text_size(10.5)
              .text_color(t.dim)
              .whitespace_nowrap()
              .child(dur)
          )
        )
        .when(Boolean(statusEl), (el) => el.child(div().ml(6).flex_none().child(statusEl)));
    }

    const pane = row.pane;
    const pl = row.indent === 2 ? 34 : 26;
    const statusEl = statusMark(t, pane.status);
    const meta =
      row.kind === "other-pane" && row.folder
        ? row.probeKind === "missing"
          ? "missing"
          : row.probeKind === "unavailable"
            ? "offline"
            : row.probeKind === "pending"
              ? "…"
              : shortPath(row.folder.cwd, row.folder.machine, userHome)
        : pane.isModPane && pane.mod
          ? pane.mod
          : null;
    const dur = pane.status && pane.since != null && !meta ? formatDuration(pane.since, nowMs) : "";

    const tipParts = [
      pane.label,
      pane.spaceName,
      pane.tabName,
      pane.cwd ? shortPath(pane.cwd, pane.machine, userHome) : null,
      pane.machine,
    ].filter(Boolean);

    return h_flex()
      .id(row.id)
      .h(26)
      .pl(pl)
      .pr(8)
      .gap(6)
      .flex_none()
      .items_center()
      .rounded(6)
      .cursor_pointer()
      .when(row.focused, (el) => el.bg(t.selected))
      .when(!row.focused, (el) => el.hover((s) => s.bg(t.hover)))
      .tooltip(tipParts.join(" · "))
      .on_click(() => run("pane.focus", { pane: pane.paneId }))
      .when(Boolean(row.menuTarget), (el) =>
        el.on_mouse_down("right", (_e, cx) => {
          cx.stop_propagation();
          this.openMenu(row.menuTarget);
        })
      )
      .when(pane.isChildPane, (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child("↳")))
      .child(appIcon(pane.program, 14, t, pane.isModPane))
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .text_size(12.5)
          .text_color(row.focused ? t.foreground : pane.status === "idle" ? t.muted : t.foreground)
          .child(pane.label)
      )
      .when(Boolean(meta), (el) =>
        el.child(
          div()
            .max_w(86)
            .flex_none()
            .truncate()
            .text_size(10.5)
            .text_color(t.dim)
            .child(meta)
        )
      )
      .when(row.helpersCount > 0, (el) =>
        el.child(
          h_flex()
            .id(`pt-hfold-${pane.paneId}`)
            .gap(2)
            .flex_none()
            .items_center()
            .text_size(11)
            .text_color(row.helpersFolded ? t[row.helperStatus] ?? t.dim : t.dim)
            .when(!row.helpersForced, (btn) =>
              btn
                .h(18)
                .px(3)
                .rounded(4)
                .cursor_pointer()
                .hover((s) => s.bg(t.hover).text_color(t.foreground))
                .tooltip(row.helpersFolded ? "Show helpers" : "Hide helpers")
                .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
                .on_click((_e, cx) => {
                  cx.stop_propagation();
                  if (pane.terminal) {
                    toggleHelperFoldKey(pane.terminal, row.helpersFolded, this.localHelperFolds);
                    cx.notify();
                  }
                })
            )
            .child(icon(row.helpersFolded ? "chevron-right" : "chevron-down", 10))
            .when(row.helpersFolded, (btn) => btn.child(String(row.helpersCount)))
        )
      )
      .when(Boolean(dur), (el) =>
        el.child(
          div()
            .flex_none()
            .text_size(10.5)
            .text_color(t.dim)
            .whitespace_nowrap()
            .child(dur)
        )
      )
      .when(Boolean(statusEl), (el) => el.child(statusEl));
  }

  renderTree(t, narrow) {
    const sp = spaces();
    const ps = panes();
    const ts = terminals();
    const as = agents();
    const foc = focused();
    const focusedPaneId = foc?.pane ?? ps.find((p) => p.focused)?.pane ?? null;
    const focusedTerminal = foc?.terminal ?? foc?.agent ?? null;

    const model = buildProjectModel({
      spaces: sp,
      panes: ps,
      terminals: ts,
      agents: as,
      probes: this.probeManager?.entries ?? new Map(),
      aheadBehind: this.probeManager?.abEntries ?? new Map(),
    });

    if (narrow) {
      this.lastNarrow = true;
      return this.renderRail(t, model, focusedPaneId);
    }

    const collapsed = readCollapsedSet(this.localCollapsed);
    const helperFolds = readHelperFolds(this.localHelperFolds);
    const helpersDefault = layoutOptions().helpers === "folded" ? "folded" : "show";
    const rows = flattenTreeRows(model, {
      focusedPaneId,
      focusedTerminal,
      collapsed,
      helpersDefault,
      helperFolds,
    });

    const focusedIdx = rows.findIndex((r) => r.focused);
    const focusedId = focusedIdx >= 0 ? rows[focusedIdx].id : null;
    if (
      focusedIdx >= 0 &&
      (focusedId !== this.revealedId || focusedIdx !== this.revealedIdx || this.lastNarrow !== false)
    ) {
      this.revealedId = focusedId;
      this.revealedIdx = focusedIdx;
      this.scroll?.scroll_to_item(focusedIdx);
    }
    this.lastNarrow = false;

    const userHome = home();
    const nowMs = Date.now();

    return v_flex()
      .id("pt-tree-root")
      .size_full()
      .min_h(0)
      .text_size(12.5)
      .when(rows.length === 0, (el) =>
        el.child(
          div()
            .px(14)
            .pt(12)
            .text_size(12)
            .text_color(t.dim)
            .child("Open a terminal to see projects and worktrees here.")
        )
      )
      .when(rows.length > 0, (el) =>
        el.child(
          v_flex()
            .id("pt-tree-list")
            .flex_1()
            .min_h(0)
            .px(4)
            .pb(6)
            .overflow_y_scrollbar()
            .mode("hover")
            .track_scroll(this.scroll)
            .children(rows.map((row) => this.renderRow(t, row, userHome, nowMs)))
        )
      );
  }

  render() {
    const t = theme();
    if (this.role === "menu" && this.menu) {
      return this.menu.render(t);
    }
    const root = layout();
    const sidebar = findNode(root, SIDEBAR.id);
    const width = sidebar?.size?.px ?? DEFAULT_SIDEBAR_WIDTH;
    const narrow = !expanded(width);
    if (this.role === "switcher") {
      return this.renderSwitcher(t, narrow);
    }
    return this.renderTree(t, narrow);
  }
}
