// What in a tab would be cut off by closing it: anything but a shell at its prompt. An agent counts
// in every status, since an idle one may still have work to do or tasks running in the background.
// Mod panes have no terminal and never count.
export function busy(panes) {
  return panes.filter((p) => p.terminal && !p.program.shell);
}

export function what(p) {
  return p.status ? `${p.program.name} (${p.status})` : p.program.name;
}

// A shell's background jobs are its children: `pgrep -lP <shell pid>` prints one "pid name" a line,
// exits 1 when there are none and 2 or more when it fails. Only a real pid and an exit of 1 mean an idle
// shell; anything else (hc failing, no pid, pgrep failing or saying something odd) reads as unchecked,
// which counts as busy: asking once too often beats ending someone's job. `run` is Herdr's { hc, exec }.
export const UNCHECKED = "a shell whose background jobs couldn't be checked";

export async function background(terminal, on, run) {
  try {
    const got = await run.hc(["get", terminal, "--json"]);
    if (got.code !== 0) return [UNCHECKED];
    const { pid } = JSON.parse(got.stdout);
    if (!Number.isInteger(pid) || pid <= 0) return [UNCHECKED];
    if (run.nativeWindows && !on) {
      const query = `$ErrorActionPreference = 'Stop'; $children = @(Get-CimInstance Win32_Process -Filter 'ParentProcessId = ${pid}' | Select-Object -ExpandProperty Name); ConvertTo-Json -Compress -InputObject $children`;
      const result = await run.exec("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", query], { timeout: 5000 });
      if (result.code !== 0) return [UNCHECKED];
      const names = JSON.parse(result.stdout);
      if (!Array.isArray(names) || names.some((name) => typeof name !== "string" || !name.trim())) return [UNCHECKED];
      return names.map((name) => `${name} (background)`);
    }
    const { code, stdout } = await run.exec("pgrep", ["-lP", String(pid)], { on });
    const lines = stdout.split("\n").filter((l) => l.trim());
    if (code === 1 && !lines.length) return [];
    if (code !== 0 || !lines.length) return [UNCHECKED];
    return lines.map((l) => `${l.trim().split(/\s+/).slice(1).join(" ")} (background)`);
  } catch {
    return [UNCHECKED];
  }
}
