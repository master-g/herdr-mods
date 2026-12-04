// Changed in herdr-mods (github.com/master-g/herdr-mods) from herdr-powertools a611f0b: see NOTICE.
// The glance of the limits: the sidebar widget (props `{ role: "side" }`). A click on it opens
// the dialog.
//
// They never run a collection. Every TICK, while Herdr is the active app, they run the collector's
// limits step for Claude (`collect.mjs --limits`: the statusline's cache file, a few hundred
// bytes, and limits.json, so the widget believes what the dialog does, a reset of the limit
// too); without node, they read the cache file and its age themselves. Every CODEX_EVERY, one
// small `sh` (CODEX_READ) prints the last rate_limits lines of the newest Codex session file, and
// without one the dialog's snapshot stands in. Every dashboard collection publishes its limits
// to the widget. Its refresh button reads both agents immediately using the same light poll.
// Every MOSHI_EVERY, and on that button, `collect.mjs --moshi` asks Moshi for every agent's limits in
// the background (a few seconds); the limits step then reads what it kept with Claude's.
//
// Each agent has a row for its most urgent window. Hovering previews its forecast in the shared
// footer. The rail keeps both icons and percentages, with the full reading on hover.

import { div, image, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { readTextFile, writeTextFile, exec, home, appHome, theme, settings, layout, run, checking, agents, shared, setShared, notify, window as app } from "herdr";
import { fromCache, codexLast, codexPick, sampledCodexWeek, widgetRows, widgetForecast, levelColor, agentName } from "./limits.js";
import { WEEK_MS } from "./pace.js";

const CACHE = () => `${home()}/.claude/statusline/.usage-cache.json`;
const COLLECT = () => `${appHome()}/mods/agent-usage/collect.mjs`;
// The limits step waits for the state folder's lock while a collection holds it (up to 15 s).
const LIMITS_TIMEOUT = 20_000;
const SNAPSHOT = () => `${home()}/.local/state/herdr-usage/view.json`;
const CODEX_SESSIONS = () => `${home()}/.codex/sessions`;
const DASHBOARD_LIMITS = "agent-usage.limits";
const TICK = 60_000;
const CODEX_EVERY = 5 * 60_000;
const MOSHI_EVERY = 5 * 60_000;
const MOSHI_TIMEOUT = 40_000;
// The newest Codex session file of the last two day folders (<year>/<month>/<day>), and the last
// lines of its tail with a reading (codexLast picks the newest that is no copy). The folder is the
// script's argument, never part of its text.
const CODEX_READ = `cd "$1" 2>/dev/null || exit 0
set --
for d in $(ls -d [0-9]*/[0-9]*/[0-9]* 2>/dev/null | sort | tail -n 2); do
  for f in "$d"/*.jsonl; do [ -f "$f" ] && set -- "$@" "$f"; done
done
[ $# -gt 0 ] || exit 0
f=$(ls -1t "$@" | head -n 1)
tail -c 524288 "$f" | grep '"rate_limits":{' | tail -n 8`;
const MONO = () => settings()?.font_family ?? "JetBrains Mono";
// The agents' own icons, in full color, from the app's home.
// Herdr's own icons (<app>/icons). A one-color one (currentColor) is drawn in the text's color.
export const ICON = { claude: "icons/claude.svg", codex: "icons/codex.svg", antigravity: "icons/antigravity.svg", kimi: "icons/kimi.svg" };
const MONO_ICON = { grok: "icons/grok.svg", gemini: "icons/gemini.svg" };
// A pool with an icon of its own (Antigravity's Gemini) shows it; others (Claude+GPT, Fable) their agent's.
export const poolIcon = (agent, pool) => { const k = (pool ?? "").toLowerCase(); return MONO_ICON[k] || ICON[k] ? k : agent; };
// An agent with no icon gets its initial.
export const agentIcon = (agent, size) => MONO_ICON[agent] ? svg(MONO_ICON[agent]).size(size).flex_none().text_color(theme().foreground)
  : ICON[agent] ? image(ICON[agent]).w(size).h(size).flex_none()
  : div().size(size).flex_none().flex().items_center().justify_center().rounded(size / 4).bg(theme().hover)
    .text_size(Math.round(size * 0.75)).font_semibold().text_color(theme().muted).child(agentName(agent).slice(0, 1).toUpperCase());

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) { const f = find(child, id); if (f) return f; }
  return null;
}
// The sidebar's rail goes by its width, as in spaces-sidebar.
const sidebarWidth = () => find(layout(), "sidebar")?.size?.px ?? Infinity;

function snapshotCodex(s) {
  const w = s?.weeks?.codex;
  const lx = s?.codex;
  const sh = [lx?.primary, lx?.secondary].find((x) => x && x.pct != null && x.resets && x.windowMinutes && x.windowMinutes < 1440);
  return {
    at: lx?.at ?? null,
    week: w && !w.none ? { pct: w.pct, resets: w.end, windowMs: WEEK_MS, samples: w.samples ?? [], at: w.at } : null,
    short: sh ? { pct: sh.pct, resets: sh.resets, windowMs: sh.windowMinutes * 60_000 } : null,
  };
}

// The agents whose limits aren't shown or weighed: `hidden.json` in this mod's folder (in archdotfiles, so in
// git). An entry is an agent ("kimi") or one of its pools ("antigravity:Claude+GPT"). A right click on a widget
// row hides its agent, on a dialog ruler its pool or agent; the dialog's Hidden line shows it again.
// Kept in shared state too, so the widget and the dialog agree.
const HIDDEN = () => `${appHome()}/mods/agent-usage/hidden.json`;
const HIDDEN_KEY = "agent-usage.hidden";
export const hidden = () => { const v = shared(HIDDEN_KEY); return Array.isArray(v) ? v : []; };
export const hiddenPool = (entry) => { const i = entry.indexOf(":"); return i < 0 ? [entry, null] : [entry.slice(0, i), entry.slice(i + 1)]; };
export const hiddenName = (entry) => { const [a, p] = hiddenPool(entry); return p ? `${agentName(a)} ${p}` : agentName(a); };
// Moshi's agents less the hidden ones and their hidden pools.
export const shownOthers = (others, h = hidden()) => (Array.isArray(others) ? others : []).filter((o) => !h.includes(o.agent))
  .map((o) => ({ ...o, windows: (o.windows ?? []).filter((w) => !w.name || !h.includes(`${o.agent}:${w.name}`)) }))
  .filter((o) => o.windows.length);
export async function loadHidden() {
  let list = [];
  try { const v = JSON.parse(await readTextFile(HIDDEN()) ?? "[]"); if (Array.isArray(v)) list = v.filter((x) => typeof x === "string"); } catch {}
  setShared(HIDDEN_KEY, list);
}
export function setHidden(agent, hide) {
  const list = hidden().filter((a) => a !== agent);
  if (hide) list.push(agent);
  list.sort();
  setShared(HIDDEN_KEY, list);
  const text = `${JSON.stringify(list)}\n`;
  readTextFile(HIDDEN()).catch(() => null).then((now) => writeTextFile(HIDDEN(), text, now ?? null))
    .catch((e) => notify({ title: "Agent usage", body: `hidden.json not written: ${e?.message ?? e}`, level: "error" }));
  if (hide) notify({ title: "Agent usage", body: `${hiddenName(agent)} hidden. The usage dialog's Hidden line shows it again.`, level: "info" });
}

export function publishLimits(s) {
  if ((shared(DASHBOARD_LIMITS)?.at ?? 0) >= s.at) return;
  const w = s.weeks.claude;
  const claude = w?.at != null ? { at: w.at, pct: w.pct ?? null, resets: w.end ?? null, samples: w.samples ?? [], fiveHour: w.fiveHour ?? null } : null;
  setShared(DASHBOARD_LIMITS, { at: s.at, claude, codex: snapshotCodex(s), others: s.others ?? [] });
}

export default class Glance {
  init(cx, role) {
    this.role = role;
    this.reading = null;   // Claude's limits and the time of their reading
    this.codex = null;     // { week, short }: the session file's or the snapshot's, by codexPick
    this.codexKeep = { week: null, short: null }; // codexPick's held readings and resets, by kind
    this.codexAt = 0;
    this.others = [];      // Moshi's agents (collect.mjs moshiOthers)
    this.moshiAt = 0;
    this.moshiBusy = false;
    this.dashboardAt = 0;
    this.pollId = 0;
    this.refreshing = false;
    this.sig = null;
    this.hoverAgent = null;
    this.shown = null;     // what render() draws: one forecast per agent with a reading
    if (checking()) return;
    cx.spawn(async (cx) => { await loadHidden(); await this.look(cx, true); });
    this.askMoshi(cx);
    cx.timer.every(TICK, (cx) => {
      if (app()?.active === false) return;
      cx.spawn(async (cx) => this.look(cx, false));
      this.askMoshi(cx);
    });
  }

  // Moshi's answer comes in the background and is read by the next look.
  askMoshi(cx, now = false) {
    if (this.moshiBusy || (!now && Date.now() - this.moshiAt < MOSHI_EVERY)) return;
    this.moshiBusy = true;
    this.moshiAt = Date.now();
    cx.spawn(async (cx) => {
      try { await exec("node", [COLLECT(), "--moshi"], { timeout: MOSHI_TIMEOUT }); } catch {}
      this.moshiBusy = false;
      await this.look(cx, false);
    });
  }

  syncDashboard(now) {
    const update = shared(DASHBOARD_LIMITS);
    if (!update || update.at <= this.dashboardAt) return false;
    this.dashboardAt = update.at;
    this.reading = update.claude;
    this.codex = update.codex;
    // A collection that began before Moshi's first answer has none: the poll's reading stands.
    if (update.others?.length) this.others = update.others;
    this.codexAt = update.at;
    return this.updateShown(now);
  }

  async look(cx, forceCodex, manual = false) {
    if (this.refreshing) return;
    const id = ++this.pollId;
    if (manual) {
      this.refreshing = true;
      cx.notify();
    }
    const now = Date.now();
    if (this.syncDashboard(now)) cx.notify();
    const dashboardAt = this.dashboardAt;
    try {
      const checkCodex = forceCodex || now - this.codexAt >= CODEX_EVERY;
      const [local, codex] = await Promise.all([this.readClaude(), checkCodex ? this.readCodex() : this.codex]);
      if (this.syncDashboard(Date.now())) cx.notify();
      // A dashboard collection or a manual refresh can finish while a poll is in flight.
      if (id !== this.pollId || dashboardAt !== this.dashboardAt) return;
      const collected = shared(DASHBOARD_LIMITS)?.claude;
      // The limits step's reading is the newest of the collector's rule: it stands. Read from the
      // file alone, the local stat only has whole seconds: keep the collected peak for the same week.
      if (local?.checked) this.reading = local;
      else if (local && (local.at == null || local.at + 999 >= (collected?.at ?? 0))) {
        if (local.resets === collected?.resets) local.pct = Math.max(local.pct, collected.pct);
        this.reading = local;
      } else this.reading = collected ?? null;
      this.codex = codex;
      if (checkCodex) this.codexAt = now;
      if (this.updateShown(Date.now())) cx.notify();
    } finally {
      if (manual) {
        this.refreshing = false;
        cx.notify();
      }
    }
  }

  updateShown(now) {
    const h = hidden();
    this.hiddenSig = h.join();
    const shown = widgetRows(h.includes("claude") ? null : this.reading, h.includes("codex") ? null : this.codex, now,
      shownOthers(this.others, h));
    const sig = JSON.stringify(shown);
    if (sig === this.sig) return false;
    this.sig = sig;
    this.shown = shown;
    return true;
  }

  // Claude's reading: the collector's limits step, else the cache file alone (the highest of the
  // window, fromCache).
  async readClaude() {
    try {
      const r = await exec("node", [COLLECT(), "--limits"], { timeout: LIMITS_TIMEOUT });
      const lim = r.code === 0 ? JSON.parse(r.stdout)?.limits : undefined;
      if (Array.isArray(lim?.others)) this.others = lim.others;
      const c = lim?.claude;
      if (c === null) return null;
      if (c && typeof c === "object") {
        const w = c.week;
        return w && w.pct != null ? { pct: w.pct, resets: w.resets, samples: w.samples ?? [], fiveHour: c.fiveHour ?? null, at: c.at ?? null, checked: true } : null;
      }
    } catch {}
    let reading, at = null;
    try { reading = fromCache(await readTextFile(CACHE())); } catch {}
    if (!reading) return null;
    try {
      const mac = app()?.platform !== "linux";
      const r = await exec("stat", mac ? ["-f", "%m", CACHE()] : ["-c", "%Y", CACHE()], { timeout: 5000 });
      const s = Number(r.stdout.trim());
      if (r.code === 0 && Number.isFinite(s)) at = s * 1000;
    } catch {}
    return { ...reading, at };
  }

  // Codex's reading: the newest session file's or the snapshot's, per window kind (codexPick).
  async readCodex() {
    let file = null, snap = shared(DASHBOARD_LIMITS)?.codex ?? null;
    try {
      const r = await exec("sh", ["-c", CODEX_READ, "sh", CODEX_SESSIONS()], { timeout: 5000 });
      if (r.code === 0 && r.stdout.trim()) file = codexLast(r.stdout);
    } catch {}
    if (!snap) {
      try { snap = snapshotCodex(JSON.parse(await readTextFile(SNAPSHOT()) ?? "null")); } catch {}
    }
    if (!file && !snap) return null;
    const pick = (k) => {
      const x = codexPick(file && { at: file.at, r: file[k] }, snap && { at: snap.at, r: snap[k] }, this.codexKeep[k]);
      this.codexKeep[k] = x.keep;
      if (k !== "week" || !x.r) return x.r;
      const at = x.r === file?.week ? file.at : snap?.at;
      return sampledCodexWeek(x.r, at, [snap?.week, this.codex?.week], x.keep?.cut);
    };
    return { week: pick("week"), short: pick("short") };
  }

  hide(agent, cx) {
    cx.stop_propagation();
    setHidden(agent, true);
    this.updateShown(Date.now());
    cx.notify();
  }

  render(_cx) {
    this.syncDashboard(Date.now());
    // setShared re-renders every mod: an agent hidden or shown in the dialog leaves or comes back here at once.
    if (hidden().join() !== this.hiddenSig) this.updateShown(Date.now());
    const rows = this.shown ?? [];
    const t = theme(), width = sidebarWidth();
    return width < 160
      ? v_flex().size_full().items_center().pb(2).child(this.rail(t, rows)).child(this.refreshButton(t))
      : this.side(t, rows, width);
  }

  open() { run("mod.open", { name: "agent-usage" }); }

  refreshButton(t) {
    const b = div().id("usage-refresh").size(18).flex_none().flex().items_center().justify_center().rounded(4).text_color(t.muted)
      .on_click((_e, cx) => {
        cx.stop_propagation();
        if (!this.refreshing) { cx.spawn(async (cx) => this.look(cx, true, true)); this.askMoshi(cx, true); }
      });
    if (this.refreshing) return b.tooltip("Refreshing usage").child(svg("mods/workspace-chrome/spinner.svg").size(12).spin(900));
    return b.cursor_pointer().hover((st) => st.bg(t.hover).text_color(t.foreground))
      .tooltip("Refresh usage").child(svg("mods/agent-usage/refresh.svg").size(12));
  }

  track(t, x, h, tickH) {
    const color = x.old ? t.dim : levelColor(x.level, t);
    return div().relative().w_full().h(h).flex_none().rounded(h / 2).bg(t.hover)
      .child(div().absolute().left(0).top(0).h_full().w(`${Math.max(0, Math.min(100, x.pct))}%`).rounded(h / 2).bg(color))
      .when(tickH > 0, (d) => d.child(div().absolute().left(`${Math.max(0, Math.min(100, x.even))}%`).top((h - tickH) / 2).w(2).h(tickH).ml(-1).bg(x.old ? t.dim : t.foreground)));
  }

  tip(x) {
    return `${x.label === agentName(x.agent) || x.label.startsWith(`${agentName(x.agent)} `) ? "" : `${agentName(x.agent)} `}${x.label}${x.weekly ? " week" : ""} · ${x.pct}% used · ${x.words}${x.rate ? ` · last hour ${x.rate}` : ""} · right-click hides`;
  }

  side(t, rows, width) {
    const el = v_flex().id("usage-side").size_full().px(16).justify_center().gap(4).cursor_pointer()
      .hover((st) => st.bg(t.hover)).on_click(() => this.open());
    if (!rows.length) return el.child(h_flex().items_center()
      .child(div().flex_1().text_size(11.5).text_color(t.dim).child("No reading yet"))
      .child(this.refreshButton(t)));

    const mono = MONO();
    if (rows.length === 1) {
      const x = rows[0];
      el.child(h_flex().id(`usage-row-${x.agent}`).gap(5).items_center().on_mouse_down("right", (_e, cx) => this.hide(x.agent, cx))
        .child(agentIcon(poolIcon(x.agent, x.pool), 12))
        .child(div().flex_1().text_size(11.5).text_color(x.old ? t.dim : t.muted).child(x.weekly ? `${x.label} week` : x.label))
        .child(div().font_family(mono).text_size(13).font_semibold().text_color(x.old ? t.dim : t.foreground).child(`${x.pct}%`)));
      el.child(this.track(t, x, 4, 8));
    } else {
      el.gap(5);
      for (const x of rows) {
        const row = h_flex().id(`usage-row-${x.agent}`).h(13).gap(width < 210 ? 4 : 8).items_center()
          .on_mouse_down("right", (_e, cx) => this.hide(x.agent, cx))
          .tooltip(this.tip(x))
          .on_hover((over, cx) => {
            if (!over && this.hoverAgent !== x.agent) return;
            this.hoverAgent = over ? x.agent : null;
            cx.notify();
          });
        row.child(h_flex().w(width < 210 ? 62 : width < 250 ? 74 : 96).flex_none().gap(5).items_center()
          .child(agentIcon(poolIcon(x.agent, x.pool), 12))
          .child(div().min_w(0).truncate().text_size(11.5).text_color(x.old ? t.dim : t.muted).child(x.label)))
          .child(div().flex_1().min_w(0).child(this.track(t, x, 4, 8)))
          .child(div().w(32).flex_none().text_right().font_family(mono).text_size(12).font_semibold().text_color(x.old ? t.dim : t.foreground).child(`${x.pct}%`));
        el.child(row);
      }
    }

    const x = widgetForecast(rows, this.hoverAgent);
    const color = x.old ? t.dim : x.level === "ok" ? t.muted : levelColor(x.level, t);
    const footer = h_flex().id("usage-forecast").gap(6).items_center().text_size(11.5)
      .tooltip(x.agent ? this.tip(x) : rows.map((r) => this.tip(r)).join("\n"))
      .when(Boolean(x.agent), (d) => d.child(agentIcon(poolIcon(x.agent, x.pool), 12)))
      .child(div().flex_1().min_w(0).truncate().text_color(color).child(x.words));
    if (x.rate && width >= 250) footer.child(div().flex_none().font_family(mono).text_size(11).text_color(t.muted).child(x.rate));
    const working = agents().filter((a) => a.status === "working").length;
    if (working) footer.child(div().size(5).rounded(2.5).flex_none().bg(t.working).loop("opacity", { from: 0.25, to: 1, period: 1600 }))
      .child(div().flex_none().text_color(t.muted).child(String(working)));
    return el.child(footer.child(this.refreshButton(t)));
  }

  rail(t, rows) {
    const el = v_flex().id("usage-rail").flex_1().w_full().items_center().justify_center().gap(2).cursor_pointer()
      .hover((st) => st.bg(t.hover)).on_click(() => this.open());
    if (!rows.length) return el.child(div().text_size(11.5).text_color(t.dim).child("—"));
    for (const x of rows) {
      el.child(v_flex().id(`usage-rail-${x.agent}`).items_center().tooltip(this.tip(x)).on_mouse_down("right", (_e, cx) => this.hide(x.agent, cx))
        .child(h_flex().gap(2).items_center().h(14)
          .child(agentIcon(poolIcon(x.agent, x.pool), 10))
          .child(div().font_family(MONO()).text_size(10.5).font_semibold().text_color(x.old ? t.dim : levelColor(x.level, t)).child(`${x.pct}%`)))
        .child(div().w(28).child(this.track(t, x, 2, 0))));
    }
    return el;
  }
}
