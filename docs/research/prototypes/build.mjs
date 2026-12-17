// Builds throwaway prototype layouts from layouts/personal.json, so they follow it when it changes.
// Usage: node docs/research/prototypes/build.mjs   (writes docs/research/prototypes/layouts/proto-*.json)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const personal = JSON.parse(readFileSync(join(here, "../../../layouts/personal.json"), "utf8"));
const clone = () => structuredClone(personal);
const find = (node, id) => node.id === id ? node : (node.children ?? []).map((c) => find(c, id)).find(Boolean);
const parentOf = (node, id) => (node.children ?? []).some((c) => c.id === id) ? node : (node.children ?? []).map((c) => parentOf(c, id)).find(Boolean);

const variants = {
  // A: Herdr's pane veil dims every pane but the selected one (T3 Code: one thread in focus).
  "proto-veil"(l) {
    find(l, "main").content.pane.veil = 0.4;
  },
  // A: herdr-t3's full-height right panel: Files/Changes move from work-body to the root row.
  "proto-panel"(l) {
    const panel = find(l, "panel");
    const body = find(l, "work-body");
    body.children = body.children.filter((c) => c.id !== "panel");
    l.children.push(panel);
    panel.hidden = false;
  },
  // A: an agent block (one agent full size, cmd-[ / cmd-] cycle agents) stacked with the tab view.
  // No "header": "tabs" here: 0.1.18 rejects the string AGENTS.md documents ("expected struct Header").
  "proto-agent"(l) {
    const main = find(l, "main");
    const body = find(l, "work-body");
    const stack = { id: "work-view", type: "stack", active: "focus-agent", children: [
      main,
      { id: "focus-agent", type: "block", content: { agent: "focused" }, padding: 8 },
    ] };
    body.children = body.children.map((c) => c.id === "main" ? stack : c);
  },
  // B, someone else's: herdr-t3-inbox in the sidebar, below agent-usage, in place of Spaces/Agents.
  "proto-inbox"(l) {
    const side = parentOf(l, "sidebar-lists");
    side.children = side.children.map((c) => c.id === "sidebar-lists"
      ? { id: "inbox", type: "block", content: { mod: "t3-inbox" }, size: { weight: 1 }, min: 120 }
      : c);
  },
  // A: a theme file (herdr-t3's catppuccin-mocha, copied into ~/.config/herdr-app/themes/) on the root.
  "proto-theme"(l) {
    l.theme = "catppuccin-mocha";
  },
};

mkdirSync(join(here, "layouts"), { recursive: true });
for (const [name, edit] of Object.entries(variants)) {
  const l = clone();
  delete l.cloned_from;
  edit(l);
  writeFileSync(join(here, "layouts", `${name}.json`), JSON.stringify(l, null, 2) + "\n");
  console.log(name);
}
