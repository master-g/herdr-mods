// node --test model.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

import { probeKey } from "./probe.js";
import {
  buildProjectModel,
  buildRailItems,
  flattenTreeRows,
  formatDuration,
  projectAvatar,
  resolveNewTabTarget,
  serializeProjectTarget,
  serializeWorktreeTarget,
} from "./model.js";
import { ProjectMenu, buildMenuItems } from "./menu.js";

function gitProbe(toplevel, commonDir, { repoName, wtName, linked = false, submodule = false } = {}) {
  const repoRoot = commonDir.endsWith("/.git") ? commonDir.slice(0, -5) : commonDir;
  return {
    kind: "git",
    toplevel,
    commonDir,
    repoRoot,
    repoName: repoName ?? repoRoot.split("/").pop(),
    wtName: wtName ?? toplevel.split("/").pop(),
    linked,
    submodule,
  };
}

function makePane(overrides) {
  return {
    pane: "p1",
    terminal: "t1",
    tab: "tab1",
    title: "zsh",
    name: null,
    cwd: "/repos/app",
    branch: "main",
    status: null,
    app: null,
    program: { key: "shell", name: "zsh", icon: null, tint: true, tile: null, color: null, shell: true, agent: false },
    focused: false,
    zoomed: false,
    movable: false,
    program_background: null,
    ...overrides,
  };
}

test("V2 adaptive collapse: single main checkout collapses, linked or multi-worktree expands", () => {
  const spaces = [
    { id: "s1", name: "personal", machine: null, active: true, tabs: [{ id: "tab1", index: 1, name: "1", named: false }] },
  ];
  const panes = [
    makePane({ pane: "p1", terminal: "t1", tab: "tab1", cwd: "/repos/solo", branch: "develop", focused: true }),
    makePane({ pane: "p2", terminal: "t2", tab: "tab1", cwd: "/repos/multi", branch: "main" }),
    makePane({ pane: "p3", terminal: "t3", tab: "tab1", cwd: "/wt/multi-feat", branch: "feat/ui" }),
    makePane({ pane: "p4", terminal: "t4", tab: "tab1", cwd: "/wt/only-linked", branch: "fix/a" }),
  ];
  const probes = new Map([
    [probeKey(null, "/repos/solo"), gitProbe("/repos/solo", "/repos/solo/.git", { linked: false })],
    [probeKey(null, "/repos/multi"), gitProbe("/repos/multi", "/repos/multi/.git", { linked: false })],
    [probeKey(null, "/wt/multi-feat"), gitProbe("/wt/multi-feat", "/repos/multi/.git", { linked: true, wtName: "multi-feat" })],
    [probeKey(null, "/wt/only-linked"), gitProbe("/wt/only-linked", "/repos/only/.git", { linked: true, wtName: "only-linked" })],
  ]);

  const model = buildProjectModel({ spaces, panes, probes });
  const byName = new Map(model.projects.map((p) => [p.repoName, p]));

  assert.equal(byName.get("solo").collapsedWorktree, true);
  assert.equal(byName.get("multi").collapsedWorktree, false);
  assert.equal(byName.get("multi").worktrees[0].linked, false);
  assert.equal(byName.get("multi").worktrees[1].linked, true);
  assert.equal(byName.get("only").collapsedWorktree, false);

  const rows = flattenTreeRows(model, { focusedPaneId: "p1" });
  const soloRow = rows.find((r) => r.kind === "project" && r.project.repoName === "solo");
  assert.equal(soloRow.collapsedWorktree, true);
  assert.equal(soloRow.branch, "develop");
  assert.equal(soloRow.canAddTab, true);
  const soloPaneRow = rows.find((r) => r.kind === "pane" && r.pane.paneId === "p1");
  assert.equal(soloPaneRow.indent, 1);

  const multiRow = rows.find((r) => r.kind === "project" && r.project.repoName === "multi");
  assert.equal(multiRow.collapsedWorktree, false);
  assert.equal(multiRow.canAddTab, false);
  assert.equal(multiRow.menuTarget.kind, "project");
  const multiPaneRow = rows.find((r) => r.kind === "pane" && r.pane.paneId === "p3");
  assert.equal(multiPaneRow.indent, 2);
});

test("live PaneInfo.branch prioritizes focused pane, then first non-null, else null (never hardcoded main)", () => {
  const spaces = [{ id: "s1", name: "personal", machine: null, active: true, tabs: [{ id: "tab1", index: 1, name: "1", named: false }] }];
  const probes = new Map([
    [probeKey(null, "/repos/a"), gitProbe("/repos/a", "/repos/a/.git")],
    [probeKey(null, "/repos/b"), gitProbe("/repos/b", "/repos/b/.git")],
  ]);
  const panes = [
    makePane({ pane: "p1", terminal: "t1", tab: "tab1", cwd: "/repos/a", branch: "old-branch", focused: false }),
    makePane({ pane: "p2", terminal: "t2", tab: "tab1", cwd: "/repos/a", branch: "feature/live", focused: true }),
    makePane({ pane: "p3", terminal: "t3", tab: "tab1", cwd: "/repos/b", branch: null, focused: false }),
  ];

  const model = buildProjectModel({ spaces, panes, probes });
  const repoA = model.projects.find((p) => p.repoName === "a");
  const repoB = model.projects.find((p) => p.repoName === "b");
  assert.equal(repoA.worktrees[0].branch, "feature/live");
  assert.equal(repoB.worktrees[0].branch, null);
});

test("multi-worktree panes inside one tab (t157 + t15c) split accurately by pane cwd", () => {
  const spaces = [{ id: "s1", name: "personal", machine: null, active: true, tabs: [{ id: "tab-shared", index: 1, name: "work", named: true }] }];
  const panes = [
    makePane({ pane: "p157", terminal: "t157", tab: "tab-shared", cwd: "/repos/herdr", branch: "main" }),
    makePane({ pane: "p15c", terminal: "t15c", tab: "tab-shared", cwd: "/wt/herdr-spike", branch: "spike" }),
    makePane({ pane: "pmod", terminal: null, mod: "file-editor", tab: "tab-shared", title: "README.md", cwd: null, branch: null }),
  ];
  const probes = new Map([
    [probeKey(null, "/repos/herdr"), gitProbe("/repos/herdr", "/repos/herdr/.git", { linked: false })],
    [probeKey(null, "/wt/herdr-spike"), gitProbe("/wt/herdr-spike", "/repos/herdr/.git", { linked: true, wtName: "herdr-spike" })],
  ]);

  const model = buildProjectModel({ spaces, panes, probes });
  assert.equal(model.projects.length, 1);
  assert.equal(model.projects[0].worktrees.length, 2);
  assert.deepEqual(
    model.projects[0].worktrees.map((w) => [w.wtName, w.panes.map((p) => p.paneId)]),
    [
      ["herdr", ["p157"]],
      ["herdr-spike", ["p15c"]],
    ]
  );
  // Mod pane in an ambiguous multi-worktree tab goes to otherViews
  assert.deepEqual(model.otherViews.map((p) => p.paneId), ["pmod"]);
});

test("unambiguous mod pane attaches to its tab worktree without exposing worktree menu", () => {
  const spaces = [{ id: "s1", name: "personal", machine: null, active: true, tabs: [{ id: "tab1", index: 1, name: "1", named: false }] }];
  const panes = [
    makePane({ pane: "p1", terminal: "t1", tab: "tab1", cwd: "/repos/app", branch: "main" }),
    makePane({ pane: "p2", terminal: null, mod: "git-diff", tab: "tab1", title: "Changes", cwd: null, branch: null }),
  ];
  const probes = new Map([[probeKey(null, "/repos/app"), gitProbe("/repos/app", "/repos/app/.git")]]);

  const model = buildProjectModel({ spaces, panes, probes });
  assert.equal(model.otherViews.length, 0);
  assert.deepEqual(model.projects[0].worktrees[0].panes.map((p) => [p.paneId, p.isModPane]), [
    ["p1", false],
    ["p2", true],
  ]);

  const rows = flattenTreeRows(model);
  const termRow = rows.find((r) => r.pane?.paneId === "p1");
  const modRow = rows.find((r) => r.pane?.paneId === "p2");
  assert.ok(termRow.menuTarget);
  assert.equal(modRow.menuTarget, null);
});

test("pane-less live helpers attach to parent pane, blocked forces open, pane-backed children appear once, unadopted hc terminals omitted", () => {
  const spaces = [{ id: "s1", name: "personal", machine: null, active: true, tabs: [{ id: "tab1", index: 1, name: "1", named: false }] }];
  const panes = [
    makePane({ pane: "p-root", terminal: "t-root", tab: "tab1", cwd: "/repos/app", branch: "main", status: "working" }),
    makePane({ pane: "p-kid", terminal: "t-kid", tab: "tab1", cwd: "/repos/app", branch: "main", status: "idle" }),
  ];
  const terminals = [
    { address: "t-root", state: "live", parent: null, name: "Lead" },
    { address: "t-kid", state: "live", parent: "t-root", name: "Pane Child" },
    { address: "t-h1", state: "live", parent: "t-root", name: "Worker 1", status: "working" },
    { address: "t-h2", state: "live", parent: "t-h1", name: "Nested Worker", status: "blocked" },
    { address: "t-dead", state: "exited", parent: "t-root", name: "Dead Helper", status: "idle" },
    { address: "t-orphan", state: "live", parent: null, name: "Unadopted BG", status: "working" },
  ];
  const probes = new Map([[probeKey(null, "/repos/app"), gitProbe("/repos/app", "/repos/app/.git")]]);

  const model = buildProjectModel({ spaces, panes, terminals, probes });
  const wtPanes = model.projects[0].worktrees[0].panes;
  assert.equal(wtPanes.length, 2);

  const rootPane = wtPanes.find((p) => p.paneId === "p-root");
  const kidPane = wtPanes.find((p) => p.paneId === "p-kid");
  assert.equal(kidPane.isChildPane, true);
  assert.deepEqual(
    rootPane.helpers.map((h) => [h.address, h.status, h.depth]),
    [
      ["t-h1", "working", 0],
      ["t-h2", "blocked", 1],
    ]
  );

  // Even with helpersDefault="folded", blocked helper forces helpers open
  const rows = flattenTreeRows(model, { helpersDefault: "folded" });
  const helperRows = rows.filter((r) => r.kind === "helper");
  assert.deepEqual(helperRows.map((r) => r.helper.address), ["t-h1", "t-h2"]);
  const rootRow = rows.find((r) => r.pane?.paneId === "p-root");
  assert.equal(rootRow.helpersForced, true);
  assert.equal(rootRow.helpersFolded, false);

  // Without blocked status, helpersDefault="folded" hides helpers
  terminals[3].status = "working";
  const model2 = buildProjectModel({ spaces, panes, terminals, probes });
  const rowsFolded = flattenTreeRows(model2, { helpersDefault: "folded" });
  assert.equal(rowsFolded.filter((r) => r.kind === "helper").length, 0);
  const rowsShown = flattenTreeRows(model2, { helpersDefault: "show" });
  assert.equal(rowsShown.filter((r) => r.kind === "helper").length, 2);
});

test("otherFolders preserves non-git, missing, unavailable, and pending probeKinds", () => {
  const spaces = [{ id: "s1", name: "personal", machine: null, active: true, tabs: [{ id: "tab1", index: 1, name: "1", named: false }] }];
  const panes = [
    makePane({ pane: "p1", terminal: "t1", tab: "tab1", cwd: "/tmp/plain" }),
    makePane({ pane: "p2", terminal: "t2", tab: "tab1", cwd: "/tmp/gone" }),
    makePane({ pane: "p3", terminal: "t3", tab: "tab1", cwd: "/tmp/err" }),
    makePane({ pane: "p4", terminal: "t4", tab: "tab1", cwd: "/tmp/wait" }),
  ];
  const probes = new Map([
    [probeKey(null, "/tmp/plain"), { kind: "non-git" }],
    [probeKey(null, "/tmp/gone"), { kind: "missing" }],
    [probeKey(null, "/tmp/err"), { kind: "unavailable", error: "timeout" }],
    [probeKey(null, "/tmp/wait"), { kind: "pending" }],
  ]);

  const model = buildProjectModel({ spaces, panes, probes });
  assert.equal(model.projects.length, 0);
  assert.deepEqual(
    model.otherFolders.map((f) => [f.cwd, f.probeKind]),
    [
      ["/tmp/err", "unavailable"],
      ["/tmp/gone", "missing"],
      ["/tmp/plain", "non-git"],
      ["/tmp/wait", "pending"],
    ]
  );
});

test("resolveNewTabTarget handles direct, active preference, multi-space pick, and disabled", () => {
  const wtSingle = {
    toplevel: "/repos/app",
    spaces: [{ id: "sp-remote", name: "remote", active: false, machine: "box" }],
  };
  assert.deepEqual(resolveNewTabTarget(wtSingle, "sp-local"), {
    kind: "direct",
    spaceId: "sp-remote",
    spaceName: "remote",
    folder: "/repos/app",
  });

  const wtMulti = {
    toplevel: "/repos/app",
    spaces: [
      { id: "sp-a", name: "Alpha", active: false, machine: null },
      { id: "sp-b", name: "Beta", active: false, machine: null },
    ],
  };
  assert.deepEqual(resolveNewTabTarget(wtMulti, "sp-b"), {
    kind: "direct",
    spaceId: "sp-b",
    spaceName: "Beta",
    folder: "/repos/app",
  });
  assert.deepEqual(resolveNewTabTarget(wtMulti, "sp-other"), {
    kind: "pick",
    spaces: wtMulti.spaces,
    folder: "/repos/app",
  });
  assert.equal(resolveNewTabTarget({ toplevel: "/repos/app", spaces: [] }, "sp-a").kind, "disabled");
});

test("buildRailItems builds project badges plus ~ and ◈ entries", () => {
  const spaces = [{ id: "s1", name: "personal", machine: null, active: true, tabs: [{ id: "t1", index: 1, name: "1", named: false }, { id: "t2", index: 2, name: "2", named: false }] }];
  const panes = [
    makePane({ pane: "p1", terminal: "term1", tab: "t1", cwd: "/repos/herdr-mods", status: "working" }),
    makePane({ pane: "p2", terminal: "term2", tab: "t1", cwd: "/Users/mg", status: "done" }),
    makePane({ pane: "p3", terminal: null, mod: "git-diff", tab: "t2", cwd: null, branch: null }),
  ];
  const probes = new Map([
    [probeKey(null, "/repos/herdr-mods"), gitProbe("/repos/herdr-mods", "/repos/herdr-mods/.git")],
    [probeKey(null, "/Users/mg"), { kind: "non-git" }],
  ]);

  const model = buildProjectModel({ spaces, panes, probes });
  const rail = buildRailItems(model, "p1");
  assert.deepEqual(
    rail.map((r) => [r.kind, r.abbr, r.active, r.status, r.jumpPaneId]),
    [
      ["project", "HE", true, "working", "p1"],
      ["other-folders", "~", false, "done", "p2"],
      ["other-views", "◈", false, null, "p3"],
    ]
  );
});

test("menu.js P0-1 & P0-3 safety: multi-wt project only toggles collapse, Remove worktree disabled when panes exist, zero space.close emitted", () => {
  const projTarget = serializeProjectTarget({ key: "k", repoName: "multi" }, false);
  const projItems = buildMenuItems(projTarget);
  assert.deepEqual(projItems.map((i) => i.id), ["toggle-collapse"]);
  assert.equal(projItems[0].label, "Collapse");

  const wtLinked = serializeWorktreeTarget({
    key: "wt1",
    toplevel: "/wt/feat",
    machine: "box-1",
    repoName: "app",
    wtName: "feat",
    branch: "feat",
    linked: true,
    submodule: false,
    panes: [{ paneId: "p1" }],
    spaces: [
      { id: "sp-a", name: "Alpha", active: false, machine: "box-1" },
      { id: "sp-b", name: "Beta", active: false, machine: "box-1" },
    ],
  });

  const wtItems = buildMenuItems(wtLinked, { activeSpaceId: "sp-local" });
  // Expands Space picker items for multi-space non-active worktree
  assert.deepEqual(
    wtItems.filter((i) => i.id.startsWith("new-tab")).map((i) => [i.label, i.action.command, i.action.args]),
    [
      ["New tab in Alpha", "tab.new", { space: "sp-a", folder: "/wt/feat" }],
      ["New tab in Beta", "tab.new", { space: "sp-b", folder: "/wt/feat" }],
    ]
  );

  // New/Open worktree use exact worktree dialog props with folder + machine (no space!)
  const newWt = wtItems.find((i) => i.id === "new-worktree");
  assert.deepEqual(newWt.action.spec, {
    mod: "worktree",
    kind: "dialog",
    width: 440,
    height: 260,
    props: { action: "new", folder: "/wt/feat", machine: "box-1" },
  });
  const openWt = wtItems.find((i) => i.id === "browse-worktrees");
  assert.deepEqual(openWt.action.spec, {
    mod: "worktree",
    kind: "dialog",
    width: 560,
    height: 480,
    props: { action: "open", folder: "/wt/feat", machine: "box-1" },
  });

  // P0-1: Remove worktree is ALWAYS disabled in v1
  const rmWt = wtItems.find((i) => i.id === "remove-worktree");
  assert.equal(rmWt.disabled, true);
  assert.equal(rmWt.sublabel, "Close panes in this worktree first");
  assert.equal(rmWt.action, null);

  // Submodule does NOT show Remove worktree
  const wtSub = serializeWorktreeTarget({
    key: "wt-sub",
    toplevel: "/repos/app/sub",
    machine: null,
    repoName: "sub",
    wtName: "sub",
    branch: "main",
    linked: false,
    submodule: true,
    panes: [{ paneId: "p1" }],
    spaces: [{ id: "sp-a", name: "Alpha", active: true, machine: null }],
  });
  assert.equal(buildMenuItems(wtSub, { activeSpaceId: "sp-a" }).some((i) => i.id === "remove-worktree"), false);

  // Execute every item via ProjectMenu with valid live spaces/machines and assert ZERO space.close emitted
  const ranCommands = [];
  const openedOverlays = [];
  const closedOverlays = [];
  let focusReleased = false;
  let scrollReleased = false;
  const scrolledTo = [];
  const menu = new ProjectMenu(
    { target: wtLinked },
    { focus_handle: () => ({ focus: () => {}, release: () => { focusReleased = true; } }) },
    {
      ScrollHandle: {
        new: () => ({
          scroll_to_item: (idx) => scrolledTo.push(idx),
          release: () => { scrollReleased = true; },
        }),
      },
      spaces: () => [
        { id: "sp-local", name: "Local", active: true, machine: null },
        { id: "sp-a", name: "Alpha", active: false, machine: "box-1" },
        { id: "sp-b", name: "Beta", active: false, machine: "box-1" },
      ],
      machines: () => [
        { name: null, layout: "ready" },
        { name: "box-1", layout: "ready" },
      ],
      props: () => ({ overlay: "ov-1" }),
      run: (cmd, args) => ranCommands.push({ cmd, args }),
      openOverlay: (spec) => openedOverlays.push(spec),
      closeOverlay: (id) => closedOverlays.push(id),
      toggleCollapse: () => {},
    }
  );
  const liveItems = menu.items();
  menu.moveSelection(liveItems, 1);
  assert.deepEqual(scrolledTo, [1]);
  for (const item of liveItems) {
    menu.execute(item);
  }
  assert.equal(ranCommands.some((c) => c.cmd === "space.close"), false);
  assert.equal(openedOverlays.some((o) => o.props?.space !== undefined), false);
  assert.equal(closedOverlays.length, 4);
  menu.close();
  assert.equal(focusReleased, true);
  assert.equal(scrollReleased, true);
});

test("P1-2 regression: stale Space or offline machine disables menu actions and blocks execution", () => {
  const wtRemote = serializeWorktreeTarget({
    key: "wt-r",
    toplevel: "/srv/app",
    machine: "box-1",
    repoName: "app",
    wtName: "app",
    branch: "main",
    linked: false,
    submodule: false,
    panes: [{ paneId: "p1" }],
    spaces: [{ id: "box-1/s1", name: "Remote", active: false, machine: "box-1" }],
  });

  // Space vanished while remote machine is still ready -> New tab disabled, worktree dialogs remain enabled
  const vanished = buildMenuItems(wtRemote, {
    activeSpaceId: "sp-local",
    liveSpaces: [{ id: "sp-local", name: "Local", active: true, machine: null }],
    liveMachines: [
      { name: null, layout: "ready" },
      { name: "box-1", layout: "ready" },
    ],
  });
  assert.equal(vanished.find((i) => i.id === "new-tab").disabled, true);
  assert.equal(vanished.find((i) => i.id === "new-worktree").disabled, false);

  // Machine offline -> all actions disabled and execute() emits nothing even if handed a stale item snapshot
  const staleItems = buildMenuItems(wtRemote, { activeSpaceId: "sp-local" });
  const ran = [];
  const opened = [];
  const menu = new ProjectMenu(
    { target: wtRemote },
    { focus_handle: () => ({ focus: () => {}, release: () => {} }) },
    {
      spaces: () => [{ id: "sp-local", name: "Local", active: true, machine: null }],
      machines: () => [
        { name: null, layout: "ready" },
        { name: "box-1", layout: "unavailable" },
      ],
      props: () => ({ overlay: "ov-2" }),
      run: (cmd, args) => ran.push({ cmd, args }),
      openOverlay: (spec) => opened.push(spec),
      closeOverlay: () => {},
      toggleCollapse: () => {},
    }
  );
  assert.equal(menu.items().every((i) => i.disabled), true);
  for (const stale of staleItems) menu.execute(stale);
  assert.equal(ran.length, 0);
  assert.equal(opened.length, 0);
});

test("P1-6 & P2 regressions: collapsed ancestor reveals blocked helper and focused pane, tabNamed fallback and program prefix strip work, rail jumps to blocked helper", () => {
  const spaces = [
    { id: "s1", name: "personal", machine: null, active: true, tabs: [{ id: "tab1", index: 1, name: "Named Tab", named: true }] },
  ];
  const panes = [
    makePane({
      pane: "p-shell",
      terminal: "t-shell",
      tab: "tab1",
      title: "~/repos/app",
      cwd: "/repos/app",
      branch: "main",
      status: "idle",
      program: { key: "fish", name: "fish", icon: null, tint: true, shell: true, agent: false },
    }),
    makePane({
      pane: "p-agy",
      terminal: "t-agy",
      tab: "tab1",
      title: "Antigravity CLI · Wayfinder Command Usage",
      cwd: "/repos/app",
      branch: "main",
      status: "working",
      program: { key: "antigravity", name: "Antigravity CLI", icon: null, tint: false, shell: false, agent: true },
    }),
  ];
  const terminals = [
    { address: "t-shell", state: "live", parent: null },
    { address: "t-agy", state: "live", parent: null },
    { address: "t-blocked-h", state: "live", parent: "t-shell", name: "Sub Worker", status: "blocked" },
  ];
  const probes = new Map([[probeKey(null, "/repos/app"), gitProbe("/repos/app", "/repos/app/.git")]]);

  const model = buildProjectModel({ spaces, panes, terminals, probes });
  const proj = model.projects[0];
  const shellPane = proj.panes.find((p) => p.paneId === "p-shell");
  const agyPane = proj.panes.find((p) => p.paneId === "p-agy");

  // P2-4.2: manually named tab used when terminal title is a path
  assert.equal(shellPane.label, "Named Tab");
  // P2-4.4: redundant program prefix stripped from live title
  assert.equal(agyPane.label, "Wayfinder Command Usage");

  // P1-6: collapsed project temporarily opens to reveal blocked helper without mutating collapsed set
  const collapsed = new Set([proj.key]);
  const rowsWithBlocked = flattenTreeRows(model, { focusedPaneId: null, collapsed, helpersDefault: "folded" });
  assert.equal(rowsWithBlocked.some((r) => r.kind === "helper" && r.helper.address === "t-blocked-h"), true);
  assert.equal(collapsed.has(proj.key), true);

  // P2-4.4: rail jumps to pane owning blocked helper even when another pane in same project is focused
  const rail = buildRailItems(model, "p-agy");
  assert.equal(rail[0].jumpPaneId, "p-shell");

  // Once unblocked, collapsed project stays collapsed unless focused pane is inside
  terminals[2].status = "working";
  const modelUnblocked = buildProjectModel({ spaces, panes, terminals, probes });
  const rowsCollapsed = flattenTreeRows(modelUnblocked, { focusedPaneId: "other-pane", collapsed });
  assert.equal(rowsCollapsed.length, 1);
  assert.equal(rowsCollapsed[0].collapsed, true);

  const rowsFocused = flattenTreeRows(modelUnblocked, { focusedPaneId: "p-agy", collapsed });
  assert.equal(rowsFocused.some((r) => r.kind === "pane" && r.pane.paneId === "p-agy"), true);
});

test("pane and worktree menus expose Agent Handoff and Quick Launch entries safely", () => {
  const localPaneTarget = {
    kind: "pane",
    pane: {
      paneId: "p1",
      terminal: "t1",
      cwd: "/repos/app",
      branch: "main",
      program: { name: "Claude Code" },
      label: "Claude Code",
      spaceId: "sp1",
      machine: null,
      isModPane: false,
    },
    worktree: {
      key: "local::/repos/app",
      repoName: "app",
      wtName: "main",
      toplevel: "/repos/app",
      branch: "main",
      machine: null,
      linked: false,
      submodule: false,
      spaces: [{ id: "sp1", name: "personal", machine: null }],
    },
  };

  const liveSpaces = [{ id: "sp1", name: "personal", machine: null, active: true }];
  const items = buildMenuItems(localPaneTarget, { activeSpaceId: "sp1", liveSpaces });

  const handoff = items.find((i) => i.id === "handoff-pane");
  assert.ok(handoff);
  assert.equal(handoff.disabled, false);
  assert.equal(handoff.action.type, "overlay");
  assert.equal(handoff.action.spec.mod, "agent-handoff");
  assert.equal(handoff.action.spec.props.mode, "handoff");
  assert.equal(handoff.action.spec.props.target.paneId, "p1");

  const launch = items.find((i) => i.id === "launch-agent-here");
  assert.ok(launch);
  assert.equal(launch.disabled, false);
  assert.equal(launch.action.spec.props.mode, "launch");

  const openPanel = items.find((i) => i.id === "open-handoff-panel");
  assert.ok(openPanel);
  assert.equal(openPanel.action.type, "run-many");
  assert.equal(openPanel.action.commands[0].args.child, "handoff");

  // Remote panes disable local-only handoff and launch cleanly
  const remotePaneTarget = {
    kind: "pane",
    pane: { ...localPaneTarget.pane, machine: "devbox" },
    worktree: null,
  };
  const remoteItems = buildMenuItems(remotePaneTarget, { activeSpaceId: "sp1", liveSpaces });
  assert.equal(remoteItems.find((i) => i.id === "handoff-pane").disabled, true);
  assert.equal(remoteItems.find((i) => i.id === "launch-agent-here").disabled, true);
});

test("projectAvatar is deterministic, extracts first alphanumeric/unicode char, and falls back to ?", () => {
  const palette = new Set(["ansi2", "ansi4", "ansi5", "ansi3", "ansi6", "ansi1"]);
  const a1 = projectAvatar("herdr-mods", '["null","/repos/herdr-mods/.git"]');
  const a2 = projectAvatar("herdr-mods", '["null","/repos/herdr-mods/.git"]');
  assert.deepEqual(a1, a2);
  assert.equal(a1.letter, "H");
  assert.equal(palette.has(a1.color), true);

  assert.equal(projectAvatar(".dotfiles", "k1").letter, "D");
  assert.equal(projectAvatar("项目-demo", "k2").letter, "项");
  assert.equal(projectAvatar("---", "k3").letter, "?");
  assert.equal(projectAvatar("", "k4").letter, "?");
  assert.equal(projectAvatar(null, null).letter, "?");
});

test("formatDuration formats null, invalid, future, <1m, minutes, hours, and days", () => {
  const now = 1_700_000_000_000;
  assert.equal(formatDuration(null, now), "");
  assert.equal(formatDuration(undefined, now), "");
  assert.equal(formatDuration(Number.NaN, now), "");
  assert.equal(formatDuration(now + 5000, now), "");
  assert.equal(formatDuration(now, now), "<1m");
  assert.equal(formatDuration(now - 59_999, now), "<1m");
  assert.equal(formatDuration(now - 60_000, now), "1m");
  assert.equal(formatDuration(now - 59 * 60_000, now), "59m");
  assert.equal(formatDuration(now - 3_600_000, now), "1h");
  assert.equal(formatDuration(now - 23 * 3_600_000, now), "23h");
  assert.equal(formatDuration(now - 86_400_000, now), "1d");
  assert.equal(formatDuration(now - 5 * 86_400_000, now), "5d");
});

test("active worktree, ahead/behind, avatar, and agent since propagate to rows and helpers", () => {
  const spaces = [
    { id: "s1", name: "personal", machine: null, active: true, tabs: [{ id: "tab1", index: 1, name: "1", named: false }] },
  ];
  const panes = [
    makePane({ pane: "p-solo-1", terminal: "t-solo-1", tab: "tab1", cwd: "/repos/solo", branch: "main" }),
    makePane({ pane: "p-solo-2", terminal: "t-solo-2", tab: "tab1", cwd: "/repos/solo/sub", branch: "main" }),
    makePane({ pane: "p-m1", terminal: "t-m1", tab: "tab1", cwd: "/repos/multi", branch: "main" }),
    makePane({ pane: "p-m2", terminal: "t-m2", tab: "tab1", cwd: "/wt/multi-feat", branch: "feat/ui" }),
  ];
  const terminals = [
    { address: "t-m2", state: "live", parent: null, name: "Lead" },
    { address: "t-m2-h1", state: "live", parent: "t-m2", name: "Subagent", status: "working" },
  ];
  const agents = [
    { address: "t-solo-1", pane: "p-solo-1", status: "working", since: 1_700_000_000_000 },
    { address: "t-m2-h1", pane: null, status: "blocked", since: 1_700_000_120_000 },
  ];
  const probes = new Map([
    [probeKey(null, "/repos/solo"), { ...gitProbe("/repos/solo", "/repos/solo/.git"), ahead: 1, behind: 0 }],
    [probeKey(null, "/repos/solo/sub"), { ...gitProbe("/repos/solo", "/repos/solo/.git"), ahead: 3, behind: 2 }],
    [probeKey(null, "/repos/multi"), { ...gitProbe("/repos/multi", "/repos/multi/.git"), ahead: 0, behind: 4 }],
    [probeKey(null, "/wt/multi-feat"), { ...gitProbe("/wt/multi-feat", "/repos/multi/.git", { linked: true, wtName: "multi-feat" }), ahead: 2, behind: 1 }],
  ]);

  const model = buildProjectModel({ spaces, panes, terminals, agents, probes });
  const soloProj = model.projects.find((p) => p.repoName === "solo");
  assert.equal(soloProj.worktrees[0].ahead, 3);
  assert.equal(soloProj.worktrees[0].behind, 2);
  assert.equal(soloProj.panes.find((p) => p.paneId === "p-solo-1").since, 1_700_000_000_000);
  assert.equal(soloProj.panes.find((p) => p.paneId === "p-solo-2").since, null);

  const multiProj = model.projects.find((p) => p.repoName === "multi");
  const featWt = multiProj.worktrees.find((w) => w.wtName === "multi-feat");
  assert.equal(featWt.panes[0].helpers[0].since, 1_700_000_120_000);

  // Focusing a pane inside collapsedWorktree project marks that project row active
  const rowsFocusSolo = flattenTreeRows(model, { focusedPaneId: "p-solo-1" });
  const soloRow = rowsFocusSolo.find((r) => r.kind === "project" && r.project.repoName === "solo");
  assert.equal(soloRow.active, true);
  assert.equal(soloRow.ahead, 3);
  assert.equal(soloRow.behind, 2);
  assert.equal(soloRow.avatar.letter, "S");
  const multiWtRows1 = rowsFocusSolo.filter((r) => r.kind === "worktree");
  assert.equal(multiWtRows1.every((r) => r.active === false), true);

  // Focusing a helper terminal inside a linked worktree marks that worktree active
  const rowsFocusHelper = flattenTreeRows(model, { focusedPaneId: null, focusedTerminal: "t-m2-h1" });
  const featRow = rowsFocusHelper.find((r) => r.kind === "worktree" && r.worktree.wtName === "multi-feat");
  const mainRow = rowsFocusHelper.find((r) => r.kind === "worktree" && r.worktree.wtName === "multi");
  assert.equal(featRow.active, true);
  assert.equal(featRow.ahead, 2);
  assert.equal(featRow.behind, 1);
  assert.equal(mainRow.active, false);
  assert.equal(mainRow.ahead, 0);
  assert.equal(mainRow.behind, 4);
});

test("helper rows carry exact treeGuides and isLast for multi-sibling and nested multi-depth trees", () => {
  const spaces = [
    { id: "s1", name: "personal", machine: null, active: true, tabs: [{ id: "tab1", index: 1, name: "1", named: false }] },
  ];
  const panes = [makePane({ pane: "p-root", terminal: "t-root", tab: "tab1", cwd: "/repos/app" })];
  const terminals = [
    { address: "t-root", state: "live", parent: null, name: "Lead" },
    { address: "h1", state: "live", parent: "t-root", name: "H1", status: "working" },
    { address: "h1a", state: "live", parent: "h1", name: "H1a", status: "working" },
    { address: "h1a_i", state: "live", parent: "h1a", name: "H1a-i", status: "idle" },
    { address: "h1b", state: "live", parent: "h1", name: "H1b", status: "done" },
    { address: "h2", state: "live", parent: "t-root", name: "H2", status: "working" },
    { address: "h2a", state: "live", parent: "h2", name: "H2a", status: "working" },
  ];
  const probes = new Map([[probeKey(null, "/repos/app"), gitProbe("/repos/app", "/repos/app/.git")]]);

  const model = buildProjectModel({ spaces, panes, terminals, probes });
  const helperRows = flattenTreeRows(model).filter((r) => r.kind === "helper");

  assert.deepEqual(
    helperRows.map((r) => ({
      addr: r.helper.address,
      depth: r.helper.depth,
      treeGuides: r.treeGuides,
      isLast: r.isLast,
    })),
    [
      { addr: "h1", depth: 0, treeGuides: [], isLast: false },
      { addr: "h1a", depth: 1, treeGuides: [true], isLast: false },
      { addr: "h1a_i", depth: 2, treeGuides: [true, true], isLast: true },
      { addr: "h1b", depth: 1, treeGuides: [true], isLast: true },
      { addr: "h2", depth: 0, treeGuides: [], isLast: true },
      { addr: "h2a", depth: 1, treeGuides: [false], isLast: true },
    ]
  );
});
