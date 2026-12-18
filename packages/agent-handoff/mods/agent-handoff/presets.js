// Pure preset definitions, Codex model cache parsing, and launch command builders.
// Zero Herdr imports so this module is directly testable under Node.

export const DEFAULT_PRESETS = Object.freeze([
  Object.freeze({
    id: "claude",
    label: "Claude Code",
    kind: "claude",
    binary: "claude",
    model: null,
    effort: null,
    extraArgs: Object.freeze([]),
    promptMode: "positional",
  }),
  Object.freeze({
    id: "codex",
    label: "Codex",
    kind: "codex",
    binary: "codex",
    model: null,
    effort: "high",
    extraArgs: Object.freeze(["--no-daemon"]),
    promptMode: "positional",
  }),
  Object.freeze({
    id: "agy",
    label: "Antigravity",
    kind: "agy",
    binary: "agy",
    model: null,
    effort: null,
    extraArgs: Object.freeze([]),
    promptMode: "flag-i",
  }),
  Object.freeze({
    id: "shell",
    label: "Shell",
    kind: "shell",
    binary: null,
    model: null,
    effort: null,
    extraArgs: Object.freeze([]),
    promptMode: "none",
  }),
]);

export const DEFAULT_CODEX_EFFORTS = Object.freeze(["low", "medium", "high", "xhigh"]);

const VALID_KINDS = new Set(["claude", "codex", "agy", "shell", "custom"]);
const VALID_PROMPT_MODES = new Set(["positional", "flag-i", "none"]);

function cleanString(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function cleanStringArray(value) {
  if (!Array.isArray(value)) return [];
  const out = [];
  for (const item of value) {
    if (typeof item === "string" && item.length > 0) out.push(item);
  }
  return out;
}

function clonePreset(p) {
  return {
    id: p.id,
    label: p.label,
    kind: p.kind,
    binary: p.binary,
    model: p.model,
    effort: p.effort,
    extraArgs: [...p.extraArgs],
    promptMode: p.promptMode,
  };
}

/**
 * Parses ~/.codex/models_cache.json safely.
 * Returns { models: Array<{ id: string, displayName: string, efforts: string[], defaultEffort: string | null }> }.
 */
export function parseCodexModelsCache(rawJsonText) {
  if (typeof rawJsonText !== "string" || !rawJsonText.trim()) {
    return { models: [] };
  }
  let parsed;
  try {
    parsed = JSON.parse(rawJsonText);
  } catch {
    return { models: [] };
  }
  const rawModels = Array.isArray(parsed?.models)
    ? parsed.models
    : Array.isArray(parsed)
      ? parsed
      : [];

  const seen = new Set();
  const models = [];

  for (const entry of rawModels) {
    if (!entry || typeof entry !== "object") continue;
    if (entry.visibility && entry.visibility !== "list") continue;
    const id = cleanString(entry.slug) ?? cleanString(entry.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);

    const displayName = cleanString(entry.display_name) ?? cleanString(entry.name) ?? id;
    const rawLevels = Array.isArray(entry.supported_reasoning_levels)
      ? entry.supported_reasoning_levels
      : Array.isArray(entry.efforts)
        ? entry.efforts
        : [];

    const efforts = [];
    const seenEfforts = new Set();
    for (const lvl of rawLevels) {
      const eff = cleanString(typeof lvl === "string" ? lvl : lvl?.effort);
      if (eff && !seenEfforts.has(eff)) {
        seenEfforts.add(eff);
        efforts.push(eff);
      }
    }

    const defaultEffort = cleanString(entry.default_reasoning_level) ?? cleanString(entry.defaultEffort);
    models.push({
      id,
      displayName,
      efforts,
      defaultEffort,
    });
  }

  return { models };
}

/**
 * Merges optional user ~/.config/herdr-app/handoff-presets.json with DEFAULT_PRESETS.
 * Accepts either a JSON array of preset entries or { presets: [...] }.
 */
export function normalizePresets(userJsonText) {
  const byId = new Map();
  const order = [];
  for (const def of DEFAULT_PRESETS) {
    byId.set(def.id, clonePreset(def));
    order.push(def.id);
  }

  if (typeof userJsonText !== "string" || !userJsonText.trim()) {
    return order.map((id) => byId.get(id));
  }

  let parsed;
  try {
    parsed = JSON.parse(userJsonText);
  } catch {
    return order.map((id) => byId.get(id));
  }

  const entries = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.presets)
      ? parsed.presets
      : [];

  for (const raw of entries) {
    if (!raw || typeof raw !== "object") continue;
    const id = cleanString(raw.id);
    if (!id) continue;

    const existing = byId.get(id);
    if (existing) {
      const merged = { ...existing };
      if (cleanString(raw.label)) merged.label = cleanString(raw.label);
      if (typeof raw.kind === "string" && VALID_KINDS.has(raw.kind)) merged.kind = raw.kind;
      if (raw.binary === null) merged.binary = null;
      else if (cleanString(raw.binary)) merged.binary = cleanString(raw.binary);
      if (raw.model === null) merged.model = null;
      else if (cleanString(raw.model)) merged.model = cleanString(raw.model);
      if (raw.effort === null) merged.effort = null;
      else if (cleanString(raw.effort)) merged.effort = cleanString(raw.effort);
      if (Array.isArray(raw.extraArgs)) merged.extraArgs = cleanStringArray(raw.extraArgs);
      if (typeof raw.promptMode === "string" && VALID_PROMPT_MODES.has(raw.promptMode)) {
        merged.promptMode = raw.promptMode;
      }
      byId.set(id, merged);
    } else {
      const kind = typeof raw.kind === "string" && VALID_KINDS.has(raw.kind) ? raw.kind : "custom";
      const binary = kind === "shell" ? null : cleanString(raw.binary);
      if (kind !== "shell" && !binary) continue;
      const promptMode =
        typeof raw.promptMode === "string" && VALID_PROMPT_MODES.has(raw.promptMode)
          ? raw.promptMode
          : kind === "agy"
            ? "flag-i"
            : kind === "shell"
              ? "none"
              : "positional";
      byId.set(id, {
        id,
        label: cleanString(raw.label) ?? id,
        kind,
        binary,
        model: cleanString(raw.model),
        effort: cleanString(raw.effort),
        extraArgs: cleanStringArray(raw.extraArgs),
        promptMode,
      });
      order.push(id);
    }
  }

  return order.map((id) => byId.get(id));
}

/**
 * Builds the process argv array for launching a preset, or null for default shell.
 */
export function buildLaunchArgv(preset, { model, effort, initialPrompt } = {}) {
  if (!preset || typeof preset !== "object") return null;
  if (preset.kind === "shell") return null;

  const resolvedModel = model !== undefined ? cleanString(model) : cleanString(preset.model);
  const resolvedEffort = effort !== undefined ? cleanString(effort) : cleanString(preset.effort);
  const prompt = cleanString(initialPrompt);
  const extra = cleanStringArray(preset.extraArgs);

  if (preset.kind === "claude") {
    const bin = cleanString(preset.binary) ?? "claude";
    const argv = [bin];
    if (resolvedModel) argv.push("--model", resolvedModel);
    argv.push(...extra);
    if (prompt) argv.push(prompt);
    return argv;
  }

  if (preset.kind === "codex") {
    const bin = cleanString(preset.binary) ?? "codex";
    const argv = [bin, "--no-daemon"];
    if (resolvedModel) argv.push("-m", resolvedModel);
    if (resolvedEffort) argv.push("-c", `model_reasoning_effort=${resolvedEffort}`);
    for (const arg of extra) {
      if (arg === "--no-daemon") continue;
      argv.push(arg);
    }
    if (prompt) argv.push(prompt);
    return argv;
  }

  if (preset.kind === "agy") {
    const bin = cleanString(preset.binary) ?? "agy";
    const argv = [bin];
    if (resolvedModel) argv.push("--model", resolvedModel);
    if (resolvedEffort) argv.push("--effort", resolvedEffort);
    argv.push(...extra);
    if (prompt) argv.push("-i", prompt);
    return argv;
  }

  // Custom preset
  const bin = cleanString(preset.binary);
  if (!bin) return null;
  const argv = [bin, ...extra];
  if (prompt) {
    if (preset.promptMode === "flag-i") argv.push("-i", prompt);
    else if (preset.promptMode === "positional") argv.push(prompt);
  }
  return argv;
}

/**
 * Builds the Herdr command descriptor ({ command, args }) for launching a preset.
 */
export function buildLaunchCommand(
  preset,
  { folder, place = "right", spaceId, name, model, effort, initialPrompt } = {}
) {
  const argv = buildLaunchArgv(preset, { model, effort, initialPrompt });
  const cleanFolder = cleanString(folder);
  const cleanSpace = cleanString(spaceId);
  const cleanName = cleanString(name);
  const prompt = cleanString(initialPrompt);

  if (place === "tab") {
    const args = {};
    if (cleanSpace) args.space = cleanSpace;
    if (cleanFolder) args.folder = cleanFolder;
    if (argv) args.argv = argv;
    if (cleanName) args.name = cleanName;
    if (!argv && prompt) args.task = prompt;
    return { command: "tab.new", args };
  }

  const args = { place: "right" };
  if (cleanFolder) args.folder = cleanFolder;
  if (argv) args.argv = argv;
  if (cleanName) args.name = cleanName;
  return { command: "terminal.open", args };
}

/**
 * Picks a different target engine by default for cross-engine handoff.
 */
export function pickDefaultTargetPreset(fromTool, presets = DEFAULT_PRESETS) {
  const list = Array.isArray(presets) && presets.length > 0 ? presets : DEFAULT_PRESETS;
  const preferredOrder = {
    claude: ["codex", "agy", "claude"],
    codex: ["claude", "agy", "codex"],
    agy: ["codex", "claude", "agy"],
    terminal: ["claude", "codex", "agy"],
  }[fromTool] ?? ["claude", "codex", "agy"];

  for (const id of preferredOrder) {
    const hit = list.find((p) => p.id === id);
    if (hit) return hit;
  }
  return list.find((p) => p.kind !== "shell") ?? list[0];
}
