import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildHandoffFilename,
  buildInitialPrompt,
  detectSourceTool,
  formatHandoffMarkdown,
  parseAntigravitySummaryRow,
  parseClaudeSessionJsonl,
  parseCodexSessionJsonl,
  parseHistoryFileMeta,
  parseTerminalFallback,
} from "./extract.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI_PATH = path.join(__dirname, "extract-cli.mjs");

test("detectSourceTool maps Herdr pane metadata to canonical tool ids", () => {
  assert.equal(detectSourceTool({ program: { key: "claude", name: "Claude Code" } }), "claude");
  assert.equal(detectSourceTool({ app: "codex", title: "zsh" }), "codex");
  assert.equal(detectSourceTool({ program: { key: "program", name: "agy" } }), "agy");
  assert.equal(detectSourceTool({ title: "Antigravity CLI" }), "agy");
  assert.equal(detectSourceTool({ program: { key: "shell", name: "zsh" }, title: "zsh" }), "terminal");
  assert.equal(detectSourceTool(null), "terminal");
});

test("parseClaudeSessionJsonl extracts turns, counts dropped provider state, and tolerates corrupt lines", () => {
  const jsonl = [
    JSON.stringify({
      type: "user",
      cwd: "/tmp/demo-repo",
      gitBranch: "feat/handoff",
      sessionId: "claude-sess-1",
      message: { role: "user", content: "Fix the auth middleware bug." },
    }),
    "{corrupt truncated json line",
    JSON.stringify({
      type: "assistant",
      cwd: "/tmp/demo-repo",
      gitBranch: "feat/handoff",
      sessionId: "claude-sess-1",
      message: {
        role: "assistant",
        model: "claude-opus-4-6",
        content: [
          { type: "thinking", thinking: "secret chain", signature: "sig-abc-123" },
          { type: "tool_use", id: "t1", name: "Read", input: { path: "src/auth.js" } },
          { type: "text", text: "I inspected src/auth.js and found the missing expiry check." },
        ],
      },
    }),
    JSON.stringify({
      type: "user",
      message: {
        role: "user",
        content: [{ type: "tool_result", tool_use_id: "t1", content: "file content..." }],
      },
    }),
    JSON.stringify({
      type: "user",
      isSidechain: true,
      message: { role: "user", content: "Sidechain prompt should be skipped" },
    }),
  ].join("\n");

  const session = parseClaudeSessionJsonl(jsonl, { sourcePath: "/fake/claude.jsonl" });
  assert.equal(session.tool, "claude");
  assert.equal(session.cwd, "/tmp/demo-repo");
  assert.equal(session.branch, "feat/handoff");
  assert.equal(session.model, "claude-opus-4-6");
  assert.equal(session.sessionId, "claude-sess-1");
  assert.equal(session.totalTurns, 2);
  assert.equal(session.recentTurns.length, 2);
  assert.equal(session.recentTurns[0].role, "user");
  assert.match(session.recentTurns[0].text, /auth middleware bug/);
  assert.equal(session.recentTurns[1].role, "assistant");
  assert.deepEqual(session.toolsUsed, ["Read"]);
  assert.deepEqual(session.dropped, {
    thinkingBlocks: 1,
    thinkingSignatures: 1,
    toolUseRawBlocks: 1,
    toolResultRawBlocks: 1,
  });
});

test("parseCodexSessionJsonl extracts turns, skips developer wrappers, and counts dropped items", () => {
  const jsonl = [
    JSON.stringify({
      type: "session_meta",
      payload: { id: "codex-123", cwd: "/tmp/codex-repo/", git: { branch: "main" } },
    }),
    JSON.stringify({
      type: "turn_context",
      payload: { model: "gpt-6.3-astra", cwd: "/tmp/codex-repo" },
    }),
    JSON.stringify({
      type: "response_item",
      payload: {
        type: "message",
        role: "developer",
        content: [{ type: "input_text", text: "System instructions" }],
      },
    }),
    JSON.stringify({
      type: "response_item",
      payload: {
        type: "message",
        role: "user",
        content: [
          { type: "input_text", text: "<environment_context><cwd>/tmp/codex-repo</cwd></environment_context>" },
          { type: "input_text", text: "Refactor the parser into pure functions." },
        ],
      },
    }),
    JSON.stringify({
      type: "response_item",
      payload: { type: "reasoning", encrypted_content: "gAAAAABencrypted==" },
    }),
    JSON.stringify({
      type: "response_item",
      payload: { type: "custom_tool_call", name: "exec_command", input: "{}" },
    }),
    JSON.stringify({
      type: "response_item",
      payload: { type: "custom_tool_call_output", output: "ok" },
    }),
    "not-json-at-all",
    JSON.stringify({
      type: "response_item",
      payload: {
        type: "message",
        role: "assistant",
        content: [{ type: "output_text", text: "Refactored parser and added unit tests." }],
      },
    }),
  ].join("\n");

  const session = parseCodexSessionJsonl(jsonl, { sourcePath: "/fake/rollout.jsonl" });
  assert.equal(session.tool, "codex");
  assert.equal(session.cwd, "/tmp/codex-repo");
  assert.equal(session.branch, "main");
  assert.equal(session.model, "gpt-6.3-astra");
  assert.equal(session.sessionId, "codex-123");
  assert.equal(session.totalTurns, 2);
  assert.equal(session.recentTurns[0].text, "Refactor the parser into pure functions.");
  assert.equal(session.recentTurns[1].text, "Refactored parser and added unit tests.");
  assert.deepEqual(session.toolsUsed, ["exec_command"]);
  assert.deepEqual(session.dropped, {
    encryptedReasoningItems: 1,
    toolCallRawItems: 1,
    toolOutputRawItems: 1,
  });
});

test("parseAntigravitySummaryRow and parseTerminalFallback populate explicit dropped metadata", () => {
  const agy = parseAntigravitySummaryRow(
    {
      conversation_id: "agy-conv-1",
      title: "Fix sidebar layout",
      preview: "Investigating right panel switcher",
      step_count: 42,
      status: "CASCADE_RUN_STATUS_IDLE",
      workspace_uris: JSON.stringify(["file:///Users/dev/my%20repo"]),
    },
    "/fake/conversation_summaries.db"
  );
  assert.equal(agy.tool, "agy");
  assert.equal(agy.cwd, "/Users/dev/my repo");
  assert.equal(agy.branch, null);
  assert.equal(agy.model, null);
  assert.equal(agy.sessionId, "agy-conv-1");
  assert.equal(agy.totalTurns, null);
  assert.equal(agy.recentTurns.length, 1);
  assert.match(agy.recentTurns[0].text, /Fix sidebar layout/);
  assert.deepEqual(agy.dropped, {
    protobufStepsOmitted: true,
    gitBranchUnavailable: true,
    modelUnavailable: true,
  });

  const term = parseTerminalFallback("\x1b[32mPASS\x1b[0m all tests\n\n", { cwd: "/tmp/app" });
  assert.equal(term.tool, "terminal");
  assert.equal(term.cwd, "/tmp/app");
  assert.equal(term.recentTurns[0].text, "PASS all tests");
  assert.deepEqual(term.dropped, { rawScrollbackOnly: true });
});

test("buildHandoffFilename strictly sanitizes segments against path traversal", () => {
  const name = buildHandoffFilename({
    createdAt: new Date(2026, 11, 18, 9, 5, 3),
    repoName: "../../etc/passwd\0bad repo!!",
    fromTool: "../Claude Code",
    toId: "codex/../../evil",
  });
  assert.equal(name, "20261218-090503-etc-passwd-bad-repo-claude-code-to-codex-evil.md");
  assert.ok(!name.includes("/"));
  assert.ok(!name.includes("\\"));
  assert.ok(!name.includes(".."));
  assert.match(name, /^[0-9]{8}-[0-9]{6}-[a-z0-9-]+-[a-z0-9-]+-to-[a-z0-9-]+\.md$/);
});

test("formatHandoffMarkdown, buildInitialPrompt, and parseHistoryFileMeta round-trip cleanly", () => {
  const extracted = {
    tool: "claude",
    sourcePath: "/home/u/.claude/projects/repo/s1.jsonl",
    cwd: "/home/u/repo",
    branch: "feat/x",
    model: "claude-opus-4-6",
    sessionId: "s1",
    totalTurns: 4,
    recentTurns: [
      { role: "user", text: "Please add tests." },
      { role: "assistant", text: "Added unit tests for presets." },
    ],
    toolsUsed: ["Edit", "Read"],
    dropped: {
      thinkingBlocks: 3,
      thinkingSignatures: 3,
      toolUseRawBlocks: 5,
      toolResultRawBlocks: 5,
    },
  };

  const md = formatHandoffMarkdown(extracted, {
    targetLabel: "Codex",
    targetModel: "gpt-6.3-astra",
    targetEffort: "high",
    gitBranch: "feat/x",
    gitStatusLines: [" M src/index.js", "?? src/new.js"],
    note: "Verify edge cases in parser.\nThen run full suite.",
    createdAt: "2026-12-18T11:30:00.000Z",
  });

  assert.match(md, /Read-only handoff context; do not resume or mutate original provider session/);
  assert.match(md, /## User Focus/);
  assert.match(md, /Verify edge cases in parser/);
  assert.match(md, /M src\/index\.js/);
  assert.match(md, /3 thinking signatures/);
  assert.match(md, /10 raw tool blocks/);

  const prompt = buildInitialPrompt("/tmp/handoffs/brief.md\nrm -rf /", {
    fromTool: "claude",
    hasNote: true,
  });
  assert.ok(!prompt.includes("\n"));
  assert.match(prompt, /read-only handoff context from claude/);
  assert.match(prompt, /User Focus/);

  const meta = parseHistoryFileMeta("20261218-113000-repo-claude-to-codex.md", md);
  assert.equal(meta.fromTool, "claude");
  assert.equal(meta.cwd, "/home/u/repo");
  assert.equal(meta.branch, "feat/x");
  assert.equal(meta.title, "claude → Codex");
  assert.equal(meta.notePreview, "Verify edge cases in parser.");
});

test("extract-cli.mjs extracts Claude, Codex, Antigravity fixtures and catalog using temp HOME", async () => {
  const tmpRoot = await fsp.mkdtemp(path.join(os.tmpdir(), "herdr-handoff-test-"));
  try {
    const fakeHome = path.join(tmpRoot, "home");
    const appHome = path.join(fakeHome, ".config", "herdr-app");
    const repoDir = path.join(tmpRoot, "sample-repo");
    await fsp.mkdir(repoDir, { recursive: true });

    // Initialize a tiny temporary git repo
    execFileSync("git", ["init", "-b", "main"], { cwd: repoDir, stdio: "ignore" });
    await fsp.writeFile(path.join(repoDir, "dirty.txt"), "hello\n");

    // 1. Claude fixture
    const escapedClaudeDir = repoDir.replaceAll("/", "-");
    const claudeProjDir = path.join(fakeHome, ".claude", "projects", escapedClaudeDir);
    await fsp.mkdir(claudeProjDir, { recursive: true });
    await fsp.writeFile(
      path.join(claudeProjDir, "session-1.jsonl"),
      [
        JSON.stringify({
          type: "user",
          cwd: repoDir,
          gitBranch: "main",
          sessionId: "c-1",
          message: { role: "user", content: "Inspect dirty.txt" },
        }),
        JSON.stringify({
          type: "assistant",
          cwd: repoDir,
          sessionId: "c-1",
          message: {
            role: "assistant",
            model: "claude-sonnet-4-6",
            content: [
              { type: "thinking", thinking: "...", signature: "sig1" },
              { type: "text", text: "Checked dirty.txt." },
            ],
          },
        }),
      ].join("\n") + "\n"
    );

    // 2. Codex fixture
    const codexSessDir = path.join(fakeHome, ".codex", "sessions", "2026", "12", "18");
    await fsp.mkdir(codexSessDir, { recursive: true });
    await fsp.writeFile(
      path.join(codexSessDir, "rollout-fixture.jsonl"),
      [
        JSON.stringify({ type: "session_meta", payload: { id: "x-1", cwd: repoDir, git: { branch: "main" } } }),
        JSON.stringify({ type: "turn_context", payload: { model: "gpt-6.3-astra" } }),
        JSON.stringify({ type: "response_item", payload: { type: "reasoning", encrypted_content: "enc" } }),
        JSON.stringify({
          type: "response_item",
          payload: { type: "message", role: "user", content: [{ type: "input_text", text: "Add CLI test" }] },
        }),
      ].join("\n") + "\n"
    );

    // 3. Antigravity SQLite fixture
    const agyDir = path.join(fakeHome, ".gemini", "antigravity-cli");
    await fsp.mkdir(agyDir, { recursive: true });
    const agyDbPath = path.join(agyDir, "conversation_summaries.db");
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(agyDbPath);
    db.exec(`
      CREATE TABLE conversation_summaries (
        conversation_id text PRIMARY KEY,
        title text NOT NULL DEFAULT '',
        preview text NOT NULL DEFAULT '',
        step_count integer NOT NULL DEFAULT 0,
        last_modified_time text NOT NULL,
        workspace_uris text NOT NULL,
        status text NOT NULL DEFAULT '',
        agent_name text NOT NULL DEFAULT ''
      );
    `);
    db.prepare(
      `INSERT INTO conversation_summaries (conversation_id, title, preview, step_count, last_modified_time, workspace_uris, status, agent_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      "agy-fix-1",
      "Fixture Agy Title",
      "Fixture Agy Preview",
      12,
      "2026-12-18 10:00:00+00:00",
      JSON.stringify([`file://${repoDir}`]),
      "CASCADE_RUN_STATUS_IDLE",
      ""
    );
    db.close();

    // 4. Catalog fixtures (models_cache, user presets, handoffs)
    await fsp.writeFile(
      path.join(fakeHome, ".codex", "models_cache.json"),
      JSON.stringify({
        models: [
          {
            slug: "gpt-6.3-astra",
            visibility: "list",
            supported_reasoning_levels: [{ effort: "low" }, { effort: "high" }],
          },
        ],
      })
    );
    await fsp.mkdir(path.join(appHome, "handoffs"), { recursive: true });
    await fsp.writeFile(
      path.join(appHome, "handoff-presets.json"),
      JSON.stringify({ presets: [{ id: "codex", effort: "xhigh" }] })
    );
    await fsp.writeFile(
      path.join(appHome, "handoffs", "20261218-100000-sample-repo-claude-to-codex.md"),
      formatHandoffMarkdown({ tool: "claude", cwd: repoDir, recentTurns: [] }, { targetLabel: "Codex" })
    );

    const env = { ...process.env, HOME: fakeHome, HERDR_APP_HOME: appHome };

    // Test Claude extract
    const claudeOut = JSON.parse(
      execFileSync(process.execPath, [CLI_PATH, "extract", "--cwd", repoDir, "--tool", "claude"], {
        env,
        encoding: "utf8",
      })
    );
    assert.equal(claudeOut.ok, true);
    assert.equal(claudeOut.extracted.tool, "claude");
    assert.equal(claudeOut.extracted.sessionId, "c-1");
    assert.equal(claudeOut.extracted.dropped.thinkingSignatures, 1);
    assert.equal(claudeOut.git.isRepo, true);
    assert.equal(claudeOut.git.branch, "main");
    assert.ok(claudeOut.git.statusLines.some((l) => l.includes("dirty.txt")));

    // Test Codex extract
    const codexOut = JSON.parse(
      execFileSync(process.execPath, [CLI_PATH, "extract", "--cwd", repoDir, "--tool", "codex"], {
        env,
        encoding: "utf8",
      })
    );
    assert.equal(codexOut.ok, true);
    assert.equal(codexOut.extracted.tool, "codex");
    assert.equal(codexOut.extracted.sessionId, "x-1");
    assert.equal(codexOut.extracted.dropped.encryptedReasoningItems, 1);

    // Test Antigravity extract
    const agyOut = JSON.parse(
      execFileSync(process.execPath, [CLI_PATH, "extract", "--cwd", repoDir, "--tool", "agy"], {
        env,
        encoding: "utf8",
      })
    );
    assert.equal(agyOut.ok, true);
    assert.equal(agyOut.extracted.tool, "agy");
    assert.equal(agyOut.extracted.sessionId, "agy-fix-1");
    assert.equal(agyOut.extracted.dropped.protobufStepsOmitted, true);

    // Test unmatched fallback
    const unmatchedDir = path.join(tmpRoot, "unmatched");
    await fsp.mkdir(unmatchedDir, { recursive: true });
    const fallbackOut = JSON.parse(
      execFileSync(process.execPath, [CLI_PATH, "extract", "--cwd", unmatchedDir, "--tool", "claude"], {
        env,
        encoding: "utf8",
      })
    );
    assert.equal(fallbackOut.ok, true);
    assert.equal(fallbackOut.extracted.tool, "terminal");
    assert.equal(fallbackOut.extracted.dropped.rawScrollbackOnly, true);
    assert.match(fallbackOut.fallbackReason, /No matching Claude Code session/);

    // Test catalog
    const catalogOut = JSON.parse(
      execFileSync(process.execPath, [CLI_PATH, "catalog"], { env, encoding: "utf8" })
    );
    assert.equal(catalogOut.ok, true);
    assert.equal(catalogOut.codexModels.length, 1);
    assert.equal(catalogOut.codexModels[0].id, "gpt-6.3-astra");
    assert.equal(catalogOut.presets.find((p) => p.id === "codex").effort, "xhigh");
    assert.equal(catalogOut.handoffs.length, 1);
    assert.equal(catalogOut.handoffs[0].meta.fromTool, "claude");
    assert.equal(fs.existsSync(path.join(repoDir, ".dispatch")), false);
  } finally {
    await fsp.rm(tmpRoot, { recursive: true, force: true });
  }
});
