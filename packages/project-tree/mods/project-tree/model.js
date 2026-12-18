import { probeKey } from "./probe.js";

const STATUS_RANK = {
  blocked: 4,
  done: 3,
  working: 2,
  idle: 1,
};

const AVATAR_COLORS = ["ansi2", "ansi4", "ansi5", "ansi3", "ansi6", "ansi1"];

export function projectAvatar(repoName, key) {
  const match = String(repoName ?? "").match(/[\p{L}\p{N}]/u);
  const letter = match ? match[0].toUpperCase() : "?";
  const seed = String(key || repoName || "");
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const color = AVATAR_COLORS[(hash >>> 0) % AVATAR_COLORS.length];
  return { letter, color };
}

export function formatDuration(sinceMs, nowMs = Date.now()) {
  if (sinceMs == null || !Number.isFinite(sinceMs) || !Number.isFinite(nowMs) || nowMs < sinceMs) {
    return "";
  }
  const diff = nowMs - sinceMs;
  if (diff < 60_000) return "<1m";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h`;
  return `${Math.floor(diff / 86_400_000)}d`;
}

export function urgency(status) {
  return STATUS_RANK[status] ?? 0;
}

export function worstStatus(statuses) {
  let best = null;
  let bestRank = 0;
  for (const status of statuses) {
    const r = urgency(status);
    if (r > bestRank) {
      bestRank = r;
      best = status;
    }
  }
  return best;
}

function cleanTitle(s) {
  return (s ?? "")
    .replace(
      /^(?:\[ [!.] \] |[✋⏳]\uFE0F?(?=\s)|(?!(?:\p{Emoji}\uFE0F|[#*]\u20E3))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u,
      ""
    )
    .trim();
}

export function paneLabel(pane, tabInfo) {
  if (pane.name) return pane.name;
  if (pane.terminal === null && pane.mod) {
    return pane.title || pane.mod;
  }
  const program = pane.program?.name ?? null;
  let live = cleanTitle(pane.title);
  if (program && live.toLowerCase().startsWith(`${program.toLowerCase()} · `)) {
    const stripped = live.slice(program.length + 3).trim();
    if (stripped) live = stripped;
  }
  const looksLikePath = /^[~/]|^[A-Za-z]:\\/.test((pane.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const telling =
    Boolean(live) &&
    live !== pane.terminal &&
    live !== program &&
    !looksLikePath &&
    !live.includes("@") &&
    live.toLowerCase() !== (pane.program?.key ?? "");

  if (telling) return live;
  if (tabInfo?.tabNamed && tabInfo.tabName) return tabInfo.tabName;
  if (program) return program;
  if (live) return live;
  if (tabInfo?.tabName && !/^\d+$/.test(tabInfo.tabName)) return tabInfo.tabName;
  return pane.mod || pane.terminal || pane.pane;
}

function getProbe(probes, machine, cwd) {
  const key = probeKey(machine, cwd);
  if (!probes) return { kind: "pending" };
  if (typeof probes.get === "function") return probes.get(key) ?? { kind: "pending" };
  return probes[key] ?? { kind: "pending" };
}

function getMapEntry(map, machine, p) {
  if (!map) return null;
  const key = probeKey(machine, p);
  if (typeof map.get === "function") return map.get(key) ?? null;
  return map[key] ?? null;
}

function normalizeHelperStatus(term, agentByAddress) {
  const agent = agentByAddress.get(term.address);
  if (agent?.status) return agent.status;
  if (term.status === "error") return "blocked";
  if (term.status === "done") return "idle";
  return term.status ?? null;
}

function attachHelpers(panes, terminals, agentByAddress) {
  const paneByTerminal = new Map();
  for (const p of panes) {
    if (p.terminal) paneByTerminal.set(p.terminal, p);
  }

  const childrenByParent = new Map();
  for (const t of terminals) {
    if (!t || t.state !== "live" || !t.address) continue;
    if (!t.parent || paneByTerminal.has(t.address)) continue;
    if (!childrenByParent.has(t.parent)) childrenByParent.set(t.parent, []);
    childrenByParent.get(t.parent).push(t);
  }

  const helpersByPaneTerminal = new Map();

  const walk = (parentAddr, rootPaneTerm, depth, visited, ancestorGuides) => {
    const rawKids = childrenByParent.get(parentAddr) ?? [];
    const kids = [];
    for (const kid of rawKids) {
      if (visited.has(kid.address)) continue;
      visited.add(kid.address);
      kids.push(kid);
    }
    for (let i = 0; i < kids.length; i++) {
      const kid = kids[i];
      const isLast = i === kids.length - 1;
      if (!helpersByPaneTerminal.has(rootPaneTerm)) helpersByPaneTerminal.set(rootPaneTerm, []);
      helpersByPaneTerminal.get(rootPaneTerm).push({
        address: kid.address,
        parent: kid.parent,
        label: kid.name || kid.template || kid.program?.name || kid.address,
        program: kid.program ?? null,
        status: normalizeHelperStatus(kid, agentByAddress),
        since: agentByAddress.get(kid.address)?.since ?? null,
        depth,
        treeGuides: ancestorGuides.slice(),
        isLast,
      });
      ancestorGuides.push(!isLast);
      walk(kid.address, rootPaneTerm, depth + 1, visited, ancestorGuides);
      ancestorGuides.pop();
    }
  };

  for (const termAddr of paneByTerminal.keys()) {
    walk(termAddr, termAddr, 0, new Set([termAddr]), []);
  }

  return { helpersByPaneTerminal };
}

function compareStrings(a, b) {
  return (a ?? "").localeCompare(b ?? "", undefined, { sensitivity: "base" });
}

function compareMachine(a, b) {
  if (a === b) return 0;
  if (a === null) return -1;
  if (b === null) return 1;
  return compareStrings(a, b);
}

export function buildProjectModel({
  spaces = [],
  panes = [],
  terminals = [],
  agents = [],
  probes = new Map(),
  aheadBehind = new Map(),
} = {}) {
  const spaceById = new Map();
  const tabMap = new Map();
  for (const s of spaces) {
    spaceById.set(s.id, s);
    for (const tab of s.tabs ?? []) {
      tabMap.set(tab.id, {
        spaceId: s.id,
        spaceName: s.name ?? "",
        machine: s.machine ?? null,
        tabIndex: tab.index ?? 0,
        tabName: tab.name ?? "",
        tabNamed: Boolean(tab.named),
        spaceActive: Boolean(s.active),
      });
    }
  }

  const agentByPane = new Map();
  const agentByAddress = new Map();
  for (const a of agents) {
    if (a.pane) agentByPane.set(a.pane, a);
    if (a.address) agentByAddress.set(a.address, a);
  }

  const termByAddress = new Map();
  for (const t of terminals) {
    if (t?.address) termByAddress.set(t.address, t);
  }

  const { helpersByPaneTerminal } = attachHelpers(panes, terminals, agentByAddress);

  const paneItems = panes.map((p) => {
    const tabInfo = tabMap.get(p.tab) ?? null;
    const agent = agentByPane.get(p.pane) ?? (p.terminal ? agentByAddress.get(p.terminal) : null) ?? null;
    const term = p.terminal ? termByAddress.get(p.terminal) ?? null : null;
    const isModPane = p.terminal === null && Boolean(p.mod);
    return {
      paneId: p.pane,
      terminal: p.terminal ?? null,
      mod: p.mod ?? null,
      isModPane,
      tabId: p.tab,
      spaceId: tabInfo?.spaceId ?? null,
      spaceName: tabInfo?.spaceName ?? "",
      machine: tabInfo?.machine ?? null,
      tabIndex: tabInfo?.tabIndex ?? 0,
      tabName: tabInfo?.tabName ?? "",
      cwd: isModPane ? null : (p.cwd ?? null),
      branch: isModPane ? null : (p.branch ?? null),
      status: agent?.status ?? p.status ?? null,
      since: agent?.since ?? null,
      pinned: Boolean(agent?.pinned),
      program: p.program ?? agent?.program ?? null,
      app: p.app ?? agent?.app ?? null,
      title: p.title ?? "",
      name: p.name ?? null,
      label: paneLabel(p, tabInfo),
      focused: Boolean(p.focused),
      zoomed: Boolean(p.zoomed),
      parentTerminal: p.terminal ? (term?.parent ?? null) : null,
      isChildPane: Boolean(p.terminal && term?.parent),
      helpers: p.terminal ? (helpersByPaneTerminal.get(p.terminal) ?? []) : [],
    };
  });

  const projectsByKey = new Map();
  const worktreesByKey = new Map();
  const otherFoldersByKey = new Map();
  const otherViews = [];
  const tabWorktrees = new Map();
  const tabHasNonGit = new Set();

  for (const item of paneItems) {
    if (item.isModPane) continue;

    if (!item.cwd) {
      tabHasNonGit.add(item.tabId);
      otherViews.push(item);
      continue;
    }

    const entry = getProbe(probes, item.machine, item.cwd);
    if (entry.kind === "git") {
      const projKey = JSON.stringify([item.machine, entry.commonDir]);
      let project = projectsByKey.get(projKey);
      if (!project) {
        project = {
          key: projKey,
          machine: item.machine,
          commonDir: entry.commonDir,
          repoRoot: entry.repoRoot,
          repoName: entry.repoName,
          submodule: Boolean(entry.submodule),
          worktreesMap: new Map(),
          worktrees: [],
          panes: [],
          collapsedWorktree: false,
          status: null,
        };
        projectsByKey.set(projKey, project);
      }

      const wtKey = JSON.stringify([item.machine, entry.toplevel]);
      let wt = project.worktreesMap.get(wtKey);
      if (!wt) {
        wt = {
          key: wtKey,
          projectKey: projKey,
          machine: item.machine,
          toplevel: entry.toplevel,
          commonDir: entry.commonDir,
          repoRoot: entry.repoRoot,
          repoName: entry.repoName,
          wtName: entry.wtName,
          linked: Boolean(entry.linked),
          submodule: Boolean(entry.submodule),
          branch: null,
          ahead: 0,
          behind: 0,
          _directAb: null,
          panes: [],
          spaces: [],
          status: null,
        };
        project.worktreesMap.set(wtKey, wt);
        worktreesByKey.set(wtKey, wt);
      }

      if (typeof entry.ahead === "number" && typeof entry.behind === "number") {
        const ts = typeof entry.checkedAt === "number" ? entry.checkedAt : null;
        if (!wt._directAb || ts === null || wt._directAb.checkedAt === null || ts >= wt._directAb.checkedAt) {
          wt._directAb = {
            ahead: entry.ahead,
            behind: entry.behind,
            branch: entry.branch ?? null,
            checkedAt: ts,
          };
        }
      }

      wt.panes.push(item);
      if (!tabWorktrees.has(item.tabId)) tabWorktrees.set(item.tabId, new Set());
      tabWorktrees.get(item.tabId).add(wtKey);
    } else {
      tabHasNonGit.add(item.tabId);
      const folderKey = JSON.stringify([item.machine, item.cwd]);
      let folder = otherFoldersByKey.get(folderKey);
      if (!folder) {
        folder = {
          key: folderKey,
          machine: item.machine,
          cwd: item.cwd,
          probeKind: entry.kind,
          error: entry.error ?? null,
          panes: [],
        };
        otherFoldersByKey.set(folderKey, folder);
      }
      folder.panes.push(item);
    }
  }

  for (const item of paneItems) {
    if (!item.isModPane) continue;
    const wtSet = tabWorktrees.get(item.tabId);
    if (!tabHasNonGit.has(item.tabId) && wtSet && wtSet.size === 1) {
      const [wtKey] = wtSet;
      const wt = worktreesByKey.get(wtKey);
      if (wt) {
        wt.panes.push(item);
        continue;
      }
    }
    otherViews.push(item);
  }

  const projects = [];
  let worktreeCount = 0;

  for (const project of projectsByKey.values()) {
    const wts = [...project.worktreesMap.values()];
    for (const wt of wts) {
      const terminalPanes = wt.panes.filter((p) => !p.isModPane);
      const focusedWithBranch = terminalPanes.find((p) => p.focused && p.branch !== null);
      const firstWithBranch = terminalPanes.find((p) => p.branch !== null);
      wt.branch = focusedWithBranch?.branch ?? firstWithBranch?.branch ?? null;

      const ab = getMapEntry(aheadBehind, wt.machine, wt.toplevel) ?? wt._directAb ?? null;
      delete wt._directAb;
      if (
        ab &&
        typeof ab.ahead === "number" &&
        typeof ab.behind === "number" &&
        (!ab.branch || !wt.branch || ab.branch === wt.branch)
      ) {
        wt.ahead = ab.ahead;
        wt.behind = ab.behind;
      } else {
        wt.ahead = 0;
        wt.behind = 0;
      }

      const seenSpaces = new Set();
      wt.spaces = [];
      for (const p of terminalPanes) {
        if (!p.spaceId || seenSpaces.has(p.spaceId)) continue;
        const s = spaceById.get(p.spaceId);
        if (!s) continue;
        seenSpaces.add(p.spaceId);
        wt.spaces.push({
          id: s.id,
          name: s.name ?? "",
          active: Boolean(s.active),
          machine: s.machine ?? null,
        });
      }

      const statuses = [];
      for (const p of wt.panes) {
        if (p.status) statuses.push(p.status);
        for (const h of p.helpers) {
          if (h.status) statuses.push(h.status);
        }
      }
      wt.status = worstStatus(statuses);
    }

    wts.sort((a, b) => {
      if (a.linked !== b.linked) return a.linked ? 1 : -1;
      return compareStrings(a.wtName, b.wtName) || compareStrings(a.toplevel, b.toplevel);
    });

    project.worktrees = wts;
    delete project.worktreesMap;
    project.panes = wts.flatMap((wt) => wt.panes);
    project.collapsedWorktree = wts.length === 1 && !wts[0].linked;
    project.status = worstStatus(wts.map((wt) => wt.status));
    worktreeCount += wts.length;
    projects.push(project);
  }

  projects.sort(
    (a, b) =>
      compareMachine(a.machine, b.machine) ||
      compareStrings(a.repoName, b.repoName) ||
      compareStrings(a.commonDir, b.commonDir)
  );

  const otherFolders = [...otherFoldersByKey.values()].sort(
    (a, b) => compareMachine(a.machine, b.machine) || compareStrings(a.cwd, b.cwd)
  );

  return {
    projects,
    otherFolders,
    otherViews,
    stats: {
      projectCount: projects.length,
      worktreeCount,
      paneCount: paneItems.length,
      spaceCount: spaces.length,
    },
  };
}

export function resolveNewTabTarget(
  worktree,
  activeSpaceId = null,
  { liveSpaces = null, liveMachines = null } = {}
) {
  const liveSpaceMap = liveSpaces ? new Map(liveSpaces.map((s) => [s.id, s])) : null;
  const readyMachines = liveMachines
    ? new Set(liveMachines.filter((m) => m.layout === "ready").map((m) => m.name ?? null))
    : null;
  const targetMachine = worktree?.machine ?? null;

  const candidates = (worktree?.spaces ?? []).filter((s) => {
    if (!s || typeof s.id !== "string" || s.id.length === 0) return false;
    if (liveSpaceMap) {
      const live = liveSpaceMap.get(s.id);
      if (!live) return false;
      if ((live.machine ?? null) !== targetMachine) return false;
    }
    if (readyMachines && targetMachine !== null && !readyMachines.has(targetMachine)) {
      return false;
    }
    return true;
  });

  if (candidates.length === 0) {
    const offline = readyMachines && targetMachine !== null && !readyMachines.has(targetMachine);
    return {
      kind: "disabled",
      reason: offline
        ? `Machine ${targetMachine} is unavailable`
        : "No active space owns a terminal in this worktree",
    };
  }
  const activeHit = activeSpaceId ? candidates.find((s) => s.id === activeSpaceId) : null;
  if (activeHit) {
    return {
      kind: "direct",
      spaceId: activeHit.id,
      spaceName: liveSpaceMap?.get(activeHit.id)?.name ?? activeHit.name ?? "",
      folder: worktree.toplevel,
    };
  }
  if (candidates.length === 1) {
    return {
      kind: "direct",
      spaceId: candidates[0].id,
      spaceName: liveSpaceMap?.get(candidates[0].id)?.name ?? candidates[0].name ?? "",
      folder: worktree.toplevel,
    };
  }
  return {
    kind: "pick",
    spaces: candidates.map((s) => ({
      ...s,
      name: liveSpaceMap?.get(s.id)?.name ?? s.name ?? "",
    })),
    folder: worktree.toplevel,
  };
}

function pickLocalPaneId(worktree) {
  if (!worktree || worktree.machine) return null;
  const panes = Array.isArray(worktree.panes) ? worktree.panes : [];
  const localTerminalPanes = panes.filter(
    (p) => p && !p.isModPane && !(p.machine ?? null) && typeof p.paneId === "string" && p.paneId.length > 0
  );
  const focusedPane = localTerminalPanes.find((p) => p.focused);
  return focusedPane?.paneId ?? localTerminalPanes[0]?.paneId ?? null;
}

export function serializeWorktreeTarget(worktree, collapsed = false) {
  return {
    kind: "worktree",
    key: worktree.key,
    collapsed: Boolean(collapsed),
    worktree: {
      key: worktree.key,
      toplevel: worktree.toplevel,
      machine: worktree.machine ?? null,
      repoName: worktree.repoName,
      wtName: worktree.wtName,
      branch: worktree.branch ?? null,
      linked: Boolean(worktree.linked),
      submodule: Boolean(worktree.submodule),
      paneCount: worktree.panes.length,
      localPaneId: worktree.localPaneId ?? pickLocalPaneId(worktree),
      spaces: worktree.spaces.map((s) => ({
        id: s.id,
        name: s.name ?? "",
        active: Boolean(s.active),
        machine: s.machine ?? null,
      })),
    },
  };
}

export function serializeProjectTarget(project, collapsed = false) {
  return {
    kind: "project",
    key: project.key,
    repoName: project.repoName,
    collapsed: Boolean(collapsed),
  };
}

export function serializePaneTarget(pane, worktree = null) {
  return {
    kind: "pane",
    pane: {
      paneId: pane.paneId,
      terminal: pane.terminal ?? null,
      cwd: pane.cwd ?? null,
      branch: pane.branch ?? null,
      program: pane.program ?? null,
      app: pane.app ?? null,
      title: pane.title ?? null,
      label: pane.label ?? null,
      spaceId: pane.spaceId ?? null,
      spaceName: pane.spaceName ?? null,
      tabName: pane.tabName ?? null,
      machine: pane.machine ?? null,
      isModPane: Boolean(pane.isModPane),
    },
    worktree: worktree ? serializeWorktreeTarget(worktree, false).worktree : null,
  };
}

function worktreeIsActive(wt, focusedPaneId, focusedTerminal) {
  if (!wt || (!focusedPaneId && !focusedTerminal)) return false;
  for (const p of wt.panes) {
    if (focusedPaneId && p.paneId === focusedPaneId) return true;
    if (focusedTerminal && p.terminal === focusedTerminal) return true;
    for (const h of p.helpers) {
      if (focusedTerminal && h.address === focusedTerminal) return true;
    }
  }
  return false;
}

function appendPaneRows(rows, pane, { indent, worktree, project, folder, probeKind, focusedPaneId, focusedTerminal, helpersDefault, helperFolds }) {
  const hasBlocked = pane.helpers.some((h) => h.status === "blocked");
  const hasFocusedHelper = Boolean(focusedTerminal && pane.helpers.some((h) => h.address === focusedTerminal));
  const helpersForced = hasBlocked || hasFocusedHelper;
  const userChoice = pane.terminal ? helperFolds?.[pane.terminal] : undefined;
  const helpersFolded = (userChoice ?? helpersDefault === "folded") && !helpersForced;
  const helperStatus = worstStatus(pane.helpers.map((h) => h.status));
  const paneFocused =
    !hasFocusedHelper &&
    Boolean(
      (focusedPaneId && pane.paneId === focusedPaneId) ||
        (!focusedPaneId && focusedTerminal && pane.terminal === focusedTerminal)
    );

  rows.push({
    id: folder ? `other:${pane.paneId}` : worktree ? `pane:${pane.paneId}` : `view:${pane.paneId}`,
    kind: worktree ? "pane" : "other-pane",
    indent,
    pane,
    worktree: worktree ?? null,
    project: project ?? null,
    folder: folder ?? null,
    probeKind: probeKind ?? null,
    focused: paneFocused,
    canAddTab: false,
    helpersCount: pane.helpers.length,
    helpersFolded,
    helpersForced,
    helperStatus,
    menuTarget: !pane.isModPane ? serializePaneTarget(pane, worktree) : null,
  });

  if (pane.helpers.length > 0 && !helpersFolded) {
    for (const helper of pane.helpers) {
      rows.push({
        id: `helper:${pane.paneId}:${helper.address}`,
        kind: "helper",
        indent,
        helper,
        parentPane: pane,
        treeGuides: helper.treeGuides ?? [],
        isLast: helper.isLast ?? true,
        focused: Boolean(focusedTerminal && helper.address === focusedTerminal),
        canAddTab: false,
        menuTarget: null,
      });
    }
  }
}

function panesNeedReveal(panes, focusedPaneId, focusedTerminal) {
  for (const p of panes) {
    if (focusedPaneId && p.paneId === focusedPaneId) return true;
    if (focusedTerminal && p.terminal === focusedTerminal) return true;
    for (const h of p.helpers) {
      if (h.status === "blocked") return true;
      if (focusedTerminal && h.address === focusedTerminal) return true;
    }
  }
  return false;
}

function statusesOfPanes(panes) {
  const out = [];
  for (const p of panes) {
    if (p.status) out.push(p.status);
    for (const h of p.helpers) {
      if (h.status) out.push(h.status);
    }
  }
  return out;
}

export function flattenTreeRows(
  model,
  {
    focusedPaneId = null,
    focusedTerminal = null,
    collapsed = new Set(),
    helpersDefault = "show",
    helperFolds = {},
  } = {}
) {
  const rows = [];
  const collapsedSet = collapsed instanceof Set ? collapsed : new Set(collapsed ?? []);

  for (const project of model.projects) {
    const projUserCollapsed = collapsedSet.has(project.key);
    const projForcedOpen = projUserCollapsed && panesNeedReveal(project.panes, focusedPaneId, focusedTerminal);
    const projCollapsed = projUserCollapsed && !projForcedOpen;

    if (project.collapsedWorktree) {
      const wt = project.worktrees[0];
      rows.push({
        id: `proj:${project.key}`,
        kind: "project",
        indent: 0,
        collapseKey: project.key,
        project,
        avatar: projectAvatar(project.repoName, project.key),
        worktree: wt,
        collapsedWorktree: true,
        collapsed: projCollapsed,
        active: worktreeIsActive(wt, focusedPaneId, focusedTerminal),
        branch: wt.branch,
        ahead: wt.ahead ?? 0,
        behind: wt.behind ?? 0,
        focused: false,
        canAddTab: wt.spaces.length > 0,
        addWorktree: wt,
        menuTarget: serializeWorktreeTarget(wt, projUserCollapsed),
      });
      if (!projCollapsed) {
        for (const pane of wt.panes) {
          appendPaneRows(rows, pane, {
            indent: 1,
            worktree: wt,
            project,
            folder: null,
            probeKind: null,
            focusedPaneId,
            focusedTerminal,
            helpersDefault,
            helperFolds,
          });
        }
      }
    } else {
      rows.push({
        id: `proj:${project.key}`,
        kind: "project",
        indent: 0,
        collapseKey: project.key,
        project,
        avatar: projectAvatar(project.repoName, project.key),
        worktree: null,
        collapsedWorktree: false,
        collapsed: projCollapsed,
        branch: null,
        worktreeCount: project.worktrees.length,
        focused: false,
        canAddTab: false,
        addWorktree: null,
        menuTarget: serializeProjectTarget(project, projUserCollapsed),
      });
      if (!projCollapsed) {
        for (const wt of project.worktrees) {
          const wtUserCollapsed = collapsedSet.has(wt.key);
          const wtForcedOpen = wtUserCollapsed && panesNeedReveal(wt.panes, focusedPaneId, focusedTerminal);
          const wtCollapsed = wtUserCollapsed && !wtForcedOpen;
          rows.push({
            id: `wt:${wt.key}`,
            kind: "worktree",
            indent: 1,
            collapseKey: wt.key,
            project,
            worktree: wt,
            collapsed: wtCollapsed,
            active: worktreeIsActive(wt, focusedPaneId, focusedTerminal),
            branch: wt.branch,
            ahead: wt.ahead ?? 0,
            behind: wt.behind ?? 0,
            focused: false,
            canAddTab: wt.spaces.length > 0,
            addWorktree: wt,
            menuTarget: serializeWorktreeTarget(wt, wtUserCollapsed),
          });
          if (!wtCollapsed) {
            for (const pane of wt.panes) {
              appendPaneRows(rows, pane, {
                indent: 2,
                worktree: wt,
                project,
                folder: null,
                probeKind: null,
                focusedPaneId,
                focusedTerminal,
                helpersDefault,
                helperFolds,
              });
            }
          }
        }
      }
    }
  }

  if (model.otherFolders.length > 0) {
    const secKey = "__section:other-folders";
    const otherFolderPanes = model.otherFolders.flatMap((f) => f.panes);
    const secUserCollapsed = collapsedSet.has(secKey);
    const secCollapsed = secUserCollapsed && !panesNeedReveal(otherFolderPanes, focusedPaneId, focusedTerminal);
    rows.push({
      id: "sec:other-folders",
      kind: "section",
      indent: 0,
      collapseKey: secKey,
      label: "Other folders",
      count: otherFolderPanes.length,
      status: worstStatus(statusesOfPanes(otherFolderPanes)),
      collapsed: secCollapsed,
      focused: false,
      canAddTab: false,
      menuTarget: null,
    });
    if (!secCollapsed) {
      for (const folder of model.otherFolders) {
        for (const pane of folder.panes) {
          appendPaneRows(rows, pane, {
            indent: 1,
            worktree: null,
            project: null,
            folder,
            probeKind: folder.probeKind,
            focusedPaneId,
            focusedTerminal,
            helpersDefault,
            helperFolds,
          });
        }
      }
    }
  }

  if (model.otherViews.length > 0) {
    const secKey = "__section:other-views";
    const secUserCollapsed = collapsedSet.has(secKey);
    const secCollapsed = secUserCollapsed && !panesNeedReveal(model.otherViews, focusedPaneId, focusedTerminal);
    rows.push({
      id: "sec:other-views",
      kind: "section",
      indent: 0,
      collapseKey: secKey,
      label: "Other views",
      count: model.otherViews.length,
      status: worstStatus(statusesOfPanes(model.otherViews)),
      collapsed: secCollapsed,
      focused: false,
      canAddTab: false,
      menuTarget: null,
    });
    if (!secCollapsed) {
      for (const pane of model.otherViews) {
        appendPaneRows(rows, pane, {
          indent: 1,
          worktree: null,
          project: null,
          folder: null,
          probeKind: null,
          focusedPaneId,
          focusedTerminal,
          helpersDefault,
          helperFolds,
        });
      }
    }
  }

  return rows;
}

function projectAbbr(name) {
  const ascii = (name ?? "").replace(/[^a-zA-Z0-9]/g, "");
  if (ascii.length >= 2) return ascii.slice(0, 2).toUpperCase();
  const chars = [...(name ?? "").trim()];
  if (chars.length === 0) return "??";
  return chars.slice(0, 2).join("").toUpperCase();
}

function paneUrgency(pane) {
  return Math.max(urgency(pane.status), ...pane.helpers.map((h) => urgency(h.status)));
}

function pickJumpPane(panes, focusedPaneId) {
  let blockedPane = null;
  for (const p of panes) {
    if (paneUrgency(p) >= STATUS_RANK.blocked) {
      blockedPane = p;
      break;
    }
  }
  if (blockedPane) return blockedPane.paneId;

  const active = panes.find((p) => p.paneId === focusedPaneId);
  if (active) return active.paneId;
  let best = panes[0] ?? null;
  let bestRank = best ? paneUrgency(best) : -1;
  for (const p of panes) {
    const r = paneUrgency(p);
    if (r > bestRank) {
      bestRank = r;
      best = p;
    }
  }
  return best?.paneId ?? null;
}

export function buildRailItems(model, focusedPaneId = null) {
  const items = [];

  for (const project of model.projects) {
    const active = project.panes.some((p) => p.paneId === focusedPaneId);
    const machineTag = project.machine ? ` (${project.machine})` : "";
    const wtCount = project.worktrees.length;
    const paneCount = project.panes.length;
    items.push({
      id: `rail:${project.key}`,
      kind: "project",
      abbr: projectAbbr(project.repoName),
      status: project.status,
      paneCount,
      active,
      jumpPaneId: pickJumpPane(project.panes, focusedPaneId),
      tooltip: `${project.repoName}${machineTag} · ${wtCount} wt · ${paneCount} ${paneCount === 1 ? "pane" : "panes"}`,
    });
  }

  if (model.otherFolders.length > 0) {
    const panes = model.otherFolders.flatMap((f) => f.panes);
    items.push({
      id: "rail:other-folders",
      kind: "other-folders",
      abbr: "~",
      status: worstStatus(statusesOfPanes(panes)),
      paneCount: panes.length,
      active: panes.some((p) => p.paneId === focusedPaneId),
      jumpPaneId: pickJumpPane(panes, focusedPaneId),
      tooltip: `Other folders (${panes.length})`,
    });
  }

  if (model.otherViews.length > 0) {
    items.push({
      id: "rail:other-views",
      kind: "other-views",
      abbr: "◈",
      status: worstStatus(statusesOfPanes(model.otherViews)),
      paneCount: model.otherViews.length,
      active: model.otherViews.some((p) => p.paneId === focusedPaneId),
      jumpPaneId: pickJumpPane(model.otherViews, focusedPaneId),
      tooltip: `Other views (${model.otherViews.length})`,
    });
  }

  return items;
}
