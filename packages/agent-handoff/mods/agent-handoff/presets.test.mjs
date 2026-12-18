import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PRESETS,
  buildLaunchArgv,
  buildLaunchCommand,
  normalizePresets,
  parseCodexModelsCache,
  pickDefaultTargetPreset,
} from "./presets.js";

const presetById = (id) => DEFAULT_PRESETS.find((p) => p.id === id);

test("buildLaunchArgv builds expected argv for claude, codex, agy, shell, and custom", () => {
  assert.deepEqual(
    buildLaunchArgv(presetById("claude"), {
      model: "opus",
      initialPrompt: "Read /tmp/brief.md and continue.",
    }),
    ["claude", "--model", "opus", "Read /tmp/brief.md and continue."]
  );

  assert.deepEqual(
    buildLaunchArgv(presetById("codex"), {
      model: "gpt-6.3-astra",
      effort: "xhigh",
      initialPrompt: "Read /tmp/brief.md and continue.",
    }),
    [
      "codex",
      "--no-daemon",
      "-m",
      "gpt-6.3-astra",
      "-c",
      "model_reasoning_effort=xhigh",
      "Read /tmp/brief.md and continue.",
    ]
  );

  assert.deepEqual(
    buildLaunchArgv(presetById("agy"), {
      model: "gemini-pro",
      effort: "high",
      initialPrompt: "Read /tmp/brief.md and continue.",
    }),
    ["agy", "--model", "gemini-pro", "--effort", "high", "-i", "Read /tmp/brief.md and continue."]
  );

  assert.equal(buildLaunchArgv(presetById("shell"), { initialPrompt: "ignored" }), null);

  assert.deepEqual(
    buildLaunchArgv(
      {
        id: "my-agent",
        label: "My Agent",
        kind: "custom",
        binary: "my-cli",
        extraArgs: ["--fast"],
        promptMode: "flag-i",
      },
      { initialPrompt: "continue task" }
    ),
    ["my-cli", "--fast", "-i", "continue task"]
  );
});

test("buildLaunchArgv deduplicates --no-daemon for codex", () => {
  const codexWithDup = {
    ...presetById("codex"),
    extraArgs: ["--no-daemon", "--search", "--no-daemon"],
  };
  const argv = buildLaunchArgv(codexWithDup, { model: null, effort: "high" });
  assert.deepEqual(argv, [
    "codex",
    "--no-daemon",
    "-c",
    "model_reasoning_effort=high",
    "--search",
  ]);
  assert.equal(argv.filter((a) => a === "--no-daemon").length, 1);
});

test("buildLaunchCommand supports both Split Right (terminal.open) and New Tab (tab.new)", () => {
  const rightCmd = buildLaunchCommand(presetById("agy"), {
    folder: "/Users/dev/project",
    place: "right",
    name: "handoff-agy",
    initialPrompt: "Read /tmp/b.md",
  });
  assert.deepEqual(rightCmd, {
    command: "terminal.open",
    args: {
      place: "right",
      folder: "/Users/dev/project",
      argv: ["agy", "-i", "Read /tmp/b.md"],
      name: "handoff-agy",
    },
  });

  const tabCmd = buildLaunchCommand(presetById("claude"), {
    folder: "/Users/dev/project",
    place: "tab",
    spaceId: "space-1",
    name: "Claude Review",
    model: "sonnet",
    initialPrompt: "Read /tmp/b.md",
  });
  assert.deepEqual(tabCmd, {
    command: "tab.new",
    args: {
      space: "space-1",
      folder: "/Users/dev/project",
      argv: ["claude", "--model", "sonnet", "Read /tmp/b.md"],
      name: "Claude Review",
    },
  });

  const shellTabCmd = buildLaunchCommand(presetById("shell"), {
    folder: "/Users/dev/project",
    place: "tab",
    spaceId: "space-1",
    initialPrompt: "echo hello",
  });
  assert.deepEqual(shellTabCmd, {
    command: "tab.new",
    args: {
      space: "space-1",
      folder: "/Users/dev/project",
      task: "echo hello",
    },
  });
});

test("parseCodexModelsCache parses real cache structure and handles corrupt inputs safely", () => {
  const sample = JSON.stringify({
    fetched_at: "2026-12-18T00:00:00Z",
    models: [
      {
        slug: "gpt-6.3-astra",
        display_name: "GPT-6.3-Astra",
        visibility: "list",
        default_reasoning_level: "medium",
        supported_reasoning_levels: [
          { effort: "low", description: "fast" },
          { effort: "medium" },
          { effort: "high" },
          { effort: "xhigh" },
        ],
      },
      {
        slug: "internal-hidden",
        visibility: "hidden",
        supported_reasoning_levels: [{ effort: "high" }],
      },
    ],
  });

  const parsed = parseCodexModelsCache(sample);
  assert.equal(parsed.models.length, 1);
  assert.deepEqual(parsed.models[0], {
    id: "gpt-6.3-astra",
    displayName: "GPT-6.3-Astra",
    efforts: ["low", "medium", "high", "xhigh"],
    defaultEffort: "medium",
  });

  assert.deepEqual(parseCodexModelsCache(null), { models: [] });
  assert.deepEqual(parseCodexModelsCache("{broken json"), { models: [] });
  assert.deepEqual(parseCodexModelsCache(JSON.stringify({ models: "not-an-array" })), { models: [] });
});

test("normalizePresets merges user overrides and custom presets while tolerating invalid JSON", () => {
  const userJson = JSON.stringify({
    presets: [
      { id: "codex", effort: "xhigh", model: "gpt-6.3-astra" },
      { id: "custom-a", label: "Custom Agent", binary: "custom-cli", extraArgs: ["--yes"], promptMode: "positional" },
      { id: "broken-no-bin", label: "Broken" },
    ],
  });

  const merged = normalizePresets(userJson);
  assert.equal(merged.length, 5);
  const codex = merged.find((p) => p.id === "codex");
  assert.equal(codex.effort, "xhigh");
  assert.equal(codex.model, "gpt-6.3-astra");
  assert.deepEqual(codex.extraArgs, ["--no-daemon"]);

  const custom = merged.find((p) => p.id === "custom-a");
  assert.deepEqual(custom, {
    id: "custom-a",
    label: "Custom Agent",
    kind: "custom",
    binary: "custom-cli",
    model: null,
    effort: null,
    extraArgs: ["--yes"],
    promptMode: "positional",
  });

  const fallback = normalizePresets("not valid json");
  assert.deepEqual(
    fallback.map((p) => p.id),
    DEFAULT_PRESETS.map((p) => p.id)
  );
});

test("pickDefaultTargetPreset selects a cross-engine target by default", () => {
  assert.equal(pickDefaultTargetPreset("claude").id, "codex");
  assert.equal(pickDefaultTargetPreset("codex").id, "claude");
  assert.equal(pickDefaultTargetPreset("agy").id, "codex");
  assert.equal(pickDefaultTargetPreset("terminal").id, "claude");
});
