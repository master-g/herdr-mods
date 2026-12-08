// What in a tab would be cut off by closing it: anything but a shell at its prompt. An agent counts
// in every status, since an idle one may still have work to do or tasks running in the background.
// Mod panes have no terminal and never count.
export function busy(panes) {
  return panes.filter((p) => p.terminal && !p.program.shell);
}

export function what(p) {
  return p.status ? `${p.program.name} (${p.status})` : p.program.name;
}

// A shell's background jobs are its children: `pgrep -lP <shell pid>` prints one "pid name" a line.
export function jobs(pgrep) {
  return pgrep.split("\n").filter(Boolean).map((l) => `${l.trim().split(/\s+/).slice(1).join(" ")} (background)`);
}
