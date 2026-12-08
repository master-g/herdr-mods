// Cmd+W (keys.json: "cmd-w": "mod.open:close-guard"). Closes the shown tab at once when nothing in it
// is running (busy.js): no agent, no program but the shell, no shell with background jobs. Otherwise
// asks first in Herdr's own confirm dialog. Opened as a 1px popup that closes itself once it knows,
// since a key can't run a mod's code without a shown copy listening.
// ponytail: only the key is guarded; the tab bar's ×, menus and the picker call tab.close directly.
import { View, div } from "gpui-kit";
import { focused, panes, spaces, run, openOverlay, closeOverlay, props, hc, exec } from "herdr";
import { busy, what, jobs } from "./busy.js";

// A shell's children, from its pid. When that can't be read (another machine, hc failing), the shell
// counts as busy: asking once too often beats ending someone's job.
async function background(terminal, on) {
  try {
    const { pid } = JSON.parse((await hc(["get", terminal, "--json"])).stdout);
    return jobs((await exec("pgrep", ["-lP", String(pid)], { on })).stdout);
  } catch {
    return ["a shell whose background jobs couldn't be checked"];
  }
}

export default class CloseGuard extends View {
  init(_props, cx) {
    const overlay = props()?.overlay;
    if (!overlay) return;
    const id = focused()?.tab;
    if (!id) return closeOverlay(overlay);
    const space = spaces().find((s) => s.tabs.some((t) => t.id === id));
    const mine = panes().filter((p) => p.tab === id);
    cx.spawn(async () => {
      const running = busy(mine).map(what);
      for (const p of mine.filter((p) => p.terminal && p.program.shell)) running.push(...(await background(p.terminal, space?.machine ?? null)));
      // Without confirmed, Herdr still asks before the space's last tab closes the space.
      if (!running.length) run("tab.close", { id });
      else {
        const tab = space?.tabs.find((t) => t.id === id);
        const last = space?.tabs.length === 1 ? ` It's the last tab in "${space.name}", so the space closes too.` : "";
        openOverlay({
          mod: "confirm",
          kind: "dialog",
          width: 420,
          height: 170,
          props: {
            title: `Close "${tab?.name ?? "tab"}"?`,
            detail: `Still running: ${running.join(", ")}. Closing ends them.${last}`,
            command: { name: "tab.close", args: { id, confirmed: true } },
          },
        });
      }
      closeOverlay(overlay);
    });
  }

  render() {
    return div();
  }
}
